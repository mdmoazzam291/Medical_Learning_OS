// ADR-252: can't judge, withdraw/extend/reassign, structured source, level, away-until, time on question, explanation
// rating (migration 0020). Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, R1, R2 } from './helpers/recalled-review-setup.js';

async function twoReviewers() {
  const t = await setup();
  const r1 = t.as(R1), r2 = t.as(R2);
  await t.owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A' });
  await t.owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, displayName: 'Dr B' });
  await r1('POST', '/reviewer/agree', { consentName: false, consentCertificate: true });
  await r2('POST', '/reviewer/agree', { consentName: false, consentCertificate: true });
  return { ...t, r1, r2 };
}

test("ADR-252: can't judge sends the question back; the next assign gives it to someone else", async () => {
  const { owner, r1, r2, v: [v1] } = await twoReviewers();
  await owner('POST', '/nmc-preview/recalled-questions/assign-review', {});
  const mine = (await r1('GET', '/reviewer/queue')).body.items.find((i) => i.questionVersionId === v1);
  const cj = await r1('POST', '/reviewer/cant-judge', { assignmentId: mine.assignmentId, note: 'Outside my knowledge' });
  assert.equal(cj.status, 200);
  assert.equal((await r1('POST', '/reviewer/cant-judge', { assignmentId: mine.assignmentId })).body.alreadySaved, true, 'repeat is safe');
  assert.equal((await r1('POST', '/reviewer/answer', { assignmentId: mine.assignmentId, optionId: 'a', confidence: 3 })).body.error, 'recalled_review_closed');
  assert.equal((await r1('GET', '/reviewer/queue')).body.items.some((i) => i.questionVersionId === v1), false);
  const tray = (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  const x = tray.needsYou.find((q) => q.questionVersionId === v1);
  assert.deepEqual([x.review.reviews[0].state, x.review.reviews[0].comment, x.review.reviewed], ['cant_judge', 'Outside my knowledge', false]);
  const again = (await owner('POST', '/nmc-preview/recalled-questions/assign-review', {})).body;
  assert.deepEqual([again.questions, again.perReviewer.find((p) => p.userId === R2).assigned], [1, 1]);
  assert.ok((await r2('GET', '/reviewer/queue')).body.items.some((i) => i.questionVersionId === v1));
});

test('ADR-252: the owner extends, withdraws and reassigns open assignments', async () => {
  const { owner, clock, r1, r2, v: [v1] } = await twoReviewers();
  await owner('POST', '/nmc-preview/recalled-questions/assign-review', { dueDays: 1 });
  const mine = (await r1('GET', '/reviewer/queue')).body.items.find((i) => i.questionVersionId === v1);
  const change = (body) => owner('POST', '/nmc-preview/recalled-questions/assignment', body);
  assert.equal((await change({ assignmentId: mine.assignmentId, action: 'extend' })).status, 400, 'extend needs days');
  const ext = await change({ assignmentId: mine.assignmentId, action: 'extend', dueDays: 5 });
  assert.equal(ext.status, 200);
  clock.at = new Date(clock.at.getTime() + 2 * 86400000);
  const ov = (await owner('GET', '/nmc-preview/recalled-reviewers')).body.overview.overdue;
  assert.equal(ov.some((x) => x.questionVersionId === v1), false, 'the extended due date counts');
  assert.equal((await r1('GET', '/reviewer/queue')).body.items.find((i) => i.questionVersionId === v1).dueAt, ext.body.dueAt);

  assert.equal((await change({ assignmentId: mine.assignmentId, action: 'reassign', dueDays: 3, toUserId: R1 })).body.error, 'recalled_assignment_same_reviewer');
  const re = await change({ assignmentId: mine.assignmentId, action: 'reassign', dueDays: 3, toUserId: R2, note: 'Dr A is busy' });
  assert.equal(re.status, 200, JSON.stringify(re.body));
  assert.equal((await r1('GET', '/reviewer/queue')).body.items.some((i) => i.questionVersionId === v1), false);
  const theirs = (await r2('GET', '/reviewer/queue')).body.items.find((i) => i.questionVersionId === v1);
  assert.ok(theirs);
  assert.equal((await change({ assignmentId: mine.assignmentId, action: 'withdraw' })).body.error, 'recalled_assignment_not_open');
  await r2('POST', '/reviewer/answer', { assignmentId: theirs.assignmentId, optionId: 'a', confidence: 3 });
  assert.equal((await change({ assignmentId: theirs.assignmentId, action: 'withdraw' })).body.error, 'recalled_assignment_not_open', 'answered work is not changed');
  const sum = (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  const all = [...sum.ready, ...sum.needsYou, ...sum.notChecked].find((q) => q.questionVersionId === v1);
  assert.deepEqual(all.review.reviews.map((r) => [r.reviewer, r.state]), [['Dr B', 'agrees']], 'withdrawn work is left out');
});

test('ADR-252: structured source, explanation rating, level, away-until and time on question', async () => {
  const { owner, clock, r1, r2, v: [v1, v2, v3] } = await twoReviewers();
  await owner('POST', '/nmc-preview/recalled-questions/assign-review', {});
  const q = (await r1('GET', '/reviewer/queue')).body.items;
  const first = q[0];
  clock.at = new Date(clock.at.getTime() + 40000);
  await r1('POST', '/reviewer/answer', { assignmentId: first.assignmentId, optionId: 'b', confidence: 3 });
  assert.equal((await r1('POST', '/reviewer/verdict', { assignmentId: first.assignmentId, verdict: 'key_wrong', sourceParts: { work: 'Miller', edition: '9e', locator: 'p 410' }, source: 'x' })).status, 400, 'parts or text, not both');
  assert.equal((await r1('POST', '/reviewer/verdict', { assignmentId: first.assignmentId, verdict: 'key_wrong', sourceParts: { work: 'M' } })).status, 400);
  const v = await r1('POST', '/reviewer/verdict', { assignmentId: first.assignmentId, verdict: 'key_wrong', sourceParts: { work: "Miller's Anesthesia", edition: '9e', locator: 'p 410' } });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  const tray = (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.equal([...tray.needsYou].find((x) => x.questionVersionId === first.questionVersionId).review.reviews.find((r) => r.reviewer === 'Dr A').source, "Miller's Anesthesia, 9e, p 410");

  assert.equal((await r1('POST', '/reviewer/rate', { assignmentId: q[1].assignmentId, rating: 'clear' })).body.error, 'recalled_review_answer_first');
  assert.equal((await r1('POST', '/reviewer/rate', { assignmentId: first.assignmentId, rating: 'unclear', issues: ['confusing'] })).body.rating, 'unclear');
  assert.equal((await r1('POST', '/reviewer/rate', { assignmentId: first.assignmentId, rating: 'clear' })).body.rating, 'unclear', 'a saved rating never changes');

  let list = (await owner('GET', '/nmc-preview/recalled-reviewers')).body.reviewers;
  const a = list.find((x) => x.userId === R1);
  assert.deepEqual([a.medianSecondsToAnswer, a.fastAnswers, a.unclearExplanations], [40, 0, 1]);

  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, level: 'L5' })).status, 400);
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, level: 'L2' })).body.level, 'L2');
  assert.equal((await r2('POST', '/reviewer/away', { awayUntil: '2026-12-01' })).status, 400, 'a past date is refused');
  assert.equal((await r2('POST', '/reviewer/away', { awayUntil: '2026-12-31' })).body.awayUntil, '2026-12-31');
  list = (await owner('GET', '/nmc-preview/recalled-reviewers')).body.reviewers;
  assert.equal(list.find((x) => x.userId === R2).awayUntil, '2026-12-31');
  const edit = await owner('POST', '/nmc-preview/recalled-questions/edit', { questionId: v2.split('@')[0], baseVersion: 1, reason: 'Fix stem wording', changes: { stem: 'Synthetic stem, edited?' } });
  assert.equal(edit.status, 200);
  const pre = (await owner('POST', '/nmc-preview/recalled-questions/assign-review', { preview: true })).body;
  assert.deepEqual(pre.perReviewer.map((p) => p.userId), [R1], 'an away reviewer gets nothing new');
  assert.equal((await r2('POST', '/reviewer/away', { awayUntil: null })).body.awayUntil, null);
  assert.ok(v1 && v3);
});

