// Parity check (ADR-172): NeuralVault learner writes — personal notes, personal corrections and
// content issue reports — on Postgres (the full repo migration chain) and on D1
// (src/adapters/d1-vault.js). Same calls on both; results, error messages and stored rows match.
// The question-correction fingerprint is sha256 of the catalog question's jsonb text, so both
// sides hold the same published question with the same three reviews.
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-vault-parity-db-check.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { migratedPg } from '../tests/helpers/pg-migration-chain.js';
import { catalogLoadStatements, runStatements } from '../src/adapters/d1-catalog.js';
import { catalogConcept, correctionTarget, createAnnotation, createPersonalCorrection, reportContentIssue, updateAnnotation, deleteAnnotation, VaultError } from '../src/adapters/d1-vault.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = await migratedPg(PGlite);
const ADMIN = '0d000000-0000-4000-8000-00000000000d';
const A = '0a000000-0000-4000-8000-00000000000a'; const B = '0b000000-0000-4000-8000-00000000000b';
const draft = JSON.parse(await readFile(new URL('../data/content-draft.json', import.meta.url), 'utf8'));
const q = draft.questions[0];
const CONCEPT = q.conceptLinks.find((l) => l.role === 'primary').conceptId;
const reviews = ['medical', 'references', 'rights'].map((kind) => ({ kind, reviewerId: ADMIN, reviewedAt: '2026-11-25T00:00:00.000Z', decision: 'approved', notes: `${kind} ok` }));
const body = { ...draft, questions: [{ ...q, status: 'published', publishedAt: '2026-11-26T00:00:00.000Z', reviews }, { ...structuredClone(q), questionId: `${q.questionId}-2`, questionVersionId: `${q.questionId}-2@1` }] };
const [QV, DRAFT_QV] = body.questions.map((x) => x.questionVersionId);
const NOTE = 'a0a0a0a0-0000-4000-8000-000000000001'; const DRAFT_NOTE = 'a0a0a0a0-0000-4000-8000-000000000002';

await pg.query('update public.study_catalog set body = $1, version = 7 where id = 1', [body]);
await pg.exec('set session_replication_role = replica');
for (const u of [A, B, ADMIN]) await pg.query('insert into auth.users(id) values ($1)', [u]);
const notes = [[NOTE, 1, 'published', '2026-11-26T00:00:00Z', 'Published note'], [DRAFT_NOTE, 2, 'draft', null, 'Draft note']];
for (const [id, version, status, at, title] of notes) {
  await pg.query("insert into public.neural_canonical_note_versions(id, concept_id, version, title, body_markdown, source_ids, status, content_sha256, published_at, author_id, provenance) values ($1,$2,$3,$4,'Body','[\"demo:project-doctrine:v1\"]',$5,$6,$7,$8,'{\"kind\":\"ai_generated_original\",\"evidence\":\"parity fixture\"}')",
    [id, CONCEPT, version, title, status, (status === 'published' ? 'b' : 'c').repeat(64), at, ADMIN]);
}
await pg.exec('set session_replication_role = origin');

const d1 = createD1({ guards: false });
await runStatements(d1, catalogLoadStatements(body, { version: 7, updatedAt: '2026-11-27T00:00:00.000Z' }));
for (const r of reviews) d1.raw.prepare("INSERT INTO content_review_events (id, question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'question_version', ?)")
  .run(crypto.randomUUID(), QV, r.kind, r.reviewerId, r.decision, r.notes, 'a'.repeat(64), r.reviewedAt, QV);
d1.applyGuards();
for (const [id, version, status, at, title] of notes) {
  d1.raw.prepare("INSERT INTO neural_canonical_note_versions (id, concept_id, version, title, body_markdown, source_ids, status, content_sha256, published_at, author_id, provenance) VALUES (?, ?, ?, ?, 'Body', '[\"demo:project-doctrine:v1\"]', ?, ?, ?, ?, '{\"kind\": \"ai_generated_original\", \"evidence\": \"parity fixture\"}')")
    .run(id, CONCEPT, version, title, status, (status === 'published' ? 'b' : 'c').repeat(64), at === null ? null : '2026-11-26T00:00:00.000Z', ADMIN);
}

