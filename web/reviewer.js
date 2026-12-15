// ADR-249: Founding Reviewer page. A reviewer answers each assigned recalled question before the key is shown;
// on a mismatch they record "I was wrong", "The key is wrong" or "Unsure" with a source. The server never sends
// the key before the answer is saved. Reviewers cannot release, edit questions or see learner data.
import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudStudy } from '/src/adapters/cloud-study.js';
import { cloudConfig } from '/web/cloud-config.js';
import { accountEntryHref } from '/web/auth-return.js';

const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const para = (t) => e(t).replace(/\n+/g, '<br>');
const SURE = [[1, 'Guessing'], [2, 'Fairly sure'], [3, 'Certain']];

export function agreementMarkup() {
  return '<h1>Founding Reviewer agreement</h1>' +
    '<ul><li>Reviewing is voluntary and unpaid. You can stop at any time.</li>' +
    '<li>Questions you see are unreleased. Do not copy or share them.</li>' +
    '<li>Medretica may use and edit your answers, verdicts and comments.</li>' +
    '<li>Medretica, not you, decides what is released to learners.</li></ul>' +
    '<fieldset><legend>Your choices (you can change these later by asking the owner)</legend>' +
    '<label><input type="checkbox" data-consent-name> Show my name on questions I reviewed (only after my registration is verified)</label><br>' +
    '<label><input type="checkbox" data-consent-certificate checked> I would like a certificate of my reviewing</label></fieldset>' +
    '<p><button type="button" data-agree>I agree</button></p>';
}

export function itemMarkup(item, s) {
  const imgs = Array.from({ length: item.images || 0 }, (_, i) => '<img class="rv-image" alt="Question image ' + (i + 1) + '" data-qv="' + e(item.questionVersionId) + '" data-role="prompt" data-pos="' + i + '">').join('');
  const head = '<p class="muted">' + e(item.label) + (item.overdue ? ' · overdue' : '') + '</p><p class="rq-stem">' + para(item.stem) + '</p>' + imgs;
  if (item.stage === 'answer') {
    return '<article class="rv-item">' + head +
      '<fieldset><legend>Your answer</legend>' + item.options.map((o) => '<label class="rv-option"><input type="radio" name="rv-option" value="' + e(o.optionId) + '"' + (s.choice === o.optionId ? ' checked' : '') + '> <b>' + e(o.optionId) + ')</b> ' + e(o.text) + '</label>').join('') + '</fieldset>' +
      '<fieldset><legend>How sure are you?</legend>' + SURE.map(([v, t]) => '<label><input type="radio" name="rv-sure" value="' + v + '"' + (s.sure === v ? ' checked' : '') + '> ' + t + '</label>').join(' ') + '</fieldset>' +
      '<p><button type="button" data-answer' + (s.choice && s.sure ? '' : ' disabled') + '>Save answer and show the key</button></p></article>';
  }
  const text = (id) => item.options.find((o) => o.optionId === id)?.text ?? '';
  return '<article class="rv-item">' + head +
    '<p>You chose <b>' + e(item.chosenOptionId) + ')</b> ' + e(text(item.chosenOptionId)) + '. The key says <b>' + e(item.answerOptionId) + ')</b> ' + e(text(item.answerOptionId)) + '.</p>' +
    (item.explanation ? '<details><summary>Explanation</summary><p>' + para(item.explanation) + '</p></details>' : '') +
    '<fieldset><legend>What do you think now?</legend>' +
    [['reviewer_wrong', 'I was wrong; the key is right'], ['key_wrong', 'The key is wrong'], ['unsure', 'Unsure']].map(([v, t]) => '<label class="rv-option"><input type="radio" name="rv-verdict" value="' + v + '"' + (s.verdict === v ? ' checked' : '') + '> ' + t + '</label>').join('') + '</fieldset>' +
    '<label>Source (book + edition, or guideline + year)' + (s.verdict && s.verdict !== 'reviewer_wrong' ? ' — required' : '') + ' <input data-source autocomplete="off" value="' + e(s.source || '') + '"></label><br>' +
    '<label>Comment (optional) <input data-comment autocomplete="off" value="' + e(s.comment || '') + '"></label>' +
    '<p><button type="button" data-verdict' + (s.verdict ? '' : ' disabled') + '>Save</button></p></article>';
}

