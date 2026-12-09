import { supabase } from './supabase'
import type { Database } from './database.types'
import { isDemoModeEnabled } from './demo'
import { getDemoFileUrl, getDemoState, getDemoStats, setDemoState } from './demoStore'
import { isAppwriteModeEnabled } from './appwriteConfig'
import { appwriteAccount } from './appwrite'
import {
  getAppwriteCategories,
  getAppwriteResources,
  getAppwriteResource,
  getAppwriteFileViewUrl,
  appwriteDownloadResourceFile,
  appwriteUploadFile,
  appwriteVerifyAdminMembership,
  getAppwriteDashboardStats,
  getAppwriteAdminProfiles,
  appwriteDeleteFile,
  appwriteAddResource,
  appwriteUpdateResource,
  appwriteSetResourcePublished,
  appwriteDeleteResource,
} from './appwriteLibrary'

export { appwriteVerifyAdminMembership, appwriteGetCurrentUser } from './appwriteLibrary'
import {
  pfCreateReport,
  pfGetPublicSubjects,
  pfGetAdminSubjects,
  pfSubmitContactMessage,
  pfTrackDownload,
  pfGetReports,
  pfSetReportStatus,
  pfGetContactMessages,
  pfSetContactMessageStatus,
  pfCreateCategory,
  pfToggleCategoryActive,
  pfRemoveCategory,
  pfCreateSubject,
  pfToggleSubjectActive,
} from './appwriteFunctions'

type ProfileRow = Database['public']['Tables']['profiles']['Row']
type CategoryRow = Database['public']['Tables']['categories']['Row']
type SubjectRow = Database['public']['Tables']['subjects']['Row']
type ResourceRow = Database['public']['Tables']['resources']['Row']
type ReportRow = Database['public']['Tables']['reports']['Row']
type ContactMessageRow = Database['public']['Tables']['contact_messages']['Row']

export type Category = CategoryRow & { resource_count: number | null }
export type Subject = Pick<SubjectRow, 'id' | 'name' | 'academic_level' | 'is_active'>
function isSubject(value: unknown): value is Subject {
  return typeof value === 'object'
    && value !== null
    && 'id' in value && typeof value.id === 'string'
    && 'name' in value && typeof value.name === 'string'
    && 'academic_level' in value && typeof value.academic_level === 'string'
    && 'is_active' in value && typeof value.is_active === 'boolean'
}

export type Resource = ResourceRow & {
  categories: Pick<CategoryRow, 'name'> | null
  subjects: Pick<SubjectRow, 'name'> | null
}
export type ResourceFilters = {
  q?: string
  category?: string
  subject?: string
  level?: string
  classLevel?: string
  year?: string
  sort?: string
  page?: number
  limit?: number
  includeUnpublished?: boolean
}
export type AdminDashboardStats = {
  total_resources: number
  published_resources: number
  draft_resources: number
  total_downloads: number
  textbook_resources: number
  past_papers: number
  study_notes: number
}
export type ResourceReport = ReportRow & { resources: Pick<ResourceRow, 'title'> | null }
export type ContactMessage = ContactMessageRow
export type AdminProfile = Pick<ProfileRow, 'id' | 'full_name' | 'role' | 'created_at'>

function client() {
  if (!supabase) throw new Error('The library is not connected yet. Configure Supabase to continue.')
  return supabase
}

function failRequest(message: string, cause: unknown): never {
  console.error('SOMA SMART data request failed', cause)
  throw new Error(message)
}

export async function getCategories(includeInactive = false): Promise<Category[]> {
  if (isDemoModeEnabled()) {
    const { categories } = getDemoState()
    const list = includeInactive ? categories : categories.filter((category) => category.is_active)
    return [...list].sort((a, b) => a.name.localeCompare(b.name))
  }
  if (isAppwriteModeEnabled()) return getAppwriteCategories(includeInactive)
  let query = client().from('categories').select('id,name,description,icon,is_active,created_at,resources(count)').order('name')
  if (!includeInactive) query = query.eq('is_active', true)
  const { data, error } = await query
  if (error) failRequest('Categories could not be loaded. Please try again.', error)
  return data.map(({ resources, ...category }) => ({
    ...category,
    resource_count: resources.reduce((total, resource) => total + (resource.count ?? 0), 0),
  }))
}

export async function getSubjects(includeInactive = false): Promise<Subject[]> {
  if (isDemoModeEnabled()) {
    const { subjects } = getDemoState()
    const list = includeInactive ? subjects : subjects.filter((subject) => subject.is_active)
    return [...list].sort((a, b) => a.name.localeCompare(b.name))
  }
  if (isAppwriteModeEnabled()) {
    const result = includeInactive
      ? await pfGetAdminSubjects(true)
      : await pfGetPublicSubjects()
    if (!result.ok) throw new Error(result.error || 'Subjects could not be loaded.')
    const subjects = result.data?.subjects
    if (!Array.isArray(subjects) || !subjects.every(isSubject)) {
      throw new Error('The Appwrite subject service returned an invalid response.')
    }
    return subjects
  }
  let query = client().from('subjects').select('id,name,academic_level,is_active').order('name')
  if (!includeInactive) query = query.eq('is_active', true)
  const { data, error } = await query
  if (error) failRequest('Subjects could not be loaded. Please try again.', error)
  return data
}

