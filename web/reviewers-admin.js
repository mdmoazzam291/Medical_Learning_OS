// ADR-250/ADR-251: Admin › Reviewers. Founding Reviewers (ADR-249): add (by email or account ID), turn on or off,
// mark registration verified, preview and assign questions, see each reviewer's progress, overdue questions, a
// spot-check sample of agreements and the intake AI key check against reviewers. Approval of results stays in
// Admin › Questions (release tray). Owner-only routes; reviewers themselves use /reviewer.
// ADR-252: level, away-until, time to answer, can't-judge and unclear-explanation counts; extend, withdraw or reassign
// overdue work.
import { statusToken } from './admin-today-view.js';
import { WORDS } from './recalled-categories-view.js';
import { snapshotAssignAllRun, assignAllChunkBody, assertAssignAllReceipt } from './held-assign-all-run.js';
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
  const pending = n(r.stats?.totals?.pending ?? r.open), overdue = n(r.stats?.totals?.overdue ?? r.overdue);
  return 'Hi ' + r.displayName + ', you have ' + pending + ' Medretica question' + (pending === 1 ? '' : 's') + ' to review' +
    (overdue ? ' (' + overdue + ' overdue)' : nextDueAt ? ' (next due ' + day(nextDueAt) + ')' : '') + '. ' + REVIEWER_LINK;
}

// Per-reviewer statistics across Study-preview and held-draft assignments. Falls back to
// the legacy Study-only fields when an older payload has no stats block.
export function reviewerStats(r) {
  const s = r.stats?.study ?? { assigned: n(r.assigned), answered: n(r.answered), matched: n(r.matched), assessed: 0,
    pending: n(r.open), awaitingAnswer: n(r.open), awaitingVerdict: 0, overdue: n(r.overdue), closed: 0,
    verdicts: { reviewer_wrong: 0, key_wrong: 0, unsure: 0 }, subjects: [] };
  const h = r.stats?.held ?? { available: false, assigned: 0, answered: 0, matched: 0, assessed: 0, pending: 0,
    awaitingAnswer: 0, awaitingVerdict: 0, overdue: 0, withdrawn: 0, noteOnly: 0,
    verdicts: { no_concern: 0, concern: 0, cannot_verify: 0 }, subjects: [] };
  const t = r.stats?.totals ?? { assigned: n(s.assigned) + n(h.assigned), answered: n(s.answered) + n(h.answered),
    matched: n(s.matched) + n(h.matched), assessed: n(s.assessed) + n(h.assessed),
    pending: n(s.pending) + n(h.pending), overdue: n(s.overdue) + n(h.overdue), lastActivityAt: r.lastActiveAt ?? null };
  return { study: s, held: h, totals: t };
}
const statLine = (label, x) => label + ': assigned ' + n(x.assigned) + ' · answered ' + n(x.answered) +
  ' · assessed ' + n(x.assessed) + ' · pending ' + n(x.pending) + ' · overdue ' + n(x.overdue);
function subjectTable(title, subjects) {
  if (!subjects?.length) return '';
  return '<div class="owner-table-wrap"><table class="owner-table rv-stats"><caption>' + e(title) + ' by subject</caption>' +
    '<thead><tr><th scope="col">Subject</th><th scope="col">Assigned</th><th scope="col">Answered</th><th scope="col">Assessed</th><th scope="col">Pending</th><th scope="col">Overdue</th></tr></thead><tbody>' +
    subjects.map((x) => '<tr><th scope="row">' + e(x.subject) + '</th><td>' + e(n(x.assigned)) + '</td><td>' + e(n(x.answered)) + '</td><td>' +
      e(n(x.assessed)) + '</td><td>' + e(n(x.pending)) + '</td><td>' + e(n(x.overdue)) + '</td></tr>').join('') + '</tbody></table></div>';
}

