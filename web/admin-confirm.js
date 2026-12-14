// ADR-240 (data visualisation brief PR 6): typed confirmation for risky Admin actions.
// Suspending a learner, changing their access or changing a feature gate asks the owner to type
// what the action applies to (the learner's email, or the gate name), so a slip on the wrong
// learner or gate cannot go through. The check is in the page only: the server keeps its own
// fixed confirmation phrases (owner-d1-learners.js, owner-d1-reports.js) unchanged, and the page
// sends that phrase only after the typed text matches. After the server records the action, the
// page links to the new audit log entry.
import { showFieldError, clearFieldError } from './form-fields.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/** The server's fixed phrases (unchanged). The page sends one only after the typed text matches. */
export const SERVER_PHRASES = Object.freeze({
  grant_beta: 'GRANT BETA', revoke_beta: 'REVOKE BETA', suspend: 'SUSPEND', restore: 'RESTORE',
  throttle: 'THROTTLE', unthrottle: 'UNTHROTTLE', set_feature_audience: 'SET FEATURE AUDIENCE'
});

/** Same text, ignoring surrounding spaces and letter case (emails and gate names are not case-sensitive here). */
export function typedMatches(typed, expected) {
  const want = String(expected ?? '').trim().toLowerCase();
  return want.length > 0 && String(typed ?? '').trim().toLowerCase() === want;
}

/** The field that asks for the learner's email or the gate name. */
export function typedConfirmField(expected, what) {
  return '<label>Type ' + escape(what) + ' <strong>' + escape(expected) + '</strong> to confirm' +
    '<input name="typedConfirm" data-confirm-expected="' + escape(expected) + '" data-confirm-what="' + escape(what) + '" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>';
}

/** True when the typed text matches; otherwise shows the error under the field and focuses it. */
export function checkTypedConfirm(form) {
  const field = form?.querySelector('input[name="typedConfirm"]');
  if (!field) return false;
  const what = field.dataset.confirmWhat || 'the name';
  if (typedMatches(field.value, field.dataset.confirmExpected)) { clearFieldError(field); return true; }
  showFieldError(field, 'Type ' + what + ' exactly as shown to confirm. Nothing was changed.');
  field.focus();
  return false;
}

/** Receipt line with a link to the new audit log entry. */
export function auditReceiptMarkup(eventId, text) {
  const id = String(eventId || '');
  const link = id ? ' <a href="#owner-audit" data-audit-event="' + escape(id) + '">Open the audit log entry</a>' : '';
  return '<p class="admin-receipt" role="status">' + escape(text) + link + '</p>';
}

/** Tells the audit log to reload, and which entry to show when the owner opens it. */
export function auditChanged(eventId) {
  window.dispatchEvent(new CustomEvent('mlos:admin-audit-changed', { detail: { eventId: String(eventId || '') } }));
}

// The audit log module loads only when its view opens, so this module (loaded with the console)
// remembers which entry the owner asked to see until the audit log has rendered.
let pendingAuditEvent = '';
export function takePendingAuditEvent() { const id = pendingAuditEvent; pendingAuditEvent = ''; return id; }
export function peekPendingAuditEvent() { return pendingAuditEvent; }
if (typeof document !== 'undefined') {
  document.addEventListener('click', event => {
    const link = event.target?.closest?.('a[data-audit-event]');
    if (link) pendingAuditEvent = link.dataset.auditEvent || '';
  }, true);
}
