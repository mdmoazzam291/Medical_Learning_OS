import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

// ADR-218: responsive step 5, Account and Exam.

test('Account wraps its menu and sections so the menu can sit at the side from 900px', async () => {
  const account = await read('web/account.js');
  const css = await read('web/ui-foundation.css');
  assert.match(account, /<div class="account-layout">\$\{jumpNav\}<div class="account-sections"><section class="panel" id="account-record">/);
  assert.match(account, /<\/details><\/div><\/div><\/main>`/);
  assert.match(css, /@media \(min-width:900px\)\{[^@]*?\.account-layout\{display:grid;grid-template-columns:13rem minmax\(0,1fr\)/s);
  assert.match(css, /\.account-jump-nav\{position:sticky;top:calc\(var\(--page-top\) \+ 16px\);flex-direction:column/);
  assert.match(css, /\.account-sections\{container:account-sections \/ inline-size/);
  assert.match(css, /@container account-sections \(max-width:719\.98px\)\{\.account-security-grid\{grid-template-columns:1fr\}\}/);
  assert.match(css, /\.account-sections \[id\]\{scroll-margin-top:calc\(var\(--page-top\) \+ 16px\)\}/);
});

test('Exam puts the timer card and the navigator in one sticky side column on tablet and desktop', async () => {
  const exam = await read('web/exam.js');
  const css = await read('web/ui-foundation.css');
  assert.match(exam, /<main id="main" class="exam-page exam-active"><h1 class="mlos-sr-only">Exam in progress<\/h1><div class="exam-layout"><div class="exam-rail"><div class="exam-topbar">/);
  assert.ok(exam.indexOf('<div class="exam-rail">') < exam.indexOf('<aside class="exam-palette panel"'));
  assert.ok(exam.indexOf('</aside></div><section class="panel exam-question"') > 0, 'the rail closes after the navigator, before the question');
  assert.match(css, /@media \(min-width:600px\) and \(min-height:500\.02px\)\{[^@]*?\.exam-rail\{position:sticky;top:calc\(var\(--page-top\) \+ 16px\);[^}]*max-height:calc\(100dvh - var\(--page-top\) - 11rem\);overflow-y:auto/s);
  assert.match(css, /\.exam-rail>\.exam-topbar\{position:sticky;top:0;z-index:1\}/);
  assert.match(css, /\.exam-question fieldset\{max-width:var\(--measure\)\}/);
});

test('Exam on a phone: the timer bar sticks under the top bar and the navigator is a modal bottom sheet', async () => {
  const exam = await read('web/exam.js');
  const css = await read('web/ui-foundation.css');
  assert.match(css, /\.exam-rail\{display:contents\}/);
  assert.match(css, /\.exam-topbar\{position:sticky;top:var\(--page-top\);z-index:4/);
  assert.match(css, /\.exam-sheet\{position:fixed;inset:auto 0 0;/);
  assert.match(css, /\.exam-sheet \.exam-palette-button\{min-height:44px\}/);
  assert.match(exam, /const PALETTE_SHEET_QUERY = '\(max-width: 599\.98px\), \(max-height: 500px\)';/);
  assert.match(exam, /<dialog class="exam-sheet" id="exam-palette-sheet" aria-labelledby="exam-sheet-title">/);
  assert.match(exam, /if \(sheet && !sheet\.open\) sheet\.showModal\(\);/);
  // Escape, Close, the backdrop and choosing a question all close the sheet through state.
  assert.match(exam, /root\.addEventListener\('cancel', event => \{/);
  assert.match(exam, /if \(action === 'close-palette'\) closePaletteSheet\(\);/);
  assert.match(exam, /state\.questionIndex = index;\n\s+state\.paletteOpen = false;/);
  // No inline styles (CSP style-src 'self').
  assert.doesNotMatch(exam, /style="/);
  assert.doesNotMatch(exam, /\.style\./);
});
