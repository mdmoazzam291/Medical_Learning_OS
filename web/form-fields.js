// ADR-234 (visual brief 8): error text under the field.
// A form opts in with the attribute data-field-errors. When the browser finds a field invalid on
// submit, the message appears as text under that field (not the browser's bubble, which disappears
// and is not read the same way by every screen reader), the field gets aria-invalid and points to the
// message with aria-describedby, and focus goes to the first invalid field. The message clears as
// soon as the field becomes valid. Code can show its own message with showFieldError() (for example
// "Passwords do not match.") and remove it with clearFieldError().
// Forms without the attribute (the frozen sign-in landing among them) keep the browser's behaviour.

const MESSAGE_PREFIX = 'field-error-';
let counter = 0;

function errorId(field) {
  if (!field.id) field.id = 'field-' + (++counter) + '-' + (field.name || 'input').replace(/[^a-z0-9_-]/gi, '');
  return MESSAGE_PREFIX + field.id;
}

/** Plain words for the browser's validity flags; falls back to the browser's own message. */
export function fieldMessage(field) {
  const v = field.validity || {};
  const tag = (field.tagName || '').toLowerCase();
  if (v.valueMissing) return tag === 'select' ? 'Choose an option.' : field.type === 'date' ? 'Choose a date.' : 'This can’t be empty.';
  if (v.tooShort) return 'Use at least ' + field.minLength + ' characters.';
  if (v.tooLong) return 'Use at most ' + field.maxLength + ' characters.';
  if (v.typeMismatch && field.type === 'email') return 'Enter an email address like name@example.com.';
  if (v.rangeUnderflow && field.type === 'date') return 'Choose a date from ' + field.min + ' on.';
  return field.validationMessage || 'Check this field.';
}

export function showFieldError(field, message) {
  if (!field) return null;
  const id = errorId(field);
  let note = field.ownerDocument.getElementById(id);
  if (!note) {
    note = field.ownerDocument.createElement('p');
    note.id = id;
    note.className = 'field-error';
    // Under the field; when the field sits inside its <label>, under the label.
    const anchor = field.closest('label') || field;
    anchor.after(note);
  }
  note.textContent = message;
  note.hidden = false;
  field.setAttribute('aria-invalid', 'true');
  const described = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
  if (!described.includes(id)) field.setAttribute('aria-describedby', [...described, id].join(' '));
  return note;
}

export function clearFieldError(field) {
  if (!field || field.getAttribute('aria-invalid') !== 'true') return;
  const id = errorId(field);
  field.removeAttribute('aria-invalid');
  const rest = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(x => x && x !== id);
  if (rest.length) field.setAttribute('aria-describedby', rest.join(' ')); else field.removeAttribute('aria-describedby');
  field.ownerDocument.getElementById(id)?.remove();
}

const optedIn = field => Boolean(field?.form?.hasAttribute?.('data-field-errors'));

/** True when no earlier field of the same form is invalid. The browser fires "invalid" once for each
 *  invalid field, in order, so this puts focus on the first one only. Reads validity without
 *  checkValidity(), which would fire "invalid" again. */
export function isFirstInvalid(field) {
  for (const el of field?.form?.elements || []) {
    if (el === field) return true;
    if (el.willValidate && el.validity && !el.validity.valid) return false;
  }
  return true;
}

function onInvalid(event) {
  const field = event.target;
  if (!optedIn(field)) return;
  event.preventDefault();
  showFieldError(field, fieldMessage(field));
  if (isFirstInvalid(field)) field.focus({ preventScroll: false });
}

function onEdit(event) {
  const field = event.target;
  if (!optedIn(field) || field.getAttribute('aria-invalid') !== 'true') return;
  // Editing clears the message once the browser finds the field valid, or updates it when the field is
  // still invalid for another reason. A check made in code (such as matching passwords) runs again on
  // the next submit.
  if (field.validity?.valid) clearFieldError(field);
  else showFieldError(field, fieldMessage(field));
}

if (typeof document !== 'undefined') {
  document.addEventListener('invalid', onInvalid, true);
  document.addEventListener('input', onEdit, true);
  document.addEventListener('change', onEdit, true);
}
