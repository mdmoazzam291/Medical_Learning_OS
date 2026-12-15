// ADR-251: Founding Reviewer features. Release needs a finished review; guessed matches go to the owner; assign
// preview, load balancing and edited versions; reviewer history, reports, trace marks; Admin overview. Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, R1, R2 } from './helpers/recalled-review-setup.js';
import { extractWatermarks, stripWatermarks } from '../src/domain/content-watermark.js';

const agreeBoth = async (r1, r2) => {
  await r1('POST', '/reviewer/agree', { consentName: false, consentCertificate: true });
  await r2('POST', '/reviewer/agree', { consentName: false, consentCertificate: true });
};

test('ADR-251: release needs a finished review; the owner may keep the key as a signed override', async () => {
  const { owner, as, v: [v1, v2] } = await setup();
  const r1 = as(R1);
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A' });
  for (const v of [v1, v2]) await owner('POST', '/nmc-preview/recalled-questions/check', { questionVersionId: v, checked: true });
  let r = await owner('POST', '/nmc-preview/recalled-questions/release', { questionVersionIds: [v1], confirm: 'release' });
  assert.deepEqual(r.body.refused, [{ id: v1, reason: 'not_reviewed' }], 'an unreviewed question cannot be released');
  let tray = (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.equal(tray.ready.length, 0);
  assert.ok(tray.notReviewed.some((x) => x.questionVersionId === v1));

  await owner('POST', '/nmc-preview/recalled-questions/assign-review', {});
  await r1('POST', '/reviewer/agree', { consentName: false, consentCertificate: false });
  const items = (await r1('GET', '/reviewer/queue')).body.items;
  const i1 = items.find((i) => i.questionVersionId === v1), i2 = items.find((i) => i.questionVersionId === v2);
  await r1('POST', '/reviewer/answer', { assignmentId: i1.assignmentId, optionId: 'a', confidence: 2 });
  await r1('POST', '/reviewer/answer', { assignmentId: i2.assignmentId, optionId: 'a', confidence: 1 });
  tray = (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.deepEqual(tray.ready.map((x) => x.questionVersionId), [v1], 'a confident agreement makes it ready');
  const g = tray.needsYou.find((x) => x.questionVersionId === v2);
  assert.deepEqual([g.review.reviews[0].state, g.review.reviewed, g.review.blocked], ['guessed', false, false], 'a lucky guess goes to the owner and is not a review');
  r = await owner('POST', '/nmc-preview/recalled-questions/release', { questionVersionIds: [v2], confirm: 'release' });
  assert.deepEqual(r.body.refused, [{ id: v2, reason: 'not_reviewed' }]);
  await owner('POST', '/nmc-preview/recalled-questions/keep-key', { questionVersionId: v2, note: 'Checked the key myself in Miller 9e.' });
  r = await owner('POST', '/nmc-preview/recalled-questions/release', { questionVersionIds: [v2], confirm: 'release' });
  assert.equal(r.body.status, 'recalled_released', 'keep key is the owner’s signed override');
});

test('ADR-251: assign preview writes nothing; load balancing; edited versions go to a reviewer who has not seen them', async () => {
  const { owner, as, v: [v1] } = await setup();
  const r1 = as(R1), r2 = as(R2);
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A' });
  await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'dr.b@example.com', displayName: 'Dr B' });
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'nobody@example.com', displayName: 'X' })).body.error, 'recalled_reviewer_email_not_found');
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'dr.a@example.com', userId: R1, displayName: 'X' })).status, 400, 'email or account ID, not both');
  assert.deepEqual((await owner('GET', '/nmc-preview/recalled-reviewers')).body.reviewers.map((x) => x.userId), [R1, R2], 'added by exact email match');

  const pre = (await owner('POST', '/nmc-preview/recalled-questions/assign-review', { dueDays: 5, preview: true })).body;
  assert.deepEqual([pre.preview, pre.questions, pre.doubleChecked, pre.perReviewer.map((p) => p.assigned)], [true, 3, 1, [2, 2]]);
  assert.equal((await owner('POST', '/nmc-preview/recalled-questions/assign-review', { preview: 'yes' })).status, 400);
  assert.equal((await owner('GET', '/nmc-preview/recalled-reviewers')).body.overview.pipeline.unassigned, 3, 'preview wrote nothing');
  await owner('POST', '/nmc-preview/recalled-questions/assign-review', { dueDays: 5 });

  await agreeBoth(r1, r2);
  const mine = (await r1('GET', '/reviewer/queue')).body.items.find((i) => i.questionVersionId === v1);
  assert.ok(mine, 'v1 went to Dr A');
  await r1('POST', '/reviewer/answer', { assignmentId: mine.assignmentId, optionId: 'a', confidence: 3 });
  const edit = await owner('POST', '/nmc-preview/recalled-questions/edit', { questionId: v1.split('@')[0], baseVersion: 1, reason: 'Fix stem wording', changes: { stem: 'Synthetic stem, edited?' } });
  assert.equal(edit.status, 200);
  const again = (await owner('POST', '/nmc-preview/recalled-questions/assign-review', {})).body;
  assert.deepEqual([again.questions, again.editedVersions, again.rechecks], [1, 1, 0]);
  const v1b = v1.replace('@1', '@2');
  assert.ok((await r2('GET', '/reviewer/queue')).body.items.some((i) => i.questionVersionId === v1b && i.recheck === false), 'the new version goes to the reviewer who has not seen the key');
});

