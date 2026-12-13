// ADR-170: study-api routes on the Worker (learner gate, quota, features, answer confidence,
// question list, bookmarks, session loop). The functions behind them are checked against
// Postgres by scripts/d1-study-parity-db-check.js; these tests cover the routes: status codes,
// error codes, response bodies and the follow-up writes after an answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { draftCatalog, ADMIN } from './helpers/d1-content-fixture.js';
import { studyPath } from '../src/server/study-d1-api.js';
import { setup, clock, L, QV } from './helpers/study-route-fixture.js';
import { extractWatermarks, stripWatermarks, watermarkCode } from '../src/domain/content-watermark.js';

test('paths and origins match study-api', async () => {
  assert.equal(studyPath(new URL('https://x/functions/v1/study-api/sessions/abc')), '/sessions/abc');
  assert.equal(studyPath(new URL('https://x/study-api')), '/');
  const { call } = await setup();
  assert.deepEqual([(await call('GET', '/features', undefined, { origin: 'https://evil.example' })).status], [403]);
  const ok = await call('GET', '/features', undefined, { origin: 'https://medretica.com' });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://medretica.com');
  assert.deepEqual((await call('GET', '/nowhere')).body, { error: 'route_not_found' });
  assert.deepEqual((await call('GET', '/features?x=1')).body, { error: 'query_not_supported' });
});

test('a full session: list, start, state, answer (revision, schedule decision), next, summary', async () => {
  const { d1, call } = await setup();
  assert.deepEqual((await call('GET', '/questions')).body.questions.map((q) => q.questionVersionId), [QV]);
  assert.deepEqual((await call('GET', '/questions?filter=wrong')).body, { error: 'invalid_filter' });
  assert.deepEqual((await call('POST', '/sessions', { limit: 0 })).body, { error: 'invalid_integer' });
  assert.deepEqual((await call('POST', '/sessions', { extra: 1 })).body, { error: 'invalid_fields' });
  const started = await call('POST', '/sessions', {});
  assert.equal(started.status, 200);
  const sid = started.body.sessionId;
  assert.deepEqual([started.body.position, started.body.total, started.body.closed, started.body.receipt], [0, 1, false, null]);
  assert.equal(started.body.question.representation, 'original');
  assert.deepEqual(extractWatermarks(started.body.question.stem), [await watermarkCode(L, 'test-salt')], 'per-learner trace mark');
  assert.equal(stripWatermarks(started.body.question.stem), draftCatalog('published').questions[0].stem);
  assert.equal(JSON.stringify(started.body.question).includes('answerOptionId'), false, 'the answer key is not sent before answering');
  assert.deepEqual((await call('GET', '/sessions/not-a-uuid')).body, { error: 'study_read_failed' });
  assert.deepEqual((await call('GET', `/sessions/${crypto.randomUUID()}`)).body, { error: 'session_not_found' });

  clock.at = new Date('2026-11-27T10:00:42.000Z');
  assert.deepEqual((await call('POST', `/sessions/${sid}/answer`, { requestId: 'r1', position: 0, optionId: 'nope' })).body, { error: 'invalid_option' });
  assert.deepEqual((await call('POST', `/sessions/${sid}/answer`, { requestId: 'r1', position: 0, optionId: 'same-id', confidence: 'very' })).body, { error: 'answer_confidence_invalid' });
  const answered = await call('POST', `/sessions/${sid}/answer`, { requestId: 'r1', position: 0, optionId: 'same-id' });
  assert.equal(answered.status, 200);
  assert.deepEqual([answered.body.event.correct, answered.body.event.durationMs, answered.body.catalogVersion, answered.body.presentation.representation], [true, 42000, 10, 'original']);
  assert.deepEqual((await call('POST', `/sessions/${sid}/answer`, { requestId: 'r1', position: 0, optionId: 'same-id' })).body, answered.body, 'retry returns the stored receipt');
  assert.deepEqual((await call('POST', `/sessions/${sid}/answer`, { requestId: 'r2', position: 0, optionId: 'copies' })).body, { error: 'answer_already_recorded' });
  const revision = { ...d1.raw.prepare('SELECT attempts, correct, consecutive_correct, latest_correct, due_at, evidence_last_event_id FROM study_revision_state').get() };
  assert.deepEqual(revision, { attempts: 1, correct: 1, consecutive_correct: 1, latest_correct: 1, due_at: '2026-11-28T10:00:42.000Z', evidence_last_event_id: answered.body.event.eventId });
  const decision = { ...d1.raw.prepare('SELECT role, config_version, proposed_due_at, decision FROM study_schedule_decision_events').get() };
  assert.deepEqual([decision.role, decision.config_version, decision.proposed_due_at], ['authoritative', 'bootstrap-binary-v1@1', '2026-11-28T10:00:42.000Z']);
  assert.deepEqual(JSON.parse(decision.decision), { attempts: 1, correct: 1, incorrect: 0, latestCorrect: true, consecutiveCorrect: 1, projectionVersion: 1, evidenceEventCount: 1 });
  assert.equal(d1.raw.prepare('SELECT count(*) AS n FROM study_recommendation_transport_events').get().n, 0, 'not a Study Now session');

  const state = await call('GET', `/sessions/${sid}`);
  assert.deepEqual([state.body.receipt.event.eventId, state.body.revisionCues, state.body.memoryJudgment], [answered.body.event.eventId, [], null]);
  assert.deepEqual((await call('POST', `/sessions/${sid}/next`, { position: 3 })).body, { error: 'stale_session' });
  const closed = await call('POST', `/sessions/${sid}/next`, { position: 0 });
  assert.deepEqual([closed.body.closed, closed.body.position, closed.body.question], [true, 1, null]);
  const summary = await call('GET', `/sessions/${sid}/summary`);
  assert.equal(summary.status, 200);
  assert.equal(JSON.stringify(summary.body).includes('2026-11-28T10:00:42+00:00'), true, 'the due time is in PostgREST form');
  assert.deepEqual((await call('GET', '/questions?filter=incorrect')).body.questions, []);
});

