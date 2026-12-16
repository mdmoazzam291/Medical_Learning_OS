import test from 'node:test';
import assert from 'node:assert/strict';
import { mountReviewersAdmin, reviewersAdminMarkup } from '../web/reviewers-admin.js';

const r1 = { userId: 'a', displayName: 'Dr <One>', active: true, assigned: 24, answered: 18, overdue: 2, open: 6, level: 'L1' };
const r2 = { userId: 'b', displayName: 'Dr Two', active: true, awayUntil: '2099-01-01' };
const data = {
  reviewers: [r1, r2], invites: [{ id: 11, email: 'test@example.test', displayName: 'Pending' }],
  overview: { pipeline: { unassigned: 4, waiting: 6, reviewed: 18, needsYou: 8 }, overdue: [{ assignmentId: 33, reviewerId: 'a', reviewer: 'Dr One', stem: 'Synthetic question', dueAt: '2026-12-16' }] }
};
const preview = { questions: 3, doubleChecked: 0, perReviewer: [{ displayName: 'Dr One', assigned: 3 }], dueAt: '2026-12-25', skippedSeenKey: 2 };

test('default Review Desk separates owner decisions, overdue work and invites', () => {
  const html = reviewersAdminMarkup(data);
  assert.match(html, /data-rv-view="queue" aria-pressed="true"/);
  assert.match(html, /data-rv-queue="needs" aria-pressed="true"/);
  assert.match(html, /data-rv-queue="overdue"/);
  assert.match(html, /data-rv-queue="invites"/);
  assert.match(html, /id="rv-roster"[^>]* hidden/);
  assert.match(html, /href="\/web\/admin.html#admin-questions"/);
  assert.doesNotMatch(html.match(/<ol class="rv-pipeline rv-desk-pipeline".*?<\/ol>/s)[0], /Needs you/);
});

test('reviewer roster surfaces progress and exceptions and retains details', () => {
  const html = reviewersAdminMarkup({ ...data, view: 'reviewers' });
  assert.match(html, /data-rv-view="reviewers" aria-pressed="true"/);
  assert.match(html, /18 of 24 answered/);
  assert.match(html, /2 overdue/);
  assert.match(html, /<details class="rv-card-details">/);
  assert.match(html, />Away</);
  assert.match(html, /Dr &lt;One&gt;/);
});

test('overdue inspection keeps list and detail separate and escapes question text', () => {
  const html = reviewersAdminMarkup({ ...data, queue: 'overdue', overdueItem: '0' });
  assert.match(html, /data-rv-overdue-item="0" aria-pressed="true"/);
  assert.match(html, /data-rv-overdue-back/);
  assert.match(html, /data-rv-assignment="33"/);
  assert.match(html, /Synthetic question/);
});

test('assignment modal carries server preview and warns about previous key exposure', () => {
  const html = reviewersAdminMarkup({ ...data, assignOpen: true, preview, dueDays: 9, limit: 3, assignTo: ['a'] });
  assert.match(html, /<dialog class="rv-assign rv-desk-drawer" aria-labelledby="rv-assign-title" data-rv-assign-dialog>/);
  assert.match(html, /data-rv-assign-close/);
  assert.match(html, /Assign 3/);
  assert.match(html, /2 skipped: the chosen reviewers already saw their key/);
  assert.match(html, /value="9" data-rv-due/);
});

test('changing due days invalidates preview and cannot apply the previous plan', async () => {
  const handlers = {};
  let due = '7';
  const calls = [];
  const root = {
    innerHTML: '', ownerDocument: {},
    addEventListener: (k, fn) => { handlers[k] = fn; },
    removeEventListener() {},
    querySelector: (sel) => sel === 'input[data-rv-due]' ? { value: due } : sel === '[data-rv-due]' ? { value: '' } : undefined
  };
  mountReviewersAdmin({ root, reviewers: async () => data, assignReview: async (...args) => { calls.push(args); return preview; } });
  await new Promise((resolve) => setImmediate(resolve));
  const event = (sel, more = {}) => ({ target: { closest: (q) => q === sel ? { value: due, ...more } : null } });
  await handlers.click(event('[data-rv-assign-open]'));
  await handlers.click(event('[data-rv-preview]'));
  assert.match(root.innerHTML, /Assign 3/);
  due = '11';
  handlers.change(event('[data-rv-due]'));
  await handlers.click(event('[data-rv-assign]'));
  assert.equal(calls.length, 1);
  await handlers.click(event('[data-rv-preview]'));
  assert.equal(calls[1][0], 11);
});
