// ADR-254: categories after the intake check, assigning by category, withdrawing open work in bulk. Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, R1, R2 } from './helpers/recalled-review-setup.js';

test('ADR-254: categories by subject, with and without image, with breakdowns', async () => {
  const { owner } = await setup();
  const { body } = await owner('GET', '/nmc-preview/recalled-questions/categories');
  assert.equal(body.contractId, 'recalled-categories-v1');
  const s = body.subjects[0];
  assert.equal(s.total, 3);
  assert.deepEqual([s.withImage.total, s.withoutImage.total], [0, 3]);
  const g = s.withoutImage;
  assert.deepEqual([g.inPractice, g.guidelineDependent, g.review.not_assigned], [3, 1, 3]);
  assert.equal(Object.values(g.keyCheck).reduce((a, b) => a + b, 0), 3);
  assert.equal(Object.values(g.exam).reduce((a, b) => a + b, 0) >= 3, true);
  assert.equal((await owner('GET', '/nmc-preview/recalled-questions/categories?x=1')).status, 400);
});

test('ADR-254: assigning only one category', async () => {
  const { owner } = await setup();
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A' });
  const subject = (await owner('GET', '/nmc-preview/recalled-questions/categories')).body.subjects[0].subject;
  const pre = (body) => owner('POST', '/nmc-preview/recalled-questions/assign-review', { preview: true, ...body });
  assert.equal((await pre({ filter: { image: 'with' } })).body.questions, 0);
  assert.equal((await pre({ filter: { image: 'without', subject } })).body.questions, 3);
  assert.equal((await pre({ filter: { guideline: true } })).body.questions, 1);
  assert.equal((await pre({ filter: { subject: 'Nothing' } })).body.questions, 0);
  assert.equal((await pre({ filter: { image: 'maybe' } })).status, 400);
  assert.equal((await pre({ filter: { colour: 'red' } })).status, 400);
  const done = (await owner('POST', '/nmc-preview/recalled-questions/assign-review', { filter: { guideline: true } })).body;
  assert.equal(done.questions, 1);
  assert.equal((await pre({})).body.questions, 2, 'the rest are still unassigned');
});

test('ADR-254: withdraw, extend or reassign many open questions at once', async () => {
  const { owner, as } = await setup();
  const r1 = as(R1);
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A' });
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, displayName: 'Dr B' });
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, active: false });
  await owner('POST', '/nmc-preview/recalled-questions/assign-review', {});
  const open = (await owner('GET', `/nmc-preview/recalled-reviewers/open?reviewer=${R1}`)).body;
  assert.equal(open.items.length, 3);
  assert.deepEqual(Object.keys(open.items[0]).sort(), ['assignmentId', 'doubleCheck', 'dueAt', 'image', 'label', 'questionVersionId', 'stem', 'subject']);
  assert.equal((await owner('GET', '/nmc-preview/recalled-reviewers/open?reviewer=bad')).status, 400);

  await r1('POST', '/reviewer/agree', { consentName: false, consentCertificate: false });
  const answered = open.items[0].assignmentId;
  await r1('POST', '/reviewer/answer', { assignmentId: answered, optionId: 'a', confidence: 3 });
  const ids = open.items.map((x) => x.assignmentId);
  const change = (body) => owner('POST', '/nmc-preview/recalled-questions/assignments', body);
  assert.equal((await change({ assignmentIds: [], action: 'withdraw' })).status, 400);
  assert.equal((await change({ assignmentIds: [1, 1], action: 'withdraw' })).status, 400);
  const w = (await change({ assignmentIds: ids, action: 'withdraw' })).body;
  assert.deepEqual([w.changed.length, w.refused], [2, [{ assignmentId: answered, reason: 'recalled_assignment_not_open' }]], 'answered work is never withdrawn');
  assert.equal((await owner('GET', `/nmc-preview/recalled-reviewers/open?reviewer=${R1}`)).body.items.length, 0);
  assert.equal((await r1('GET', '/reviewer/queue')).body.items.length, 0, 'withdrawn questions leave the reviewer queue');
  const again = (await owner('POST', '/nmc-preview/recalled-questions/assign-review', { preview: true })).body;
  assert.deepEqual([again.questions, again.noReviewer], [0, 2], 'the only active reviewer already had them, so nobody new gets them');
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, active: true });
  assert.equal((await owner('POST', '/nmc-preview/recalled-questions/assign-review', {})).body.questions, 2, 'withdrawn questions go to another reviewer');
});

test('ADR-254: the categories view returns a clean-up function and stops drawing after it', async () => {
  const { mountRecalledCategories } = await import('../web/recalled-categories-view.js');
  const root = { innerHTML: '' };
  let finish;
  const dispose = mountRecalledCategories({ root, load: () => new Promise((r) => { finish = r; }) });
  assert.equal(typeof dispose, 'function');
  const before = root.innerHTML;
  dispose();
  finish({ subjects: [{ subject: 'Anaesthesia', total: 1 }] });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(root.innerHTML, before);
});