export async function getResources(filters: ResourceFilters = {}): Promise<{ items: Resource[]; count: number }> {
  const pageSize = filters.limit ?? 12
  const page = filters.page ?? 0
  if (isDemoModeEnabled()) {
    let items = [...getDemoState().resources]
    if (!filters.includeUnpublished) items = items.filter((resource) => resource.status === 'published')
    if (filters.q) {
      const q = filters.q.trim().toLowerCase()
      items = items.filter((resource) => {
        const haystack = [resource.title, resource.description ?? '', resource.author ?? '', resource.publisher ?? '', resource.categories?.name ?? '', resource.subjects?.name ?? '', ...(resource.keywords ?? [])].join(' ').toLowerCase()
        return haystack.includes(q)
      })
    }
    if (filters.category) {
      const isId = /^[0-9a-f-]{8,}$/i.test(filters.category) && filters.category.includes('-')
      items = items.filter((resource) => isId ? resource.category_id === filters.category : resource.categories?.name === filters.category)
    }
    if (filters.subject) items = items.filter((resource) => resource.subject_id === filters.subject)
    if (filters.level) items = items.filter((resource) => resource.academic_level === filters.level)
    if (filters.classLevel) items = items.filter((resource) => resource.class_level === filters.classLevel)
    if (filters.year) items = items.filter((resource) => resource.academic_year === Number(filters.year))
    if (filters.sort === 'popular') items.sort((a, b) => b.download_count - a.download_count)
    else if (filters.sort === 'alphabetical') items.sort((a, b) => a.title.localeCompare(b.title))
    else items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    const count = items.length
    const start = page * pageSize
    return { items: items.slice(start, start + pageSize), count }
  }
  if (isAppwriteModeEnabled()) return getAppwriteResources(filters)
  let query = client().from('resources').select('*,categories!inner(name),subjects(name)', { count: 'exact' })
  if (!filters.includeUnpublished) query = query.eq('status', 'published')
  if (filters.q) {
    const { data: matches, error: searchError } = await client().rpc('search_resource_ids', {
      search_query: filters.q.trim().slice(0, 120),
    })
    if (searchError) failRequest('Resource search is unavailable. Please try again.', searchError)
    const resourceIds = matches.map(({ resource_id }) => resource_id)
    if (resourceIds.length === 0) return { items: [], count: 0 }
    query = query.in('id', resourceIds)
  }
  if (filters.category) {
    query = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(filters.category)
      ? query.eq('category_id', filters.category)
      : query.eq('categories.name', filters.category)
  }
  if (filters.subject) query = query.eq('subject_id', filters.subject)
  if (filters.level) query = query.eq('academic_level', filters.level)
  if (filters.classLevel) query = query.eq('class_level', filters.classLevel)
  if (filters.year) query = query.eq('academic_year', Number(filters.year))
  if (filters.sort === 'popular') query = query.order('download_count', { ascending: false })
  else if (filters.sort === 'alphabetical') query = query.order('title', { ascending: true })
  else query = query.order('created_at', { ascending: false })
  const { data, error, count } = await query.range(page * pageSize, page * pageSize + pageSize - 1)
  if (error) failRequest('Resources could not be loaded. Please try again.', error)
  return { items: data as Resource[], count: count ?? 0 }
}

export async function getResource(id: string): Promise<Resource | null> {
  if (isDemoModeEnabled()) {
    const resource = getDemoState().resources.find((entry) => entry.id === id && entry.status === 'published')
    return resource ?? null
  }
  if (isAppwriteModeEnabled()) return getAppwriteResource(id)
  const { data, error } = await client().from('resources').select('*,categories!inner(name),subjects(name)').eq('id', id).eq('status', 'published').maybeSingle()
  if (error) failRequest('This resource could not be opened. Please try again.', error)
  return data as Resource | null
}

export async function getSignedFileUrl(path: string): Promise<string> {
  if (isDemoModeEnabled()) {
    const resource = getDemoState().resources.find((entry) => entry.file_path === path)
    if (!resource) throw new Error('This demo document could not be opened.')
    return getDemoFileUrl(resource.id, resource.title)
  }
  if (isAppwriteModeEnabled()) return getAppwriteFileViewUrl(path)
  const { data, error } = await client().storage.from('documents').createSignedUrl(path, 3600)
  if (error) failRequest('This document could not be opened. Please try again later.', error)
  return data.signedUrl
}

export async function getSignedCoverUrl(path: string): Promise<string> {
  if (isDemoModeEnabled()) {
    throw new Error('Demo covers are not available.')
  }
  if (isAppwriteModeEnabled()) return getAppwriteFileViewUrl(path)
  const { data, error } = await client().storage.from('covers').createSignedUrl(path, 3600)
  if (error) failRequest('This cover image could not be opened. Please try again later.', error)
  return data.signedUrl
}