test('ADR-253: an unclear explanation needs a reason; the owner sees it with the result', async () => {
  const { owner, r1, r2 } = await twoReviewers();
  await owner('POST', '/nmc-preview/recalled-questions/assign-review', {});
  const [a, b] = (await r1('GET', '/reviewer/queue')).body.items;
  await r1('POST', '/reviewer/answer', { assignmentId: a.assignmentId, optionId: 'a', confidence: 3 });
  await r1('POST', '/reviewer/answer', { assignmentId: b.assignmentId, optionId: 'a', confidence: 3 });
  const rate = (body) => r1('POST', '/reviewer/rate', { assignmentId: a.assignmentId, ...body });
  assert.equal((await rate({ rating: 'unclear' })).body.error, 'recalled_review_explanation_reason_required');
  assert.equal((await rate({ rating: 'unclear', issues: ['nonsense'] })).status, 400);
  assert.equal((await rate({ rating: 'clear', note: 'x y z' })).status, 400, 'a clear rating carries no reason');
  const ok = await rate({ rating: 'unclear', issues: ['why_not_others'], note: 'Option C is not discussed <b>' });
  assert.deepEqual([ok.status, ok.body.issues, ok.body.note], [200, ['why_not_others'], 'Option C is not discussed <b>']);
  assert.equal((await r1('POST', '/reviewer/rate', { assignmentId: b.assignmentId, rating: 'unclear', note: 'Missing the dose' })).status, 200, 'a note alone is enough');
  const tray = (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  const all = [...tray.ready, ...tray.needsYou, ...tray.notChecked];
  const r = all.find((x) => x.questionVersionId === a.questionVersionId).review.reviews.find((x) => x.reviewer === 'Dr A');
  assert.deepEqual([r.explanation, r.explanationIssues, r.explanationNote], ['unclear', ['why_not_others'], 'Option C is not discussed <b>']);
  const { reviewMarkup } = await import('../web/recalled-question-pilot.js');
  const html = reviewMarkup({ reviews: [r] });
  assert.match(html, /explanation unclear: why the other options are wrong is not explained; “Option C is not discussed &lt;b&gt;”/);
  assert.ok(r2);
});
