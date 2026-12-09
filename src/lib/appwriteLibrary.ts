import {
  appwriteAccount,
  appwriteDatabases,
  appwriteStorage,
  appwriteConfigured,
} from './appwrite'
import { isAppwriteModeEnabled, APPWRITE_CONFIG } from './appwriteConfig'
import {
  APPWRITE_SCHEMA,
  mapResource,
  mapCategory,
  mapSubject,
  mapProfile,
  type AppwriteDocument,
} from './appwriteSchema'
import { pfGetAdminSubjects, pfGetPublicSubjects, pfTrackDownload } from './appwriteFunctions'
import type {
  Category,
  Resource,
  ResourceFilters,
  Subject,
  AdminProfile,
  AdminDashboardStats,
  UploadProgress,
} from './library'
import { Query, Permission, Role, ID } from 'appwrite'

const f = APPWRITE_SCHEMA.fields
const categoryNameAliases: Record<string, string[]> = {
  'past examination papers': ['past papers'],
}

function categoryNameMatches(categoryName: string, requestedName: string): boolean {
  const category = categoryName.trim().toLowerCase()
  const requested = requestedName.trim().toLowerCase()
  return category === requested
    || categoryNameAliases[requested]?.includes(category) === true
    || categoryNameAliases[category]?.includes(requested) === true
}

function requireAppwrite() {
  if (!isAppwriteModeEnabled()) {
    throw new Error('Appwrite backend is not enabled. Set VITE_APPWRITE_MODE=true in development.')
  }
  if (!appwriteConfigured) {
    throw new Error('Appwrite is not configured. Add Appwrite environment variables.')
  }
  if (!appwriteDatabases || !appwriteStorage || !appwriteAccount) {
    throw new Error('Appwrite client not initialized.')
  }
}

/**
 * Build document permissions based on resource status.
 * Published resources: public read + admin write/delete.
 * Draft/archived: admin read/write/delete only.
 */
function resourceDocumentPermissions(status: string): string[] {
  const isPublished = status === 'published'
  return [
    Permission.read(Role.team(APPWRITE_CONFIG.team.admins)),
    ...(isPublished ? [Permission.read(Role.any())] : []),
    Permission.write(Role.team(APPWRITE_CONFIG.team.admins)),
    Permission.delete(Role.team(APPWRITE_CONFIG.team.admins)),
    Permission.update(Role.team(APPWRITE_CONFIG.team.admins)),
  ].flat()
}

/**
 * Build file permissions based on resource status.
 * Published files: public read (students can download).
 * Draft/archived files: admin read only.
 */
function filePermissions(status: string): string[] {
  const isPublished = status === 'published'
  return [
    Permission.read(Role.team(APPWRITE_CONFIG.team.admins)),
    ...(isPublished ? [Permission.read(Role.any())] : []),
    Permission.write(Role.team(APPWRITE_CONFIG.team.admins)),
    Permission.delete(Role.team(APPWRITE_CONFIG.team.admins)),
  ].flat()
}

async function updateResourceFilePermissions(fileIds: Array<string | null | undefined>, status: string): Promise<void> {
  const uniqueFileIds = [...new Set(fileIds.filter((fileId): fileId is string => Boolean(fileId)))]
  for (const fileId of uniqueFileIds) {
    await appwriteStorage!.updateFile({
      bucketId: APPWRITE_CONFIG.storage.bucketId,
      fileId,
      permissions: filePermissions(status),
    })
  }
}

// ── Categories ──────────────────────────────────────────────

