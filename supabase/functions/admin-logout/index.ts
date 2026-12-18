// admin-logout: revoke the current session and clear the cookie.
import { json, errorResponse } from "../_shared/util.ts";
import { makeServiceClient } from "../_shared/db.ts";
import { extractSessionToken, hashToken, clearedSessionCookie } from "../_shared/session.ts";
import { corsOrigin, corsHeaders, optionsResponse, originNotAllowedResponse } from "../_shared/cors.ts";

Deno.serve(async (req: Request) => {
  const origin = corsOrigin(req);
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") return optionsResponse(origin);
  if (!origin) return originNotAllowedResponse();
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", headers);

  const admin = await makeServiceClient();
  const token = extractSessionToken(req);

  if (token) {
    const tokenHash = await hashToken(token);
    // Revoke by token hash (best-effort; ignore missing).
    await admin.from("admin_sessions").update({ revoked_at: new Date().toISOString() }).eq("token_hash", tokenHash);
  }

  const res = json({ ok: true }, 200, headers);
  res.headers.append("set-cookie", clearedSessionCookie());
  return res;
});
