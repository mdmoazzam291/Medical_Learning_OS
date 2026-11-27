// ADR-178: the content Worker's NMC pins equal owner-api's, and a wrong checksum fails closed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownerData, NMC_PREVIEW_PIN, NMC_BATCH_PIN } from '../cloudflare/owner-data.js';

test('pins match owner-api', () => {
  const ts = readFileSync('supabase/functions/owner-api/_shared/nmc-preview.ts', 'utf8');
  const pin = (name) => ts.match(new RegExp(`export const ${name} = "([^"]+)"`))[1];
  assert.deepEqual([NMC_PREVIEW_PIN.url, NMC_PREVIEW_PIN.sha256, NMC_BATCH_PIN.url, NMC_BATCH_PIN.sha256], [pin('DATA_URL'), pin('DATA_SHA256'), pin('BATCH_URL'), pin('BATCH_SHA256')]);
});
test('pinned data fails closed on a wrong checksum or a failed fetch', async () => {
  const bad = ownerData({ fetchFn: async () => new Response('{"tampered":true}') });
  await assert.rejects(bad.nmcPreview(), (e) => e.status === 503 && e.code === 'pinned_data_checksum_mismatch');
  const down = ownerData({ fetchFn: async () => new Response('no', { status: 404 }) });
  await assert.rejects(down.nmcBatch(), (e) => e.status === 503 && e.code === 'pinned_data_unavailable');
});
test('foundation data loads (from the working tree under Node) and matches its pins', async () => {
  const data = await ownerData().foundationData();
  assert.ok(Array.isArray(data.pack?.objectives) && data.pack.objectives.length > 0);
});
