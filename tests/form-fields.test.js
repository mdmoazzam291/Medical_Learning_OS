// ADR-234 (visual brief 8): one style for text fields, selects, text areas and search, error text
// under the field, 16px text so iPhone does not zoom, and a NeuralVault search hint that fits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fieldMessage, showFieldError, clearFieldError, isFirstInvalid } from '../web/form-fields.js';
import { publicFiles } from '../scripts/public-surface.js';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

// A minimal element: enough of the DOM for showFieldError/clearFieldError.
function fakeDocument() {
  const byId = new Map();
  const make = tag => {
    const attrs = new Map();
    const el = {
      tagName: tag.toUpperCase(), id: '', className: '', textContent: '', hidden: false, after(node) { this.next = node; if (node.id) byId.set(node.id, node); },
      remove() { byId.delete(this.id); this.removed = true; }, closest: () => null,
      setAttribute: (k, v) => attrs.set(k, String(v)), getAttribute: k => attrs.has(k) ? attrs.get(k) : null, removeAttribute: k => attrs.delete(k)
    };
    return el;
  };
  const doc = { createElement: make, getElementById: id => byId.get(id) || null };
  return { doc, make };
}

test('ADR-234: plain messages for the browser validity flags', () => {
  assert.equal(fieldMessage({ tagName: 'TEXTAREA', validity: { valueMissing: true } }), 'This can’t be empty.');
  assert.equal(fieldMessage({ tagName: 'SELECT', validity: { valueMissing: true } }), 'Choose an option.');
  assert.equal(fieldMessage({ tagName: 'INPUT', type: 'search', minLength: 2, validity: { tooShort: true } }), 'Use at least 2 characters.');
  assert.equal(fieldMessage({ tagName: 'INPUT', type: 'email', validity: { typeMismatch: true } }), 'Enter an email address like name@example.com.');
  assert.equal(fieldMessage({ tagName: 'INPUT', type: 'text', validity: { patternMismatch: true }, validationMessage: 'Browser text' }), 'Browser text');
});

test('ADR-234: the message sits under the field, is linked to it and clears', () => {
  const { doc, make } = fakeDocument();
  const field = make('textarea'); field.name = 'bodyMarkdown'; field.ownerDocument = doc;
  field.setAttribute('aria-describedby', 'hint');
  const note = showFieldError(field, 'This can’t be empty.');
  assert.ok(field.id, 'a field without an id gets one');
  assert.equal(field.next, note, 'the message is placed right after the field');
  assert.equal(note.className, 'field-error');
  assert.equal(note.textContent, 'This can’t be empty.');
  assert.equal(field.getAttribute('aria-invalid'), 'true');
  assert.equal(field.getAttribute('aria-describedby'), 'hint ' + note.id, 'keeps the existing description');
  showFieldError(field, 'Passwords do not match.');
  assert.equal(field.getAttribute('aria-describedby'), 'hint ' + note.id, 'showing again does not repeat the id');
  assert.equal(note.textContent, 'Passwords do not match.');
  clearFieldError(field);
  assert.equal(field.getAttribute('aria-invalid'), null);
  assert.equal(field.getAttribute('aria-describedby'), 'hint');
  assert.equal(note.removed, true);
});

