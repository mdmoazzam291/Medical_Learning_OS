// Owner-console data for the content Worker (ADR-178, ADR-182, ADR-241). The NMC objective registry and
// the Admin learner preview are private AI drafts: they are read from the private R2 bucket
// (cloudflare/foundation-data.js) and must match the pins in ops/private-data/nmc-foundation-manifest.json.
// The remaining files are bundled from the repository. tests/owner-data-pins.test.js checks that the
// pins agree with owner-api's, so a changed file cannot ship unnoticed.
import { validatePreviewData } from '../src/domain/nmc-admin-learner-preview.js';
import { validateBatch, validateRevisionBatch } from '../src/domain/nmc-concept-batch.js';
import { OwnerError } from '../src/server/owner-d1-routes.js';
import { FOUNDATION_FILES, privateJson } from './foundation-data.js';
import batchFile from '../docs/evidence/2026-11-17-nmc-concept-subject-revisions-batch-v1.json' with { type: 'json' };
import supplement from '../docs/evidence/2026-11-12-nmc-unified-queue-reuse-supplement.json' with { type: 'json' };
import relationships from '../docs/evidence/2026-11-12-nmc-shared-name-relationships.json' with { type: 'json' };
import unified from '../docs/evidence/2026-11-09-nmc-unified-subject-reference-audit.json' with { type: 'json' };
import names from '../docs/evidence/2026-11-09-nmc-names-only-source-linked-draft-projection.json' with { type: 'json' };
import overlay from '../data/nmc-reference-overlay.json' with { type: 'json' };
import catalogue from '../data/nmc-reference-catalogue.json' with { type: 'json' };

export const NMC_PREVIEW_PIN = { url: 'https://raw.githubusercontent.com/mdmoazzam291/Medical_Learning_OS/54cb4ebaf9d47a5e7a2ee661ba743bf9049a85b9/data/nmc-admin-learner-preview.json',
  sha256: '7b3da6798637a5d9893284a7cb1c81de1d2884d568640d8fec83f2e6c9317af4', path: 'data/nmc-admin-learner-preview.json' };
export const NMC_BATCH_PIN = { url: 'https://raw.githubusercontent.com/mdmoazzam291/Medical_Learning_OS/235dd578377582fe2a9111d101db2704233151ee/docs/evidence/2026-11-17-nmc-concept-subject-revisions-batch-v1.json',
  sha256: '1172a375ab96c47ca238b971b2b1340bb54b4890ae3d90e447af20bba78a8d5d', path: 'docs/evidence/2026-11-17-nmc-concept-subject-revisions-batch-v1.json' };
const isRevision = (b) => b?.kind === 'subject-revision';
const once = (fn) => { let v; return () => (v ??= fn()); };
const checked = (fn) => once(() => { try { return fn(); } catch { throw new OwnerError(503, 'pinned_data_invalid'); } });
// A private file that has not loaded (missing, unbound or not as pinned) is a 503; the load is retried
// on the next request. A pinned file that fails validation stays a 503 for the life of the isolate.
const privateChecked = (load, validate) => {
  let valid;
  return async () => {
    if (valid) return valid;
    let raw; try { raw = await load(); } catch { throw new OwnerError(503, 'pinned_data_unavailable'); }
    try { valid = validate(raw); } catch { valid = Promise.reject(new OwnerError(503, 'pinned_data_invalid')); valid.catch(() => {}); }
    return valid;
  };
};

/** env.FOUNDATION_DATA is the private R2 bucket holding the pinned NMC drafts (ADR-241). */
export function ownerData(env = {}) {
  const bucket = env.FOUNDATION_DATA;
  const previewData = privateChecked(() => privateJson(bucket, FOUNDATION_FILES.preview), validatePreviewData);
  const pack = privateChecked(() => privateJson(bucket, FOUNDATION_FILES.registry), (p) => p);
  const batch = checked(() => (isRevision(batchFile) ? validateRevisionBatch(structuredClone(batchFile)) : validateBatch(structuredClone(batchFile))));
  return {
    foundationData: async () => ({ supplement, relationships, unified, names, pack: await pack(), overlay, catalogue }),
    nmcPreview: async () => previewData(),
    nmcBatch: async () => ({ batch: batch(), sha256: NMC_BATCH_PIN.sha256, isRevision: isRevision(batchFile) }),
  };
}
