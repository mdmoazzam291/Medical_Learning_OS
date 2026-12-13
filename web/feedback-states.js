// ADR-228: one way to show that a tap was heard, that the app is waiting for the server, and that
// something was saved. Pages build their HTML as strings, so these helpers return attribute and
// markup strings; markBusy() is for the few pages that change a live button instead.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeText = value => String(value ?? '').replace(/[&<>"']/g, ch => ESCAPES[ch]);

// Attributes for a button that waits for the server: disabled so a second tap cannot submit twice,
// and aria-busy so the layout check and assistive technology can tell busy from merely disabled.
export function busyAttrs(busy, disabled = false) {
  if (busy) return ' disabled aria-busy="true"';
  return disabled ? ' disabled' : '';
}

// The label a busy button shows ("Saving…"); the normal label comes back when busy is false,
// including after an error.
export function busyLabel(busy, idle, working) {
  return escapeText(busy ? working : idle);
}

// The one inline "Saved ✓" confirmation. The detail sentence is optional plain text. savedText() is the
// same content for a status line that already exists and keeps its own role="status".
export function savedText(detail = '') {
  return '<span class="saved-confirm-mark">Saved ✓</span>' +
    (detail ? ' <span class="saved-confirm-detail">' + escapeText(detail) + '</span>' : '');
}
export function savedConfirmation(detail = '') {
  return '<p class="saved-confirm" role="status">' + savedText(detail) + '</p>';
}

// For a live button: show the working label, disable it, and return a function that restores it.
export function markBusy(button, working) {
  if (!button) return () => {};
  const label = button.textContent;
  const wasDisabled = button.disabled;
  button.textContent = working;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  return () => {
    button.textContent = label;
    button.disabled = wasDisabled;
    button.removeAttribute('aria-busy');
  };
}
