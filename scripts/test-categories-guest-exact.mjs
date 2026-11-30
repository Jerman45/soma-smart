#!/usr/bin/env node
/** READ-ONLY isolated guest test with exact browser query params. No API key/JWT/session. */
const endpoint = process.env.APPWRITE_ENDPOINT || 'https://nyc.cloud.appwrite.io/v1';
const projectId = process.env.APPWRITE_PROJECT_ID || '6b004f710039ef1509e2';
const databaseId = process.env.APPWRITE_DATABASE_ID || '6b0050e4001eda9deb99';
const collectionId = '6b01de16000dbd7db702';

const queries = [
  JSON.stringify({ method: 'limit', values: [1000] }),
  JSON.stringify({ method: 'orderAsc', attribute: 'name' }),
  JSON.stringify({ method: 'equal', attribute: 'is_active', values: [true] }),
];
const params = new URLSearchParams();
queries.forEach((q, i) => params.set(`queries[${i}]`, q));
const url = `${endpoint}/databases/${databaseId}/collections/${collectionId}/documents?${params.toString()}`;

try {
  const res = await fetch(url, { method: 'GET', headers: { 'X-Appwrite-Project': projectId } });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = null; }
  console.log('status:', res.status);
  if (res.ok) { console.log('result: success'); console.log('total:', body?.total); }
  else { console.log('code:', body?.code); console.log('type:', body?.type); console.log('message:', body?.message); }
} catch (err) { console.error('request_failed:', err instanceof Error ? err.message : String(err)); }