export async function recordDownload(resourceId: string): Promise<void> {
  if (isDemoModeEnabled()) {
    const state = getDemoState()
    setDemoState({ resources: state.resources.map((resource) => resource.id === resourceId ? { ...resource, download_count: resource.download_count + 1 } : resource) })
    return
  }
  if (isAppwriteModeEnabled()) {
    const result = await pfTrackDownload(resourceId)
    if (!result.ok) {
      console.error('SOMA SMART download tracking failed', result.error)
    }
    return
  }
  const { error } = await client().rpc('record_download', { resource_uuid: resourceId })
  if (error) failRequest('This download could not be recorded. Please try again.', error)
}

export async function downloadResourceFile(resource: Pick<Resource, 'id' | 'file_path' | 'title'>): Promise<boolean> {
  if (isAppwriteModeEnabled()) return appwriteDownloadResourceFile(resource)
  const signedUrl = await getSignedFileUrl(resource.file_path)
  const response = await fetch(signedUrl)
  if (!response.ok) throw new Error('The document could not be downloaded. Please try again.')
  const file = await response.blob()
  let trackingSucceeded = true
  try {
    await recordDownload(resource.id)
  } catch (cause) {
    trackingSucceeded = false
    console.error('SOMA SMART download tracking failed', cause)
  }
  const objectUrl = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = `${resource.title}.${resource.file_path.split('.').pop() ?? 'file'}`
  anchor.rel = 'noopener noreferrer'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
  return trackingSucceeded
}

export async function getAdminDashboardStats(): Promise<AdminDashboardStats> {
  if (isDemoModeEnabled()) return getDemoStats()
  if (isAppwriteModeEnabled()) return getAppwriteDashboardStats()
  const { data, error } = await client().rpc('admin_dashboard_stats_v2')
  if (error) failRequest('Dashboard statistics could not be loaded. Please try again.', error)
  if (!data[0]) throw new Error('Dashboard statistics are unavailable. Sign in again.')
  return data[0]
}

export async function getAdminProfiles(): Promise<AdminProfile[]> {
  if (isDemoModeEnabled()) return [...getDemoState().profiles]
  if (isAppwriteModeEnabled()) return getAppwriteAdminProfiles()
  const { data, error } = await client().from('profiles').select('id,full_name,role,created_at').order('created_at', { ascending: true })
  if (error) failRequest('Administrator accounts could not be loaded. Please try again.', error)
  return data
}

export async function setProfileRole(id: string, role: 'student' | 'admin'): Promise<void> {
  if (isDemoModeEnabled()) {
    const state = getDemoState()
    setDemoState({ profiles: state.profiles.map((item) => item.id === id ? { ...item, role } : item) })
    return
  }
  if (isAppwriteModeEnabled()) {
    throw new Error('Administrator access is managed through Appwrite team membership. Change this account in the Appwrite Console.')
  }
  const { error } = await client().rpc('set_profile_role', { profile_uuid: id, new_role: role })
  if (error) failRequest('The account role could not be changed. Please try again.', error)
}

export async function setAdminProfileName(name: string): Promise<void> {
  if (isDemoModeEnabled()) {
    const state = getDemoState()
    setDemoState({ profiles: state.profiles.map((item) => item.id === state.profiles.find((p) => p.full_name === name)?.id ? { ...item, full_name: name.trim() } : item) })
    return
  }
  if (isAppwriteModeEnabled()) {
    if (!appwriteAccount) throw new Error('Appwrite authentication is not configured.')
    await appwriteAccount.updateName(name.trim())
    return
  }
  const { error } = await client().rpc('set_admin_profile_name', { new_full_name: name.trim() })
  if (error) failRequest('Your profile name could not be updated. Please try again.', error)
}

export async function getReports(): Promise<ResourceReport[]> {
  if (isDemoModeEnabled()) return [...getDemoState().reports]
  if (isAppwriteModeEnabled()) {
    const result = await pfGetReports()
    if (!result.ok) {
      throw new Error(result.error || 'Resource reports could not be loaded.')
    }
    return result.data?.reports ?? []
  }
  const { data, error } = await client().from('reports').select('*,resources(title)').order('created_at', { ascending: false }).limit(100)
  if (error) failRequest('Resource reports could not be loaded. Please try again.', error)
  return data as ResourceReport[]
}

export async function createReport(resourceId: string, reason: string, description: string): Promise<void> {
  if (isDemoModeEnabled()) {
    const state = getDemoState()
    const resource = state.resources.find((entry) => entry.id === resourceId)
    setDemoState({ reports: [{ id: `demo-report-${Date.now()}`, resource_id: resourceId, reason: reason.trim(), description: description.trim() || null, status: 'open', created_at: new Date().toISOString(), resources: resource ? { title: resource.title } : null }, ...state.reports] })
    return
  }
  if (isAppwriteModeEnabled()) {
    const result = await pfCreateReport(resourceId, reason, description)
    if (!result.ok) {
      throw new Error(result.error || 'Your report could not be submitted.')
    }
    return
  }
  const { error } = await client().rpc('submit_resource_report', {
    resource_uuid: resourceId,
    report_reason: reason.trim(),
    report_description: description.trim() || null,
  })
  if (error) failRequest('Your report could not be submitted. Please try again.', error)
}