export async function getAppwriteCategories(includeInactive = false): Promise<Category[]> {
  requireAppwrite()
  const queries: string[] = [Query.limit(1000), Query.orderAsc(f.categories.name)]
  if (!includeInactive) {
    queries.push(Query.equal('is_active', true))
  }
  try {
    const { documents } = await appwriteDatabases!.listDocuments(
      APPWRITE_CONFIG.databaseId,
      APPWRITE_CONFIG.collections.categories,
      queries
    )
    return documents.map(mapCategory)
  } catch (cause) {
    const err = cause as { code?: number }
    if (err?.code === 401) {
      const endpoint = (import.meta.env.VITE_APPWRITE_ENDPOINT || '').trim().replace(/\/$/, '')
      const projectId = (import.meta.env.VITE_APPWRITE_PROJECT_ID || '').trim()
      const params = new URLSearchParams()
      ;[
        JSON.stringify({ method: 'limit', values: [1000] }),
        JSON.stringify({ method: 'orderAsc', attribute: f.categories.name }),
        ...(includeInactive ? [] : [JSON.stringify({ method: 'equal', attribute: 'is_active', values: [true] })]),
      ].forEach((q, i) => params.set(`queries[${i}]`, q))
      const url = `${endpoint}/databases/${APPWRITE_CONFIG.databaseId}/collections/${APPWRITE_CONFIG.collections.categories}/documents?${params.toString()}`
      const res = await fetch(url, { method: 'GET', credentials: 'omit', headers: { 'X-Appwrite-Project': projectId } })
      if (res.ok) {
        const body = await res.json().catch(() => null)
        if (Array.isArray(body?.documents)) return body.documents.map(mapCategory)
      }
    }
    throw cause
  }
}

export async function getAppwriteSubjects(includeInactive = false): Promise<Subject[]> {
  requireAppwrite()
  const queries: string[] = [Query.limit(1000), Query.orderAsc(f.subjects.name)]
  if (!includeInactive) {
    queries.push(Query.equal('is_active', true))
  }
  try {
    const { documents } = await appwriteDatabases!.listDocuments(
      APPWRITE_CONFIG.databaseId,
      APPWRITE_CONFIG.collections.subjects,
      queries
    )
    return documents.map(mapSubject)
  } catch (cause) {
    const err = cause as { code?: number }
    if (err?.code === 401) {
      const endpoint = (import.meta.env.VITE_APPWRITE_ENDPOINT || '').trim().replace(/\/$/, '')
      const projectId = (import.meta.env.VITE_APPWRITE_PROJECT_ID || '').trim()
      const params = new URLSearchParams()
      ;[
        JSON.stringify({ method: 'limit', values: [1000] }),
        JSON.stringify({ method: 'orderAsc', attribute: f.subjects.name }),
        ...(includeInactive ? [] : [JSON.stringify({ method: 'equal', attribute: 'is_active', values: [true] })]),
      ].forEach((q, i) => params.set(`queries[${i}]`, q))
      const url = `${endpoint}/databases/${APPWRITE_CONFIG.databaseId}/collections/${APPWRITE_CONFIG.collections.subjects}/documents?${params.toString()}`
      const res = await fetch(url, { method: 'GET', credentials: 'omit', headers: { 'X-Appwrite-Project': projectId } })
      if (res.ok) {
        const body = await res.json().catch(() => null)
        if (Array.isArray(body?.documents)) return body.documents.map(mapSubject)
      }
    }
    throw cause
  }
}

