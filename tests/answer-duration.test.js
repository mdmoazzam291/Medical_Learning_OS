// Time on a question is capped so a question left open cannot write hours into the attempt ledger.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answerDurationMs, MAX_ANSWER_DURATION_MS } from '../src/server/study-d1-api.js';

test('answer duration is non-negative, capped at an hour, and 0 without a start time', () => {
  assert.equal(MAX_ANSWER_DURATION_MS, 3_600_000);
  assert.equal(answerDurationMs(10_000, 4_000), 6_000);
  assert.equal(answerDurationMs(4_000, 10_000), 0);
  assert.equal(answerDurationMs(10 * 3_600_000, 0), 3_600_000);
  assert.equal(answerDurationMs(10_000, Number.NaN), 0);
});