export async function setReportStatus(id: string, status: ReportRow['status']): Promise<void> {
  if (isDemoModeEnabled()) {
    return
  }
  if (isAppwriteModeEnabled()) {
    const result = await pfSetReportStatus(id, status)
    if (!result.ok) {
      throw new Error(result.error || 'The report status could not be changed.')
    }
    return
  }
  const { error } = await client().from('reports').update({ status }).eq('id', id)
  if (error) failRequest('The report status could not be changed. Please try again.', error)
}

export async function submitContactMessage(input: {
  fullName: string
  email: string
  subject: string
  message: string
}): Promise<void> {
  if (isDemoModeEnabled()) {
    const state = getDemoState()
    setDemoState({ contactMessages: [{ id: `demo-msg-${Date.now()}`, full_name: input.fullName.trim(), email: input.email.trim(), subject: input.subject.trim(), message: input.message.trim(), status: 'new', created_at: new Date().toISOString() }, ...state.contactMessages] })
    return
  }
  if (isAppwriteModeEnabled()) {
    const result = await pfSubmitContactMessage(input)
    if (!result.ok) {
      throw new Error(result.error || 'Your message could not be submitted.')
    }
    return
  }
  const { error } = await client().rpc('submit_contact_message', {
    sender_name: input.fullName.trim(),
    sender_email: input.email.trim(),
    message_subject: input.subject.trim(),
    message_body: input.message.trim(),
  })
  if (error) failRequest('Your message could not be submitted. Please check the form and try again later.', error)
}

export async function getContactMessages(): Promise<ContactMessage[]> {
  if (isDemoModeEnabled()) return [...getDemoState().contactMessages]
  if (isAppwriteModeEnabled()) {
    const result = await pfGetContactMessages()
    if (!result.ok) {
      throw new Error(result.error || 'Contact messages could not be loaded.')
    }
    return result.data?.messages ?? []
  }
  const { data, error } = await client().from('contact_messages').select('*').order('created_at', { ascending: false }).limit(100)
  if (error) failRequest('Contact messages could not be loaded. Please try again.', error)
  return data
}

export async function setContactMessageStatus(id: string, status: ContactMessage['status']): Promise<void> {
  if (isDemoModeEnabled()) {
    return
  }
  if (isAppwriteModeEnabled()) {
    const result = await pfSetContactMessageStatus(id, status)
    if (!result.ok) {
      throw new Error(result.error || 'The contact message status could not be changed.')
    }
    return
  }
  const { error } = await client().rpc('set_contact_message_status', { message_uuid: id, new_status: status })
  if (error) failRequest('The contact message status could not be changed. Please try again.', error)
}

export type UploadProgress = { percent: number; status: string }
export type UploadOptions = {
  signal: AbortSignal
  onProgress: (progress: UploadProgress) => void
}

function throwIfUploadCanceled(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Upload canceled.', 'AbortError')
}

async function removeAppwriteUploads(fileIds: string[]): Promise<void> {
  const results = await Promise.allSettled(fileIds.map(appwriteDeleteFile))
  const failures = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected')
  if (failures.length > 0) {
    console.error('SOMA SMART temporary Appwrite file cleanup failed', failures.map((failure) => failure.reason))
    throw new Error('The operation failed and an uploaded file could not be removed. Contact an administrator.')
  }
}

function uploadStorageFile(
  database: ReturnType<typeof client>,
  bucket: 'documents' | 'covers',
  path: string,
  file: File,
  contentType: string,
  options: UploadOptions,
  progressRange: { start: number; end: number; status: string },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    const abort = () => request.abort()
    const removeAbortListener = () => options.signal.removeEventListener('abort', abort)
    const fail = (cause: unknown, message: string) => {
      removeAbortListener()
      console.error(`SOMA SMART ${bucket} upload failed`, cause)
      reject(new Error(message))
    }

    options.signal.addEventListener('abort', abort, { once: true })
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const ratio = event.total ? event.loaded / event.total : 0
        options.onProgress({
          percent: Math.round(progressRange.start + ratio * (progressRange.end - progressRange.start)),
          status: progressRange.status,
        })
      }
    }
    request.onerror = () => fail(new Error('Network request failed'), 'Upload failed. Check your connection and try again.')
    request.onabort = () => {
      removeAbortListener()
      reject(new DOMException('Upload canceled.', 'AbortError'))
    }
    request.onload = () => {
      removeAbortListener()
      if (request.status >= 200 && request.status < 300) {
        resolve()
        return
      }
      let detail = `Storage request failed with status ${request.status}.`
      try {
        const response = JSON.parse(request.responseText) as { message?: string; error?: string }
        detail = response.message ?? response.error ?? detail
      } catch {
        // Keep the status-based error when Storage returns a non-JSON response.
      }
      console.error(`SOMA SMART ${bucket} upload returned an error`, detail)
      reject(new Error(detail))
    }

    void database.auth.getSession().then(({ data, error }) => {
      if (error) {
        fail(error, 'Your administrator session could not be verified. Sign in again.')
        return
      }
      if (!data.session) {
        fail(new Error('No active session'), 'Your administrator session has expired. Sign in again.')
        return
      }
      if (options.signal.aborted) {
        request.abort()
        return
      }
      const objectPath = path.split('/').map(encodeURIComponent).join('/')
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
      const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY
      if (!supabaseUrl || !supabaseKey) {
        fail(new Error('Supabase storage configuration is missing'), 'Supabase storage is not configured. Please try again later.')
        return
      }
      request.open('POST', `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${bucket}/${objectPath}`)
      request.setRequestHeader('apikey', supabaseKey)
      request.setRequestHeader('authorization', `Bearer ${data.session.access_token}`)
      request.setRequestHeader('content-type', contentType)
      request.setRequestHeader('x-upsert', 'false')
      request.send(file)
    }).catch((cause: unknown) => fail(cause, 'Your administrator session could not be verified. Sign in again.'))
  })
}

