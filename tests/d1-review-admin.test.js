// ADR-164: the rest of review-api on D1 — review bundles and batches, measurements,
// source rights, note drafts and queues. Synthetic, nonclinical fixture content only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentFixture, draftCatalog, ADMIN, OTHER, QV } from './helpers/d1-content-fixture.js';
import { readCatalog } from '../src/adapters/d1-catalog.js';
import { recordFullQuestionReviewBundle, recordStructuredReviewBatch, recordReferencesBatchWithMeasurement, recordReviewMeasurement, recordContentReview, ReviewError } from '../src/adapters/d1-reviews.js';
import { resolveSourceRights, createNoteDraft, questionReviewQueue, noteReviewQueue, measurementSummary, batchMeasurementSummary, adminSearch, pipelineStatus, pgJsonTimestamp, AdminContentError } from '../src/adapters/d1-content-admin.js';
import { pgNumericDiv, pgRoundDouble, pgMedian } from '../src/domain/pg-numeric.js';
import { pgJsonbSha256 } from '../src/domain/pg-jsonb.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';

const NOW = new Date('2026-11-27T05:00:00.000Z');
const SESSION = '12345678-1234-4234-8234-123456789012';
let n = 0; const newId = () => `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`;
const refused = (p, code) => assert.rejects(p, (e) => (e instanceof ReviewError ? e.code : e.message) === code, code);

// A catalog with `count` in-review questions citing `sourceId` (ids q:k@1).
function manyQuestions(count, sourceId = 'demo:project-doctrine:v1') {
  const c = draftCatalog();
  const base = c.questions[0];
  if (!c.sources.some((s) => s.sourceId === sourceId)) c.sources.push({ ...c.sources[0], sourceId, title: `Synthetic ${sourceId}` });
  c.questions = Array.from({ length: count }, (_, k) => ({ ...structuredClone(base), questionId: `q:${k}`, questionVersionId: `q:${k}@1`, stem: `Synthetic stem ${k}`, sourceIds: [sourceId], status: 'in_review' }));
  return c;
}

test('numeric helpers equal Postgres (division scale, half-to-even rounding of medians)', () => {
  assert.equal(pgNumericDiv(2, 7).text, '0.28571428571428571429');
  assert.equal(pgNumericDiv(3, 1).text, '3.0000000000000000');
  assert.equal(pgNumericDiv(1, 123456).text, '0.000008100051840331778123');
  assert.deepEqual([pgRoundDouble(pgMedian([1, 2])), pgRoundDouble(pgMedian([2, 3])), pgRoundDouble(pgMedian([10, 20, 25, 40]))], [2, 2, 22]);
});

test('full question review: three approvals in one write, then the question is verified', async () => {
  const d1 = await contentFixture();
  const r = await recordFullQuestionReviewBundle(d1, { questionVersionId: QV, reviewerId: ADMIN, medicalNotes: 'm', referencesNotes: 'r', rightsNotes: 'x', attestationVersion: 'full-question-review-attestation-v1', attested: true, now: NOW, newId });
  assert.equal(r.reviewCount, 3); assert.deepEqual(r.reviews.map((x) => x.reviewKind), ['medical', 'references', 'rights']);
  const { body, version } = await readCatalog(d1);
  assert.equal(body.questions[0].status, 'verified'); assert.equal(version, 13);
  await refused(recordFullQuestionReviewBundle(d1, { questionVersionId: QV, reviewerId: ADMIN, medicalNotes: 'm', referencesNotes: 'r', rightsNotes: 'x', attestationVersion: 'full-question-review-attestation-v1', attested: true }), 'question_not_in_review');
  const d2 = await contentFixture();
  await recordContentReview(d2, { questionVersionId: QV, reviewKind: 'medical', reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: NOW });
  await refused(recordFullQuestionReviewBundle(d2, { questionVersionId: QV, reviewerId: ADMIN, medicalNotes: 'm', referencesNotes: 'r', rightsNotes: 'x', attestationVersion: 'full-question-review-attestation-v1', attested: true }), 'full_review_requires_unreviewed_version');
  await refused(recordFullQuestionReviewBundle(d2, { questionVersionId: QV, reviewerId: ADMIN, medicalNotes: 'm', referencesNotes: 'r', rightsNotes: 'x', attestationVersion: 'v0', attested: true }), 'full_review_attestation_required');
});

