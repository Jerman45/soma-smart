import { supabase } from './supabase'
import type { Database } from './database.types'

type CategoryRow = Database['public']['Tables']['categories']['Row']
type SubjectRow = Database['public']['Tables']['subjects']['Row']
type ResourceRow = Database['public']['Tables']['resources']['Row']

export type Category = CategoryRow & { resource_count: number | null }
export type Subject = Pick<SubjectRow, 'id' | 'name' | 'academic_level' | 'is_active'>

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


function client() {
  if (!supabase) throw new Error('The library is not connected yet. Configure Supabase to continue.')
  return supabase
}

function failRequest(message: string, cause: unknown): never {
  console.error('SOMA SMART data request failed', cause)
  throw new Error(message)
}

export async function getCategories(includeInactive = false): Promise<Category[]> {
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
  let query = client().from('subjects').select('id,name,academic_level,is_active').order('name')
  if (!includeInactive) query = query.eq('is_active', true)
  const { data, error } = await query
  if (error) failRequest('Subjects could not be loaded. Please try again.', error)
  return data
}

export async function getResources(filters: ResourceFilters = {}): Promise<{ items: Resource[]; count: number }> {
  const pageSize = filters.limit ?? 12
  const page = filters.page ?? 0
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
  const { data, error } = await client().from('resources').select('*,categories!inner(name),subjects(name)').eq('id', id).eq('status', 'published').maybeSingle()
  if (error) failRequest('This resource could not be opened. Please try again.', error)
  return data as Resource | null
}

export async function getSignedFileUrl(path: string): Promise<string> {
  const { data, error } = await client().storage.from('documents').createSignedUrl(path, 3600)
  if (error) failRequest('This document could not be opened. Please try again later.', error)
  return data.signedUrl
}

export async function getSignedCoverUrl(path: string): Promise<string> {
  const { data, error } = await client().storage.from('covers').createSignedUrl(path, 3600)
  if (error) failRequest('This cover image could not be opened. Please try again later.', error)
  return data.signedUrl
}

export async function recordDownload(resourceId: string): Promise<void> {
  const { error } = await client().rpc('record_download', { resource_uuid: resourceId })
  if (error) failRequest('This download could not be recorded. Please try again.', error)
}

export async function downloadResourceFile(resource: Pick<Resource, 'id' | 'file_path' | 'title'>): Promise<boolean> {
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


export async function createReport(resourceId: string, reason: string, description: string): Promise<void> {
  const { error } = await client().rpc('submit_resource_report', {
    resource_uuid: resourceId,
    report_reason: reason.trim(),
    report_description: description.trim() || null,
  })
  if (error) failRequest('Your report could not be submitted. Please try again.', error)
}

export async function submitContactMessage(input: {
  fullName: string
  email: string
  subject: string
  message: string
}): Promise<void> {
  const { error } = await client().rpc('submit_contact_message', {
    sender_name: input.fullName.trim(),
    sender_email: input.email.trim(),
    message_subject: input.subject.trim(),
    message_body: input.message.trim(),
  })
  if (error) failRequest('Your message could not be submitted. Please check the form and try again later.', error)
}

