import type { AdminDashboardStats, AdminProfile, Category, ContactMessage, Resource, ResourceReport, Subject } from './library'
import {
  DEMO_ADMIN_ID,
  DEMO_ADMIN_NAME,
  computeDemoStats,
  createDemoCategories,
  createDemoContactMessages,
  createDemoProfiles,
  createDemoReports,
  createDemoResources,
  createDemoSubjects,
  createSamplePdfBlob,
  syncDemoCategoryCounts,
} from './demoData'

export type DemoState = {
  resources: Resource[]
  categories: Category[]
  subjects: Subject[]
  reports: ResourceReport[]
  contactMessages: ContactMessage[]
  profiles: AdminProfile[]
}

let state: DemoState | null = null
const fileUrls = new Map<string, string>()

export function getDemoState(): DemoState {
  if (!state) {
    const categories = createDemoCategories()
    const subjects = createDemoSubjects()
    const resources = createDemoResources(categories, subjects)
    state = {
      resources,
      categories: syncDemoCategoryCounts(categories, resources),
      subjects,
      reports: createDemoReports(),
      contactMessages: createDemoContactMessages(),
      profiles: createDemoProfiles(),
    }
  }
  return state
}

export function setDemoState(next: Partial<DemoState>): DemoState {
  const current = getDemoState()
  const merged: DemoState = {
    resources: next.resources ?? current.resources,
    categories: next.categories ?? current.categories,
    subjects: next.subjects ?? current.subjects,
    reports: next.reports ?? current.reports,
    contactMessages: next.contactMessages ?? current.contactMessages,
    profiles: next.profiles ?? current.profiles,
  }
  merged.categories = syncDemoCategoryCounts(merged.categories, merged.resources)
  state = merged
  return state
}

export function resetDemoState() {
  for (const url of fileUrls.values()) URL.revokeObjectURL(url)
  fileUrls.clear()
  state = null
}

export function getDemoAdminId() { return DEMO_ADMIN_ID }
export function getDemoAdminName() { return DEMO_ADMIN_NAME }
export function getDemoStats(resources?: Resource[]): AdminDashboardStats { return computeDemoStats(resources ?? getDemoState().resources) }

export function getDemoFileUrl(resourceId: string, title = 'Sample document') {
  const existing = fileUrls.get(resourceId)
  if (existing) return existing
  const url = URL.createObjectURL(createSamplePdfBlob(`${title} (sample document)`))
  fileUrls.set(resourceId, url)
  return url
}

export function revokeDemoFileUrl(resourceId: string) {
  const url = fileUrls.get(resourceId)
  if (url) { URL.revokeObjectURL(url); fileUrls.delete(resourceId) }
}
