#!/usr/bin/env node
/**
 * READ-ONLY isolated guest test. No API key, no JWT, no session.
 * Tests whether Categories collection allows unauthenticated listDocuments.
 */

const endpoint = process.env.APPWRITE_ENDPOINT || 'https://nyc.cloud.appwrite.io/v1';
const projectId = process.env.APPWRITE_PROJECT_ID || '6b004f710039ef1509e2';
const databaseId = process.env.APPWRITE_DATABASE_ID || '6b0050e4001eda9deb99';
const collectionId = '6b01de16000dbd7db702';

const url = `${endpoint}/databases/${databaseId}/collections/${collectionId}/documents?queries[]=${encodeURIComponent(JSON.stringify({ method: 'limit', values: [1] }))}`;

try {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      'X-Appwrite-Project': projectId,
    },
  });

  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = null; }

  console.log('status:', res.status);
  if (res.ok) {
    console.log('result: success');
    console.log('total:', body?.total);
  } else {
    console.log('code:', body?.code);
    console.log('type:', body?.type);
    console.log('message:', body?.message);
  }
} catch (err) {
  console.error('request_failed:', err instanceof Error ? err.message : String(err));
}
