// ADR-173: exam simulator and Exam DNA routes on the Worker, with study-api's shared exam runtime
// and GT autopsy. The database functions are checked against Postgres by
// scripts/d1-exam-parity-db-check.js; these tests cover the run flow through the routes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, clock, QV } from './helpers/study-route-fixture.js';
import { pgJsonbText, sha256Hex } from '../src/domain/pg-jsonb.js';

const RULE = { examId: 'mini', ruleSetId: 'mini:one@1', version: 1, verification: { status: 'verified' }, caveats: ['test'],
  rules: { totalQuestions: 1, totalDurationSeconds: 60, sections: [{ sectionId: 'A', label: 'A', questionCount: 1, durationSeconds: 60 }],
    scoring: { correct: 4, incorrect: -1, unanswered: 0, markedForReviewScored: true } } };
async function examFixture(extra) {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const f = await setup({ extra });
  f.d1.raw.prepare("INSERT INTO exam_rule_sets (rule_set_id, exam_id, version, verification_status, total_questions, total_duration_seconds, rule_set, rule_set_sha256, source_repo_path) VALUES ('mini:one@1', 'mini', 1, 'verified', 1, 60, ?, ?, 'test')")
    .run(pgJsonbText(RULE), await sha256Hex(pgJsonbText(RULE)));
  return f;
}

test('readiness, start, answer with revisions, clock completion, receipt and autopsy', async () => {
  const { call } = await examFixture();
  assert.deepEqual((await call('GET', '/exam-simulator/readiness')).body, { error: 'exam_rule_set_required' });
  assert.deepEqual((await call('GET', '/exam-simulator/readiness?ruleSetId=missing@1')).body, { error: 'exam_rule_set_not_available' });
  const ready = (await call('GET', '/exam-simulator/readiness?ruleSetId=mini:one@1')).body;
  assert.deepEqual([ready.ready, ready.eligibleUniqueQuestions, ready.generatedAt], [true, 1, '2026-11-27T10:00:00.000Z']);
  assert.deepEqual((await call('GET', '/exam-simulator/runs/current')).body, { contractId: 'exam-run-view-v1', run: null });
  const started = (await call('POST', '/exam-simulator/runs', { ruleSetId: 'mini:one@1' })).body;
  assert.deepEqual([started.status, started.revision, started.resumedExisting, started.currentSection.questions.map((q) => q.questionVersionId)], ['in_progress', 0, false, [QV]]);
  assert.equal(JSON.stringify(started).includes('answerOptionId'), false, 'no answer key in the run view');
  assert.deepEqual((await call('POST', '/exam-simulator/runs', { ruleSetId: 'mini:one@1' })).body.resumedExisting, true);
  const runId = started.runId;
  assert.deepEqual((await call('POST', `/exam-simulator/runs/${runId}/answer`, { requestId: 'a1', expectedRevision: 0, questionVersionId: QV, optionId: 'nope' })).body, { error: 'invalid_option' });
  clock.at = new Date('2026-11-27T10:00:20.000Z');
  const answered = (await call('POST', `/exam-simulator/runs/${runId}/answer`, { requestId: 'a1', expectedRevision: 0, questionVersionId: QV, optionId: 'same-id' })).body;
  assert.deepEqual([answered.revision, answered.currentSection.responses[QV].optionId], [1, 'same-id']);
  assert.equal((await call('POST', `/exam-simulator/runs/${runId}/answer`, { requestId: 'a1', expectedRevision: 0, questionVersionId: QV, optionId: 'same-id' })).body.idempotent, true);
  assert.deepEqual((await call('POST', `/exam-simulator/runs/${runId}/answer`, { requestId: 'a1', expectedRevision: 0, questionVersionId: QV, optionId: 'copies' })).body, { error: 'exam_request_key_collision' });
  const stale = await call('POST', `/exam-simulator/runs/${runId}/review`, { requestId: 'r1', expectedRevision: 0, questionVersionId: QV, markedForReview: true });
  assert.deepEqual([stale.status, stale.body.error], [409, 'exam_revision_conflict']);
  assert.deepEqual((await call('GET', `/exam-simulator/runs/${runId}/autopsy`)).body.error, 'gt_autopsy_requires_completed_run');
  // The section time runs out: the next read completes and scores the run.
  clock.at = new Date('2026-11-27T10:02:00.000Z');
  const done = (await call('GET', `/exam-simulator/runs/${runId}`)).body;
  assert.deepEqual([done.status, done.receipt.contractId, done.receipt.runId], ['completed', 'exam-completion-v1', runId]);
  const autopsy = await call('GET', `/exam-simulator/runs/${runId}/autopsy`);
  assert.equal(autopsy.status, 200);
  const late = await call('POST', `/exam-simulator/runs/${runId}/answer`, { requestId: 'a2', expectedRevision: 2, questionVersionId: QV, optionId: 'copies' });
  assert.deepEqual([late.status, late.body.error], [409, 'exam_run_completed']);
  const history = (await call('GET', '/exam-simulator/history')).body;
  assert.deepEqual(history.runs.map((r) => [r.runId, r.status, r.testingOnly]), [[runId, 'completed', false]]);
  assert.deepEqual((await call('GET', '/exam-simulator/runs/not-a-uuid')).body, { error: 'exam_run_read_failed' });
});

