// UI audit fixes (15 Dec 2026): Exam navigator markers and the focus ring meet WCAG 1.4.11 (3:1) in every palette,
// the Library concept graph follows the palette and dark mode, and dead CSS stays gone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (name) => readFileSync(new URL('../web/' + name, import.meta.url), 'utf8');
const nav = read('navigation.css');
const styles = read('styles.css');
const library = read('library.css');

function block(selector) {
  const at = nav.indexOf(selector + ' {');
  assert.ok(at > -1, 'missing token block ' + selector);
  const body = nav.slice(nav.indexOf('{', at) + 1, nav.indexOf('}', at));
  return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+):([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const BASE = block(':root,:root[data-palette="sage_precision"]');
const LAVENDER = block(':root[data-palette="lavender_precision"]');
const DARK = block(':root[data-appearance="dark"]');
const LAVENDER_DARK = block(':root[data-palette="lavender_precision"][data-appearance="dark"]');
const PALETTES = {
  'sage light': { ...BASE },
  'lavender light': { ...BASE, ...LAVENDER },
  'sage dark': { ...BASE, ...DARK },
  'lavender dark': { ...BASE, ...LAVENDER, ...DARK, ...LAVENDER_DARK }
};
const resolve = (tokens, name) => { const v = tokens[name]; const ref = v?.match(/^var\((--[a-z0-9-]+)\)$/); return ref ? resolve(tokens, ref[1]) : v; };
function luminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex); assert.ok(m, 'expected a 6-digit hex colour, got ' + hex);
  const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(m[1].slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('Exam navigator markers and the focus ring use palette tokens, not fixed light-mode colours', () => {
  assert.match(styles, /\.exam-palette-button\.current\{outline:3px solid var\(--accent\)/);
  assert.match(styles, /\.exam-palette-button\.review\{box-shadow:inset 0 0 0 2px var\(--due\)\}/);
  assert.match(styles, /(^|\})\:focus-visible\{outline:3px solid var\(--forest\)/);
  assert.doesNotMatch(styles, /#88a940|#b38c35/i);
});

test('the markers and focus ring reach 3:1 against the page and card in every palette and theme', () => {
  for (const [name, tokens] of Object.entries(PALETTES)) {
    for (const mark of ['--accent', '--due', '--forest']) {
      for (const ground of ['--bg', '--surface', '--card']) {
        const r = ratio(resolve(tokens, mark), resolve(tokens, ground));
        assert.ok(r >= 3, `${name}: ${mark} on ${ground} is ${r.toFixed(2)}:1`);
      }
    }
  }
});

test('the Library concept graph has no fixed colours, so it follows the palette and dark mode', () => {
  const graph = [...library.matchAll(/\.(?:library-graph|graph-)[^{]*\{[^}]*\}/g)].map((m) => m[0]).join('');
  assert.ok(graph.includes('.graph-node.repeated'), 'graph rules found');
  assert.doesNotMatch(graph, /#[0-9a-f]{3,6}\b/i);
  for (const token of ['--ink', '--muted', '--line', '--correct', '--incorrect', '--chart-right']) assert.ok(graph.includes('var(' + token + ')'), token);
});

test('dead CSS stays gone: no unreachable data-theme block, one phone header height', () => {
  assert.doesNotMatch(styles, /\[data-theme=dark\]/);
  const phone = nav.split('\n').filter((line) => line.startsWith('@media(max-width:599.98px){.mlos-brand'));
  assert.equal(phone.length, 1);
  assert.doesNotMatch(phone[0], /height:60px|padding-top:60px|\.mlos-panel\{top:60px\}/);
  assert.match(phone[0], /\.mlos-flyout\{top:66px;/);
  assert.match(nav, /\.mlos-header\{height:56px;min-height:56px;/);
});
