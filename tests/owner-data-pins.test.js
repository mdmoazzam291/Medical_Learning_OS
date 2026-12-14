// ADR-178/182/241: the content Worker's owner-console data must hash to the pins (owner-api's NMC pins
// and foundation pins), so a changed file cannot ship unnoticed. The private NMC drafts come from the
// private R2 bucket and must match ops/private-data/nmc-foundation-manifest.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { ownerData, NMC_PREVIEW_PIN, NMC_BATCH_PIN } from '../cloudflare/owner-data.js';
import { FOUNDATION_FILES, resetPrivateJson } from '../cloudflare/foundation-data.js';
import { FOUNDATION_DATA_FILES } from '../supabase/functions/owner-api/_shared/foundation-data.js';
import { manifest, hasPrivateData, privatePath, PRIVATE_DATA_SKIP } from '../scripts/private-data.js';
import workerManifest from '../ops/private-data/nmc-foundation-manifest.json' with { type: 'json' };

const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const pins = new Map(manifest.files.map((f) => [f.path, f]));
const skip = !hasPrivateData(...Object.values(FOUNDATION_FILES)) && PRIVATE_DATA_SKIP;

/** An in-memory stand-in for the R2 binding: path -> bytes. */
function fakeBucket(objects) {
  const gets = [];
  return { gets, async get(key) { gets.push(key); const b = objects.get(key); return b ? { arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) } : null; } };
}
const localBucket = () => fakeBucket(new Map(Object.values(FOUNDATION_FILES).map((p) => [p, readFileSync(privatePath(p))])));

test('pins match owner-api', () => {
  const ts = readFileSync('supabase/functions/owner-api/_shared/nmc-preview.ts', 'utf8');
  const pin = (name) => ts.match(new RegExp(`export const ${name} = "([^"]+)"`))[1];
  assert.deepEqual([NMC_PREVIEW_PIN.url, NMC_PREVIEW_PIN.sha256, NMC_BATCH_PIN.url, NMC_BATCH_PIN.sha256], [pin('DATA_URL'), pin('DATA_SHA256'), pin('BATCH_URL'), pin('BATCH_SHA256')]);
});
test('private pins agree with the existing preview and registry pins', () => {
  assert.equal(pins.get(NMC_PREVIEW_PIN.path).sha256, NMC_PREVIEW_PIN.sha256);
  assert.equal(pins.get(FOUNDATION_DATA_FILES.pack.path).sha256, FOUNDATION_DATA_FILES.pack.sha256);
  for (const path of Object.values(FOUNDATION_FILES)) assert.ok(pins.has(path), path);
  assert.equal(manifest.bucket, 'mlos-foundation-data');
  const wrangler = readFileSync('wrangler.content.jsonc', 'utf8');
  assert.match(wrangler, /"binding": "FOUNDATION_DATA", "bucket_name": "mlos-foundation-data"/);
});
test('bundled files hash to their pins', () => {
  assert.equal(sha(NMC_BATCH_PIN.path), NMC_BATCH_PIN.sha256);
  for (const { path, sha256 } of Object.values(FOUNDATION_DATA_FILES)) {
    if (pins.has(path)) continue; // private: checked against the manifest above and in R2 by the sync workflow
    assert.equal(sha(path), sha256, path);
  }
});
test('the Worker no longer bundles any private NMC draft', () => {
  for (const file of ['cloudflare/owner-data.js', 'cloudflare/content-worker.js']) {
    const src = readFileSync(file, 'utf8');
    for (const { path } of manifest.files) assert.ok(!src.includes(`'../${path}'`), `${file} must not import ${path}`);
  }
});
test('owner data loads and validates from the private bucket', { skip }, async () => {
  resetPrivateJson();
  const d = ownerData({ FOUNDATION_DATA: localBucket() });
  assert.ok((await d.foundationData()).pack.objectives.length > 0);
  assert.ok((await d.nmcPreview()).items.length > 0);
  assert.ok((await d.nmcBatch()).batch);
});
test('missing, unbound or altered private data fails closed with 503 and is retried', async () => {
  resetPrivateJson();
  for (const env of [{}, { FOUNDATION_DATA: fakeBucket(new Map()) }]) {
    const d = ownerData(env);
    await assert.rejects(d.nmcPreview(), (e) => e.status === 503 && e.code === 'pinned_data_unavailable');
    await assert.rejects(d.foundationData(), (e) => e.status === 503 && e.code === 'pinned_data_unavailable');
  }
  const pin = pins.get(FOUNDATION_FILES.preview);
  const altered = fakeBucket(new Map([[FOUNDATION_FILES.preview, new Uint8Array(pin.bytes)]]));
  await assert.rejects(ownerData({ FOUNDATION_DATA: altered }).nmcPreview(), (e) => e.code === 'pinned_data_unavailable');
  const empty = fakeBucket(new Map());
  const d = ownerData({ FOUNDATION_DATA: empty });
  await assert.rejects(d.nmcPreview());
  await assert.rejects(d.nmcPreview());
  assert.equal(empty.gets.length, 2, 'a failed load is not cached');
  resetPrivateJson();
});
test('a pinned file that fails validation is pinned_data_invalid', async () => {
  resetPrivateJson();
  const bytes = new TextEncoder().encode('{"contractId":"wrong"}');
  const realPin = workerManifest.files.find((f) => f.path === FOUNDATION_FILES.preview); // the Worker loader's own pin object
  const saved = { ...realPin };
  Object.assign(realPin, { bytes: bytes.byteLength, sha256: createHash('sha256').update(bytes).digest('hex') });
  try {
    const d = ownerData({ FOUNDATION_DATA: fakeBucket(new Map([[FOUNDATION_FILES.preview, bytes]])) });
    await assert.rejects(d.nmcPreview(), (e) => e.status === 503 && e.code === 'pinned_data_invalid');
  } finally { Object.assign(realPin, saved); resetPrivateJson(); }
});