let checks = 0;
const ids = []; const newId = () => ids.shift() ?? crypto.randomUUID();
const IDKEYS = ['annotationId', 'reportId'];
async function both(label, pgCall, d1Call) {
  let pgOut; let pgErr = null; let d1Out; let d1Err = null;
  try { pgOut = await pgCall(); } catch (e) { pgErr = e.message; }
  for (const k of IDKEYS) if (!pgErr && typeof pgOut?.[k] === 'string' && !pgOut.deleted && !('revision' in (pgOut ?? {}) && pgOut.revision > 1)) ids.push(pgOut[k]);
  try { d1Out = await d1Call(); } catch (e) { if (!(e instanceof VaultError)) throw e; d1Err = e.code; }
  ids.length = 0;
  // Errors Postgres raises by name must be raised by the same name; casts and constraint failures by any name.
  const named = pgErr && /^(neural_|learner_content_report_)/.test(pgErr);
  assert.equal(d1Err === null, pgErr === null, `${label}: error (postgres: ${pgErr ?? 'ok'}, d1: ${d1Err ?? 'ok'})`);
  if (named) assert.equal(d1Err, pgErr, `${label}: error name`);
  if (!pgErr) assert.deepEqual(d1Out, pgOut, `${label}: result`);
  checks += 1;
  return pgOut;
}
const rpc = async (sql, params) => (await pg.query(`select ${sql} r`, params)).rows[0].r;

await both('catalog concept', () => rpc('public.neural_catalog_concept($1)', [CONCEPT]), () => catalogConcept(d1, CONCEPT));
await both('catalog concept: unknown', () => rpc('public.neural_catalog_concept($1)', ['nope']), () => catalogConcept(d1, 'nope'));
for (const [label, t, id] of [['note target', 'canonical_note', NOTE], ['draft note target', 'canonical_note', DRAFT_NOTE], ['question target', 'question_version', QV], ['draft question target', 'question_version', DRAFT_QV], ['bad target type', 'slide', QV], ['bad target id', 'question_version', 'bad id!']]) {
  await both(label, () => rpc('public.neural_correction_target_snapshot($1,$2,$3)', [CONCEPT, t, id]), () => correctionTarget(d1, { conceptId: CONCEPT, targetType: t, targetId: id }));
}
await both('question target: wrong concept', () => rpc('public.neural_correction_target_snapshot($1,$2,$3)', ['other:concept', 'question_version', QV]), () => correctionTarget(d1, { conceptId: 'other:concept', targetType: 'question_version', targetId: QV }));

const annotate = (label, learner, conceptId, text, anchor = null) => both(label, () => rpc('public.neural_create_annotation($1,$2,$3,$4)', [learner, conceptId, text, anchor]),
  () => createAnnotation(d1, { learner, conceptId, bodyMarkdown: text, anchorNoteVersionId: anchor, newId }));
const n1 = await annotate('note', A, CONCEPT, '  My own words  ');
await annotate('note anchored to the published note', A, CONCEPT, 'Anchored', NOTE);
await annotate('note: anchor is a draft', A, CONCEPT, 'x', DRAFT_NOTE);
await annotate('note: anchor not a uuid', A, CONCEPT, 'x', 'not-a-uuid');
await annotate('note: blank body', A, CONCEPT, '   ');
await annotate('note: unknown concept', A, 'unknown:concept', 'x');
await annotate('note: tab-only body counts as text', A, CONCEPT, '\t');

const update = (label, learner, id, rev, text) => both(label, () => rpc('public.neural_update_annotation($1,$2,$3,$4)', [learner, id, rev, text]),
  () => updateAnnotation(d1, { learner, annotationId: id, expectedRevision: rev, bodyMarkdown: text }));
