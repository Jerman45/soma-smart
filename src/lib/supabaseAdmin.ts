import { supabase } from './supabase'

export type SupabaseAdminAccess = {
  userId: string | null
  isAdmin: boolean
}

export async function verifySupabaseAdminAccess(expectedUserId?: string): Promise<SupabaseAdminAccess> {
  const client = supabase
  if (!client) return { userId: null, isAdmin: false }

  const { data: { user }, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!user || (expectedUserId && user.id !== expectedUserId)) {
    return { userId: user?.id ?? null, isAdmin: false }
  }

  const { data, error } = await client.rpc('is_admin')
  if (error) throw error

  return { userId: user.id, isAdmin: data === true }
}
