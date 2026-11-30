#!/usr/bin/env node
/**
 * READ-ONLY inspection for Appwrite collection/document permission settings.
 * Does NOT modify any data, permissions, schema, or settings.
 *
 * Required env vars (set locally in your terminal session, NEVER paste in chat):
 *   APPWRITE_ENDPOINT=https://nyc.cloud.appwrite.io/v1
 *   APPWRITE_PROJECT_ID=6b004f710039ef1509e2
 *   APPWRITE_API_KEY=<your-admin-api-key>
 *   APPWRITE_DATABASE_ID=6b0050e4001eda9deb99
 *
 * PowerShell example (run in your terminal, replace with your real key locally):
 *   $env:APPWRITE_ENDPOINT="https://nyc.cloud.appwrite.io/v1"
 *   $env:APPWRITE_PROJECT_ID="6b004f710039ef1509e2"
 *   $env:APPWRITE_DATABASE_ID="6b0050e4001eda9deb99"
 *   $env:APPWRITE_API_KEY="YOUR_LOCAL_ADMIN_KEY"
 *   node .\scripts\inspect-categories-perms.mjs
 */
import { Client, Databases, Query } from 'node-appwrite';

const endpoint = process.env.APPWRITE_ENDPOINT;
const projectId = process.env.APPWRITE_PROJECT_ID;
const apiKey = process.env.APPWRITE_API_KEY;
const databaseId = process.env.APPWRITE_DATABASE_ID || '6b0050e4001eda9deb99';

const TARGETS = [
  { name: 'categories', id: '6b01de16000dbd7db702' },
  { name: 'subjects', id: '6b02aa10003bf6e84ca2' },
];

if (!endpoint || !projectId || !apiKey) {
  console.error('Missing APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, or APPWRITE_API_KEY');
  console.error('Set them in your local terminal session only. Do not paste secrets into chat.');
  process.exit(1);
}

const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
const databases = new Databases(client);

for (const target of TARGETS) {
  console.log(`\n=== ${target.name} (${target.id}) ===`);
  try {
    const col = await databases.getCollection(databaseId, target.id);
    console.log('documentSecurity:', col.documentSecurity);
    console.log('enabled:', col.enabled);
    console.log('collectionPermissions:', JSON.stringify(col.$permissions ?? []));
  } catch (err) {
    const e = err;
    console.error('getCollection failed:', { code: e?.code, type: e?.type, message: e?.message });
  }

  try {
    const docs = await databases.listDocuments(databaseId, target.id, [Query.limit(5)]);
    console.log(`documents(sample up to 5): total=${docs.total}`);
    for (const doc of docs.documents) {
      console.log(` - ${doc.$id} $permissions=${JSON.stringify(doc.$permissions ?? [])} is_active=${String(doc.is_active)}`);
    }
  } catch (err) {
    const e = err;
    console.error('listDocuments failed:', { code: e?.code, type: e?.type, message: e?.message });
  }
}

console.log('\nRead-only inspection complete. No changes were made.');
