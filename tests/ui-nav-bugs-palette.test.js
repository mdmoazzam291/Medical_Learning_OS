import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchSuggestions } from '../src/domain/phone-navigation.js';

test('phone navigation CSS uses theme tokens instead of hardcoded forest-green or amber hexes', () => {
  const css = readFileSync(new URL('../web/navigation.css', import.meta.url), 'utf8');
  const adr155 = css.slice(css.indexOf('/* ADR-155 phone navigation'));
  for (const hex of ['#183e34', '#d6ebaa', '#d3e3da', '#8a5a00']) {
    assert.equal(adr155.includes(hex), false, 'unexpected hardcoded hex ' + hex);
  }
  assert.match(adr155, /\.mlos-tabbar a\.mlos-tab-open\{background:var\(--forest\)!important;color:var\(--surface\)!important\}/);
  assert.match(adr155, /\.mlos-resume\{[^}]*background:var\(--forest\);color:var\(--surface\)/);
  assert.match(adr155, /\.mlos-sheet-concept a\[aria-current=page\]\{background:var\(--forest\);border-color:var\(--forest\);color:var\(--surface\)\}/);
});

test('phone resume bar guard suppresses both /web/medical.html and clean URL /web/medical', () => {
  const src = readFileSync(new URL('../web/phone-navigation.js', import.meta.url), 'utf8');
  assert.equal(src.includes("endsWith('/medical.html')"), false);
  assert.match(src, /if \(\/\\\/medical\(\?:\\\.html\)\?\$\/\.test\(location\.pathname\)\) return;/);
});

test('phone header search routes Set exam goals to Account and includes Open NeuralVault shortcut', () => {
  const goals = searchSuggestions('exam goals');
  assert.ok(goals.actions.some(a => a.label === 'Set exam goals' && a.href === '/web/account.html#preparation-profile'));
  const vault = searchSuggestions('vault');
  assert.ok(vault.actions.some(a => a.label === 'Open NeuralVault' && a.href === '/web/vault.html'));
});
