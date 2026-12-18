// ADR-249/ADR-251: Founding Reviewer page (view and behaviour; reviewer.js boots it). A reviewer answers each assigned
// recalled question before the key is shown; on a mismatch they record "I was wrong", "The key is wrong" or "Unsure"
// with a source. The server never sends the key before the answer is saved. Reviewers cannot release, edit questions
// or see learner data. Tabs: To review, History (what the owner decided), Agreement.
// ADR-252: can't judge, source in parts, explanation rating, away-until.
import { skeleton } from './learner-states.js';

const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const para = (t) => e(t).replace(/\n+/g, '<br>');
const SURE = [[1, 'Guessing'], [2, 'Fairly sure'], [3, 'Certain']];
const VERDICT = [['reviewer_wrong', 'I was wrong', 'The key is right'], ['key_wrong', 'The key is wrong', 'Source needed'], ['unsure', 'Unsure', 'Source needed']];
const REPORT_KINDS = [['incorrect', 'Something is incorrect'], ['outdated', 'Out of date (guideline changed)'], ['ambiguous', 'Ambiguous wording'], ['missing_context', 'Missing information or image'], ['other', 'Something else']];
const OUTCOME = { waiting: 'Waiting for the owner', key_kept: 'Owner kept the key', edited: 'Owner edited the question', released: 'Released to learners' };
export const REVIEWER_FLAG = 'mlos-reviewer-v1';
const day = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };

// Same-question redraws keep focus and scroll. A new assignment does not: the stem is the new landmark.
export function reviewerRedrawPlan(before, after) {
  const sameView = Boolean(before && before.phase === after.phase && before.tab === after.tab);
  if (sameView && before.assignmentId === after.assignmentId) return { focus: 'restore', scroll: 'restore' };
  if (after.phase === 'work' && after.tab === 'work' && after.assignmentId != null && (!sameView || before.assignmentId !== after.assignmentId)) return { focus: 'stem', scroll: 'stem' };
  if (sameView && after.assignmentId == null && before.assignmentId != null) return { focus: 'done', scroll: 'top' };
  if (before && before.phase === after.phase && before.tab !== after.tab) return { focus: 'tab', scroll: 'top' };
  return { focus: 'none', scroll: 'top' };
}

export function reviewerImageKey(qv, role, pos) {
  return String(qv ?? '') + '|' + String(role || 'prompt') + '|' + String(pos ?? '0');
}

export function filterHistoryItems(items, filter = {}) {
  return (items || []).filter((x) => {
    if (filter.outcome && x.outcome !== filter.outcome) return false;
    if (filter.matched === 'matched' && !x.matched) return false;
    if (filter.matched === 'differed' && x.matched) return false;
    return true;
  });
}

export function agreementMarkup({ readOnly = false, consentName = false, consentCertificate = true } = {}) {
  return '<h2>Founding Reviewer agreement</h2>' +
    '<ul class="rv-agreement"><li>Reviewing is voluntary and unpaid. You can stop at any time.</li>' +
    '<li>Questions you see are unreleased. Do not copy or share them. Each copy you see carries an invisible mark linked to your account.</li>' +
    '<li>Medretica may use and edit your answers, verdicts, reports and comments.</li>' +
    '<li>Medretica, not you, decides what is released to learners.</li></ul>' +
    (readOnly
      ? '<p>Your choices: ' + (consentName ? 'your name may be shown on questions you reviewed, once your registration is verified' : 'your name is not shown') + '; ' +
        (consentCertificate ? 'you would like a certificate' : 'no certificate') + '. To change these, ask the owner.</p>'
      : '<fieldset><legend>Your choices (you can change these later by asking the owner)</legend>' +
        '<label class="rv-check"><input type="checkbox" data-consent-name> Show my name on questions I reviewed (only after my registration is verified)</label>' +
        '<label class="rv-check"><input type="checkbox" data-consent-certificate checked> I would like a certificate of my reviewing</label></fieldset>' +
        '<p><button type="button" data-agree>I agree</button></p>');
}

function imagesMarkup(item) {
  return Array.from({ length: item.images || 0 }, (_, i) => '<button type="button" class="rv-image-button" data-zoom aria-label="Open image ' + (i + 1) + ' larger">' +
    '<img class="rv-image" alt="Question image ' + (i + 1) + '" data-qv="' + e(item.questionVersionId) + '" data-role="prompt" data-pos="' + i + '"></button>').join('');
}