export function pageMarkup(st) {
  if (st.phase === 'loading') return '<h1>Review questions</h1><p>Loading…</p>';
  if (st.phase === 'signed-out') return '<h1>Review questions</h1><p>Sign in with the account you gave the owner.</p><p><a href="' + e(accountEntryHref('/web/reviewer.html')) + '">Sign in</a></p>';
  if (st.phase === 'not-reviewer') return '<h1>Review questions</h1><p>This account is not a reviewer. If you were invited, ask the owner to add this account.</p>';
  if (st.phase === 'agree') return agreementMarkup();
  if (st.phase === 'error') return '<h1>Review questions</h1><p role="alert">Could not load (' + e(st.error) + '). Try again later.</p>';
  const q = st.queue;
  const item = q.items[0];
  return '<h1>Review questions</h1><p>' + e(q.done) + ' done · ' + e(q.open) + ' to go.</p>' +
    (st.message ? '<p role="status">' + e(st.message) + '</p>' : '') +
    (item ? itemMarkup(item, st) : '<p>All done for now. Thank you. New questions appear here when the owner assigns them.</p>');
}

export function mountReviewer({ root, cloud, getSession, loadImage = null }) {
  let st = { phase: 'loading', queue: null, choice: null, sure: null, verdict: null, source: '', comment: '', message: '', busy: false };
  const render = () => {
    root.innerHTML = '<main id="main" class="account-page reviewer-page">' + pageMarkup(st) + '</main>';
    if (loadImage) for (const img of root.querySelectorAll('img[data-qv]')) loadImage(img).catch(() => { img.alt = 'Image could not load'; });
  };
  const fresh = () => ({ choice: null, sure: null, verdict: null, source: '', comment: '' });
  async function load(message = '') {
    try {
      if (!(await getSession())) { st = { ...st, phase: 'signed-out' }; return render(); }
      const me = await cloud.reviewerMe();
      if (!me.reviewer) { st = { ...st, phase: 'not-reviewer' }; return render(); }
      if (!me.agreed) { st = { ...st, phase: 'agree' }; return render(); }
      st = { ...st, ...fresh(), phase: 'work', queue: await cloud.reviewerQueue(), message };
    } catch (err) { st = { ...st, phase: 'error', error: err?.code || err?.message || 'error' }; }
    render();
  }
  async function act(fn, done) {
    if (st.busy) return; st.busy = true;
    try { const r = await fn(); st.busy = false; return load(done(r)); } catch (err) { st.busy = false; st.message = 'Not saved: ' + (err?.code || err?.message || 'error'); render(); }
  }
  const click = (ev) => {
    if (ev.target.closest('[data-agree]')) {
      const consentName = Boolean(root.querySelector('[data-consent-name]')?.checked), consentCertificate = Boolean(root.querySelector('[data-consent-certificate]')?.checked);
      return act(() => cloud.reviewerAgree({ consentName, consentCertificate }), () => 'Thank you. Your first questions are below.');
    }
    const item = st.queue?.items?.[0];
    if (ev.target.closest('[data-answer]') && item && st.choice && st.sure) {
      return act(() => cloud.reviewerAnswer({ assignmentId: item.assignmentId, optionId: st.choice, confidence: st.sure }), (r) => r.matched ? '✓ Your answer matches the key.' : 'Your answer differs from the key. Tell us what you think.');
    }
    if (ev.target.closest('[data-verdict]') && item && st.verdict) {
      const source = (root.querySelector('[data-source]')?.value || '').trim(), comment = (root.querySelector('[data-comment]')?.value || '').trim();
      if (st.verdict !== 'reviewer_wrong' && source.length < 3) { st.message = 'Add a source (book + edition, or guideline + year).'; return render(); }
      return act(() => cloud.reviewerVerdict({ assignmentId: item.assignmentId, verdict: st.verdict, ...(source ? { source } : {}), ...(comment ? { comment } : {}) }), () => 'Saved. Thank you.');
    }
  };
  const change = (ev) => {
    if (ev.target.name === 'rv-option') st.choice = ev.target.value;
    else if (ev.target.name === 'rv-sure') st.sure = Number(ev.target.value);
    else if (ev.target.name === 'rv-verdict') { st.verdict = ev.target.value; st.source = root.querySelector('[data-source]')?.value || ''; st.comment = root.querySelector('[data-comment]')?.value || ''; }
    else return;
    render();
  };
  root.addEventListener('click', click); root.addEventListener('change', change);
  render(); load();
  return () => { root.removeEventListener('click', click); root.removeEventListener('change', change); };
}

const root = typeof document === 'undefined' ? null : document.querySelector('#reviewer-app');
if (root) {
  const auth = createSupabaseAuth({ ...cloudConfig });
  const cloud = createCloudStudy({ ...cloudConfig, auth });
  mountReviewer({ root, cloud, getSession: () => auth.getSession(),
    loadImage: async (img) => { img.src = URL.createObjectURL(await cloud.recalledImage(img.dataset.qv, img.dataset.role, Number(img.dataset.pos))); } });
}
