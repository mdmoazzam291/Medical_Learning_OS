// ADR-256: assign to chosen reviewers, with an optional cap; tick-sized check boxes. Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup, R1, R2 } from './helpers/recalled-review-setup.js';
import { reviewersAdminMarkup, assignToMarkup } from '../web/reviewers-admin.js';

const assign = (owner, body) => owner('POST', '/nmc-preview/recalled-questions/assign-review', { dueDays: 7, ...body });
const two = async (owner) => {
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A' });
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, displayName: 'Dr B' });
};

test('ADR-256: chosen reviewers get everything, guideline-dependent included; preview writes nothing', async () => {
  const { owner } = await setup();
  await two(owner);
  const pre = (await assign(owner, { preview: true, reviewerIds: [R1] })).body;
  assert.equal(pre.questions, 3);
  assert.equal(pre.chosen, true);
  assert.deepEqual(pre.perReviewer.map((x) => [x.displayName, x.assigned]), [['Dr A', 3]], 'only the chosen reviewer is listed');
  assert.equal((await owner('GET', '/nmc-preview/recalled-reviewers')).body.overview.pipeline.unassigned, 3, 'preview wrote nothing');
  const done = (await assign(owner, { reviewerIds: [R1.toUpperCase()] })).body;
  assert.equal(done.questions, 3);
  assert.equal(done.doubleChecked, 0, 'one reviewer chosen: the guideline-dependent question goes to them once');
  const list = (await owner('GET', '/nmc-preview/recalled-reviewers')).body.reviewers;
  assert.deepEqual(list.map((r) => [r.displayName, r.open]), [['Dr A', 3], ['Dr B', 0]]);
});

test('ADR-256: limit caps the run; the rest stay for later; default (no choice) unchanged', async () => {
  const { owner } = await setup();
  await two(owner);
  const r = (await assign(owner, { limit: 1, reviewerIds: [R2] })).body;
  assert.equal(r.questions, 1);
  assert.equal(r.notAssignedOverLimit, 2);
  const rest = (await assign(owner, {})).body;
  assert.equal(rest.questions, 2, 'the next run without a choice assigns the rest across everyone');
  assert.equal(rest.chosen, false);
});

test('ADR-256: invalid or unavailable choices are refused', async () => {
  const { owner } = await setup();
  await two(owner);
  assert.equal((await assign(owner, { reviewerIds: [] })).status, 400);
  assert.equal((await assign(owner, { reviewerIds: ['not-an-id'] })).status, 400);
  assert.equal((await assign(owner, { limit: 0 })).status, 400);
  assert.equal((await assign(owner, { limit: 501 })).status, 400);
  assert.equal((await assign(owner, { reviewerIds: ['cccccccc-0000-4000-8000-000000000001'] })).status, 409, 'not a reviewer');
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, active: false });
  assert.equal((await assign(owner, { reviewerIds: [R2] })).body.error, 'recalled_assignment_reviewer_unavailable', 'turned off');
});

test('ADR-256: an edited question never goes to a chosen reviewer who saw its key; skipped and counted', async () => {
  const { owner, v } = await setup();
  await two(owner);
  await assign(owner, { reviewerIds: [R1] });
  const edit = await owner('POST', '/nmc-preview/recalled-questions/edit', { questionId: v[0].split('@')[0], baseVersion: 1, reason: 'Fix stem wording', changes: { stem: 'Synthetic stem, edited?' } });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  const onlyA = (await assign(owner, { preview: true, reviewerIds: [R1] })).body;
  assert.equal(onlyA.questions, 0);
  assert.equal(onlyA.skippedSeenKey, 1);
  const onlyB = (await assign(owner, { reviewerIds: [R2] })).body;
  assert.deepEqual([onlyB.questions, onlyB.skippedSeenKey], [1, 0]);
});

test('ADR-256: Assign to tick boxes, card shortcut, preview lines, tick-sized check boxes', () => {
  const reviewers = [{ userId: R1, displayName: 'Dr <A>', active: true, open: 2 }, { userId: R2, displayName: 'Dr B', active: true, awayUntil: '2099-01-01', open: 0 }];
  const pick = assignToMarkup({ reviewers, assignTo: [R1], limit: 20 });
  assert.match(pick, /data-rv-to-pick="aaaaaaaa-0000-4000-8000-000000000001" checked/);
  assert.match(pick, /Dr &lt;A&gt;/);
  assert.doesNotMatch(pick, /Dr B/, 'reviewers on a break are not offered');
  assert.match(pick, /data-rv-limit/);
  assert.match(pick, /value="20"/);
  const page = reviewersAdminMarkup({ reviewers, overview: null, invites: [], preview: { questions: 0, doubleChecked: 0, perReviewer: [], skippedSeenKey: 2, dueAt: '2026-12-23T00:00:00Z' } });
  assert.match(page, /data-rv-assign-to="aaaaaaaa-0000-4000-8000-000000000001"/);
  assert.doesNotMatch(page, /data-rv-assign-to="aaaaaaaa-0000-4000-8000-000000000002"/, 'no shortcut for a reviewer on a break');
  assert.match(page, /2 skipped: the chosen reviewers already saw their key/);
  assert.match(readFileSync('web/ui-foundation.css', 'utf8'), /#owner-reviewers input\[type=checkbox\]\{[^}]*width:20px/);
});
