// Parity check (ADR-171): memory ratings, the Study Now session start and the evidence
// projections (concepts, mistakes, FSRS shadow evidence, schedule policy outcomes, Study Now
// outcomes and completion integrity). Postgres side = the full repo migration chain; D1 side =
// src/adapters/d1-study-evidence.js. The same history is written on both through the ported
// write functions, then every projection is compared. Times written by the database clock
// (recorded_at) differ between the two and are masked; event times are compared exactly.
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-study-evidence-parity-db-check.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { migratedPg } from '../tests/helpers/pg-migration-chain.js';
import { catalogLoadStatements, runStatements } from '../src/adapters/d1-catalog.js';
import { pgJsonbText } from '../src/domain/pg-jsonb.js';
import { startSession, recordAttempt, advanceSession, recordScheduleDecision, recordRecommendationTransport, StudyError } from '../src/adapters/d1-study.js';
import { recordMemoryJudgment, startRecommendationSession, conceptEvidence, mistakeEvidence, fsrsShadowEvidence, schedulePolicyOutcomes, recommendationOutcomes, studyNowIntegrity } from '../src/adapters/d1-study-evidence.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = await migratedPg(PGlite);
const draft = JSON.parse(await readFile(new URL('../data/content-draft.json', import.meta.url), 'utf8'));
const base = draft.questions[0];
const clone = (n) => ({ ...structuredClone(base), questionId: `${base.questionId}-${n}`, questionVersionId: `${base.questionId}-${n}@1` });
const body = { ...draft, questions: [base, clone(2), clone(3)] };
const [Q1, Q2, Q3] = body.questions.map((q) => q.questionVersionId);
const [RIGHT, WRONG] = base.options.map((o) => o.optionId);
const A = '0a000000-0000-4000-8000-00000000000a'; const B = '0b000000-0000-4000-8000-00000000000b';
const sid = (n) => `5e55${String(n).padStart(4, '0')}-0000-4000-8000-000000000000`;

await pg.query('update public.study_catalog set body = $1, version = 7 where id = 1', [body]);
await pg.exec('set session_replication_role = replica');
for (const u of [A, B]) await pg.query('insert into auth.users(id) values ($1)', [u]);
await pg.exec('set session_replication_role = origin');
const d1 = createD1({ guards: false });
await runStatements(d1, catalogLoadStatements(body, { version: 7, updatedAt: '2026-11-27T00:00:00.000Z' }));
d1.applyGuards();

let checks = 0;
const ids = []; const newId = () => ids.shift() ?? crypto.randomUUID();
const CLOCK_KEYS = /^(recordedAt|ratedAt|ratingLagMs|meanRatingLagMs|attemptedAt)$/;
const mask = (keys) => (v) => JSON.parse(JSON.stringify(v ?? null, (k, x) => (keys.test(k) && x !== null ? 'T' : x)));
async function both(label, pgCall, d1Call, keys = CLOCK_KEYS) {
  let pgOut; let pgErr = null; let d1Out; let d1Err = null;
  try { pgOut = await pgCall(); } catch (e) { pgErr = 'raised'; pgOut = e.message; }
  // IDs Postgres generated are handed to D1, so receipts and rows compare exactly.
  if (!pgErr && typeof pgOut?.recommendationId === 'string') ids.push(pgOut.recommendationId);
  if (!pgErr && pgOut?.type === 'memory.rating') ids.push(pgOut.id);
  try { d1Out = await d1Call(); } catch (e) { if (!(e instanceof StudyError)) throw e; d1Err = 'raised'; }
  ids.length = 0;
  assert.equal(d1Err, pgErr, `${label}: error (postgres: ${pgErr ? pgOut : 'ok'})`);
  if (!pgErr) assert.deepEqual(mask(keys)(d1Out), mask(keys)(pgOut), `${label}: result`);
  checks += 1;
  return pgOut;
}
const rpc = async (sql, params) => (await pg.query(`select ${sql} r`, params)).rows[0].r;

