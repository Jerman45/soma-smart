// admin-login: verify the shared administrator access code (server-side secret)
// and create a session. Never returns the secret or raw DB details.
//
// Order (important):
//  1. Resolve client IP from a TRUSTED source -> hash.
//  2. If IP is locked out (read-only check), reject 429 WITHOUT comparing the code.
//  3. Compare the submitted code (constant-time) to the ADMIN_ACCESS_CODE secret.
//  4. Record the REAL outcome exactly once via admin_login_attempt(ip, codeOk).
//     - On the 5th failure this RPC immediately creates the 15-minute lockout.
//     - If the RPC reports blocked (e.g. just triggered), return 429.
//  5. On success: reset the rate limit, create an 8h session, set HttpOnly cookie.
import { json, errorResponse, timingSafeEqual, getClientIpHash } from "../_shared/util.ts";
import { makeServiceClient } from "../_shared/db.ts";
import { hashToken } from "../_shared/session.ts";
import { corsOrigin, corsHeaders, optionsResponse, originNotAllowedResponse } from "../_shared/cors.ts";

Deno.serve(async (req: Request) => {
  const origin = corsOrigin(req);
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") return optionsResponse(origin);
  if (!origin) return originNotAllowedResponse();
  if (req.method !== "POST") return errorResponse(405, "method_not_allowed", headers);

  const ipHash = await getClientIpHash(req);

  let code: string | null = null;
  try {
    const body = await req.json();
    code = typeof body?.code === "string" ? body.code : null;
  } catch {
    return errorResponse(400, "invalid_request", headers);
  }
  if (!code) return errorResponse(400, "invalid_request", headers);

  const admin = await makeServiceClient();

  // 2) Read-only lockout check (does not record anything).
  const lock = await admin
    .from("admin_login_lockouts")
    .select("locked_until")
    .eq("ip_hash", ipHash)
    .maybeSingle();
  if (lock.data?.locked_until && new Date(lock.data.locked_until).getTime() > Date.now()) {
    return json(
      { error: "too_many_attempts" },
      429,
      { ...headers, "retry-after": String(Math.max(0, Math.floor((new Date(lock.data.locked_until).getTime() - Date.now()) / 1000))) },
    );
  }
  // Clear any stale lock.
  if (lock.data?.locked_until) {
    await admin.from("admin_login_lockouts").delete().eq("ip_hash", ipHash);
  }

  // 3) Compare code (constant-time) to the server-side secret.
  const expected = Deno.env.get("ADMIN_ACCESS_CODE");
  if (!expected) return errorResponse(500, "misconfigured", headers);
  const codeOk = timingSafeEqual(code, expected);

  // 4) Record the real outcome exactly once (5th failure triggers lockout server-side).
  const { data, error } = await admin.rpc("admin_login_attempt", {
    p_ip_hash: ipHash,
    p_success: codeOk,
  });
  if (error) return errorResponse(500, "server_error", headers);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.allowed) {
    return json(
      { error: "too_many_attempts" },
      429,
      { ...headers, "retry-after": String(row?.retry_after_seconds ?? 900) },
    );
  }
  if (!codeOk) return errorResponse(401, "invalid_code", headers);

  // 5) Success: reset rate limit, then create an 8h session.
  await admin.rpc("admin_login_reset", { p_ip_hash: ipHash });

  const adminProfileId = Deno.env.get("ADMIN_PROFILE_ID");
  if (!adminProfileId) return errorResponse(500, "misconfigured", headers);

  const { data: cfg } = await admin.from("admin_access_config").select("code_version").maybeSingle();
  if (!cfg) return errorResponse(500, "server_error", headers);

  const { generateSecureToken } = await import("../_shared/util.ts");
  const rawToken = generateSecureToken();
  const tokenHash = await hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

  const { data: sessionRow, error: sessErr } = await admin
    .from("admin_sessions")
    .insert({
      token_hash: tokenHash,
      admin_profile_id: adminProfileId,
      expires_at: expiresAt,
      code_version: Number(cfg.code_version),
      user_agent: req.headers.get("user-agent") ?? null,
      ip_hash: ipHash,
    })
    .select("id")
    .single();

  if (sessErr || !sessionRow) return errorResponse(500, "server_error", headers);

  const res = json({ ok: true }, 200, headers);
  res.headers.append(
    "set-cookie",
    `admin_session=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=28800`,
  );
  return res;
});
