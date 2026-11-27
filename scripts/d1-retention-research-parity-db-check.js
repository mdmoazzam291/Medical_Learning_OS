// Parity check (ADR-176): the Admin research gate — retention-probe readiness, activation, scheduler
// candidates, feasibility report, transfer-pair validation and learner-report triage — on Postgres
// (the full repo migration chain) and on D1 (src/adapters/d1-retention-research.js). Both sides start
// from the same rows; the same calls run on both; results, error messages and stored rows match.
// Times Postgres takes from now()/clock_timestamp() (and fingerprints over them) are compared for
// presence, or by rebuilding each side's fingerprint from its own stored values.
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-retention-research-parity-db-check.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { migratedPg } from '../tests/helpers/pg-migration-chain.js';
import { copyTable } from '../tests/helpers/pg-to-d1-copy.js';
import { catalogLoadStatements, runStatements, readCatalog } from '../src/adapters/d1-catalog.js';
import { parsePgJson, pgJsonbSha256 } from '../src/domain/pg-jsonb.js';
import { pgJsonTimestamp } from '../src/adapters/d1-content-admin.js';
import { contentReadiness, protocolInfo, pairValidationReadiness, optInPopulation, authorizationReadiness, evidenceReadiness, schedulerCandidates, schedulerReadiness, activationReadiness,
  feasibilityReport, recordPairValidation, recordActivation, triageReports, ResearchError } from '../src/adapters/d1-retention-research.js';
import { recordServed, openProbeSession, recordRendered, answerProbe } from '../src/adapters/d1-retention-probe.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = await migratedPg(PGlite);
const ADMIN = '0d000000-0000-4000-8000-00000000000d';
const A = '0a000000-0000-4000-8000-00000000000a'; const B = '0b000000-0000-4000-8000-00000000000b';
const draft = JSON.parse(await readFile(new URL('../data/content-draft.json', import.meta.url), 'utf8'));
const q = draft.questions[0];
const CONCEPT = q.conceptLinks.find((l) => l.role === 'primary').conceptId;
const reviews = ['medical', 'references', 'rights'].map((kind) => ({ kind, reviewerId: ADMIN, reviewedAt: '2026-11-01T00:00:00.000Z', decision: 'approved', notes: `${kind} ok` }));
const make = (suffix, over = {}) => ({ ...structuredClone(q), questionId: `${q.questionId}-${suffix}`, questionVersionId: `${q.questionId}-${suffix}@1`, stem: `${q.stem} (${suffix})`, status: 'published',
  publishedAt: '2026-11-02T00:00:00.000Z', reviews, authorId: 'fixture-author', ...over });
const other = structuredClone(q.conceptLinks).map((l) => (l.role === 'primary' ? { ...l, conceptId: `${CONCEPT}-other` } : l));
const qs = [make('pa'), make('pb'), make('pd'), make('pc', { status: 'in_review', publishedAt: null, reviews: [] }), make('pe', { conceptLinks: other }), make('pf', { authorId: ADMIN, reviews: reviews.map((r) => ({ ...r, reviewerId: B })) })];
const body = { ...draft, concepts: [...draft.concepts, { ...draft.concepts.find((c) => c.conceptId === CONCEPT), conceptId: `${CONCEPT}-other`, label: 'Other concept' }], questions: qs };
const [QA, QB, QD, QC, QE, QF] = qs.map((x) => x.questionVersionId);
const RIGHT = q.answerOptionId; const WRONG = q.options.find((o) => o.optionId !== RIGHT).optionId;
const T0 = Date.now(); const DAY = 86400000; const at = (days) => new Date(T0 + days * DAY).toISOString();
const PAIR = '9a000000-0000-4000-8000-000000000001'; const ACT = '9b000000-0000-4000-8000-000000000001'; const ORIGIN_A = '9d000000-0000-4000-8000-00000000000a';
const REPORTS = ['7e000000-0000-4000-8000-000000000001', '7e000000-0000-4000-8000-000000000002', '7e000000-0000-4000-8000-000000000003', '7e000000-0000-4000-8000-000000000004'];