export async function getAppwriteResources(filters: ResourceFilters = {}): Promise<{ items: Resource[]; count: number }> {
  requireAppwrite()
  const pageSize = filters.limit ?? 12
  const page = filters.page ?? 0
  const categories = await getAppwriteCategories(Boolean(filters.includeUnpublished))
  const selectedCategory = filters.category
    ? categories.find((category) => category.id === filters.category)
      ?? categories.find((category) => categoryNameMatches(category.name, filters.category!))
    : undefined
  if (filters.category && !selectedCategory) return { items: [], count: 0 }
  const queries: string[] = [Query.limit(pageSize), Query.offset(page * pageSize)]

  // Default to published-only unless includeUnpublished is set
  if (!filters.includeUnpublished) {
    queries.push(Query.equal(f.resources.status, 'published'))
  }

  if (filters.q) {
    queries.push(Query.search(f.resources.title, filters.q.trim()))
  }
  if (filters.category) {
    queries.push(Query.equal(f.resources.categoryId, selectedCategory!.id))
  }
  if (filters.subject) {
    queries.push(Query.equal(f.resources.subjectId, filters.subject))
  }
  if (filters.level) {
    queries.push(Query.equal(f.resources.academicLevel, filters.level))
  }
  if (filters.classLevel) {
    queries.push(Query.equal(f.resources.classLevel, filters.classLevel))
  }
  if (filters.year) {
    queries.push(Query.equal(f.resources.academicYear, Number(filters.year)))
  }

  if (filters.sort === 'popular') {
    queries.push(Query.orderDesc(f.resources.downloadCount))
  } else if (filters.sort === 'alphabetical') {
    queries.push(Query.orderAsc(f.resources.title))
  } else {
    queries.push(Query.orderDesc(f.resources.createdAt))
  }

  const { documents, total } = await appwriteDatabases!.listDocuments(
    APPWRITE_CONFIG.databaseId,
    APPWRITE_CONFIG.collections.resources,
    queries
  )
  if (documents.length === 0) return { items: [], count: total }

  const subjectResult = filters.includeUnpublished
    ? await pfGetAdminSubjects(true)
    : await pfGetPublicSubjects()
  if (!subjectResult.ok || !Array.isArray(subjectResult.data?.subjects)) {
    throw new Error(subjectResult.error || 'Subjects could not be loaded.')
  }
  const categoryNames = new Map<string, string>(categories.map((category) => [category.id, category.name]))
  const subjectNames = new Map<string, string>(
    subjectResult.data.subjects
      .filter((subject: unknown): subject is { id: string; name: string } =>
        typeof subject === 'object'
        && subject !== null
        && 'id' in subject && typeof subject.id === 'string'
        && 'name' in subject && typeof subject.name === 'string')
      .map((subject: { id: string; name: string }) => [subject.id, subject.name])
  )
  return {
    items: documents.map((doc) => {
      const categoryId = typeof doc[f.resources.categoryId] === 'string' ? doc[f.resources.categoryId] as string : ''
      const subjectId = typeof doc[f.resources.subjectId] === 'string' ? doc[f.resources.subjectId] as string : ''
      return mapResource(doc, categoryNames.get(categoryId) ?? null, subjectNames.get(subjectId) ?? null)
    }),
    count: total,
  }
}

export async function getAppwriteResource(id: string): Promise<Resource | null> {
  requireAppwrite()
  let raw: AppwriteDocument
  try {
    raw = await appwriteDatabases!.getDocument(
      APPWRITE_CONFIG.databaseId,
      APPWRITE_CONFIG.collections.resources,
      id
    ) as AppwriteDocument
  } catch (cause) {
    if (typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 404) return null
    throw cause
  }
  const resource = mapResource(raw)
  if (resource.status !== 'published') return null
  const [categories, subjectResult] = await Promise.all([
    getAppwriteCategories(),
    pfGetPublicSubjects(),
  ])
  if (!subjectResult.ok || !Array.isArray(subjectResult.data?.subjects)) {
    throw new Error(subjectResult.error || 'Subjects could not be loaded.')
  }
  const categoryName = categories.find((category) => category.id === resource.category_id)?.name ?? null
  const subjectName = subjectResult.data.subjects.find((subject: unknown) =>
    typeof subject === 'object'
    && subject !== null
    && 'id' in subject && subject.id === resource.subject_id
    && 'name' in subject
    && typeof subject.name === 'string')?.name ?? null
  return mapResource(raw, categoryName, subjectName)
}

// ── Storage / Files ─────────────────────────────────────────

export async function getAppwriteFileViewUrl(fileId: string): Promise<string> {
  requireAppwrite()
  const url = await appwriteStorage!.getFileView(
    APPWRITE_CONFIG.storage.bucketId,
    fileId
  )
  return url
}

export async function getAppwriteFileDownloadUrl(fileId: string): Promise<string> {
  requireAppwrite()
  const url = await appwriteStorage!.getFileDownload(
    APPWRITE_CONFIG.storage.bucketId,
    fileId
  )
  return url
}

