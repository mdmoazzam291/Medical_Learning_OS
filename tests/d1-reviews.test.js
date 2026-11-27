// ADR-161: question and note reviews on D1, ported from record_content_review and
// record_neural_note_review. Fingerprints are checked against values computed by
// production Postgres (read-only) for the same inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1-sqlite.js';
import { catalogLoadStatements, runStatements, readCatalog } from '../src/adapters/d1-catalog.js';
import { recordContentReview, recordNeuralNoteReview, ReviewError } from '../src/adapters/d1-reviews.js';
import { pgJsonbText, parsePgJson, pgJsonbSha256 } from '../src/domain/pg-jsonb.js';
import { sourceFingerprint, pgTextCompare, questionReviewSha256 } from '../src/domain/review-targets.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const OTHER = '33333333-3333-4333-8333-333333333333';
const QV = 'demo:concept-identity@1';
const NOTE = '44444444-4444-4444-8444-444444444444';
const NOW = new Date('2026-11-27T01:00:00.000Z');
const fp = JSON.parse(readFileSync('tests/fixtures/pg-jsonb-fingerprints.json', 'utf8'));
// Values computed by production Postgres for the content-draft.json question (2026-11-27).
const PG_QUESTION_SHA = { medical: 'a919e17103ca45d3922075f817e94628c9046a6c8a4f2ac0c41068648562da4e', references: '754a7f0228989968358dee11261f78cfc57306a98bb765122657de63f103006d', rights: 'd88592f55ed261f6d879704ce01ff822fb864da1131a5cbc15b29b34dd22e59a' };

function catalog(status = 'in_review', authorId = 'fixture-author') {
  const c = JSON.parse(readFileSync('data/content-draft.json', 'utf8'));
  c.questions[0].status = status;
  c.questions[0].authorId = authorId;
  return c;
}