// ---- write helpers (both sides) ----
function answerInput(learner, session, position, qv, option, over = {}) {
  const event = { schemaVersion: 1, type: 'question.answered', eventId: crypto.randomUUID(), learnerId: learner, questionVersionId: qv, conceptId: 'concept-a', occurredAt: '2026-11-27T10:00:00.000Z', correct: option === RIGHT, durationMs: 4000, ...over };
  return { learner, session, requestKey: `r-${crypto.randomUUID()}`, position, option, event, receipt: { event, selectedOptionId: option, answerOptionId: RIGHT, catalogVersion: 7 } };
}
const answer = async (label, i) => { await both(label, () => rpc('public.study_record_attempt($1,$2,$3,$4,$5,$6,$7)', [i.learner, i.session, i.requestKey, i.position, i.option, JSON.stringify(i.event), JSON.stringify(i.receipt)]), () => recordAttempt(d1, i)); return i.event.eventId; };
const advance = (label, learner, session, position) => both(label, () => rpc('public.study_advance_session($1,$2,$3,$4)', [learner, session, position, '2026-11-27T10:01:00Z']), () => advanceSession(d1, { learner, session, position, started: '2026-11-27T10:01:00Z' }));
const rate = (label, learner, attempt, rating) => both(label, () => rpc('public.study_record_memory_judgment($1,$2,$3)', [learner, attempt, rating]), () => recordMemoryJudgment(d1, { learner, attempt, rating, newId }));
async function decide(label, attempt, role, due, configVersion = 'bootstrap-binary-v1@1') {
  const i = { learner: A, attempt, policyId: 'bootstrap-binary-v1', policyVersion: 1, role, configVersion, proposedDueAt: due, decision: { attempts: 1 } };
  const p = await rpc('public.study_record_schedule_decision($1,$2,$3,$4,$5,$6,$7,$8)', [i.learner, i.attempt, i.policyId, i.policyVersion, i.role, i.configVersion, i.proposedDueAt, JSON.stringify(i.decision)]);
  const d = await recordScheduleDecision(d1, { ...i, newId: () => p.id });
  assert.deepEqual(mask(/^createdAt$/)(d), mask(/^createdAt$/)(p), label); checks += 1;
}
async function transport(attempt, session) {
  await rpc('public.study_record_recommendation_transport_event_v1($1,$2,$3,$4)', [A, session, attempt, 'hosted-browser-cors']);
  const pgId = (await pg.query('select id::text from public.study_recommendation_transport_events where attempt_id = $1', [attempt])).rows[0].id;
  await recordRecommendationTransport(d1, { learner: A, session, attempt, transportKind: 'hosted-browser-cors', newId: () => pgId }); checks += 1;
}
const plan = (selected, extra = {}) => ({ generatedAt: '2026-11-27T09:00:00.000Z', availableMinutes: 15, selected, strategy: 'due-then-new-v2', provisional: true, estimatedMs: 240000, selectedCount: selected.length, ...extra });
const studyNow = (label, learner, id, p, minutes = 15, started = '2026-11-27T09:00:00Z') => both(label,
  () => rpc('public.study_start_recommendation_session($1,$2,$3,$4,$5,$6)', [learner, id, JSON.stringify(p.selected.map((s) => s.questionVersionId)), started, minutes, JSON.stringify(p)]),
  () => startRecommendationSession(d1, { learner, id, ids: p.selected.map((s) => s.questionVersionId), started, availableMinutes: minutes, plan: p, newId }));
const projections = async (label) => {
  for (const [name, fn] of [['study_concept_evidence', conceptEvidence], ['study_mistake_evidence', mistakeEvidence], ['study_fsrs_shadow_evidence', fsrsShadowEvidence],
    ['study_schedule_policy_outcomes', schedulePolicyOutcomes], ['study_recommendation_outcomes', recommendationOutcomes], ['study_now_completion_integrity_v1', studyNowIntegrity]]) {
    // In the Study Now projections firstAttemptAt/lastAttemptAt are database clock times too.
    const keys = /outcomes|integrity/.test(name) ? /^(recordedAt|ratedAt|ratingLagMs|meanRatingLagMs|attemptedAt|firstAttemptAt|lastAttemptAt)$/ : CLOCK_KEYS;
    for (const learner of [A, B]) await both(`${label}: ${name} ${learner.slice(0, 2)}`, () => rpc(`public.${name}($1)`, [learner]), () => fn(d1, { learner }), keys);
  }
};

await projections('empty');

// ---- Study Now start: checks, then a real plan ----
const items = [{ questionVersionId: Q1, reason: 'due-revision', estimatedMs: 105000, dueAt: '2026-11-27T08:00:00.000Z' }, { questionVersionId: Q2, reason: 'new-learning', estimatedMs: 120000 }];
await studyNow('study now: minutes out of range', A, sid(1), plan(items), 4);
await both('study now: ids differ from the plan', () => rpc('public.study_start_recommendation_session($1,$2,$3,$4,$5,$6)', [A, sid(1), JSON.stringify([Q2, Q1]), '2026-11-27T09:00:00Z', 15, JSON.stringify(plan(items))]),
  () => startRecommendationSession(d1, { learner: A, id: sid(1), ids: [Q2, Q1], started: '2026-11-27T09:00:00Z', availableMinutes: 15, plan: plan(items) }));
await both('study now: empty strategy', () => rpc('public.study_start_recommendation_session($1,$2,$3,$4,$5,$6)', [A, sid(1), JSON.stringify([Q1, Q2]), '2026-11-27T09:00:00Z', 15, JSON.stringify(plan(items, { strategy: '' }))]),
  () => startRecommendationSession(d1, { learner: A, id: sid(1), ids: [Q1, Q2], started: '2026-11-27T09:00:00Z', availableMinutes: 15, plan: plan(items, { strategy: '' }) }));
assert.equal((await pg.query('select count(*)::int n from public.study_sessions')).rows[0].n, 0);
const rec1 = await studyNow('study now: start', A, sid(1), plan(items));
await studyNow('study now: an open session is resumed', A, sid(2), plan([items[1]]));
await projections('planned, nothing answered');

