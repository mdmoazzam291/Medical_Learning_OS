// ADR-172: NeuralVault, content reports, activity, attempt review and the learner export on the
// Worker. The vault writes are checked against Postgres by scripts/d1-vault-parity-db-check.js;
// these tests cover the routes, their codes and the read shapes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, clock, QV, ADMIN, L } from './helpers/study-route-fixture.js';

const CONCEPT = 'demo:canonical-concept';
const NOTE = 'a0a0a0a0-0000-4000-8000-000000000001';
async function vaultFixture() {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const f = await setup();
  f.d1.raw.prepare(`INSERT INTO neural_canonical_note_versions (id, concept_id, version, title, body_markdown, source_ids, status, content_sha256, published_at, author_id, provenance)
    VALUES (?, ?, 1, 'Canonical identity', 'Searchable canonical body', '["demo:project-doctrine:v1"]', 'published', ?, '2026-11-26T00:00:00.000Z', ?, '{"kind": "ai_generated_original", "evidence": "test"}')`).run(NOTE, CONCEPT, 'b'.repeat(64), ADMIN);
  return f;
}

test('notes: create, anchor, edit with revisions, delete; the vault pages show them', async () => {
  const { call } = await vaultFixture();
  assert.deepEqual((await call('POST', '/vault/annotations', { conceptId: CONCEPT, bodyMarkdown: 'x', extra: 1 })).body, { error: 'invalid_fields' });
  assert.deepEqual((await call('POST', '/vault/annotations', { conceptId: 'unknown:concept', bodyMarkdown: 'x' })).body, { error: 'vault_write_failed' }); // Postgres raises here
  assert.deepEqual((await call('POST', '/vault/annotations', { conceptId: CONCEPT, bodyMarkdown: 'x', anchorNoteVersionId: 'not-a-uuid' })).status, 500);
  const note = (await call('POST', '/vault/annotations', { conceptId: CONCEPT, bodyMarkdown: 'Personal mnemonic', anchorNoteVersionId: NOTE })).body;
  assert.deepEqual([note.revision, note.anchorNoteVersionId], [1, NOTE]);
  clock.at = new Date('2026-11-27T10:05:00.000Z');
  const edited = await call('PATCH', `/vault/annotations/${note.annotationId}`, { expectedRevision: 1, bodyMarkdown: 'Better mnemonic' });
  assert.deepEqual([edited.status, edited.body.revision], [200, 2]);
  assert.deepEqual((await call('PATCH', `/vault/annotations/${note.annotationId}`, { expectedRevision: 1, bodyMarkdown: 'Stale' })).body, { error: 'neural_annotation_revision_conflict' });
  assert.deepEqual((await call('PATCH', `/vault/annotations/${crypto.randomUUID()}`, { expectedRevision: 1, bodyMarkdown: 'x' })).body, { error: 'neural_annotation_not_found' });

  const concepts = (await call('GET', '/vault/concepts')).body;
  assert.deepEqual([concepts.count, concepts.concepts[0].annotationCount, concepts.concepts[0].canonicalNote.publishedAt], [1, 1, '2026-11-26T00:00:00+00:00']);
  const detail = (await call('GET', `/vault/concepts/${encodeURIComponent(CONCEPT)}`)).body;
  assert.deepEqual([detail.concept.conceptId, detail.canonicalNote.sourceIds, detail.annotations[0].anchorState, detail.annotations[0].updatedAt], [CONCEPT, ['demo:project-doctrine:v1'], 'current', '2026-11-27T10:05:00+00:00']);
  assert.deepEqual((await call('GET', '/vault/concepts/unknown%3Aconcept')).body, { error: 'vault_concept_not_found' });
  const search = (await call('GET', '/vault/search?q=mnemonic')).body;
  assert.deepEqual([search.count, search.results[0].matchedIn], [1, ['personal']]);
  assert.deepEqual((await call('GET', '/vault/search?q=searchable')).body.results[0].matchedIn, ['canonicalBody']);
  assert.deepEqual((await call('GET', '/vault/search?q=a')).body, { error: 'vault_search_query_invalid' });
  assert.deepEqual((await call('DELETE', `/vault/annotations/${note.annotationId}`)).body, { annotationId: note.annotationId, deleted: true });
  assert.deepEqual((await call('DELETE', `/vault/annotations/${note.annotationId}`)).body, { error: 'neural_annotation_not_found' });
});