function reportMarkup(s) {
  return '<details class="rv-report"' + (s.reportOpen ? ' open' : '') + ' data-report-details><summary>Report another problem</summary>' +
    '<p class="muted">Even if the key is right: a typo, an unclear image, outdated content.</p>' +
    '<label>What is wrong? <select data-report-kind>' + REPORT_KINDS.map(([v, t]) => '<option value="' + v + '"' + (s.reportKind === v ? ' selected' : '') + '>' + e(t) + '</option>').join('') + '</select></label>' +
    '<label>Details (optional) <textarea rows="2" data-report-details-text maxlength="4000">' + e(s.reportText || '') + '</textarea></label>' +
    '<p><button type="button" class="secondary" data-report-send>Send report</button></p></details>';
}

// ADR-252: one tap on the explanation, after answering.
// ADR-253: "Unclear" asks what is wrong: common problems to tick and/or a note. One of them is required.
export const EXPLANATION_ISSUES = [['why_key', 'Doesn’t explain why the key is right'], ['why_not_others', 'Doesn’t explain why the other options are wrong'],
  ['wrong_or_outdated', 'Wrong or out of date'], ['confusing', 'Confusing or too long'], ['missing_data', 'Missing a value, image or reference']];
export function rateMarkup(assignmentId, rated, unclear = null) {
  if (rated?.[assignmentId]) return '<p class="muted rv-rate">Thanks: you rated the explanation ' + e(rated[assignmentId]) + '.</p>';
  if (unclear?.id === assignmentId) {
    return '<fieldset class="rv-unclear"><legend>What is wrong with the explanation?</legend>' +
      EXPLANATION_ISSUES.map(([v, t]) => '<label class="rv-check"><input type="checkbox" data-unclear-issue value="' + v + '"' + ((unclear.issues || []).includes(v) ? ' checked' : '') + '> ' + e(t) + '</label>').join('') +
      '<label>Say what is wrong or what is missing <textarea rows="3" maxlength="1000" data-unclear-note>' + e(unclear.note || '') + '</textarea></label>' +
      (unclear.error ? '<p class="field-error" role="alert">' + e(unclear.error) + '</p>' : '') +
      '<p class="rv-rate"><button type="button" data-unclear-send data-rate-id="' + e(assignmentId) + '">Send</button> <button type="button" class="text-button" data-unclear-cancel>Cancel</button></p></fieldset>';
  }
  return '<p class="rv-rate"><span>Was the explanation clear?</span> <button type="button" class="secondary" data-rate="clear" data-rate-id="' + e(assignmentId) + '">Clear</button> ' +
    '<button type="button" class="secondary" data-rate="unclear" data-rate-id="' + e(assignmentId) + '">Unclear</button></p>';
}
function lastMarkup(last, rated, unclear) {
  if (!last?.explanation) return '';
  return '<section class="rv-last" aria-label="Your last answer"><p>✓ Your last answer matched the key.</p><details><summary>Explanation</summary><p>' + para(last.explanation) + '</p></details>' + rateMarkup(last.assignmentId, rated, unclear) + '</section>';
}
function awayMarkup(me, s) {
  return '<details class="rv-away"' + (s.awayOpen ? ' open' : '') + '><summary>' + (me?.awayUntil ? 'Paused until ' + e(day(me.awayUntil + 'T00:00:00Z')) : 'Taking a break?') + '</summary>' +
    (me?.awayUntil ? '<p>No new questions are sent to you until then. Questions already here stay.</p><p><button type="button" class="secondary" data-away-clear>I’m back</button></p>'
      : '<p class="muted">Pause new questions until a date. Questions already here stay.</p><label>Until <input type="date" data-away-date value="' + e(s.awayDate || '') + '"></label> <button type="button" class="secondary" data-away-save>Pause</button>') + '</details>';
}

