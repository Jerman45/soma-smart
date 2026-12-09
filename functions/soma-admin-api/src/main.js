import { Account, Client, Databases, ID, Query, Teams } from 'node-appwrite'

const config = {
  endpoint: process.env.SOMA_APPWRITE_ENDPOINT || process.env.APPWRITE_FUNCTION_API_ENDPOINT || '',
  projectId: process.env.SOMA_APPWRITE_PROJECT_ID || process.env.APPWRITE_FUNCTION_PROJECT_ID || '',
  apiKey: process.env.SOMA_APPWRITE_API_KEY || '',
  databaseId: process.env.SOMA_DATABASE_ID || '',
  adminTeamId: process.env.SOMA_TEAM_ADMINS || '',
  collections: {
    reports: process.env.SOMA_COLLECTION_REPORTS || '',
    contact: process.env.SOMA_COLLECTION_CONTACT_MESSAGES || '',
    categories: process.env.SOMA_COLLECTION_CATEGORIES || '',
    subjects: process.env.SOMA_COLLECTION_SUBJECTS || '',
    resources: process.env.SOMA_COLLECTION_RESOURCES || '',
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

function corsHeaders() {
  const headers = {
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    Vary: 'Origin',
  }
  if (isValidCorsOrigin(config.corsOrigin)) headers['Access-Control-Allow-Origin'] = config.corsOrigin
  return headers
}

function send(res, status, body) {
  return res.json(body, status, corsHeaders())
}

function parseBody(req) {
  try {
    if (!req.body) return {}
    return typeof req.body === 'object' ? req.body : JSON.parse(req.body)
  } catch {
    return null
  }
}

function clean(v, max = 500) {
  return String(v ?? '').trim().slice(0, max)
}

function missingConfig() {
  const missing = []
  if (!config.endpoint) missing.push('SOMA_APPWRITE_ENDPOINT or APPWRITE_FUNCTION_API_ENDPOINT')
  if (!config.projectId) missing.push('SOMA_APPWRITE_PROJECT_ID or APPWRITE_FUNCTION_PROJECT_ID')
  if (!config.apiKey) missing.push('SOMA_APPWRITE_API_KEY')
  if (!config.databaseId) missing.push('SOMA_DATABASE_ID')
  if (!config.adminTeamId) missing.push('SOMA_TEAM_ADMINS')
  if (!isValidCorsOrigin(config.corsOrigin)) missing.push('SOMA_CORS_ORIGIN (exact HTTPS frontend origin)')
  if (!config.collections.reports) missing.push('SOMA_COLLECTION_REPORTS')
  if (!config.collections.contact) missing.push('SOMA_COLLECTION_CONTACT_MESSAGES')
  if (!config.collections.categories) missing.push('SOMA_COLLECTION_CATEGORIES')
  if (!config.collections.subjects) missing.push('SOMA_COLLECTION_SUBJECTS')
  if (!config.collections.resources) missing.push('SOMA_COLLECTION_RESOURCES')
  return missing
}

async function requireAdmin(req) {
  const authorization = req.headers.authorization || req.headers.Authorization || ''
  const jwt = req.headers['x-appwrite-jwt']
    || req.headers['X-Appwrite-JWT']
    || (authorization.startsWith('Bearer ') ? authorization.slice(7) : '')
  if (!jwt) return { ok: false, status: 401, error: 'Missing admin JWT.' }

  const userClient = new Client().setEndpoint(config.endpoint).setProject(config.projectId).setJWT(jwt)
  const account = new Account(userClient)
  let user
  try {
    user = await account.get()
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired session.' }
  }

  const adminClient = new Client().setEndpoint(config.endpoint).setProject(config.projectId).setKey(config.apiKey)
  const teams = new Teams(adminClient)
  try {
    const memberships = await teams.listMemberships(config.adminTeamId, [Query.equal('userId', user.$id)])
    const isAdmin = memberships.memberships?.some((m) => m.userId === user.$id && m.confirm === true)
    if (!isAdmin) return { ok: false, status: 403, error: 'Administrator access required.' }
  } catch {
    return { ok: false, status: 403, error: 'Administrator access could not be verified.' }
  }
  return { ok: true, user }
}

function mapDoc(doc) {
  if (!doc) return doc
  const { $id, $createdAt, $updatedAt, ...rest } = doc
  return { id: $id, created_at: $createdAt, updated_at: $updatedAt, ...rest }
}

export default async ({ req, res, log, error }) => {
  if (req.method === 'OPTIONS') return res.empty(204, corsHeaders())

  const path = (req.path || '/').replace(/\/+$/, '') || '/'
  const method = req.method.toUpperCase()

  const missing = missingConfig()
  if (missing.length > 0) {
    error(`Missing function configuration: ${missing.join(', ')}`)
    return send(res, 500, { error: 'Function is not configured.' })
  }

  const adminClient = new Client().setEndpoint(config.endpoint).setProject(config.projectId).setKey(config.apiKey)
  const db = new Databases(adminClient)

  try {
    const auth = await requireAdmin(req)
    if (!auth.ok) return send(res, auth.status, { error: auth.error })

    // GET /reports
    if (method === 'GET' && path === '/reports') {
      const page = Math.max(0, parseInt(req.query?.page || '0', 10) || 0)
      const limit = Math.min(100, Math.max(1, parseInt(req.query?.limit || '100', 10) || 100))
      const result = await db.listDocuments(config.databaseId, config.collections.reports, [
        Query.orderDesc('$createdAt'),
        Query.limit(limit),
        Query.offset(page * limit),
      ])
      const reports = await Promise.all(result.documents.map(async (doc) => {
        const base = mapDoc(doc)
        let resourceTitle = null
        if (doc.resource_id) {
          const r = await db.getDocument(config.databaseId, config.collections.resources, doc.resource_id).catch(() => null)
          resourceTitle = r?.title || null
        }
        return { ...base, resources: resourceTitle ? { title: resourceTitle } : null }
      }))
      return send(res, 200, { reports })
    }

    // PATCH /reports/:id/status
    const reportStatusMatch = path.match(/^\/reports\/([^/]+)\/status$/)
    if (method === 'PATCH' && reportStatusMatch) {
      const body = parseBody(req)
      if (!body) return send(res, 400, { error: 'Invalid JSON body.' })
      const status = clean(body.status, 40)
      const allowed = ['open', 'reviewing', 'resolved', 'dismissed']
      if (!allowed.includes(status)) return send(res, 400, { error: 'Invalid status.' })
      await db.updateDocument(config.databaseId, config.collections.reports, reportStatusMatch[1], { status })
      return send(res, 200, { ok: true })
    }

    // GET /contact-messages
    if (method === 'GET' && path === '/contact-messages') {
      const page = Math.max(0, parseInt(req.query?.page || '0', 10) || 0)
      const limit = Math.min(100, Math.max(1, parseInt(req.query?.limit || '100', 10) || 100))
      const result = await db.listDocuments(config.databaseId, config.collections.contact, [
        Query.orderDesc('$createdAt'),
        Query.limit(limit),
        Query.offset(page * limit),
      ])
      return send(res, 200, { messages: result.documents.map(mapDoc) })
    }

    // PATCH /contact-messages/:id/status
    const contactStatusMatch = path.match(/^\/contact-messages\/([^/]+)\/status$/)
    if (method === 'PATCH' && contactStatusMatch) {
      const body = parseBody(req)
      if (!body) return send(res, 400, { error: 'Invalid JSON body.' })
      const status = clean(body.status, 40)
      const allowed = ['new', 'reviewing', 'resolved']
      if (!allowed.includes(status)) return send(res, 400, { error: 'Invalid status.' })
      await db.updateDocument(config.databaseId, config.collections.contact, contactStatusMatch[1], { status })
      return send(res, 200, { ok: true })
    }

    // POST /categories
    if (method === 'POST' && path === '/categories') {
      const body = parseBody(req)
      if (!body) return send(res, 400, { error: 'Invalid JSON body.' })
      const name = clean(body.name, 120)
      const description = clean(body.description, 1000) || null
      if (!name) return send(res, 400, { error: 'name is required.' })
      const doc = await db.createDocument(config.databaseId, config.collections.categories, ID.unique(), {
        name,
        description,
        is_active: true,
      })
      return send(res, 201, { category: mapDoc(doc) })
    }

    // PATCH /categories/:id/toggle
    const catToggleMatch = path.match(/^\/categories\/([^/]+)\/toggle$/)
    if (method === 'PATCH' && catToggleMatch) {
      const body = parseBody(req)
      if (!body) return send(res, 400, { error: 'Invalid JSON body.' })
      if (typeof body.is_active !== 'boolean') return send(res, 400, { error: 'is_active boolean is required.' })
      await db.updateDocument(config.databaseId, config.collections.categories, catToggleMatch[1], { is_active: body.is_active })
      return send(res, 200, { ok: true })
    }

    // DELETE /categories/:id
    const catDeleteMatch = path.match(/^\/categories\/([^/]+)$/)
    if (method === 'DELETE' && catDeleteMatch) {
      const id = catDeleteMatch[1]
      const refs = await db.listDocuments(config.databaseId, config.collections.resources, [Query.equal('category', id), Query.limit(1)])
      if (refs.total > 0) return send(res, 409, { error: 'Category is assigned to resources and cannot be removed.' })
      await db.deleteDocument(config.databaseId, config.collections.categories, id)
      return send(res, 200, { ok: true })
    }

    // GET /subjects
    if (method === 'GET' && path === '/subjects') {
      const includeInactive = req.query?.include_inactive === 'true'
      const queries = [
        Query.orderAsc('name'),
        Query.limit(1000),
        ...(!includeInactive ? [Query.equal('is_active', true)] : []),
      ]
      const result = await db.listDocuments(config.databaseId, config.collections.subjects, queries)
      return send(res, 200, { subjects: result.documents.map(mapDoc) })
    }

    // POST /subjects
    if (method === 'POST' && path === '/subjects') {
      const body = parseBody(req)
      if (!body) return send(res, 400, { error: 'Invalid JSON body.' })
      const name = clean(body.name, 120)
      const academicLevel = clean(body.academic_level, 40)
      const allowedLevels = ['O-Level', 'A-Level']
      if (!name) return send(res, 400, { error: 'name is required.' })
      if (!allowedLevels.includes(academicLevel)) return send(res, 400, { error: 'academic_level must be O-Level or A-Level.' })
      const doc = await db.createDocument(config.databaseId, config.collections.subjects, ID.unique(), {
        name,
        academic_level: academicLevel,
        is_active: true,
      })
      return send(res, 201, { subject: mapDoc(doc) })
    }

    // PATCH /subjects/:id/toggle
    const subjToggleMatch = path.match(/^\/subjects\/([^/]+)\/toggle$/)
    if (method === 'PATCH' && subjToggleMatch) {
      const body = parseBody(req)
      if (!body) return send(res, 400, { error: 'Invalid JSON body.' })
      if (typeof body.is_active !== 'boolean') return send(res, 400, { error: 'is_active boolean is required.' })
      await db.updateDocument(config.databaseId, config.collections.subjects, subjToggleMatch[1], { is_active: body.is_active })
      return send(res, 200, { ok: true })
    }

    // DELETE /subjects/:id
    const subjDeleteMatch = path.match(/^\/subjects\/([^/]+)$/)
    if (method === 'DELETE' && subjDeleteMatch) {
      const id = subjDeleteMatch[1]
      const refs = await db.listDocuments(config.databaseId, config.collections.resources, [Query.equal('subject', id), Query.limit(1)])
      if (refs.total > 0) return send(res, 409, { error: 'Subject is assigned to resources and cannot be removed.' })
      await db.deleteDocument(config.databaseId, config.collections.subjects, id)
      return send(res, 200, { ok: true })
    }

    return send(res, 404, { error: 'Not found.' })
  } catch (err) {
    error(err?.message || String(err))
    return send(res, 500, { error: 'Internal server error.' })
  }
}
