// ADR-171: the FSRS shadow schedule builder with the FSRS library passed in. A stand-in engine
// checks grouping, order and the fields; scripts/fsrs-shadow-engine-check.js runs ts-fsrs 5.4.2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFsrsShadowSchedule, FSRS_SHADOW_ENGINE, FsrsShadowError } from '../src/domain/fsrs-shadow-schedule.js';

const seen = [];
const lib = {
  Rating: { Again: 1, Hard: 2, Good: 3, Easy: 4 },
  createEmptyCard: (at) => ({ due: at, stability: 0, difficulty: 0, scheduled_days: 0, reps: 0, lapses: 0, state: 0 }),
  fsrs: (options) => { seen.push(options); return {
    next: (card, at, rating) => ({ card: { ...card, due: new Date(at.getTime() + rating * 86400000), reps: card.reps + 1, lapses: card.lapses + (rating === 1 ? 1 : 0), stability: rating, state: 2 } }),
    get_retrievability: () => 0.9 }; },
};
const evidence = (reviews, coverage) => ({ hasReplayableEvidence: true, ratedQuestionCount: coverage.length, reviews, questionCoverage: coverage });

test('replays fully rated questions in time order and skips the rest', () => {
  const reviews = [
    { questionVersionId: 'q:b@1', attemptId: 'a2', reviewedAt: '2026-11-27T10:00:00.000Z', rating: 3 },
    { questionVersionId: 'q:a@1', attemptId: 'a3', reviewedAt: '2026-11-28T10:00:00.000Z', rating: 1 },
    { questionVersionId: 'q:a@1', attemptId: 'a1', reviewedAt: '2026-11-26T10:00:00.000Z', rating: 4 },
    { questionVersionId: 'q:c@1', attemptId: 'a4', reviewedAt: '2026-11-26T10:00:00.000Z', rating: 2 },
  ];
  const coverage = [{ questionVersionId: 'q:a@1', fullyRated: true }, { questionVersionId: 'q:b@1', fullyRated: true }, { questionVersionId: 'q:c@1', fullyRated: false }];
  const out = buildFsrsShadowSchedule(evidence(reviews, coverage), [{ question_version_id: 'q:a@1', due_at: '2026-11-28T10:00:00+00:00' }], '2026-11-29T00:00:00.000Z', lib);
  assert.deepEqual(seen.at(-1), { request_retention: 0.9, maximum_interval: 36500, enable_fuzz: false, enable_short_term: true });
  assert.deepEqual([out.engine, out.itemCount, out.skippedIncompleteQuestionCount], [FSRS_SHADOW_ENGINE, 2, 1]);
  assert.deepEqual(out.items.map((i) => [i.questionVersionId, i.ratedReviewCount, i.reps, i.lapses, i.fsrsDueAt]), [
    ['q:a@1', 2, 2, 1, '2026-11-29T10:00:00.000Z'], ['q:b@1', 1, 1, 0, '2026-11-30T10:00:00.000Z']]);
  assert.deepEqual([out.items[0].liveDueAt, out.items[0].dueDeltaMs, out.items[1].dueDeltaMs], ['2026-11-28T10:00:00+00:00', 86400000, null]);
});

test('no ratings gives no schedule; a bad rating or review is an error', () => {
  assert.equal(buildFsrsShadowSchedule({ hasReplayableEvidence: false, reviews: [] }, [], '2026-11-29T00:00:00.000Z', lib), null);
  const cov = [{ questionVersionId: 'q:a@1', fullyRated: true }];
  assert.throws(() => buildFsrsShadowSchedule(evidence([{ questionVersionId: 'q:a@1', reviewedAt: '2026-11-26T10:00:00.000Z', rating: 7 }], cov), [], '2026-11-29T00:00:00.000Z', lib), (e) => e instanceof FsrsShadowError && e.code === 'invalid_fsrs_shadow_rating');
  assert.throws(() => buildFsrsShadowSchedule(evidence([{ questionVersionId: '', rating: 3 }], cov), [], '2026-11-29T00:00:00.000Z', lib), (e) => e.code === 'invalid_fsrs_shadow_review');
});