async function uploadDocument(
  database: ReturnType<typeof client>,
  file: File,
  resourceId: string,
  options: UploadOptions,
  progressRange: { start: number; end: number; status: string },
) {
  if (file.size <= 0 || file.size > 50 * 1024 * 1024) throw new Error('Choose a document no larger than 50 MB.')
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (!extension || !['pdf', 'docx', 'pptx'].includes(extension)) throw new Error('Only PDF, DOCX and PPTX documents are supported.')
  if (options.signal.aborted) throw new DOMException('Upload canceled.', 'AbortError')
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  const isPdf = extension === 'pdf' && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
  const isOfficeDocument = ['docx', 'pptx'].includes(extension) && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
  if (!isPdf && !isOfficeDocument) throw new Error('The document contents do not match a valid PDF, DOCX or PPTX file.')
  const path = `${resourceId}/${crypto.randomUUID()}.${extension}`
  const contentType = extension === 'pdf'
    ? 'application/pdf'
    : extension === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  try {
    await uploadStorageFile(database, 'documents', path, file, contentType, options, progressRange)
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') {
      const { error: cleanupError } = await database.storage.from('documents').remove([path])
      if (cleanupError) {
        console.error('SOMA SMART canceled document cleanup failed', cleanupError)
        throw new Error('The upload was canceled, but its partial file could not be removed. Contact an administrator.')
      }
    }
    throw cause
  }
  return { path, extension }
}

async function uploadCover(
  database: ReturnType<typeof client>,
  file: File | null | undefined,
  resourceId: string,
  options: UploadOptions,
  progressRange: { start: number; end: number; status: string },
) {
  if (!file) return null
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) throw new Error('Choose a cover image no larger than 5 MB.')
  if (options.signal.aborted) throw new DOMException('Upload canceled.', 'AbortError')
  const extension = file.name.split('.').pop()?.toLowerCase()
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const imageTypes = [
    { extension: 'jpg', matches: () => header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff, contentType: 'image/jpeg' },
    { extension: 'jpeg', matches: () => header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff, contentType: 'image/jpeg' },
    { extension: 'png', matches: () => header[0] === 0x89 && String.fromCharCode(...header.slice(1, 4)) === 'PNG', contentType: 'image/png' },
    { extension: 'webp', matches: () => String.fromCharCode(...header.slice(0, 4)) === 'RIFF' && String.fromCharCode(...header.slice(8, 12)) === 'WEBP', contentType: 'image/webp' },
  ]
  const imageType = imageTypes.find((type) => type.extension === extension && type.matches())
  if (!imageType) throw new Error('The image contents do not match a valid JPG, PNG or WEBP file.')
  const path = `${resourceId}/${crypto.randomUUID()}.${imageType.extension}`
  try {
    await uploadStorageFile(database, 'covers', path, file, imageType.contentType, options, progressRange)
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') {
      const { error: cleanupError } = await database.storage.from('covers').remove([path])
      if (cleanupError) {
        console.error('SOMA SMART canceled cover cleanup failed', cleanupError)
        throw new Error('The upload was canceled, but its partial cover image could not be removed. Contact an administrator.')
      }
    }
    throw cause
  }
  return path
}

