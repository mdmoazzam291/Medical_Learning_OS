import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mountReviewer, createReviewerImageCache, reviewerActorId, pageMarkup } from '../web/reviewer-view.js';
import { mountReviewersAdmin, reviewersAdminMarkup } from '../web/reviewers-admin.js';

const answer = { assignmentId: 7, questionVersionId: 'SYNTH-1', label: 'T', stem: 'First fictional stem', stage: 'answer', options: [{ optionId: 'a', text: 'Alpha' }, { optionId: 'b', text: 'Beta' }] };
const verdict = { ...answer, stage: 'verdict', chosenOptionId: 'b', answerOptionId: 'a', explanation: 'Because it is fictional.' };
const queueOf = (item) => ({ done: 0, open: 1, doneThisWeek: 0, sources: [], items: item ? [item] : [] });
const flush = () => new Promise((resolve) => setImmediate(resolve));

function reviewerHarness() {
  const handlers = {};
  const root = {
    html: '',
    addEventListener(type, fn) { handlers[type] = fn; },
    removeEventListener() {},
    contains() { return false; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    set innerHTML(value) { this.html = value; },
    get innerHTML() { return this.html; }
  };
  const doc = {
    activeElement: null,
    scrollingElement: { scrollTop: 0 },
    addEventListener(type, fn) { handlers['doc:' + type] = fn; },
    removeEventListener() {},
    querySelector() { return null; }
  };
  return { root, doc, handlers };
}

function optionEvent(value) {
  return { target: { name: 'rv-option', value, closest() { return null; } } };
}

test('image cache is bounded and a late failure cannot overwrite a newer load', () => {
  const cache = createReviewerImageCache(2);
  cache.set('a', 'one'); cache.set('b', 'two'); cache.set('c', 'three');
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.size, 2);
  const first = cache.begin('c');
  const second = cache.begin('c');
  assert.equal(cache.current('c', first), false);
  assert.equal(cache.current('c', second), true);
  cache.set('c', 'failed');
  cache.delete('c');
  assert.equal(cache.get('c'), undefined);
});

test('reviewer identity uses the authenticated user id', () => {
  assert.equal(reviewerActorId(null), null);
  assert.equal(reviewerActorId({ user: { id: 'user-a' } }), 'user-a');
  assert.equal(reviewerActorId({ id: 'synthetic' }), 'synthetic');
});

test('the save lock covers the queue refresh, and Enter during it does not send again', async () => {
  const { root, doc, handlers } = reviewerHarness();
  const calls = [];
  let releaseAnswer = null;
  let releaseQueue = null;
  let holdQueue = false;
  const cloud = {
    reviewerMe: async () => ({ reviewer: true, agreed: true }),
    reviewerQueue: () => holdQueue ? new Promise((resolve) => { releaseQueue = resolve; }) : Promise.resolve(queueOf(answer)),
    reviewerAnswer: (body) => { calls.push(body); return new Promise((resolve) => { releaseAnswer = () => resolve({ matched: false }); }); }
  };
  mountReviewer({ root, doc, cloud, getSession: async () => ({ user: { id: 'user-a' } }), storage: { setItem() {}, removeItem() {} } });
  await flush();
  handlers.change(optionEvent('a'));
  handlers.change({ target: { name: 'rv-sure', value: '3', closest() { return null; } } });
  holdQueue = true;
  const saving = handlers.click({ target: { closest: (sel) => sel === '[data-answer]' ? {} : null } });
  await flush();
  assert.equal(calls.length, 1);
  assert.match(root.html, /Saving…/);
  await handlers.click({ target: { closest: (sel) => sel === '[data-answer]' ? {} : null } });
  handlers['doc:keydown']({ key: 'Enter', target: { closest: () => null }, preventDefault() {} });
  assert.equal(calls.length, 1, 'a second click during the write is ignored');
  releaseAnswer();
  await flush();
  await handlers.click({ target: { closest: (sel) => sel === '[data-answer]' ? {} : null } });
  handlers['doc:keydown']({ key: 'Enter', target: { closest: () => null }, preventDefault() {} });
  assert.equal(calls.length, 1, 'Enter during the queue refresh is ignored');
  assert.match(root.html, /Saving…/);
  releaseQueue(queueOf({ ...verdict }));
  await flush();
  await saving;
  assert.match(root.html, /The key says/);
  assert.doesNotMatch(root.html, /Saving…/);
});