export function itemMarkup(item, s) {
  const chips = (item.overdue ? '<span class="rv-chip rv-chip-warn">Overdue</span>' : '') + (item.recheck ? '<span class="rv-chip rv-chip-recheck">Re-check: you saw an earlier version</span>' : '');
  const head = '<p class="rv-eyebrow"><span>' + e(item.label) + '</span>' + chips + '</p><h2 id="rv-stem" tabindex="-1" class="rq-stem rv-stem">' + para(item.stem) + '</h2>' + imagesMarkup(item);
  if (item.stage === 'answer') {
    const ready = Boolean(s.choice && s.sure);
    return '<div class="rv-card"><article class="rv-item" aria-labelledby="rv-stem">' + head +
      '<fieldset class="rv-options"><legend>Your answer <span class="muted">(keys 1–' + item.options.length + ')</span></legend>' + item.options.map((o, i) =>
        '<label class="rv-option' + (s.choice === o.optionId ? ' is-selected' : '') + '"><input type="radio" name="rv-option" value="' + e(o.optionId) + '"' + (s.choice === o.optionId ? ' checked' : '') + (s.busy ? ' disabled' : '') + '>' +
        '<span class="rv-key" aria-hidden="true">' + (i + 1) + '</span><span>' + e(o.text) + '</span></label>').join('') + '</fieldset>' +
      '<fieldset class="rv-sure"><legend>How sure are you?</legend><div class="button-row">' + SURE.map(([v, t]) => '<label class="confidence-choice"><input type="radio" name="rv-sure" value="' + v + '"' + (s.sure === v ? ' checked' : '') + (s.busy ? ' disabled' : '') + '><span>' + t + '</span></label>').join('') + '</div></fieldset>' +
      '<p class="rv-cant"><button type="button" class="text-button" data-cant-judge' + (s.busy ? ' disabled' : '') + '>Can’t judge this</button> <span class="muted">Outside your knowledge? Send it back instead of guessing.</span></p>' +
      reportMarkup(s) +
      '</article><div class="rv-bar"><span class="muted">' + (s.busy ? 'Saving…' : ready ? 'Enter saves' : s.choice ? 'Choose how sure you are' : 'Choose an answer') + '</span><button type="button" data-answer' + (ready && !s.busy ? '' : ' aria-disabled="true" disabled') + '>' + (s.busy ? 'Saving…' : 'Save and show the key') + '</button></div></div>';
  }
  const text = (id) => item.options.find((o) => o.optionId === id)?.text ?? '';
  const shown = (id) => { const i = item.options.findIndex((o) => o.optionId === id); return e(i >= 0 ? String(i + 1) : id); };
  const needSource = s.verdict && s.verdict !== 'reviewer_wrong';
  const sourceFields = '<fieldset class="rv-source"><legend>Source' + (needSource ? ' (required)' : ' (optional)') + '</legend>' +
      '<label>Book or guideline <input data-source list="rv-sources" autocomplete="off" value="' + e(s.source || '') + '"' + (needSource ? ' required aria-required="true"' : '') + '></label>' +
      '<label>Edition or year <input data-source-edition autocomplete="off" value="' + e(s.edition || '') + '" placeholder="9e or 2024"></label>' +
      '<label>Page or section <input data-source-locator autocomplete="off" value="' + e(s.locator || '') + '" placeholder="p 410"></label></fieldset>' +
    '<datalist id="rv-sources">' + (s.sources || []).map((x) => '<option value="' + e(x) + '"></option>').join('') + '</datalist>' +
    (s.sourceError ? '<p class="field-error" role="alert">' + e(s.sourceError) + '</p>' : '') +
    '<label>Comment (optional) <input data-comment autocomplete="off" value="' + e(s.comment || '') + '"></label>';
  return '<div class="rv-card"><article class="rv-item" aria-labelledby="rv-stem">' + head +
    '<h3 id="rv-v-title" class="rv-subhead">Your answer differs from the key</h3>' +
    '<p class="rv-result rv-result-wrong"><span aria-hidden="true">✗</span> You chose <b>' + shown(item.chosenOptionId) + ')</b> ' + e(text(item.chosenOptionId)) + '</p>' +
    '<p class="rv-result rv-result-right"><span aria-hidden="true">✓</span> The key says <b>' + shown(item.answerOptionId) + ')</b> ' + e(text(item.answerOptionId)) + '</p>' +
    (item.explanation ? '<details class="rv-explanation"' + (s.explanationOpen === false ? '' : ' open') + '><summary>Explanation</summary><p>' + para(item.explanation) + '</p>' + rateMarkup(item.assignmentId, s.rated, s.unclear) + '</details>' : '') +
    '<fieldset class="rv-verdicts"><legend>What do you think now?</legend>' + VERDICT.map(([v, t, sub]) =>
      '<label class="rv-verdict' + (s.verdict === v ? ' is-selected' : '') + '"><input type="radio" name="rv-verdict" value="' + v + '"' + (s.verdict === v ? ' checked' : '') + (s.busy ? ' disabled' : '') + '><b>' + e(t) + '</b><small>' + e(sub) + '</small></label>').join('') + '</fieldset>' +
    (s.verdict ? sourceFields : '') +
    reportMarkup(s) +
    '</article><div class="rv-bar"><span class="muted">' + (s.busy ? 'Saving…' : s.verdict ? '' : 'Choose one') + '</span><button type="button" data-verdict' + (s.verdict && !s.busy ? '' : ' aria-disabled="true" disabled') + '>' + (s.busy ? 'Saving…' : 'Save') + '</button></div></div>';
}

