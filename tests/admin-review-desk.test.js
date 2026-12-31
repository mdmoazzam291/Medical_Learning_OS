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

test('Admin Reviewers has Assign all held drafts button and dialog', () => {
  const html = reviewersAdminMarkup({ ...data, categories: { subjects: [{ subject: 'Medicine' }] },
    held: { open: true, reviewers: [{ id: 'u1', name: 'Dr Md Moazzam' }], reviewerId: 'u1', subject: '', dueDays: 7, authorise: false,
      preview: { total: 4761, alreadyAssigned: 0, remaining: 4761, subjects: [{ subject: 'Medicine', total: 457, alreadyAssigned: 0 }] } } });
  assert.match(html, /data-rv-held-open>Assign all held drafts</);
  assert.match(html, /data-rv-assign-open>Assign questions</);
  assert.match(html, /id="rv-held-title">Assign all held drafts</);
  assert.match(html, /All subjects/);
  assert.match(html, /Dr Md Moazzam/);
  assert.match(html, /Total held drafts: 4761/);
  assert.match(html, /Remaining to assign: 4761/);
  assert.match(html, /Medicine: 457 held, 0 already assigned/);
  assert.match(html, /does not publish them to learners/);
  assert.match(html, /data-rv-held-assign disabled>Assign all 4761 held drafts</);
});

test('Admin held assign-all previews, defaults to Md, chunks and locks controls', async () => {
  const handlers = {};
  const calls = [];
  const root = { innerHTML: '', ownerDocument: {},
    addEventListener: (k, fn) => { handlers[k] = fn; }, removeEventListener() {},
    querySelector: () => undefined, querySelectorAll: () => [] };
  mountReviewersAdmin({ root, reviewers: async () => data, assignReview: async () => preview,
    heldReviewers: async () => ({ items: [{ id: 'other', name: 'Dr Other' }, { id: 'md', name: 'Dr Md Moazzam' }] }),
    heldAssignPreview: async (body) => { calls.push(['preview', body]); return { contractId: 'held-owner-assign-preview-v1', subject: null, reviewerId: 'md', total: 3, alreadyAssigned: 1, remaining: 2, subjects: [{ subject: 'Medicine', total: 3, alreadyAssigned: 1 }], privateOnly: true, publishesToLearners: false }; },
    heldAssignAllChunk: async (body) => { calls.push(['chunk', body]);
      return body.after === '' ? { contractId: 'held-owner-assign-all-v1', subject: null, reviewerId: 'md', processed: 2, assigned: 1, unchanged: 1, skipped: 0, skippedItems: [], next: 'q2', done: false, privateOnly: true, publishesToLearners: false }
        : { contractId: 'held-owner-assign-all-v1', subject: null, reviewerId: 'md', processed: 1, assigned: 1, unchanged: 0, skipped: 0, skippedItems: [], next: null, done: true, privateOnly: true, publishesToLearners: false }; } });
  await new Promise((resolve) => setImmediate(resolve));
  const event = (sel, more = {}) => ({ target: { value: '', checked: true, ...more, closest: (q) => q === sel ? { value: '', checked: true, ...more } : null } });
  await handlers.click(event('[data-rv-held-open]'));
  assert.match(root.innerHTML, /value="md" selected/);
  await handlers.click(event('[data-rv-held-preview]'));
  assert.deepEqual(calls[0], ['preview', { subject: null, reviewerId: 'md' }]);
  assert.match(root.innerHTML, /Remaining to assign: 2/);
  handlers.change(event('[data-rv-held-authorise]', { checked: true }));
  await handlers.click(event('[data-rv-held-assign]'));
  assert.equal(calls.filter((c) => c[0] === 'chunk').length, 2);
  assert.deepEqual(calls[1][1], { subject: null, reviewerId: 'md', dueDays: 7, confirm: true, after: '' });
  assert.deepEqual(calls[2][1], { subject: null, reviewerId: 'md', dueDays: 7, confirm: true, after: 'q2' });
  assert.match(root.innerHTML, /Assign-all finished\. Assigned 2, unchanged 1, skipped 0\. Learners see nothing\./);
});

