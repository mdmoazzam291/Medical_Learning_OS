// ADR-175: retention-probe-api on the Worker. The delivery functions are checked against Postgres by
// scripts/d1-retention-probe-parity-db-check.js; these tests cover the routes, codes and shapes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1-sqlite.js';
import { draftCatalog, ADMIN } from './helpers/d1-content-fixture.js';
import { catalogLoadStatements, runStatements, readCatalog } from '../src/adapters/d1-catalog.js';
import { questionReviewSha256, mediaReviewTarget } from '../src/domain/review-targets.js';
import { handleRetentionProbeRequest } from '../src/server/retention-probe-d1-api.js';
import { studyOriginSet } from '../src/server/study-d1-api.js';

const L = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-11-27T10:00:00.000Z');
const at = (days) => new Date(NOW.getTime() + days * 86400000).toISOString();
const ASSIGN = '9c000000-0000-4000-8000-000000000001';
async function fixture({ consent = 'opt_in', feature = null } = {}) {
  const d1 = createD1({ guards: false });
  const base = draftCatalog('published');
  const reviews = ['medical', 'references', 'rights'].map((kind) => ({ kind, reviewerId: ADMIN, reviewedAt: '2026-11-01T00:00:00.000Z', decision: 'approved', notes: 'ok' }));
  const q0 = base.questions[0];
  const qa = { ...structuredClone(q0), questionId: `${q0.questionId}-a`, questionVersionId: `${q0.questionId}-a@1`, publishedAt: '2026-11-02T00:00:00.000Z', reviews };
  const qb = { ...structuredClone(q0), questionId: `${q0.questionId}-b`, questionVersionId: `${q0.questionId}-b@1`, stem: `${q0.stem} (transfer)`, publishedAt: '2026-11-02T00:00:00.000Z', reviews };
  const body = { ...base, questions: [qa, qb] };
  await runStatements(d1, catalogLoadStatements(body, { version: 4, updatedAt: '2026-11-27T00:00:00.000Z' }));
  for (const q of [qa, qb]) for (const r of reviews) d1.raw.prepare("INSERT INTO content_review_events (id, question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?, ?, ?, ?, 'approved', 'ok', ?, ?, 'question_version', ?)")
    .run(crypto.randomUUID(), q.questionVersionId, r.kind, ADMIN, 'a'.repeat(64), r.reviewedAt, q.questionVersionId);
  const cat = (await readCatalog(d1)).body;
  const med = async (q) => questionReviewSha256(cat.questions.find((x) => x.questionVersionId === q.questionVersionId), cat.sources, mediaReviewTarget([], 'medical'), 'medical');
  const concept = q0.conceptLinks.find((l) => l.role === 'primary').conceptId;
  const protocol = 'c'.repeat(64);
  const run = (sql, ...p) => d1.raw.prepare(sql).run(...p);
  run("INSERT INTO study_retention_probe_protocols (protocol_id, protocol_version, status, protocol_body, protocol_sha256, preregistered_at) VALUES ('retention-probe-feasibility-v1', 1, 'preregistered', '{}', ?, '2026-09-28T00:00:00.000Z')", protocol);
  run(`INSERT INTO study_transfer_pair_validations (id, primary_concept_id, question_a_id, question_a_version_id, question_a_medical_sha256, question_b_id, question_b_version_id, question_b_medical_sha256, decision, surface_novelty,
    construct_alignment, reasoning_alignment, difficulty_comparability, cue_overlap_risk, transfer_evidence_valid, retention_probe_comparable, validator_id, notes, validation_sha256) VALUES ('9a000000-0000-4000-8000-000000000001', ?, ?, ?, ?, ?, ?, ?,
    'validated', 'moderate', 'same_primary_construct', 'comparable', 'comparable', 'low', 1, 1, ?, 'Route fixture pair, same construct.', ?)`, concept, qa.questionId, qa.questionVersionId, await med(qa), qb.questionId, qb.questionVersionId, await med(qb), ADMIN, 'e'.repeat(64));
  run(`INSERT INTO study_retention_probe_activation_events (id, protocol_id, protocol_sha256, pair_validation_id, pair_validation_sha256, decision, authorizer_id, max_total_assignments, max_assignments_per_learner_per_7_days,
    authorization_valid_until, rationale, attestation_version, event_sha256, recorded_at) VALUES ('9b000000-0000-4000-8000-000000000001', 'retention-probe-feasibility-v1', ?, '9a000000-0000-4000-8000-000000000001', ?, 'authorize', ?, 10, 1, ?,
    'Route fixture activation for tests.', 'retention-probe-activation-authorization-v1', ?, ?)`, protocol, 'e'.repeat(64), ADMIN, at(30), 'f'.repeat(64), at(-10));
  if (consent) run("INSERT INTO study_retention_probe_consent_events (learner_id, protocol_id, protocol_sha256, decision, attestation_version, recorded_at) VALUES (?, 'retention-probe-feasibility-v1', ?, ?, 'retention-probe-learner-consent-v1', ?)", L, protocol, consent, at(-10));
  const origin = '9d000000-0000-4000-8000-00000000000a';
  run("INSERT INTO study_sessions (id, learner_id, position, question_version_ids, question_started_at, closed, created_at) VALUES ('5e000000-0000-4000-8000-00000000000a', ?, 0, ?, ?, 1, ?)", L, JSON.stringify([qa.questionVersionId]), at(-7), at(-7));
  const event = { schemaVersion: 1, type: 'question.answered', eventId: origin, learnerId: L, questionVersionId: qa.questionVersionId, conceptId: concept, occurredAt: at(-7), correct: true, durationMs: 9000 };
  run("INSERT INTO study_attempts (id, learner_id, request_key, session_id, position, option_id, event, receipt, recorded_at) VALUES (?, ?, 'origin-1', '5e000000-0000-4000-8000-00000000000a', 0, ?, ?, ?, ?)", origin, L, q0.answerOptionId, JSON.stringify(event), JSON.stringify({ event }), at(-7));
  run(`INSERT INTO study_retention_probe_assignments (assignment_id, learner_id, protocol_id, protocol_sha256, activation_event_id, pair_validation_id, pair_validation_sha256, concept_id, origin_attempt_id, origin_question_version_id,
    target_question_version_id, origin_attempted_at, window_open_at, window_close_at, scheduled_at, assignment_sha256) VALUES (?, ?, 'retention-probe-feasibility-v1', ?, '9b000000-0000-4000-8000-000000000001', '9a000000-0000-4000-8000-000000000001', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ASSIGN, L, protocol, 'e'.repeat(64), concept, origin, qa.questionVersionId, qb.questionVersionId, at(-7), at(-1), at(1), at(-1), 'a'.repeat(64));
  if (feature) run("INSERT INTO owner_feature_flags (feature_key, audience, description, mapped_surface) VALUES ('retention_origin_handoff', ?, 'Origin handoff', 'retention')", feature);
  d1.applyGuards();
  const clock = { at: NOW };
  const deps = { db: d1, allowedOrigins: studyOriginSet(''), now: () => clock.at, authenticate: async () => ({ userId: L }) };
  const call = async (method, path, payload) => {
    const res = await handleRetentionProbeRequest(new Request(`https://w.example/functions/v1/retention-probe-api${path}`, { method,
      headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: payload === undefined ? undefined : JSON.stringify(payload) }), deps);
    return { status: res.status, body: await res.json() };
  };
  return { d1, call, clock, qa, qb, q0 };
}