export async function addResource(input: {
  title: string; description: string; categoryId: string; subjectId: string; academicLevel: string
  classLevel: string; academicYear: number | null; author: string; publisher: string; keywords: string[]
  file: File; coverImage?: File | null; published: boolean
}, options: UploadOptions): Promise<{ title: string }> {
  if (isDemoModeEnabled()) {
    // Demo mode handled in App.tsx applyDemoState
    return { title: input.title.trim() }
  }
  if (isAppwriteModeEnabled()) {
    const awUser = await appwriteAccount!.get()
    if (!awUser) throw new Error('Your administrator session has expired. Sign in again.')
    const isAdmin = await appwriteVerifyAdminMembership()
    if (!isAdmin) throw new Error('Access denied. Only authorized administrators can upload resources.')
    const uploadedFileIds: string[] = []
    const onProgress = (percent: number) => options.onProgress({
      percent,
      status: options.signal.aborted ? 'Cancellation requested. Finishing the current file transfer…' : 'Uploading…',
    })
    try {
      throwIfUploadCanceled(options.signal)
      const docFile = await appwriteUploadFile(input.file, input.published ? 'published' : 'draft', onProgress)
      uploadedFileIds.push(docFile.fileId)
      throwIfUploadCanceled(options.signal)
      let coverId: string | null = null
      if (input.coverImage) {
        const covFile = await appwriteUploadFile(input.coverImage, input.published ? 'published' : 'draft', onProgress)
        uploadedFileIds.push(covFile.fileId)
        coverId = covFile.fileId
      }
      throwIfUploadCanceled(options.signal)
      options.onProgress({ percent: 97, status: 'Saving resource details.' })
      await appwriteAddResource({
        title: input.title, description: input.description, categoryId: input.categoryId, subjectId: input.subjectId,
        academicLevel: input.academicLevel, classLevel: input.classLevel, academicYear: input.academicYear,
        author: input.author, publisher: input.publisher, keywords: input.keywords,
        fileId: docFile.fileId, coverFileId: coverId, published: input.published,
        fileFormat: input.file.name.split('.').pop()?.toLowerCase() ?? 'pdf',
        fileSize: input.file.size,
      }, awUser.$id)
    } catch (cause) {
      await removeAppwriteUploads(uploadedFileIds)
      throw cause
    }
    return { title: input.title.trim() }
  }
  const database = client()
  const { data: { user }, error: userError } = await database.auth.getUser()
  if (userError) failRequest('Your administrator session could not be verified. Sign in again.', userError)
  if (!user) throw new Error('Your administrator session has expired. Sign in again.')
  const resourceId = crypto.randomUUID()
  const documentEnd = input.coverImage ? 80 : 90
  const { path: filePath, extension } = await uploadDocument(
    database,
    input.file,
    resourceId,
    options,
    { start: 0, end: documentEnd, status: 'Uploading document…' },
  )
  let coverPath: string | null
  try {
    coverPath = await uploadCover(
      database,
      input.coverImage,
      resourceId,
      options,
      { start: documentEnd, end: 95, status: 'Uploading cover image…' },
    )
  } catch (cause) {
    const { error: cleanupError } = await database.storage.from('documents').remove([filePath])
    if (cleanupError) {
      console.error('SOMA SMART document cleanup after cover failure failed', cleanupError)
      throw new Error('The cover image failed to upload and the document could not be removed. Contact an administrator.')
    }
    throw cause
  }
  if (options.signal.aborted) {
    const { error: documentCleanupError } = await database.storage.from('documents').remove([filePath])
    const { error: coverCleanupError } = coverPath
      ? await database.storage.from('covers').remove([coverPath])
      : { error: null }
    if (documentCleanupError || coverCleanupError) {
      console.error('SOMA SMART canceled resource cleanup failed', documentCleanupError ?? coverCleanupError)
      throw new Error('The upload was canceled, but an uploaded file could not be removed. Contact an administrator.')
    }
    throw new DOMException('Upload canceled.', 'AbortError')
  }
  options.onProgress({ percent: 97, status: 'Saving resource details…' })
  const { error: insertError } = await database.from('resources').insert({
    id: resourceId,
    title: input.title.trim(),
    description: input.description.trim() || null,
    keywords: input.keywords,
    category_id: input.categoryId,
    subject_id: input.subjectId || null,
    academic_level: input.academicLevel,
    class_level: input.classLevel,
    academic_year: input.academicYear,
    author: input.author.trim() || null,
    publisher: input.publisher.trim() || null,
    cover_image_path: coverPath,
    file_path: filePath,
    file_format: extension,
    file_size: input.file.size,
    status: input.published ? 'published' : 'draft',
    uploaded_by: user.id,
  })
  if (insertError) {
    const { error: documentCleanupError } = await database.storage.from('documents').remove([filePath])
    const { error: coverCleanupError } = coverPath
      ? await database.storage.from('covers').remove([coverPath])
      : { error: null }
    console.error('SOMA SMART resource creation failed', insertError)
    if (documentCleanupError || coverCleanupError) {
      console.error('SOMA SMART uploaded file cleanup failed', documentCleanupError ?? coverCleanupError)
      throw new Error('The resource could not be saved and its uploaded file could not be removed. Contact an administrator.')
    }
    throw new Error('The resource could not be saved. Check the form and try again.')
  }
  return { title: input.title.trim() }
}

