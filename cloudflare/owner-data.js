// Owner-console data for the content Worker (ADR-178, cutover plan item 2a): the same commit-pinned,
// SHA-256-checked GitHub files owner-api reads (fail closed). foundationData reuses owner-api's
// loader; the NMC preview and batch pins are owner-api's (tests/owner-data-pins.test.js keeps the
// two copies equal).
import { loadFoundationData } from '../supabase/functions/owner-api/_shared/foundation-data.js';
import { validatePreviewData } from '../src/domain/nmc-admin-learner-preview.js';
import { validateBatch, validateRevisionBatch } from '../src/domain/nmc-concept-batch.js';
import { OwnerError } from '../src/server/owner-d1-routes.js';

export const NMC_PREVIEW_PIN = { url: 'https://raw.githubusercontent.com/mdmoazzam291/Medical_Learning_OS/dad4cbd99e959d999263d49f8d8b256dcc433881/data/nmc-admin-learner-preview.json',
  sha256: '2d056482b204c61800708c65e0f0d18ec09a7d791d1fc0fe6979da8bf3050787' };
export const NMC_BATCH_PIN = { url: 'https://raw.githubusercontent.com/mdmoazzam291/Medical_Learning_OS/235dd578377582fe2a9111d101db2704233151ee/docs/evidence/2026-11-17-nmc-concept-subject-revisions-batch-v1.json',
  sha256: '1172a375ab96c47ca238b971b2b1340bb54b4890ae3d90e447af20bba78a8d5d' };
const fail = (status, code) => { throw new OwnerError(status, code); };
const isRevision = (b) => b?.kind === 'subject-revision';

export function ownerData({ fetchFn = fetch } = {}) {
  const cache = new Map();
  async function pinnedJson({ url, sha256 }, validate) {
    if (cache.has(url)) return cache.get(url);
    const res = await fetchFn(url, { headers: { 'User-Agent': 'medical-learning-os-content-worker' } });
    if (!res.ok) fail(503, 'pinned_data_unavailable');
    const bytes = new Uint8Array(await res.arrayBuffer());
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map((b) => b.toString(16).padStart(2, '0')).join('');
    if (digest !== sha256) fail(503, 'pinned_data_checksum_mismatch');
    let value; try { value = validate(JSON.parse(new TextDecoder().decode(bytes))); } catch { fail(503, 'pinned_data_invalid'); }
    cache.set(url, value);
    return value;
  }
  return {
    foundationData: () => loadFoundationData(),
    nmcPreview: () => pinnedJson(NMC_PREVIEW_PIN, validatePreviewData),
    nmcBatch: async () => {
      const batch = await pinnedJson(NMC_BATCH_PIN, (b) => (isRevision(b) ? validateRevisionBatch(b) : validateBatch(b)));
      return { batch, sha256: NMC_BATCH_PIN.sha256, isRevision: isRevision(batch) };
    },
  };
}
