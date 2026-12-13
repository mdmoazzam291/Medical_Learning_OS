import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { busyAttrs, busyLabel, savedConfirmation, savedText, markBusy } from '../web/feedback-states.js';
import { formatText, formatStem } from '../web/text-format.js';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const [css, medical, vault, exam, help, phoneNav, library, account] = await Promise.all([
  read('web/ui-foundation.css'), read('web/medical.js'), read('web/vault.js'), read('web/exam.js'),
  read('web/help.js'), read('web/phone-navigation.js'), read('web/library-enhancements.js'), read('web/account.js')
]);
const adr228 = css.slice(css.indexOf('/* ADR-228'));

test('ADR-228 busy helpers disable the button, mark it busy and swap the label', () => {
  assert.equal(busyAttrs(true), ' disabled aria-busy="true"');
  assert.equal(busyAttrs(false), '');
  assert.equal(busyAttrs(false, true), ' disabled');
  assert.equal(busyLabel(true, 'Save note', 'Saving…'), 'Saving…');
  assert.equal(busyLabel(false, 'Save note', 'Saving…'), 'Save note');
  assert.equal(busyLabel(false, '<b>x</b>', 'y'), '&lt;b&gt;x&lt;/b&gt;');
});

test('ADR-228 markBusy restores the label and the earlier disabled state, also after an error', () => {
  const attrs = new Map();
  const button = { textContent: 'Ask', disabled: false, setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k) };
  const restore = markBusy(button, 'Asking…');
  assert.equal(button.textContent, 'Asking…');
  assert.equal(button.disabled, true);
  assert.equal(attrs.get('aria-busy'), 'true');
  restore();
  assert.equal(button.textContent, 'Ask');
  assert.equal(button.disabled, false);
  assert.equal(attrs.has('aria-busy'), false);
  assert.doesNotThrow(() => markBusy(null, 'x')());
});

test('ADR-228 one "Saved ✓" pattern with escaped detail', () => {
  assert.equal(savedConfirmation(), '<p class="saved-confirm" role="status"><span class="saved-confirm-mark">Saved ✓</span></p>');
  assert.match(savedConfirmation('<img src=x>'), /<span class="saved-confirm-detail">&lt;img src=x&gt;<\/span>/);
  assert.match(savedText('On this device.'), /^<span class="saved-confirm-mark">Saved ✓<\/span> /);
});

test('ADR-228 server-waiting buttons use the busy pattern on Study, Exam, Vault, Help and Account', () => {
  assert.match(medical, /busyLabel\(state\.busy, 'Check answer →', 'Checking…'\)/);
  assert.match(medical, /busyAttrs\(state\.busy, !selected\)/);
  // Only the pressed start button says "Opening…"; the other stays disabled with its own label.
  assert.match(medical, /busyLabel\(state\.busy && state\.busyAction === 'study-now', 'Open ' \+ studyMinutes \+ ' min session →', 'Opening…'\)/);
  assert.match(medical, /busyLabel\(state\.busy && state\.busyAction === 'start', 'Open QBank session →', 'Opening…'\)/);
  assert.match(medical, /busyAttrs\(state\.busy && state\.busyAction === 'study-now', state\.busy\)/);
  assert.match(medical, /busyAttrs\(state\.busy && state\.busyAction === 'start', state\.busy \|\| !state\.questions\.length\)/);
  assert.match(medical, /state\.busyAction = 'study-now';/);
  assert.match(medical, /state\.busyAction = 'start';/);
  assert.match(medical, /busyLabel\(state\.editBusy, 'Save new version', 'Saving…'\)/);
  // ADR-229 follow-up: only the pressed Exam start card says "Starting…", and Next says "Loading…" only when Next was pressed.
  assert.match(exam, /busyLabel\(state\.busy && state\.busyStart === testing, 'Start ' \+ \(testing \? 'internal test mock' : 'full mock'\) \+ ' →', 'Starting…'\)/);
  assert.match(exam, /state\.busyStart = testing;/);
  assert.match(medical, /busyAttrs\(state\.busy && state\.busyAction === 'next', state\.busy\) \+ '>' \+ busyLabel\(state\.busy && state\.busyAction === 'next', /);
  assert.match(medical, /state\.busyAction = 'next';/);
  for (const label of ['Save note', 'Save changes', 'Save my correction', 'Save private correction']) assert.match(vault, new RegExp("submitButton\\('(primary|secondary)', '[^']+'( \\+ [^,]+)?, '" + label + "'\\)"));
  assert.match(vault, /'Report a possible error in the reviewed note', 'Sending…'\)/);
  // Each failure path clears the busy form, so the button returns to normal on error.
  assert.equal((vault.match(/busy: false, busyForm: null, error:/g) || []).length, 4);
  assert.match(help, /markBusy\(form\.querySelector\('button\[type="submit"\]'\), 'Asking…'\)/);
  assert.match(help, /finally \{ busy = false; restore\(\); \}/);
  assert.equal((account.match(/retentionSaving \? 'disabled aria-busy="true"'/g) || []).length, 2);
});

