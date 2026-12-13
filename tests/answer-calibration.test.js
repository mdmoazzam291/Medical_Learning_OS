// ADR-223: learner calibration is computed on read from first attempts on confirmed-key questions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { answerCalibration, wilsonInterval, calibrationSentence, calibrationProgressSentence, CONFIRMED_KEY_LEVELS,
  MIN_ANSWERS_PER_LEVEL, MIN_ANSWERS_TOTAL } from '../src/domain/answer-calibration.js';

let seq = 0;
const at = (i) => new Date(Date.UTC(2026, 11, 1, 0, 0, i)).toISOString();
const attempt = (over = {}) => {
  seq += 1;
  return { attemptId: `a${String(seq).padStart(4, '0')}`, questionId: `q${seq}`, recordedAt: at(seq), correct: true, confidence: 'certain', keyTrust: 'reviewed', ...over };
};
const many = (n, over = {}) => Array.from({ length: n }, () => attempt(over));
const level = (summary, confidence) => summary.levels.find((l) => l.confidence === confidence);

test('Wilson interval matches the owner example and known values', () => {
  const w = wilsonInterval(14, 20);
  assert.equal(Math.round(w.low * 100), 48);
  assert.equal(Math.round(w.high * 100), 85);
  const all = wilsonInterval(10, 10);
  assert.equal(Math.round(all.high * 1000), 1000);
  assert.equal(Math.round(all.low * 1000), 722);
  const none = wilsonInterval(0, 10);
  assert.equal(Math.round(none.low * 1000), 0);
  assert.equal(Math.round(none.high * 1000), 278);
  const half = wilsonInterval(50, 100);
  assert.ok(Math.abs(half.low + half.high - 1) < 1e-12, 'symmetric around one half');
  for (const bad of [[1, 0], [-1, 5], [6, 5], [1.5, 5], [1, Number.NaN]]) assert.equal(wilsonInterval(...bad), null);
});

test('the owner sentence reads exactly as asked', () => {
  const rows = [...many(14, { correct: true }), ...many(6, { correct: false }), ...many(30, { confidence: 'guess', correct: false })];
  const s = answerCalibration(rows);
  const certain = level(s, 'certain');
  assert.deepEqual([certain.answers, certain.correct, certain.percent, certain.likelyLow, certain.likelyHigh, certain.shown], [20, 14, 70, 48, 85, true]);
  assert.equal(calibrationSentence(certain), 'When you chose Certain, you were right 14 of 20 times (70%; likely 48–85%).');
  assert.equal(calibrationSentence(level(s, 'fairly_sure')), '', 'a level with no answers has no sentence');
});

test('thresholds: a level needs 10 answers; the view needs 50 in total', () => {
  assert.equal(MIN_ANSWERS_PER_LEVEL, 10);
  assert.equal(MIN_ANSWERS_TOTAL, 50);
  const early = answerCalibration([...many(9, { confidence: 'unsure' }), ...many(10, { confidence: 'certain' })]);
  assert.deepEqual([early.counted, early.ready, early.moreNeeded], [19, false, 31]);
  assert.equal(level(early, 'unsure').shown, false);
  assert.equal(level(early, 'certain').shown, true);
  assert.equal(calibrationProgressSentence(early), 'Answer 31 more questions with a confidence choice to see how well your confidence matches your results.');
  const almost = answerCalibration(many(49));
  assert.deepEqual([almost.ready, almost.moreNeeded], [false, 1]);
  assert.equal(calibrationProgressSentence(almost), 'Answer 1 more question with a confidence choice to see how well your confidence matches your results.');
  const ready = answerCalibration(many(50));
  assert.deepEqual([ready.ready, ready.moreNeeded], [true, 0]);
  assert.equal(calibrationProgressSentence(ready), '');
  const empty = answerCalibration([]);
  assert.deepEqual([empty.counted, empty.moreNeeded, empty.levels.map((l) => l.percent)], [0, 50, [null, null, null, null]]);
});

test('first attempts only: later tries at the same question are left out, also across versions', () => {
  const firstTry = attempt({ questionId: 'q-same', correct: false, confidence: 'unsure' });
  const second = attempt({ questionId: 'q-same', correct: true, confidence: 'certain' });
  const s = answerCalibration([second, firstTry]);
  assert.deepEqual([level(s, 'unsure').answers, level(s, 'unsure').correct, level(s, 'certain').answers], [1, 0, 0]);
  assert.equal(s.excluded.laterAttempts, 1);
  // A first try without a confidence choice means the question never counts, even if a later try has one.
  const noChoice = attempt({ questionId: 'q-quiet', confidence: null });
  const laterChoice = attempt({ questionId: 'q-quiet', confidence: 'certain' });
  assert.equal(answerCalibration([noChoice, laterChoice]).counted, 0);
  // Ties on time fall back to the attempt id, so the result does not depend on input order.
  const t = at(9999);
  const x = { attemptId: 'b1', questionId: 'q-tie', recordedAt: t, correct: true, confidence: 'guess', keyTrust: 'reviewed' };
  const y = { attemptId: 'b2', questionId: 'q-tie', recordedAt: t, correct: false, confidence: 'certain', keyTrust: 'reviewed' };
  assert.deepEqual(answerCalibration([y, x]), answerCalibration([x, y]));
  assert.equal(level(answerCalibration([y, x]), 'guess').answers, 1);
});

test('questions whose key is disputed or not confirmed are excluded', () => {
  assert.deepEqual(CONFIRMED_KEY_LEVELS, ['reviewed', 'verified']);
  const rows = [
    attempt({ keyTrust: 'reviewed' }), attempt({ keyTrust: 'verified' }),
    attempt({ keyTrust: 'key-disputed' }), attempt({ keyTrust: 'key-unverified' }), attempt({ keyTrust: 'ai-checked' }), attempt({ keyTrust: 'unknown' }), attempt({ keyTrust: undefined })
  ];
  const s = answerCalibration(rows);
  assert.deepEqual([s.counted, s.excluded.keyNotConfirmed], [2, 5]);
});

test('malformed rows are ignored and the summary never claims authority', () => {
  const s = answerCalibration([attempt({ confidence: 'very_sure' }), attempt({ correct: null }), attempt({ questionId: null }), null, attempt()]);
  assert.equal(s.counted, 1);
  assert.equal(answerCalibration(undefined).counted, 0);
  assert.deepEqual([s.scoringAuthority, s.schedulingAuthority, s.recommendationAuthority, s.firstAttemptsOnly], [false, false, false, true]);
});

test('learner words: how well confidence matches results, never mastery, readiness or rank', async () => {
  const sources = await Promise.all(['../src/domain/answer-calibration.js', '../web/answer-calibration-view.js', '../web/answer-confidence-beta.js']
    .map((p) => readFile(new URL(p, import.meta.url), 'utf8')));
  const view = sources[1];
  assert.match(view, /how well your confidence matches your results/);
  for (const word of [/mastery/i, /readiness/i, /\brank/i]) assert.doesNotMatch(view.replace(/\/\/.*$/gm, ''), word);
  assert.match(sources[2], /Optional\. Used only to show how well your confidence matches your results\. It never changes your score or revision timing\./);
  assert.doesNotMatch(sources[2], /never changes anything/);
});