test('structured batch: 500 targets in one write, within the D1 free-plan query budget', async () => {
  const d1 = await contentFixture({ body: manyQuestions(500) });
  let queries = 0; const real = d1.prepare; d1.prepare = (sql) => { queries += 1; return real.call(d1, sql); };
  const batches = []; const realBatch = d1.batch; d1.batch = async (s) => { batches.push(s.length); return realBatch.call(d1, s); };
  const ids = Array.from({ length: 500 }, (_, k) => `q:${k}@1`);
  const r = await recordStructuredReviewBatch(d1, { targetType: 'question_version', targetIds: ids, reviewKind: 'medical', reviewerId: ADMIN, decision: 'approved', reasonCode: 'human_reviewed_no_issue', attestationVersion: 'structured-human-review-v1', attested: true, now: NOW, newId });
  d1.prepare = real; d1.batch = realBatch;
  assert.equal(r.decisionCount, 500);
  const reads = queries - batches[0];
  assert.ok(reads <= 20, `reads ${reads}`);
  assert.equal(batches.length, 1, 'one write');
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM content_review_events WHERE review_kind = 'medical'").get().n, 500);
  assert.equal((await readCatalog(d1)).version, 510);
  assert.match(d1.raw.prepare('SELECT notes FROM content_review_events LIMIT 1').get().notes, /Reason code: human_reviewed_no_issue\.$/);
});

test('structured batch is all-or-nothing and keeps Postgres codes', async () => {
  const d1 = await contentFixture({ body: manyQuestions(3) });
  await recordContentReview(d1, { questionVersionId: 'q:2@1', reviewKind: 'references', reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: NOW });
  await refused(recordStructuredReviewBatch(d1, { targetType: 'question_version', targetIds: ['q:0@1', 'q:1@1', 'q:2@1'], reviewKind: 'references', reviewerId: ADMIN, decision: 'approved', reasonCode: 'human_reviewed_no_issue', attestationVersion: 'structured-human-review-v1', attested: true, now: NOW, newId }), 'review_already_recorded');
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM content_review_events WHERE review_kind = 'references'").get().n, 1, 'nothing from the failed batch');
  await refused(recordStructuredReviewBatch(d1, { targetType: 'question_version', targetIds: ['q:0@1'], reviewKind: 'medical', reviewerId: ADMIN, decision: 'approved', reasonCode: 'other_review_problem', attestationVersion: 'structured-human-review-v1', attested: true }), 'structured_review_reason_decision_mismatch');
  await refused(recordStructuredReviewBatch(d1, { targetType: 'question_version', targetIds: ['q:0@1', 'q:0@1'], reviewKind: 'medical', reviewerId: ADMIN, decision: 'approved', reasonCode: 'human_reviewed_no_issue', attestationVersion: 'structured-human-review-v1', attested: true }), 'structured_review_duplicate_target');
});

test('references batch with measurement: exactly the seven expected targets, then a summary', async () => {
  const d1 = await contentFixture({ body: manyQuestions(7, 'asa:preop-fasting:2017'), rightsEvent: false });
  const ids = Array.from({ length: 7 }, (_, k) => `q:${k}@1`);
  const args = { questionVersionIds: ids, decisions: ['approved', 'approved', 'rejected', 'approved', 'approved', 'approved', 'rejected'], notes: Array(7).fill('checked'), reviewerId: ADMIN, experimentId: 'm02c-references-workflow-v2', workflowMode: 'standard', clientSessionId: SESSION, foregroundActiveMs: 1000, elapsedWallMs: 2000, queueSize: 7, attestationVersion: 'references-batch-attestation-v1', attested: true, now: NOW, newId };
  await refused(recordReferencesBatchWithMeasurement(d1, { ...args, questionVersionIds: [...ids.slice(0, 6), 'q:9@1'] }), 'review_batch_targets_changed');
  const r = await recordReferencesBatchWithMeasurement(d1, args);
  assert.equal(r.sourceId, 'asa:preop-fasting:2017'); assert.equal(r.decisionCount, 7);
  const s = await batchMeasurementSummary(d1, 'm02c-references-workflow-v2');
  assert.deepEqual(s.workflows, [{ workflowMode: 'standard', batches: 1, decisions: 7, approved: 5, rejected: 2, rejectionRate: Number('0.28571428571428571429'), foregroundActiveMs: 1000, elapsedWallMs: 2000 }]);
});