export async function appwriteDownloadResourceFile(resource: Pick<Resource, 'id' | 'file_path' | 'title'>): Promise<boolean> {
  const downloadUrl = await getAppwriteFileDownloadUrl(resource.file_path)
  const response = await fetch(downloadUrl)
  if (!response.ok) throw new Error('The document could not be downloaded. Please try again.')
  const file = await response.blob()
  const tracking = await pfTrackDownload(resource.id)
  if (!tracking.ok) console.error('SOMA SMART download tracking failed', tracking.error)
  const objectUrl = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = `${resource.title}.${resource.file_path.split('.').pop() ?? 'file'}`
  anchor.rel = 'noopener noreferrer'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
  return tracking.ok
}

// ── Upload file to Appwrite Storage ─────────────────────────

export async function appwriteUploadFile(
  file: File,
  status: 'draft' | 'published' | 'archived',
  progressCallback?: (percent: number) => void
): Promise<{ fileId: string }> {
  requireAppwrite()
  const fileId = ID.unique()
  progressCallback?.(0)
  const { $id } = await appwriteStorage!.createFile({
    bucketId: APPWRITE_CONFIG.storage.bucketId,
    fileId,
    file,
    permissions: filePermissions(status),
    onProgress: (progress) => progressCallback?.(progress.progress),
  })
  if (progressCallback) progressCallback(100)
  return { fileId: $id }
}

export async function appwriteDeleteFile(fileId: string): Promise<void> {
  requireAppwrite()
  await appwriteStorage!.deleteFile(APPWRITE_CONFIG.storage.bucketId, fileId)
}

// ── Admin: Auth & Team Verification ─────────────────────────

export async function appwriteGetCurrentUser() {
  requireAppwrite()
  return appwriteAccount!.get()
}

export async function appwriteVerifyAdminMembership(): Promise<boolean> {
  requireAppwrite()
  try {
    const memberships = await appwriteAccount!.listMemberships()
    const teamIds = memberships.memberships.map((m) => m.teamId)
    const expectedTeam = APPWRITE_CONFIG.team.admins
    const matched = memberships.memberships.some((m) => m.teamId === expectedTeam && m.confirm === true)
    if (import.meta.env.DEV) {
      console.info('[SOMA SMART auth diag] membership check', {
        membershipCount: memberships.total ?? memberships.memberships.length,
        returnedTeamIds: JSON.stringify(teamIds),
        returnedConfirmFlags: JSON.stringify(memberships.memberships.map((m) => m.confirm === true)),
        expectedTeamConfigured: Boolean(expectedTeam),
        expectedTeamMatchesSomaAdmins: expectedTeam === 'soma_admins',
        hasTeamIdMatch: matched === true,
        finalMembershipVerificationResult: matched === true,
      })
    }
    return matched
  } catch (cause) {
    if (import.meta.env.DEV) {
      const err = cause as { code?: number; type?: string; message?: string; response?: { status?: number } }
      console.error('[SOMA SMART auth diag] membership check failed', {
        code: err?.code,
        type: err?.type,
        message: err?.message,
        status: err?.response?.status,
      })
    }
    return false
  }
}

// ── Dashboard Stats (aggregated client-side from documents) ─

export async function getAppwriteDashboardStats(): Promise<AdminDashboardStats> {
  requireAppwrite()
  const { documents } = await appwriteDatabases!.listDocuments(
    APPWRITE_CONFIG.databaseId,
    APPWRITE_CONFIG.collections.resources,
    [Query.limit(10000)]
  )
  const resources = documents.map((doc) => mapResource(doc))
  return {
    total_resources: resources.length,
    published_resources: resources.filter((r) => r.status === 'published').length,
    draft_resources: resources.filter((r) => r.status !== 'published').length,
    total_downloads: resources.reduce((sum, r) => sum + r.download_count, 0),
    textbook_resources: 0,
    past_papers: 0,
    study_notes: 0,
  }
}

