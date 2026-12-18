// Session validation for administrator Edge Functions.
// Sessions are opaque tokens; only SHA-256 hashes are stored in public.admin_sessions.
import { sha256Hex } from "./util.ts";

export interface AdminSession {
  id: string;
  admin_profile_id: string;
  expires_at: string;
  code_version: number;
}

export interface AdminContext {
  sessionId: string;
  adminProfileId: string;
}

export type SessionValidation =
  | { ok: true; session: AdminSession }
  | { ok: false; reason: "missing" | "invalid" | "expired" | "revoked" | "version_mismatch" | "not_admin" };

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

// Extract the session token from the request. Prefers an httpOnly cookie named
// `admin_session`; falls back to an Authorization: Bearer header for non-cookie
// deployments (see frontend transport decision).
export function extractSessionToken(req: Request): string | null {
  const cookieHeader = req.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === "admin_session") {
      const v = rest.join("=");
      if (v) return decodeURIComponent(v);
    }
  }
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();
  return null;
}

export async function hashToken(token: string): Promise<string> {
  return sha256Hex(token);
}

// Validate a presented token against the DB. Returns structured reason.
export async function validateSession(
  token: string | null,
  db: {
    select: (table: string, columns: string, options?: any) => Promise<any>;
  },
): Promise<SessionValidation> {
  if (!token) return { ok: false, reason: "missing" };

  const tokenHash = await sha256Hex(token);

  const { data, error } = await db.select(
    "admin_sessions",
    "id, admin_profile_id, expires_at, code_version, revoked_at",
    { token_hash: tokenHash },
  );
  if (error || !data || data.length === 0) return { ok: false, reason: "invalid" };

  const s = data[0];
  if (s.revoked_at) return { ok: false, reason: "revoked" };
  if (new Date(s.expires_at).getTime() <= Date.now()) return { ok: false, reason: "expired" };

  // Check the current access-code version. The config is read by the caller and
  // passed via a short-lived lookup to keep this function pure; see validateSessionWithConfig.
  return { ok: true, session: s as AdminSession };
}

// Full validation including the current code_version and that the profile is admin.
export async function validateSessionWithConfig(
  token: string | null,
  db: {
    select: (table: string, columns: string, options?: any) => Promise<any>;
  },
): Promise<SessionValidation> {
  const base = await validateSession(token, db);
  if (!base.ok) return base;

  // Current code version
  const { data: cfg, error: cfgErr } = await db.select(
    "admin_access_config",
    "code_version",
  );
  if (cfgErr || !cfg || cfg.length === 0) return { ok: false, reason: "invalid" };
  if (Number(cfg[0].code_version) !== Number(base.session.code_version)) {
    return { ok: false, reason: "version_mismatch" };
  }

  // Profile must still be an administrator.
  const { data: prof, error: profErr } = await db.select(
    "profiles",
    "id, role",
    { id: base.session.admin_profile_id },
  );
  if (profErr || !prof || prof.length === 0 || prof[0].role !== "admin") {
    return { ok: false, reason: "not_admin" };
  }

  return { ok: true, session: base.session };
}

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  // HttpOnly, Secure, SameSite=None (cross-site credentialed admin calls).
  return `admin_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${maxAgeSeconds}`;
}

export function clearedSessionCookie(): string {
  return "admin_session=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0";
}
