// ADR-178/182: the content Worker bundles the owner-console files; they must hash to the pins
// (owner-api's NMC pins and foundation pins), so a changed file cannot ship unnoticed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ownerData, NMC_PREVIEW_PIN, NMC_BATCH_PIN } from '../cloudflare/owner-data.js';
import { FOUNDATION_DATA_FILES } from '../supabase/functions/owner-api/_shared/foundation-data.js';

const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
test('pins match owner-api', () => {
  const ts = readFileSync('supabase/functions/owner-api/_shared/nmc-preview.ts', 'utf8');
  const pin = (name) => ts.match(new RegExp(`export const ${name} = "([^"]+)"`))[1];
  assert.deepEqual([NMC_PREVIEW_PIN.url, NMC_PREVIEW_PIN.sha256, NMC_BATCH_PIN.url, NMC_BATCH_PIN.sha256], [pin('DATA_URL'), pin('DATA_SHA256'), pin('BATCH_URL'), pin('BATCH_SHA256')]);
});
test('bundled files hash to their pins', () => {
  assert.equal(sha(NMC_PREVIEW_PIN.path), NMC_PREVIEW_PIN.sha256);
  assert.equal(sha(NMC_BATCH_PIN.path), NMC_BATCH_PIN.sha256);
  for (const { path, sha256 } of Object.values(FOUNDATION_DATA_FILES)) assert.equal(sha(path), sha256, path);
});
test('owner data loads and validates', async () => {
  const d = ownerData();
  assert.ok((await d.foundationData()).pack.objectives.length > 0);
  assert.ok(await d.nmcPreview());
  assert.ok((await d.nmcBatch()).batch);
});