test('ADR-251: reviewer history, report, trace mark, idempotent verdict and the Admin overview', async () => {
  const { owner, as, v: [v1, v2, v3] } = await setup();
  const r1 = as(R1), r2 = as(R2);
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A' });
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, displayName: 'Dr B' });
  await owner('POST', '/nmc-preview/recalled-questions/assign-review', { dueDays: 1 });
  await agreeBoth(r1, r2);

  const q = (await r1('GET', '/reviewer/queue')).body;
  assert.deepEqual([q.open, q.doneThisWeek, typeof q.nextDueAt], [2, 0, 'string']);
  const item = q.items.find((i) => i.questionVersionId === v3);
  assert.equal(extractWatermarks(item.stem).length, 1, 'the stem carries the reviewer’s trace mark');
  assert.ok(!stripWatermarks(item.stem).includes('​'));

  await r1('POST', '/reviewer/answer', { assignmentId: item.assignmentId, optionId: 'b', confidence: 3 });
  const v = await r1('POST', '/reviewer/verdict', { assignmentId: item.assignmentId, verdict: 'unsure', source: 'Miller 9e p 410' });
  assert.equal(v.status, 200);
  const v2nd = await r1('POST', '/reviewer/verdict', { assignmentId: item.assignmentId, verdict: 'key_wrong', source: 'Other' });
  assert.deepEqual([v2nd.status, v2nd.body.verdict, v2nd.body.alreadySaved], [200, 'unsure', true], 'a repeat verdict returns the saved one');

  const rep = await r1('POST', '/reviewer/report', { assignmentId: item.assignmentId, reportKind: 'outdated', details: 'Guideline changed in 2024.' });
  assert.equal(rep.status, 200, JSON.stringify(rep.body));
  assert.equal(rep.body.questionVersionId, v3);
  assert.equal((await r1('POST', '/reviewer/report', { assignmentId: item.assignmentId, reportKind: 'rude' })).status, 400);
  assert.equal((await r2('POST', '/reviewer/report', { assignmentId: q.items.find((i) => i.questionVersionId === v1).assignmentId, reportKind: 'other' })).status, 404, 'only an assigned question can be reported');

  await owner('POST', '/nmc-preview/recalled-questions/keep-key', { questionVersionId: v3, note: 'Key checked against Miller 9e.' });
  const h = (await r1('GET', '/reviewer/history')).body.items;
  assert.deepEqual(h.map((x) => [x.questionVersionId, x.verdict, x.outcome, x.ownerNote]), [[v3, 'unsure', 'key_kept', 'Key checked against Miller 9e.']]);
  assert.equal(extractWatermarks(h[0].stem).length, 1);

  const b = (await r2('GET', '/reviewer/queue')).body.items.find((i) => i.questionVersionId === v2);
  await r2('POST', '/reviewer/answer', { assignmentId: b.assignmentId, optionId: 'a', confidence: 3 });

  const { body } = await owner('GET', '/nmc-preview/recalled-reviewers');
  const a = body.reviewers.find((x) => x.userId === R1);
  assert.deepEqual([a.answered, a.flagged, a.keptOverObjection, a.open], [1, 1, 1, 1]);
  assert.ok(body.overview.spotCheck.some((x) => x.questionVersionId === v2 && x.reviewer === 'Dr B'), 'at least one agreement per reviewer is sampled');
  assert.equal(body.overview.aiVsHuman.agrees.agrees >= 1, true);
  assert.equal(typeof body.overview.pipeline.waiting, 'number');
});

test('ADR-251: overdue questions are listed and need the owner, never released', async () => {
  const { owner, clock, v: [v1] } = await setup();
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A' });
  await owner('POST', '/nmc-preview/recalled-questions/assign-review', { dueDays: 1 });
  clock.at = new Date(clock.at.getTime() + 3 * 86400000);
  const { body } = await owner('GET', '/nmc-preview/recalled-reviewers');
  assert.ok(body.overview.overdue.some((x) => x.questionVersionId === v1 && x.reviewer === 'Dr A'));
  assert.equal(body.reviewers[0].overdue, 3);
  const tray = (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.ok(tray.needsYou.some((x) => x.questionVersionId === v1));
  assert.equal(tray.ready.length, 0);
});