test('probe: inbox, start, render, answer; the question is served without its key', async () => {
  const { d1, call, clock, qb, q0 } = await fixture();
  const inbox = await call('GET', '/inbox');
  assert.deepEqual(inbox.body, { contractId: 'retention-probe-learner-inbox-v1', state: 'available', assignmentId: ASSIGN, windowCloseAt: '2026-11-28T10:00:00+00:00',
    automaticExecutionEnabled: false, studyNowAuthority: false, masteryInferenceAuthority: false });
  assert.deepEqual((await call('GET', '/inbox?x=1')).body, { error: 'query_not_supported' });
  assert.deepEqual((await call('POST', '/start', { assignmentId: ASSIGN })).body, { error: 'invalid_fields' });
  assert.deepEqual((await call('POST', '/start', { assignmentId: 'nope', requestId: 'r1' })).body, { error: 'invalid_assignment_id' });
  assert.deepEqual((await call('POST', '/start', { assignmentId: crypto.randomUUID(), requestId: 'r1' })).body, { error: 'retention_probe_not_available' });
  const start = await call('POST', '/start', { assignmentId: ASSIGN, requestId: 'start-1' });
  assert.equal(start.status, 200);
  assert.deepEqual([start.body.state, start.body.resumedExisting, start.body.learnerQuestion.questionVersionId], ['in_progress', false, qb.questionVersionId]);
  assert.deepEqual(Object.keys(start.body.learnerQuestion).sort(), ['conceptId', 'options', 'questionId', 'questionVersionId', 'stem', 'version']);
  assert.ok(!JSON.stringify(start.body).includes('answerOptionId') && !JSON.stringify(start.body).includes('explanation'));
  const resumed = await call('POST', '/start', { assignmentId: ASSIGN, requestId: 'start-2' });
  assert.deepEqual([resumed.body.resumedExisting, resumed.body.sessionId, resumed.body.servedEventId], [true, start.body.sessionId, start.body.servedEventId]);
  assert.deepEqual((await call('POST', '/start', { assignmentId: crypto.randomUUID(), requestId: 'start-3' })).body, { error: 'different_retention_probe_in_progress' });
  const se = start.body.servedEventId;
  assert.deepEqual((await call('POST', '/answer', { servedEventId: se, requestId: 'a1', optionId: q0.answerOptionId })).body, { error: 'retention_probe_browser_render_required' });
  assert.deepEqual((await call('POST', '/render', { servedEventId: se, learnerQuestionSha256: 'abc' })).body, { error: 'invalid_question_sha256' });
  assert.deepEqual((await call('POST', '/render', { servedEventId: se, learnerQuestionSha256: '0'.repeat(64) })).body, { error: 'retention_probe_render_question_mismatch' });
  assert.deepEqual((await call('POST', '/render', { servedEventId: crypto.randomUUID(), learnerQuestionSha256: start.body.learnerQuestionSha256 })).body, { error: 'retention_probe_served_event_not_found' });
  const render = await call('POST', '/render', { servedEventId: se, learnerQuestionSha256: start.body.learnerQuestionSha256 });
  assert.deepEqual([render.status, render.body.browserRenderedConfirmed, render.body.learnerViewedConfirmed], [200, true, false]);
  assert.equal((await call('GET', '/inbox')).body.browserRenderedConfirmed, true);
  assert.deepEqual((await call('POST', '/answer', { servedEventId: se, requestId: 'a1', optionId: 'zzz' })).body, { error: 'invalid_retention_probe_option' });
  clock.at = new Date(NOW.getTime() + 20000);
  const answer = await call('POST', '/answer', { servedEventId: se, requestId: 'a1', optionId: q0.answerOptionId });
  assert.equal(answer.status, 200);
  const b = answer.body;
  assert.deepEqual([b.contractId, b.sessionClosed, b.attemptReceipt.event.correct, b.attemptReceipt.event.durationMs, b.responseBinding.correct, b.responseBinding.cleanForPrimaryAnalysis, b.responseBinding.contaminationReasons],
    ['retention-probe-answer-receipt-v1', true, true, 20000, true, true, []]);
  assert.deepEqual([b.studyNowAuthority, b.masteryInferenceAuthority, b.causalInferenceAuthority], [false, false, false]);
  assert.equal(d1.raw.prepare('SELECT closed FROM study_sessions WHERE id = ?').get(start.body.sessionId).closed, 1);
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM study_retention_probe_response_bindings').get().n, 1);
  assert.deepEqual((await call('POST', '/answer', { servedEventId: se, requestId: 'a1', optionId: q0.answerOptionId })).body.responseBinding.idempotentReplay, true);
  assert.deepEqual((await call('POST', '/answer', { servedEventId: se, requestId: 'a2', optionId: q0.answerOptionId })).body, { error: 'retention_probe_attempt_write_failed' });
  assert.equal((await call('GET', '/inbox')).body.state, 'none');
});