export function historyMarkup(h) {
  if (!h) return skeleton('results', 'Loading your history');
  if (!h.items.length) return '<div class="state-block state-block-empty"><h2>No answers yet</h2><p>Questions you answer appear here with what the owner decided.</p></div>';
  const filter = h.filter || {};
  const opt = (value, label, current) => '<option value="' + e(value) + '"' + (current === value ? ' selected' : '') + '>' + e(label) + '</option>';
  const controls = '<form class="rv-history-filter"><label>Owner decision <select data-history-outcome>' + opt('', 'All', filter.outcome || '') +
    Object.entries(OUTCOME).map(([k, label]) => opt(k, label, filter.outcome || '')).join('') + '</select></label><label>Your answer <select data-history-match>' +
    opt('', 'All', filter.matched || '') + opt('matched', 'Matched the key', filter.matched || '') + opt('differed', 'Differed from the key', filter.matched || '') + '</select></label></form>';
  const items = filterHistoryItems(h.items, filter);
  if (!items.length) return controls + '<div class="state-block state-block-empty"><h2>Nothing matches</h2><p>Change the filter to see other answers.</p></div>';
  return controls + '<ul class="rv-history">' + items.map((x) => '<li><p class="rv-eyebrow"><span>' + e(x.label) + ' · ' + e(day(x.answeredAt)) + '</span><span class="rv-chip' + (x.outcome === 'waiting' ? '' : ' rv-chip-done') + '">' + e(OUTCOME[x.outcome] || x.outcome) + '</span></p>' +
    '<p>' + e(x.stem) + '</p>' +
    '<p class="rv-result ' + (x.matched ? 'rv-result-right' : 'rv-result-wrong') + '"><span aria-hidden="true">' + (x.matched ? '✓' : '✗') + '</span> You chose ' + e(x.chosenOptionId) + ') ' + e(x.chosenText) +
      (x.matched ? '' : ' · key ' + e(x.answerOptionId) + ') ' + e(x.answerText)) + '</p>' +
    (x.verdict ? '<p class="muted">You said: ' + e({ reviewer_wrong: 'I was wrong', key_wrong: 'the key is wrong', unsure: 'unsure' }[x.verdict]) + (x.source ? ' · ' + e(x.source) : '') + '</p>' : '') +
    (x.ownerNote ? '<p class="muted">Owner’s note: ' + e(x.ownerNote) + '</p>' : '') + '</li>').join('') + '</ul>';
}

function summaryMarkup(q) {
  const total = q.done + q.open;
  return '<div class="rv-summary"><p><b>' + e(q.done) + '</b> of ' + e(total) + ' done' + (q.doneThisWeek ? ' · ' + e(q.doneThisWeek) + ' this week' : '') + '</p>' +
    (q.nextDueAt ? '<p class="muted">Next due ' + e(day(q.nextDueAt)) + '</p>' : '') + '</div>' +
    '<progress class="rv-progress" max="' + Math.max(1, total) + '" value="' + e(q.done) + '" aria-label="' + e(q.done + ' of ' + total + ' done') + '"></progress>';
}

const TABS = [['work', 'To review'], ['history', 'History'], ['agreement', 'Agreement']];
export function pageMarkup(st, signInHref = '/web/account.html') {
  const title = '<h1>Review questions</h1>';
  if (st.phase === 'loading') return title + skeleton('question', 'Loading your questions');
  if (st.phase === 'signed-out') return title + '<div class="state-block state-block-empty"><h2>Sign in to review</h2><p>Use the account you gave the owner.</p><p><a class="button" href="' + e(signInHref) + '">Sign in</a></p></div>';
  // ADR-255: an invite for this account's email waits only for the email to be confirmed.
  if (st.phase === 'not-reviewer' && st.me?.inviteWaiting === 'confirm_email') return title + '<div class="state-block state-block-empty"><h2>Your reviewer invite is waiting</h2><p>Confirm your email from the message Medretica sent you, then reload this page.</p></div>';
  if (st.phase === 'not-reviewer') return title + '<div class="state-block state-block-empty"><h2>This account is not a reviewer</h2><p>If you were invited, check that you signed in with the email you gave the owner. Otherwise, ask the owner to add this account.</p></div>';
  if (st.phase === 'agree') return title + agreementMarkup();
  if (st.phase === 'error') return title + '<div class="state-block state-block-error" role="alert"><h2>Could not load</h2><p>' + e(st.error) + '. Check your connection.</p><p><button type="button" class="secondary" data-retry>Try again</button></p></div>';
  const tabs = '<nav class="rv-tabs" aria-label="Reviewer sections">' + TABS.map(([id, t]) => '<button type="button" data-tab="' + id + '"' + (st.tab === id ? ' aria-current="page"' : '') + '>' + t + '</button>').join('') + '</nav>';
  const message = st.message ? '<p role="status" class="rv-message">' + e(st.message) + '</p>' : '';
  if (st.tab === 'history') return title + tabs + message + historyMarkup(st.history ? { ...st.history, filter: st.historyFilter || st.history.filter } : st.history);
  if (st.tab === 'agreement') return title + tabs + agreementMarkup({ readOnly: true, consentName: st.me?.consentName, consentCertificate: st.me?.consentCertificate });
  const q = st.queue, item = q.items[0];
  const paused = st.me?.awayUntil ? '<p class="rv-paused" role="status">Paused until ' + e(day(st.me.awayUntil + 'T00:00:00Z')) + '. New questions wait. Questions already here stay.</p>' : '';
  return title + tabs + summaryMarkup(q) + paused + message +
    (item ? itemMarkup(item, { ...st, sources: q.sources })
      : '<div class="state-block state-block-empty"><h2 id="rv-done" tabindex="-1">All done for now</h2><p>Thank you. New questions appear here when the owner assigns them.</p><p><button type="button" class="secondary" data-tab="history">See your history</button></p></div>') +
    lastMarkup(st.last, st.rated, st.unclear) +
    awayMarkup(st.me, st);
}

