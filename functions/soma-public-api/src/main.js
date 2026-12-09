import { Client, Databases, ID, Query } from 'node-appwrite'

const config = {
  endpoint: process.env.SOMA_APPWRITE_ENDPOINT || process.env.APPWRITE_FUNCTION_API_ENDPOINT || '',
  projectId: process.env.SOMA_APPWRITE_PROJECT_ID || process.env.APPWRITE_FUNCTION_PROJECT_ID || '',
  apiKey: process.env.SOMA_APPWRITE_API_KEY || '',
  databaseId: process.env.SOMA_DATABASE_ID || '',
  collections: {
    reports: process.env.SOMA_COLLECTION_REPORTS || '',
    contact: process.env.SOMA_COLLECTION_CONTACT_MESSAGES || '',
    downloads: process.env.SOMA_COLLECTION_DOWNLOADS || '',
    resources: process.env.SOMA_COLLECTION_RESOURCES || '',
    subjects: process.env.SOMA_COLLECTION_SUBJECTS || '',
  },
  corsOrigin: process.env.SOMA_CORS_ORIGIN?.trim() || '',
}

function isValidCorsOrigin(origin) {
  try {
    const parsed = new URL(origin)
    const localHttp = parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
    return parsed.origin === origin && (parsed.protocol === 'https:' || localHttp)
  } catch {
    return false
  }
}

function getCorsHeaders() {
  const headers = {
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    Vary: 'Origin',
  }
  if (isValidCorsOrigin(config.corsOrigin)) headers['Access-Control-Allow-Origin'] = config.corsOrigin
  return headers
}

function withCors(res, status, body) {
  return res.json(body, status, getCorsHeaders())
}