test('Admin held assign-all production wiring reuses owner routes and guard', async () => {
  const { readFileSync } = await import('node:fs');
  const boot = readFileSync(new URL('../web/content-coverage-boot.js', import.meta.url), 'utf8');
  const owner = readFileSync(new URL('../src/adapters/cloud-owner.js', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../web/reviewers-admin.js', import.meta.url), 'utf8');
  assert.match(boot, /heldAssignPreview:body=>owner\.heldAssignPreview\(body\)/);
  assert.match(owner, /\/nmc-preview\/held-review\/assign-all/);
  assert.match(page, /from '\.\/held-assign-all-run\.js'/);
  assert.match(page, /snapshotAssignAllRun/);
});

test('post-import next steps release to Admin and make assignable', async () => {
  const { pilotMarkup } = await import('../web/recalled-question-pilot.js');
  const html = pilotMarkup({ subjects: [], lastImport: { inserted: 10, unchanged: 2, reconciled: 1 }, importReceipts: [{ file: 'a.json', id: 'q1', status: 'inserted' }] });
  assert.match(html, /Imported — next step/);
  assert.match(html, /10 inserted · 2 unchanged · 1 reconciled/);
  assert.match(html, /data-rq-promote>Release to Admin for review — move into Study screens</);
  assert.match(html, /data-rq-held-assign-open>Make assignable to reviewer — assign all held drafts</);
  assert.match(html, /learners see nothing/);
  const { readFileSync } = await import('node:fs');
  const pilot = readFileSync(new URL('../web/recalled-question-pilot.js', import.meta.url), 'utf8');
  const admin = readFileSync(new URL('../web/reviewers-admin.js', import.meta.url), 'utf8');
  const imp = readFileSync(new URL('../web/content-import.js', import.meta.url), 'utf8');
  assert.match(pilot, /mlos-open-held-assign/);
  assert.match(admin, /mlos-open-held-assign/);
  assert.match(imp, /Release to Admin for review — assign reviewers/);
});

test('reviewer roster shows combined Study and held assigned/reviewed/pending stats', () => {
  const stats = {
    study: { assigned: 90, answered: 1, matched: 1, assessed: 0, pending: 24, awaitingAnswer: 24, awaitingVerdict: 0, overdue: 24, closed: 65,
      verdicts: { reviewer_wrong: 0, key_wrong: 0, unsure: 0 }, subjects: [{ subject: 'Anaesthesia', assigned: 90, answered: 1, assessed: 0, pending: 24, overdue: 24 }] },
    held: { available: true, assigned: 4761, answered: 0, matched: 0, assessed: 0, pending: 4761, awaitingAnswer: 4761, awaitingVerdict: 0, overdue: 0, withdrawn: 0,
      verdicts: { no_concern: 0, concern: 0, cannot_verify: 0 }, subjects: [{ subject: 'Medicine', assigned: 457, answered: 0, assessed: 0, pending: 457, overdue: 0 }] },
    totals: { assigned: 4851, answered: 1, matched: 1, assessed: 0, pending: 4785, overdue: 24, lastActivityAt: '2026-12-16T00:00:00Z' }
  };
  const html = reviewersAdminMarkup({ view: 'reviewers', reviewers: [{ ...r1, stats }], overview: data.overview, invites: [] });
  assert.match(html, /Assigned 4851 · Answered 1 · Assessed 0 · Pending 4785 · Overdue 24/);
  assert.match(html, /Study preview: assigned 90 · answered 1 · assessed 0 · pending 24 · overdue 24/);
  assert.match(html, /Held drafts: assigned 4761 · answered 0 · assessed 0 · pending 4761 · overdue 0/);
  assert.match(html, /Held verdicts: no concern 0 · concern 0 · cannot verify 0/);
  assert.match(html, /<caption>Held drafts by subject<\/caption>/);
  assert.match(html, /<th scope="row">Medicine<\/th><td>457<\/td>/);
  assert.doesNotMatch(html, /\[object Object\]|undefined|NaN/);
});