await update('update', A, n1.annotationId, 1, 'Revised');
await update('update: stale revision', A, n1.annotationId, 1, 'Again');
await update("update: another learner's note", B, n1.annotationId, 2, 'x');
await update('update: bad revision', A, n1.annotationId, 0, 'x');

const correct = (label, learner, t, id, text) => both(label, () => rpc('public.neural_create_personal_correction($1,$2,$3,$4,$5)', [learner, CONCEPT, t, id, text]),
  () => createPersonalCorrection(d1, { learner, conceptId: CONCEPT, targetType: t, targetId: id, bodyMarkdown: text, newId }));
const c1 = await correct('correction on the question', A, 'question_version', QV, 'The key looks wrong');
await correct('correction on the question again', A, 'question_version', QV, 'Second try');
await correct('correction on the note', A, 'canonical_note', NOTE, 'Note fix');
await correct('correction on a draft question', A, 'question_version', DRAFT_QV, 'x');
await correct('correction: blank', A, 'canonical_note', NOTE, ' ');
await correct('correction by B on the question', B, 'question_version', QV, 'B view');

const report = (label, learner, over = {}) => { const i = { conceptId: CONCEPT, targetType: 'question_version', targetId: QV, reportKind: 'incorrect', details: null, correctionAnnotationId: null, shareCorrection: false, ...over };
  return both(label, () => rpc('public.neural_report_content_issue($1,$2,$3,$4,$5,$6,$7,$8)', [learner, i.conceptId, i.targetType, i.targetId, i.reportKind, i.details, i.correctionAnnotationId, i.shareCorrection]),
    () => reportContentIssue(d1, { learner, ...i, newId })); };
await report('report sharing the correction', A, { shareCorrection: true, correctionAnnotationId: c1.annotationId, details: '  Option B is right  ' });
await report('report: same again', A, { shareCorrection: true, correctionAnnotationId: c1.annotationId, details: 'again' });
await report('report: another kind', A, { reportKind: 'ambiguous', details: '   ' });
await report('report: share without a correction', A, { reportKind: 'outdated', shareCorrection: true });
await report('report: correction without sharing', A, { reportKind: 'outdated', correctionAnnotationId: c1.annotationId });
await report("report: B shares A's correction", B, { shareCorrection: true, correctionAnnotationId: c1.annotationId });
await report('report: bad kind', A, { reportKind: 'rude' });
await report('report: draft target', A, { targetId: DRAFT_QV });
await report('report on the note', B, { targetType: 'canonical_note', targetId: NOTE, reportKind: 'missing_context' });

const del = (label, learner, id) => both(label, () => rpc('public.neural_delete_annotation($1,$2)', [learner, id]), () => deleteAnnotation(d1, { learner, annotationId: id }));
await del("delete: another learner's", B, n1.annotationId);
await del('delete', A, n1.annotationId);
await del('delete again', A, n1.annotationId);
await del('delete the shared correction (the report keeps its copy)', A, c1.annotationId);

const cmp = async (label, pgSql, d1Sql) => { assert.deepEqual(d1.raw.prepare(d1Sql).all().map((r) => ({ ...r })), (await pg.query(pgSql)).rows, label); checks += 1; };
await cmp('annotations', 'select id::text, learner_id::text, concept_id, body_markdown, anchor_note_version_id::text, revision, annotation_kind, correction_target_type, correction_target_id, correction_target_sha256 from public.neural_personal_annotations order by id',
  'SELECT id, learner_id, concept_id, body_markdown, anchor_note_version_id, revision, annotation_kind, correction_target_type, correction_target_id, correction_target_sha256 FROM neural_personal_annotations ORDER BY id');
await cmp('reports', 'select id::text, learner_id::text, concept_id, target_type, target_id, target_sha256, report_kind, details, suggested_correction, contract_id from public.learner_content_issue_reports order by id',
  'SELECT id, learner_id, concept_id, target_type, target_id, target_sha256, report_kind, details, suggested_correction, contract_id FROM learner_content_issue_reports ORDER BY id');
console.log(`d1 vault parity: ${checks} comparisons match`);