function parseBody(req) {
  try {
    if (!req.body) return {}
    if (typeof req.body === 'object') return req.body
    return JSON.parse(req.body)
  } catch {
    return null
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function clean(value, max = 500) {
  return String(value ?? '').trim().slice(0, max)
}

function missingConfig() {
  const missing = []
  if (!config.endpoint) missing.push('SOMA_APPWRITE_ENDPOINT or APPWRITE_FUNCTION_API_ENDPOINT')
  if (!config.projectId) missing.push('SOMA_APPWRITE_PROJECT_ID or APPWRITE_FUNCTION_PROJECT_ID')
  if (!config.apiKey) missing.push('SOMA_APPWRITE_API_KEY')
  if (!config.databaseId) missing.push('SOMA_DATABASE_ID')
  if (!isValidCorsOrigin(config.corsOrigin)) missing.push('SOMA_CORS_ORIGIN (exact HTTPS frontend origin)')
  if (!config.collections.reports) missing.push('SOMA_COLLECTION_REPORTS')
  if (!config.collections.contact) missing.push('SOMA_COLLECTION_CONTACT_MESSAGES')
  if (!config.collections.downloads) missing.push('SOMA_COLLECTION_DOWNLOADS')
  if (!config.collections.resources) missing.push('SOMA_COLLECTION_RESOURCES')
  return missing
}

const rate = new Map()
function rateLimited(key, limit, windowMs) {
  const now = Date.now()
  const entry = rate.get(key)
  if (!entry || now > entry.reset) {
    rate.set(key, { count: 1, reset: now + windowMs })
    return false
  }
  entry.count += 1
  return entry.count > limit
}

export default async ({ req, res, log, error }) => {
  if (req.method === 'OPTIONS') {
    return res.empty(204, getCorsHeaders())
  }

  const path = (req.path || '/').replace(/\/+$/, '') || '/'
  const method = req.method.toUpperCase()

  const missing = missingConfig()
  if (missing.length > 0) {
    error(`Missing function configuration: ${missing.join(', ')}`)
    return withCors(res, 500, { error: 'Function is not configured.' })
  }

  const client = new Client().setEndpoint(config.endpoint).setProject(config.projectId).setKey(config.apiKey)
  const db = new Databases(client)

  try {
    if (method === 'GET' && path === '/subjects') {
      if (!config.collections.subjects) {
        return withCors(res, 503, { error: 'Public subjects are not configured.' })
      }
      const result = await db.listDocuments(config.databaseId, config.collections.subjects, [
        Query.equal('is_active', true),
        Query.orderAsc('name'),
        Query.limit(1000),
      ])
      const subjects = result.documents.map(({ $id, $createdAt, $updatedAt, ...subject }) => ({
        id: $id,
        created_at: $createdAt,
        updated_at: $updatedAt,
        ...subject,
      }))
      return withCors(res, 200, { subjects })
    }

    if (method === 'POST' && path === '/reports') {
      const body = parseBody(req)
      if (!body) return withCors(res, 400, { error: 'Invalid JSON body.' })
      const ip = req.headers['x-forwarded-for'] || 'unknown'
      if (rateLimited(`report:${ip}`, 10, 10 * 60 * 1000)) {
        return withCors(res, 429, { error: 'Too many reports. Please try again later.' })
      }
      const resourceId = clean(body.resource_id, 64)
      const reason = clean(body.reason, 120)
      const description = clean(body.description, 2000)
      if (!resourceId || !reason) return withCors(res, 400, { error: 'resource_id and reason are required.' })

      const resource = await db.getDocument(config.databaseId, config.collections.resources, resourceId).catch(() => null)
      if (!resource || resource.status !== 'published') {
        return withCors(res, 404, { error: 'Published resource not found.' })
      }

      await db.createDocument(config.databaseId, config.collections.reports, ID.unique(), {
        resource_id: resourceId,
        reason,
        description: description || null,
        status: 'open',
      })
      return withCors(res, 201, { ok: true })
    }

    if (method === 'POST' && path === '/contact') {
      const body = parseBody(req)
      if (!body) return withCors(res, 400, { error: 'Invalid JSON body.' })
      const ip = req.headers['x-forwarded-for'] || 'unknown'
      if (rateLimited(`contact:${ip}`, 5, 10 * 60 * 1000)) {
        return withCors(res, 429, { error: 'Too many messages. Please try again later.' })
      }
      const fullName = clean(body.full_name, 120)
      const email = clean(body.email, 254).toLowerCase()
      const subject = clean(body.subject, 200)
      const message = clean(body.message, 5000)
      if (!fullName || !email || !subject || !message) {
        return withCors(res, 400, { error: 'full_name, email, subject, and message are required.' })
      }
      if (!isValidEmail(email)) return withCors(res, 400, { error: 'A valid email is required.' })

      await db.createDocument(config.databaseId, config.collections.contact, ID.unique(), {
        full_name: fullName,
        email,
        subject,
        message,
        status: 'new',
      })
      return withCors(res, 201, { ok: true })
    }

    if (method === 'POST' && path === '/downloads/track') {
      const body = parseBody(req)
      if (!body) return withCors(res, 400, { error: 'Invalid JSON body.' })
      const ip = req.headers['x-forwarded-for'] || 'unknown'
      if (rateLimited(`download:${ip}`, 60, 10 * 60 * 1000)) {
        return withCors(res, 429, { error: 'Too many requests. Please try again later.' })
      }
      const resourceId = clean(body.resource_id, 64)
      if (!resourceId) return withCors(res, 400, { error: 'resource_id is required.' })

      const resource = await db.getDocument(config.databaseId, config.collections.resources, resourceId).catch(() => null)
      if (!resource || resource.status !== 'published') {
        return withCors(res, 404, { error: 'Published resource not found.' })
      }

      await db.createDocument(config.databaseId, config.collections.downloads, ID.unique(), {
        resource_id: resourceId,
      })

      const currentCount = Number(resource.download_count || 0)
      const downloads = await db.listDocuments(config.databaseId, config.collections.downloads, [
        Query.equal('resource_id', resourceId),
        Query.limit(1),
      ])
      const nextCount = Math.max(currentCount + 1, downloads.total)
      await db.updateDocument(config.databaseId, config.collections.resources, resourceId, {
        download_count: nextCount,
      })

      return withCors(res, 200, { ok: true })
    }

    return withCors(res, 404, { error: 'Not found.' })
  } catch (err) {
    error(err?.message || String(err))
    return withCors(res, 500, { error: 'Internal server error.' })
  }
}
