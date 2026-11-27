// Parity check (ADR-173): exam simulator functions on Postgres (the full repo migration chain,
// which seeds the NEET-PG 2026 rule set) and on D1 (src/adapters/d1-exam.js): readiness and
// assembly for production and internal-test pools, run creation and transitions built with the
// real exam runtime, and Exam DNA over verified/draft occurrences, retractions and recalls.
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-exam-parity-db-check.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { migratedPg } from '../tests/helpers/pg-migration-chain.js';
import { catalogLoadStatements, runStatements } from '../src/adapters/d1-catalog.js';
import { pgJsonbText, sha256Hex } from '../src/domain/pg-jsonb.js';
import { mockReadiness, assembleMock, mockTestReadiness, assembleTestMock, createRun, applyTransition, examDnaObservations, ExamError } from '../src/adapters/d1-exam.js';
import { createLockedSectionRuntimeRun, setExamAnswer, setExamReview, cancelExamRun } from '../supabase/functions/study-api/_shared/exam-runtime.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = await migratedPg(PGlite);
const ADMIN = '0d000000-0000-4000-8000-00000000000d';
const A = '0a000000-0000-4000-8000-00000000000a'; const B = '0b000000-0000-4000-8000-00000000000b';
for (const u of [A, B, ADMIN]) await pg.query('insert into auth.users(id) values ($1)', [u]);

// ---- catalog: four published questions, two in review (one AI-test approved, one rejected) ----
const draft = JSON.parse(await readFile(new URL('../data/content-draft.json', import.meta.url), 'utf8'));
const base = draft.questions[0];
const reviews = ['medical', 'references', 'rights'].map((kind) => ({ kind, reviewerId: ADMIN, reviewedAt: '2026-11-25T00:00:00.000Z', decision: 'approved', notes: `${kind} ok` }));
const make = (n, status) => ({ ...structuredClone(base), questionId: `exam:q${n}`, questionVersionId: `exam:q${n}@1`, status,
  publishedAt: status === 'published' ? '2026-11-26T00:00:00.000Z' : null, reviews: status === 'published' ? reviews : [] });
const body = { ...draft, questions: [1, 2, 3, 4].map((n) => make(n, 'published')).concat([make(5, 'in_review'), make(6, 'in_review')]) };
await pg.query('update public.study_catalog set body = $1, version = 9 where id = 1', [body]);
const d1 = createD1({ guards: false });
await runStatements(d1, catalogLoadStatements(body, { version: 9, updatedAt: '2026-11-27T00:00:00.000Z' }));
for (const q of body.questions.filter((x) => x.status === 'published')) for (const r of reviews) {
  d1.raw.prepare("INSERT INTO content_review_events (id, question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'question_version', ?)")
    .run(crypto.randomUUID(), q.questionVersionId, r.kind, r.reviewerId, r.decision, r.notes, 'a'.repeat(64), r.reviewedAt, q.questionVersionId);
}
d1.applyGuards();
const seed = (sql, ...p) => { d1.raw.exec('PRAGMA foreign_keys = OFF;'); try { d1.raw.prepare(sql).run(...p); } finally { d1.raw.exec('PRAGMA foreign_keys = ON;'); } };

// Rule sets: the seeded NEET-PG set (180 questions) and a 3-question set with two sections.
const mini = { examId: 'mini', ruleSetId: 'mini:test@1', version: 1, verification: { status: 'verified' }, caveats: ['parity'],
  rules: { totalQuestions: 3, totalDurationSeconds: 600, sections: [{ sectionId: 'A', label: 'A', questionCount: 2, durationSeconds: 400 }, { sectionId: 'B', label: 'B', questionCount: 1, durationSeconds: 200 }] } };