test('review measurements are idempotent per review and summarised with Postgres medians', async () => {
  const d1 = await contentFixture({ body: manyQuestions(2) });
  const r1 = await recordContentReview(d1, { questionVersionId: 'q:0@1', reviewKind: 'references', reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: NOW });
  const r2 = await recordContentReview(d1, { questionVersionId: 'q:1@1', reviewKind: 'references', reviewerId: ADMIN, decision: 'rejected', notes: 'no', now: NOW });
  const m = (reviewId, fg) => recordReviewMeasurement(d1, { reviewId, reviewerId: ADMIN, workflowMode: 'claim_first', experimentId: 'exp-1', clientSessionId: SESSION, foregroundActiveMs: fg, elapsedWallMs: fg + 1, queueSize: 2, now: NOW, newId });
  const first = await m(r1.review_id, 1000);
  assert.deepEqual(await m(r1.review_id, 1000), first, 'same request again returns the same row');
  await refused(m(r1.review_id, 999), 'conflicting_review_measurement_retry');
  await m(r2.review_id, 2001);
  const s = await measurementSummary(d1, 'exp-1');
  assert.equal(s.decisionCount, 2);
  assert.deepEqual(s.workflows[0], { workflowMode: 'claim_first', decisions: 2, approved: 1, rejected: 1, rejectionRate: 0.5, totalForegroundActiveMs: 3001, medianForegroundActiveMs: 1500, totalElapsedWallMs: 3003, medianElapsedWallMs: 1502 });
  await refused(recordReviewMeasurement(d1, { reviewId: r1.review_id, reviewerId: ADMIN, workflowMode: 'source_first', clientSessionId: SESSION, foregroundActiveMs: 1, elapsedWallMs: 1, queueSize: 1 }), 'review_measurement_mode_kind_mismatch');
});

test('source rights: one event per source, catalog rights and version updated', async () => {
  const d1 = await contentFixture({ rightsEvent: false });
  const r = await resolveSourceRights(d1, { sourceId: 'demo:project-doctrine:v1', reviewerId: ADMIN, rightsStatus: 'owned', evidence: '  written for tests  ', now: NOW, newId });
  assert.match(r.source_fingerprint_sha256, /^[0-9a-f]{64}$/);
  const { body, version } = await readCatalog(d1);
  assert.deepEqual(body.sources[0].rights, { status: 'owned', evidence: 'written for tests' });
  assert.equal(version, 11);
  await refused(resolveSourceRights(d1, { sourceId: 'demo:project-doctrine:v1', reviewerId: ADMIN, rightsStatus: 'licensed', evidence: 'again', now: NOW, newId }), 'source_rights_already_resolved');
  await refused(resolveSourceRights(d1, { sourceId: 'missing', reviewerId: ADMIN, rightsStatus: 'owned', evidence: 'x' }), 'unknown_source');
  await refused(resolveSourceRights(d1, { sourceId: 'demo:project-doctrine:v1', reviewerId: OTHER, rightsStatus: 'owned', evidence: 'x' }), 'reviewer_not_authorized');
});

test('note drafts chain versions and use the Postgres content fingerprint', async () => {
  const d1 = await contentFixture();
  const conceptId = (await readCatalog(d1)).body.concepts[0].conceptId;
  const args = { conceptId, title: ' Title ', bodyMarkdown: 'Body', sourceIds: ['demo:project-doctrine:v1'], provenance: { kind: 'ai_generated_original', evidence: 'model draft' }, authorId: ADMIN, now: NOW, newId };
  const a = await createNoteDraft(d1, args);
  assert.equal(a.version, 1); assert.equal(a.supersedesNoteVersionId, null);
  assert.equal(a.contentSha256, await pgJsonbSha256({ conceptId, version: 1, supersedesNoteVersionId: null, title: 'Title', bodyMarkdown: 'Body', sourceIds: args.sourceIds, provenance: args.provenance, authorId: ADMIN }));
  const b = await createNoteDraft(d1, args);
  assert.equal(b.version, 2); assert.equal(b.supersedesNoteVersionId, a.noteVersionId);
  await refused(createNoteDraft(d1, { ...args, conceptId: 'C-none' }), 'neural_concept_unknown');
  await refused(createNoteDraft(d1, { ...args, sourceIds: ['nope'] }), 'neural_source_unknown');
});