await pg.query('update public.study_catalog set body = $1, version = 9 where id = 1', [body]);
const med = async (qv) => (await pg.query("select public.current_review_target_sha256($1,'medical') s", [qv])).rows[0].s;
const protocol = (await pg.query("select protocol_sha256 from public.study_retention_probe_protocols where protocol_id = 'retention-probe-feasibility-v1'")).rows[0].protocol_sha256;
await pg.exec('set session_replication_role = replica');
for (const u of [ADMIN, A, B]) await pg.query('insert into auth.users(id) values ($1)', [u]);
await pg.query('delete from public.content_admin_account');
await pg.query("insert into public.content_admin_account (admin_user_id, bootstrap_source) values ($1, 'parity')", [ADMIN]);
for (const kind of ['medical', 'references', 'rights']) await pg.query("insert into public.content_reviewer_grants (reviewer_id, review_kind, granted_by, reason) values ($1,$2,$1,'parity fixture grant')", [ADMIN, kind]);
await pg.query("insert into public.content_reviewer_grants (reviewer_id, review_kind, granted_by, reason) values ($1,'medical',$2,'parity fixture grant')", [B, ADMIN]);
for (const [learner, decision] of [[A, 'opt_in'], [B, 'withdraw']]) {
  await pg.query("insert into public.study_retention_probe_consent_events (learner_id, protocol_id, protocol_sha256, decision, attestation_version, recorded_at) values ($1,'retention-probe-feasibility-v1',$2,$3,'retention-probe-learner-consent-v1',$4)", [learner, protocol, decision, at(-10)]);
}
await pg.query("insert into public.study_sessions (id, learner_id, position, question_version_ids, question_started_at, closed, created_at) values ('5e000000-0000-4000-8000-00000000000a',$1,0,$2,$3,true,$3)", [A, JSON.stringify([QA]), at(-7)]);
const event = { schemaVersion: 1, type: 'question.answered', eventId: ORIGIN_A, learnerId: A, questionVersionId: QA, conceptId: CONCEPT, occurredAt: at(-7), correct: true, durationMs: 9000 };
await pg.query("insert into public.study_attempts (id, learner_id, request_key, session_id, position, option_id, event, receipt, recorded_at) values ($1,$2,'origin-1','5e000000-0000-4000-8000-00000000000a',0,$3,$4,$5,$6)",
  [ORIGIN_A, A, RIGHT, JSON.stringify(event), JSON.stringify({ event }), at(-7)]);
const reportRows = [[REPORTS[0], A, QA, 'incorrect', at(-3)], [REPORTS[1], B, QA, 'ambiguous', at(-2)], [REPORTS[2], A, QB, 'outdated', at(-2)], [REPORTS[3], ADMIN, QA, 'incorrect', at(-1)]];
for (const [id, learner, target, kind, when] of reportRows) {
  await pg.query("insert into public.learner_content_issue_reports (id, learner_id, concept_id, target_type, target_id, target_sha256, report_kind, details, created_at) values ($1,$2,$3,'question_version',$4,$5,$6,'parity',$7)",
    [id, learner, CONCEPT, target, 'b'.repeat(64), kind, when]);
}
await pg.exec('set session_replication_role = origin');

const d1 = createD1({ guards: false });
await runStatements(d1, catalogLoadStatements(body, { version: 9, updatedAt: '2026-11-27T00:00:00.000Z' }));
for (const x of qs.filter((y) => y.status === 'published')) for (const r of x.reviews) d1.raw.prepare("INSERT INTO content_review_events (id, question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'question_version', ?)")
  .run(crypto.randomUUID(), x.questionVersionId, r.kind, r.reviewerId, r.decision, r.notes, 'a'.repeat(64), r.reviewedAt, x.questionVersionId);
