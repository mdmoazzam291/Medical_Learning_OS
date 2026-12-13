// ADR-229 (visual brief section 3): every palette, light and dark, keeps text readable.
// Resolves the colour tokens in web/navigation.css the way the cascade does and checks
// ink, muted, correct, incorrect, due and accent against bg, card and surface (WCAG 1.4.3, 4.5:1).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../web/navigation.css', import.meta.url), 'utf8');

function block(selector) {
  const at = css.indexOf(selector + ' {');
  assert.ok(at > -1, 'missing token block ' + selector);
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
  return Object.fromEntries([...body.matchAll(/(--[a-z-]+):([^;]+);/g)].map(m => [m[1], m[2].trim()]));
}

// Same specificity (0,2,0) for palette and appearance, so later blocks win; palette+dark is most specific.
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

function resolve(tokens, name, seen = new Set()) {
  const value = tokens[name];
  assert.ok(value, name + ' is not defined');
  const ref = value.match(/^var\((--[a-z-]+)\)$/);
  if (!ref) return value;
  assert.ok(!seen.has(name), 'token cycle at ' + name);
  return resolve(tokens, ref[1], new Set([...seen, name]));
}

function luminance(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  assert.ok(m, 'expected a 6-digit hex colour, got ' + hex);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('contrast maths matches WCAG reference values', () => {
  assert.equal(contrast('#000000', '#FFFFFF').toFixed(2), '21.00');
  assert.equal(contrast('#767676', '#FFFFFF').toFixed(2), '4.54');
});

for (const [name, tokens] of Object.entries(PALETTES)) {
  test('ADR-229 ' + name + ': text colours reach 4.5:1 on bg, card and surface', () => {
    const low = [];
    for (const fg of ['--ink', '--muted', '--correct', '--incorrect', '--due', '--accent']) {
      for (const bg of ['--bg', '--card', '--surface']) {
        const ratio = contrast(resolve(tokens, fg), resolve(tokens, bg));
        if (ratio < 4.5) low.push(fg + ' on ' + bg + ' is ' + ratio.toFixed(2) + ':1');
      }
    }
    assert.deepEqual(low, [], name + ' has text below 4.5:1');
  });
}

test('ADR-229 lavender muted text clears 4.6:1 on bg and card', () => {
  const t = PALETTES['lavender light'];
  for (const bg of ['--bg', '--card']) assert.ok(contrast(resolve(t, '--muted'), resolve(t, bg)) >= 4.6, 'lavender --muted on ' + bg);
});

test('ADR-229 status bar colour follows the header surface for each palette and appearance', () => {
  const boot = readFileSync(new URL('../web/appearance-boot.js', import.meta.url), 'utf8');
  const map = {
    'sage light': boot.match(/sage_precision: \{ light: '(#[0-9A-F]{6})'/)[1],
    'sage dark': boot.match(/sage_precision: \{ light: '#[0-9A-F]{6}', dark: '(#[0-9A-F]{6})'/)[1],
    'lavender light': boot.match(/lavender_precision: \{ light: '(#[0-9A-F]{6})'/)[1],
    'lavender dark': boot.match(/lavender_precision: \{ light: '#[0-9A-F]{6}', dark: '(#[0-9A-F]{6})'/)[1]
  };
  for (const [name, colour] of Object.entries(map)) assert.equal(colour.toUpperCase(), resolve(PALETTES[name], '--surface').toUpperCase(), name);
});
