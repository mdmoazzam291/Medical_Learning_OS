// Fixes from the 13 December 2026 signed-in review of medretica.com.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('the navigation shell goes after "Skip to content", so the skip link is the first Tab stop', async () => {
  const js = await read('web/navigation.js');
  assert.match(js, /const skipLink = document\.querySelector\('body > a\.skip'\);/);
  assert.match(js, /skipLink\.after\(shell\); else document\.body\.prepend\(shell\);/);
  const css = await read('web/ui-foundation.css');
  // ADR-225: named layers; --z-dialog (60) is above --z-header (30).
  assert.match(css, /\.skip:focus\{z-index:var\(--z-dialog\)\}/, 'the focused skip link sits above the fixed header');
  assert.match(css, /--z-header:30;[\s\S]*--z-dialog:60;/);
});

test('menu chevrons are decorative and not read out by screen readers', async () => {
  const css = await read('web/navigation.css');
  assert.doesNotMatch(css, /content:'›';/);
  assert.equal(css.match(/summary::after\{content:'›' \/ '';/g)?.length, 2);
});

test('NeuralVault says it is loading instead of showing an empty Vault before the index arrives', async () => {
  const js = await read('web/vault.js');
  assert.match(js, /const indexLoading = state\.loading && !state\.concepts\.length && !Array\.isArray\(state\.searchResults\);/);
  assert.match(js, /Loading concepts…/);
  assert.match(js, /\(indexLoading \? '…' : visibleConcepts\.length\)/);
});

test('Exams shows no internal milestone badge and no email address in its heading', async () => {
  const js = await read('web/exam.js');
  assert.doesNotMatch(js, /class="badge">M08</);
  assert.doesNotMatch(js, /state\.user\?\.email \|\| 'Authenticated learner'/);
});

test('answered options fade by colour with a solid edge, and stacked Home buttons have a gap on phones', async () => {
  const css = await read('web/ui-foundation.css');
  assert.match(css, /#medical-app fieldset:disabled \.option:not\(\.correct\):not\(\.chosen-incorrect\)\{border-style:solid\}/);
  assert.match(css, /\.hero\.study-next \.action-link\+\.action-link\{margin-top:10px\}/);
  assert.match(css, /\.hero h2,\.vault-reading h2,\.study-entry-card h2\{font-weight:700\}/);
});