for (const t of ['content_admin_account', 'content_reviewer_grants', 'study_retention_probe_protocols', 'study_retention_probe_consent_events', 'study_sessions', 'study_attempts', 'learner_content_issue_reports']) await copyTable(pg, d1, t);
d1.applyGuards();
const d1Body = async () => (await readCatalog(d1)).body;
const medD1 = async (qv) => { const b = await d1Body(); const { questionReviewSha256, mediaReviewTarget } = await import('../src/domain/review-targets.js'); return questionReviewSha256(b.questions.find((x) => x.questionVersionId === qv), b.sources, mediaReviewTarget([], 'medical'), 'medical'); };
for (const qv of [QA, QB, QD]) assert.equal(await medD1(qv), await med(qv), `medical target of ${qv}`);

let checks = 0;
const ids = []; const newId = () => ids.shift() ?? crypto.randomUUID();
const VOLATILE = /^(recordedAt|evaluatedAt|generatedAt|validated_at|validation_sha256|triagedAt|servedAt|openedAt|renderedAt|respondedAt|occurredAt|durationMs|responseDurationMs|medianResponseTimeMs|meanResponseTimeMs|servedSha256|eventSha256|bindingSha256)$/;
const strip = (x) => (Array.isArray(x) ? x.map(strip) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, VOLATILE.test(k) ? (v === null ? null : 'set') : strip(v)])) : x);
async function both(label, pgCall, d1Call, idsFrom = () => []) {
  let pgOut; let pgErr = null; let d1Out; let d1Err = null;
  try { pgOut = await pgCall(); } catch (e) { pgErr = e.message; }
  if (!pgErr) ids.push(...(await idsFrom(pgOut)));
  try { d1Out = await d1Call(); } catch (e) { if (!(e instanceof ResearchError) && e?.constructor?.name !== 'ProbeError') throw e; d1Err = e.code; }
  ids.length = 0;
  const named = pgErr && /^[a-z_]+$/.test(pgErr);
  assert.equal(d1Err === null, pgErr === null, `${label}: error (postgres: ${pgErr ?? 'ok'}, d1: ${d1Err ?? 'ok'})`);
  if (named) assert.equal(d1Err, pgErr, `${label}: error name`);
  if (!pgErr) assert.deepEqual(strip(d1Out), strip(pgOut), `${label}: result`);
  if (process.env.SHOW) console.log(label, '=>', pgErr ?? JSON.stringify(pgOut).slice(0, 140));
  checks += 1;
  return pgOut;
}
const rpc = async (sql, params = []) => (await pg.query(`select ${sql} r`, params)).rows[0].r;
const NOW = () => new Date();
async function readinessRound(tag) {
  const now = NOW(); const b = await d1Body();
  await both(`${tag}: content readiness`, () => rpc('public.study_retention_probe_readiness_v1()'), async () => contentReadiness(b));
  await both(`${tag}: protocol`, () => rpc('public.study_retention_probe_protocol_v1()'), () => protocolInfo(d1));
  await both(`${tag}: pair readiness`, () => rpc('public.study_transfer_pair_validation_readiness_v1()'), () => pairValidationReadiness(d1, b));
  await both(`${tag}: opt-in population`, () => rpc('public.study_retention_probe_current_opt_in_population_v1()'), () => optInPopulation(d1));
  await both(`${tag}: authorization readiness`, () => rpc('public.study_retention_probe_activation_authorization_readiness_v1()'), () => authorizationReadiness(d1, b, now));
  await both(`${tag}: evidence readiness`, () => rpc('public.study_retention_probe_evidence_readiness_v1()'), () => evidenceReadiness(d1));
  await both(`${tag}: scheduler candidates`, async () => (await pg.query("select to_jsonb(c) - 'origin_attempted_at' - 'window_open_at' - 'window_close_at' r from public.study_retention_probe_scheduler_candidates_v1($1) c", [now])).rows.map((r) => r.r),
    async () => (await schedulerCandidates(d1, b, now)).map(({ origin_attempted_at, window_open_at, window_close_at, ...rest }) => rest));
  await both(`${tag}: scheduler readiness`, () => rpc('public.study_retention_probe_scheduler_readiness_v1($1)', [now]), () => schedulerReadiness(d1, b, now));
  await both(`${tag}: activation readiness`, () => rpc('public.study_retention_probe_activation_readiness_v1()'), () => activationReadiness(d1, now));
  await both(`${tag}: feasibility report`, () => rpc('public.study_retention_probe_feasibility_report_v1($1)', [now]), () => feasibilityReport(d1, now));
}
await readinessRound('start');

