// ADR-171: runs the FSRS shadow schedule builder with the real ts-fsrs 5.4.2 (the version
// study-api pins), installed outside the repo as CI does for PGlite. Checks that the replay
// behaves as FSRS should: one rep per rating, a lapse for Again on a card in Review, the due date after the last
// review, a longer interval after Easy than after Hard, and retrievability in (0, 1].
// Run: TS_FSRS_MODULE_URL=file://…/ts-fsrs/dist/index.mjs node scripts/fsrs-shadow-engine-check.js
import assert from 'node:assert/strict';
import { buildFsrsShadowSchedule } from '../src/domain/fsrs-shadow-schedule.js';

const lib = await import(process.env.TS_FSRS_MODULE_URL || 'ts-fsrs');
const at = (d) => `2026-11-${String(d).padStart(2, '0')}T10:00:00.000Z`;
const reviews = [
  { questionVersionId: 'q:easy@1', attemptId: 'a1', reviewedAt: at(1), rating: 4 },
  { questionVersionId: 'q:hard@1', attemptId: 'a2', reviewedAt: at(1), rating: 2 },
  { questionVersionId: 'q:lapse@1', attemptId: 'a3', reviewedAt: at(1), rating: 4 }, // Easy: straight to Review
  { questionVersionId: 'q:lapse@1', attemptId: 'a4', reviewedAt: at(10), rating: 1 },
  { questionVersionId: 'q:lapse@1', attemptId: 'a5', reviewedAt: at(11), rating: 3 },
];
const coverage = ['q:easy@1', 'q:hard@1', 'q:lapse@1'].map((questionVersionId) => ({ questionVersionId, fullyRated: true }));
const out = buildFsrsShadowSchedule({ hasReplayableEvidence: true, ratedQuestionCount: 3, reviews, questionCoverage: coverage }, [], at(20), lib);
const item = Object.fromEntries(out.items.map((i) => [i.questionVersionId, i]));
assert.deepEqual(out.items.map((i) => i.questionVersionId), ['q:easy@1', 'q:hard@1', 'q:lapse@1']);
assert.deepEqual([item['q:lapse@1'].reps, item['q:lapse@1'].lapses, item['q:easy@1'].lapses], [3, 1, 0]);
for (const i of out.items) {
  const last = Math.max(...reviews.filter((r) => r.questionVersionId === i.questionVersionId).map((r) => Date.parse(r.reviewedAt)));
  assert.ok(Date.parse(i.fsrsDueAt) > last, `${i.questionVersionId}: due after the last review`);
  assert.ok(i.retrievabilityNow > 0 && i.retrievabilityNow <= 1, `${i.questionVersionId}: retrievability`);
  assert.ok(Number.isFinite(i.stability) && Number.isFinite(i.difficulty));
}
assert.ok(Date.parse(item['q:easy@1'].fsrsDueAt) > Date.parse(item['q:hard@1'].fsrsDueAt), 'Easy schedules later than Hard');
console.log(`fsrs shadow engine check: ${out.items.length} items replayed with ts-fsrs`, JSON.stringify(out.items.map((i) => [i.questionVersionId, i.fsrsDueAt, i.scheduledDays])));
