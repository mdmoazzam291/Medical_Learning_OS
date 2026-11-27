// ADR-171: study-api learning-loop routes on the Worker: revision due, FSRS shadow, progress,
// diagnostics, policy evaluation, Study Now (start, outcomes, integrity) and memory ratings.
// The functions are checked against Postgres by scripts/d1-study-evidence-parity-db-check.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, clock, QV } from './helpers/study-route-fixture.js';

// A stand-in FSRS engine (the real one is checked by scripts/fsrs-shadow-engine-check.js).
const fsrsLib = { Rating: { Again: 1, Hard: 2, Good: 3, Easy: 4 },
  createEmptyCard: (at) => ({ due: at, stability: 0, difficulty: 0, scheduled_days: 0, reps: 0, lapses: 0, state: 0 }),
  fsrs: () => ({ next: (card, at, r) => ({ card: { ...card, due: new Date(at.getTime() + r * 86400000), reps: card.reps + 1, stability: r, difficulty: 5, scheduled_days: r, state: 2 } }), get_retrievability: () => 0.9 }) };

async function answeredWrong(extra) {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const f = await setup({ extra });
  const sid = (await f.call('POST', '/sessions', {})).body.sessionId;
  clock.at = new Date('2026-11-27T10:00:20.000Z');
  const receipt = (await f.call('POST', `/sessions/${sid}/answer`, { requestId: 'w1', position: 0, optionId: 'copies' })).body;
  await f.call('POST', `/sessions/${sid}/next`, { position: 0 });
  return { ...f, sid, attemptId: receipt.event.eventId };
}

test('revision due: unseen first, then due 10 minutes after a wrong answer', async () => {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const fresh = await setup();
  const empty = await fresh.call('GET', '/revision/due');
  assert.deepEqual([empty.body.dueCount, empty.body.unseenCount, empty.body.studyNowAvailableCount, empty.body.nextDueAt], [0, 1, 1, null]);
  assert.deepEqual((await fresh.call('GET', '/revision/due?limit=0')).body, { error: 'invalid_integer' });
  assert.deepEqual((await fresh.call('GET', '/revision/due?x=1')).body, { error: 'query_not_supported' });
  const { call } = await answeredWrong();
  const soon = await call('GET', '/revision/due');
  assert.deepEqual([soon.body.dueCount, soon.body.unseenCount, soon.body.nextDueAt], [0, 0, '2026-11-27T10:10:20+00:00']);
  clock.at = new Date('2026-11-27T10:11:00.000Z');
  const due = await call('GET', '/revision/due');
  assert.equal(due.body.dueCount, 1);
  assert.deepEqual(due.body.items[0].schedule, { dueAt: '2026-11-27T10:10:20+00:00', overdueMs: 40000, policyId: 'bootstrap-binary-v1', policyVersion: 1, projectionVersion: 1 });
  assert.deepEqual([due.body.items[0].evidence.latestCorrect, due.body.items[0].evidence.lastDurationMs, due.body.items[0].question.questionVersionId], [false, 20000, QV]);
  assert.deepEqual((await call('GET', '/progress')).body, { attempts: 1, correct: 0, accuracy: 0, concepts: [{ conceptId: 'demo:canonical-concept', attempts: 1, correct: 0, accuracy: 0 }] });
});

test('diagnostics describe observed evidence and withhold inference', async () => {
  const { call } = await answeredWrong();
  const mistakes = (await call('GET', '/diagnostics/mistakes')).body;
  assert.deepEqual([mistakes.causeInferenceEnabled, mistakes.fingerprints.length, mistakes.fingerprints[0].uncertainty.reasons],
    [false, 1, ['error-cause-not-observed', 'transfer-error-pattern-not-modeled', 'single-question-version-error-evidence', 'no-error-memory-self-report']]);
  assert.equal(mistakes.fingerprints[0].observed.episodes[0].currentQuestion.questionVersionId, QV);
  const concepts = (await call('GET', '/diagnostics/concepts')).body;
  assert.deepEqual([concepts.inferenceEnabled, concepts.concepts[0].inference.mastery, concepts.concepts[0].observed.latestCorrect], [false, null, false]);
  assert.equal(concepts.concepts[0].uncertainty.reasons.includes('no-memory-self-report'), true);
});