// ---- transfer-pair validation ----
const validate = (label, v1, v2, over = {}) => {
  const i = { validator: ADMIN, decision: 'validated', surfaceNovelty: 'moderate', constructAlignment: 'same_primary_construct', reasoningAlignment: 'comparable', difficultyComparability: 'comparable',
    cueOverlapRisk: 'low', retentionProbeComparable: true, notes: '  Same construct, different clinical surface.  ', ...over };
  return both(label, async () => (await pg.query('select to_jsonb(r) r from public.record_transfer_pair_validation_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) r',
    [v1, v2, i.validator, i.decision, i.surfaceNovelty, i.constructAlignment, i.reasoningAlignment, i.difficultyComparability, i.cueOverlapRisk, i.retentionProbeComparable, i.notes])).rows.map((r) => r.r),
  () => recordPairValidation(d1, { questionVersion1: v1, questionVersion2: v2, ...i, now: NOW(), newId }), (o) => [o[0].validation_id]);
};
await validate('validate: same version', QA, QA);
await validate('validate: bad decision', QA, QB, { decision: 'maybe' });
await validate('validate: bad novelty', QA, QB, { surfaceNovelty: 'none' });
await validate('validate: short notes', QA, QB, { notes: 'too short' });
await validate('validate: validator without all grants', QA, QB, { validator: B });
await validate('validate: unknown question', QA, 'q:none@1');
await validate('validate: in-review question', QA, QC);
await validate('validate: other concept', QA, QE);
await validate('validate: author validates own question', QA, QF);
await validate('validate: semantic gate', QB, QA, { constructAlignment: 'related_construct' });
await validate('validate: comparability gate', QB, QA, { difficultyComparability: 'unknown' });
await validate('validate: rejected', QD, QB, { decision: 'rejected', constructAlignment: 'mismatch', retentionProbeComparable: false, difficultyComparability: 'unknown' });
await validate('validate: pair A/B (reversed input order)', QB, QA);
await validate('validate: same pair again', QA, QB);
await readinessRound('after validation');
const pgPair = (await pg.query('select id::text, validation_sha256, to_jsonb(validated_at) #>> \'{}\' vat from public.study_transfer_pair_validations where decision = \'validated\'')).rows[0];
const d1Pair = d1.raw.prepare("SELECT id, validation_sha256, validated_at FROM study_transfer_pair_validations WHERE decision = 'validated'").get();
assert.equal(d1Pair.id, pgPair.id);
const pairBody = async (vat) => ({ contractId: 'study-transfer-pair-validation-v1', contractVersion: 1, primaryConceptId: CONCEPT, questionA: { questionId: qs[0].questionId, questionVersionId: QA, medicalSha256: await med(QA) },
  questionB: { questionId: qs[1].questionId, questionVersionId: QB, medicalSha256: await med(QB) }, decision: 'validated', surfaceNovelty: 'moderate', constructAlignment: 'same_primary_construct',
  reasoningAlignment: 'comparable', difficultyComparability: 'comparable', cueOverlapRisk: 'low', transferEvidenceValid: true, retentionProbeComparable: true, validatorId: ADMIN,
  notes: 'Same construct, different clinical surface.', validatedAt: vat });
const pgVat = (await pg.query("select to_char(validated_at at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') t from public.study_transfer_pair_validations where decision = 'validated'")).rows[0].t;
assert.equal(await pgJsonbSha256(parsePgJson(JSON.stringify(await pairBody(pgVat)))), pgPair.validation_sha256, 'Postgres validation fingerprint');
assert.equal(await pgJsonbSha256(parsePgJson(JSON.stringify(await pairBody(d1Pair.validated_at)))), d1Pair.validation_sha256, 'D1 validation fingerprint');
checks += 2;
const PAIR_ID = pgPair.id;

