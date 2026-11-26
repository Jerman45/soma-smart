#!/usr/bin/env node
/**
 * READ-ONLY verification for categories.is_active and Subjects.is_active in AppWrite.
 * Does NOT modify any documents.
 *
 * Required env vars (local/admin key only, NEVER commit or expose):
 *   APPWRITE_ENDPOINT=https://nyc.cloud.appwrite.io/v1
 *   APPWRITE_PROJECT_ID=6b004f710039ef1509e2
 *   APPWRITE_API_KEY=<your-admin-api-key>
 *   APPWRITE_DATABASE_ID=6b0050e4001eda9deb99
 *
 * Usage:
 *   node scripts/verify-is-active.mjs
 */
import { Client, Databases, Query } from 'node-appwrite';

const endpoint = process.env.APPWRITE_ENDPOINT;
const projectId = process.env.APPWRITE_PROJECT_ID;
const apiKey = process.env.APPWRITE_API_KEY;
const databaseId = process.env.APPWRITE_DATABASE_ID || '6b0050e4001eda9deb99';

const TARGETS = [
  { name: 'categories', id: '6b01de16000dbd7db702' },
  { name: 'Subjects', id: '6b02aa10003bf6e84ca2' },
];

if (!endpoint || !projectId || !apiKey) {
  console.error('Missing APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, or APPWRITE_API_KEY');
  process.exit(1);
}

const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
const databases = new Databases(client);

async function listAll(collectionId) {
  const docs = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const res = await databases.listDocuments(databaseId, collectionId, [
      Query.limit(limit),
      Query.offset(offset),
    ]);
    docs.push(...res.documents);
    if (docs.length >= res.total || res.documents.length === 0) break;
    offset += limit;
  }
  return docs;
}

let hasIssues = false;

for (const target of TARGETS) {
  const docs = await listAll(target.id);
  const missing = docs.filter((d) => typeof d.is_active !== 'boolean');
  console.log(`\n[${target.name}] total=${docs.length} missing/invalid is_active=${missing.length}`);

  for (const doc of missing) {
    console.log(` - ${doc.$id}: is_active=${String(doc.is_active)}`);
  }

  if (missing.length > 0) hasIssues = true;
}

if (hasIssues) {
  console.log('\nVerification found missing/invalid is_active values. No changes were made.');
  process.exit(2);
}

console.log('\nVerification complete. All checked documents have boolean is_active. No changes were made.');
