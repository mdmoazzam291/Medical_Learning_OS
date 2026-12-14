// ADR-241: the content Worker reads the private NMC foundation drafts from the private R2 bucket
// (binding FOUNDATION_DATA) instead of bundling them from the repository (ADR-182, superseded).
// Every object must have exactly the size and SHA-256 pinned in ops/private-data/nmc-foundation-manifest.json,
// so only bytes that were reviewed in a pull request can be served. Fails closed; a failed load is not
// cached, so the next request retries (for example once the objects have been uploaded).
import manifest from '../ops/private-data/nmc-foundation-manifest.json' with { type: 'json' };

const pins = new Map(manifest.files.map((pin) => [pin.path, pin]));
const loads = new Map();

export const FOUNDATION_FILES = Object.freeze({
  registry: 'data/nmc-learning-foundation-drafts.json',
  preview: 'data/nmc-admin-learner-preview.json',
  misconceptions: 'data/nmc-concept-misconceptions.json',
  confusions: 'data/nmc-concept-confusions.json',
});

async function sha256Hex(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function load(bucket, pin) {
  if (!bucket?.get) throw new Error('foundation_data_unbound');
  const object = await bucket.get(pin.path);
  if (!object) throw new Error('foundation_data_missing');
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (bytes.byteLength !== pin.bytes || await sha256Hex(bytes) !== pin.sha256) throw new Error('foundation_data_mismatch');
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Parsed JSON of one pinned private file, cached per isolate once it has loaded and matched its pin. */
export function privateJson(bucket, path) {
  const pin = pins.get(path);
  if (!pin) return Promise.reject(new Error('foundation_data_unpinned'));
  let pending = loads.get(path);
  if (!pending) {
    pending = load(bucket, pin);
    loads.set(path, pending);
    pending.catch((e) => {
      loads.delete(path);
      console.error(JSON.stringify({ event: 'foundation_data_unavailable', path, code: e instanceof Error ? e.message : 'unknown' }));
    });
  }
  return pending;
}

/** Test hook: forget cached loads. */
export function resetPrivateJson() { loads.clear(); }