// Each side's pair fingerprint differs (it covers validatedAt), so anything carrying it is masked.
const pgFp = async () => (await pg.query('select validation_sha256 from public.study_transfer_pair_validations where id = $1', [PAIR_ID])).rows[0].validation_sha256;
const VOL_PAIR = /^(pairValidationSha256|pair_validation_sha256|eventSha256)$/;
const stripPair = (o) => (o === undefined ? o : JSON.parse(JSON.stringify(o, (k, v) => (VOL_PAIR.test(k) ? 'pair-bound' : v))));
const bothMasked = (label, pgCall, d1Call, idsFrom) => both(label, async () => stripPair(await pgCall()), async () => stripPair(await d1Call()), idsFrom);

// ---- a backdated authorization (before A's origin attempt): A becomes a scheduler candidate ----
const insertActivation = async (side, id, sha, recordedDays, decision = 'authorize') => {
  const vals = [id, protocol, PAIR_ID, sha, decision, ADMIN, decision === 'authorize' ? 5 : null, decision === 'authorize' ? 1 : null, decision === 'authorize' ? at(30) : null, 'Backdated parity fixture activation.', `${id.slice(-1)}`.repeat(64), at(recordedDays)];
  if (side === 'pg') {
    await pg.exec('set session_replication_role = replica');
    await pg.query(`insert into public.study_retention_probe_activation_events (id, protocol_id, protocol_sha256, pair_validation_id, pair_validation_sha256, decision, authorizer_id, max_total_assignments,
      max_assignments_per_learner_per_7_days, authorization_valid_until, rationale, attestation_version, event_sha256, recorded_at) values ($1,'retention-probe-feasibility-v1',$2,$3,$4,$5,$6,$7,$8,$9,$10,'retention-probe-activation-authorization-v1',$11,$12)`, vals.slice(0, 1).concat(vals.slice(1)));
    await pg.exec('set session_replication_role = origin');
  } else {
    d1.raw.prepare(`INSERT INTO study_retention_probe_activation_events (id, protocol_id, protocol_sha256, pair_validation_id, pair_validation_sha256, decision, authorizer_id, max_total_assignments,
      max_assignments_per_learner_per_7_days, authorization_valid_until, rationale, attestation_version, event_sha256, recorded_at) VALUES (?, 'retention-probe-feasibility-v1', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'retention-probe-activation-authorization-v1', ?, ?)`).run(...vals);
  }
};
await insertActivation('pg', ACT, await pgFp(), -9); await insertActivation('d1', ACT, d1Pair.validation_sha256, -9);
async function maskedRound(tag) {
  const now = NOW(); const b = await d1Body();
  await bothMasked(`${tag}: authorization readiness`, () => rpc('public.study_retention_probe_activation_authorization_readiness_v1()'), () => authorizationReadiness(d1, b, now));
  await bothMasked(`${tag}: scheduler candidates`, async () => (await pg.query("select to_jsonb(c) - 'origin_attempted_at' - 'window_open_at' - 'window_close_at' r from public.study_retention_probe_scheduler_candidates_v1($1) c", [now])).rows.map((r) => r.r),
    async () => (await schedulerCandidates(d1, b, now)).map(({ origin_attempted_at, window_open_at, window_close_at, ...rest }) => rest));
  await bothMasked(`${tag}: scheduler readiness`, () => rpc('public.study_retention_probe_scheduler_readiness_v1($1)', [now]), () => schedulerReadiness(d1, b, now));
  await bothMasked(`${tag}: activation readiness`, () => rpc('public.study_retention_probe_activation_readiness_v1()'), () => activationReadiness(d1, now));
  await bothMasked(`${tag}: feasibility report`, () => rpc('public.study_retention_probe_feasibility_report_v1($1)', [now]), () => feasibilityReport(d1, now));
  await bothMasked(`${tag}: evidence readiness`, () => rpc('public.study_retention_probe_evidence_readiness_v1()'), () => evidenceReadiness(d1));
}
await maskedRound('backdated authorize');
const candidate = (await schedulerCandidates(d1, await d1Body(), NOW()));
assert.equal(candidate.length, 1, 'A is a scheduler candidate');
assert.deepEqual([candidate[0].learner_id, candidate[0].origin_attempt_id, candidate[0].target_question_version_id], [A, ORIGIN_A, QB]);
const shiftedNow = new Date(T0 + 2 * DAY);
await bothMasked('candidates after the window', async () => (await pg.query("select to_jsonb(c) - 'origin_attempted_at' - 'window_open_at' - 'window_close_at' r from public.study_retention_probe_scheduler_candidates_v1($1) c", [shiftedNow])).rows.map((r) => r.r),
  async () => (await schedulerCandidates(d1, await d1Body(), shiftedNow)).map(({ origin_attempted_at, window_open_at, window_close_at, ...rest }) => rest));

