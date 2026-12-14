#!/usr/bin/env node
/**
 * Read-only verification of legacy Appwrite category/subject is_active values.
 * Requires local APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY,
 * and APPWRITE_DATABASE_ID environment variables. Never prints credential values.
 */
const endpoint = process.env.APPWRITE_ENDPOINT?.replace(/\/+$/, '')
const projectId = process.env.APPWRITE_PROJECT_ID
const apiKey = process.env.APPWRITE_API_KEY
const databaseId = process.env.APPWRITE_DATABASE_ID

const targets = [
  { name: 'categories', id: '6b01de16000dbd7db702' },
  { name: 'subjects', id: '6b02aa10003bf6e84ca2' },
]

if (!endpoint || !projectId || !apiKey || !databaseId) {
  console.error('Missing APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY, or APPWRITE_DATABASE_ID')
  process.exit(1)
}

async function listPage(collectionId, limit, offset) {
  const url = new URL(`${endpoint}/databases/${encodeURIComponent(databaseId)}/collections/${encodeURIComponent(collectionId)}/documents`)
  const queries = [
    { method: 'limit', values: [limit] },
    { method: 'offset', values: [offset] },
  ]
  queries.forEach((query, index) => {
    url.searchParams.set(`queries[${index}]`, JSON.stringify(query))
  })

  const response = await fetch(url, {
    headers: {
      'X-Appwrite-Project': projectId,
      'X-Appwrite-Key': apiKey,
    },
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`Appwrite request failed with status ${response.status}${body?.type ? ` (${body.type})` : ''}`)
  }
  if (!Array.isArray(body?.documents) || typeof body.total !== 'number') {
    throw new Error('Invalid documents response.')
  }
  return body
}

async function listAll(collectionId) {
  const documents = []
  const limit = 100
  let offset = 0

  while (true) {
    const page = await listPage(collectionId, limit, offset)
    documents.push(...page.documents)
    if (documents.length >= page.total || page.documents.length === 0) return documents
    offset += page.documents.length
  }
}

let hasIssues = false

for (const target of targets) {
  const documents = await listAll(target.id)
  const invalid = documents.filter((document) => typeof document.is_active !== 'boolean')
  console.log(`\n[${target.name}] total=${documents.length} missing/invalid is_active=${invalid.length}`)

  for (const document of invalid) {
    console.log(` - ${document.$id}: is_active=${String(document.is_active)}`)
  }

  if (invalid.length > 0) hasIssues = true
}

if (hasIssues) {
  console.log('\nVerification found missing/invalid is_active values. No changes were made.')
  process.exit(2)
}

console.log('\nVerification complete. All checked documents have boolean is_active. No changes were made.')