// ---- answers, ratings, decisions, transport ----
const a1 = await answer('A Q1 wrong', answerInput(A, sid(1), 0, Q1, WRONG, { occurredAt: '2026-11-27T10:00:00.000Z', durationMs: 7000 }));
await rate('rate a1 Good (incorrect + good recall)', A, a1, 3);
await rate('rate a1 again (same)', A, a1, 3);
await rate('rate a1 conflict', A, a1, 1);
await rate('rate: bad value', A, a1, 5);
await rate('rate: unknown attempt', A, crypto.randomUUID(), 2);
await rate("rate: another learner's attempt", B, a1, 2);
await decide('decision a1 authoritative', a1, 'authoritative', '2026-11-27T10:10:00.000Z');
await decide('decision a1 shadow', a1, 'shadow', '2026-11-28T10:00:00.000Z', 'fsrs-shadow-default-v1');
await transport(a1, sid(1));
await advance('A advance 0', A, sid(1), 0);
const a2 = await answer('A Q2 right (odd duration)', answerInput(A, sid(1), 1, Q2, RIGHT, { occurredAt: '2026-11-27T10:02:30.500Z', durationMs: '12.5', conceptId: 'concept-b' }));
await decide('decision a2 authoritative', a2, 'authoritative', '2026-11-28T10:02:30.500Z');
await advance('A advance 1 closes', A, sid(1), 1);
await projections('Study Now session done');

// A later ordinary session: Q1 again (right: recovered, follow-up), Q3 wrong twice-style data.
await both('start ordinary', () => rpc('public.study_start_session($1,$2,$3,$4)', [A, sid(3), JSON.stringify([Q1, Q3, Q3]), '2026-11-27T11:00:00Z']), () => startSession(d1, { learner: A, id: sid(3), ids: [Q1, Q3, Q3], started: '2026-11-27T11:00:00Z' }));
const a3 = await answer('A Q1 right later', answerInput(A, sid(3), 0, Q1, RIGHT, { occurredAt: '2026-11-27T10:15:00.000Z', durationMs: 3000 }));
await rate('rate a3 Again (correct + again)', A, a3, 1);
await advance('A advance 0 (ordinary)', A, sid(3), 0);
const a4 = await answer('A Q3 wrong', answerInput(A, sid(3), 1, Q3, WRONG, { occurredAt: '2026-11-27T11:05:00.000Z', conceptId: 'concept-b' }));
await advance('A advance 1 (ordinary)', A, sid(3), 1);
await answer('A Q3 same wrong option again, no time', answerInput(A, sid(3), 2, Q3, WRONG, { occurredAt: null, conceptId: 'concept-b' }));
await rate('rate a4 Easy', A, a4, 4);
await advance('A advance 2 closes (ordinary)', A, sid(3), 2);
await projections('ordinary session done');

// A second Study Now plan left open, and B: a variant answer (not evidence) and no concept.
await studyNow('study now: second plan', A, sid(4), plan([{ questionVersionId: Q3, reason: 'mistake-repair', estimatedMs: 'soon' }], { selectedCount: 'one', estimatedMs: 9 }), 30, '2026-11-27T12:00:00Z');
await both('start B', () => rpc('public.study_start_session($1,$2,$3,$4)', [B, sid(5), JSON.stringify([Q1, Q2]), '2026-11-27T10:00:00Z']), () => startSession(d1, { learner: B, id: sid(5), ids: [Q1, Q2], started: '2026-11-27T10:00:00Z' }));
const variant = { [Q1]: { representation: 'concise-practice', stem: 'V', options: [] } };
await pg.query('update public.study_sessions set question_presentations = $2 where id = $1', [sid(5), JSON.stringify(variant)]);
d1.raw.prepare('UPDATE study_sessions SET question_presentations = ? WHERE id = ?').run(pgJsonbText(variant), sid(5));
await answer('B variant answer', answerInput(B, sid(5), 0, Q1, WRONG));
await advance('B advance', B, sid(5), 0);
await answer('B answer without a concept', answerInput(B, sid(5), 1, Q2, WRONG, { conceptId: '' }));
await projections('final');

// Stored rows of the two new write functions.
const rowsOf = async (pgSql, d1Sql) => assert.deepEqual(d1.raw.prepare(d1Sql).all().map((r) => ({ ...r })), (await pg.query(pgSql)).rows);
await rowsOf('select id::text, learner_id::text, attempt_id::text, question_version_id, rating, scale_id, prompt_id from public.study_memory_judgments order by id',
  'SELECT id, learner_id, attempt_id, question_version_id, rating, scale_id, prompt_id FROM study_memory_judgments ORDER BY id');
await rowsOf("select id::text, learner_id::text, session_id::text, strategy, available_minutes, plan::text, to_char(created_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') created_at from public.study_recommendation_events order by id",
  'SELECT id, learner_id, session_id, strategy, available_minutes, plan, created_at FROM study_recommendation_events ORDER BY id');
checks += 2;
assert.ok(rec1.recommendationId);
console.log(`d1 study evidence parity: ${checks} comparisons match`);
