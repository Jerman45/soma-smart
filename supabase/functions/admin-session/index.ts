// admin-session: validate the presented session (cookie or bearer) and return
// the admin profile id + expiry if valid. Used by the frontend to restore state.
import { json, errorResponse } from "../_shared/util.ts";
import { makeServiceClient } from "../_shared/db.ts";
import { extractSessionToken, validateSessionWithConfig } from "../_shared/session.ts";
import { corsOrigin, corsHeaders, optionsResponse, originNotAllowedResponse } from "../_shared/cors.ts";

Deno.serve(async (req: Request) => {
  const origin = corsOrigin(req);
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") return optionsResponse(origin);
  if (!origin) return originNotAllowedResponse();
  if (req.method !== "GET") return errorResponse(405, "method_not_allowed", headers);

  const admin = await makeServiceClient();
  const token = extractSessionToken(req);
  const result = await validateSessionWithConfig(token, {
    select: async (table: string, columns: string, options?: any) => {
      let q = admin.from(table).select(columns);
      if (options) {
        if (options.token_hash) q = q.eq("token_hash", options.token_hash);
        if (options.id) q = q.eq("id", options.id);
      }
      const { data, error } = await q;
      return { data: data ?? null, error: error ?? null };
    },
  });

  if (!result.ok) {
    // Generic; do not leak specifics beyond a coarse reason for the frontend.
    const status = result.reason === "missing" ? 401 : 401;
    return json({ ok: false, reason: result.reason }, status, headers);
  }

  return json({
    ok: true,
    admin_profile_id: result.session.admin_profile_id,
    expires_at: result.session.expires_at,
  }, 200, headers);
});