test('ADR-228 saves confirm with the shared pattern', () => {
  assert.match(medical, /savedConfirmation\(state\.editMessage \|\| ''\)/);
  assert.doesNotMatch(medical, /'Saved as version '/);
  assert.match(vault, /savedFor\('create-note'\)/);
  assert.match(vault, /savedFor\('note:' \+ annotation\.annotationId\)/);
  assert.match(vault, /savedFor\('create-correction', 'The reviewed note was not changed\.'\)/);
  assert.match(vault, /state\.saved = null;\n {4}loadDetail\(/);
  assert.match(library, /savedText\('This view is on this device\.'\)/);
});

test('ADR-228 pressed, busy and motion CSS: transform/opacity only and nothing animates under reduce motion', () => {
  assert.match(adr228, /:active:not\(:disabled\):not\(\[aria-busy="true"\]\):not\(\[data-account-landing-enhanced\] \*\)\{transform:scale\(\.98\)\}/);
  assert.match(adr228, /fieldset:disabled label\.option:active\{transform:none\}/);
  assert.match(adr228, /button\[aria-busy="true"\],button\[aria-busy="true"\]:disabled\{opacity:\.85;cursor:progress\}/);
  // Every animation/transition declaration in the block sits inside a no-preference query.
  const outside = adr228.replace(/@media \(prefers-reduced-motion:no-preference\)\{[^]*?\n\}/g, '');
  assert.doesNotMatch(outside, /(^|[;{])\s*(animation|transition)\s*:/m);
  for (const ms of [...adr228.matchAll(/(?:animation|transition):[^;}]*?(\.\d+)s/g)].map(m => Number(m[1]) * 1000)) assert.ok(ms >= 150 && ms <= 200, 'duration ' + ms + 'ms');
  // ADR-214's global switch is still there and still last-resort for anything else.
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\n {2}\*,\*::before,\*::after\{animation-duration:\.01ms!important/);
  assert.match(adr228, /\.answer-feedback\.reveal,\.saved-confirm\{animation:mlos-enter \.18s ease-out\}/);
  assert.match(adr228, /#mlos-area-sheet\[data-motion="leave"\] \.mlos-sheet\{animation:mlos-sheet-out/);
  assert.match(adr228, /\.vault-concept-button\.selected,\.cw-concept\.selected,\.subject-grid button\[aria-pressed=true\]\{[^}]*box-shadow:inset 4px 0 0 var\(--forest\)/);
});

test('ADR-228 answer reveal runs once, and the phone sheet animates only without reduce motion', () => {
  assert.match(medical, /revealPending: true/);
  assert.match(medical, /else root\.innerHTML = state\.session \? studyView\(\) : overview\(\);\n {2}state\.revealPending = false;/);
  assert.match(phoneNav, /const reducedMotion = \(\) => window\.matchMedia\?\.\('\(prefers-reduced-motion: reduce\)'\)\.matches;/);
  assert.match(phoneNav, /if \(host && restoreFocus && !host\.hidden && !reducedMotion\(\)\) \{\n {4}host\.dataset\.motion = 'leave';/);
  assert.match(phoneNav, /if \(sheetLeaveTimer\) \{ clearTimeout\(sheetLeaveTimer\);/);
});

test('ADR-228 follow-ups from the ADR-227 review: entities decode once and long spaces stay fast', () => {
  assert.equal(formatStem('&amp;lt;x&amp;gt;'), '&amp;lt;x&amp;gt;');
  assert.match(formatText('&amp;lt;x&amp;gt;'), /<p>&amp;lt;x&amp;gt;<\/p>/);
  assert.match(formatText('- &amp;lt;a\n- b'), /<li>&amp;lt;a<\/li>/);
  const started = Date.now();
  formatText('x' + ' '.repeat(200000) + 'y Option A: a Option B: b');
  assert.ok(Date.now() - started < 500, 'option run on long spaces took ' + (Date.now() - started) + 'ms');
  assert.match(formatText('Lead. Other options: Option A: a Option B: b'), /<p>Lead\.<\/p><p class="fmt-options-heading">/);
});

test('ADR-229 every Study and Exam busy entry names its own action, so a busy label never belongs to an earlier press', () => {
  // A later optional recall rating must not inherit busyAction 'next' from an earlier Next press (separate review of #623).
  const studyEntries = [...medical.matchAll(/state\.busy = true;\n(\s*)(.*)/g)].map(m => m[2]);
  assert.ok(studyEntries.length >= 5);
  for (const line of studyEntries) assert.match(line, /^state\.busyAction = '[a-z-]+';$/);
  assert.deepEqual(studyEntries.map(l => l.match(/'([a-z-]+)'/)[1]).sort(), ['check', 'next', 'rate', 'start', 'study-now']);
  const examEntries = [...exam.matchAll(/state\.busy = true;\n(\s*)(.*)/g)].map(m => m[2]);
  assert.ok(examEntries.length >= 6);
  for (const line of examEntries) assert.match(line, /^state\.busyStart = (testing|null);$/);
});