test('cancel a run; internal test runs need the tester flag', async () => {
  const { call } = await examFixture();
  const run = (await call('POST', '/exam-simulator/runs', { ruleSetId: 'mini:one@1' })).body;
  assert.deepEqual((await call('POST', `/exam-simulator/runs/${run.runId}/cancel`, { requestId: 'c1', expectedRevision: 5 })).body.error, 'exam_revision_conflict');
  const cancelled = (await call('POST', `/exam-simulator/runs/${run.runId}/cancel`, { requestId: 'c1', expectedRevision: 0 })).body;
  assert.deepEqual([cancelled.status, cancelled.revision], ['cancelled', 1]);
  assert.equal((await call('POST', `/exam-simulator/runs/${run.runId}/cancel`, { requestId: 'c1', expectedRevision: 0 })).body.idempotent, true);
  assert.deepEqual((await call('POST', `/exam-simulator/runs/${run.runId}/cancel`, { requestId: 'c2', expectedRevision: 1 })).body.error, 'exam_run_cancelled');
  assert.deepEqual((await call('POST', '/exam-simulator/test-runs', { ruleSetId: 'mini:one@1' })).body, { error: 'internal_exam_test_forbidden' });
  assert.deepEqual((await call('GET', '/exam-simulator/test-readiness?ruleSetId=mini:one@1')).body, { error: 'internal_exam_test_forbidden' });
  const dna = (await call('GET', '/exam-dna')).body;
  assert.deepEqual([dna.contractId, dna.uncertainty.reasons, dna.examFilter], ['exam-dna-observation-v2', ['no-pyq-evidence'], null]);
});

test('an internal tester gets a test run that ordinary runs cannot replace', async () => {
  const { call } = await examFixture({ authenticate: async () => ({ userId: '22222222-2222-4222-8222-222222222222', internalExamTester: true }) });
  const readiness = (await call('GET', '/exam-simulator/test-readiness?ruleSetId=mini:one@1')).body;
  assert.deepEqual([readiness.ready, readiness.testingOnly, readiness.humanPublishedUniqueQuestions], [true, true, 1]);
  const run = (await call('POST', '/exam-simulator/test-runs', { ruleSetId: 'mini:one@1' })).body;
  assert.deepEqual([run.assembly.testingOnly, run.caveats.at(-1).startsWith('Internal engineering test content')], [true, true]);
  assert.deepEqual((await call('POST', '/exam-simulator/runs', { ruleSetId: 'mini:one@1' })).body, { error: 'exam_internal_test_run_already_open' });
});