test('queues list what is still waiting for this reviewer and kind', async () => {
  const d1 = await contentFixture({ body: manyQuestions(2) });
  await recordContentReview(d1, { questionVersionId: 'q:0@1', reviewKind: 'medical', reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: NOW });
  const q = await questionReviewQueue(d1, 'medical');
  assert.deepEqual(q.items.map((i) => i.question.questionVersionId), ['q:1@1']);
  assert.equal(q.items[0].mediaReview, null); assert.equal(q.items[0].sources.length, 1);
  const conceptId = (await readCatalog(d1)).body.concepts[0].conceptId;
  d1.raw.prepare("INSERT INTO neural_canonical_note_versions (id, concept_id, version, title, body_markdown, source_ids, status, content_sha256, author_id, provenance) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ?, 1, 'T', 'B', '[\"demo:project-doctrine:v1\"]', 'in_review', ?, ?, '{\"kind\": \"ai_generated_original\", \"evidence\": \"x\"}')").run(conceptId, 'a'.repeat(64), OTHER);
  d1.raw.prepare("INSERT INTO neural_canonical_note_versions (id, concept_id, version, title, body_markdown, source_ids, status, content_sha256, author_id, provenance) VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', ?, 2, 'T', 'B', '[\"demo:project-doctrine:v1\"]', 'in_review', ?, ?, '{\"kind\": \"ai_generated_original\", \"evidence\": \"x\"}')").run(conceptId, 'b'.repeat(64), ADMIN);
  const nq = await noteReviewQueue(d1, 'medical', ADMIN);
  assert.deepEqual(nq.items.map((i) => i.note.noteVersionId), ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'], 'own note excluded');
  assert.equal(nq.catalogVersion, 11);
});

test('routes answer like review-api for the moved endpoints', async () => {
  const d1 = await contentFixture({ rightsEvent: false });
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }) };
  const call = (method, path, body) => handleContentRequest(new Request(`https://w.example/content-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  let res = await call('POST', '/source-rights', { sourceId: 'demo:project-doctrine:v1', rightsStatus: 'owner_waived', evidence: 'x' });
  assert.equal(res.status, 400); assert.equal((await res.json()).error, 'invalid_rights_status', 'the route does not accept owner_waived, as in review-api');
  res = await call('POST', '/source-rights', { sourceId: 'demo:project-doctrine:v1', rightsStatus: 'owned', evidence: 'x' });
  assert.equal(res.status, 200); assert.deepEqual(Object.keys(await res.json()), ['rightsEventId', 'sourceId', 'rightsStatus', 'sourceFingerprintSha256', 'reviewedAt']);
  res = await call('POST', '/source-rights', { sourceId: 'demo:project-doctrine:v1', rightsStatus: 'owned', evidence: 'x' });
  assert.equal(res.status, 409); assert.equal((await res.json()).error, 'source_rights_already_resolved');
  res = await call('GET', '/queue?kind=medical'); assert.equal(res.status, 200); assert.equal((await res.json()).items.length, 1);
  res = await call('GET', '/queue?kind=medical&x=1'); assert.equal(res.status, 400);
  res = await call('POST', '/full-question-review', { questionVersionId: QV, medicalNotes: 'm', referencesNotes: 'r', rightsNotes: 'x', attestationVersion: 'full-question-review-attestation-v1', attested: true });
  assert.equal(res.status, 200); assert.equal((await res.json()).reviewCount, 3);
  res = await call('POST', '/full-question-review', { questionVersionId: QV, medicalNotes: 'm', referencesNotes: 'r', rightsNotes: 'x', attestationVersion: 'full-question-review-attestation-v1', attested: true });
  assert.equal(res.status, 409); assert.equal((await res.json()).error, 'full_review_not_available');
  const conceptId = (await readCatalog(d1)).body.concepts[0].conceptId;
  res = await call('POST', '/note-drafts', { conceptId, title: 'T', bodyMarkdown: 'B', sourceIds: ['demo:project-doctrine:v1'], provenance: { kind: 'ai_generated_original', evidence: 'x' } });
  const draft = await res.json();
  assert.equal(res.status, 200); assert.equal(draft.contractId, 'content-admin-note-draft-receipt-v1'); assert.equal(draft.learnerVisible, false);
  res = await call('GET', '/review-measurements/summary?experimentId=none'); assert.deepEqual((await res.json()).workflows, []);
});

test('pipeline status: Postgres counts, jsonb key order and timestamp text', async () => {
  assert.equal(pgJsonTimestamp(new Date('2026-11-27T05:00:00.120Z')), '2026-11-27T05:00:00.12+00:00');
  assert.equal(pgJsonTimestamp(new Date('2026-11-27T05:00:00.000Z')), '2026-11-27T05:00:00+00:00');
  const d1 = await contentFixture({ body: manyQuestions(3) });
  await recordContentReview(d1, { questionVersionId: 'q:0@1', reviewKind: 'medical', reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: NOW });
  const s = await pipelineStatus(d1, NOW);
  assert.deepEqual(Object.keys(s), ['intake', 'catalog', 'contractId', 'generatedAt', 'reviewOutstanding', 'publicationAuthority', 'semanticDuplicateDetection']);
  assert.equal(s.generatedAt, '2026-11-27T05:00:00+00:00');
  assert.deepEqual(s.catalog, { verifiedQuestions: 0, inReviewQuestions: 3, publishedQuestionVersions: 0, publishedStableQuestions: 0 });
  // Orders measured with jsonb_build_object on production (2026-11-27).
  assert.deepEqual(Object.keys(s.catalog), ['inReviewQuestions', 'verifiedQuestions', 'publishedStableQuestions', 'publishedQuestionVersions']);
  assert.deepEqual(Object.keys(s.reviewOutstanding), ['rights', 'medical', 'references']);
  assert.deepEqual(Object.keys(s.intake), ['stagedBatches', 'promotedBatches', 'stagedQuestions', 'abandonedBatches']);
  assert.deepEqual(s.reviewOutstanding, { rights: 3, medical: 2, references: 3 });
  assert.deepEqual(s.intake, { stagedBatches: 0, stagedQuestions: 0, promotedBatches: 0, abandonedBatches: 0 });
});

test('admin search filters the catalog like review-api (case-insensitive, 25 per kind)', async () => {
  const d1 = await contentFixture({ body: manyQuestions(30) });
  const r = await adminSearch(d1, 'SYNTHETIC STEM', 'all');
  assert.equal(r.questions.length, 25); assert.equal(r.questions[0].questionVersionId, 'q:0@1');
  assert.deepEqual(Object.keys(r.questions[0]), ['questionId', 'questionVersionId', 'stem', 'status', 'sourceIds', 'conceptLinks']);
  assert.deepEqual(r.concepts, []); assert.equal(r.catalogVersion, 10);
  assert.equal((await adminSearch(d1, 'project-doctrine', 'source')).sources[0].rightsStatus, 'owned');
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }) };
  const get = (q) => handleContentRequest(new Request(`https://w.example/content-api${q}`, { headers: { authorization: 'Bearer t' } }), deps);
  assert.equal((await (await get('/admin-search?q=x')).json()).error, 'admin_search_query_invalid');
  assert.equal((await (await get('/admin-search?q=xy&type=note')).json()).error, 'admin_search_type_invalid');
  assert.equal((await get('/admin-search?q=xy&limit=1')).status, 400);
  let res = await get('/pipeline-status'); assert.equal(res.status, 200); assert.equal((await res.json()).contractId, 'content-intake-status-v1');
  d1.raw.prepare('DELETE FROM content_reviewer_grants').run();
  res = await get('/pipeline-status'); assert.equal(res.status, 403); assert.equal((await res.json()).error, 'reviewer_not_authorized');
});
