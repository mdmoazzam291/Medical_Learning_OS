import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { searchSuggestions } from '../src/domain/phone-navigation.js';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('phone navigation CSS uses theme tokens instead of hardcoded forest-green or amber hexes', async () => {
  const css = await read('web/navigation.css');
  assert.match(css, /\.mlos-tabbar a\.mlos-tab-open\{background:var\(--forest\)!important;color:var\(--surface\)!important\}/);
  assert.match(css, /\.mlos-resume\{[^}]*background:var\(--forest\);color:var\(--surface\)/);
  assert.match(css, /\.mlos-sheet-concept a\[aria-current=page\]\{background:var\(--forest\);border-color:var\(--forest\);color:var\(--surface\)\}/);
  assert.match(css, /\.mlos-sheet-pin\[aria-pressed=true\]\{color:var\(--forest\)\}/);
  assert.doesNotMatch(css, /\.mlos-tab-open\{[^}]*#183e34/);
  assert.doesNotMatch(css, /\.mlos-sheet-pin\[aria-pressed=true\]\{color:#8a5a00\}/);
});

test('phone resume bar guard suppresses both /web/medical.html and clean URL /web/medical', async () => {
  const src = await read('web/phone-navigation.js');
  assert.match(src, /if \(\/\\\/medical\(\?:\\\.html\)\?\$\/\.test\(location\.pathname\)\) return;/);
});

test('phone header search routes Set exam goals to Account and includes Open NeuralVault shortcut', () => {
  const goals = searchSuggestions('exam goals');
  assert.ok(goals.actions.some(a => a.label === 'Set exam goals' && a.href === '/web/account.html'));
  const vault = searchSuggestions('vault');
  assert.ok(vault.actions.some(a => a.label === 'Open NeuralVault' && a.href === '/web/vault.html'));
});