test('a stale queue response cannot replace a newer one, and a new signed-in user does not keep the previous rating', async () => {
  const { root, doc, handlers } = reviewerHarness();
  let session = { user: { id: 'user-a' } };
  const queues = [];
  let failMe = true;
  const cloud = {
    reviewerMe: async () => { if (failMe) { failMe = false; throw new Error('offline'); } return { reviewer: true, agreed: true }; },
    reviewerQueue: () => new Promise((resolve) => queues.push(resolve)),
    reviewerHistory: async () => ({ items: [] }),
    reviewerRate: async () => ({ rating: 'clear' })
  };
  mountReviewer({ root, doc, cloud, getSession: async () => session, storage: { setItem() {}, removeItem() {} } });
  await flush();
  assert.match(root.html, /Could not load/);
  cloud.reviewerQueue = () => new Promise((resolve) => queues.push(resolve));
  handlers.click({ target: { closest: (sel) => sel === '[data-retry]' ? {} : null } });
  await flush();
  handlers.click({ target: { closest: (sel) => sel === '[data-retry]' ? {} : null } });
  await flush();
  assert.equal(queues.length, 2);
  queues[1](queueOf({ ...answer, stem: 'Second fictional stem' }));
  await flush();
  assert.match(root.html, /Second fictional stem/);
  queues[0](queueOf({ ...answer, stem: 'First fictional stem' }));
  await flush();
  assert.match(root.html, /Second fictional stem/);
  assert.doesNotMatch(root.html, /First fictional stem/);

  cloud.reviewerQueue = async () => queueOf(verdict);
  cloud.reviewerMe = async () => ({ reviewer: true, agreed: true });
  cloud.reviewerAway = async () => ({});
  root.querySelector = (sel) => sel === '[data-away-date]' ? { value: '2026-12-31' } : null;
  await handlers.click({ target: { closest: (sel) => sel === '[data-away-save]' ? {} : null } });
  await flush();
  await handlers.click({ target: { closest: (sel) => sel === '[data-rate]' ? { getAttribute: (name) => name === 'data-rate' ? 'clear' : '7' } : null } });
  await flush();
  assert.match(root.html, /Thanks: you rated the explanation clear/);
  session = { user: { id: 'user-b' } };
  cloud.reviewerQueue = async () => queueOf({ ...answer, stem: 'User B stem', assignmentId: 8, questionVersionId: 'SYNTH-2' });
  await handlers.click({ target: { closest: (sel) => sel === '[data-away-save]' ? {} : null } });
  await flush();
  assert.doesNotMatch(root.html, /Thanks: you rated/);
  assert.match(root.html, /User B stem/);
});

test('an open dialog and a date field do not take the answer shortcut', async () => {
  const { root, doc, handlers } = reviewerHarness();
  const calls = [];
  const cloud = {
    reviewerMe: async () => ({ reviewer: true, agreed: true }),
    reviewerQueue: async () => queueOf(answer),
    reviewerAnswer: async (body) => { calls.push(body); return { matched: true, explanation: 'Because.' }; }
  };
  mountReviewer({ root, doc, cloud, getSession: async () => ({ user: { id: 'user-a' } }), storage: { setItem() {}, removeItem() {} } });
  await flush();
  handlers.change(optionEvent('a'));
  handlers.change({ target: { name: 'rv-sure', value: '2', closest() { return null; } } });
  doc.querySelector = (sel) => sel === 'dialog[open]' ? { open: true } : null;
  handlers['doc:keydown']({ key: 'Enter', target: { closest: () => null }, preventDefault() {} });
  handlers['doc:keydown']({ key: '1', target: { closest: () => null }, preventDefault() {} });
  assert.equal(calls.length, 0);
  doc.querySelector = () => null;
  handlers['doc:keydown']({ key: 'Enter', target: { type: 'date', closest: (sel) => sel === 'input' ? { type: 'date' } : null }, preventDefault() {} });
  assert.equal(calls.length, 0, 'Enter in a date field must not save the answer');
});

test('an unclear note survives a same-question redraw', async () => {
  const { root, doc, handlers } = reviewerHarness();
  const cloud = {
    reviewerMe: async () => ({ reviewer: true, agreed: true }),
    reviewerQueue: async () => queueOf(verdict)
  };
  mountReviewer({ root, doc, cloud, getSession: async () => ({ user: { id: 'user-a' } }), storage: { setItem() {}, removeItem() {} } });
  await flush();
  await handlers.click({ target: { closest: (sel) => sel === '[data-rate]' ? { getAttribute: (name) => name === 'data-rate' ? 'unclear' : '7' } : null } });
  root.querySelector = (sel) => sel === '[data-unclear-note]' ? { value: 'fictional gap' } : null;
  root.querySelectorAll = (sel) => sel === '[data-unclear-issue]:checked' ? [{ value: 'confusing' }] : [];
  handlers.change({ target: { name: 'rv-verdict', value: 'reviewer_wrong', closest() { return null; } } });
  assert.match(root.html, /fictional gap/);
  assert.match(root.html, /value="confusing" checked/);
});

