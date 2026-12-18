// Shared CORS helper for SOMA SMART administrator Edge Functions.
// Reads ALLOWED_ORIGIN from Deno.env; never defaults to wildcard (*).
// ALLOWED_ORIGIN may be a comma-separated list of explicitly trusted origins.
// Credentialed cross-origin requests require an exact origin match.
// Session validation remains mandatory regardless of CORS outcome.

const ALLOWED_METHODS = "GET, POST, OPTIONS";
const ALLOWED_HEADERS = "content-type, authorization";

function allowedOrigins(): string[] {
  const raw = Deno.env.get("ALLOWED_ORIGIN");
  if (!raw) return [];
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

function isLocalDevOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

// Return the request Origin only when it is explicitly trusted.
// If ALLOWED_ORIGIN is configured, only those exact origins are allowed.
// If ALLOWED_ORIGIN is not configured, allow localhost/127.0.0.1 origins so
// local development works; production deployments must set ALLOWED_ORIGIN.
export function corsOrigin(req: Request): string | null {
  const origin = req.headers.get("origin");
  if (!origin) return null;
  const trusted = allowedOrigins();
  if (trusted.length > 0) {
    // Exact match only; never wildcard, never pattern matching.
    return trusted.includes(origin) ? origin : null;
  }
  return isLocalDevOrigin(origin) ? origin : null;
}

// Build CORS headers. When origin is null (not allowed), Access-Control-Allow-Origin
// is empty so the browser blocks the response; credentials are always signaled.
export function corsHeaders(origin: string | null): HeadersInit {
  const allowed = origin !== null;
  return {
    "access-control-allow-origin": allowed ? origin : "",
    "access-control-allow-credentials": "true",
    "access-control-allow-methods": ALLOWED_METHODS,
    "access-control-allow-headers": ALLOWED_HEADERS,
    "vary": "Origin",
  };
}

// 204 preflight response with CORS headers.
export function optionsResponse(origin: string | null): Response {
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

// 403 response for requests from origins that are not explicitly allowed.
export function originNotAllowedResponse(): Response {
  const headers = corsHeaders(null);
  return new Response(JSON.stringify({ error: "origin_not_allowed" }), {
    status: 403,
    headers: { "content-type": "application/json", ...headers },
  });
}
