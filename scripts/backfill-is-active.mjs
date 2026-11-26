#!/usr/bin/env node
/**
 * Controlled backfill for categories.is_active and Subjects.is_active in AppWrite.
 *
 * SAFETY:
 * - DRY-RUN by default: makes NO database changes.
 * - Requires explicit --apply to make changes.
 * - Updates ONLY documents where is_active is null/invalid (typeof !== 'boolean').
 * - Sets ONLY the is_active field to true (preserves all other fields).
 * - Does NOT delete, recreate, or replace any records.
 * - Preserves all existing resource relationships (resources store category/subject IDs; untouched).
 *
 * Required env vars (local/admin key only, NEVER commit or expose):
 *   APPWRITE_ENDPOINT=https://nyc.cloud.appwrite.io/v1
 *   APPWRITE_PROJECT_ID=6b004f710039ef1509e2
 *   APPWRITE_API_KEY=<your-admin-api-key>
 *   APPWRITE_DATABASE_ID=6b0050e4001eda9deb99
 *
 * Usage:
 *   node scripts/backfill-is-active.mjs            # dry-run (no changes)
 *   node scripts/backfill-is-active.mjs --dry-run  # dry-run (no changes)
 *   node scripts/backfill-is-active.mjs --apply    # apply backfill, then verify
 */
import { Client, Databases, Query } from 'node-appwrite';

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
const DRY_RUN = !APPLY; // default is dry-run; --apply required for changes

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

if (args.includes('--apply') && args.includes('--dry-run')) {
  console.error('Use either --dry-run or --apply, not both.');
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

function needsBackfill(doc) {
  return typeof doc.is_active !== 'boolean';
}

async function verifyCollection(target) {
  const docs = await listAll(target.id);
  const invalid = docs.filter(needsBackfill);
  return { total: docs.length, invalid, valid: docs.length - invalid.length };
}

console.log(DRY_RUN ? '=== DRY-RUN MODE (no database changes) ===' : '=== APPLY MODE (will update is_active only) ===');
console.log(`Database: ${databaseId}`);
console.log(`Targets: ${TARGETS.map((t) => `${t.name}(${t.id})`).join(', ')}`);

let totalCandidates = 0;
let totalUpdated = 0;
let totalErrors = 0;

for (const target of TARGETS) {
  console.log(`\n--- ${target.name} (${target.id}) ---`);
  const docs = await listAll(target.id);
  const candidates = docs.filter(needsBackfill);

  console.log(`Total records: ${docs.length}`);
  console.log(`Already valid boolean is_active: ${docs.length - candidates.length}`);
  console.log(`Candidates for backfill (null/invalid): ${candidates.length}`);
  totalCandidates += candidates.length;

  for (const doc of candidates) {
    console.log(`  candidate ${doc.$id} | current is_active=${String(doc.is_active)}`);
  }

  if (DRY_RUN) {
    console.log(`Dry-run: would update ${candidates.length} record(s), setting only is_active=true.`);
    continue;
  }

  for (const doc of candidates) {
    try {
      // Update ONLY is_active. updateDocument patches provided fields; all other fields preserved.
      await databases.updateDocument(databaseId, target.id, doc.$id, { is_active: true });
      totalUpdated += 1;
      console.log(`  updated ${doc.$id} -> is_active=true`);
    } catch (err) {
      totalErrors += 1;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  ERROR updating ${doc.$id}: ${msg}`);
    }
  }
}

console.log('\n=== Summary ===');
console.log(`Mode: ${DRY_RUN ? 'DRY-RUN (no changes made)' : 'APPLY'}`);
console.log(`Total candidates: ${totalCandidates}`);
if (!DRY_RUN) {
  console.log(`Total updated: ${totalUpdated}`);
  console.log(`Total errors: ${totalErrors}`);

  console.log('\n=== Post-apply verification ===');
  for (const target of TARGETS) {
    const result = await verifyCollection(target);
    console.log(`[${target.name}] total=${result.total} valid_boolean=${result.valid} missing/invalid=${result.invalid.length}`);
    for (const doc of result.invalid) {
      console.log(` - ${doc.$id}: is_active=${String(doc.is_active)}`);
    }
  }

  if (totalErrors > 0) {
    console.error('\nCompleted with errors. Review logs above; no records were deleted/recreated/replaced.');
    process.exit(1);
  }
} else {
  console.log('No database changes were made.');
  console.log('Re-run with --apply only after reviewing the dry-run output.');
}
