// admin-profiles: list profiles and update the caller's own display name.
// Role changes are intentionally NOT exposed via the API (performed out-of-band
// by the site owner) to avoid a self/escalation path.
import { json, errorResponse } from "../_shared/util.ts";
import { makeServiceClient } from "../_shared/db.ts";
import { extractSessionToken, validateSessionWithConfig } from "../_shared/session.ts";
import { corsOrigin, corsHeaders, optionsResponse, originNotAllowedResponse } from "../_shared/cors.ts";

Deno.serve(async (req: Request) => {
  const origin = corsOrigin(req);
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") return optionsResponse(origin);
  if (!origin) return originNotAllowedResponse();
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", headers);

  const admin = await makeServiceClient();
  const token = extractSessionToken(req);
  const sess = await validateSessionWithConfig(token, {
    select: async (table: string, columns: string, options?: any) => {
      let q = admin.from(table).select(columns);
      if (options?.token_hash) q = q.eq("token_hash", options.token_hash);
      if (options?.id) q = q.eq("id", options.id);
      const { data, error } = await q;
      return { data: data ?? null, error: error ?? null };
    },
  });
  if (!sess.ok) return errorResponse(401, "unauthorized", headers);
  const adminProfileId = sess.session.admin_profile_id;

  let body: any;
  try { body = await req.json(); } catch { return errorResponse(400, "invalid_request", headers); }

  try {
    if (body?.action === "list") {
      const { data, error } = await admin.from("profiles").select("id, full_name, role, created_at").order("created_at", { ascending: false });
      if (error) return errorResponse(500, "read_failed");
      return json({ ok: true, profiles: data }, 200, headers);
    }
    if (body?.action === "set_own_name") {
      if (typeof body.full_name !== "string" || body.full_name.trim().length < 2 || body.full_name.trim().length > 120) return errorResponse(400, "invalid_name", headers);
      // Server-derived identity: the session's admin profile, never a client-supplied id.
      const { data, error } = await admin.from("profiles").update({ full_name: body.full_name.trim() }).eq("id", adminProfileId).select("id").maybeSingle();
      if (error) return errorResponse(400, "update_failed", headers);
      if (!data) return errorResponse(404, "not_found", headers);
      return json({ ok: true, id: data.id }, 200, headers);
    }
    // NOTE: set_profile_role is intentionally NOT exposed here (avoid self/escalation).
    return errorResponse(400, "invalid_action", headers);
  } catch {
    return errorResponse(500, "server_error", headers);
  }
});
