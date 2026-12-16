// Shared setup for the Founding Reviewer tests (ADR-249, ADR-251). Synthetic only.
import { readFileSync } from 'node:fs';
import { sampleDoc } from './recalled-question-sample.js';
import { contentFixture, ADMIN } from './d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../../src/server/content-d1-api.js';
import { handleStudyRequest, studyOriginSet } from '../../src/server/study-d1-api.js';
import { validateBatch } from '../../src/domain/nmc-concept-batch.js';

export { ADMIN };
export const R1 = 'aaaaaaaa-0000-4000-8000-000000000001';
export const R2 = 'aaaaaaaa-0000-4000-8000-000000000002';
export const L = 'bbbbbbbb-0000-4000-8000-000000000003';

export async function setup() {
  // ADR-255: a sign-in directory the test can change (accounts created, emails confirmed).
  const directory = [{ id: R1, email: 'dr.a@example.com', emailConfirmedAt: '2026-12-01T00:00:00Z' }, { id: R2, email: 'dr.b@example.com', emailConfirmedAt: '2026-12-01T00:00:00Z' }, { id: L, email: 'dr.b@example.com.au', emailConfirmedAt: '2026-12-01T00:00:00Z' }];
  const signin = { search: async (q) => ({ users: directory.filter((u) => u.email.includes(q)) }), users: async (ids) => directory.filter((u) => ids.includes(u.id)) };
  const clock = { at: new Date('2026-12-15T12:00:00.000Z') };
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => clock.at, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }),
    signin, nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const owner = async (method, path, body) => { const r = await handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps); return { status: r.status, body: await r.json() }; };
  const as = (user) => async (method, path, body) => {
    const r = await handleStudyRequest(new Request(`https://w.example/functions/v1/study-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }),
      { db: d1, allowedOrigins: studyOriginSet(''), now: () => clock.at, authenticate: async () => ({ userId: user }), signin });
    return { status: r.status, body: await r.json() };
  };
  const concepts = [{ conceptKey: 'nmc-concept:' + '0'.padStart(16, 'b'), existingConceptId: null, document: { label: 'Review concept', aliases: [], classification: { subjects: ['anaesthesia'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' }, linkedCodes: [], reviewFlags: [] }];
  const batch = { schemaVersion: 1, batchId: 'recalled-review-v1', subjectId: 'physiology', counts: { concepts: 1, newConcepts: 1, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await owner('POST', '/nmc-preview/staged-batches', { batch });
  const [c] = (await owner('POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: 'Owner reviewed identity and classification for this synthetic test.', attested: true })).body.receipts.map((r) => r.conceptId);
  const doc = (id, guideline) => sampleDoc({ id, explanationSource: { kind: 'owner-written' }, questionImages: [], concepts: [{ conceptId: c, role: 'primary', fit: 'exact', testedPoint: null }],
    enrichment: { ...sampleDoc().enrichment, guidelineDependent: guideline } });
  const qs = [doc('UPYQ-1111111111aaaaaaaaaa', false), doc('UPYQ-2222222222bbbbbbbbbb', false), doc('UPYQ-3333333333cccccccccc', true)];
  await owner('POST', '/nmc-preview/recalled-questions', { source: 'review v1', questions: qs });
  await owner('POST', '/nmc-preview/recalled-questions/promote', {});
  return { d1, clock, owner, as, directory, v: qs.map((q) => q.id + '@1') };
}

