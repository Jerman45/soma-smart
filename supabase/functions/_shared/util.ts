// Shared helpers for SOMA SMART administrator Edge Functions.
// Deno/Edge runtime (TypeScript). No secrets are defined here; secrets come from
// Deno.env / Supabase function secrets at runtime.

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.status = status;
    this.code = code;
  }
}

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...(headers ?? {}) },
  });
}

export function errorResponse(status: number, code: string, headers?: HeadersInit): Response {
  // Generic, safe client-facing error. Never include internals/secrets.
  return json({ error: code }, status, headers);
}

// Constant-time string comparison (for comparing the access code to the secret).
export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

// SHA-256 hex digest (for session token hashing and IP hashing where needed).
export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Cryptographically secure random token (base64url, 32 bytes = 256 bits).
export function generateSecureToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let str = "";
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Extract the client IP from a trusted source only.
// NOTE: Supabase Edge Functions run on Deno Deploy / Edge Runtime. Do NOT trust
// arbitrary client-supplied X-Forwarded-For headers. Prefer the platform-provided
// header that the edge runtime sets. If unavailable, fall back to a conservative
// identifier (see getClientIpHash below) rather than trusting spoofable input.
export async function getClientIpHash(req: Request): Promise<string> {
  // Deno Deploy/Edge runtime commonly exposes the connecting IP via this header
  // set by the platform. We treat it as trusted-ish but hash it; if missing we
  // fall back to a shared bucket so rate limiting still applies (coarser).
  const candidates = [
    req.headers.get("x-real-ip"),
    req.headers.get("cf-connecting-ip"),
    req.headers.get("x-vercel-forwarded-for"),
  ];
  // Only accept the FIRST that looks like a plain IP; do not parse user input lists.
  for (const c of candidates) {
    if (c && /^[0-9a-fA-F:.]+$/.test(c)) return await sha256Hex(`ip:${c}`);
  }
  // Conservative fallback: a single shared bucket (still rate-limits, coarser).
  return await sha256Hex("ip:unknown");
}