async function setup({ status = 'in_review', authorId, grants = ['medical', 'references', 'rights'], rightsEvent = true } = {}) {
  const d1 = createD1({ guards: false });
  const body = catalog(status, authorId);
  await runStatements(d1, catalogLoadStatements(body, { version: 10, updatedAt: '2026-11-27T00:00:00.000Z' }));
  d1.applyGuards();
  d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(ADMIN);
  for (const k of grants) d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason) VALUES (?, ?, ?, 'test')").run(ADMIN, k, ADMIN);
  if (rightsEvent) {
    const s = body.sources[0];
    const cols = JSON.parse(readFileSync('ops/d1-content/postgres-schema-snapshot.json', 'utf8')).tables.find((t) => t.t === 'source_rights_events').cols;
    d1.raw.exec('PRAGMA ignore_check_constraints = ON; PRAGMA foreign_keys = OFF;');
    const vals = { source_id: s.sourceId, source_fingerprint_sha256: await sourceFingerprint(s) };
    d1.raw.prepare(`INSERT INTO source_rights_events (${cols.map((c) => c.n).join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
      .run(...cols.map((c) => vals[c.n] ?? (c.n === 'id' ? '55555555-5555-4555-8555-555555555555' : /^(integer|bigint|smallint|boolean)$/.test(c.ty) ? 1 : (c.ty === 'jsonb' ? '{}' : 'x'))));
    d1.raw.exec('PRAGMA ignore_check_constraints = OFF; PRAGMA foreign_keys = ON;');
  }
  return d1;
}
const review = (d1, over = {}) => recordContentReview(d1, { questionVersionId: QV, reviewKind: 'medical', reviewerId: ADMIN, decision: 'approved', notes: '  checked  ', now: NOW, ...over });
const refused = (p, code) => assert.rejects(p, (e) => e instanceof ReviewError && e.code === code, code);

test('Postgres jsonb text and fingerprints are reproduced exactly', async () => {
  for (const c of fp.jsonbText) {
    assert.equal(pgJsonbText(parsePgJson(c.postgresText)), c.postgresText);
    assert.equal(await pgJsonbSha256(parsePgJson(c.postgresText)), c.sha256);
  }
  for (const s of fp.sources) assert.equal(await sourceFingerprint(s.source), s.fingerprint, s.source.sourceId);
  const body = catalog();
  for (const kind of ['medical', 'references', 'rights']) assert.equal(await questionReviewSha256(body.questions[0], body.sources, [], kind), PG_QUESTION_SHA[kind], kind);
  assert.throws(() => pgJsonbText({ x: 0.5 }), /PgNumber/, 'fractional JS numbers are refused rather than printed differently');
});

test('text order matches the database collation (ICU en-US, captured from Postgres)', () => {
  const pg = ['a_2', 'a-2', 'a10', 'a2', 'A2', 'ann-1', 'ann:1', 'ann.1', 'ann1', 'e', 'E', 'é', 'f', 'img@10', 'img@2', 'q:1@1', 'q:1@10', 'q:1@2', 'REF_A', 'ref-a', 'Ref-a', 'REF-A', 'REF-NLM-MARFAN', 'REF-NLM-MESH-D018437', 'ref-nlm-otc', 'REF-NLM-OTC', 'REF:A', 'REF.A', 'REF@A', 'SRC-be6'];
  assert.deepEqual([...pg].reverse().sort(pgTextCompare), pg);
});

test('three approvals verify the question, bump the catalog version and store the Postgres fingerprint', async () => {
  const d1 = await setup();
  const first = await review(d1);
  assert.equal(first.target_sha256, PG_QUESTION_SHA.medical);
  assert.equal(first.reviewed_at, NOW.toISOString());
  let out = await readCatalog(d1);
  assert.equal(out.body.questions[0].status, 'in_review');
  assert.equal(out.version, 11);
  assert.equal(out.body.questions[0].reviews[0].notes, 'checked', 'spaces trimmed as btrim does');
  await review(d1, { reviewKind: 'references' });
  await review(d1, { reviewKind: 'rights' });
  out = await readCatalog(d1);
  assert.equal(out.body.questions[0].status, 'verified');
  assert.equal(out.version, 13);
  assert.deepEqual(out.body.questions[0].reviews.map((r) => r.kind), ['medical', 'references', 'rights']);
});

test('refusals follow record_content_review, in its order', async () => {
  await refused(review(await setup(), { reviewKind: 'surgery' }), 'invalid_review_kind');
  await refused(review(await setup(), { decision: 'maybe' }), 'invalid_review_decision');
  await refused(review(await setup(), { notes: '   ' }), 'invalid_review_notes');
  await refused(review(await setup({ grants: [] })), 'reviewer_not_authorized');
  await refused(review(await setup(), { reviewerId: OTHER }), 'reviewer_not_authorized');
  await refused(review(await setup(), { questionVersionId: 'demo:missing@1' }), 'unknown_question_version');
  await refused(review(await setup({ status: 'draft' })), 'question_not_in_review');
  await refused(review(await setup({ authorId: ADMIN })), 'author_cannot_self_review');
  await refused(review(await setup({ rightsEvent: false }), { reviewKind: 'rights' }), 'rights_not_resolved');
  const d1 = await setup();
  await review(d1);
  await refused(review(d1), 'review_already_recorded');
  await review(d1, { reviewKind: 'references', decision: 'rejected' });
  await refused(review(d1, { reviewKind: 'rights' }), 'question_review_rejected');
  assert.equal((await readCatalog(d1)).body.questions[0].status, 'in_review');
});

test('a review recorded by someone else between the check and the write aborts the write', async () => {
  const d1 = await setup();
  await review(d1);
  const real = d1.prepare;
  let fired = false;
  // A concurrent record_content_review: inserts its event and moves the catalog version.
  d1.prepare = (sql) => { if (!fired && sql.startsWith('INSERT INTO mlos_batch_assertions')) { fired = true; d1.raw.exec(`INSERT INTO content_review_events (question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, target_type, target_id) VALUES ('${QV}', 'rights', 'someone', 'rejected', 'no', '${'d'.repeat(64)}', 'question_version', '${QV}'); UPDATE catalog_meta SET version = version + 1`); } return real.call(d1, sql); };
  await refused(review(d1, { reviewKind: 'references' }), 'review_conflict_retry');
  d1.prepare = real;
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM content_review_events WHERE review_kind = 'references'").get().n, 0);
});

test('a change between the check and the write is still refused inside the write', async () => {
  const d1 = await setup();
  // Simulate another request retiring the question after our checks: the trigger re-checks.
  const stale = d1.prepare;
  let fired = false;
  d1.prepare = (sql) => { if (!fired && sql.startsWith('INSERT INTO content_review_events')) { fired = true; d1.raw.exec(`UPDATE catalog_questions SET status = 'retired' WHERE question_version_id = '${QV}'; UPDATE catalog_meta SET version = version + 1`); } return stale.call(d1, sql); };
  await refused(review(d1), 'review_conflict_retry');
  d1.prepare = stale;
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM content_review_events').get().n, 0, 'nothing half-written');
  assert.equal((await readCatalog(d1)).version, 11, 'only the other request moved the version');
  // Even without a version change, the database rule refuses a review of a question no longer in review.
  const d2 = await setup();
  const real2 = d2.prepare; let fired2 = false;
  d2.prepare = (sql) => { if (!fired2 && sql.startsWith('INSERT INTO content_review_events')) { fired2 = true; d2.raw.exec(`UPDATE catalog_questions SET status = 'retired' WHERE question_version_id = '${QV}'`); } return real2.call(d2, sql); };
  await refused(review(d2), 'question_not_in_review');
  d2.prepare = real2;
  assert.equal(d2.raw.prepare('SELECT count(*) n FROM content_review_events').get().n, 0);
});

test('note reviews: status moves to verified or rejected; same checks as Postgres', async () => {
  const d1 = await setup();
  const insertNote = (id, version, status, author = OTHER) => d1.raw.prepare("INSERT INTO neural_canonical_note_versions (id, concept_id, version, title, body_markdown, source_ids, status, content_sha256, author_id, provenance) VALUES (?, 'c1', ?, 'Title', 'Body', '[\"demo:project-doctrine:v1\"]', ?, ?, ?, '{\"kind\": \"ai_generated_original\", \"evidence\": \"model draft\"}')").run(id, version, status, 'c'.repeat(64), author);
  insertNote(NOTE, 1, 'in_review');
  const r = (over = {}) => recordNeuralNoteReview(d1, { noteVersionId: NOTE, reviewKind: 'medical', reviewerId: ADMIN, decision: 'approved', notes: 'ok', now: NOW, ...over });
  assert.equal((await r()).note_status, 'in_review');
  await r({ reviewKind: 'references' });
  assert.equal((await r({ reviewKind: 'rights' })).note_status, 'verified');
  insertNote('66666666-6666-4666-8666-666666666666', 2, 'in_review');
  assert.equal((await r({ noteVersionId: '66666666-6666-4666-8666-666666666666', decision: 'rejected' })).note_status, 'rejected');
  await refused(r({ noteVersionId: '77777777-7777-4777-8777-777777777777' }), 'neural_note_unknown');
  insertNote('88888888-8888-4888-8888-888888888888', 3, 'in_review', ADMIN);
  await refused(r({ noteVersionId: '88888888-8888-4888-8888-888888888888' }), 'author_cannot_self_review');
  await refused(r(), 'neural_note_not_in_review');
});

test('POST /reviews and /note-reviews return review-api shaped answers and errors', async () => {
  const d1 = await setup();
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, keyFor: null, identity: null, supabaseUrl: 'https://x.supabase.co' };
  // Sign-in is covered in content-worker-auth.test.js; here the gate is replaced with a fixed Admin.
  const call = (path, body) => handleContentRequest(new Request(`https://w.example/content-api${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer test' }, body: JSON.stringify(body) }), { ...deps, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }) });
  let res = await call('/reviews', { questionVersionId: QV, reviewKind: 'medical', decision: 'approved', notes: 'ok' });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.deepEqual(Object.keys(json), ['reviewId', 'questionVersionId', 'reviewKind', 'decision', 'targetSha256', 'reviewedAt']);
  assert.equal(json.targetSha256, PG_QUESTION_SHA.medical);
  res = await call('/reviews', { questionVersionId: QV, reviewKind: 'medical', decision: 'approved', notes: 'ok' });
  assert.equal(res.status, 409); assert.equal((await res.json()).error, 'review_already_recorded');
  res = await call('/reviews', { questionVersionId: 'demo:none@1', reviewKind: 'medical', decision: 'approved', notes: 'ok' });
  assert.equal(res.status, 404); assert.equal((await res.json()).error, 'question_not_found');
  res = await call('/reviews', { questionVersionId: QV, reviewKind: 'medical', decision: 'approved', notes: 'ok', extra: 1 });
  assert.equal(res.status, 400); assert.equal((await res.json()).error, 'invalid_fields');
  res = await call('/note-reviews', { noteVersionId: NOTE, reviewKind: 'medical', decision: 'approved', notes: 'ok' });
  assert.equal(res.status, 404); assert.equal((await res.json()).error, 'neural_note_not_found');
});