export async function updateResource(resource: Resource, input: {
  title: string; description: string; categoryId: string; subjectId: string; academicLevel: string
  classLevel: string; academicYear: number | null; author: string; publisher: string; keywords: string[]
  published: boolean; file?: File; coverImage?: File | null; removeCover?: boolean
}, options: UploadOptions): Promise<void> {
  if (isDemoModeEnabled()) {
    // Demo mode handled in App.tsx applyDemoState
    return
  }
  if (isAppwriteModeEnabled()) {
    const awUser = await appwriteAccount!.get()
    if (!awUser) throw new Error('Your administrator session has expired. Sign in again.')
    const isAdmin = await appwriteVerifyAdminMembership()
    if (!isAdmin) throw new Error('Access denied. Only authorized administrators can update resources.')
    let newFileId: string | undefined
    let newCoverId: string | undefined
    const uploadedFileIds: string[] = []
    let resourceUpdateStarted = false
    const onProgress = (percent: number) => options.onProgress({
      percent,
      status: options.signal.aborted ? 'Cancellation requested. Finishing the current file transfer…' : 'Uploading…',
    })
    try {
      if (input.file) {
        throwIfUploadCanceled(options.signal)
        const docFile = await appwriteUploadFile(input.file, input.published ? 'published' : 'draft', onProgress)
        uploadedFileIds.push(docFile.fileId)
        newFileId = docFile.fileId
      }
      if (input.coverImage) {
        throwIfUploadCanceled(options.signal)
        const covFile = await appwriteUploadFile(input.coverImage, input.published ? 'published' : 'draft', onProgress)
        uploadedFileIds.push(covFile.fileId)
        newCoverId = covFile.fileId
      }
      throwIfUploadCanceled(options.signal)
      options.onProgress({ percent: 97, status: 'Saving resource details.' })
      resourceUpdateStarted = true
      await appwriteUpdateResource({
        id: resource.id,
        title: input.title, description: input.description, categoryId: input.categoryId, subjectId: input.subjectId,
        academicLevel: input.academicLevel, classLevel: input.classLevel, academicYear: input.academicYear,
        author: input.author, publisher: input.publisher, keywords: input.keywords,
        fileId: newFileId, coverFileId: input.removeCover ? null : newCoverId, published: input.published,
        fileFormat: input.file?.name.split('.').pop()?.toLowerCase(),
        fileSize: input.file?.size,
      }, awUser.$id)
    } catch (cause) {
      if (!resourceUpdateStarted) await removeAppwriteUploads(uploadedFileIds)
      throw cause
    }
    try {
      if (newFileId && resource.file_path) await appwriteDeleteFile(resource.file_path)
      if ((newCoverId || input.removeCover) && resource.cover_image_path) {
        await appwriteDeleteFile(resource.cover_image_path)
      }
    } catch (cause) {
      console.error('SOMA SMART previous Appwrite resource files could not be removed', cause)
      throw new Error('The resource was updated, but a previous file could not be removed. Contact an administrator.')
    }
    return
  }
  const database = client()
  const uploadCount = Number(Boolean(input.file)) + Number(Boolean(input.coverImage))
  const documentEnd = uploadCount === 2 ? 80 : 90
  const replacement = input.file
    ? await uploadDocument(database, input.file, resource.id, options, { start: 0, end: documentEnd, status: 'Uploading replacement document…' })
    : null
  let replacementCover: string | null = null
  try {
    replacementCover = await uploadCover(database, input.coverImage, resource.id, options, {
      start: replacement ? documentEnd : 0,
      end: uploadCount === 2 ? 95 : 90,
      status: 'Uploading cover image…',
    })
  } catch (cause) {
    if (replacement) {
      const { error: cleanupError } = await database.storage.from('documents').remove([replacement.path])
      if (cleanupError) {
        console.error('SOMA SMART replacement document cleanup failed', cleanupError)
        throw new Error('The cover image failed to upload and the replacement document could not be removed. Contact an administrator.')
      }
    }
    throw cause
  }
  if (options.signal.aborted) {
    const { error: documentCleanupError } = replacement
      ? await database.storage.from('documents').remove([replacement.path])
      : { error: null }
    const { error: coverCleanupError } = replacementCover
      ? await database.storage.from('covers').remove([replacementCover])
      : { error: null }
    if (documentCleanupError || coverCleanupError) {
      console.error('SOMA SMART canceled replacement cleanup failed', documentCleanupError ?? coverCleanupError)
      throw new Error('The upload was canceled, but a replacement file could not be removed. Contact an administrator.')
    }
    throw new DOMException('Upload canceled.', 'AbortError')
  }
  options.onProgress({ percent: 97, status: 'Saving resource details…' })
  const { error } = await database.from('resources').update({
    title: input.title.trim(),
    description: input.description.trim() || null,
    keywords: input.keywords,
    category_id: input.categoryId,
    subject_id: input.subjectId || null,
    academic_level: input.academicLevel,
    class_level: input.classLevel,
    academic_year: input.academicYear,
    author: input.author.trim() || null,
    publisher: input.publisher.trim() || null,
    status: input.published ? 'published' : 'draft',
    ...(replacement ? { file_path: replacement.path, file_format: replacement.extension, file_size: input.file?.size ?? resource.file_size } : {}),
    ...(replacementCover ? { cover_image_path: replacementCover } : input.removeCover ? { cover_image_path: null } : {}),
  }).eq('id', resource.id)
  if (error) {
    let cleanupFailed = false
    if (replacement) {
      const { error: cleanupError } = await database.storage.from('documents').remove([replacement.path])
      if (cleanupError) { cleanupFailed = true; console.error('SOMA SMART replacement file cleanup failed', cleanupError) }
    }
    if (replacementCover) {
      const { error: cleanupError } = await database.storage.from('covers').remove([replacementCover])
      if (cleanupError) { cleanupFailed = true; console.error('SOMA SMART replacement cover cleanup failed', cleanupError) }
    }
    if (cleanupFailed) failRequest('The resource could not be updated and a replacement file could not be removed. Contact an administrator.', error)
    failRequest('The resource could not be updated. Check the form and try again.', error)
  }
  if (replacement) {
    const { error: cleanupError } = await database.storage.from('documents').remove([resource.file_path])
    if (cleanupError) {
      console.error('SOMA SMART old file cleanup failed', cleanupError)
      throw new Error('The resource was updated, but its previous file could not be removed. Contact an administrator.')
    }
  }
  if ((replacementCover || input.removeCover) && resource.cover_image_path) {
    const { error: cleanupError } = await database.storage.from('covers').remove([resource.cover_image_path])
    if (cleanupError) {
      console.error('SOMA SMART old cover cleanup failed', cleanupError)
      throw new Error('The resource was updated, but its previous cover image could not be removed. Contact an administrator.')
    }
  }
}