test('a late Manage failure cannot close the reviewer opened next, and a collapsed spot-check stays closed', async () => {
  const handlers = {};
  const root = {
    html: '',
    ownerDocument: {},
    addEventListener(type, fn) { handlers[type] = fn; },
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    set innerHTML(value) { this.html = value; },
    get innerHTML() { return this.html; }
  };
  const people = [
    { userId: 'a', displayName: 'Reviewer A', active: true, open: 2, assigned: 2, answered: 0, level: 'L1' },
    { userId: 'b', displayName: 'Reviewer B', active: true, open: 1, assigned: 1, answered: 0, level: 'L1' }
  ];
  const spot = [{ label: 'T', reviewer: 'Reviewer A', confidence: 3, stem: 'Sample', key: '1', keyText: 'Alpha' }];
  const opens = [];
  mountReviewersAdmin({
    root,
    reviewers: async () => ({ reviewers: people, invites: [], overview: { pipeline: { unassigned: 1, waiting: 1, reviewed: 1, needsYou: 0 }, overdue: [], spotCheck: spot } }),
    setReviewer: async () => ({}),
    assignReview: async () => ({ questions: 0, perReviewer: [] }),
    openAssignments: (id) => new Promise((resolve, reject) => opens.push({ id, resolve, reject }))
  });
  await flush();
  assert.match(root.html, /<details class="rv-spot" open>/);
  handlers.toggle({ target: { classList: { contains: (name) => name === 'rv-spot' }, open: false } });
  await handlers.click({ target: { closest: (sel) => sel === '[data-rv-queue]' ? { getAttribute: () => 'overdue' } : null } });
  assert.match(root.html, /<details class="rv-spot">/);
  assert.doesNotMatch(root.html, /<details class="rv-spot" open>/);
  const clickManage = (id) => handlers.click({ target: { closest: (sel) => sel === '[data-rv-manage]' ? { getAttribute: () => id } : null } });
  const first = clickManage('a');
  await flush();
  const second = clickManage('b');
  await flush();
  opens[0].reject(Object.assign(new Error('late'), { code: 'late' }));
  await flush();
  assert.doesNotMatch(root.html, /Could not load open questions \(late\)/);
  opens[1].resolve({ items: [{ assignmentId: 4, stem: 'Reviewer B open question', dueAt: '2026-12-20', subject: 'Synthetic' }] });
  await flush();
  await Promise.allSettled([first, second]);
  assert.match(root.html, /Open questions: Reviewer B/);
  assert.match(root.html, /Reviewer B open question/);
});

test('reviewer tabs sit outside the scrollport so a sticky row cannot cover Clear', () => {
  const html = pageMarkup({ phase: 'work', tab: 'work', queue: queueOf(verdict), verdict: 'unsure', me: {} });
  const tabsAt = html.indexOf('class="rv-tabs"');
  const portAt = html.indexOf('<div class="reviewer-page">');
  assert.ok(tabsAt > 0 && portAt > tabsAt, 'tabs precede the scrollport');
  assert.equal(html.slice(portAt).includes('rv-tabs'), false);
  const css = readFileSync(new URL('../web/ui-foundation.css', import.meta.url), 'utf8');
  assert.match(css, /\.reviewer-shell>\.rv-tabs\{position:static/);
  assert.match(css, /\.rv-option input,\.rv-verdict input\{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;pointer-events:none\}/);
});

test('spot-check markup can stay closed when the caller says so, and the Manage column is reserved only while Manage is open', () => {
  const sample = { reviewers: [{ userId: 'a', displayName: 'A', active: true }], overview: { spotCheck: [{ label: 'T', reviewer: 'A', confidence: 1, stem: 'S', key: '1', keyText: 'Alpha' }] } };
  assert.match(reviewersAdminMarkup({ ...sample, view: 'queue' }), /<details class="rv-spot" open>/);
  assert.match(reviewersAdminMarkup({ ...sample, view: 'queue', spotOpen: false }), /<details class="rv-spot"><summary>Spot-check agreements \(1\)/);
  const css = readFileSync(new URL('../web/ui-foundation.css', import.meta.url), 'utf8');
  assert.match(css, /#rv-roster:has\(> \.rv-manage\)\{display:grid/);
  assert.doesNotMatch(css, /#rv-roster\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(260px,340px\)/);
  assert.match(readFileSync(new URL('../web/reviewer.html', import.meta.url), 'utf8'), /interactive-widget=resizes-content/);
});