export async function getAppwriteAdminProfiles(): Promise<AdminProfile[]> {
  requireAppwrite()
  const { documents } = await appwriteDatabases!.listDocuments(
    APPWRITE_CONFIG.databaseId,
    APPWRITE_CONFIG.collections.profiles,
    [Query.limit(1000), Query.orderAsc(f.profiles.createdAt)]
  )
  return documents.map(mapProfile)
}

// ── Resource CRUD ───────────────────────────────────────────

export async function appwriteUpdateResource(input: {
  id: string; title: string; description: string; categoryId: string; subjectId: string
  academicLevel: string; classLevel: string; academicYear: number | null
  author: string; publisher: string; keywords: string[]
  fileId?: string; coverFileId?: string | null; published: boolean
  fileFormat?: string; fileSize?: number
}, userId: string): Promise<void> {
  requireAppwrite()
  const status = input.published ? 'published' : 'draft'
  const existing = await appwriteDatabases!.getDocument(
    APPWRITE_CONFIG.databaseId,
    APPWRITE_CONFIG.collections.resources,
    input.id
  ) as AppwriteDocument
  const fileId = input.fileId ?? (typeof existing[f.resources.fileId] === 'string' ? existing[f.resources.fileId] as string : null)
  const coverFileId = input.coverFileId === undefined
    ? typeof existing[f.resources.coverFileId] === 'string' ? existing[f.resources.coverFileId] as string : null
    : input.coverFileId
  const removedFileIds = [
    existing[f.resources.fileId],
    existing[f.resources.coverFileId],
  ].filter((oldId): oldId is string => typeof oldId === 'string' && oldId !== fileId && oldId !== coverFileId)
  await updateResourceFilePermissions(removedFileIds, 'draft')
  if (!input.published) await updateResourceFilePermissions([fileId, coverFileId], status)
  const data: AppwriteDocument = {
    [f.resources.title]: input.title.trim(),
    [f.resources.description]: input.description.trim() || null,
    [f.resources.slug]: input.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    [f.resources.categoryId]: input.categoryId,
    [f.resources.subjectId]: input.subjectId || null,
    [f.resources.academicLevel]: input.academicLevel,
    [f.resources.classLevel]: input.classLevel,
    [f.resources.academicYear]: input.academicYear,
    [f.resources.author]: input.author.trim() || null,
    [f.resources.publisher]: input.publisher.trim() || null,
    [f.resources.status]: status,
    [f.resources.uploadedBy]: userId,
    [f.resources.isFeatured]: false,
    [f.resources.publishedAt]: input.published ? new Date().toISOString() : null,
    [f.resources.keywords]: input.keywords,
  }
  if (input.fileId) data[f.resources.fileId] = input.fileId
  if (input.coverFileId !== undefined) data[f.resources.coverFileId] = input.coverFileId ?? null
  if (input.fileFormat) data[f.resources.fileFormat] = input.fileFormat
  if (input.fileSize !== undefined) data[f.resources.fileSize] = input.fileSize

  await appwriteDatabases!.updateDocument(
    APPWRITE_CONFIG.databaseId,
    APPWRITE_CONFIG.collections.resources,
    input.id,
    data,
    resourceDocumentPermissions(status)
  )
  if (input.published) await updateResourceFilePermissions([fileId, coverFileId], status)
}