export async function setResourcePublished(id: string, published: boolean): Promise<void> {
  if (isDemoModeEnabled()) {
    // Demo mode handled in App.tsx applyDemoState
    return
  }
  if (isAppwriteModeEnabled()) return appwriteSetResourcePublished(id, published)
  const { error } = await client().from('resources').update({ status: published ? 'published' : 'draft' }).eq('id', id)
  if (error) failRequest('The publication status could not be changed. Please try again.', error)
}

export async function createCategory(name: string, description: string): Promise<void> {
  if (isDemoModeEnabled()) {
    // Demo mode handled in App.tsx applyDemoState
    return
  }
  if (isAppwriteModeEnabled()) {
    const result = await pfCreateCategory(name, description)
    if (!result.ok) {
      throw new Error(result.error || 'The category could not be added.')
    }
    return
  }
  const { error } = await client().from('categories').insert({ name: name.trim(), description: description.trim() || null })
  if (error) failRequest('The category could not be added. Check that its name is unique.', error)
}

export async function setCategoryActive(id: string, active: boolean): Promise<void> {
  if (isDemoModeEnabled()) {
    // Demo mode handled in App.tsx applyDemoState
    return
  }
  if (isAppwriteModeEnabled()) {
    const result = await pfToggleCategoryActive(id, active)
    if (!result.ok) {
      throw new Error(result.error || 'The category status could not be changed.')
    }
    return
  }
  const { error } = await client().from('categories').update({ is_active: active }).eq('id', id)
  if (error) failRequest('The category status could not be changed. Please try again.', error)
}

export async function removeCategory(id: string): Promise<void> {
  if (isDemoModeEnabled()) {
    // Demo mode handled in App.tsx applyDemoState
    return
  }
  if (isAppwriteModeEnabled()) {
    const result = await pfRemoveCategory(id)
    if (!result.ok) {
      throw new Error(result.error || 'The category could not be removed.')
    }
    return
  }
  const { error } = await client().from('categories').delete().eq('id', id)
  if (error) failRequest('The category could not be removed. It may still be assigned to resources.', error)
}

export async function createSubject(name: string, academicLevel: string): Promise<void> {
  if (isDemoModeEnabled()) {
    // Demo mode handled in App.tsx applyDemoState
    return
  }
  if (isAppwriteModeEnabled()) {
    const appwriteLevel = academicLevel === 'Ordinary Level (O-Level)'
      ? 'O-Level'
      : academicLevel === 'Advanced Level (A-Level)'
        ? 'A-Level'
        : academicLevel
    const result = await pfCreateSubject(name, appwriteLevel)
    if (!result.ok) {
      throw new Error(result.error || 'The subject could not be added.')
    }
    return
  }
  const { error } = await client().from('subjects').insert({ name: name.trim(), academic_level: academicLevel })
  if (error) failRequest('The subject could not be added. Check that this subject and level are not already listed.', error)
}

export async function setSubjectActive(id: string, active: boolean): Promise<void> {
  if (isDemoModeEnabled()) {
    // Demo mode handled in App.tsx applyDemoState
    return
  }
  if (isAppwriteModeEnabled()) {
    const result = await pfToggleSubjectActive(id, active)
    if (!result.ok) {
      throw new Error(result.error || 'The subject status could not be changed.')
    }
    return
  }
  const { error } = await client().from('subjects').update({ is_active: active }).eq('id', id)
  if (error) failRequest('The subject status could not be changed. Please try again.', error)
}

export async function deleteResource(resource: Resource): Promise<void> {
  if (isDemoModeEnabled()) {
    // Demo mode handled in App.tsx applyDemoState
    return
  }
  if (isAppwriteModeEnabled()) return appwriteDeleteResource(resource.id, resource.file_path, resource.cover_image_path ?? undefined)
  const database = client()
  const { error: deleteError } = await database.from('resources').delete().eq('id', resource.id)
  if (deleteError) failRequest('The resource could not be deleted. Please try again.', deleteError)
  if (resource.file_path) {
    const { error: storageError } = await database.storage.from('documents').remove([resource.file_path])
    if (storageError) {
      console.error('SOMA SMART stored file cleanup failed', storageError)
      throw new Error('The resource record was deleted, but a stored file could not be removed. Contact an administrator.')
    }
  }
  if (resource.cover_image_path) {
    const { error: storageError } = await database.storage.from('covers').remove([resource.cover_image_path])
    if (storageError) {
      console.error('SOMA SMART cover cleanup failed', storageError)
      throw new Error('The resource was deleted, but its cover image could not be removed. Contact an administrator.')
    }
  }
}