const miniSha = await sha256Hex(pgJsonbText(mini));
await pg.query("insert into public.exam_rule_sets(rule_set_id, exam_id, version, verification_status, total_questions, total_duration_seconds, rule_set, rule_set_sha256, source_repo_path) values ('mini:test@1','mini',1,'verified',3,600,$1,$2,'parity')", [JSON.stringify(mini), miniSha]);
for (const r of (await pg.query('select rule_set_id, exam_id, version, verification_status, total_questions, total_duration_seconds, rule_set::text rule_set, rule_set_sha256, source_repo_path from public.exam_rule_sets')).rows) {
  seed('INSERT INTO exam_rule_sets (rule_set_id, exam_id, version, verification_status, total_questions, total_duration_seconds, rule_set, rule_set_sha256, source_repo_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    r.rule_set_id, r.exam_id, r.version, r.verification_status, r.total_questions, r.total_duration_seconds, r.rule_set, r.rule_set_sha256, r.source_repo_path);
}

let checks = 0;
const ids = []; const newId = () => ids.shift() ?? crypto.randomUUID();
async function both(label, pgCall, d1Call) {
  let pgOut; let pgErr = null; let d1Out; let d1Err = null;
  try { pgOut = await pgCall(); } catch (e) { pgErr = e.message; }
  try { d1Out = await d1Call(); } catch (e) { if (!(e instanceof ExamError)) throw e; d1Err = e.code; }
  ids.length = 0;
  const named = pgErr && /^(exam_|invalid_|study_catalog)/.test(pgErr);
  assert.equal(d1Err === null, pgErr === null, `${label}: error (postgres: ${pgErr ?? 'ok'}, d1: ${d1Err ?? 'ok'})`);
  if (named) assert.equal(d1Err, pgErr, `${label}: error name`);
  if (!pgErr) assert.deepEqual(d1Out, pgOut, `${label}: result`);
  checks += 1;
  return pgOut;
}
const rpc = async (sql, params) => (await pg.query(`select ${sql} r`, params)).rows[0].r;
const pools = async (label) => {
  for (const ruleSetId of ['mini:test@1', 'neet-pg:2026@1', 'missing@1', '  mini:test@1  ', '']) {
    await both(`${label}: readiness ${ruleSetId}`, () => rpc('public.exam_mock_readiness($1)', [ruleSetId]), () => mockReadiness(d1, { ruleSetId }));
    await both(`${label}: test readiness ${ruleSetId}`, () => rpc('public.exam_mock_test_readiness($1)', [ruleSetId]), () => mockTestReadiness(d1, { ruleSetId }));
  }
  for (const s of ['seed-aaaa-1', 'another-seed-2', 'short', `x${'y'.repeat(200)}`]) {
    await both(`${label}: assemble ${s.slice(0, 12)}`, () => rpc('public.exam_assemble_mock($1,$2)', ['mini:test@1', s]), () => assembleMock(d1, { ruleSetId: 'mini:test@1', seed: s }));
    await both(`${label}: assemble test ${s.slice(0, 12)}`, () => rpc('public.exam_assemble_test_mock($1,$2)', ['mini:test@1', s]), () => assembleTestMock(d1, { ruleSetId: 'mini:test@1', seed: s }));
  }
  await both(`${label}: assemble NEET-PG (shortage)`, () => rpc('public.exam_assemble_mock($1,$2)', ['neet-pg:2026@1', 'seed-aaaa-1']), () => assembleMock(d1, { ruleSetId: 'neet-pg:2026@1', seed: 'seed-aaaa-1' }));
};
await pools('no AI reviews');

// AI test reviews: q5 approved on all three kinds at the current target; q6 has a rejection.
for (const [qv, decisions] of [['exam:q5@1', ['approved', 'approved', 'approved']], ['exam:q6@1', ['approved', 'approved', 'rejected']]]) {
  for (const [i, kind] of ['medical', 'references', 'rights'].entries()) {
    const sha = await rpc('public.current_review_target_sha256($1,$2)', [qv, kind]);
    const row = [crypto.randomUUID(), qv, kind, decisions[i], 'ai-reviewer', 'notes', sha];
    await pg.query("insert into public.content_ai_test_review_events(id, question_version_id, review_kind, decision, reviewer_principal, notes, target_sha256) values ($1,$2,$3,$4,$5,$6,$7)", row);
    seed('INSERT INTO content_ai_test_review_events (id, question_version_id, review_kind, decision, reviewer_principal, notes, target_sha256) VALUES (?, ?, ?, ?, ?, ?, ?)', ...row);
  }
}
await pools('with AI reviews');

// ---- runs -------------------------------------------------------------------------------------------
const startedAt = '2026-11-27T10:00:00.000Z';
const runState = (runId, qvs = ['exam:q1@1', 'exam:q2@1', 'exam:q3@1']) => createLockedSectionRuntimeRun({ runId, examId: 'mini', ruleSetId: 'mini:test@1', caveats: ['parity'],
  sections: mini.rules.sections, totalQuestions: 3, totalDurationSeconds: 600, questionVersionIds: qvs, startedAt });
const create = (label, learner, runId, state, over = {}) => { const i = { learner, run: runId, examId: 'mini', ruleSetId: 'mini:test@1', engineId: state.engineId, state, startedAt: state.startedAt, scheduledEndAt: state.scheduledEndAt, ...over };
  return both(label, async () => { const out = await rpc('public.exam_create_run($1,$2,$3,$4,$5,$6,$7,$8)', [i.learner, i.run, i.examId, i.ruleSetId, i.engineId, JSON.stringify(i.state), i.startedAt, i.scheduledEndAt]);
    const ev = (await pg.query("select id::text from public.exam_run_events where run_id = $1 and request_key = 'run:create'", [i.run])).rows[0]; if (ev && !out.idempotent) ids.push(ev.id); return out; },
  () => createRun(d1, { ...i, newId })); };
const R1 = crypto.randomUUID(); const s1 = runState(R1);
await create('create run', A, R1, s1);
await create('create run again (idempotent)', A, R1, s1);
await create('create: same id, other learner', B, R1, s1);
await create('create: second open run', A, crypto.randomUUID(), runState(crypto.randomUUID()));
await create('create: state carries the answer key', B, crypto.randomUUID(), { ...runState(crypto.randomUUID()), answerKey: {} });
await create('create: state for another run', B, crypto.randomUUID(), s1);
await create('create: end before start', B, crypto.randomUUID(), s1, { scheduledEndAt: '2026-11-27T09:00:00.000Z' });
await create('create: blank engine', B, crypto.randomUUID(), s1, { engineId: '  ' });

let revision = 0; let state = s1;
const transition = async (label, learner, runId, key, type, event, next, over = {}) => {
  const i = { learner, run: runId, requestKey: key, expectedRevision: revision, eventType: type, event, nextState: next, occurredAt: '2026-11-27T10:01:00.000Z', completionReceipt: null, ...over };
  return both(label, async () => { const out = await rpc('public.exam_apply_transition($1,$2,$3,$4,$5,$6,$7,$8,$9)', [i.learner, i.run, i.requestKey, i.expectedRevision, i.eventType, JSON.stringify(i.event), JSON.stringify(i.nextState), i.occurredAt, i.completionReceipt === null ? null : JSON.stringify(i.completionReceipt)]);
    const ev = (await pg.query('select id::text from public.exam_run_events where run_id = $1 and request_key = $2', [i.run, String(i.requestKey).trim()])).rows[0]; if (ev && !out.idempotent) ids.push(ev.id); return out; },
  () => applyTransition(d1, { ...i, newId })); };
const at = '2026-11-27T10:01:00.000Z';
const answered = setExamAnswer(state, { questionVersionId: 'exam:q1@1', optionId: base.options[0].optionId, at });
const t1 = await transition('answer', A, R1, 'k1', 'answer.set', { questionVersionId: 'exam:q1@1', optionId: base.options[0].optionId, serverRecordedAt: at }, answered);
await transition('answer replay', A, R1, ' k1 ', 'answer.set', { questionVersionId: 'exam:q1@1', optionId: base.options[0].optionId, serverRecordedAt: at }, answered);
await transition('answer: same key, other payload', A, R1, 'k1', 'answer.set', { questionVersionId: 'exam:q1@1', optionId: null, serverRecordedAt: at }, answered);
await transition('answer: stale revision', A, R1, 'k2', 'answer.set', { questionVersionId: 'exam:q2@1', optionId: null, serverRecordedAt: at }, answered);
revision = t1.revision; state = t1.state;
const reviewed = setExamReview(state, { questionVersionId: 'exam:q2@1', markedForReview: true, at });
const t2 = await transition('review', A, R1, 'k2', 'review.set', { questionVersionId: 'exam:q2@1', markedForReview: true, serverRecordedAt: at }, reviewed);
revision = t2.revision; state = t2.state;
await transition('bad event type', A, R1, 'k3', 'answer.cleared', {}, state);
await transition('blank request key', A, R1, '   ', 'answer.set', {}, state);
await transition('next state of another run', A, R1, 'k3', 'answer.set', {}, { ...state, runId: crypto.randomUUID() });
await transition('event before start', A, R1, 'k3', 'review.set', {}, state, { occurredAt: '2026-11-27T09:00:00.000Z' });
await transition('intermediate with a receipt', A, R1, 'k3', 'review.set', {}, state, { completionReceipt: { runId: R1 } });
await transition('completion without a time', A, R1, 'k3', 'run.completed', {}, { ...state, status: 'completed' }, { completionReceipt: { runId: R1, ruleSetId: 'mini:test@1' } });
await transition('unknown run', A, crypto.randomUUID(), 'k3', 'review.set', {}, state);
const cancelled = cancelExamRun(state, { at, reason: 'user_abandoned' });
const t3 = await transition('cancel', A, R1, 'k3', 'run.cancelled', { reason: 'user_abandoned', fromSectionIndex: 0, serverRecordedAt: at }, cancelled);
revision = t3.revision;
await transition('after cancel', A, R1, 'k4', 'review.set', {}, state);
// A completed run with its receipt.
revision = 0;
const R2 = crypto.randomUUID(); const s2 = runState(R2);
await create('create second run', A, R2, s2);
await transition('complete', A, R2, 'c1', 'run.completed', { serverObservedAt: '2026-11-27T10:10:00.000Z' }, { ...s2, status: 'completed', completedAt: '2026-11-27T10:10:00.000Z' },
  { completionReceipt: { contractId: 'exam-completion-v1', runId: R2, ruleSetId: 'mini:test@1', score: { marks: 4.5 } }, occurredAt: '2026-11-27T10:10:00.000Z' });

// ---- Exam DNA ---------------------------------------------------------------------------------------
await both('exam dna: empty', () => rpc('public.exam_dna_observations($1)', [null]), () => examDnaObservations(d1, { examId: null }));
const occurrences = [['occ:neet-2024', 'neet-pg', '2024', 'NEET-PG 2024', 'verified'], ['occ:neet-2023', 'neet-pg', '2023', 'NEET-PG 2023', 'verified'], ['occ:ini-2023', 'ini-cet', '2023-july', 'INI-CET July 2023', 'verified'], ['occ:draft', 'neet-pg', '2025', 'Draft', 'draft']];
for (const [id, exam, session, label, status] of occurrences) {
  const row = [id, exam, session, label, 'NBEMS', 'https://example.org/bulletin', status, 'parity'];
  await pg.query('insert into public.exam_occurrences(exam_occurrence_id, exam_id, session, label, authority, official_source_url, verification_status, verification_note) values ($1,$2,$3,$4,$5,$6,$7,$8)', row);
  seed('INSERT INTO exam_occurrences (exam_occurrence_id, exam_id, session, label, authority, official_source_url, verification_status, verification_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ...row);
}
const qe = async (id, qv, occ, action = 'asserted', target = null, basis = 'single_recall', at2 = '2026-11-01T00:00:00Z') => {
  const row = [id, qv, occ, action, target, action === 'asserted' ? 'reconstructed_item' : null, action === 'asserted' ? 'recalled_pyq' : null, action === 'asserted' ? basis : null, action === 'asserted' ? 'recall thread' : null, 'note', ADMIN, at2];
  await pg.exec('set session_replication_role = replica');
  await pg.query('insert into public.question_exam_evidence_events(id, question_version_id, exam_occurrence_id, action, target_event_id, claim_scope, provenance_kind, evidence_basis, source_ref, evidence_note, recorded_by, recorded_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)', row);
  await pg.exec('set session_replication_role = origin');
  seed('INSERT INTO question_exam_evidence_events (id, question_version_id, exam_occurrence_id, action, target_event_id, claim_scope, provenance_kind, evidence_basis, source_ref, evidence_note, recorded_by, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...row.slice(0, 11), new Date(at2).toISOString());
};
const e1 = crypto.randomUUID(); const e2 = crypto.randomUUID();
await qe(e1, 'exam:q1@1', 'occ:neet-2024', 'asserted', null, 'corroborated_recall', '2026-11-02T00:00:00Z');
await qe(crypto.randomUUID(), 'exam:q1@1', 'occ:neet-2023');
await qe(e2, 'exam:q2@1', 'occ:ini-2023');
await qe(crypto.randomUUID(), e2 && 'exam:q2@1', 'occ:ini-2023', 'retracted', e2);
await qe(crypto.randomUUID(), 'exam:q3@1', 'occ:draft');
await qe(crypto.randomUUID(), 'exam:unknown@1', 'occ:neet-2024');
const he = async (item, occ, concepts, lineage = 'unknown') => {
  const row = [crypto.randomUUID(), item, occ, 'asserted', null, 'reconstructed', JSON.stringify(concepts), 'single_recall', lineage, JSON.stringify([{ kind: 'forum' }]), 'note', ADMIN, '2026-11-03T00:00:00Z'];
  await pg.exec('set session_replication_role = replica');
  await pg.query('insert into public.historical_exam_item_events(id, historical_item_id, exam_occurrence_id, action, target_event_id, reconstruction_summary, concept_ids, evidence_basis, source_lineage_status, recall_sources, evidence_note, recorded_by, recorded_at) values ($1,$2,$3,$4,$5,$6,array(select jsonb_array_elements_text($7::jsonb)),$8,$9,$10,$11,$12,$13)', row);
  await pg.exec('set session_replication_role = origin');
  seed('INSERT INTO historical_exam_item_events (id, historical_item_id, exam_occurrence_id, action, target_event_id, reconstruction_summary, concept_ids, evidence_basis, source_lineage_status, recall_sources, evidence_note, recorded_by, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...row.slice(0, 12), '2026-11-03T00:00:00.000Z');
};
await he('hist:1', 'occ:neet-2024', ['demo:canonical-concept', 'demo:other-concept']);
await he('hist:2', 'occ:ini-2023', ['demo:other-concept'], 'independent');
for (const examId of [null, 'neet-pg', 'ini-cet', 'nobody']) await both(`exam dna ${examId}`, () => rpc('public.exam_dna_observations($1)', [examId]), () => examDnaObservations(d1, { examId }));

// ---- stored rows ----
const cmp = async (label, pgSql, d1Sql) => { assert.deepEqual(d1.raw.prepare(d1Sql).all().map((r) => ({ ...r })), (await pg.query(pgSql)).rows, label); checks += 1; };
await cmp('runs', "select id::text, learner_id::text, exam_id, rule_set_id, engine_id, status, state_revision, state::text state, to_char(completed_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') completed_at from public.exam_runs order by id",
  'SELECT id, learner_id, exam_id, rule_set_id, engine_id, status, state_revision, state, completed_at FROM exam_runs ORDER BY id');
await cmp('events', 'select id::text, run_id::text, request_key, revision_after, event_type, event::text event, transition_sha256 from public.exam_run_events order by id',
  'SELECT id, run_id, request_key, revision_after, event_type, event, transition_sha256 FROM exam_run_events ORDER BY id');
await cmp('receipts', 'select run_id::text, rule_set_id, receipt::text receipt from public.exam_run_receipts order by run_id', 'SELECT run_id, rule_set_id, receipt FROM exam_run_receipts ORDER BY run_id');
console.log(`d1 exam parity: ${checks} comparisons match`);
