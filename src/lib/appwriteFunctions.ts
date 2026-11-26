import { appwriteAccount } from './appwrite'
import { isAppwriteModeEnabled } from './appwriteConfig'

const publicUrl = import.meta.env.VITE_APPWRITE_FUNCTION_PUBLIC_URL?.trim()
const adminUrl = import.meta.env.VITE_APPWRITE_FUNCTION_ADMIN_URL?.trim()

export const appwriteFunctionsConfigured = Boolean(publicUrl && adminUrl)

async function getAdminHeaders(): Promise<HeadersInit> {
  const headers: HeadersInit = { 'Content-Type': 'application/json' }
  try {
    const jwt = await appwriteAccount?.createJWT()
    if (jwt?.jwt) {
      headers['X-Appwrite-JWT'] = jwt.jwt
    }
  } catch {
    // No session available; admin endpoints will return 401/403 from the Function
  }
  return headers
}

async function fetchJson(url: string, options: RequestInit = {}): Promise<{ ok: boolean; data?: any; error?: string; status?: number }> {
  try {
    const response = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) {
      return { ok: false, error: body?.error || `HTTP ${response.status}`, status: response.status }
    }
    return { ok: true, data: body, status: response.status }
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : 'Network request failed' }
  }
}

// ── Function A: soma-public-api (no auth required) ─────────────────────

export async function pfCreateReport(resourceId: string, reason: string, description: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !publicUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${publicUrl}/reports`, {
    method: 'POST',
    body: JSON.stringify({ resource_id: resourceId, reason, description }),
  })
}

export async function pfSubmitContactMessage(input: {
  fullName: string
  email: string
  subject: string
  message: string
}): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !publicUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${publicUrl}/contact`, {
    method: 'POST',
    body: JSON.stringify({
      full_name: input.fullName.trim(),
      email: input.email.trim(),
      subject: input.subject.trim(),
      message: input.message.trim(),
    }),
  })
}

export async function pfTrackDownload(resourceId: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !publicUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${publicUrl}/downloads/track`, {
    method: 'POST',
    body: JSON.stringify({ resource_id: resourceId }),
  })
}

// ── Function B: soma-admin-api (admin team membership required) ───────

export async function pfGetReports(page = 0, limit = 100): Promise<{ ok: boolean; data?: any; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  const url = `${adminUrl}/reports?page=${page}&limit=${limit}`
  return fetchJson(url, { headers: await getAdminHeaders() })
}

export async function pfSetReportStatus(id: string, status: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${adminUrl}/reports/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ status }),
  })
}

export async function pfGetContactMessages(page = 0, limit = 100): Promise<{ ok: boolean; data?: any; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  const url = `${adminUrl}/contact-messages?page=${page}&limit=${limit}`
  return fetchJson(url, { headers: await getAdminHeaders() })
}

export async function pfSetContactMessageStatus(id: string, status: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${adminUrl}/contact-messages/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ status }),
  })
}

export async function pfCreateCategory(name: string, description: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${adminUrl}/categories`, {
    method: 'POST',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
  })
}

export async function pfToggleCategoryActive(id: string, active: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${adminUrl}/categories/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ is_active: active }),
  })
}

export async function pfRemoveCategory(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${adminUrl}/categories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getAdminHeaders(),
  })
}

export async function pfCreateSubject(name: string, academicLevel: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${adminUrl}/subjects`, {
    method: 'POST',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ name: name.trim(), academic_level: academicLevel }),
  })
}

export async function pfToggleSubjectActive(id: string, active: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${adminUrl}/subjects/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ is_active: active }),
  })
}

export async function pfRemoveSubject(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return fetchJson(`${adminUrl}/subjects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getAdminHeaders(),
  })
}
