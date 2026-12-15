// ADR-169: study sessions, answers, the request quota and feature entitlements on D1.
// Function parity with Postgres is checked by scripts/d1-study-parity-db-check.js (PGlite, full
// migration chain); these tests cover what that check cannot pin down: fixed clocks (quota
// windows, the Asia/Kolkata day, retry times), lost races and the re-plan, and the trust stamp
// recording "unknown" instead of blocking the answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentFixture, QV } from './helpers/d1-content-fixture.js';
import { startSession, recordAttempt, advanceSession, cancelSession, requestQuota, featureEntitlements, featureAllowed, jsonbEqual, StudyError } from '../src/adapters/d1-study.js';
import { PgNumber } from '../src/domain/pg-jsonb.js';

const L = '22222222-2222-4222-8222-222222222222';
const S1 = 'aaaaaaaa-0000-4000-8000-000000000001'; const S2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const started = '2026-11-27T10:00:00.000Z';
function answerFor(session, position, option = 'same-id', requestKey = `r-${position}-${option}`) {
  const event = { schemaVersion: 1, type: 'question.answered', eventId: crypto.randomUUID(), learnerId: L, questionVersionId: QV, conceptId: 'c', occurredAt: started, correct: true, durationMs: 1 };
  return { learner: L, session, requestKey, position, option, event, receipt: { event, selectedOptionId: option, catalogVersion: 0 } };
}
async function fixture() {
  const d1 = await contentFixture();
  const version = d1.raw.prepare('SELECT version FROM catalog_meta WHERE id = 1').get().version;
  return { d1, answer: (...a) => { const i = answerFor(...a); i.receipt.catalogVersion = version; return i; } };
}
// Runs `competitor` once, just before the first batch commits (another request winning the race).
function raceOnce(d1, competitor) {
  let done = false;
  return { ...d1, prepare: (sql) => d1.prepare(sql), async batch(statements) { if (!done) { done = true; competitor(); } return d1.batch(statements); } };
}

test('a session runs start → answer → next to closed; retries are idempotent', async () => {
  const { d1, answer } = await fixture();
  assert.deepEqual(await startSession(d1, { learner: L, id: S1, ids: [QV], started }), { id: S1 });
  assert.deepEqual(await startSession(d1, { learner: L, id: S2, ids: [QV], started }), { id: S1 }); // the open one
  assert.deepEqual(await advanceSession(d1, { learner: L, session: S1, position: 0, started }), { error: 'answer_required' });
  const input = answer(S1, 0);
  const { receipt } = await recordAttempt(d1, input);
  assert.deepEqual(receipt.presentation, { representation: 'original', sourceQuestionId: 'demo:concept-identity', sourceQuestionVersionId: QV });
  assert.deepEqual(receipt.revisionCues, []);
  assert.deepEqual(await recordAttempt(d1, input), { receipt });
  assert.deepEqual(await recordAttempt(d1, { ...input, option: 'copies' }), { error: 'conflicting_retry' });
  assert.deepEqual(await advanceSession(d1, { learner: L, session: S1, position: 0, started }), { id: S1 });
  assert.equal(d1.raw.prepare('SELECT closed FROM study_sessions WHERE id = ?').get(S1).closed, 1);
  assert.deepEqual(await cancelSession(d1, { learner: L, session: S2 }), { error: 'session_not_found' });
  assert.deepEqual(d1.raw.prepare('SELECT trust_level, basis FROM study_attempt_trust').all().map((r) => ({ ...r })), [{ trust_level: 'reviewed', basis: 'full-question-review' }]);
});