test('probe: blocked without consent; the origin routes need their feature flag', async () => {
  const blocked = await fixture({ consent: 'withdraw' });
  const inbox = (await blocked.call('GET', '/inbox')).body;
  assert.deepEqual([inbox.state, inbox.blockingReasons], ['blocked', ['learner-not-currently-opted-in']]);
  assert.deepEqual((await blocked.call('POST', '/start', { assignmentId: ASSIGN, requestId: 's' })).body, { error: 'retention_probe_blocked' });
  assert.deepEqual((await blocked.call('GET', '/origin')).body, { error: 'feature_not_enabled' });
  const enabled = await fixture({ feature: 'all' });
  const origin = (await enabled.call('GET', '/origin')).body;
  assert.deepEqual([origin.state, origin.originAttemptRecorded, origin.windowCloseAt], ['waiting', true, '2026-11-28T10:00:00+00:00']);
  assert.deepEqual((await enabled.call('POST', '/origin/start', { sessionId: 'x' })).body, { error: 'invalid_session_id' });
  assert.deepEqual((await enabled.call('POST', '/origin/start', { sessionId: crypto.randomUUID() })).body, { error: 'retention_probe_origin_not_ready' });
  assert.deepEqual((await enabled.call('GET', '/nope')).body, { error: 'route_not_found' });
});
