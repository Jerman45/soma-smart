import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const stagingMode = import.meta.env.MODE === 'staging'

export const supabaseUrl = (
  stagingMode ? import.meta.env.VITE_STAGING_SUPABASE_URL : import.meta.env.VITE_SUPABASE_URL
)?.trim()
export const supabaseAnonKey = (
  stagingMode ? import.meta.env.VITE_STAGING_SUPABASE_ANON_KEY : import.meta.env.VITE_SUPABASE_ANON_KEY
)?.trim()
export const contactEmail = (
  stagingMode ? import.meta.env.VITE_STAGING_CONTACT_EMAIL : import.meta.env.VITE_CONTACT_EMAIL
)?.trim()

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)
export const supabase = supabaseConfigured
  ? createClient<Database>(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null
