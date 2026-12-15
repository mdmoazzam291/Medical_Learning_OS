// ADR-250/ADR-251: Admin › Reviewers. Founding Reviewers (ADR-249): add (by email or account ID), turn on or off,
// mark registration verified, preview and assign questions, see each reviewer's progress, overdue questions, a
// spot-check sample of agreements and the intake AI key check against reviewers. Approval of results stays in
// Admin › Questions (release tray). Owner-only routes; reviewers themselves use /reviewer.
// ADR-252: level, away-until, time to answer, can't-judge and unclear-explanation counts; extend, withdraw or reassign
// overdue work.
import { statusToken } from './admin-today-view.js';

const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const REVIEWER_LINK = 'https://medretica.com/reviewer';
const day = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };
const initials = (name) => String(name || '?').replace(/^dr\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const n = (v) => (Number.isFinite(v) ? v : 0);

export function inviteText(r) {
  return 'Hi ' + r.displayName + ', thank you for reviewing questions for Medretica.\n' +
    '1. Open ' + REVIEWER_LINK + ' and sign in (or create an account) with the email you gave me.\n' +
    '2. Read and accept the reviewer agreement.\n' +
    '3. Answer each question before the key is shown, then tell me if you think the key is wrong.';
}
export function reminderText(r, nextDueAt = null) {
  return 'Hi ' + r.displayName + ', you have ' + n(r.open) + ' Medretica question' + (n(r.open) === 1 ? '' : 's') + ' to review' +
    (n(r.overdue) ? ' (' + r.overdue + ' overdue)' : nextDueAt ? ' (next due ' + day(nextDueAt) + ')' : '') + '. ' + REVIEWER_LINK;
}

const metric = (label, value, context = '') => '<article class="owner-metric"><span>' + e(label) + '</span><strong>' + e(value) + '</strong>' + (context ? '<small>' + e(context) + '</small>' : '') + '</article>';

function cardMarkup(r, overdueByName) {
  const lastSeen = r.lastActiveAt ? 'last answered ' + day(r.lastActiveAt) : 'no answers yet';
  const counts = [n(r.answered) + ' of ' + n(r.assigned) + ' answered',
    r.answered ? 'matched the key ' + n(r.matched) + ' of ' + n(r.answered) : '',
    n(r.guessed) ? 'guessed ' + r.guessed : '',
    n(r.flagged) ? 'flagged ' + r.flagged + (n(r.keptOverObjection) ? ' (you kept the key ' + r.keptOverObjection + ')' : '') : '',
    n(r.overdue) ? 'overdue ' + r.overdue : '',
    n(r.cantJudge) ? 'couldn’t judge ' + r.cantJudge : '',
    r.medianSecondsToAnswer != null ? 'usually ' + (r.medianSecondsToAnswer < 90 ? r.medianSecondsToAnswer + ' s' : Math.round(r.medianSecondsToAnswer / 60) + ' min') + ' per question' : '',
    n(r.fastAnswers) ? r.fastAnswers + ' answered in under 15 s' : '',
    n(r.unclearExplanations) ? 'found ' + r.unclearExplanations + ' explanation' + (r.unclearExplanations === 1 ? '' : 's') + ' unclear' : ''].filter(Boolean).join(' · ');
  const nextDue = overdueByName.get(r.displayName) ?? null;
  return '<li class="rv-card" data-reviewer="' + e(r.userId) + '">' +
    '<div class="rv-card-head"><span class="rv-avatar" aria-hidden="true">' + e(initials(r.displayName)) + '</span>' +
    '<div><h3>' + e(r.displayName) + '</h3><p class="muted">' + e(r.level) + ' · ' + e(lastSeen) + (r.awayUntil ? ' · away until ' + e(day(r.awayUntil + 'T00:00:00Z')) : '') + '</p></div></div>' +
    '<p class="rv-card-status">' + statusToken(r.active ? 'ok' : 'unknown', r.active ? 'Active' : 'Off') + ' ' +
      statusToken(r.agreed ? 'ok' : 'warning', r.agreed ? 'Agreement accepted' : 'Agreement not yet') + ' ' +
      statusToken(r.verified ? 'ok' : 'warning', r.verified ? 'Registration verified' : 'Not verified') + '</p>' +
    (r.registrationNo ? '<p class="muted">Registration ' + e(r.registrationNo) + (r.consentName ? ' · name may be shown' : '') + '</p>' : '') +
    '<progress class="rv-progress" max="' + Math.max(1, n(r.assigned)) + '" value="' + n(r.answered) + '" aria-label="' + e(n(r.answered) + ' of ' + n(r.assigned) + ' answered') + '"></progress>' +
    '<p class="rv-counts">' + e(counts) + '</p>' +
    '<p class="rv-actions"><button type="button" class="secondary" data-rv-copy="reminder" data-rv-user="' + e(r.userId) + '"' + (nextDue ? ' data-rv-due="' + e(nextDue) + '"' : '') + '>Copy reminder</button> ' +
      '<button type="button" class="secondary" data-rv-copy="invite" data-rv-user="' + e(r.userId) + '">Copy invite</button> ' +
      '<button type="button" class="text-button" data-rv-toggle="' + e(r.userId) + '" data-active="' + (r.active ? '1' : '0') + '">' + (r.active ? 'Turn off' : 'Turn on') + '</button>' +
      (r.verified ? '' : ' <button type="button" class="text-button" data-rv-verify="' + e(r.userId) + '">Mark verified</button>') +
      ' <label class="rv-level">Level <select data-rv-level="' + e(r.userId) + '">' + ['L1', 'L2', 'L3', 'L4'].map((l) => '<option' + (r.level === l ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label></p></li>';
}

const AI_WORD = { agrees: 'AI said the key is right', disagrees: 'AI said the key is wrong', cannot_judge: 'AI could not judge', none: 'No AI check' };
function aiMarkup(ai) {
  const keys = Object.keys(ai || {});
  if (!keys.length) return '<p class="muted">Nothing to compare until reviewers answer.</p>';
  return '<div class="owner-table-wrap"><table class="owner-table rv-ai"><thead><tr><th scope="col">Intake AI check</th><th scope="col">Agreed</th><th scope="col">Guessed</th><th scope="col">Was wrong</th><th scope="col">Key is wrong</th><th scope="col">Unsure</th><th scope="col">Verdict awaited</th></tr></thead><tbody>' +
    keys.map((k) => { const x = ai[k]; return '<tr><th scope="row">' + e(AI_WORD[k] || k) + '</th><td>' + [x.agrees, x.guessed, x.reviewer_wrong, x.key_wrong, x.unsure, x.awaiting_verdict].map((v) => e(n(v))).join('</td><td>') + '</td></tr>'; }).join('') +
    '</tbody></table></div><p class="muted">Counts per reviewer answer. When reviewers find wrong keys the AI passed, the AI check cannot yet be trusted to sort questions on its own.</p>';
}

function addDialog(state) {
  return '<dialog class="rv-dialog" data-rv-dialog' + (state.addOpen ? ' open' : '') + ' aria-labelledby="rv-add-title"><form method="dialog" data-rv-add-form>' +
    '<h3 id="rv-add-title">Add a reviewer</h3><p class="muted">They need a Medretica account first. Use the email they signed up with, or their account ID from Learner accounts.</p>' +
    '<label>Email or account ID <input data-rv-id autocomplete="off" inputmode="email" required></label>' +
    '<label>Name shown to you <input data-rv-name autocomplete="off" placeholder="Dr A" required></label>' +
    '<label>Registration number (optional) <input data-rv-reg autocomplete="off"></label>' +
    (state.addError ? '<p class="field-error" role="alert">' + e(state.addError) + '</p>' : '') +
    '<p class="rv-dialog-actions"><button type="button" class="secondary" data-rv-add-cancel>Cancel</button> <button type="submit" data-rv-add>Add reviewer</button></p></form></dialog>';
}

export function reviewersAdminMarkup(state) {
  const list = state.reviewers, o = state.overview;
  if (!list) return '<div class="section-heading"><div><h2>Reviewers</h2></div></div><p class="muted" role="status">Loading reviewers…</p>';
  const overdue = o?.overdue ?? [];
  const nextDue = new Map(); for (const x of overdue) if (!nextDue.has(x.reviewer)) nextDue.set(x.reviewer, x.dueAt);
  const p = o?.pipeline ?? { unassigned: 0, waiting: 0, reviewed: 0, needsYou: 0 };
  const active = list.filter((r) => r.active).length;
  const stages = [['Not assigned', p.unassigned], ['With reviewers', p.waiting], ['Reviewed', p.reviewed], ['Needs you', p.needsYou]];
  const pre = state.preview;
  return '<div class="section-heading"><div><h2>Reviewers</h2><p>Founding Reviewers check recalled questions blind, before you release them. You approve their results in <a href="/web/admin.html#admin-questions">Questions</a>.</p></div>' +
      '<div><button type="button" data-rv-add-open>Add reviewer</button></div></div>' +
    (state.message ? '<p role="status" class="rv-message">' + e(state.message) + '</p>' : '') +
    (state.copyFallback ? '<label class="rv-copy-fallback">Copy this text <textarea readonly rows="4" data-rv-copy-text>' + e(state.copyFallback) + '</textarea></label>' : '') +
    '<div class="owner-metrics admin-stats">' + metric('Active reviewers', active, list.length - active ? (list.length - active) + ' turned off' : '') +
      metric('With reviewers', p.waiting, 'Assigned, not finished') + metric('Overdue', overdue.length, 'Never released automatically') + metric('Needs you', p.needsYou, 'Flags, guesses, disagreements') + '</div>' +
    '<ol class="rv-pipeline" aria-label="Review pipeline for questions in Admin preview">' + stages.map(([label, value]) => '<li><span>' + e(label) + '</span><strong>' + e(n(value)) + '</strong></li>').join('') + '</ol>' +
    (list.length ? '<ul class="card-grid rv-cards">' + list.map((r) => cardMarkup(r, nextDue)).join('') + '</ul>'
      : '<div class="state-block state-block-empty"><h3>Add your first reviewer</h3><p>Ask them to create a Medretica account, then add them here by email.</p></div>') +
    '<section class="rv-assign" aria-labelledby="rv-assign-title"><h3 id="rv-assign-title">Assign questions</h3>' +
      '<p class="muted">Assigns current preview questions not yet assigned. Guideline-dependent ones go to every active reviewer; the rest go to whoever has the fewest waiting. An edited question goes to a reviewer who has not seen its key.</p>' +
      '<p class="rv-assign-row"><label>Due in <input type="number" min="1" max="30" value="' + e(state.dueDays ?? 7) + '" data-rv-due> days</label> ' +
      '<button type="button" class="secondary" data-rv-preview>Preview</button>' +
      (pre ? ' <button type="button" data-rv-assign' + (pre.questions ? '' : ' disabled') + '>Assign ' + e(pre.questions) + '</button>' : '') + '</p>' +
      (pre ? '<p class="rv-preview" role="status">' + (pre.questions
        ? e(pre.questions + ' new · ' + pre.doubleChecked + ' to every reviewer · ' + pre.perReviewer.map((x) => x.displayName + ' ' + x.assigned).join(', ') +
          (pre.editedVersions ? ' · ' + pre.editedVersions + ' edited' + (pre.rechecks ? ' (' + pre.rechecks + ' re-check, not blind)' : '') : '') + ' · due ' + day(pre.dueAt))
        : 'Nothing new to assign.') + '</p>' : '') + '</section>' +
    '<section aria-labelledby="rv-overdue-title"><h3 id="rv-overdue-title">Overdue</h3>' + (overdue.length
      ? '<ul class="rv-list">' + overdue.map((x) => '<li><span class="muted">' + e(x.label) + ' · ' + e(x.reviewer) + ' · due ' + e(day(x.dueAt)) + '</span><br>' + e(x.stem) +
        (x.assignmentId ? '<p class="rv-actions"><button type="button" class="secondary" data-rv-change="extend" data-rv-assignment="' + e(x.assignmentId) + '">Give 3 more days</button> ' +
          '<button type="button" class="text-button" data-rv-change="withdraw" data-rv-assignment="' + e(x.assignmentId) + '">Withdraw</button>' +
          (list.some((r) => r.active && r.userId !== x.reviewerId) ? ' <label>Reassign to <select data-rv-to="' + e(x.assignmentId) + '">' +
            list.filter((r) => r.active && r.userId !== x.reviewerId).map((r) => '<option value="' + e(r.userId) + '">' + e(r.displayName) + '</option>').join('') + '</select></label> ' +
            '<button type="button" class="text-button" data-rv-change="reassign" data-rv-assignment="' + e(x.assignmentId) + '">Reassign</button>' : '') + '</p>' : '') + '</li>').join('') + '</ul>'
      : '<p class="muted">Nothing overdue.</p>') + '</section>' +
    '<details class="rv-spot"><summary>Spot-check agreements (' + e((o?.spotCheck ?? []).length) + ')</summary><p class="muted">About 1 in 10 agreements, at least one per reviewer. You see disagreements anyway; this is how you notice a reviewer who agrees with everything.</p>' +
      ((o?.spotCheck ?? []).length ? '<ul class="rv-list">' + o.spotCheck.map((x) => '<li><span class="muted">' + e(x.label) + ' · ' + e(x.reviewer) + (x.confidence === 3 ? ' · certain' : x.confidence === 2 ? ' · fairly sure' : ' · guessing') + '</span><br>' + e(x.stem) +
        '<br><span>Key: ' + e(x.key) + ') ' + e(x.keyText) + '</span></li>').join('') + '</ul>' : '<p class="muted">No agreements yet.</p>') + '</details>' +
    '<details class="rv-ai-block"><summary>Intake AI check against reviewers</summary>' + aiMarkup(o?.aiVsHuman) + '</details>' +
    '<p class="muted">Reviewer link: <code>' + REVIEWER_LINK + '</code></p>' + addDialog(state);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function mountReviewersAdmin({ root, reviewers, setReviewer, assignReview, changeAssignment = null }) {
  let state = { reviewers: null, overview: null, message: '', busy: false, preview: null, dueDays: 7, addOpen: false, addError: '', copyFallback: '' };
  const render = () => { root.innerHTML = reviewersAdminMarkup(state); if (state.addOpen) root.querySelector('[data-rv-id]')?.focus(); };
  async function load(message = state.message) {
    try { const r = await reviewers(); state = { ...state, reviewers: Array.isArray(r?.reviewers) ? r.reviewers : [], overview: r?.overview ?? null, message }; }
    catch (err) { state = { ...state, reviewers: [], message: 'Could not load reviewers (' + (err?.code || err?.message || 'error') + ').' }; }
    render();
  }
  async function act(fn, done) {
    if (state.busy) return; state.busy = true;
    try { const r = await fn(); state.busy = false; await load(done(r)); }
    catch (err) { state.busy = false; state.message = 'Not saved: ' + (err?.code || err?.message || 'error'); render(); }
  }
  const dueDays = () => { const d = Math.round(Number(root.querySelector('[data-rv-due]')?.value || 7)); return Math.min(30, Math.max(1, d || 7)); };
  const byId = (id) => state.reviewers?.find((r) => r.userId === id);
  async function addReviewer() {
    const val = (sel) => (root.querySelector(sel)?.value || '').trim();
    const who = val('[data-rv-id]'), displayName = val('[data-rv-name]'), registrationNo = val('[data-rv-reg]');
    if (!who || !displayName) { state.addError = 'Enter their email (or account ID) and a name.'; return render(); }
    const key = UUID.test(who) ? { userId: who } : who.includes('@') ? { email: who } : null;
    if (!key) { state.addError = 'That is neither an email nor an account ID.'; return render(); }
    if (state.busy) return; state.busy = true;
    try {
      const r = await setReviewer({ ...key, displayName, ...(registrationNo ? { registrationNo } : {}) });
      state.busy = false; state.addOpen = false; state.addError = '';
      const copied = await copy(inviteText(r));
      state.copyFallback = copied ? '' : inviteText(r);
      await load('Added ' + r.displayName + '. ' + (copied ? 'Invite message copied: paste it into WhatsApp.' : 'Copy the invite message below.'));
    } catch (err) {
      state.busy = false;
      state.addError = err?.code === 'recalled_reviewer_email_not_found' ? 'No account with that email. Ask them to create one first, then try again.'
        : err?.code === 'recalled_reviewer_self' ? 'You cannot add yourself.' : 'Not saved: ' + (err?.code || err?.message || 'error');
      render();
    }
  }
  const click = async (ev) => {
    if (ev.target.closest('[data-rv-add-open]')) { state = { ...state, addOpen: true, addError: '' }; return render(); }
    if (ev.target.closest('[data-rv-add-cancel]')) { state = { ...state, addOpen: false, addError: '' }; return render(); }
    if (ev.target.closest('[data-rv-add]')) { ev.preventDefault(); return addReviewer(); }
    const cp = ev.target.closest('[data-rv-copy]');
    if (cp) {
      const r = byId(cp.getAttribute('data-rv-user')); if (!r) return;
      const text = cp.getAttribute('data-rv-copy') === 'invite' ? inviteText(r) : reminderText(r, cp.getAttribute('data-rv-due'));
      const ok = await copy(text);
      state = { ...state, copyFallback: ok ? '' : text, message: ok ? 'Copied. Paste it into WhatsApp or a text message.' : 'Copy the text below.' };
      return render();
    }
    const tog = ev.target.closest('[data-rv-toggle]');
    if (tog) return act(() => setReviewer({ userId: tog.getAttribute('data-rv-toggle'), active: tog.getAttribute('data-active') !== '1' }), (r) => r.displayName + (r.active ? ' turned on.' : ' turned off.'));
    const ch = ev.target.closest('[data-rv-change]');
    if (ch && changeAssignment) {
      const assignmentId = Number(ch.getAttribute('data-rv-assignment')), action = ch.getAttribute('data-rv-change');
      const toUserId = action === 'reassign' ? root.querySelector('[data-rv-to="' + assignmentId + '"]')?.value : undefined;
      return act(() => changeAssignment({ assignmentId, action, ...(action === 'withdraw' ? {} : { dueDays: 3 }), ...(toUserId ? { toUserId } : {}) }),
        () => action === 'extend' ? 'Due date moved 3 days later.' : action === 'withdraw' ? 'Withdrawn. Assign again to give it to someone else.' : 'Reassigned, due in 3 days.');
    }
    const ver = ev.target.closest('[data-rv-verify]');
    if (ver) return act(() => setReviewer({ userId: ver.getAttribute('data-rv-verify'), verified: true }), (r) => r.displayName + ': registration marked verified.');
    if (ev.target.closest('[data-rv-preview]')) {
      const days = dueDays();
      if (state.busy) return; state.busy = true;
      try { state.preview = await assignReview(days, true); state.dueDays = days; state.message = ''; }
      catch (err) { state.message = 'Could not preview: ' + (err?.code === 'recalled_assign_no_reviewers' ? 'turn on at least one reviewer first.' : (err?.code || err?.message || 'error')); state.preview = null; }
      state.busy = false; return render();
    }
    if (ev.target.closest('[data-rv-assign]')) {
      const days = state.dueDays;
      return act(async () => { const r = await assignReview(days); state.preview = null; return r; }, (r) => 'Assigned ' + r.questions + ' questions (' + r.doubleChecked + ' to every reviewer).');
    }
  };
  const change = (ev) => {
    const lv = ev.target.closest('[data-rv-level]');
    if (lv) act(() => setReviewer({ userId: lv.getAttribute('data-rv-level'), level: lv.value }), (r) => r.displayName + ' is now ' + r.level + '.');
  };
  const submit = (ev) => { if (ev.target.closest('[data-rv-add-form]')) { ev.preventDefault(); addReviewer(); } };
  const keydown = (ev) => { if (ev.key === 'Escape' && state.addOpen) { state = { ...state, addOpen: false, addError: '' }; render(); } };
  root.addEventListener('click', click); root.addEventListener('submit', submit); root.addEventListener('keydown', keydown); root.addEventListener('change', change);
  render(); load('');
  return () => { root.removeEventListener('click', click); root.removeEventListener('submit', submit); root.removeEventListener('keydown', keydown); root.removeEventListener('change', change); };
}