test('memory ratings: receipt, replay, conflict, and the FSRS shadow decision', async () => {
  const { d1, call, attemptId } = await answeredWrong({ fsrsLib });
  assert.deepEqual((await call('POST', '/memory-judgments', { attemptId, rating: 5 })).body, { error: 'invalid_integer' });
  assert.deepEqual((await call('POST', '/memory-judgments', { attemptId: crypto.randomUUID(), rating: 3 })).body, { error: 'attempt_not_found' });
  const saved = await call('POST', '/memory-judgments', { attemptId, rating: 3 });
  assert.deepEqual([saved.status, saved.body.type, saved.body.ratingLabel, saved.body.scaleId], [200, 'memory.rating', 'Good', 'fsrs-4-v1']);
  assert.deepEqual((await call('POST', '/memory-judgments', { attemptId, rating: 3 })).body, saved.body);
  const conflict = await call('POST', '/memory-judgments', { attemptId, rating: 1 });
  assert.deepEqual([conflict.status, conflict.body], [409, { error: 'conflicting_memory_judgment' }]);
  const shadow = { ...d1.raw.prepare("SELECT policy_id, role, config_version, proposed_due_at FROM study_schedule_decision_events WHERE role = 'shadow'").get() };
  assert.deepEqual(shadow, { policy_id: 'fsrs-shadow', role: 'shadow', config_version: 'fsrs-shadow-default-v1', proposed_due_at: '2026-11-30T10:00:20.000Z' });
  const fsrs = (await call('GET', '/revision/fsrs-shadow')).body;
  assert.deepEqual([fsrs.shadowScheduleReason, fsrs.schedulerControl, fsrs.shadowSchedule.itemCount, fsrs.evidence.ratedAttempts], ['real_memory_ratings_replayed', false, 1, 1]);
  const policy = (await call('GET', '/revision/policy-evaluation')).body;
  assert.deepEqual(policy.outcomes.map((o) => o.role).sort(), ['authoritative', 'shadow']);
});

test('without a bundled FSRS engine the rating is still saved; the shadow page says so', async () => {
  const { d1, call, attemptId } = await answeredWrong();
  assert.equal((await call('POST', '/memory-judgments', { attemptId, rating: 2 })).status, 200);
  assert.equal(d1.raw.prepare("SELECT count(*) AS n FROM study_schedule_decision_events WHERE role = 'shadow'").get().n, 0);
  assert.deepEqual((await call('GET', '/revision/fsrs-shadow')).body, { error: 'fsrs_shadow_projection_failed' });
});

test('Study Now: resume an open session, else plan due-then-new and record the plan', async () => {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const { call } = await setup();
  assert.deepEqual((await call('POST', '/study-now/start', { availableMinutes: 4 })).body, { error: 'invalid_integer' });
  const open = (await call('POST', '/sessions', {})).body.sessionId;
  const resumed = (await call('POST', '/study-now/start', { availableMinutes: 15 })).body;
  assert.deepEqual([resumed.plan.strategy, resumed.plan.resumedExisting, resumed.session.sessionId], ['resume-existing', true, open]);
  await call('POST', `/sessions/${open}/cancel`, {});
  const started = (await call('POST', '/study-now/start', { availableMinutes: 15 })).body;
  assert.deepEqual([started.plan.strategy, started.plan.selected.map((s) => [s.questionVersionId, s.reason]), started.plan.resumedExisting, started.plan.preparation.status],
    ['due-then-new-v2', [[QV, 'new-learning']], false, started.plan.preparation.status]);
  assert.equal(typeof started.plan.recommendationId, 'string');
  assert.deepEqual(started.session.recommendationContext.reason, 'new-learning');
  const sid = started.session.sessionId;
  await call('POST', `/sessions/${sid}/answer`, { requestId: 'sn', position: 0, optionId: 'same-id' }, { origin: 'https://medretica.com', 'sec-fetch-mode': 'cors' });
  await call('POST', `/sessions/${sid}/next`, { position: 0 });
  const outcomes = (await call('GET', '/study-now/outcomes')).body;
  assert.deepEqual([outcomes.causal, outcomes.outcomes.length, outcomes.outcomes[0].attemptedCount, outcomes.outcomes[0].accuracy], [false, 1, 1, 1]);
  const integrity = (await call('GET', '/study-now/integrity')).body;
  assert.deepEqual([integrity.recommendationCount, integrity.completeEvidenceChainCount, integrity.hostedBrowserGateSatisfied, integrity.latestRecommendation.blockers], [1, 1, true, []]);
  assert.deepEqual((await call('GET', '/study-now/integrity?x=1')).body, { error: 'query_not_supported' });
});
