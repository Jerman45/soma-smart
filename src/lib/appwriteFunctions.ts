import { ExecutionMethod } from 'appwrite'
import { appwriteAccount, appwriteFunctionsClient } from './appwrite'
import { isAppwriteModeEnabled } from './appwriteConfig'

const publicUrl = import.meta.env.VITE_APPWRITE_FUNCTION_PUBLIC_URL?.trim()
const adminUrl = import.meta.env.VITE_APPWRITE_FUNCTION_ADMIN_URL?.trim()

export const appwriteFunctionsConfigured = Boolean(publicUrl && adminUrl)

function getFunctionId(url: string | undefined): string | null {
  if (!url) return null
  try {
    const path = new URL(url).pathname.replace(/\/+$/, '')
    const match = path.match(/\/functions\/([^/]+)(?:\/executions)?$/)
    return match ? decodeURIComponent(match[1]) : null
  } catch {
    return null
  }
}

const publicFunctionId = getFunctionId(publicUrl)
const adminFunctionId = getFunctionId(adminUrl)

async function getAdminHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  try {
    const jwt = await appwriteAccount?.createJWT()
    if (jwt?.jwt) {
      headers.Authorization = `Bearer ${jwt.jwt}`
    }
  } catch {
    // No session available; admin endpoints will return 401/403 from the Function
  }
  return headers
}

type FunctionResult = { ok: boolean; data?: any; error?: string; status?: number }

function headersToRecord(headers?: HeadersInit): Record<string, string> {
  if (!headers) return {}
  if (headers instanceof Headers) return Object.fromEntries(headers.entries())
  if (Array.isArray(headers)) return Object.fromEntries(headers)
  return { ...headers }
}

async function executeFunction(functionId: string, path: string, options: RequestInit = {}): Promise<FunctionResult> {
  if (!appwriteFunctionsClient) return { ok: false, error: 'Appwrite Functions client is not configured.' }
  const methodName = (options.method ?? 'GET').toUpperCase()
  const methods: Record<string, ExecutionMethod> = {
    GET: ExecutionMethod.GET,
    POST: ExecutionMethod.POST,
    PUT: ExecutionMethod.PUT,
    PATCH: ExecutionMethod.PATCH,
    DELETE: ExecutionMethod.DELETE,
    OPTIONS: ExecutionMethod.OPTIONS,
    HEAD: ExecutionMethod.HEAD,
  }
  const method = methods[methodName]
  if (!method) return { ok: false, error: `Unsupported Appwrite Function method: ${methodName}.` }

  try {
    const execution = await appwriteFunctionsClient.createExecution({
      functionId,
      body: typeof options.body === 'string' ? options.body : '',
      async: false,
      xpath: path,
      method,
      headers: headersToRecord(options.headers),
    })
    const status = execution.responseStatusCode
    let data: any
    try {
      data = JSON.parse(execution.responseBody || '{}')
    } catch {
      return { ok: false, error: 'The Appwrite Function returned an invalid response.', status }
    }
    if (status < 200 || status >= 300) {
      return { ok: false, data, error: data?.error || `Appwrite Function returned HTTP ${status}.`, status }
    }
    return { ok: true, data, status }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Appwrite Function execution failed.'
    if (message.toLowerCase().includes('function with the requested id could not be found')) {
      return {
        ok: false,
        error: `Appwrite Function "${functionId}" is not deployed or its ID is incorrect. Check the matching VITE_APPWRITE_FUNCTION_*_URL.`,
      }
    }
    return { ok: false, error: message }
  }
}

async function fetchJson(url: string, options: RequestInit = {}): Promise<FunctionResult> {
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

function callFunction(
  baseUrl: string,
  functionId: string | null,
  path: string,
  options: RequestInit = {},
): Promise<FunctionResult> {
  return functionId
    ? executeFunction(functionId, path, options)
    : fetchJson(`${baseUrl}${path}`, options)
}

// ── Function A: soma-public-api (no auth required) ─────────────────────

export async function pfCreateReport(resourceId: string, reason: string, description: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !publicUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(publicUrl, publicFunctionId, '/reports', {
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
  return callFunction(publicUrl, publicFunctionId, '/contact', {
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
  return callFunction(publicUrl, publicFunctionId, '/downloads/track', {
    method: 'POST',
    body: JSON.stringify({ resource_id: resourceId }),
  })
}

export async function pfGetPublicSubjects(): Promise<FunctionResult> {
  if (!isAppwriteModeEnabled() || !publicUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(publicUrl, publicFunctionId, '/subjects', { method: 'GET' })
}

// ── Function B: soma-admin-api (admin team membership required) ───────

export async function pfGetAdminSubjects(includeInactive = true): Promise<FunctionResult> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  const query = includeInactive ? '?include_inactive=true' : ''
  return callFunction(adminUrl, adminFunctionId, `/subjects${query}`, { headers: await getAdminHeaders() })
}

export async function pfGetReports(page = 0, limit = 100): Promise<{ ok: boolean; data?: any; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  const url = `${adminUrl}/reports?page=${page}&limit=${limit}`
  return callFunction(adminUrl, adminFunctionId, url.slice(adminUrl.length), { headers: await getAdminHeaders() })
}

export async function pfSetReportStatus(id: string, status: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(adminUrl, adminFunctionId, `/reports/${encodeURIComponent(id)}/status`, {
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
  return callFunction(adminUrl, adminFunctionId, url.slice(adminUrl.length), { headers: await getAdminHeaders() })
}

export async function pfSetContactMessageStatus(id: string, status: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(adminUrl, adminFunctionId, `/contact-messages/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ status }),
  })
}

export async function pfCreateCategory(name: string, description: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(adminUrl, adminFunctionId, '/categories', {
    method: 'POST',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
  })
}

export async function pfToggleCategoryActive(id: string, active: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(adminUrl, adminFunctionId, `/categories/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ is_active: active }),
  })
}

export async function pfRemoveCategory(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(adminUrl, adminFunctionId, `/categories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getAdminHeaders(),
  })
}

export async function pfCreateSubject(name: string, academicLevel: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(adminUrl, adminFunctionId, '/subjects', {
    method: 'POST',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ name: name.trim(), academic_level: academicLevel }),
  })
}

export async function pfToggleSubjectActive(id: string, active: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(adminUrl, adminFunctionId, `/subjects/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH',
    headers: await getAdminHeaders(),
    body: JSON.stringify({ is_active: active }),
  })
}

export async function pfRemoveSubject(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAppwriteModeEnabled() || !adminUrl) {
    return { ok: false, error: 'Appwrite Functions are not configured.' }
  }
  return callFunction(adminUrl, adminFunctionId, `/subjects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getAdminHeaders(),
  })
}