export async function appwriteAddResource(input: {
  title: string; description: string; categoryId: string; subjectId: string
  academicLevel: string; classLevel: string; academicYear: number | null
  author: string; publisher: string; keywords: string[]
  fileId: string; coverFileId?: string | null; published: boolean
  fileFormat: string; fileSize: number
}, userId: string): Promise<void> {
  requireAppwrite()
  const status = input.published ? 'published' : 'draft'
  const data: AppwriteDocument = {
    [f.resources.title]: input.title.trim(),
    [f.resources.description]: input.description.trim() || null,
    [f.resources.slug]: input.title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    [f.resources.categoryId]: input.categoryId,
    [f.resources.subjectId]: input.subjectId || null,
    [f.resources.academicLevel]: input.academicLevel,
    [f.resources.classLevel]: input.classLevel,
    [f.resources.academicYear]: input.academicYear,
    [f.resources.author]: input.author.trim() || null,
    [f.resources.publisher]: input.publisher.trim() || null,
    [f.resources.fileId]: input.fileId,
    [f.resources.coverFileId]: input.coverFileId || null,
    [f.resources.fileFormat]: input.fileFormat,
    [f.resources.fileSize]: input.fileSize,
    [f.resources.status]: status,
    [f.resources.downloadCount]: 0,
    [f.resources.uploadedBy]: userId,
    [f.resources.isFeatured]: false,
    [f.resources.publishedAt]: input.published ? new Date().toISOString() : null,
    [f.resources.keywords]: input.keywords,
  }

  await appwriteDatabases!.createDocument(
    APPWRITE_CONFIG.databaseId,
    APPWRITE_CONFIG.collections.resources,
    ID.unique(),
    data,
    resourceDocumentPermissions(status)
  )
}

export async function appwriteSetResourcePublished(id: string, published: boolean): Promise<void> {
  requireAppwrite()
  const status = published ? 'published' : 'draft'
  const resource = await appwriteDatabases!.getDocument(
    APPWRITE_CONFIG.databaseId,
    APPWRITE_CONFIG.collections.resources,
    id
  ) as AppwriteDocument
  const fileIds = [resource[f.resources.fileId], resource[f.resources.coverFileId]]
    .map((fileId) => typeof fileId === 'string' ? fileId : null)
  if (!published) await updateResourceFilePermissions(fileIds, status)
  const data: AppwriteDocument = {
    [f.resources.status]: status,
    ...(published ? { [f.resources.publishedAt]: new Date().toISOString() } : {}),
  }
  await appwriteDatabases!.updateDocument(
    APPWRITE_CONFIG.databaseId,
    APPWRITE_CONFIG.collections.resources,
    id,
    data,
    resourceDocumentPermissions(status)
  )
  if (published) await updateResourceFilePermissions(fileIds, status)
}

export async function appwriteDeleteResource(id: string, fileId?: string, coverFileId?: string): Promise<void> {
  requireAppwrite()
  await updateResourceFilePermissions([fileId, coverFileId], 'draft')
  await appwriteDatabases!.deleteDocument(
    APPWRITE_CONFIG.databaseId,
    APPWRITE_CONFIG.collections.resources,
    id
  )
  const cleanupFailures: unknown[] = []
  if (fileId) {
    try {
      await appwriteStorage!.deleteFile(APPWRITE_CONFIG.storage.bucketId, fileId)
    } catch (cause) {
      cleanupFailures.push(cause)
    }
  }
  if (coverFileId) {
    try {
      await appwriteStorage!.deleteFile(APPWRITE_CONFIG.storage.bucketId, coverFileId)
    } catch (cause) {
      cleanupFailures.push(cause)
    }
  }
  if (cleanupFailures.length > 0) {
    console.error('SOMA SMART deleted resource files could not be fully cleaned up', cleanupFailures)
    throw new Error('The resource record was deleted, but an associated file could not be removed. Contact an administrator.')
  }
}

// ── Reports & Contact (stubbed — Functions are Stage 3) ─────

export async function appwriteCreateReport(_resourceId: string, _reason: string, _description: string): Promise<void> {
  requireAppwrite()
  throw new Error('Resource reports require Appwrite Functions (Stage 3). Not yet implemented.')
}

export async function appwriteSubmitContactMessage(_input: {
  fullName: string; email: string; subject: string; message: string
}): Promise<void> {
  requireAppwrite()
  throw new Error('Contact messages require Appwrite Functions (Stage 3). Not yet implemented.')
}

export const appwriteUploadProgress: UploadProgress = { percent: 0, status: '' }
