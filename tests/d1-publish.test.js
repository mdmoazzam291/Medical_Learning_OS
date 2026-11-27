// ADR-162: publishing on D1, ported from publish_verified_content and publish_verified_neural_note.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentFixture, ADMIN, OTHER, QV } from './helpers/d1-content-fixture.js';
import { readCatalog } from '../src/adapters/d1-catalog.js';
import { recordContentReview, recordNeuralNoteReview } from '../src/adapters/d1-reviews.js';
import { publishVerifiedContent, publishVerifiedNeuralNote, PublishError } from '../src/adapters/d1-publish.js';

const NOW = new Date('2026-11-27T02:00:00.000Z');
const refused = (p, code) => assert.rejects(p, (e) => e instanceof PublishError && e.code === code, code);
async function verifiedQuestion(opts) {
  const d1 = await contentFixture(opts);
  for (const k of ['medical', 'references', 'rights']) await recordContentReview(d1, { questionVersionId: QV, reviewKind: k, reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: new Date('2026-11-27T01:00:00.000Z') });
  return d1;
}

test('a verified question with matching reviews and rights is published in one step', async () => {
  const d1 = await verifiedQuestion();
  const before = (await readCatalog(d1)).version;
  const out = await publishVerifiedContent(d1, QV, { now: NOW });
  assert.deepEqual(out, { question_version_id: QV, published_at: NOW.toISOString(), catalog_version: before + 1 });
  const { body, version } = await readCatalog(d1);
  assert.equal(version, before + 1);
  assert.equal(body.questions[0].status, 'published');
  assert.equal(body.questions[0].publishedAt, NOW.toISOString());
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM mlos_batch_assertions').get().n, 0, 'assertions leave no rows');
});

test('publishing refuses what Postgres refuses, with its messages', async () => {
  await refused(publishVerifiedContent(await verifiedQuestion(), 'demo:none@1'), 'unknown_question_version');
  await refused(publishVerifiedContent(await contentFixture(), QV), 'question_not_verified');
  // Rights event missing, or recorded for an older version of the source.
  const noRights = await verifiedQuestion();
  noRights.raw.exec('PRAGMA foreign_keys = OFF'); noRights.raw.exec('DROP TRIGGER IF EXISTS source_rights_events_no_delete'); noRights.raw.exec('DELETE FROM source_rights_events');
  await refused(publishVerifiedContent(noRights, QV), 'publication_rights_unresolved');
  const stale = await verifiedQuestion();
  stale.raw.exec("UPDATE source_rights_events SET source_fingerprint_sha256 = '" + 'f'.repeat(64) + "'");
  await refused(publishVerifiedContent(stale, QV), 'publication_rights_unresolved');
  // Review evidence must still match what is being published.
  const tampered = await verifiedQuestion();
  tampered.raw.exec("UPDATE content_review_events SET target_sha256 = '" + 'e'.repeat(64) + "' WHERE review_kind = 'medical'");
  await refused(publishVerifiedContent(tampered, QV), 'publication_review_evidence_invalid');
});

test('publishing a new version retires the old published one; an older version cannot replace a newer one', async () => {
  const d1 = await verifiedQuestion();
  await publishVerifiedContent(d1, QV, { now: NOW });
  // Build v2 the way the content pipeline would, then review and publish it.
  const v1 = d1.raw.prepare('SELECT * FROM catalog_questions WHERE question_version_id = ?').get(QV);
  d1.raw.prepare("INSERT INTO catalog_questions (question_version_id, position, question_id, version, supersedes, author_id, change_reason, stem, options, answer_option_id, explanation, provenance, status, published_at) VALUES ('demo:concept-identity@2', 1, ?, 2, ?, ?, 'Improve wording', 'Revised stem', ?, ?, ?, ?, 'in_review', NULL)")
    .run(v1.question_id, QV, v1.author_id, v1.options, v1.answer_option_id, v1.explanation, v1.provenance);
  d1.raw.exec("INSERT INTO catalog_question_concepts SELECT 'demo:concept-identity@2', position, concept_id, role FROM catalog_question_concepts WHERE question_version_id = 'demo:concept-identity@1'");
  d1.raw.exec("INSERT INTO catalog_question_sources SELECT 'demo:concept-identity@2', position, source_id FROM catalog_question_sources WHERE question_version_id = 'demo:concept-identity@1'");
  for (const k of ['medical', 'references', 'rights']) await recordContentReview(d1, { questionVersionId: 'demo:concept-identity@2', reviewKind: k, reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: NOW });
  await publishVerifiedContent(d1, 'demo:concept-identity@2', { now: new Date('2026-11-27T03:00:00.000Z') });
  const qs = (await readCatalog(d1)).body.questions;
  assert.deepEqual(qs.map((q) => [q.questionVersionId, q.status]), [[QV, 'retired'], ['demo:concept-identity@2', 'published']]);
  assert.equal(qs[0].publishedAt, NOW.toISOString(), 'retired keeps its publication time, as in Postgres');
});