export function mountReviewer({ root, cloud, getSession, loadImage = null, signInHref = '/web/account.html', storage = globalThis.localStorage, doc = globalThis.document }) {
  let st = { phase: 'loading', tab: 'work', queue: null, history: null, historyFilter: { outcome: '', matched: '' }, me: null, choice: null, sure: null, verdict: null, source: '', comment: '', sourceError: '',
    reportOpen: false, reportKind: 'incorrect', reportText: '', message: '', busy: false, last: null, rated: {}, unclear: null, edition: '', locator: '', awayOpen: false, awayDate: '', explanationOpen: true };
  let painted = { phase: st.phase, tab: st.tab, assignmentId: null };
  const imageSrc = new Map();
  const flag = (on) => { try { if (on) storage?.setItem(REVIEWER_FLAG, '1'); else storage?.removeItem(REVIEWER_FLAG); } catch { /* storage may be unavailable */ } };
  const cssValue = (v) => String(v ?? '').replace(/["\\]/g, '\\$&');
  const currentId = () => (st.phase === 'work' && st.tab === 'work' ? (st.queue?.items?.[0]?.assignmentId ?? null) : null);
  const scroller = () => {
    const page = root.querySelector?.('.reviewer-page');
    if (page && page.scrollHeight > page.clientHeight + 1) return page;
    return doc?.scrollingElement || doc?.documentElement || null;
  };
  const scrollY = () => scroller()?.scrollTop ?? 0;
  const setScroll = (y) => { const node = scroller(); if (node) node.scrollTop = y; };
  const focusSelector = (node) => {
    if (!node || !root.contains?.(node)) return null;
    if (node.name === 'rv-option' || node.name === 'rv-sure' || node.name === 'rv-verdict') return 'input[name="' + node.name + '"][value="' + cssValue(node.value) + '"]';
    if (node.hasAttribute?.('data-tab')) return '[data-tab="' + cssValue(node.getAttribute('data-tab')) + '"]';
    if (node.hasAttribute?.('data-rate')) return '[data-rate="' + cssValue(node.getAttribute('data-rate')) + '"][data-rate-id="' + cssValue(node.getAttribute('data-rate-id')) + '"]';
    if (node.hasAttribute?.('data-unclear-issue')) return '[data-unclear-issue][value="' + cssValue(node.value) + '"]';
    const attr = ['data-answer', 'data-verdict', 'data-cant-judge', 'data-report-send', 'data-away-save', 'data-away-clear', 'data-retry', 'data-unclear-send', 'data-unclear-cancel', 'data-source', 'data-source-edition', 'data-source-locator', 'data-comment', 'data-report-details-text', 'data-report-kind', 'data-unclear-note', 'data-away-date'].find((a) => node.hasAttribute?.(a));
    if (attr) return '[' + attr + ']';
    if (node.tagName === 'SUMMARY') {
      const det = node.parentElement;
      if (det?.classList.contains('rv-explanation')) return '.rv-explanation summary';
      if (det?.classList.contains('rv-away')) return '.rv-away summary';
      if (det?.hasAttribute('data-report-details')) return '[data-report-details] summary';
      if (det?.closest('.rv-last')) return '.rv-last summary';
    }
    return null;
  };
  const rememberImages = () => {
    for (const img of root.querySelectorAll?.('img[data-qv]') || []) {
      const src = img.getAttribute('src');
      if (src) imageSrc.set(reviewerImageKey(img.getAttribute('data-qv'), img.getAttribute('data-role'), img.getAttribute('data-pos')), src);
    }
  };
  const paintImages = () => {
    if (!loadImage) return;
    for (const img of root.querySelectorAll('img[data-qv]')) {
      const key = reviewerImageKey(img.getAttribute('data-qv'), img.getAttribute('data-role'), img.getAttribute('data-pos'));
      const known = imageSrc.get(key);
      if (known === 'failed') { img.alt = 'Image could not load'; continue; }
      if (known) { img.setAttribute('src', known); continue; }
      Promise.resolve(loadImage(img)).then(() => { const src = img.getAttribute('src'); if (src) imageSrc.set(key, src); }).catch(() => { imageSrc.set(key, 'failed'); img.alt = 'Image could not load'; });
    }
  };
  const placeFocus = (selector) => {
    if (!selector) return null;
    const node = root.querySelector(selector);
    if (!node || node.disabled) return null;
    node.focus?.({ preventScroll: true });
    const rect = node.getBoundingClientRect?.();
    const bar = root.querySelector('.rv-bar')?.getBoundingClientRect?.();
    const viewH = doc?.documentElement?.clientHeight || 0;
    const covered = Boolean(rect && bar && rect.bottom > bar.top + 4 && rect.top < bar.bottom);
    const outside = Boolean(rect && viewH && (rect.bottom < 0 || rect.top > viewH - 4));
    if (covered || outside) node.scrollIntoView?.({ block: 'nearest' });
    return node;
  };
  const render = (hint = {}) => {
    const next = { phase: st.phase, tab: st.tab, assignmentId: currentId() };
    const plan = reviewerRedrawPlan(painted, next);
    const selector = hint.focusSelector || (plan.focus === 'restore' ? focusSelector(doc?.activeElement) : null);
    const caret = doc?.activeElement && root.contains?.(doc.activeElement) && 'selectionStart' in doc.activeElement ? { start: doc.activeElement.selectionStart, end: doc.activeElement.selectionEnd } : null;
    const y = plan.scroll === 'restore' && !hint.notice ? scrollY() : 0;
    rememberImages();
    root.innerHTML = '<main id="main" class="account-page reviewer-page">' + pageMarkup(st, signInHref) + '</main>';
    paintImages();
    const viewerOpen = Boolean(doc?.querySelector?.('dialog.media-viewer[open]'));
    if (!viewerOpen) {
      if (hint.notice && st.sourceError) placeFocus('[data-source]');
      else if (selector) {
        const node = placeFocus(selector);
        if (node && caret && node.setSelectionRange && caret.start != null) { try { node.setSelectionRange(caret.start, caret.end); } catch { /* type=date and some inputs reject a range */ } }
      } else if (plan.focus === 'stem') placeFocus('#rv-stem');
      else if (plan.focus === 'done') placeFocus('#rv-done');
      else if (plan.focus === 'tab') placeFocus('[data-tab="' + cssValue(st.tab) + '"]');
    }
    if (hint.notice) root.querySelector('.rv-message, .field-error')?.scrollIntoView?.({ block: 'nearest' });
    else if (plan.scroll === 'restore') setScroll(y);
    else if (plan.scroll === 'stem') root.querySelector('#rv-stem')?.scrollIntoView?.({ block: 'start' });
    else if (plan.scroll === 'top') setScroll(0);
    painted = next;
  };
  const fresh = () => ({ choice: null, sure: null, verdict: null, source: '', edition: '', locator: '', comment: '', sourceError: '', reportOpen: false, reportKind: 'incorrect', reportText: '', awayDate: '', explanationOpen: true });
  async function load(message = '') {
    try {
      if (!(await getSession())) { st = { ...st, phase: 'signed-out' }; return render(); }
      const me = await cloud.reviewerMe();
      flag(me.reviewer);
      if (!me.reviewer) { st = { ...st, phase: 'not-reviewer', me }; return render(); }
      if (!me.agreed) { st = { ...st, phase: 'agree', me }; return render(); }
      st = { ...st, ...fresh(), me, phase: 'work', queue: await cloud.reviewerQueue(), history: null, message };
      if (st.tab === 'history') st.history = { ...(await cloud.reviewerHistory()), filter: st.historyFilter };
    } catch (err) { st = { ...st, phase: 'error', error: err?.code || err?.message || 'error' }; }
    render();
  }
  async function act(fn, done) {
    if (st.busy) return;
    st.busy = true;
    render();
    try { const r = await fn(); st.busy = false; return load(done(r)); }
    catch (err) {
      st.busy = false;
      const code = err?.code || err?.message || 'error';
      // The assignment is gone. Drop the unsaved answer so it cannot stick to the next question.
      if (code === 'recalled_review_stale' || code === 'recalled_review_closed') return load('That question is no longer open (' + code + ').');
      st.message = 'Not saved: ' + code + '. Try again.';
      render({ notice: true });
    }
  }
  const keepFields = () => {
    st.source = root.querySelector('[data-source]')?.value ?? st.source; st.comment = root.querySelector('[data-comment]')?.value ?? st.comment;
    st.edition = root.querySelector('[data-source-edition]')?.value ?? st.edition; st.locator = root.querySelector('[data-source-locator]')?.value ?? st.locator;
    st.reportText = root.querySelector('[data-report-details-text]')?.value ?? st.reportText; st.reportKind = root.querySelector('[data-report-kind]')?.value ?? st.reportKind;
    st.reportOpen = Boolean(root.querySelector('[data-report-details]')?.open);
    st.awayDate = root.querySelector('[data-away-date]')?.value ?? st.awayDate;
    const explanation = root.querySelector('.rv-explanation'); if (explanation) st.explanationOpen = explanation.open;
    const away = root.querySelector('.rv-away'); if (away) st.awayOpen = away.open;
  };
  const item = () => st.queue?.items?.[0];
  function saveAnswer() {
    const it = item(); if (!it || st.busy) return;
    keepFields();
    if (!st.choice || !st.sure) { st.message = st.choice ? 'Choose how sure you are.' : 'Choose an answer first.'; return render({ notice: true }); }
    const optionId = st.choice, confidence = st.sure, assignmentId = it.assignmentId;
    return act(async () => { const r = await cloud.reviewerAnswer({ assignmentId, optionId, confidence }); st.last = r.matched ? { assignmentId, explanation: r.explanation } : null; return r; },
      (r) => r.matched ? '' : 'Your answer differs from the key. Tell us what you think.');
  }
  function saveVerdict() {
    const it = item(); keepFields();
    if (!it || st.busy) return;
    if (!st.verdict) { st.message = 'Choose one of the three.'; return render({ notice: true }); }
    const work = st.source.trim(), edition = st.edition.trim(), locator = st.locator.trim(), comment = st.comment.trim();
    const verdict = st.verdict, assignmentId = it.assignmentId;
    if (verdict !== 'reviewer_wrong' && work.length < 2) { st.sourceError = 'Add a source: the book or guideline, with edition or year.'; return render({ notice: true }); }
    const sourceParts = work ? { work, ...(edition ? { edition } : {}), ...(locator ? { locator } : {}) } : null;
    st.last = null;
    return act(() => cloud.reviewerVerdict({ assignmentId, verdict, ...(sourceParts ? { sourceParts } : {}), ...(comment ? { comment } : {}) }), () => 'Saved. Thank you.');
  }
  async function sendReport() {
    const it = item(); keepFields(); if (!it || st.busy) return;
    const reportKind = st.reportKind, details = st.reportText.trim(), assignmentId = it.assignmentId;
    st.busy = true;
    render();
    try {
      await cloud.reviewerReport({ assignmentId, reportKind, ...(details ? { details } : {}) });
      st = { ...st, busy: false, reportOpen: false, reportText: '', message: 'Report sent to the owner. Carry on with the question.' };
    } catch (err) { st = { ...st, busy: false, message: err?.code === 'learner_content_report_already_submitted' ? 'You already reported this question.' : 'Report not sent: ' + (err?.code || err?.message || 'error') + '.' }; }
    render({ notice: true });
  }
  function zoom(btn) {
    const img = btn.querySelector('img'); if (!img?.src || !doc) return;
    let viewer = doc.querySelector('dialog.media-viewer');
    if (!viewer) { viewer = doc.createElement('dialog'); viewer.className = 'media-viewer'; doc.body.append(viewer); viewer.addEventListener('click', () => viewer.close()); }
    viewer.innerHTML = '<form method="dialog" class="media-viewer-bar"><button type="submit" class="secondary">Close</button></form><img class="media-viewer-image" alt="' + e(img.alt) + '" src="' + e(img.src) + '">';
    viewer.showModal?.();
  }
  const click = async (ev) => {
    if (ev.target.closest('[data-retry]')) { st.phase = 'loading'; render(); return load(); }
    const tab = ev.target.closest('[data-tab]');
    if (tab) {
      keepFields(); st.tab = tab.getAttribute('data-tab'); st.message = ''; render();
      if (st.tab === 'history' && !st.history) { try { st.history = { ...(await cloud.reviewerHistory()), filter: st.historyFilter }; } catch (err) { st.message = 'Could not load history (' + (err?.code || 'error') + ').'; st.history = { items: [], filter: st.historyFilter }; } render(); }
      return;
    }
    if (ev.target.closest('[data-agree]')) {
      const consentName = Boolean(root.querySelector('[data-consent-name]')?.checked), consentCertificate = Boolean(root.querySelector('[data-consent-certificate]')?.checked);
      return act(() => cloud.reviewerAgree({ consentName, consentCertificate }), () => 'Thank you. Your first questions are below.');
    }
    const z = ev.target.closest('[data-zoom]'); if (z) return zoom(z);
    if (ev.target.closest('[data-unclear-cancel]')) { keepFields(); st.unclear = null; return render(); }
    const send = ev.target.closest('[data-unclear-send]');
    if (send) {
      keepFields();
      const id = Number(send.getAttribute('data-rate-id'));
      const issues = [...root.querySelectorAll('[data-unclear-issue]:checked')].map((x) => x.value);
      const note = (root.querySelector('[data-unclear-note]')?.value || '').trim();
      if (!issues.length && !note) { st.unclear = { id, issues, note, error: 'Tick at least one problem or say what is wrong.' }; return render(); }
      try { const r = await cloud.reviewerRate({ assignmentId: id, rating: 'unclear', ...(issues.length ? { issues } : {}), ...(note ? { note } : {}) }); st.rated = { ...st.rated, [id]: r.rating }; st.unclear = null; }
      catch (err) { st.unclear = { id, issues, note, error: 'Not saved: ' + (err?.code || 'error') + '.' }; }
      return render();
    }
    const rate = ev.target.closest('[data-rate]');
    if (rate) {
      const id = Number(rate.getAttribute('data-rate-id')), rating = rate.getAttribute('data-rate');
      keepFields();
      if (rating === 'unclear') { st.unclear = { id, issues: [], note: '' }; return render(); }
      try { const r = await cloud.reviewerRate({ assignmentId: id, rating }); st.rated = { ...st.rated, [id]: r.rating }; } catch (err) { st.message = 'Rating not saved: ' + (err?.code || 'error') + '.'; }
      return render();
    }
    if (ev.target.closest('[data-cant-judge]')) {
      const it = item(); if (!it) return;
      st.last = null;
      return act(() => cloud.reviewerCantJudge({ assignmentId: it.assignmentId }), () => 'Sent back to the owner. Thank you for not guessing.');
    }
    if (ev.target.closest('[data-away-save]')) {
      const date = root.querySelector('[data-away-date]')?.value || '';
      if (!date) { st.message = 'Choose a date.'; st.awayOpen = true; return render(); }
      return act(() => cloud.reviewerAway(date), () => 'Paused. No new questions until then.');
    }
    if (ev.target.closest('[data-away-clear]')) return act(() => cloud.reviewerAway(null), () => 'Welcome back.');
    if (ev.target.closest('[data-report-send]')) return sendReport();
    if (ev.target.closest('[data-answer]')) return saveAnswer();
    if (ev.target.closest('[data-verdict]')) return saveVerdict();
  };
  const change = (ev) => {
    if (ev.target.matches?.('[data-history-outcome], [data-history-match]')) {
      st.historyFilter = { outcome: root.querySelector('[data-history-outcome]')?.value || '', matched: root.querySelector('[data-history-match]')?.value || '' };
      if (st.history) st.history = { ...st.history, filter: st.historyFilter };
      return render();
    }
    if (ev.target.name === 'rv-option') st.choice = ev.target.value;
    else if (ev.target.name === 'rv-sure') st.sure = Number(ev.target.value);
    else if (ev.target.name === 'rv-verdict') { keepFields(); st.verdict = ev.target.value; st.sourceError = ''; }
    else return;
    keepFields(); render();
  };
  const keydown = (ev) => {
    if (st.busy || st.phase !== 'work' || st.tab !== 'work' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target.closest?.('input[type="text"], input:not([type]), textarea, select')) return;
    const it = item(); if (!it) return;
    if (it.stage === 'answer' && /^[1-9]$/.test(ev.key) && it.options[Number(ev.key) - 1]) {
      ev.preventDefault(); keepFields();
      const optionId = it.options[Number(ev.key) - 1].optionId;
      st.choice = optionId;
      return render({ focusSelector: 'input[name="rv-option"][value="' + cssValue(optionId) + '"]' });
    }
    if (ev.key === 'Enter' && !ev.target.closest?.('button, summary, a')) { ev.preventDefault(); return it.stage === 'answer' ? saveAnswer() : saveVerdict(); }
  };
  const toggle = (ev) => {
    if (ev.target?.classList?.contains('rv-explanation')) st.explanationOpen = ev.target.open;
    if (ev.target?.classList?.contains('rv-away')) st.awayOpen = ev.target.open;
  };
  const keys = doc ?? root;
  root.addEventListener('click', click); root.addEventListener('change', change); root.addEventListener('toggle', toggle, true);
  root.addEventListener('submit', (ev) => { if (ev.target?.classList?.contains('rv-history-filter')) ev.preventDefault(); });
  keys.addEventListener('keydown', keydown);
  render(); load();
  return () => { root.removeEventListener('click', click); root.removeEventListener('change', change); root.removeEventListener('toggle', toggle, true); keys.removeEventListener('keydown', keydown); };
}