// ---- one probe delivered and answered (assignment written as the scheduler would; delivery by the ported functions) ----
const ASSIGN = '9c000000-0000-4000-8000-000000000001';
const assignmentVals = (sha) => [ASSIGN, A, protocol, ACT, PAIR_ID, sha, CONCEPT, ORIGIN_A, QA, QB, at(-7), at(-1), at(1), at(-1), 'a'.repeat(64)];
await pg.exec('set session_replication_role = replica');
await pg.query(`insert into public.study_retention_probe_assignments (assignment_id, learner_id, protocol_id, protocol_sha256, activation_event_id, pair_validation_id, pair_validation_sha256, concept_id, origin_attempt_id,
  origin_question_version_id, target_question_version_id, origin_attempted_at, window_open_at, window_close_at, scheduled_at, assignment_sha256) values ($1,$2,'retention-probe-feasibility-v1',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`, assignmentVals(await pgFp()));
await pg.exec('set session_replication_role = origin');
d1.raw.prepare(`INSERT INTO study_retention_probe_assignments (assignment_id, learner_id, protocol_id, protocol_sha256, activation_event_id, pair_validation_id, pair_validation_sha256, concept_id, origin_attempt_id,
  origin_question_version_id, target_question_version_id, origin_attempted_at, window_open_at, window_close_at, scheduled_at, assignment_sha256) VALUES (?, ?, 'retention-probe-feasibility-v1', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(...assignmentVals(d1Pair.validation_sha256));
await maskedRound('assigned');
const served = await bothMasked('serve', () => rpc('public.study_record_retention_probe_served_v1($1,$2,$3)', [A, ASSIGN, 'serve-1']), () => recordServed(d1, { learner: A, assignment: ASSIGN, requestKey: 'serve-1', now: NOW(), newId }), (o) => [o.servedEventId]);
const SE = served.servedEventId; const SESSION = '5f000000-0000-4000-8000-00000000000a';
await maskedRound('served');
await bothMasked('open', () => rpc('public.study_open_retention_probe_session_v1($1,$2,$3,$4)', [A, SE, SESSION, `session:${SE}`]), () => openProbeSession(d1, { learner: A, servedEvent: SE, session: SESSION, requestKey: `session:${SE}`, now: NOW(), newId }), (o) => [o.clientEventId]);
await bothMasked('render', () => rpc('public.study_record_retention_probe_rendered_v1($1,$2,$3,$4)', [A, SE, `render:${SE}`, served.learnerQuestionSha256]),
  () => recordRendered(d1, { learner: A, servedEvent: SE, requestKey: `render:${SE}`, learnerQuestionSha256: served.learnerQuestionSha256, now: NOW(), newId }), (o) => [o.clientEventId]);
await bothMasked('answer', () => rpc('public.study_answer_retention_probe_v1($1,$2,$3,$4)', [A, SE, 'answer-1', RIGHT]), () => answerProbe(d1, { learner: A, servedEvent: SE, requestKey: 'answer-1', option: RIGHT, now: NOW(), newId }),
  async (o) => [o.attemptReceipt.event.eventId, o.responseBinding.bindingId, ...(await pg.query('select id::text from public.study_schedule_decision_events where attempt_id = $1', [o.attemptReceipt.event.eventId])).rows.map((r) => r.id)]);
await maskedRound('answered');

// ---- activation authorization through the function ----
const UNTIL = new Date(T0 + 20 * DAY);
const activate = (label, over = {}) => {
  const i = { authorizer: ADMIN, decision: 'authorize', pairValidationId: PAIR_ID, protocolSha256: protocol, maxTotalAssignments: 5, maxAssignmentsPerLearnerPer7Days: 1, authorizationValidUntil: UNTIL.toISOString(),
    rationale: '  Feasibility pilot on one validated pair.  ', attestationVersion: 'retention-probe-activation-authorization-v1', ...over };
  return bothMasked(label, () => rpc('public.record_retention_probe_activation_authorization_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)', [i.authorizer, i.decision, i.pairValidationId, i.protocolSha256, i.maxTotalAssignments,
    i.maxAssignmentsPerLearnerPer7Days, i.authorizationValidUntil, i.rationale, i.attestationVersion]), () => recordActivation(d1, { ...i, now: NOW(), newId }), (o) => [o.activationEventId]);
};
const REVOKE = { decision: 'revoke', maxTotalAssignments: null, maxAssignmentsPerLearnerPer7Days: null, authorizationValidUntil: null };
await activate('activate: not the Admin', { authorizer: B });
await activate('activate: bad decision', { decision: 'pause' });
await activate('activate: bad attestation', { attestationVersion: 'v0' });
await activate('activate: short rationale', { rationale: 'short' });
await activate('activate: protocol changed', { protocolSha256: 'f'.repeat(64) });
await activate('activate: unknown pair', { pairValidationId: '9a000000-0000-4000-8000-0000000000ff' });
await activate('activate: already authorized', {});
await activate('activate: revoke with another pair', { ...REVOKE, pairValidationId: (await pg.query("select id::text from public.study_transfer_pair_validations where decision = 'rejected'")).rows[0].id });
await activate('activate: revoke', REVOKE);
await activate('activate: revoke again', REVOKE);
await activate('activate: rejected pair', { pairValidationId: (await pg.query("select id::text from public.study_transfer_pair_validations where decision = 'rejected'")).rows[0].id });
await activate('activate: cap over the protocol', { maxTotalAssignments: 99 });
await activate('activate: per-learner cap', { maxAssignmentsPerLearnerPer7Days: 2 });
await activate('activate: window too long', { authorizationValidUntil: new Date(T0 + 60 * DAY).toISOString() });
await activate('activate: window in the past', { authorizationValidUntil: new Date(T0 - DAY).toISOString() });
const authorized = await activate('activate: authorize');
await activate('activate: same authorization twice (fingerprint is unique)', {});
await maskedRound('after authorization');
// Fingerprint of the authorize event: same body on both sides apart from the pair fingerprint.
const actBody = (pairSha) => ({ contractVersion: 1, protocolId: 'retention-probe-feasibility-v1', protocolSha256: protocol, pairValidationId: PAIR_ID, pairValidationSha256: pairSha, decision: 'authorize', authorizerId: ADMIN,
  maxTotalAssignments: 5, maxAssignmentsPerLearnerPer7Days: 1, authorizationValidUntil: pgJsonTimestamp(UNTIL), rationale: 'Feasibility pilot on one validated pair.', attestationVersion: 'retention-probe-activation-authorization-v1' });
const pgAct = (await pg.query('select event_sha256 from public.study_retention_probe_activation_events where id = $1', [authorized.activationEventId])).rows[0].event_sha256;
const d1Act = d1.raw.prepare('SELECT event_sha256 FROM study_retention_probe_activation_events WHERE id = ?').get(authorized.activationEventId).event_sha256;
assert.equal(await pgJsonbSha256(parsePgJson(JSON.stringify(actBody(await pgFp())))), pgAct, 'Postgres activation fingerprint');
assert.equal(await pgJsonbSha256(parsePgJson(JSON.stringify(actBody(d1Pair.validation_sha256)))), d1Act, 'D1 activation fingerprint');
checks += 2;

// ---- triage ----
const triage = (label, over = {}) => {
  const i = { reportIds: [REPORTS[0], REPORTS[1]], reviewer: ADMIN, reviewKind: 'medical', decision: 'no_canonical_issue', reasonCode: 'canonical_content_current', attestationVersion: 'learner-content-issue-triage-attestation-v1', attested: true, ...over };
  return both(label, () => rpc('public.triage_learner_content_issue_reports($1::uuid[],$2,$3,$4,$5,$6,$7)', [i.reportIds, i.reviewer, i.reviewKind, i.decision, i.reasonCode, i.attestationVersion, i.attested]),
    () => triageReports(d1, { ...i, now: NOW(), newId }), (o) => [...o.triageEvents].sort((x, y) => (x.reportId < y.reportId ? -1 : 1)).map((e) => e.triageEventId));
};
await triage('triage: bad kind', { reviewKind: 'style' });
await triage('triage: bad decision', { decision: 'maybe' });
await triage('triage: attestation', { attestationVersion: 'v0' });
await triage('triage: reason mismatch', { reasonCode: 'medical_correction_required' });
await triage('triage: reviewer without the grant', { reviewer: B });
await triage('triage: empty batch', { reportIds: [] });
await triage('triage: duplicate id', { reportIds: [REPORTS[0], REPORTS[0]] });
await triage('triage: missing report', { reportIds: [REPORTS[0], '7e000000-0000-4000-8000-0000000000ff'] });
await triage('triage: own report', { reportIds: [REPORTS[3]] });
await triage('triage: different targets', { reportIds: [REPORTS[0], REPORTS[2]] });
await triage('triage: two reports', {});
await triage('triage: already recorded', { reportIds: [REPORTS[1]] });
await triage('triage: correction', { reportIds: [REPORTS[2]], decision: 'correction_required', reasonCode: 'reference_update_required', reviewKind: 'references' });

// ---- stored rows ----
const cmp = async (label, pgSql, d1Sql) => { assert.deepEqual(d1.raw.prepare(d1Sql).all().map((r) => ({ ...r })), (await pg.query(pgSql)).rows, label); checks += 1; };
await cmp('pair validations', 'select id::text, primary_concept_id, question_a_version_id, question_b_version_id, question_a_medical_sha256, question_b_medical_sha256, decision, case when transfer_evidence_valid then 1 else 0 end tev, case when retention_probe_comparable then 1 else 0 end rpc, validator_id::text, notes from public.study_transfer_pair_validations order by 1',
  'SELECT id, primary_concept_id, question_a_version_id, question_b_version_id, question_a_medical_sha256, question_b_medical_sha256, decision, transfer_evidence_valid AS tev, retention_probe_comparable AS rpc, validator_id, notes FROM study_transfer_pair_validations ORDER BY 1');
await cmp('activation events', "select id::text, decision, pair_validation_id::text, max_total_assignments, max_assignments_per_learner_per_7_days, to_char(authorization_valid_until at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') until, rationale from public.study_retention_probe_activation_events order by 1",
  'SELECT id, decision, pair_validation_id, max_total_assignments, max_assignments_per_learner_per_7_days, authorization_valid_until AS until, rationale FROM study_retention_probe_activation_events ORDER BY 1');
await cmp('triage events', 'select triage_event_id::text, report_id::text, reviewer_id::text, review_kind, decision, reason_code, target_id from public.learner_content_issue_triage_events order by 1',
  'SELECT triage_event_id, report_id, reviewer_id, review_kind, decision, reason_code, target_id FROM learner_content_issue_triage_events ORDER BY 1');
console.log(`d1 retention research parity: ${checks} comparisons match`);
