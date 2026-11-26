export const APPWRITE_CONFIG = {
  databaseId: import.meta.env.VITE_APPWRITE_DATABASE_ID || '',
  collections: {
    profiles: import.meta.env.VITE_APPWRITE_COLLECTION_PROFILES || '',
    categories: import.meta.env.VITE_APPWRITE_COLLECTION_CATEGORIES || '',
    subjects: import.meta.env.VITE_APPWRITE_COLLECTION_SUBJECTS || '',
    resources: import.meta.env.VITE_APPWRITE_COLLECTION_RESOURCES || '',
  },
  storage: {
    bucketId: import.meta.env.VITE_APPWRITE_BUCKET_RESOURCES || '',
  },
  team: {
    admins: import.meta.env.VITE_APPWRITE_TEAM_ADMINS || '',
  },
} as const

export function isAppwriteConfigured(): boolean {
  return Boolean(
    APPWRITE_CONFIG.databaseId &&
    APPWRITE_CONFIG.collections.profiles &&
    APPWRITE_CONFIG.collections.categories &&
    APPWRITE_CONFIG.collections.subjects &&
    APPWRITE_CONFIG.collections.resources &&
    APPWRITE_CONFIG.storage.bucketId &&
    APPWRITE_CONFIG.team.admins
  )
}

export function isAppwriteModeEnabled(): boolean {
  if (typeof window === 'undefined') return false
  if (import.meta.env.PROD) return false
  return import.meta.env.VITE_APPWRITE_MODE === 'true' && isAppwriteConfigured()
}