test('ADR-234: one field style in the shared layer, not on the frozen landing or policy pages; Admin included since ADR-238', async () => {
  const css = await read('web/ui-foundation.css');
  const block = css.slice(css.indexOf('/* ADR-234'));
  assert.ok(block.length > 100, 'ADR-234 block present');
  const main = block.split('\n').find(line => line.includes('min-height:44px'));
  assert.ok(main, 'shared rule sets a 44px minimum height');
  for (const part of ['body.mlos-app:not(.account-landing-active)', 'select', 'textarea', 'border:1px solid var(--muted)', 'border-radius:var(--radius-sm)', '.policy-document *'])
    assert.ok(main.includes(part), 'shared rule includes ' + part);
  for (const type of ['checkbox', 'radio', 'range', 'file', 'hidden']) assert.ok(main.includes('[type=' + type + ']'), type + ' inputs are left alone');
  assert.match(block, /textarea:not\(\[hidden\]\):not\(:where\([^)]*\)\)\{min-height:120px/, 'the text area rule outweighs the shared 44px rule');
  assert.match(block, /:focus-visible[^{]*\{outline:2px solid var\(--accent\);outline-offset:2px/);
  assert.match(block, /\[aria-invalid=true\][^{]*\{border-color:var\(--danger/);
  assert.match(block, /\.field-error\{[^}]*color:var\(--danger/);
  assert.match(css, /input,select,textarea,input\[type=search\]\{font-size:max\(16px,var\(--text-body\)\)!important\}/, 'fields never go below 16px so iPhone does not zoom (UI audit #13: they follow the body text above that)');
  assert.doesNotMatch(block, /style=/);
});

test('ADR-234: area rules no longer restyle fields on their own', async () => {
  const styles = await read('web/styles.css');
  for (const selector of ['.vault-editor textarea,.vault-note textarea', '.vault-detail textarea', '.review-decision-form textarea', '.source-rights-form textarea']) {
    const rule = styles.slice(styles.indexOf(selector + '{')).split('}')[0];
    assert.doesNotMatch(rule, /border:|background:|padding:|border-radius:/, selector + ' keeps only layout');
  }
  const library = await read('web/library.css');
  assert.doesNotMatch(library, /\.library-page textarea\{[^}]*border:/);
  const nmc = await read('web/nmc-catalogue.css');
  assert.doesNotMatch(nmc, /\.nmc-filters input,\.nmc-filters select\{[^}]*min-height/);
});

test('ADR-234: learner forms show error text under the field; the sign-in landing keeps the browser behaviour', async () => {
  const vault = await read('web/vault.js');
  for (const form of ['data-form="update-note"', 'data-form="content-report"', 'data-form="create-correction"', 'id="create-note-form"', 'id="vault-search-form"'])
    assert.match(vault, new RegExp('<form data-field-errors ' + form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '|<form ' + form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^>]*data-field-errors'), form);
  assert.match(await read('web/preparation-view.js'), /<form id="preparation-profile-form" data-field-errors>/);
  assert.match(await read('web/first-run.js'), /<form id="first-run-goal" class="first-run-form" data-field-errors>/);
  assert.match(await read('web/nmc-catalogue.js'), /<form class="nmc-filters" role="search" data-field-errors>/);
  const account = await read('web/account.js');
  for (const id of ['recovery-password-form', 'add-password-form']) assert.match(account, new RegExp('<form id="' + id + '" data-field-errors>'));
  assert.equal((account.match(/showFieldError\(form\.elements\.confirmPassword, 'Passwords do not match\.'\)/g) || []).length, 2);
  const signedOut = account.slice(account.indexOf('function signedOut() {'), account.indexOf('\nfunction retentionPilotPanel()'));
  assert.doesNotMatch(signedOut, /data-field-errors/, 'the frozen sign-in forms are not opted in');
  assert.match(await read('web/navigation.js'), /import '\/web\/form-fields\.js';/);
  assert.ok(publicFiles.includes('web/form-fields.js'));
});

test('ADR-234: the NeuralVault search hint is short enough for desktop', async () => {
  const vault = await read('web/vault.js');
  assert.match(vault, /placeholder="Search concepts and notes"/);
  assert.doesNotMatch(vault, /Concept, alias, note, or your annotation/);
  assert.match(vault, /<label>Search NeuralVault/, 'the search keeps its visible label');
});

test('ADR-234: the header search hint fits the desktop header', async () => {
  const nav = await read('web/navigation-view.js');
  assert.equal((nav.match(/placeholder="Search the library"/g) || []).length, 2);
  assert.doesNotMatch(nav, /Search concepts, questions/);
  assert.match(nav, /Search all published content/, 'the hidden label is unchanged');
});

test('ADR-234: with several invalid fields, only the first takes focus', () => {
  const field = valid => ({ willValidate: true, validity: { valid } });
  const hidden = { willValidate: false, validity: { valid: false } };
  const password = field(false), confirm = field(false), button = { willValidate: false };
  const form = { elements: [hidden, password, confirm, button] };
  password.form = form; confirm.form = form;
  assert.equal(isFirstInvalid(password), true, 'the first invalid field takes focus');
  assert.equal(isFirstInvalid(confirm), false, 'a later invalid field does not');
  password.validity.valid = true;
  assert.equal(isFirstInvalid(confirm), true, 'once the earlier field is valid, the next one is first');
});

test('ADR-234: a password mismatch message clears once the passwords match', async () => {
  const account = await read('web/account.js');
  assert.equal((account.match(/return;\n      \}\n      clearFieldError\(form\.elements\.confirmPassword\);/g) || []).length, 2);
});