test('a lost race re-plans from fresh state instead of failing', async () => {
  const { d1, answer } = await fixture();
  // Another tab opened a session between the lookup and the insert: that session is returned.
  const raced = raceOnce(d1, () => d1.raw.prepare("INSERT INTO study_sessions (id, learner_id, question_version_ids, question_started_at) VALUES (?, ?, ?, ?)").run(S2, L, `["${QV}"]`, started));
  assert.deepEqual(await startSession(raced, { learner: L, id: S1, ids: [QV], started }), { id: S2 });
  // The same answer sent twice at once: the second sees the first and returns its receipt.
  const input = answer(S2, 0);
  const sameRequest = raceOnce(d1, () => d1.raw.prepare('INSERT INTO study_attempts (id, learner_id, request_key, session_id, position, option_id, event, receipt) VALUES (?, ?, ?, ?, 0, ?, ?, ?)')
    .run(crypto.randomUUID(), L, input.requestKey, S2, input.option, JSON.stringify(input.event), '{"storedFirst": true}'));
  assert.deepEqual(await recordAttempt(sameRequest, input), { receipt: { storedFirst: true } });
  // A different answer committed first: the slot is taken.
  await cancelSession(d1, { learner: L, session: S2 });
  await startSession(d1, { learner: L, id: S1, ids: [QV], started });
  const mine = answer(S1, 0, 'copies', 'mine'); const theirs = answer(S1, 0, 'same-id', 'theirs');
  const racedAnswer = raceOnce(d1, () => d1.raw.prepare('INSERT INTO study_attempts (id, learner_id, request_key, session_id, position, option_id, event, receipt) VALUES (?, ?, ?, ?, 0, ?, ?, ?)')
    .run(theirs.event.eventId, L, 'theirs', S1, 'same-id', JSON.stringify(theirs.event), JSON.stringify(theirs.receipt)));
  assert.deepEqual(await recordAttempt(racedAnswer, mine), { error: 'answer_already_recorded' });
});

test('the trust stamp records unknown instead of blocking; a bad trigger input fails the whole answer', async () => {
  const { d1, answer } = await fixture();
  await startSession(d1, { learner: L, id: S1, ids: [QV, QV], started });
  d1.raw.prepare("INSERT INTO content_library_question_metadata (question_id, origins, classification) VALUES ('demo:concept-identity', '{\"kind\": \"platform\"}', '{}')").run();
  await recordAttempt(d1, answer(S1, 0));
  assert.deepEqual({ ...d1.raw.prepare('SELECT trust_level, basis FROM study_attempt_trust').get() }, { trust_level: 'unknown', basis: 'error:cannot extract elements from an object' });
  await advanceSession(d1, { learner: L, session: S1, position: 0, started });
  d1.raw.prepare(`UPDATE content_library_question_metadata SET intelligence = '{"sourceQuestionVersionId": "${QV}", "derivatives": {"bad": 1}}'`).run();
  await assert.rejects(recordAttempt(d1, answer(S1, 1)), (e) => e instanceof StudyError && e.code === 'study_write_failed');
  assert.equal(d1.raw.prepare('SELECT count(*) AS n FROM study_attempts').get().n, 1);
});