test('corrections and content reports: targets, one per target, shared suggestion', async () => {
  const { d1, call } = await vaultFixture();
  const correction = (await call('POST', '/vault/corrections', { conceptId: CONCEPT, targetType: 'question_version', targetId: QV, bodyMarkdown: 'The key should be B' })).body;
  assert.deepEqual([correction.annotationKind, correction.canonicalAuthority, correction.targetSha256.length], ['correction', false, 64]);
  assert.deepEqual((await call('POST', '/vault/corrections', { conceptId: CONCEPT, targetType: 'question_version', targetId: QV, bodyMarkdown: 'Again' })).body, { error: 'neural_correction_already_exists' });
  assert.deepEqual((await call('POST', '/vault/corrections', { conceptId: CONCEPT, targetType: 'question_version', targetId: 'demo:missing@1', bodyMarkdown: 'x' })).body, { error: 'neural_correction_target_unavailable' });
  assert.deepEqual((await call('POST', '/vault/corrections', { conceptId: CONCEPT, targetType: 'slide', targetId: QV, bodyMarkdown: 'x' })).body, { error: 'neural_correction_target_invalid' });
  const base = { conceptId: CONCEPT, targetType: 'question_version', targetId: QV, reportKind: 'incorrect' };
  assert.deepEqual((await call('POST', '/content-reports', { ...base, shareCorrection: true })).body, { error: 'learner_content_report_correction_required' });
  const report = await call('POST', '/content-reports', { ...base, shareCorrection: true, correctionAnnotationId: correction.annotationId, details: '  Option B  ' });
  assert.deepEqual([report.status, report.body.sharedCorrection, report.body.learnerModelAuthority], [200, true, false]);
  assert.deepEqual({ ...d1.raw.prepare('SELECT details, suggested_correction FROM learner_content_issue_reports').get() }, { details: 'Option B', suggested_correction: 'The key should be B' });
  assert.deepEqual((await call('POST', '/content-reports', { ...base, shareCorrection: false })).body, { error: 'learner_content_report_already_submitted' });
  assert.deepEqual((await call('POST', '/content-reports', { ...base, targetId: 'demo:missing@1', shareCorrection: false })).body, { error: 'content_report_target_unavailable' });
  const detail = (await call('GET', `/vault/concepts/${encodeURIComponent(CONCEPT)}`)).body;
  assert.deepEqual([detail.annotations[0].targetState, detail.annotations[0].targetType], ['current', 'question_version']);
});

test('activity, attempt review and export', async () => {
  const { call } = await vaultFixture();
  const sid = (await call('POST', '/sessions', {})).body.sessionId;
  const receipt = (await call('POST', `/sessions/${sid}/answer`, { requestId: 'a1', position: 0, optionId: 'copies' })).body;
  await call('POST', '/bookmarks', { questionVersionId: QV, bookmarked: true });
  const activity = (await call('GET', '/activity')).body;
  assert.deepEqual([activity.contractId, activity.nextOffset, activity.items.map((i) => [i.attemptId, i.correct, i.representation])], ['learner-activity-v1', null, [[receipt.event.eventId, false, 'original']]]);
  assert.deepEqual((await call('GET', '/activity?offset=x')).body, { error: 'offset_invalid' });
  assert.deepEqual((await call('GET', '/exam-simulator/history')).body, { contractId: 'learner-exam-history-v1', nextOffset: null, runs: [] });
  const review = (await call('GET', `/attempts/${receipt.event.eventId}/review`)).body;
  assert.deepEqual([review.availability, review.receipt.selectedOptionId, review.receipt.answerOptionId, review.question.questionVersionId], ['available', 'copies', 'same-id', QV]);
  assert.deepEqual((await call('GET', `/attempts/${crypto.randomUUID()}/review`)).body, { error: 'attempt_not_found' });
  assert.deepEqual((await call('GET', '/attempts/not-a-uuid/review')).body, { error: 'attempt_review_read_failed' }); // the uuid cast fails, as in PostgREST
  await call('POST', '/vault/annotations', { conceptId: CONCEPT, bodyMarkdown: 'Mine' });
  const out = (await call('GET', '/export')).body;
  assert.deepEqual([out.schemaVersion, out.learnerId, out.events.length, out.bookmarks, out.sessions.length, out.sessions[0].closed, out.neuralVault.annotations.length],
    [1, L, 1, [QV], 1, false, 1]);
  assert.equal(out.sessions[0].created_at, '2026-11-27T10:00:00+00:00');
});
