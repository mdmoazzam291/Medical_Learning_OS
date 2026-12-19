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

test('clearing the image cache revokes blob URLs, bounds the operation map, and cannot collide with an in-flight load', () => {
  const revoked = [];
  const previous = URL.revokeObjectURL;
  URL.revokeObjectURL = (url) => revoked.push(url);
  try {
    const cache = createReviewerImageCache(2);
    cache.set('a', 'blob:old-a');
    cache.set('b', 'blob:old-b');
    cache.set('c', 'blob:old-c');
    assert.deepEqual(revoked, ['blob:old-a']);
    const stale = cache.begin('b');
    cache.begin('d');
    cache.begin('e');
    assert.equal(cache.opsSize, 2);
    assert.equal(cache.current('b', stale), false);
    cache.clear();
    assert.equal(cache.size, 0);
    assert.equal(cache.get('c'), undefined);
    assert.ok(revoked.includes('blob:old-b') && revoked.includes('blob:old-c'));
    const fresh = cache.begin('b');
    assert.notEqual(fresh.op, stale.op);
    assert.equal(cache.current('b', stale), false);
    assert.equal(cache.current('b', { generation: fresh.generation, op: stale.op }), false);
    assert.equal(cache.current('b', fresh), true);
    const beforeSame = revoked.length;
    cache.set('b', 'blob:live');
    cache.set('b', 'blob:live');
    assert.equal(revoked.length, beforeSame, 'replacing a blob URL with itself must not revoke it');
    cache.set('b', 'failed');
    assert.ok(revoked.includes('blob:live'));
    cache.clear();
    assert.equal(revoked.filter((url) => url === 'failed').length, 0);
  } finally {
    URL.revokeObjectURL = previous;
  }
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

test('reviewer chrome scrolls with the question and non-sticky tabs cannot cover Clear on phones', () => {
  const html = pageMarkup({ phase: 'work', tab: 'work', queue: queueOf(verdict), verdict: 'unsure', me: {} });
  const tabsAt = html.indexOf('class="rv-tabs"');
  const portAt = html.indexOf('<div class="reviewer-page">');
  const stemAt = html.indexOf('id="rv-stem"');
  assert.ok(portAt === 0 && tabsAt > portAt && stemAt > tabsAt, 'question and reviewer navigation share the scrollport');
  assert.match(html, /^<div class="reviewer-page"><h1>Review questions<\/h1>/);
  assert.ok(html.indexOf('class="rv-agreement-link"') > tabsAt && html.indexOf('class="rv-agreement-link"') < stemAt);
  const css = readFileSync(new URL('../web/ui-foundation.css', import.meta.url), 'utf8');
  assert.match(css, /\.reviewer-page \.rv-tabs\{position:static;z-index:auto\}/);
  assert.match(css, /\.reviewer-shell>\.reviewer-page\{[^}]*overflow:auto/);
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

const pictured = { ...answer, images: 1 };
const historyRow = (stem) => ({ label: 'T', answeredAt: '2026-12-16T00:00:00Z', stem, chosenOptionId: 'a', chosenText: 'Alpha', matched: true, outcome: 'waiting' });
const tabClick = (handlers, id) => handlers.click({ target: { closest: (sel) => sel === '[data-tab]' ? { getAttribute: () => id } : null } });
const awayClick = (handlers) => handlers.click({ target: { closest: (sel) => sel === '[data-away-save]' ? {} : null } });
const answerClick = (handlers) => handlers.click({ target: { closest: (sel) => sel === '[data-answer]' ? {} : null } });

function attachImageDom(root, { disconnect = true } = {}) {
  let html = root.html || '';
  let imgs = [];
  const parse = (value) => [...String(value).matchAll(/<img\b[^>]*>/g)].map((m) => {
    const tag = m[0];
    const read = (name) => tag.match(new RegExp('(?:^|\\s)' + name + '="([^"]*)"'))?.[1] ?? null;
    const attrs = {};
    for (const name of ['alt', 'src', 'data-qv', 'data-role', 'data-pos']) {
      const value = read(name);
      if (value != null) attrs[name] = value;
    }
    return {
      isConnected: true,
      attrs,
      getAttribute(name) { return this.attrs[name] ?? null; },
      setAttribute(name, value) { this.attrs[name] = String(value); },
      closest() { return { setAttribute() {} }; },
      get alt() { return this.attrs.alt || ''; },
      set alt(value) { this.attrs.alt = value; }
    };
  });
  Object.defineProperty(root, 'innerHTML', {
    configurable: true,
    get() { return html; },
    set(value) {
      if (disconnect) for (const img of imgs) img.isConnected = false;
      html = value;
      root.html = value;
      imgs = parse(value);
    }
  });
  root.querySelectorAll = (sel) => sel === 'img[data-qv]' ? imgs.slice() : [];
  return { imgs: () => imgs };
}

function withRevoke(run) {
  const revoked = [];
  const previous = URL.revokeObjectURL;
  URL.revokeObjectURL = (url) => revoked.push(url);
  return Promise.resolve().then(() => run(revoked)).finally(() => { URL.revokeObjectURL = previous; });
}

test('an old account image left in the DOM does not refill the cache after a user switch', async () => {
  await withRevoke(async (revoked) => {
    const { root, doc, handlers } = reviewerHarness();
    const dom = attachImageDom(root);
    let session = { user: { id: 'user-a' } };
    const loads = [];
    const cloud = {
      reviewerMe: async () => ({ reviewer: true, agreed: true }),
      reviewerQueue: async () => queueOf(session.user?.id === 'user-b'
        ? { ...pictured, stem: 'User B pictured stem', assignmentId: 8 }
        : { ...pictured, stem: 'User A pictured stem' }),
      reviewerAway: async () => ({})
    };
    const loadImage = (img) => {
      const src = 'blob:' + session.user.id + ':' + img.getAttribute('data-qv') + ':' + img.getAttribute('data-pos');
      loads.push(src);
      img.setAttribute('src', src);
    };
    mountReviewer({ root, doc, cloud, getSession: async () => session, loadImage, storage: { setItem() {}, removeItem() {} } });
    await flush();
    assert.deepEqual(loads, ['blob:user-a:SYNTH-1:0']);
    assert.equal(dom.imgs()[0].getAttribute('src'), 'blob:user-a:SYNTH-1:0');
    session = { user: { id: 'user-b' } };
    root.querySelector = (sel) => sel === '[data-away-date]' ? { value: '2026-12-31' } : null;
    await awayClick(handlers);
    await flush();
    assert.deepEqual(loads, ['blob:user-a:SYNTH-1:0', 'blob:user-b:SYNTH-1:0'], 'the previous account img must not satisfy the new account');
    assert.equal(dom.imgs()[0].getAttribute('src'), 'blob:user-b:SYNTH-1:0');
    assert.ok(revoked.includes('blob:user-a:SYNTH-1:0'));
    assert.match(root.html, /User B pictured stem/);
    assert.doesNotMatch(root.html, /User A pictured stem/);
  });
});

test('a late image completion after the cache is cleared cannot repopulate it, even if the old node still looks connected', async () => {
  await withRevoke(async (revoked) => {
    const { root, doc, handlers } = reviewerHarness();
    const dom = attachImageDom(root, { disconnect: false });
    let session = { user: { id: 'user-a' } };
    const releases = [];
    const loadImage = (img) => {
      const src = 'blob:' + session.user.id + ':' + img.getAttribute('data-qv');
      return new Promise((resolve) => releases.push(() => { img.setAttribute('src', src); resolve(); }));
    };
    const cloud = {
      reviewerMe: async () => ({ reviewer: true, agreed: true }),
      reviewerQueue: async () => queueOf(session.user.id === 'user-b'
        ? { ...pictured, stem: 'User B pictured stem', assignmentId: 8 }
        : { ...pictured, stem: 'User A pictured stem' })
    };
    mountReviewer({ root, doc, cloud, getSession: async () => session, loadImage, storage: { setItem() {}, removeItem() {} } });
    await flush();
    assert.equal(releases.length, 1);
    session = { user: { id: 'user-b' } };
    const retry = handlers.click({ target: { closest: (sel) => sel === '[data-retry]' ? {} : null } });
    await flush();
    await retry;
    assert.equal(releases.length, 2);
    releases[0]();
    await flush();
    assert.ok(revoked.includes('blob:user-a:SYNTH-1'), 'the discarded completion must revoke the blob it just created');
    handlers.change(optionEvent('b'));
    assert.equal(releases.length, 3, 'the stale completion must not count as the new account image');
    assert.notEqual(dom.imgs()[0]?.getAttribute('src'), 'blob:user-a:SYNTH-1');
    releases[2]();
    await flush();
    assert.equal(dom.imgs()[0].getAttribute('src'), 'blob:user-b:SYNTH-1');
    assert.equal(revoked.includes('blob:user-b:SYNTH-1'), false, 'the live account blob stays reachable');
  });
});

test('a stale or closed assignment stays locked until the replacement queue paints', async () => {
  for (const code of ['recalled_review_stale', 'recalled_review_closed']) {
    const { root, doc, handlers } = reviewerHarness();
    const calls = [];
    let releaseQueue = null;
    let holdQueue = false;
    const cloud = {
      reviewerMe: async () => ({ reviewer: true, agreed: true }),
      reviewerQueue: () => holdQueue ? new Promise((resolve) => { releaseQueue = resolve; }) : Promise.resolve(queueOf(answer)),
      reviewerAnswer: () => { calls.push(code); return Promise.reject(Object.assign(new Error(code), { code })); }
    };
    mountReviewer({ root, doc, cloud, getSession: async () => ({ user: { id: 'user-a' } }), storage: { setItem() {}, removeItem() {} } });
    await flush();
    handlers.change(optionEvent('a'));
    handlers.change({ target: { name: 'rv-sure', value: '3', closest() { return null; } } });
    holdQueue = true;
    const saving = answerClick(handlers);
    await flush();
    assert.equal(calls.length, 1, code);
    assert.match(root.html, /Saving…/);
    const extra = answerClick(handlers);
    handlers['doc:keydown']({ key: 'Enter', target: { closest: () => null }, preventDefault() {} });
    tabClick(handlers, 'history');
    await flush();
    assert.equal(calls.length, 1, code + ' ignores Enter, a second click, and a tab change');
    assert.match(root.html, /Saving…/);
    assert.match(root.html, /First fictional stem/);
    assert.doesNotMatch(root.html, /Loading your history/);
    releaseQueue(queueOf({ ...answer, stem: 'Replacement fictional stem', assignmentId: 9 }));
    await flush();
    await saving;
    await extra;
    assert.match(root.html, /Replacement fictional stem/);
    assert.match(root.html, new RegExp('That question is no longer open \\(' + code + '\\)\\.'));
    assert.doesNotMatch(root.html, /Saving…/);
    assert.doesNotMatch(root.html, /is-selected/);
  }
});

test('a history request that never finishes cannot leave the reviewer busy', async () => {
  const { root, doc, handlers } = reviewerHarness();
  let queues = 0;
  const cloud = {
    reviewerMe: async () => ({ reviewer: true, agreed: true }),
    reviewerQueue: async () => queueOf({ ...answer, assignmentId: queues === 0 ? 7 : 11, stem: ++queues === 1 ? 'First fictional stem' : 'Queue refreshed past history' }),
    reviewerHistory: () => new Promise(() => {}),
    reviewerAway: async () => ({})
  };
  mountReviewer({ root, doc, cloud, getSession: async () => ({ user: { id: 'user-a' } }), storage: { setItem() {}, removeItem() {} } });
  await flush();
  tabClick(handlers, 'history');
  await flush();
  assert.match(root.html, /Loading your history/);
  root.querySelector = (sel) => sel === '[data-away-date]' ? { value: '2026-12-31' } : null;
  const saving = awayClick(handlers);
  await flush();
  tabClick(handlers, 'work');
  assert.match(root.html, /Queue refreshed past history/);
  assert.doesNotMatch(root.html, /Saving…/);
  assert.doesNotMatch(root.html, /<h2>Could not load<\/h2>/);
  await saving;
});

test('an older history response cannot interrupt a queue refresh or replace a newer history', async () => {
  const { root, doc, handlers } = reviewerHarness();
  const histories = [];
  let releaseQueue = null;
  let holdQueue = false;
  const cloud = {
    reviewerMe: async () => ({ reviewer: true, agreed: true }),
    reviewerQueue: () => holdQueue ? new Promise((resolve) => { releaseQueue = resolve; }) : Promise.resolve(queueOf(answer)),
    reviewerHistory: () => new Promise((resolve) => histories.push(resolve)),
    reviewerAway: async () => ({})
  };
  mountReviewer({ root, doc, cloud, getSession: async () => ({ user: { id: 'user-a' } }), storage: { setItem() {}, removeItem() {} } });
  await flush();
  assert.equal(histories.length, 0, 'opening the queue does not wait for history');
  tabClick(handlers, 'history');
  await flush();
  assert.equal(histories.length, 1);
  holdQueue = true;
  root.querySelector = (sel) => sel === '[data-away-date]' ? { value: '2026-12-31' } : null;
  const saving = awayClick(handlers);
  await flush();
  histories[0]({ items: [historyRow('Interrupted history stem')] });
  await flush();
  tabClick(handlers, 'work');
  assert.doesNotMatch(root.html, /Interrupted history stem/);
  assert.match(root.html, /Loading your history/);
  releaseQueue(queueOf({ ...answer, stem: 'Refreshed fictional stem', assignmentId: 12 }));
  await flush();
  await saving;
  assert.equal(histories.length, 2);
  assert.doesNotMatch(root.html, /Interrupted history stem/);
  assert.doesNotMatch(root.html, /Saving…/);
  holdQueue = false;
  const again = awayClick(handlers);
  await flush();
  await again;
  assert.equal(histories.length, 3);
  histories[2]({ items: [historyRow('Newer history stem')] });
  await flush();
  assert.match(root.html, /Newer history stem/);
  histories[1]({ items: [historyRow('Older history stem')] });
  await flush();
  assert.match(root.html, /Newer history stem/);
  assert.doesNotMatch(root.html, /Older history stem/);
});

test('two overlapping history reads keep the newer payload when the older one resolves last', async () => {
  const { root, doc, handlers } = reviewerHarness();
  const histories = [];
  const cloud = {
    reviewerMe: async () => ({ reviewer: true, agreed: true }),
    reviewerQueue: async () => queueOf(answer),
    reviewerHistory: () => new Promise((resolve) => histories.push(resolve))
  };
  mountReviewer({ root, doc, cloud, getSession: async () => ({ user: { id: 'user-a' } }), storage: { setItem() {}, removeItem() {} } });
  await flush();
  tabClick(handlers, 'history');
  tabClick(handlers, 'history');
  await flush();
  assert.equal(histories.length, 2);
  histories[1]({ items: [historyRow('Second history stem')] });
  await flush();
  assert.match(root.html, /Second history stem/);
  histories[0]({ items: [historyRow('First history stem')] });
  await flush();
  assert.match(root.html, /Second history stem/);
  assert.doesNotMatch(root.html, /First history stem/);
});

test('a history failure stays on the history tab and does not fail the queue', async () => {
  const { root, doc, handlers } = reviewerHarness();
  let queues = 0;
  const cloud = {
    reviewerMe: async () => ({ reviewer: true, agreed: true }),
    reviewerQueue: async () => queueOf({ ...answer, assignmentId: queues === 0 ? 7 : 13, stem: ++queues === 1 ? 'First fictional stem' : 'Queue after history error' }),
    reviewerHistory: async () => { throw Object.assign(new Error('down'), { code: 'history_down' }); },
    reviewerAway: async () => ({})
  };
  mountReviewer({ root, doc, cloud, getSession: async () => ({ user: { id: 'user-a' } }), storage: { setItem() {}, removeItem() {} } });
  await flush();
  tabClick(handlers, 'history');
  await flush();
  assert.match(root.html, /Could not load history \(history_down\)/);
  assert.match(root.html, /No answers yet/);
  assert.doesNotMatch(root.html, /<h2>Could not load<\/h2>/);
  assert.doesNotMatch(root.html, /Saving…/);
  root.querySelector = (sel) => sel === '[data-away-date]' ? { value: '2026-12-31' } : null;
  await awayClick(handlers);
  await flush();
  tabClick(handlers, 'work');
  assert.match(root.html, /Queue after history error/);
  assert.doesNotMatch(root.html, /<h2>Could not load<\/h2>/);
});

test('losing reviewer access, signing out, or disposing revokes cached images and does not paint a late queue', async () => {
  await withRevoke(async (revoked) => {
    const { root, doc, handlers } = reviewerHarness();
    const dom = attachImageDom(root);
    let session = { user: { id: 'user-a' } };
    let reviewer = true;
    let releaseQueue = null;
    let holdQueue = false;
    const loads = [];
    const cloud = {
      reviewerMe: async () => ({ reviewer, agreed: true }),
      reviewerQueue: () => holdQueue ? new Promise((resolve) => { releaseQueue = resolve; }) : Promise.resolve(queueOf({ ...pictured, stem: reviewer ? 'Visible fictional stem' : 'Hidden after revocation' })),
      reviewerAway: async () => ({}),
    };
    const loadImage = (img) => {
      const src = 'blob:' + (session?.user?.id || 'none') + ':' + img.getAttribute('data-qv');
      loads.push(src);
      img.setAttribute('src', src);
    };
    const dispose = mountReviewer({ root, doc, cloud, getSession: async () => session, loadImage, storage: { setItem() {}, removeItem() {} } });
    await flush();
    assert.deepEqual(loads, ['blob:user-a:SYNTH-1']);
    reviewer = false;
    root.querySelector = (sel) => sel === '[data-away-date]' ? { value: '2026-12-31' } : null;
    await awayClick(handlers);
    await flush();
    assert.match(root.html, /This account is not a reviewer/);
    assert.doesNotMatch(root.html, /Visible fictional stem/);
    assert.doesNotMatch(root.html, /Saving…/);
    assert.ok(revoked.includes('blob:user-a:SYNTH-1'));
    reviewer = true;
    const retry = handlers.click({ target: { closest: (sel) => sel === '[data-retry]' ? {} : null } });
    await flush();
    await retry;
    assert.deepEqual(loads, ['blob:user-a:SYNTH-1', 'blob:user-a:SYNTH-1'], 'revocation must not leave the old blob reusable');
    session = null;
    await awayClick(handlers);
    await flush();
    assert.match(root.html, /Sign in to review/);
    assert.doesNotMatch(root.html, /Visible fictional stem/);
    assert.equal(revoked.filter((url) => url === 'blob:user-a:SYNTH-1').length, 2);
    session = { user: { id: 'user-a' } };
    const returned = handlers.click({ target: { closest: (sel) => sel === '[data-retry]' ? {} : null } });
    await flush();
    await returned;
    assert.equal(loads.length, 3);
    const beforeDispose = revoked.length;
    holdQueue = true;
    const pending = awayClick(handlers);
    await flush();
    assert.match(root.html, /Saving…/);
    dispose();
    assert.ok(revoked.length > beforeDispose, 'dispose revokes the cached blob');
    releaseQueue(queueOf({ ...pictured, stem: 'Painted after dispose' }));
    await flush();
    await Promise.allSettled([pending]);
    assert.doesNotMatch(root.html, /Painted after dispose/);
  });
});