test('request quota: minute and Asia/Kolkata day windows, retry times, throttle and cleanup', async () => {
  const { d1 } = await fixture();
  const now = new Date('2026-11-27T18:29:37.400Z'); // 23:59:37.4 in India
  assert.deepEqual(await requestQuota(d1, { user: L, bucket: 'question', now, random: () => 1 }), { allowed: true, bucket: 'question', throttled: false });
  assert.deepEqual(d1.raw.prepare('SELECT window_kind, window_start, allowed_count FROM learner_request_counters ORDER BY window_kind').all().map((r) => ({ ...r })),
    [{ window_kind: 'day', window_start: '2026-11-26T18:30:00.000Z', allowed_count: 1 }, { window_kind: 'minute', window_start: '2026-11-27T18:29:00.000Z', allowed_count: 1 }]);
  // Minute limit 90 reached: retry after the rest of the minute (60 - 37).
  d1.raw.prepare("UPDATE learner_request_counters SET allowed_count = 90 WHERE window_kind = 'minute'").run();
  assert.deepEqual(await requestQuota(d1, { user: L, bucket: 'question', now }), { allowed: false, bucket: 'question', throttled: false, retryAfterSeconds: 23 });
  assert.equal(d1.raw.prepare("SELECT denied_count FROM learner_request_counters WHERE window_kind = 'day'").get().denied_count, 1);
  // Day limit reached: at least 60 seconds even 22.6 s before Indian midnight.
  d1.raw.prepare("UPDATE learner_request_counters SET allowed_count = 3000 WHERE window_kind = 'day'").run();
  assert.equal((await requestQuota(d1, { user: L, bucket: 'question', now })).retryAfterSeconds, 60);
  // At Indian midnight a new day window starts.
  const midnight = new Date('2026-11-27T18:30:00.000Z');
  assert.equal((await requestQuota(d1, { user: L, bucket: 'question', now: midnight, random: () => 1 })).allowed, true);
  // A throttle divides both limits (60 / 45 -> 1 per minute for the library bucket).
  d1.raw.prepare("INSERT INTO learner_throttles (learner_id, limit_factor, throttled_until, reason, set_by) VALUES (?, 45, '2026-11-28T00:00:00.000Z', 'Throttle for the test', ?)").run(L, L);
  assert.deepEqual(await requestQuota(d1, { user: L, bucket: 'library', now: midnight, random: () => 1 }), { allowed: true, bucket: 'library', throttled: true });
  assert.equal((await requestQuota(d1, { user: L, bucket: 'library', now: midnight })).allowed, false);
  // 2% of allowed calls delete this learner's minute rows older than a day.
  d1.raw.prepare("INSERT INTO learner_request_counters (learner_id, bucket, window_kind, window_start, allowed_count) VALUES (?, 'question', 'minute', '2026-11-20T00:00:00.000Z', 3), ('33333333-3333-4333-8333-333333333333', 'question', 'minute', '2026-11-20T00:00:00.000Z', 3)").run(L);
  await requestQuota(d1, { user: L, bucket: 'question', now: new Date('2026-11-27T18:31:00.000Z'), random: () => 0.01 });
  assert.deepEqual(d1.raw.prepare("SELECT learner_id FROM learner_request_counters WHERE window_start = '2026-11-20T00:00:00.000Z'").all().map((r) => r.learner_id), ['33333333-3333-4333-8333-333333333333']);
  await assert.rejects(requestQuota(d1, { user: L, bucket: 'exam', now }), (e) => e.code === 'study_write_failed');
});

test('feature entitlements: all, beta (beta access or owner preview) and off', async () => {
  const { d1 } = await fixture();
  d1.raw.prepare("INSERT INTO owner_feature_flags (feature_key, audience, description, mapped_surface) VALUES ('open_one', 'all', 'a', 'x'), ('beta_one', 'beta', 'b', 'y'), ('off_one', 'off', 'c', 'z')").run();
  const now = new Date('2026-11-27T10:00:00.000Z');
  const e = await featureEntitlements(d1, { user: L, now });
  assert.deepEqual([e.contractId, e.betaActive, e.ownerPreview, Object.keys(e.features)], ['learner-feature-entitlements-v1', false, false, ['off_one', 'beta_one', 'open_one']]);
  assert.deepEqual(await Promise.all(['open_one', 'beta_one', 'off_one', 'none'].map((feature) => featureAllowed(d1, { user: L, feature, now }))), [true, false, false, false]);
  d1.raw.prepare("INSERT INTO owner_learner_access_state (learner_id, beta_access_until, updated_by) VALUES (?, '2026-11-28T00:00:00.000Z', ?)").run(L, L);
  assert.equal(await featureAllowed(d1, { user: L, feature: 'beta_one', now }), true);
  assert.equal(await featureAllowed(d1, { user: L, feature: 'beta_one', now: new Date('2026-11-29T00:00:00.000Z') }), false);
});

test('jsonb equality compares numbers numerically and objects by key set', () => {
  assert.equal(jsonbEqual({ a: 1, b: [new PgNumber('2.50')] }, { b: [new PgNumber('2.5')], a: new PgNumber('1.0') }), true);
  assert.equal(jsonbEqual({ a: 1 }, { a: 1, b: null }), false);
  assert.equal(jsonbEqual([1, 2], [2, 1]), false);
  assert.equal(jsonbEqual('1', 1), false);
});

test('resuming an open session restarts the current question timer', async () => {
  const { d1 } = await fixture();
  await startSession(d1, { learner: L, id: S1, ids: [QV], started });
  const later = '2026-11-27T15:00:00.000Z';
  assert.deepEqual(await startSession(d1, { learner: L, id: S2, ids: [QV], started: later }), { id: S1 });
  assert.equal(d1.raw.prepare('SELECT question_started_at FROM study_sessions WHERE id = ?').get(S1).question_started_at, later);
});
