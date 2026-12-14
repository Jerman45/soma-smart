#!/usr/bin/env node
/**
 * Read-only inspection of legacy Appwrite category and subject permissions.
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

async function readAppwrite(path, queries = []) {
  const url = new URL(`${endpoint}${path}`)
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
  return body
}

for (const target of targets) {
  const collectionPath = `/databases/${encodeURIComponent(databaseId)}/collections/${encodeURIComponent(target.id)}`
  console.log(`\n=== ${target.name} ===`)

  try {
    const collection = await readAppwrite(collectionPath)
    console.log('documentSecurity:', collection.documentSecurity)
    console.log('enabled:', collection.enabled)
    console.log('collectionPermissions:', JSON.stringify(collection.$permissions ?? []))
  } catch (cause) {
    console.error('getCollection failed:', cause instanceof Error ? cause.message : 'Unknown error')
  }

  try {
    const result = await readAppwrite(`${collectionPath}/documents`, [
      { method: 'limit', values: [5] },
    ])
    if (!Array.isArray(result?.documents)) throw new Error('Invalid documents response.')
    console.log(`documents(sample up to 5): total=${result.total}`)
    for (const document of result.documents) {
      console.log(` - ${document.$id} $permissions=${JSON.stringify(document.$permissions ?? [])} is_active=${String(document.is_active)}`)
    }
  } catch (cause) {
    console.error('listDocuments failed:', cause instanceof Error ? cause.message : 'Unknown error')
  }
}

console.log('\nRead-only inspection complete. No changes were made.')
