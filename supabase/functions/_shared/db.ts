// Service-role client factory for Edge Functions.
// The service-role key is read from the runtime environment (Supabase injects
// SUPABASE_SERVICE_ROLE_KEY into function secrets/env). It is never in the
// frontend. All privileged operations use this client server-side.
// Preferred explicit import (works with the edge runtime's module map):
export async function makeServiceClient() {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) throw new Error("SUPABASE_URL / SERVICE_ROLE_KEY missing");
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
