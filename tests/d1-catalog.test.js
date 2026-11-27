// ADR-160: the published question list as rows on D1, rebuilt into the old JSON shape.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1-sqlite.js';
import { catalogLoadStatements, runStatements, readCatalog, catalogReviewMismatches } from '../src/adapters/d1-catalog.js';
import { submitForReview, recordReview, publishQuestion, appendQuestionVersion, validateCatalog } from '../src/domain/content.js';

const SHA = 'b'.repeat(64);
const id = 'demo:concept-identity@1';
const fixture = () => JSON.parse(readFileSync(new URL('../data/content-draft.json', import.meta.url), 'utf8'));
const review = (kind) => ({ kind, reviewerId: `test-only-${kind}`, reviewedAt: '2026-09-25T00:00:00.000Z', decision: 'approved', notes: 'Synthetic test evidence, not medical review' });
// Published v1 plus a draft v2: exercises supersedes, reviews, publication and ordering.
function richCatalog() {
  let c = submitForReview(fixture(), id);
  for (const k of ['medical', 'references', 'rights']) c = recordReview(c, id, review(k));
  c = structuredClone(publishQuestion(c, id, '2026-09-25T01:00:00.000Z'));
  c.sources.forEach((s) => { if (s.rights.status === 'unknown') s.rights = { status: 'owned', evidence: 'test' }; });
  const v2 = { ...structuredClone(c.questions[0]), questionVersionId: 'demo:concept-identity@2', version: 2, supersedes: id, changeReason: 'Improve wording', stem: 'Revised demonstration question', status: 'draft', reviews: [], publishedAt: null };
  return structuredClone(appendQuestionVersion(c, v2));
}
function reviewEvents(body) {
  return body.questions.flatMap((q) => q.reviews.map((r) => ({ sql: "INSERT INTO content_review_events (question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?,?,?,?,?,?,?,'question_version',?)", params: [q.questionVersionId, r.kind, r.reviewerId, r.decision, r.notes, SHA, r.reviewedAt, q.questionVersionId] })));
}
async function loaded(body = richCatalog()) {
  // Same order as the real copy: tables, then rows, then guards.
  const d1 = createD1({ guards: false });
  await runStatements(d1, catalogLoadStatements(body, { version: 449, updatedAt: '2026-11-27T00:00:00.000Z' }));
  await runStatements(d1, reviewEvents(body));
  d1.applyGuards();
  return d1;
}

test('a catalog survives the trip to rows and back unchanged', async () => {
  const body = richCatalog();
  const d1 = await loaded(body);
  const out = await readCatalog(d1);
  assert.equal(out.version, 449);
  assert.deepEqual(JSON.parse(JSON.stringify(out.body)), body);
  assert.deepEqual(catalogReviewMismatches(body, out.body), []);
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n, 2);
});

test('the empty production-shaped catalog (no questions) round-trips', async () => {
  const body = fixture(); body.questions = [];
  const d1 = await loaded(body);
  assert.deepEqual(JSON.parse(JSON.stringify((await readCatalog(d1)).body)), body);
});

test('review drift between the old JSON and review events is reported, not hidden', async () => {
  const body = richCatalog();
  const d1 = await loaded(body);
  const drifted = structuredClone(body);
  drifted.questions[0].reviews[0].notes = 'different';
  assert.deepEqual(catalogReviewMismatches(drifted, (await readCatalog(d1)).body), [id]);
});

test('row rules mirror the catalog validator', async () => {
  const d1 = await loaded();
  const q = d1.raw.prepare('SELECT * FROM catalog_questions WHERE question_version_id = ?').get(id);
  const insert = (over) => d1.raw.prepare('INSERT INTO catalog_questions (question_version_id, position, question_id, version, supersedes, author_id, change_reason, stem, options, answer_option_id, explanation, provenance, status, published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(...Object.values({ ...q, position: 9, ...over }));
  assert.throws(() => insert({ question_version_id: 'demo:other@1', question_id: 'demo:wrong' }), /CHECK constraint/);
  assert.throws(() => insert({ question_version_id: 'demo:concept-identity@3', version: 3, supersedes: id }), /CHECK constraint/);
  assert.throws(() => insert({ question_version_id: 'demo:x@1', question_id: 'demo:x', status: 'published', published_at: null }), /CHECK constraint/);
  // A second published version of the same question is refused.
  assert.throws(() => d1.raw.exec("UPDATE catalog_questions SET status='published', published_at='2026-09-26T00:00:00.000Z' WHERE question_version_id='demo:concept-identity@2'"), /UNIQUE/);
  // Exactly one primary concept per question version.
  const link = d1.raw.prepare("SELECT concept_id FROM catalog_question_concepts WHERE role='primary' LIMIT 1").get();
  assert.throws(() => d1.raw.prepare("INSERT INTO catalog_question_concepts VALUES (?, 7, ?, 'primary')").run('demo:concept-identity@2', link.concept_id), /UNIQUE/);
  assert.throws(() => d1.raw.exec('DELETE FROM catalog_meta'), /catalog_meta_required/);
  assert.throws(() => d1.raw.exec('UPDATE catalog_meta SET version = 1'), /catalog_version_must_not_decrease/);
});

test('rows are read back through validateCatalog, so a bad state is refused', async () => {
  const d1 = await loaded();
  d1.raw.exec("UPDATE catalog_sources SET rights_status = 'unknown'");
  await assert.rejects(readCatalog(d1), /Unresolved source rights/);
});

test('one question per row keeps every row far below the D1 2 MB limit', async () => {
  const body = richCatalog();
  const big = 'x'.repeat(20000);
  body.questions[1].explanation = big;
  validateCatalog(body);
  const d1 = await loaded(body);
  const max = d1.raw.prepare('SELECT max(length(stem)+length(options)+length(explanation)+length(provenance)) n FROM catalog_questions').get().n;
  assert.ok(max < 2_000_000 && max > 20000);
});

test('admin_preview questions (ADR-147) are stored, validated and read back unchanged', async () => {
  const body = richCatalog();
  body.questions[0].status = 'admin_preview';
  const d1 = await loaded(body);
  const out = await readCatalog(d1);
  assert.equal(out.body.questions[0].status, 'admin_preview');
  assert.deepEqual(JSON.parse(JSON.stringify(out.body)), body);
  assert.throws(() => d1.raw.exec("UPDATE catalog_questions SET published_at = NULL WHERE status = 'admin_preview'"), /CHECK constraint/);
});
