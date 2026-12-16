// ADR-250/ADR-251: Admin › Reviewers. Founding Reviewers (ADR-249): add (by email or account ID), turn on or off,
// mark registration verified, preview and assign questions, see each reviewer's progress, overdue questions, a
// spot-check sample of agreements and the intake AI key check against reviewers. Approval of results stays in
// Admin › Questions (release tray). Owner-only routes; reviewers themselves use /reviewer.
// ADR-252: level, away-until, time to answer, can't-judge and unclear-explanation counts; extend, withdraw or reassign
// overdue work.
import { statusToken } from './admin-today-view.js';
import { WORDS } from './recalled-categories-view.js';
// ADR-254: assign by category (subject, image, guideline-dependent, task type); withdraw, extend or reassign open
// questions in bulk from a reviewer's card.

const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const REVIEWER_LINK = 'https://medretica.com/reviewer';
const day = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };
const initials = (name) => String(name || '?').replace(/^dr\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const n = (v) => (Number.isFinite(v) ? v : 0);

export function inviteText(r) {
  // Owner, 16 Dec 2026: wording matched to the reviewer page's own labels. A reviewer can only be added once their
  // account exists, so the message must not suggest creating one.
  return 'Hi ' + r.displayName + ', thank you for agreeing to review questions for Medretica.\n' +
    '1. Open ' + REVIEWER_LINK + ' and sign in with the email you gave me. Your reviewer access is already set up on that account, so please don\'t create a new one.\n' +
    '2. Read the reviewer agreement, choose whether your name may be shown and whether you\'d like a certificate, then tap "I agree".\n' +
    '3. For each question, choose your answer and how sure you are, then tap "Save and show the key". If a question is outside your area, tap "Can\u2019t judge this" instead of guessing.\n' +
    '4. If your answer differs from the key, choose "I was wrong", "The key is wrong" or "Unsure". For the last two, please add a source (book or guideline, edition or year, and page or section).\n' +
    '5. Please mark whether each explanation was clear; if not, tick what\'s wrong. For any other problem, such as wording or an image, use "Report another problem".\n' +
    'If you need a break, use "Taking a break?" to pause new questions until a date.\n' +
    'The questions are unreleased, so please don\'t copy or share them. If anything doesn\'t work, reply to me here on WhatsApp.';
}
// ADR-255: for a pending invite (no account yet). The reviewer page's Sign in leads to sign-up and back.
export function signUpText(inv) {
  return 'Hi ' + inv.displayName + ', thank you for agreeing to review questions for Medretica.\n' +
    '1. Open ' + REVIEWER_LINK + ', tap "Sign in", then create an account (or use "Continue with Google") with this email: ' + inv.email + '\n' +
    '2. Confirm your email from the message Medretica sends you, then open the link again. Your reviewer access is linked to that email, so it will be ready.\n' +
    '3. Read the reviewer agreement, choose whether your name may be shown and whether you\'d like a certificate, then tap "I agree".\n' +
    'I will send you the review steps once you are in. If anything doesn\'t work, reply to me here on WhatsApp.';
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
      (r.active && !r.awayUntil ? '<button type="button" class="secondary" data-rv-assign-to="' + e(r.userId) + '">Assign questions</button> ' : '') +
      (n(r.open) ? '<button type="button" class="secondary" data-rv-manage="' + e(r.userId) + '">Manage open questions (' + e(r.open) + ')</button> ' : '') +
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

const opt = (v, t, sel) => '<option value="' + e(v) + '"' + (sel === v ? ' selected' : '') + '>' + e(t) + '</option>';
export function filterControls(state) {
  const f = state.filter || {}, subjects = (state.categories?.subjects || []).map((x) => x.subject);
  return '<div class="rv-filters" role="group" aria-label="Which questions to assign">' +
    '<label>Subject <select data-rv-filter="subject">' + opt('', 'All subjects', f.subject ?? '') + subjects.map((x) => opt(x, x, f.subject)).join('') + '</select></label>' +
    '<label>Image <select data-rv-filter="image">' + opt('', 'With or without', f.image ?? '') + opt('with', 'With image', f.image) + opt('without', 'Without image', f.image) + '</select></label>' +
    '<label>Task type <select data-rv-filter="taskType">' + opt('', 'Any', f.taskType ?? '') + Object.entries(WORDS.taskType).filter(([k]) => k !== 'not_set').map(([k, t]) => opt(k, t, f.taskType)).join('') + '</select></label>' +
    '<label class="rv-check"><input type="checkbox" data-rv-filter="guideline"' + (f.guideline ? ' checked' : '') + '> Guideline-dependent only</label></div>';
}
// ADR-256: which reviewers get this run (all available ticked by default) and an optional cap on questions.
export function assignToMarkup(state) {
  const avail = (state.reviewers || []).filter((r) => r.active && !r.awayUntil);
  if (!avail.length) return '';
  const picked = state.assignTo ?? avail.map((r) => r.userId);
  return '<fieldset class="rv-assign-to"><legend>Assign to</legend>' +
    avail.map((r) => '<label class="rv-check"><input type="checkbox" data-rv-to-pick="' + e(r.userId) + '"' + (picked.includes(r.userId) ? ' checked' : '') + '> ' + e(r.displayName) +
      ' <span class="muted">' + e(n(r.open)) + ' waiting</span></label>').join('') +
    '<label class="rv-limit">At most <input type="number" min="1" max="500" inputmode="numeric" placeholder="no limit" value="' + e(state.limit ?? '') + '" data-rv-limit> questions (optional)</label></fieldset>';
}
export function manageMarkup(m, reviewers) {
  if (!m) return '';
  const who = reviewers.find((r) => r.userId === m.userId);
  if (!m.items) return '<section class="rv-manage" aria-label="Open questions"><p class="muted" role="status">Loading open questions…</p></section>';
  const shown = m.items.filter((x) => (!m.subject || x.subject === m.subject) && (!m.image || (m.image === 'with') === x.image));
  const subjects = [...new Set(m.items.map((x) => x.subject).filter(Boolean))];
  const others = reviewers.filter((r) => r.active && r.userId !== m.userId);
  const chosen = shown.filter((x) => m.selected.includes(x.assignmentId)).length;
  return '<section class="rv-manage" aria-labelledby="rv-manage-title"><h3 id="rv-manage-title">Open questions: ' + e(who?.displayName || '') + '</h3>' +
    '<p class="muted">Not answered yet. Withdrawn questions leave the reviewer’s list and can be assigned to someone else. Answered questions cannot be withdrawn.</p>' +
    '<div class="rv-filters"><label>Subject <select data-rv-mfilter="subject">' + opt('', 'All', m.subject ?? '') + subjects.map((x) => opt(x, x, m.subject)).join('') + '</select></label>' +
    '<label>Image <select data-rv-mfilter="image">' + opt('', 'With or without', m.image ?? '') + opt('with', 'With image', m.image) + opt('without', 'Without image', m.image) + '</select></label>' +
    '<label class="rv-check"><input type="checkbox" data-rv-mall' + (shown.length && chosen === shown.length ? ' checked' : '') + '> Select all shown (' + e(shown.length) + ')</label></div>' +
    (shown.length ? '<ul class="rv-manage-list">' + shown.map((x) => '<li><label class="rv-check"><input type="checkbox" data-rv-mpick="' + e(x.assignmentId) + '"' + (m.selected.includes(x.assignmentId) ? ' checked' : '') + '> <span><span class="muted">' +
      e([x.subject, x.label, x.image ? 'image' : '', x.doubleCheck ? 'to every reviewer' : '', 'due ' + day(x.dueAt)].filter(Boolean).join(' · ')) + '</span><br>' + e(x.stem) + '</span></label></li>').join('') + '</ul>'
      : '<p>No open questions match.</p>') +
    '<p class="rv-actions"><span>' + e(chosen) + ' selected</span> <button type="button" data-rv-bulk="withdraw"' + (chosen ? '' : ' aria-disabled="true"') + '>Withdraw</button> ' +
      '<button type="button" class="secondary" data-rv-bulk="extend"' + (chosen ? '' : ' aria-disabled="true"') + '>Give 3 more days</button>' +
      (others.length ? ' <label>Reassign to <select data-rv-bulk-to>' + others.map((r) => opt(r.userId, r.displayName, '')).join('') + '</select></label> <button type="button" class="secondary" data-rv-bulk="reassign"' + (chosen ? '' : ' aria-disabled="true"') + '>Reassign</button>' : '') +
      ' <button type="button" class="text-button" data-rv-manage-close>Close</button></p></section>';
}

// ADR-255: the dialog keeps what was typed through every redraw; when no account has the email it offers a pending
// invite (linked automatically once they sign up and confirm that email) or a sign-up message to send.
function addDialog(state) {
  const d = state.draft ?? {};
  const notFound = state.addNotFound;
  return '<dialog class="rv-dialog" data-rv-dialog' + (state.addOpen ? ' open' : '') + ' aria-labelledby="rv-add-title"><form method="dialog" data-rv-add-form>' +
    '<h3 id="rv-add-title">Add a reviewer</h3><p class="muted">Use the email they signed up with, or their account ID from Learner accounts. No account yet? You can save a pending invite instead.</p>' +
    '<label>Email or account ID <input data-rv-id autocomplete="off" inputmode="email" required value="' + e(d.who || '') + '"></label>' +
    '<label>Name (used in your invite message) <input data-rv-name autocomplete="off" placeholder="e.g. Dr Momin Choudhary" required value="' + e(d.name || '') + '"></label>' +
    '<label>Registration number (optional) <input data-rv-reg autocomplete="off" value="' + e(d.reg || '') + '"></label>' +
    (state.addError ? '<p class="field-error" role="alert">' + e(state.addError) + '</p>' : '') +
    (notFound ? '<p class="rv-dialog-actions"><button type="button" data-rv-invite-save>Save as pending invite</button> <button type="button" class="secondary" data-rv-copy-signup>Copy sign-up message</button></p>' : '') +
    '<p class="rv-dialog-actions"><button type="button" class="secondary" data-rv-add-cancel>Cancel</button> <button type="submit"' + (notFound ? ' class="secondary"' : '') + ' data-rv-add>' + (notFound ? 'Try again' : 'Add reviewer') + '</button></p></form></dialog>';
}

function invitesMarkup(invites) {
  if (!invites?.length) return '';
  return '<section class="rv-invites" aria-labelledby="rv-invites-title"><h3 id="rv-invites-title">Waiting for sign-up (' + e(invites.length) + ')</h3>' +
    '<p class="muted">Each becomes a reviewer once they create an account with that email and confirm it, on their first visit to the reviewer page or the next time you open this page.</p>' +
    '<ul class="rv-list">' + invites.map((i) => '<li><b>' + e(i.displayName) + '</b> <span class="muted">' + e(i.email) + ' · invited ' + e(day(i.invitedAt)) + '</span>' +
      '<p class="rv-actions"><button type="button" class="secondary" data-rv-copy-signup-for="' + e(i.id) + '">Copy sign-up message</button> ' +
      '<button type="button" class="text-button" data-rv-invite-cancel="' + e(i.id) + '">Cancel invite</button></p></li>').join('') + '</ul></section>';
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
    invitesMarkup(state.invites) +
    manageMarkup(state.manage, list) +
    '<section class="rv-assign" aria-labelledby="rv-assign-title"><h3 id="rv-assign-title">Assign questions</h3>' +
      '<p class="muted">Assigns current preview questions not yet assigned. Guideline-dependent ones go to every active reviewer; the rest go to whoever has the fewest waiting. An edited question goes to a reviewer who has not seen its key.</p>' +
      filterControls(state) + assignToMarkup(state) +
      '<p class="rv-assign-row"><label>Due in <input type="number" min="1" max="30" value="' + e(state.dueDays ?? 7) + '" data-rv-due> days</label> ' +
      '<button type="button" class="secondary" data-rv-preview>Preview</button>' +
      (pre ? ' <button type="button" data-rv-assign' + (pre.questions ? '' : ' disabled') + '>Assign ' + e(pre.questions) + '</button>' : '') + '</p>' +
      (pre ? '<p class="rv-preview" role="status">' + (pre.questions
        ? e(pre.questions + ' new · ' + pre.doubleChecked + ' to every reviewer · ' + pre.perReviewer.map((x) => x.displayName + ' ' + x.assigned).join(', ') +
          (pre.editedVersions ? ' · ' + pre.editedVersions + ' edited' + (pre.rechecks ? ' (' + pre.rechecks + ' re-check, not blind)' : '') : '') + ' · due ' + day(pre.dueAt) +
          (pre.skippedSeenKey ? ' · ' + pre.skippedSeenKey + ' skipped: the chosen reviewers already saw their key' : '') +
          (pre.notAssignedOverLimit ? ' · ' + pre.notAssignedOverLimit + ' more left for later (limit)' : ''))
        : 'Nothing new to assign.' + (pre.skippedSeenKey ? ' ' + pre.skippedSeenKey + ' skipped: the chosen reviewers already saw their key.' : '')) + '</p>' : '') + '</section>' +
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

export function mountReviewersAdmin({ root, reviewers, setReviewer, assignReview, changeAssignment = null, categories = null, openAssignments = null, changeAssignments = null, cancelInvite = null }) {
  let state = { reviewers: null, overview: null, invites: [], message: '', busy: false, preview: null, dueDays: 7, addOpen: false, addError: '', addNotFound: false, draft: {}, copyFallback: '', filter: {}, categories: null, manage: null };
  const closeAdd = () => ({ addOpen: false, addError: '', addNotFound: false, draft: {} });
  const activeFilter = () => { const f = {}; for (const [k, v] of Object.entries(state.filter)) if (v !== '' && v !== false && v != null) f[k] = v; return Object.keys(f).length ? f : null; };
  if (categories) categories().then((c) => { state.categories = c; render(); }, () => {});
  async function openManage(userId) {
    state.manage = { userId, items: null, selected: [], subject: '', image: '' }; render();
    try { const r = await openAssignments(userId); if (state.manage?.userId === userId) state.manage.items = r.items || []; }
    catch (err) { state.manage = null; state.message = 'Could not load open questions (' + (err?.code || 'error') + ').'; }
    render();
  }
  const render = () => {
    const active = root.ownerDocument?.activeElement;
    const focused = ['data-rv-id', 'data-rv-name', 'data-rv-reg'].find((a) => active?.hasAttribute?.(a)) || 'data-rv-id';
    root.innerHTML = reviewersAdminMarkup(state);
    if (state.addOpen) root.querySelector('[' + focused + ']')?.focus();
  };
  async function load(message = state.message) {
    try { const r = await reviewers(); state = { ...state, reviewers: Array.isArray(r?.reviewers) ? r.reviewers : [], overview: r?.overview ?? null, invites: Array.isArray(r?.invites) ? r.invites : [], message }; }
    catch (err) { state = { ...state, reviewers: [], message: 'Could not load reviewers (' + (err?.code || err?.message || 'error') + ').' }; }
    render();
  }
  async function act(fn, done) {
    if (state.busy) return; state.busy = true;
    try { const r = await fn(); state.busy = false; await load(done(r)); }
    catch (err) { state.busy = false; state.message = 'Not saved: ' + (err?.code || err?.message || 'error'); render(); }
  }
  // ADR-256: null ticks = everyone available (the server's default); a cap is sent only when given.
  const pick = () => {
    const avail = (state.reviewers || []).filter((r) => r.active && !r.awayUntil).map((r) => r.userId);
    const ids = state.assignTo ? state.assignTo.filter((x) => avail.includes(x)) : null;
    if (ids && !ids.length) return false;
    const all = !ids || ids.length === avail.length;
    return { ...(all ? {} : { reviewerIds: ids }), ...(state.limit ? { limit: state.limit } : {}) };
  };
  const dueDays = () => { const d = Math.round(Number(root.querySelector('[data-rv-due]')?.value || 7)); return Math.min(30, Math.max(1, d || 7)); };
  const byId = (id) => state.reviewers?.find((r) => r.userId === id);
  const readDraft = () => {
    const val = (sel) => (root.querySelector(sel)?.value ?? '').trim();
    if (root.querySelector('[data-rv-id]')) state.draft = { who: val('[data-rv-id]'), name: val('[data-rv-name]'), reg: val('[data-rv-reg]') };
    return state.draft;
  };
  async function addReviewer(pendingInvite = false) {
    const { who = '', name: displayName = '', reg: registrationNo = '' } = readDraft();
    if (!who || !displayName) { state.addError = 'Enter their email (or account ID) and a name.'; return render(); }
    const key = UUID.test(who) ? { userId: who } : who.includes('@') ? { email: who } : null;
    if (!key) { state.addError = 'That is neither an email nor an account ID.'; return render(); }
    if (state.busy) return; state.busy = true;
    try {
      const r = await setReviewer({ ...key, displayName, ...(registrationNo ? { registrationNo } : {}), ...(pendingInvite ? { pendingInvite: true } : {}) });
      state.busy = false; state = { ...state, ...closeAdd() };
      if (r?.contractId === 'recalled-reviewer-invite-v1') {
        const copied = await copy(signUpText(r));
        state.copyFallback = copied ? '' : signUpText(r);
        return await load('Saved a pending invite for ' + r.email + '. ' + (copied ? 'Sign-up message copied: paste it into WhatsApp.' : 'Copy the sign-up message below.'));
      }
      const copied = await copy(inviteText(r));
      state.copyFallback = copied ? '' : inviteText(r);
      await load('Added ' + r.displayName + '. ' + (copied ? 'Invite message copied: paste it into WhatsApp.' : 'Copy the invite message below.'));
    } catch (err) {
      state.busy = false;
      state.addNotFound = err?.code === 'recalled_reviewer_email_not_found';
      state.addError = state.addNotFound
        ? 'No Medretica account for ' + who.toLowerCase() + '. Check the spelling, or whether they signed up with a different email (for example through Google). If they have no account yet, save a pending invite and send them the sign-up message.'
        : err?.code === 'recalled_reviewer_invite_exists' ? 'There is already a pending invite for ' + who.toLowerCase() + '. You can copy its sign-up message from "Waiting for sign-up".'
        : err?.code === 'recalled_reviewer_self' ? 'You cannot add yourself.' : 'Not saved: ' + (err?.code || err?.message || 'error');
      render();
    }
  }
  const click = async (ev) => {
    const at = ev.target.closest('[data-rv-assign-to]');
    if (at) {
      state = { ...state, assignTo: [at.getAttribute('data-rv-assign-to')], preview: null, message: '' }; render();
      const sec = root.querySelector('.rv-assign'); sec?.scrollIntoView?.({ block: 'start' }); sec?.querySelector('[data-rv-preview]')?.focus();
      return;
    }
    if (ev.target.closest('[data-rv-add-open]')) { state = { ...state, ...closeAdd(), addOpen: true }; return render(); }
    if (ev.target.closest('[data-rv-add-cancel]')) { state = { ...state, ...closeAdd() }; return render(); }
    if (ev.target.closest('[data-rv-add]')) { ev.preventDefault(); return addReviewer(); }
    if (ev.target.closest('[data-rv-invite-save]')) { ev.preventDefault(); return addReviewer(true); }
    const su = ev.target.closest('[data-rv-copy-signup],[data-rv-copy-signup-for]');
    if (su) {
      let inv;
      if (su.hasAttribute('data-rv-copy-signup-for')) inv = state.invites.find((i) => String(i.id) === su.getAttribute('data-rv-copy-signup-for'));
      else { const d = readDraft(); inv = d.who && d.name ? { email: d.who.toLowerCase(), displayName: d.name } : null; }
      if (!inv) { state.addError = 'Enter their email and a name first.'; return render(); }
      const text = signUpText(inv), ok = await copy(text);
      state = { ...state, copyFallback: ok ? '' : text, message: ok ? 'Sign-up message copied. Paste it into WhatsApp.' : 'Copy the sign-up message below.' };
      return render();
    }
    const ic = ev.target.closest('[data-rv-invite-cancel]');
    if (ic && cancelInvite) return act(() => cancelInvite(Number(ic.getAttribute('data-rv-invite-cancel'))), () => 'Invite cancelled.');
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
    const mg = ev.target.closest('[data-rv-manage]');
    if (mg && openAssignments) return openManage(mg.getAttribute('data-rv-manage'));
    if (ev.target.closest('[data-rv-manage-close]')) { state.manage = null; return render(); }
    const bulk = ev.target.closest('[data-rv-bulk]');
    if (bulk && changeAssignments && state.manage) {
      const m = state.manage, action = bulk.getAttribute('data-rv-bulk');
      const shown = new Set(m.items.filter((x) => (!m.subject || x.subject === m.subject) && (!m.image || (m.image === 'with') === x.image)).map((x) => x.assignmentId));
      const ids = m.selected.filter((x) => shown.has(x));
      if (!ids.length) { state.message = 'Tick the questions first.'; return render(); }
      const toUserId = action === 'reassign' ? root.querySelector('[data-rv-bulk-to]')?.value : null;
      if (state.busy) return; state.busy = true;
      try {
        const r = await changeAssignments({ assignmentIds: ids, action, ...(action === 'withdraw' ? {} : { dueDays: 3 }), ...(toUserId ? { toUserId } : {}) });
        state.busy = false;
        const word = action === 'withdraw' ? 'Withdrew' : action === 'extend' ? 'Gave 3 more days on' : 'Reassigned';
        const msg = word + ' ' + r.changed.length + ' question' + (r.changed.length === 1 ? '' : 's') + (r.refused.length ? '; ' + r.refused.length + ' could not be changed (already answered, or the new reviewer had it).' : '.');
        await load(msg); return openManage(m.userId);
      } catch (err) { state.busy = false; state.message = 'Not saved: ' + (err?.code || err?.message || 'error'); return render(); }
    }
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
      const p = pick(); if (p === false) { state.message = 'Tick at least one reviewer.'; return render(); }
      try { state.preview = await assignReview(days, true, activeFilter(), p); state.dueDays = days; state.message = ''; }
      catch (err) { state.message = 'Could not preview: ' + (err?.code === 'recalled_assign_no_reviewers' ? 'turn on at least one reviewer first.' : (err?.code || err?.message || 'error')); state.preview = null; }
      state.busy = false; return render();
    }
    if (ev.target.closest('[data-rv-assign]')) {
      const days = state.dueDays;
      const p = pick(); if (p === false) { state.message = 'Tick at least one reviewer.'; return render(); }
      return act(async () => { const r = await assignReview(days, false, activeFilter(), p); state.preview = null; return r; },
        (r) => 'Assigned ' + r.questions + ' questions' + (r.doubleChecked ? ' (' + r.doubleChecked + ' to every chosen reviewer)' : '') + ': ' + r.perReviewer.filter((x) => x.assigned).map((x) => x.displayName + ' ' + x.assigned).join(', ') + '.');
    }
  };
  const change = (ev) => {
    const fl = ev.target.closest('[data-rv-filter]');
    if (fl) { const k = fl.getAttribute('data-rv-filter'); state.filter = { ...state.filter, [k]: fl.type === 'checkbox' ? fl.checked : fl.value }; state.preview = null; return render(); }
    const mf = ev.target.closest('[data-rv-mfilter]');
    if (mf && state.manage) { state.manage = { ...state.manage, [mf.getAttribute('data-rv-mfilter')]: mf.value }; return render(); }
    const pick = ev.target.closest('[data-rv-mpick]');
    if (pick && state.manage) { const id = Number(pick.getAttribute('data-rv-mpick')); const sel = new Set(state.manage.selected); if (pick.checked) sel.add(id); else sel.delete(id); state.manage = { ...state.manage, selected: [...sel] }; return render(); }
    if (ev.target.closest('[data-rv-mall]') && state.manage) {
      const m = state.manage, shown = m.items.filter((x) => (!m.subject || x.subject === m.subject) && (!m.image || (m.image === 'with') === x.image)).map((x) => x.assignmentId);
      state.manage = { ...m, selected: ev.target.checked ? [...new Set([...m.selected, ...shown])] : m.selected.filter((x) => !shown.includes(x)) };
      return render();
    }
    const tp = ev.target.closest('[data-rv-to-pick]');
    if (tp) {
      const avail = (state.reviewers || []).filter((r) => r.active && !r.awayUntil).map((r) => r.userId);
      const cur = new Set(state.assignTo ?? avail); if (tp.checked) cur.add(tp.getAttribute('data-rv-to-pick')); else cur.delete(tp.getAttribute('data-rv-to-pick'));
      state = { ...state, assignTo: [...cur], preview: null }; return render();
    }
    const lim = ev.target.closest('[data-rv-limit]');
    if (lim) { const v = Math.round(Number(lim.value)); state = { ...state, limit: v >= 1 && v <= 500 ? v : null, preview: null }; return render(); }
    const lv = ev.target.closest('[data-rv-level]');
    if (lv) act(() => setReviewer({ userId: lv.getAttribute('data-rv-level'), level: lv.value }), (r) => r.displayName + ' is now ' + r.level + '.');
  };
  const submit = (ev) => { if (ev.target.closest('[data-rv-add-form]')) { ev.preventDefault(); addReviewer(); } };
  const keydown = (ev) => { if (ev.key === 'Escape' && state.addOpen) { state = { ...state, ...closeAdd() }; render(); } };
  // Typing keeps the draft; editing the email clears an old error so it never sits under a corrected address.
  const input = (ev) => {
    if (!ev.target.closest('[data-rv-add-form]')) return;
    readDraft();
    if (ev.target.hasAttribute('data-rv-id') && (state.addError || state.addNotFound)) {
      state = { ...state, addError: '', addNotFound: false };
      root.querySelector('[data-rv-add-form] .field-error')?.remove();
      root.querySelector('[data-rv-invite-save]')?.closest('p')?.remove();
      const btn = root.querySelector('[data-rv-add]'); if (btn) { btn.textContent = 'Add reviewer'; btn.classList.remove('secondary'); }
    }
  };
  root.addEventListener('click', click); root.addEventListener('submit', submit); root.addEventListener('keydown', keydown); root.addEventListener('change', change); root.addEventListener('input', input);
  render(); load('');
  return () => { root.removeEventListener('click', click); root.removeEventListener('submit', submit); root.removeEventListener('keydown', keydown); root.removeEventListener('change', change); root.removeEventListener('input', input); };
}