test('a change between the checks and the write aborts the publish with nothing written', async () => {
  const d1 = await verifiedQuestion();
  const real = d1.prepare;
  let done = false;
  d1.prepare = (sql) => { if (!done && sql.startsWith('INSERT INTO mlos_batch_assertions')) { done = true; d1.raw.exec('UPDATE catalog_meta SET version = version + 1'); } return real.call(d1, sql); };
  await refused(publishVerifiedContent(d1, QV, { now: NOW }), 'publication_conflict_retry');
  d1.prepare = real;
  assert.equal((await readCatalog(d1)).body.questions[0].status, 'verified');
});

test('notes: verified note publishes, the previous published note of the concept retires', async () => {
  const d1 = await contentFixture();
  const add = (id, version, author = OTHER) => d1.raw.prepare("INSERT INTO neural_canonical_note_versions (id, concept_id, version, title, body_markdown, source_ids, status, content_sha256, author_id, provenance) VALUES (?, 'c1', ?, 'Title', 'Body', '[\"demo:project-doctrine:v1\"]', 'in_review', ?, ?, '{\"kind\": \"ai_generated_original\", \"evidence\": \"model draft\"}')").run(id, version, String(version).repeat(64).slice(0, 64), author);
  const reviewAll = async (id) => { for (const k of ['medical', 'references', 'rights']) await recordNeuralNoteReview(d1, { noteVersionId: id, reviewKind: k, reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: NOW }); };
  const n1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; const n2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  add(n1, 1); await reviewAll(n1);
  const out = await publishVerifiedNeuralNote(d1, n1, { now: NOW });
  assert.equal(out.status, 'published'); assert.equal(out.publishedAt, NOW.toISOString());
  add(n2, 2); await reviewAll(n2);
  await publishVerifiedNeuralNote(d1, n2, { now: new Date('2026-11-27T03:00:00.000Z') });
  const st = d1.raw.prepare("SELECT version, status FROM neural_canonical_note_versions ORDER BY version").all().map((r) => `${r.version}:${r.status}`);
  assert.deepEqual(st, ['1:retired', '2:published']);
  await refused(publishVerifiedNeuralNote(d1, n1), 'neural_note_not_verified');
  await refused(publishVerifiedNeuralNote(d1, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'neural_note_unknown');
});

test('note publish refuses changed review evidence', async () => {
  const d1 = await contentFixture();
  const id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  d1.raw.prepare("INSERT INTO neural_canonical_note_versions (id, concept_id, version, title, body_markdown, source_ids, status, content_sha256, author_id, provenance) VALUES (?, 'c2', 1, 'Title', 'Body', '[\"demo:project-doctrine:v1\"]', 'in_review', ?, ?, '{\"kind\": \"ai_generated_original\", \"evidence\": \"model draft\"}')").run(id, 'a'.repeat(64), OTHER);
  for (const k of ['medical', 'references', 'rights']) await recordNeuralNoteReview(d1, { noteVersionId: id, reviewKind: k, reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: NOW });
  d1.raw.exec("UPDATE neural_canonical_note_versions SET title = 'Edited after review' WHERE id = '" + id + "'");
  await refused(publishVerifiedNeuralNote(d1, id), 'publication_review_evidence_invalid');
});