test('bookmarks, cancel, and a question that is no longer published', async () => {
  const { d1, call } = await setup();
  assert.deepEqual((await call('POST', '/bookmarks', { questionVersionId: 'demo:missing@1', bookmarked: true })).body, { error: 'question_not_available' });
  assert.deepEqual((await call('POST', '/bookmarks', { questionVersionId: QV, bookmarked: 'yes' })).body, { error: 'invalid_bookmark' });
  assert.deepEqual((await call('POST', '/bookmarks', { questionVersionId: QV, bookmarked: true })).body, { questionVersionId: QV, bookmarked: true });
  assert.deepEqual((await call('POST', '/bookmarks', { questionVersionId: QV, bookmarked: true })).status, 200);
  assert.deepEqual((await call('GET', '/questions?filter=bookmarks')).body.questions.length, 1);
  const sid = (await call('POST', '/sessions', { filter: 'bookmarks' })).body.sessionId;
  await call('POST', '/bookmarks', { questionVersionId: QV, bookmarked: false });
  assert.deepEqual((await call('POST', '/sessions', { filter: 'bookmarks' })).body, { error: 'no_published_questions' });
  d1.raw.exec('DROP TRIGGER IF EXISTS catalog_questions_guard_update; PRAGMA ignore_check_constraints = ON;');
  for (const t of d1.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'catalog_questions' AND name NOT LIKE 'mlos_catgen_%'").all()) d1.raw.exec(`DROP TRIGGER "${t.name}"`);
  d1.raw.prepare("UPDATE catalog_questions SET status = 'retired'").run();
  assert.deepEqual((await call('GET', `/sessions/${sid}`)).body.blocked, 'question_no_longer_published');
  assert.deepEqual((await call('POST', `/sessions/${sid}/answer`, { requestId: 'r', position: 0, optionId: 'same-id' })).body, { error: 'question_no_longer_published' });
  assert.deepEqual((await call('POST', `/sessions/${sid}/cancel`, {})).body.closed, true);
  assert.deepEqual((await call('POST', `/sessions/${crypto.randomUUID()}/cancel`, {})).body, { error: 'session_not_found' });
});

test('quota: 429 with Retry-After once the minute limit is used', async () => {
  const { d1, call } = await setup();
  clock.at = new Date('2026-11-27T10:00:30.000Z');
  d1.raw.prepare("INSERT INTO learner_request_counters (learner_id, bucket, window_kind, window_start, allowed_count) VALUES (?, 'question', 'minute', '2026-11-27T10:00:00.000Z', 90)").run(L);
  const r = await call('GET', '/questions');
  assert.deepEqual([r.status, r.body, r.headers.get('retry-after')], [429, { error: 'rate_limited', bucket: 'question', retryAfterSeconds: 30, throttled: false }, '30']);
  assert.equal((await call('GET', '/features')).status, 200, '/features is not counted');
});

test('answer confidence: status, record with the answer, separate post, export', async () => {
  const { d1, call } = await setup();
  d1.raw.prepare("INSERT INTO owner_feature_flags (feature_key, audience, description, mapped_surface) VALUES ('answer_confidence_capture', 'beta', 'Confidence', 'study')").run();
  assert.deepEqual((await call('GET', '/answer-confidence/status')).body.enabled, false);
  const sid = (await call('POST', '/sessions', {})).body.sessionId;
  const off = await call('POST', `/sessions/${sid}/answer`, { requestId: 'c1', position: 0, optionId: 'copies', confidence: 'guess' });
  assert.deepEqual(off.body.answerConfidence, { saved: false, code: 'feature_not_enabled' });
  assert.deepEqual((await call('POST', '/answer-confidence', { sessionId: sid, confidence: 'guess' })).body, { error: 'feature_not_enabled' });
  d1.raw.prepare("INSERT INTO owner_learner_access_state (learner_id, beta_access_until, updated_by) VALUES (?, '2026-12-31T00:00:00.000Z', ?)").run(L, ADMIN);
  assert.deepEqual((await call('GET', '/answer-confidence/status')).body.enabled, true);
  assert.deepEqual((await call('POST', '/answer-confidence', { sessionId: 'x', confidence: 'guess' })).body, { error: 'invalid_session_id' });
  const saved = await call('POST', '/answer-confidence', { sessionId: sid, confidence: 'guess' });
  assert.deepEqual([saved.status, saved.body.confidence, saved.body.scoringAuthority], [200, 'guess', false]);
  assert.deepEqual((await call('POST', '/answer-confidence', { sessionId: sid, confidence: 'certain' })).body, { error: 'conflicting_answer_confidence' });
  const exported = await call('GET', '/answer-confidence/export');
  assert.deepEqual(exported.body.answerConfidence.map((r) => r.confidence), ['guess']);
  assert.deepEqual((await call('GET', '/answer-confidence/export?x=1')).body, { error: 'query_not_supported' });
});

test('answer calibration (ADR-223): computed on read, first try only, disputed keys left out', async () => {
  const { d1, call } = await setup();
  const empty = (await call('GET', '/answer-confidence/calibration')).body;
  assert.deepEqual([empty.contractId, empty.counted, empty.moreNeeded, empty.ready, empty.captureEnabled], ['answer-calibration-v1', 0, 50, false, false]);
  d1.raw.prepare("INSERT INTO owner_feature_flags (feature_key, audience, description, mapped_surface) VALUES ('answer_confidence_capture', 'beta', 'Confidence', 'study')").run();
  d1.raw.prepare("INSERT INTO owner_learner_access_state (learner_id, beta_access_until, updated_by) VALUES (?, '2026-12-31T00:00:00.000Z', ?)").run(L, ADMIN);
  const sid = (await call('POST', '/sessions', {})).body.sessionId;
  const first = await call('POST', `/sessions/${sid}/answer`, { requestId: 'k1', position: 0, optionId: 'copies', confidence: 'certain' });
  assert.equal(first.body.answerConfidence.saved, true);
  const progress = (await call('GET', '/progress')).body;
  const s = (await call('GET', '/answer-confidence/calibration')).body;
  const certain = s.levels.find((l) => l.confidence === 'certain');
  assert.deepEqual([s.counted, s.moreNeeded, s.captureEnabled, certain.answers, certain.correct, certain.shown], [1, 49, true, 1, progress.correct, false]);
  assert.equal(d1.raw.prepare('SELECT count(*) AS n FROM study_answer_confidence_events').get().n, 1, 'reading stores nothing new');
  d1.raw.prepare("INSERT INTO question_key_verification_events (question_version_id, level, actor_kind, evidence) VALUES (?, 'key-disputed', 'admin', 'test')").run(QV);
  const disputed = (await call('GET', '/answer-confidence/calibration')).body;
  assert.deepEqual([disputed.counted, disputed.excluded.keyNotConfirmed], [0, 1]);
  d1.raw.prepare("INSERT INTO question_key_verification_events (question_version_id, level, actor_kind, evidence, recorded_at) VALUES (?, 'verified', 'admin', 'test', '2099-01-01T00:00:00.000Z')").run(QV);
  assert.equal((await call('GET', '/answer-confidence/calibration')).body.counted, 1, 'the latest key decision wins');
  assert.deepEqual((await call('GET', '/answer-confidence/calibration?x=1')).body, { error: 'query_not_supported' });
});

test('Study Now session: recommendation context on the question, transport kind from the browser headers', async () => {
  const { d1, call } = await setup();
  const sid = (await call('POST', '/sessions', {})).body.sessionId;
  d1.raw.prepare("INSERT INTO study_recommendation_events (id, learner_id, session_id, strategy, available_minutes, plan, created_at) VALUES (?, ?, ?, 'due-then-new-v2', 15, ?, '2026-11-27T10:00:00.500Z')")
    .run(crypto.randomUUID(), L, sid, JSON.stringify({ selected: [{ questionVersionId: QV, reason: 'new-learning' }] }));
  assert.deepEqual((await call('GET', `/sessions/${sid}`)).body.recommendationContext,
    { source: 'study-now', reason: 'new-learning', strategy: 'due-then-new-v2', availableMinutes: 15, createdAt: '2026-11-27T10:00:00.5+00:00' });
  const browser = { origin: 'https://medretica.com', 'sec-fetch-mode': 'cors' };
  assert.equal((await call('POST', `/sessions/${sid}/answer`, { requestId: 'sn1', position: 0, optionId: 'same-id' }, browser)).status, 200);
  assert.deepEqual({ ...d1.raw.prepare('SELECT event_kind, transport_kind FROM study_recommendation_transport_events').get() }, { event_kind: 'answer', transport_kind: 'hosted-browser-cors' });
  // A retry does not record a second transport event.
  await call('POST', `/sessions/${sid}/answer`, { requestId: 'sn1', position: 0, optionId: 'same-id' });
  assert.equal(d1.raw.prepare('SELECT count(*) AS n FROM study_recommendation_transport_events').get().n, 1);
});