function cardMarkup(r, overdueByName) {
  const { study: s, held: h, totals: t } = reviewerStats(r);
  const original=r.stats?.original;
  const lastAt = t.lastActivityAt ?? r.lastActiveAt;
  const lastSeen = lastAt ? 'last activity ' + day(lastAt) : 'no answers yet';
  const counts = [n(t.answered) + ' of ' + n(t.assigned) + ' answered',
    t.answered ? 'matched the key ' + n(t.matched) + ' of ' + n(t.answered) : '',
    n(r.guessed) ? 'guessed ' + r.guessed : '',
    n(r.flagged) ? 'flagged ' + r.flagged + (n(r.keptOverObjection) ? ' (you kept the key ' + r.keptOverObjection + ')' : '') : '',
    n(t.overdue) ? 'overdue ' + t.overdue : '',
    n(r.cantJudge) ? 'couldn’t judge ' + r.cantJudge : '',
    r.medianSecondsToAnswer != null ? 'usually ' + (r.medianSecondsToAnswer < 90 ? r.medianSecondsToAnswer + ' s' : Math.round(r.medianSecondsToAnswer / 60) + ' min') + ' per question' : '',
    n(r.fastAnswers) ? r.fastAnswers + ' answered in under 15 s' : '',
    n(r.unclearExplanations) ? 'found ' + r.unclearExplanations + ' explanation' + (r.unclearExplanations === 1 ? '' : 's') + ' unclear' : ''].filter(Boolean).join(' · ');
  const verdicts = 'Study verdicts: I was wrong ' + n(s.verdicts?.reviewer_wrong) + ' · key is wrong ' + n(s.verdicts?.key_wrong) +
    ' · unsure ' + n(s.verdicts?.unsure) + ' · awaiting verdict ' + n(s.awaitingVerdict) +
    '. Held verdicts: no concern ' + n(h.verdicts?.no_concern) + ' · concern ' + n(h.verdicts?.concern) +
    ' · cannot verify ' + n(h.verdicts?.cannot_verify) + ' · awaiting verdict ' + n(h.awaitingVerdict) + '.';
  const nextDue = overdueByName.get(r.displayName) ?? null;
  const face = [t.answered ? 'matched the key ' + n(t.matched) + ' of ' + n(t.answered) : '',
    n(r.guessed) ? 'guessed ' + n(r.guessed) : '',
    r.medianSecondsToAnswer != null ? (r.medianSecondsToAnswer < 90 ? r.medianSecondsToAnswer + ' s' : Math.round(r.medianSecondsToAnswer / 60) + ' min') : '',
    n(r.fastAnswers) ? r.fastAnswers + ' under 15 s' : '',
    n(r.unclearExplanations) ? r.unclearExplanations + ' unclear' : ''].filter(Boolean).join(' · ');
  return '<li class="rv-card" data-reviewer="' + e(r.userId) + '">' +
    '<div class="rv-card-head"><span class="rv-avatar" aria-hidden="true">' + e(initials(r.displayName)) + '</span>' +
    '<div><h3>' + e(r.displayName) + '</h3><p class="muted">' + e(r.level) + ' · ' + e(lastSeen) + (r.awayUntil ? ' · away until ' + e(day(r.awayUntil + 'T00:00:00Z')) : '') + '</p></div></div>' +
    '<p class="rv-card-status">' + statusToken(r.active && !r.awayUntil ? 'ok' : 'unknown', !r.active ? 'Off' : r.awayUntil ? 'Away' : 'Active') + '</p>' +
    '<p class="rv-desk-answered">' + e('Assigned ' + n(t.assigned) + ' · Answered ' + n(t.answered) + ' · Assessed ' + n(t.assessed) +
      ' · Pending ' + n(t.pending) + ' · Overdue ' + n(t.overdue)) + ' <small>(recalled lanes)</small></p>' +
    '<progress class="rv-progress" max="' + Math.max(1, n(t.assigned)) + '" value="' + n(t.answered) + '" aria-label="' + e(n(t.answered) + ' of ' + n(t.assigned) + ' answered') + '"></progress>' +
    '<p class="rv-stats-lines">' + e(statLine('Study preview', s)) + '<br>' + e(statLine('Held drafts', h)) + '<br>' + (original?e(statLine('Medretica originals',original))+' · concerns '+e(n(original.concerns)):'Original review totals not reported') + '</p>' +
    (face ? '<p class="rv-face">' + e(face) + '</p>' : '') +
    ((n(t.overdue) || n(r.flagged)) ? '<p class="rv-desk-exceptions">' + e([n(t.overdue) ? t.overdue + ' overdue' : '', n(r.flagged) ? r.flagged + ' flagged' : ''].filter(Boolean).join(' · ')) + '</p>' : '') +
    '<p class="rv-actions">' +
      (r.active && !r.awayUntil ? '<button type="button" class="secondary" data-rv-assign-to="' + e(r.userId) + '">Assign questions</button> ' : '') +
      '<button type="button" class="secondary" data-rv-history="' + e(r.userId) + '">Reviewed questions' + (r.stats ? ' ('+e(n(s.matched)+n(s.assessed)+n(h.assessed)+n(original?.assessed))+ ' recorded)' : '') + '</button> ' +
      '<button type="button" class="secondary" data-rv-manage="'+e(r.userId)+'">Manage assignments</button></p>' +
    '<details class="rv-card-details"><summary>Reviewer details</summary>' +
    '<p class="rv-card-status">' + statusToken(r.agreed ? 'ok' : 'warning', r.agreed ? 'Agreement accepted' : 'Agreement not yet') + ' ' +
      statusToken(r.verified ? 'ok' : 'warning', r.verified ? 'Registration verified' : 'Not verified') + '</p>' +
    (r.registrationNo ? '<p class="muted">Registration ' + e(r.registrationNo) + (r.consentName ? ' · name may be shown' : '') + '</p>' : '') +
    '<p class="rv-counts">' + e(counts) + '</p>' +
    '<p class="rv-verdicts">' + e(verdicts) + '</p>' +
    '<p class="muted">Assigned counts every assignment not withdrawn (Study also includes ' + e(n(s.closed)) + ' closed). ' +
      'Answered is a saved answer. Assessed is a saved verdict. Pending is assigned work not yet assessed (Study: open questions plus mismatches awaiting a verdict; held: no verdict yet). Overdue is pending past its due date.</p>' +
    subjectTable('Held drafts', h.subjects) + subjectTable('Study preview', s.subjects) +
    '<p class="rv-actions"><button type="button" class="secondary" data-rv-copy="reminder" data-rv-user="' + e(r.userId) + '"' + (nextDue ? ' data-rv-due="' + e(nextDue) + '"' : '') + '>Copy reminder</button> ' +
      '<button type="button" class="secondary" data-rv-copy="invite" data-rv-user="' + e(r.userId) + '">Copy invite</button> ' +
      '<button type="button" class="text-button" data-rv-toggle="' + e(r.userId) + '" data-active="' + (r.active ? '1' : '0') + '">' + (r.active ? 'Turn off' : 'Turn on') + '</button>' +
      (r.verified ? '' : ' <button type="button" class="text-button" data-rv-verify="' + e(r.userId) + '">Mark verified</button>') +
      ' <label class="rv-level">Level <select data-rv-level="' + e(r.userId) + '">' + ['L1', 'L2', 'L3', 'L4'].map((l) => '<option' + (r.level === l ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label></p></details></li>';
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
      ' <span class="muted">' + e(n(reviewerStats(r).totals.pending)) + ' waiting</span></label>').join('') +
    '<label class="rv-limit">At most <input type="number" min="1" max="500" inputmode="numeric" placeholder="no limit" value="' + e(state.limit ?? '') + '" data-rv-limit> questions (optional)</label></fieldset>';
}
function deskMarkup(m,who){
 const p=m.desk;
 const tabs='<div class="rv-actions">'+[['held','Recalled drafts'],['original','Originals'],['study','Admin previews']].map(([k,label])=>'<button type="button" data-rv-lane="'+k+'" aria-pressed="'+(m.lane===k)+'">'+label+'</button>').join('')+(m.desk?'<button type="button" data-rv-manage-close>Close</button>':'')+'</div>';
 if(!p)return tabs;
 const rows=(p.items||[]).map((x,i)=>{
  const href='/web/held-review.html?'+new URLSearchParams({questionId:x.questionId,detail:'1',from:'review',...(p.lane==='original'?{original:'1',importId:x.importId}:{})});
  return '<li><label class="rv-check"><input type="checkbox" data-desk-item="'+i+'" '+(x.started||x.accessHead?'disabled':'')+'>'+e(x.subject||'Unclassified')+' · '+e(x.questionId)+'</label><small>'+e(x.started?'In progress':x.accessHead?'Restored access':'Unanswered')+' · Due '+e(x.dueAt.slice(0,10))+(p.lane==='held'?' · '+e(x.promptReferences===null||x.explanationReferences===null?'Media references unknown':x.promptReferences+' question / '+x.explanationReferences+' explanation image references'):'')+'</small> <a href="'+e(href)+'">View or transfer</a></li>';
 }).join('');
 return '<section class="rv-manage qb-desk"><h3 id="rv-manage-title" tabindex="-1">Assignments · '+e(who?.displayName||'Reviewer')+'</h3>'+tabs+
 '<p role="status">'+e(m.notice||'')+'</p><label>Exact subject <input data-desk-subject value="'+e(m.subject)+'" placeholder="All subjects"></label> '+(m.lane==='held'?'<label>Media references <select data-desk-media>'+[['','All'],['prompt','Question image referenced'],['explanation','Explanation image referenced'],['none','No image references'],['unknown','Unknown references']].map(([v,l])=>opt(v,l,m.media)).join('')+'</select></label><p class="muted">References only; availability, rights and exact-version delivery are not verified.</p>':'')+' <button type="button" data-desk-page="">Apply / refresh</button>'+
 (p.error?'<p role="alert">Queue unavailable. Check owner access and refresh.</p>':
 '<p>'+e(p.total)+' pending · '+e(p.started)+' in progress · '+e(p.overdue)+' overdue</p><p>'+ (p.eligible?'Account active with agreement. Inbox eligibility does not confirm opening or image availability.':'Account inactive or agreement missing. Delivery blocked.')+'</p>'+
 (rows?'<label class="rv-check"><input type="checkbox" data-desk-all> Select unanswered on this page</label><ul class="rv-manage-list">'+rows+'</ul>'+
 '<p>Return removes this reviewer’s access only. The same reviewer may need a separate restore. Other assignments stay active.</p><label>Reason <input maxlength="400" data-desk-reason></label> <button type="button" data-desk-return>Return selected to Admin</button>':'<p>No pending assignments on this page.</p>')+
 (m.trail.length?'<button type="button" data-desk-page="back">Previous</button>':'')+
 (p.next?'<button type="button" data-desk-page="next">Next 25</button>':''))+'</section>';
}
export function manageMarkup(m, reviewers) {
  if (!m) return '';
  const who = reviewers.find((r) => r.userId === m.userId);
  if (!m.items) return '<section class="rv-manage" aria-label="Open questions"><p class="muted" tabindex="-1" role="status">Loading open questions…</p></section>';
  if(m.desk)return deskMarkup(m,who);
  const shown = m.items.filter((x) => (!m.subject || x.subject === m.subject) && (!m.image || (m.image === 'with') === x.image));
  const subjects = [...new Set(m.items.map((x) => x.subject).filter(Boolean))];
  const paged=m.paged===true;
  const others = reviewers.filter((r) => r.active && r.userId !== m.userId);
  const chosen = shown.filter((x) => m.selected.includes(x.assignmentId)).length;
  return '<section class="rv-manage" aria-labelledby="rv-manage-title"><h3 id="rv-manage-title" tabindex="-1">Open questions: ' + e(who?.displayName || '') + '</h3>' +
    (m.lane?deskMarkup(m,who):'') + (paged?'<p>'+e(m.total)+' matching unanswered previews (current count; may change). '+e(m.items.length)+' shown on this page, ordered by assignment ID.</p>':m.items.length===500?'<p>First 500 open previews only. Counts and filters cover this page.</p>':'') +
    '<p class="muted">Not answered yet. Withdrawn questions leave the reviewer’s list and can be assigned to someone else. Answered questions cannot be withdrawn.</p>' +
    '<div class="rv-filters">'+(paged?'<label>Exact subject <input data-rv-page-subject value="'+e(m.subject)+'" placeholder="All subjects"></label>':'<label>Subject <select data-rv-mfilter="subject">' + opt('', 'All', m.subject ?? '') + subjects.map((x) => opt(x, x, m.subject)).join('') + '</select></label>') +
    '<label>Image <select '+(paged?'data-rv-page-image':'data-rv-mfilter="image"')+'>' + opt('', 'With or without', m.image ?? '') + opt('with', 'With image', m.image) + opt('without', 'Without image', m.image) + '</select></label>' +
    (paged?'<button type="button" data-rv-page="filter">Apply / refresh</button>':'')+'<label class="rv-check"><input type="checkbox" data-rv-mall' + (shown.length && chosen === shown.length ? ' checked' : '') + '> Select all shown (' + e(shown.length) + ')</label></div>' +
    (shown.length ? '<ul class="rv-manage-list">' + shown.map((x) => '<li><label class="rv-check"><input type="checkbox" data-rv-mpick="' + e(x.assignmentId) + '"' + (m.selected.includes(x.assignmentId) ? ' checked' : '') + '> <span><span class="muted">' +
      e([x.subject, x.label, x.image ? 'image' : '', x.doubleCheck ? 'to every reviewer' : '', 'due ' + day(x.dueAt)].filter(Boolean).join(' · ')) + '</span><br>' + e(x.stem) + '</span></label></li>').join('') + '</ul>'
      : '<p>No open questions match.</p>') +
    (paged?'<p class="rv-actions">'+(m.trail.length?'<button type="button" data-rv-page="back">Previous</button> ':'')+(m.next?'<button type="button" data-rv-page="next">Next 25</button>':'')+'</p>':'')+'<p class="rv-actions"><span>' + e(chosen) + ' selected</span> <button type="button" data-rv-bulk="withdraw"' + (chosen ? '' : ' aria-disabled="true"') + '>Withdraw</button> ' +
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

function overdueDetail(x, list) {
  if (!x) return '<p class="muted">Choose an overdue question to see its details.</p>';
  return '<div class="rv-desk-overdue-detail" id="rv-overdue-detail"><button type="button" class="secondary rv-desk-back" data-rv-overdue-back>Back to overdue list</button><h3 tabindex="-1" data-rv-detail-focus>Overdue question</h3><p class="muted">' +
    e(x.label) + ' · ' + e(x.reviewer) + ' · due ' + e(day(x.dueAt)) + '</p><p>' + e(x.stem) + '</p>' +
    (x.assignmentId ? '<p class="rv-actions"><button type="button" class="secondary" data-rv-change="extend" data-rv-assignment="' + e(x.assignmentId) + '">Give 3 more days</button> ' +
          '<button type="button" class="text-button" data-rv-change="withdraw" data-rv-assignment="' + e(x.assignmentId) + '">Withdraw</button>' +
          (list.some((r) => r.active && r.userId !== x.reviewerId) ? ' <label>Reassign to <select data-rv-to="' + e(x.assignmentId) + '">' +
            list.filter((r) => r.active && r.userId !== x.reviewerId).map((r) => '<option value="' + e(r.userId) + '">' + e(r.displayName) + '</option>').join('') + '</select></label> ' +
            '<button type="button" class="text-button" data-rv-change="reassign" data-rv-assignment="' + e(x.assignmentId) + '">Reassign</button>' : '') + '</p>' : '') + '</div>';
}

function assignDialog(state) {
  const pre = state.preview;
  const f = state.filter || {};
  const selected = (state.reviewers || []).filter((r) => r.active && !r.awayUntil && (!state.assignTo || state.assignTo.includes(r.userId)));
  const summary = [selected.map((r) => r.displayName).join(', ') || 'No available reviewers', f.subject || 'All subjects',
    f.image ? (f.image === 'with' ? 'With image' : 'Without image') : 'Any image',
    f.taskType ? (WORDS.taskType[f.taskType] || f.taskType) : 'Any task type',
    f.guideline ? 'Guideline-dependent only' : '', state.limit ? 'At most ' + state.limit : 'No question cap',
    'Due in ' + (state.dueDays ?? 7) + ' days'].filter(Boolean).join(' · ');
  return '<dialog class="rv-assign rv-desk-drawer" aria-labelledby="rv-assign-title" data-rv-assign-dialog><div class="rv-desk-drawer-head"><h3 id="rv-assign-title">Assign questions</h3><button type="button" class="secondary" data-rv-assign-close>Close</button></div>' +
      '<p class="muted">Assigns current preview questions not yet assigned. With automatic distribution, guideline-dependent questions go to every available reviewer. When specific reviewers are picked, the preview shows how many each will receive. An edited question goes to a reviewer who has not seen its key.</p>' +
      (state.message && state.assignOpen ? '<p role="status" class="rv-message">' + e(state.message) + '</p>' : '') +
      filterControls(state) + assignToMarkup(state) +
      '<p class="rv-assign-row"><label>Due in <input type="number" min="1" max="30" value="' + e(state.dueDays ?? 7) + '" data-rv-due> days</label> ' +
      '<button type="button" class="secondary" data-rv-preview' + (state.busy ? ' disabled' : '') + '>' + (state.busy ? 'Working…' : 'Preview') + '</button>' +
      (pre ? ' <button type="button" data-rv-assign' + (pre.questions && !state.busy ? '' : ' disabled') + '>Assign ' + e(pre.questions) + '</button>' : '') + '</p>' +
      (pre ? '<div class="rv-desk-plan"><strong>Server preview</strong><p class="muted">' + e(summary) + '</p><p class="rv-preview" role="status">' + (pre.questions
        ? e(pre.questions + ' new · ' + pre.doubleChecked + ' to every reviewer · ' + pre.perReviewer.map((x) => x.displayName + ' ' + x.assigned).join(', ') +
          (pre.editedVersions ? ' · ' + pre.editedVersions + ' edited' + (pre.rechecks ? ' (' + pre.rechecks + ' re-check, not blind)' : '') : '') + ' · due ' + day(pre.dueAt) +
          (pre.skippedSeenKey ? ' · ' + pre.skippedSeenKey + ' skipped: the chosen reviewers already saw their key' : '') +
          (pre.notAssignedOverLimit ? ' · ' + pre.notAssignedOverLimit + ' more left for later (limit)' : ''))
        : 'Nothing new to assign.' + (pre.skippedSeenKey ? ' ' + pre.skippedSeenKey + ' skipped: the chosen reviewers already saw their key.' : '')) + '</p></div>' : '') + '</dialog>';
}

// Assign ALL held drafts from Admin › Reviewers (private review only; learners see nothing).
// Reuses the held-review owner routes and the snapshot/lock guard from held-assign-all-run.js.
export function heldAssignDialog(state) {
  const h = state.held || {};
  const subjects = (state.categories?.subjects || []).map((x) => x.subject);
  const reviewers = h.reviewers || [];
  const busy = Boolean(h.busy);
  const dis = busy ? ' disabled' : '';
  const pre = h.preview;
  const totals = h.totals;
  return '<dialog class="rv-assign rv-desk-drawer" aria-labelledby="rv-held-title" data-rv-held-dialog><div class="rv-desk-drawer-head"><h3 id="rv-held-title">Assign all held drafts</h3><button type="button" class="secondary" data-rv-held-close' + dis + '>Close</button></div>' +
    '<p class="muted">Assigns every held draft in the filter to one reviewer for private review only. Learners see nothing and nothing is published. Already-assigned drafts stay unchanged; unavailable or withdrawn drafts are skipped and reported.</p>' +
    (h.message ? '<p role="status" class="rv-message">' + e(h.message) + '</p>' : '') +
    '<div class="rv-filters" role="group" aria-label="Assign all held drafts">' +
    '<label>Reviewer <select data-rv-held-reviewer' + dis + '>' + opt('', 'Choose reviewer', h.reviewerId ?? '') +
      reviewers.map((r) => opt(r.id, r.name, h.reviewerId)).join('') + '</select></label>' +
    '<label>Subject <select data-rv-held-subject' + dis + '>' + opt('', 'All subjects', h.subject ?? '') +
      subjects.map((x) => opt(x, x, h.subject)).join('') + '</select></label>' +
    '<label>Due in <input type="number" min="1" max="30" value="' + e(h.dueDays ?? 7) + '" data-rv-held-due' + dis + '> days</label></div>' +
    '<p><label class="rv-check"><input type="checkbox" data-rv-held-authorise' + (h.authorise ? ' checked' : '') + dis + '> I authorise this reviewer to see only these held drafts for private review. This does not publish them to learners.</label></p>' +
    '<p class="rv-assign-row"><button type="button" class="secondary" data-rv-held-preview' + dis + '>' + (busy ? 'Working…' : 'Preview count') + '</button>' +
    (pre ? ' <button type="button" data-rv-held-assign' + (busy || !h.authorise ? ' disabled' : '') + '>Assign all ' + e(pre.remaining) + ' held drafts</button>' : '') + '</p>' +
    (pre ? '<div class="rv-desk-plan"><strong>Select-all preview (private review only; learners see nothing)</strong>' +
      '<p class="rv-preview" role="status">Total held drafts: ' + e(pre.total) + ' · Already assigned to this reviewer: ' + e(pre.alreadyAssigned) +
      ' · Remaining to assign: ' + e(pre.remaining) + '</p>' +
      (pre.subjects?.length ? '<ul class="rv-list">' + pre.subjects.map((x) => '<li>' + e(x.subject) + ': ' + e(x.total) + ' held, ' + e(x.alreadyAssigned) + ' already assigned</li>').join('') + '</ul>' : '') + '</div>' : '') +
    (totals ? '<p class="rv-preview" role="status">Processed ' + e(totals.processed) + ' · Assigned ' + e(totals.assigned) + ' · Unchanged ' + e(totals.unchanged) + ' · Skipped ' + e(totals.skipped) + '.</p>' +
      (h.skipped?.length ? '<p class="muted">Skipped (first ' + e(h.skipped.length) + '): ' + e(h.skipped.map((x) => x.id + (x.reason ? ' (' + x.reason + ')' : '')).join(', ')) + '</p>' : '') : '') +
    '</dialog>';
}

const historyLanes={all:'All reviewed questions',study:'Admin preview',held:'Recalled private drafts',original:'Medretica originals'};
const reviewWords={agrees:'Matched proposed key',guessed:'Matched while guessing',reviewer_wrong:'Reviewer corrected own answer',key_wrong:'Key concern',unsure:'Uncertain',cannot_verify:'Cannot verify',no_concern:'No concern recorded',concern:'Concern recorded'};
// The stored catalogue permits up to 20 slots per role. The existing protected
// preview-media route only serves 0..5. Preserve the text and explicit holds for
// larger records without widening the media endpoint or reconstructing references.
export function historyMediaSlots(slots){
 if(!Array.isArray(slots)||slots.length>40||slots.some(i=>!i||!['prompt','explanation'].includes(i.role)||!Number.isInteger(i.position)||i.position<0||i.position>19)||new Set(slots.map(i=>i.role+':'+i.position)).size!==slots.length)return null;
 return slots.map(i=>({role:i.role,position:i.position,fetchable:i.position<=5}));
}
function inspectedHistoryMarkup(q){
 const images=role=>(q.media??[]).filter(x=>x.role===role).map(x=>{
   const label=(role==='prompt'?'Question':'Explanation')+' image '+(x.position+1);
   return '<figure class="rv-history-media"><figcaption>'+e(label)+'</figcaption>'+
     (typeof x.url==='string'&&x.url.startsWith('blob:')?'<img src="'+e(x.url)+'" alt="'+e(label)+'"><p class="muted" hidden data-rv-image-error>Image unavailable or undecodable. Keep on hold.</p>':'<p class="muted">Image unavailable or version cannot be verified. Keep on hold.</p>')+'</figure>';
 }).join('');
 return '<div class="state-block" tabindex="-1" data-rv-inspected><h4>Exact reviewed version</h4><p class="muted">'+e(q.questionVersionId)+'</p><p>'+e(q.stem)+'</p>'+images('prompt')+
   '<ol>'+q.options.map(x=>'<li>'+e(x.id?x.id+'. ':'')+e(x.text)+'</li>').join('')+'</ol><h4>Proposed answer: '+e(q.answerOptionId??'Unknown')+'</h4><h4>Explanation</h4><p>'+e(q.explanation||'No explanation recorded.')+'</p>'+images('explanation')+(q.mediaWarning?'<p class="muted">Media metadata cannot be verified. Keep on hold.</p>':'')+
   '<p class="muted">'+(q.assignmentId?'Private historical text snapshot only. Historical image bytes are not available through this receipt; no clinical approval.':'Private inspection only. Current registered bytes are not proof of historical image authority or medical approval.')+'</p></div>';
}
export function reviewHistoryMarkup(h,reviewers){
 if(!h)return '';
 const who=reviewers.find(r=>r.userId===h.userId);
 const laneButtons=Object.entries(historyLanes).map(([id,label])=>'<button type="button" class="secondary" data-rv-history-lane="'+id+'" aria-pressed="'+(h.lane===id)+'">'+e(label)+'</button>').join(' ');
 const entries=(h.items??[]).map(x=>{
   const lane=h.lane==='all'?x.lane:h.lane,key=lane+':'+x.assignmentId;
   const href=lane==='original'?'/web/held-review.html?'+new URLSearchParams({original:'1',importId:x.importId,questionId:x.questionId,detail:'1',from:'review'}):lane==='held'?'/web/held-review.html?'+new URLSearchParams({questionId:x.questionId,detail:'1',from:'review'}):null;
   const inspected=h.inspected&&(lane==='study'?(!h.inspected.lane||h.inspected.lane==='study')&&h.inspected.questionVersionId===x.versionRef: h.inspected.assignmentId===x.assignmentId&&(!h.inspected.lane||h.inspected.lane===lane));
   return '<li><details'+(h.inspectKey===key||inspected?' open':'')+'><summary><strong>'+e(reviewWords[x.decision]??'Review recorded')+'</strong> · '+e(historyLanes[lane])+' · '+e(x.subject||'Unclassified')+(x.withdrawn?' · Withdrawn (historical)':'')+'<br>'+e(x.stem||x.questionId)+'</summary><p class="muted">'+e(x.questionId)+' · receipt '+e(x.assignmentId)+' · '+e(x.recordedAt)+'</p><p class="muted">Reviewed version: '+e(x.versionRef)+'</p>'+(x.note?'<p>'+e(x.note)+'</p>':'')+(x.evidence?'<p>Reference: '+e(x.evidence)+'</p>':'')+(href?'<button type="button" class="secondary" data-rv-history-private-inspect="'+e(x.assignmentId)+'" data-receipt-lane="'+e(lane)+'">Inspect exact historical receipt →</button> <a class="secondary" href="'+e(href)+'">Open current question</a>':'<button type="button" class="secondary" data-rv-history-inspect="'+e(x.versionRef)+'" data-receipt-id="'+e(x.assignmentId)+'">Inspect reviewed question version →</button>')+(inspected?inspectedHistoryMarkup(h.inspected):'')+'</details></li>';
 }).join('');
 return '<section class="rv-manage" aria-labelledby="rv-history-title"><div class="section-heading"><h3 id="rv-history-title" tabindex="-1">Reviewed questions: '+e(who?.displayName??'Reviewer')+'</h3><button type="button" class="secondary" data-rv-history-close>Close</button></div><p class="muted">Saved review receipts, including withdrawn historical evidence. All reviewed questions are ordered by recorded time; the roster count uses reported completion statistics. Not medical approval or learner release.</p><div class="rv-actions" role="group" aria-label="Question collection">'+laneButtons+'</div>'+
 (h.loading?'<p role="status">Loading reviewed questions…</p>':h.error?'<p role="alert">Could not verify review history. <button type="button" class="secondary" data-rv-history-retry>Retry</button></p>':entries?'<ul class="rv-list">'+entries+'</ul>':'<p>No completed review receipts in this collection.</p>')+
 (h.inspectLoading?'<p role="status">Loading exact reviewed version…</p>':h.inspectError?'<p role="alert">Exact version could not be verified.</p>':'')+
 (h.next&&!h.loading&&!h.error?'<button type="button" class="secondary" data-rv-history-more>More reviewed questions →</button>':'')+'</section>';
}

export function reviewersAdminMarkup(state) {
  const list = state.reviewers, o = state.overview;
  if (!list) return '<div class="section-heading"><div><h2>Reviewers</h2></div></div><p class="muted" role="status">Loading reviewers…</p>';
  const overdue = o?.overdue ?? [];
  const nextDue = new Map(); for (const x of overdue) if (!nextDue.has(x.reviewer)) nextDue.set(x.reviewer, x.dueAt);
  const p = o?.pipeline;
  const stages = [['Not assigned', p?.unassigned], ['With reviewers', p?.waiting], ['Reviewed', p?.reviewed]];
  const view = state.view || 'queue';
  const queue = state.queue || 'needs';
  const overdueItem = state.overdueItem == null ? null : overdue[Number(state.overdueItem)];
  const status = (key, label, count) => '<button class="rv-desk-queue-button" type="button" data-rv-queue="' + key + '" aria-pressed="' + (queue === key) + '"><span>' + label + '</span><strong>' + e(count ?? '—') + '</strong></button>';
  const tab = (key, label) => '<button type="button" class="secondary" data-rv-view="' + key + '" aria-pressed="' + (view === key) + '">' + label + '</button>';
  const detail = queue === 'invites' ? (state.invites?.length ? invitesMarkup(state.invites) : '<h3>Waiting for sign-up</h3><p class="muted">No pending invitations.</p>')
    : queue === 'overdue' ? '<h3>Overdue</h3>' + (overdue.length ? '<div class="rv-desk-overdue' + (overdueItem ? ' rv-desk-overdue-selected' : '') + '"><div class="rv-desk-overdue-list"><ul class="rv-list">' +
      overdue.map((x, i) => '<li><button type="button" class="secondary" data-rv-overdue-item="' + i + '" aria-pressed="' + (String(i) === state.overdueItem) + '"><strong>' + e(x.label || 'Question ' + (i + 1)) + '</strong><span>' + e(x.reviewer) + ' · due ' + e(day(x.dueAt)) + '</span></button></li>').join('') + '</ul></div>' +
      overdueDetail(overdueItem, list) + '</div>' : '<p class="muted">Nothing overdue.</p>')
    : '<h3>Needs you</h3><p class="muted">' + (!p ? 'Could not load the decision count.' : p.needsYou ? e(p.needsYou) + (p.needsYou === 1 ? ' question needs' : ' questions need') + ' an owner decision. Handle flags, guesses and disagreements in Questions.' : 'No questions currently need an owner decision.') + '</p>' +
      '<a class="action-link" href="/web/admin.html#admin-questions">Open Questions →</a>';

  const advanced='<button type="button" class="secondary" data-rv-assign-open>Assign Admin-preview questions</button> <button type="button" data-rv-held-open>Assign all held drafts</button>';
  const header = state.compact ? '<section class="rv-desk"><div class="section-heading"><div><h2>Reviewer team</h2><p>Manage reviewer permissions and workload. Preview release remains separate.</p></div><div class="rv-actions"><button type="button" class="secondary" data-rv-add-open>Add reviewer</button><details><summary>Advanced assignment tools</summary>'+advanced+'</details></div></div>' : '<section class="rv-desk"><div class="section-heading"><div><p class="rv-desk-kicker">Content operations</p><h2>Reviewers</h2><p>Manage reviewers across private question collections. Preview release remains separate.</p></div>' +
    '<div class="rv-actions"><a class="secondary" href="/web/held-review.html">All uploaded drafts · private review</a> <a class="secondary" href="/web/held-review.html?original=1">Original Question Bank · private review</a> <button type="button" class="secondary" data-rv-add-open>Add reviewer</button> <button type="button" class="secondary" data-rv-assign-open>Assign questions</button> <button type="button" data-rv-held-open>Assign all held drafts</button></div></div>';
  return header +
    (state.message && !state.assignOpen ? '<p role="status" class="rv-message">' + e(state.message) + '</p>' : '') +
    (state.copyFallback ? '<label class="rv-copy-fallback">Copy this text <textarea readonly rows="4" data-rv-copy-text>' + e(state.copyFallback) + '</textarea></label>' : '') +
    '<div class="rv-desk-views" role="group" aria-label="Review Desk views">' + tab('queue', state.compact?'Preview workload & invitations':'Work queue') + tab('reviewers', state.compact?'Reviewer roster':'Reviewers') + '</div>' +
    '<section id="rv-work-queue" aria-label="Work queue"' + (view === 'queue' ? '' : ' hidden') + '>' +
      '<div class="rv-desk-queue"><div class="rv-desk-queue-filters" role="group" aria-label="Work queue filter">' +
      status('needs', 'Needs you', p?.needsYou) + status('overdue', 'Overdue', o ? overdue.length : null) + status('invites', 'Waiting for sign-up', state.invites?.length ?? 0) +
      '</div><div class="rv-desk-queue-detail">' + detail + '</div></div>' +
      '<ol class="rv-pipeline rv-desk-pipeline" aria-label="Review pipeline for questions in Admin preview">' + stages.map(([label, value]) => '<li><span>' + e(label) + '</span><strong>' + e(value ?? '—') + '</strong></li>').join('') + '</ol>' +
      auditMarkup(o, state.spotOpen) + '</section>' +
    '<section id="rv-roster" aria-label="Reviewer roster"' + (view === 'reviewers' ? '' : ' hidden') + '><h3>Reviewer roster <small>· ' + e(list.filter((r) => r.active).length) + ' active</small></h3>' +
    reviewHistoryMarkup(state.history,list) + manageMarkup(state.manage, list) + (list.length ? '<ul class="card-grid rv-cards">' + list.map((r) => cardMarkup(r, nextDue)).join('') + '</ul>'
      : '<div class="state-block state-block-empty"><h3>Add your first reviewer</h3><p>Ask them to create a Medretica account, then add them here by email.</p></div>') + '</section>' +
    assignDialog(state) + heldAssignDialog(state) + addDialog(state) + '</section>';
}

function auditMarkup(o, spotOpen = null) {
  const sample = o?.spotCheck ?? [];
  const open = spotOpen == null ? sample.length > 0 : Boolean(spotOpen);
  return '<details class="rv-spot"' + (open ? ' open' : '') + '><summary>Spot-check agreements (' + e(sample.length) + ')</summary><p class="muted">About 1 in 10 agreements, at least one per reviewer. You see disagreements anyway; this is how you notice a reviewer who agrees with everything.</p>' +
      (sample.length ? '<ul class="rv-list">' + sample.map((x) => '<li><span class="muted">' + e(x.label) + ' · ' + e(x.reviewer) + (x.confidence === 3 ? ' · certain' : x.confidence === 2 ? ' · fairly sure' : ' · guessing') + '</span><br>' + e(x.stem) +
        '<br><span>Key: ' + e(x.key) + ') ' + e(x.keyText) + '</span></li>').join('') + '</ul>' : '<p class="muted">No agreements yet.</p>') + '</details>' +
    '<details class="rv-ai-block"><summary>Intake AI check against reviewers</summary>' + aiMarkup(o?.aiVsHuman) + '</details>' +
    '<p class="muted">Reviewer link: <code>' + REVIEWER_LINK + '</code></p>';
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function mountReviewersAdmin({ root, reviewers, setReviewer, assignReview, changeAssignment = null, categories = null, assignmentDesk = null, returnUnanswered = null, openAssignments = null, reviewHistory = null, inspectPrivateReceipt = null, inspectReviewVersion = null, inspectReviewImage = null, changeAssignments = null, cancelInvite = null, heldReviewers = null, heldAssignPreview = null, heldAssignAllChunk = null, compact=false }) {
  let state = { reviewers: null, overview: null, invites: [], message: '', busy: false, preview: null, dueDays: 7, addOpen: false, addError: '', addNotFound: false, draft: {}, copyFallback: '', filter: {}, categories: null, manage: null, history:null, compact, view: compact?'reviewers':'queue', queue: 'needs', overdueItem: null, assignOpen: false, spotOpen: null,
    held: { open: false, reviewers: [], reviewerId: '', subject: '', dueDays: 7, authorise: false, preview: null, previewKey: '', busy: false, message: '', totals: null, skipped: [], resumeAfter: '' } };
  const historyMediaUrls=new Set();
  const clearHistoryMedia=()=>{for(const url of historyMediaUrls)URL.revokeObjectURL(url);historyMediaUrls.clear();};
  let assignmentRevision = 0, assignmentOpener = null, disposed = false, rosterEpoch = 0, manageEpoch = 0, historyEpoch=0;
  const invalidate = () => { assignmentRevision += 1; state.preview = null; };
  const clearPreviewControls = () => {
    invalidate();
    root.querySelector('.rv-desk-plan')?.remove();
    root.querySelector('[data-rv-assign]')?.remove();
  };
  const closeAdd = () => ({ addOpen: false, addError: '', addNotFound: false, draft: {} });
  const activeFilter = () => { const f = {}; for (const [k, v] of Object.entries(state.filter)) if (v !== '' && v !== false && v != null) f[k] = v; return Object.keys(f).length ? f : null; };
  if (categories) categories().then((c) => { if (!disposed) { state.categories = c; render(); } }, () => {});
  async function openDesk(userId,lane='held',subject='',trail=[],notice='',media=''){
    if(disposed||state.busy||!assignmentDesk)return;
    if(lane==='study')return openManage(userId);
    const gen=++manageEpoch;
    historyEpoch++;clearHistoryMedia();state.history=null;
    const m={userId,lane,subject,trail,notice,media,items:null};
    state.manage=m;render();
    try{
      const p=await assignmentDesk({reviewerId:userId,lane,subject,after:trail.at(-1)||'',...(lane==='held'?{media}:{})});
      if(p.contractId!=='assignment-desk-v1'||p.lane!==lane||p.reviewerId!==userId||!Array.isArray(p.items)||p.items.length>25||(lane==='held'&&(p.media!==media||p.items.some(x=>[x.promptReferences,x.explanationReferences].some(n=>n!==null&&(!Number.isSafeInteger(n)||n<0))||(media==='prompt'&&!(x.promptReferences>0))||(media==='explanation'&&!(x.explanationReferences>0))||(media==='none'&&(x.promptReferences!==0||x.explanationReferences!==0))||(media==='unknown'&&x.promptReferences!==null&&x.explanationReferences!==null)))))throw Error();
      m.desk=p;
    }catch{m.desk={error:true};}
    if(disposed||gen!==manageEpoch||state.manage!==m)return;
    m.items=[];render(()=>root.querySelector('#rv-manage-title'));
    root.querySelector('#rv-manage-title')?.scrollIntoView?.({block:'nearest'});
  }
  async function openManage(userId, subject='', image='', trail=[]) {
    if (state.busy || !openAssignments) return;
    historyEpoch++;clearHistoryMedia();state.history=null;
    const gen = ++manageEpoch;
    const paged=Boolean(assignmentDesk);
    state.manage = { userId, lane:paged?'study':null, items: null, selected: [], subject, image, trail, paged };
    render(() => root.querySelector('.rv-manage [role="status"]'));
    try {
      const after=trail.at(-1)||'';
      const r = await openAssignments(userId,paged?{subject,image,after}:undefined);
      if (disposed || gen !== manageEpoch || state.manage?.userId !== userId) return;
      if(paged){
        if(r.contractId!=='recalled-open-assignments-page-v1'||r.reviewerId!==userId||r.subject!==subject||r.image!==image||r.after!==after||!Array.isArray(r.items)||r.items.length>25||!Number.isSafeInteger(r.total)||r.total<0||r.items.some((x,i)=>!Number.isSafeInteger(x.assignmentId)||x.assignmentId<=Number(after||0)||(i&&x.assignmentId<=r.items[i-1].assignmentId)||(subject&&x.subject!==subject)||(image&&(image==='with')!==x.image))||(r.next!==null&&r.next!==String(r.items.at(-1)?.assignmentId)))throw Error('Preview page mismatch');
        state.manage.total=r.total;state.manage.next=r.next;
      }
      state.manage.items = r.items || [];
    } catch (err) {
      if (disposed || gen !== manageEpoch || state.manage?.userId !== userId) return;
      state.manage = null;
      state.message = 'Could not load open questions (' + (err?.code || 'error') + ').';
    }
    if (disposed || gen !== manageEpoch) return;
    render(() => root.querySelector('#rv-manage-title'));
  }
  async function openHistory(userId,lane='all',after=''){
    if(!reviewHistory||disposed)return;
    manageEpoch++;state.manage=null;
    clearHistoryMedia();
    const gen=++historyEpoch,prior=after?state.history?.items??[]:[];
    state.history={userId,lane,items:prior,loading:true,next:null,error:false};
    render(()=>root.querySelector('#rv-history-title'));
    root.querySelector('#rv-history-title')?.scrollIntoView?.({block:'nearest'});
    try{
      const r=await reviewHistory(userId,lane,after);
      if(disposed||gen!==historyEpoch)return;
      const itemLane=x=>lane==='all'?x.lane:lane, key=x=>itemLane(x)+':'+x.assignmentId;
      const last=r?.items?.at(-1);
      const expectedNext=last&&(lane==='all'?JSON.stringify([last.recordedAt??'',last.lane,last.assignmentId]):String(last.assignmentId));
      if(r?.contractId!==(lane==='all'?'owner-reviewer-timeline-v1':'owner-reviewer-submissions-v1')||r.reviewerId!==userId||r.lane!==lane||!Array.isArray(r.items)||r.items.length>40||r.items.some(x=>!Number.isSafeInteger(x.assignmentId)||x.assignmentId<=0||!['study','held','original'].includes(itemLane(x)))||new Set([...prior,...r.items].map(key)).size!==prior.length+r.items.length||(r.next!==null&&(r.next===after||expectedNext!==r.next)))throw Error('Invalid review history');
      state.history={...state.history,items:[...prior,...r.items],loading:false,next:r.next};
    }catch{if(disposed||gen!==historyEpoch)return;state.history={...state.history,loading:false,error:true};}
    render(()=>root.querySelector('#rv-history-title'));
  }
  const focusAttrs = ['data-rv-view', 'data-rv-queue', 'data-rv-overdue-item', 'data-rv-filter', 'data-rv-due', 'data-rv-limit',
    'data-rv-to-pick', 'data-rv-preview', 'data-rv-assign', 'data-rv-manage', 'data-rv-mfilter', 'data-rv-mpick', 'data-rv-mall',
    'data-rv-assign-to', 'data-rv-assign-open', 'data-rv-assign-close',
    'data-rv-held-open', 'data-rv-held-close', 'data-rv-held-reviewer', 'data-rv-held-subject', 'data-rv-held-due', 'data-rv-held-authorise', 'data-rv-held-preview', 'data-rv-held-assign'];
  const findControl = (attr, value) => Array.from(root.querySelectorAll?.((attr === 'data-rv-due' ? 'input[data-rv-due]' : '[' + attr + ']')) ?? []).find((node) => node.getAttribute(attr) === value);
  const render = (target = null) => {
    if (disposed) return;
    const active = root.ownerDocument?.activeElement;
    const focused = ['data-rv-id', 'data-rv-name', 'data-rv-reg'].find((a) => active?.hasAttribute?.(a)) || 'data-rv-id';
    const previous = focusAttrs.find((attr) => active?.hasAttribute?.(attr));
    const scroll = root.querySelector('[data-rv-assign-dialog]')?.scrollTop || 0;
    const openDetails = Array.from(root.querySelectorAll?.('.rv-card-details[open]') ?? []).map((node) => node.closest('[data-reviewer]')?.getAttribute('data-reviewer'));
    root.innerHTML = reviewersAdminMarkup(state);
    for(const img of root.querySelectorAll?.('.rv-history-media img')??[]){
      const bad=()=>{img.hidden=true;const notice=img.nextElementSibling;if(notice)notice.hidden=false;};
      img.addEventListener('error',bad,{once:true});if(img.complete&&img.naturalWidth===0)bad();
    }
    for (const id of openDetails) {
      const details = findControl('data-reviewer', id)?.querySelector('.rv-card-details');
      if (details) details.open = true;
    }
    const dialog = root.querySelector('[data-rv-assign-dialog]');
    if (state.assignOpen && dialog) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.open = true;
      dialog.scrollTop = scroll;
    }
    const heldDialogEl = root.querySelector('[data-rv-held-dialog]');
    if (state.held.open && heldDialogEl) {
      if (typeof heldDialogEl.showModal === 'function') heldDialogEl.showModal();
      else heldDialogEl.open = true;
    }
    if (state.addOpen) root.querySelector('[' + focused + ']')?.focus();
    else if (target) target()?.focus({ preventScroll: true });
    else if (previous) findControl(previous, active.getAttribute(previous))?.focus({ preventScroll: true });
  };
  const openAssign = (opener, userId = null) => {
    if (state.busy) return;
    assignmentOpener = opener;
    if (userId) state.assignTo = [userId];
    state.message = '';
    state.assignOpen = true;
    invalidate();
    render(() => root.querySelector('[data-rv-assign-close]'));
  };
  const focusAssignmentOpener = () => {
    const id = assignmentOpener?.getAttribute?.('data-rv-assign-to');
    return (id ? findControl('data-rv-assign-to', id) : null) || root.querySelector('[data-rv-assign-open]');
  };
  const closeAssign = () => {
    if (!state.assignOpen || state.busy) return;
    invalidate();
    state.assignOpen = false;
    render(focusAssignmentOpener);
  };
  async function load(message = state.message, target = null) {
    const gen = ++rosterEpoch;
    try {
      const r = await reviewers();
      if (disposed || gen !== rosterEpoch) return;
      state = { ...state, reviewers: Array.isArray(r?.reviewers) ? r.reviewers : [], overview: r?.overview ?? null, invites: Array.isArray(r?.invites) ? r.invites : [], overdueItem: null, message, busy: false };
    } catch (err) {
      if (disposed || gen !== rosterEpoch) return;
      state = { ...state, reviewers: [], message: 'Could not load reviewers (' + (err?.code || err?.message || 'error') + ').', busy: false };
    }
    render(target);
  }
  async function act(fn, done) {
    if (state.busy || disposed) return;
    state.busy = true;
    const gen = ++rosterEpoch;
    render();
    try {
      const r = await fn();
      if (disposed || gen !== rosterEpoch) return;
      await load(done(r));
    } catch (err) {
      if (disposed || gen !== rosterEpoch) return;
      state.busy = false;
      state.message = 'Not saved: ' + (err?.code || err?.message || 'error');
      render();
    }
  }
  // ADR-256: null ticks = everyone available (the server's default); a cap is sent only when given.
  const pick = () => {
    const avail = (state.reviewers || []).filter((r) => r.active && !r.awayUntil).map((r) => r.userId);
    const ids = state.assignTo ? state.assignTo.filter((x) => avail.includes(x)) : null;
    if (ids && !ids.length) return false;
    const all = !ids || ids.length === avail.length;
    return { ...(all ? {} : { reviewerIds: ids }), ...(state.limit ? { limit: state.limit } : {}) };
  };
  const dueDays = () => { const d = Math.round(Number(root.querySelector('input[data-rv-due]')?.value || 7)); return Math.min(30, Math.max(1, d || 7)); };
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
  const heldInvalidate = () => { state.held.preview = null; state.held.previewKey = ''; state.held.resumeAfter = ''; state.held.totals = null; state.held.skipped = []; };
  async function openHeld() {
    if (state.held.busy) return;
    state.held.open = true; state.held.message = '';
    render(() => root.querySelector('[data-rv-held-close]'));
    if (!heldReviewers) { state.held.message = 'Held assignment is not available here.'; return render(); }
    try {
      const r = await heldReviewers();
      if (disposed || !state.held.open) return;
      state.held.reviewers = Array.isArray(r?.items) ? r.items : [];
      if (!state.held.reviewerId) {
        const self = state.held.reviewers.find((x) => /moazzam/i.test(x.name || ''));
        if (self) state.held.reviewerId = self.id;
      }
      if (!state.held.reviewers.length) state.held.message = 'No active, agreed reviewers available for held drafts.';
    } catch (err) {
      if (!disposed) state.held.message = 'Could not load held reviewers: ' + (err?.code || err?.message || 'error');
    }
    render();
  }
  async function previewHeld() {
    const h = state.held;
    if (h.busy || !heldAssignPreview) return;
    if (!h.reviewerId) { h.message = 'Choose a reviewer first.'; return render(); }
    h.busy = true; h.message = ''; render();
    try {
      const subject = h.subject || null;
      const r = await heldAssignPreview({ subject, reviewerId: h.reviewerId });
      if (r.contractId !== 'held-owner-assign-preview-v1' || r.privateOnly !== true || r.publishesToLearners !== false) throw Error('Preview receipt mismatch');
      h.preview = r;
      h.previewKey = JSON.stringify([r.subject, r.reviewerId, Number(h.dueDays)]);
      h.resumeAfter = ''; h.totals = null; h.skipped = [];
      h.message = 'Preview ready. Tick authorisation, then assign all.';
    } catch (err) { h.message = 'Could not preview: ' + (err?.code || err?.message || 'error'); }
    h.busy = false;
    render(() => root.querySelector(h.preview ? '[data-rv-held-authorise]' : '[data-rv-held-preview]'));
  }
  async function assignAllHeld() {
    const h = state.held;
    if (h.busy || !heldAssignAllChunk || !h.preview || !h.authorise) return;
    let run;
    try { run = snapshotAssignAllRun({ subject: h.subject || null, reviewerId: h.reviewerId, dueDays: h.dueDays, previewKey: h.previewKey }); }
    catch (err) { h.message = err.message; return render(); }
    h.busy = true; h.message = 'Assigning private held drafts…';
    const totals = { processed: 0, assigned: 0, unchanged: 0, skipped: 0 };
    const skipped = [];
    h.totals = totals; h.skipped = skipped;
    render();
    try {
      let after = h.resumeAfter || '';
      for (;;) {
        const r = await heldAssignAllChunk(assignAllChunkBody(run, after));
        assertAssignAllReceipt(run, r);
        totals.processed += r.processed; totals.assigned += r.assigned; totals.unchanged += r.unchanged; totals.skipped += r.skipped;
        skipped.push(...(r.skippedItems || []));
        h.skipped = skipped.slice(0, 25);
        h.resumeAfter = r.next || '';
        h.message = 'Assigning private held drafts… processed ' + totals.processed + ', assigned ' + totals.assigned + ', unchanged ' + totals.unchanged + ', skipped ' + totals.skipped + '.';
        render();
        if (r.done) break;
        if (!r.next || r.next === after) throw Error('Assign-all cursor did not advance; reconcile before repeating');
        after = r.next;
        if (disposed) return;
      }
      h.resumeAfter = ''; h.authorise = false; h.preview = null; h.previewKey = '';
      h.message = 'Assign-all finished. Assigned ' + totals.assigned + ', unchanged ' + totals.unchanged + ', skipped ' + totals.skipped + '. Learners see nothing.';
    } catch (err) {
      h.message = 'Assign-all stopped after processed ' + totals.processed + '. Press assign all again to resume safely; already assigned drafts stay unchanged. ' + (err?.code || err?.message || '');
    }
    h.busy = false;
    render(() => root.querySelector('[data-rv-held-preview]'));
  }
  const click = async (ev) => {

    const m=state.manage;
    const laneButton=ev.target.closest('[data-rv-lane]');
    if(laneButton&&m)return openDesk(m.userId,laneButton.dataset.rvLane);
    if(m?.desk){
      const nav=ev.target.closest('[data-desk-page]');
      if(nav){
        const dir=nav.dataset.deskPage;
        return openDesk(m.userId,m.lane,dir?m.subject:root.querySelector('[data-desk-subject]').value.trim(),
          dir==='next'?[...m.trail,m.desk.next]:dir==='back'?m.trail.slice(0,-1):[],'',dir?m.media:root.querySelector('[data-desk-media]')?.value||'');
      }
      if(ev.target.closest('[data-desk-all]')){
        for(const box of root.querySelectorAll('[data-desk-item]:enabled'))box.checked=ev.target.checked;
        return;
      }
      if(ev.target.closest('[data-desk-return]')&&!state.busy&&returnUnanswered){
        const items=Array.from(root.querySelectorAll('[data-desk-item]:enabled:checked'),box=>{
          const {assignmentId,digest}=m.desk.items[Number(box.dataset.deskItem)];
          return {assignmentId,digest};
        });
        const reason=root.querySelector('[data-desk-reason]').value.trim();
        const msg=root.querySelector('.qb-desk [role=status]');
        if(!items.length||!reason){msg.textContent='Select unanswered work and enter a reason.';return;}
        const name=state.reviewers.find(x=>x.userId===m.userId)?.displayName;
        if(!name||!window.confirm('Withdraw '+items.length+' unanswered assignments from '+name+'? Other reviewers keep their access.'))return;
        state.busy=true;
        const gen=++manageEpoch;
        msg.textContent='Waiting for withdrawal receipts…';
        for(const c of root.querySelectorAll('.qb-desk button,.qb-desk input'))c.disabled=true;
        let notice;
        try{
          const p=await returnUnanswered({reviewerId:m.userId,lane:m.lane,items,reason,confirm:true});
          if(p.contractId!=='assignment-return-v1'||p.reviewerId!==m.userId||p.lane!==m.lane||p.returned.length!==items.length||!items.every(x=>p.returned.includes(x.assignmentId)))throw Error();
          notice='Returned '+items.length+' to Admin. Assignment receipts '+p.returned.join(', ')+'.';
        }catch{notice='Return unconfirmed. Reconcile the current list and history before retrying.';}
        state.busy=false;
        if(disposed||gen!==manageEpoch)return;
        await openDesk(m.userId,m.lane,m.subject,[],notice,m.media);
        return load(notice);
      }
    }

    const v = ev.target.closest('[data-rv-view]');
    if (v) { state.view = v.getAttribute('data-rv-view'); return render(); }
    const q = ev.target.closest('[data-rv-queue]');
    if (q) { state.queue = q.getAttribute('data-rv-queue'); state.overdueItem = null; return render(); }
    const item = ev.target.closest('[data-rv-overdue-item]');
    if (item) {
      state.overdueItem = item.getAttribute('data-rv-overdue-item');
      return render(() => root.querySelector('[data-rv-detail-focus]'));
    }
    if (ev.target.closest('[data-rv-overdue-back]')) {
      const id = state.overdueItem;
      state.overdueItem = null;
      return render(() => findControl('data-rv-overdue-item', id));
    }
    const at = ev.target.closest('[data-rv-assign-to]');
    if (at) return openAssign(at, at.getAttribute('data-rv-assign-to'));
    const ao = ev.target.closest('[data-rv-assign-open]');
    if (ao) return openAssign(ao);
    if (ev.target.closest('[data-rv-assign-close]')) return closeAssign();
    if (ev.target.closest('[data-rv-held-open]')) return openHeld();
    if (ev.target.closest('[data-rv-held-close]')) { if (!state.held.busy) { state.held.open = false; return render(() => root.querySelector('[data-rv-held-open]')); } return; }
    if (ev.target.closest('[data-rv-held-preview]')) return previewHeld();
    if (ev.target.closest('[data-rv-held-assign]')) return assignAllHeld();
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
    const history=ev.target.closest('[data-rv-history]');
    if(history&&reviewHistory){
      return openHistory(history.getAttribute('data-rv-history'),'all');
    }
    if(ev.target.closest('[data-rv-history-close]')){const id=state.history?.userId;historyEpoch++;clearHistoryMedia();state.history=null;return render(()=>findControl('data-rv-history',id));}
    const hl=ev.target.closest('[data-rv-history-lane]');if(hl&&state.history)return openHistory(state.history.userId,hl.getAttribute('data-rv-history-lane'));
    if(ev.target.closest('[data-rv-history-more]')&&state.history?.next&&!state.history.loading)return openHistory(state.history.userId,state.history.lane,state.history.next);
    if(ev.target.closest('[data-rv-history-retry]')&&state.history)return openHistory(state.history.userId,state.history.lane);
    const privateInspect=ev.target.closest('[data-rv-history-private-inspect]');
    if(privateInspect&&inspectPrivateReceipt&&state.history){
      const assignmentId=Number(privateInspect.getAttribute('data-rv-history-private-inspect')),h=state.history,lane=privateInspect.getAttribute('data-receipt-lane'),entry=h.items.find(x=>x.assignmentId===assignmentId&&(h.lane==='all'?x.lane:h.lane)===lane);
      if(!entry||!['held','original'].includes(lane))return;
      clearHistoryMedia();const gen=++historyEpoch;state.history={...h,inspectKey:lane+':'+assignmentId,inspectLoading:true,inspected:null,inspectError:false};render();
      try{
        const v=await inspectPrivateReceipt(h.userId,lane,assignmentId);if(disposed||gen!==historyEpoch)return;
        if(v?.contractId!=='owner-reviewer-receipt-v1'||v.privateOnly!==true||v.publishesToLearners!==false||v.reviewerId!==h.userId||v.lane!==lane||v.assignmentId!==assignmentId||v.questionId!==entry.questionId||v.versionRef!==entry.versionRef||typeof v.stem!=='string'||!Array.isArray(v.options)||v.options.some(o=>typeof o.text!=='string')||!Array.isArray(v.media)||v.media.length>40||v.media.some(i=>!['prompt','explanation'].includes(i.role)||!Number.isInteger(i.position)||i.position<0||i.position>19)||new Set(v.media.map(i=>i.role+':'+i.position)).size!==v.media.length)throw Error('Exact receipt mismatch');
        state.history={...state.history,inspectLoading:false,inspected:{lane,assignmentId,questionVersionId:v.versionRef,stem:v.stem,options:v.options,answerOptionId:v.answerOptionId,explanation:v.explanation,media:v.media.map(i=>({role:i.role,position:i.position,url:null}))}};
      }catch{if(disposed||gen!==historyEpoch)return;state.history={...state.history,inspectLoading:false,inspectError:true};}
      render(()=>root.querySelector('[data-rv-inspected]'));root.querySelector('[data-rv-inspected]')?.scrollIntoView?.({block:'nearest'});return;
    }
    const hi=ev.target.closest('[data-rv-history-inspect]');
    if(hi&&inspectReviewVersion&&['study','all'].includes(state.history?.lane)){
      const qv=hi.getAttribute('data-rv-history-inspect'),id=Number(hi.getAttribute('data-receipt-id'));if(!state.history.items.some(x=>x.versionRef===qv&&x.assignmentId===id&&(state.history.lane==='study'||x.lane==='study')))return;
      clearHistoryMedia();const gen=++historyEpoch;state.history={...state.history,inspectKey:'study:'+id,inspectLoading:true,inspected:null,inspectError:false};render();
      try{const v=await inspectReviewVersion(qv);if(disposed||gen!==historyEpoch)return;
        if(v?.contractId!=='admin-reviewer-question-v1'||v.questionVersionId!==qv||typeof v.stem!=='string'||!Array.isArray(v.options))throw Error('Version mismatch');
        const slots=historyMediaSlots(v.images);
        const media=await Promise.all((slots??[]).map(async i=>{
          let url=null;
          try{if(i.fetchable&&inspectReviewImage){const blob=await inspectReviewImage(qv,i.role,i.position);if(!disposed&&gen===historyEpoch){url=URL.createObjectURL(blob);historyMediaUrls.add(url);}}}catch{}
          return {role:i.role,position:i.position,url};
        }));
        if(disposed||gen!==historyEpoch)return;
        state.history={...state.history,inspected:{lane:'study',questionVersionId:v.questionVersionId,stem:v.stem,options:v.options.map(x=>({text:x.text})),answerOptionId:v.answerOptionId,explanation:v.explanation,mediaWarning:slots===null,media:media.sort((a,b)=>a.position-b.position)},inspectLoading:false};
      }catch{if(disposed||gen!==historyEpoch)return;state.history={...state.history,inspectLoading:false,inspectError:true};}
      render(()=>root.querySelector('[data-rv-inspected]'));root.querySelector('[data-rv-inspected]')?.scrollIntoView?.({block:'nearest'});return;
    }
    const previewNav=ev.target.closest('[data-rv-page]');
    if(previewNav&&m?.paged&&!state.busy){
      const dir=previewNav.getAttribute('data-rv-page');
      if(dir==='next'&&m.next)return openManage(m.userId,m.subject,m.image,[...m.trail,m.next]);
      if(dir==='back'&&m.trail.length)return openManage(m.userId,m.subject,m.image,m.trail.slice(0,-1));
      if(dir==='filter')return openManage(m.userId,root.querySelector('[data-rv-page-subject]').value.trim(),root.querySelector('[data-rv-page-image]').value,[]);
      return;
    }
    const mg = ev.target.closest('[data-rv-manage]');
    if(mg&&assignmentDesk){
      const id=mg.getAttribute('data-rv-manage');
      return openDesk(id,state.reviewers.find(x=>x.userId===id)?.open?'study':'held');
    }
    if (mg && openAssignments) return openManage(mg.getAttribute('data-rv-manage'));
    if (ev.target.closest('[data-rv-manage-close]')) { manageEpoch += 1; state.manage = null; return render(); }
    const bulk = ev.target.closest('[data-rv-bulk]');
    if (bulk && changeAssignments && state.manage) {
      const m = state.manage, action = bulk.getAttribute('data-rv-bulk');
      const shown = new Set(m.items.filter((x) => (!m.subject || x.subject === m.subject) && (!m.image || (m.image === 'with') === x.image)).map((x) => x.assignmentId));
      const ids = m.selected.filter((x) => shown.has(x));
      if (!ids.length) { state.message = 'Tick the questions first.'; return render(); }
      const toUserId = action === 'reassign' ? root.querySelector('[data-rv-bulk-to]')?.value : null;
      if (state.busy) return;
      const userId = m.userId;
      const name=state.reviewers.find(x=>x.userId===userId)?.displayName;
      if(m.paged&&(!name||!window.confirm(action+' '+ids.length+' unanswered preview assignment(s) for '+name+'? Other reviewers are unaffected.')))return;
      const gen = ++manageEpoch;
      state.busy = true;
      render();
      try {
        const r = await changeAssignments({ assignmentIds: ids, ...(m.paged?{reviewerId:userId}:{}), action, ...(action === 'withdraw' ? {} : { dueDays: 3 }), ...(toUserId ? { toUserId } : {}) });
        if (disposed || gen !== manageEpoch) return;
        const word = action === 'withdraw' ? 'Withdrew' : action === 'extend' ? 'Gave 3 more days on' : 'Reassigned';
        const msg = word + ' ' + r.changed.length + ' question' + (r.changed.length === 1 ? '' : 's') + (r.refused.length ? '; ' + r.refused.length + ' could not be changed (already answered, or the new reviewer had it).' : '.');
        await load(msg);
        if (disposed || gen !== manageEpoch) return;
        return openManage(userId,m.subject,m.image,[]);
      } catch (err) {
        if (disposed || gen !== manageEpoch) return;
        state.busy = false;
        state.message = 'Not saved: ' + (err?.code || err?.message || 'error');
        return render();
      }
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
      if (state.busy || !state.assignOpen) return;
      const days = dueDays(), p = pick();
      if (p === false) { state.message = 'Tick at least one reviewer.'; return render(); }
      invalidate();
      const revision = assignmentRevision;
      state.dueDays = days;
      state.busy = true;
      state.message = '';
      render();
      try {
        const preview = await assignReview(days, true, activeFilter(), p);
        if (revision === assignmentRevision && state.assignOpen) state.preview = preview;
      } catch (err) {
        if (revision === assignmentRevision) state.message = 'Could not preview: ' + (err?.code === 'recalled_assign_no_reviewers' ? 'turn on at least one reviewer first.' : (err?.code || err?.message || 'error'));
      }
      state.busy = false;
      return render(() => root.querySelector(state.preview?.questions ? '[data-rv-assign]' : '[data-rv-preview]'));
    }
    if (ev.target.closest('[data-rv-assign]')) {
      if (state.busy || !state.assignOpen || !state.preview?.questions || dueDays() !== state.dueDays) return;
      const p = pick();
      if (p === false) { state.message = 'Tick at least one reviewer.'; return render(); }
      state.busy = true;
      render();
      try {
        const r = await assignReview(state.dueDays, false, activeFilter(), p);
        invalidate();
        state.assignOpen = false;
        state.busy = false;
        return load('Assigned ' + r.questions + ' questions' + (r.doubleChecked ? ' (' + r.doubleChecked + ' to every chosen reviewer)' : '') + ': ' + r.perReviewer.filter((x) => x.assigned).map((x) => x.displayName + ' ' + x.assigned).join(', ') + '.', focusAssignmentOpener);
      } catch (err) {
        state.busy = false;
        invalidate();
        state.message = 'Not saved: ' + (err?.code || err?.message || 'error') + '. Preview again before assigning.';
        return render(() => root.querySelector('[data-rv-preview]'));
      }
    }
  };
  const change = (ev) => {
    if (ev.target.closest('[data-rv-held-reviewer]')) { if (!state.held.busy) { state.held.reviewerId = ev.target.value; heldInvalidate(); return render(); } return; }
    if (ev.target.closest('[data-rv-held-subject]')) { if (!state.held.busy) { state.held.subject = ev.target.value; heldInvalidate(); return render(); } return; }
    if (ev.target.closest('[data-rv-held-due]')) { if (!state.held.busy) { const d = Math.round(Number(ev.target.value)); state.held.dueDays = Math.min(30, Math.max(1, d || 7)); heldInvalidate(); return render(); } return; }
    if (ev.target.closest('[data-rv-held-authorise]')) { if (!state.held.busy) { state.held.authorise = Boolean(ev.target.checked); return render(); } return; }
    if (ev.target.closest('[data-rv-due]')) { state.dueDays = dueDays(); return clearPreviewControls(); }
    const fl = ev.target.closest('[data-rv-filter]');
    if (fl) { const k = fl.getAttribute('data-rv-filter'); state.filter = { ...state.filter, [k]: fl.type === 'checkbox' ? fl.checked : fl.value }; invalidate(); return render(); }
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
      state.assignTo = [...cur]; invalidate(); return render();
    }
    const lim = ev.target.closest('[data-rv-limit]');
    if (lim) { const v = Math.round(Number(lim.value)); state.limit = v >= 1 && v <= 500 ? v : null; return clearPreviewControls(); }
    const lv = ev.target.closest('[data-rv-level]');
    if (lv) act(() => setReviewer({ userId: lv.getAttribute('data-rv-level'), level: lv.value }), (r) => r.displayName + ' is now ' + r.level + '.');
  };
  const submit = (ev) => { if (ev.target.closest('[data-rv-add-form]')) { ev.preventDefault(); addReviewer(); } };
  const keydown = (ev) => { if (ev.key === 'Escape' && state.addOpen) { state = { ...state, ...closeAdd() }; render(); } };
  // Typing keeps the draft; editing the email clears an old error so it never sits under a corrected address.
  const cancel = (ev) => {
    if (ev.target.hasAttribute?.('data-rv-assign-dialog')) { ev.preventDefault(); closeAssign(); }
    if (ev.target.hasAttribute?.('data-rv-held-dialog')) { ev.preventDefault(); if (!state.held.busy) { state.held.open = false; render(() => root.querySelector('[data-rv-held-open]')); } }
  };
  const input = (ev) => {
    if (ev.target.closest('[data-rv-assign-dialog]') && ev.target.matches?.('[data-rv-due],[data-rv-limit]')) {
      clearPreviewControls();
    }
    if (!ev.target.closest('[data-rv-add-form]')) return;
    readDraft();
    if (ev.target.hasAttribute('data-rv-id') && (state.addError || state.addNotFound)) {
      state = { ...state, addError: '', addNotFound: false };
      root.querySelector('[data-rv-add-form] .field-error')?.remove();
      root.querySelector('[data-rv-invite-save]')?.closest('p')?.remove();
      const btn = root.querySelector('[data-rv-add]'); if (btn) { btn.textContent = 'Add reviewer'; btn.classList.remove('secondary'); }
    }
  };
  const toggle = (ev) => { if (ev.target?.classList?.contains('rv-spot')) state.spotOpen = Boolean(ev.target.open); };
  root.addEventListener('click', click); root.addEventListener('submit', submit); root.addEventListener('keydown', keydown); root.addEventListener('change', change); root.addEventListener('input', input); root.addEventListener('toggle', toggle, true);
  root.addEventListener('cancel', cancel, true);
  render(); load('');
  // Post-import handoff: "Make assignable to reviewer" sets this flag before navigating here.
  try {
    if (sessionStorage.getItem('mlos-open-held-assign') === '1') {
      sessionStorage.removeItem('mlos-open-held-assign');
      openHeld();
    }
  } catch {}
  return () => { disposed = true; clearHistoryMedia(); rosterEpoch += 1; manageEpoch += 1; root.removeEventListener('cancel', cancel, true); root.removeEventListener('click', click); root.removeEventListener('submit', submit); root.removeEventListener('keydown', keydown); root.removeEventListener('change', change); root.removeEventListener('input', input); root.removeEventListener('toggle', toggle, true); };
}
