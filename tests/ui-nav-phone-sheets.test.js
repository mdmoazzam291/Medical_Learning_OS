import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { areaMenuModel, yourPages } from '../src/domain/phone-navigation.js';

const phoneNavJs = readFileSync(new URL('../web/phone-navigation.js', import.meta.url), 'utf8');
const navigationCss = readFileSync(new URL('../web/navigation.css', import.meta.url), 'utf8');

test('#9 renders small phone areas (<= 5 pages: Home, Exams) as one flat list without redundant accordion', () => {
  assert.ok(areaMenuModel('home').count <= 5);
  assert.ok(areaMenuModel('exams').count <= 5);
  assert.ok(areaMenuModel('study').count > 5);
  assert.ok(areaMenuModel('library').count > 5);

  assert.match(phoneNavJs, /const compact = model\.count <= 5;/);
  assert.match(phoneNavJs, /const yours = compact \? groupsHtml : '<h3>Your pages<\/h3><ul>'/);
  assert.match(phoneNavJs, /const all = compact \? '' : '<button type="button" class="mlos-sheet-all"/);
});

test('#10 elevates NeuralVault (mynotes) into default Library yourPages on first open', () => {
  const defaults = yourPages('library', {}).map(row => row.id);
  assert.ok(defaults.includes('mynotes'), 'NeuralVault should appear in Library defaults');
  assert.deepEqual(defaults, ['notes', 'questions', 'mynotes', 'references']);
});

test('#11 replaces stacked sheet footer links with one compact side-by-side Search · All sections row', () => {
  assert.doesNotMatch(phoneNavJs, /Looking for a topic or an action\? Search everything/);
  assert.match(
    phoneNavJs,
    /<div class="mlos-sheet-footer"><a class="mlos-sheet-search" href="#" data-sheet-search>Search<\/a><span class="mlos-sheet-sep" aria-hidden="true">·<\/span><button type="button" class="mlos-sheet-more" data-sheet-drawer aria-label="All sections &amp; settings">All sections<\/button><\/div>/
  );
  assert.match(navigationCss, /\.mlos-sheet-footer\{display:flex;align-items:center;justify-content:center;gap:12px/);
  assert.match(navigationCss, /\.mlos-sheet-search\{display:inline-flex;align-items:center;min-height:44px/);
  assert.match(navigationCss, /\.mlos-sheet-more\{display:inline-flex;align-items:center;min-height:44px/);
});
