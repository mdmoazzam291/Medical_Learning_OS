// UI round 4 (15 Dec 2026): U1 smooth collapsible sections, U2 crossfading theme/palette switch,
// U5 question images that keep their space while loading. All three respect reduced motion or degrade to today.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL('../web/' + name, import.meta.url), 'utf8');
const ui = read('ui-foundation.css');
const extract = (source, name) => { const at = source.indexOf('function ' + name + '('); assert.ok(at > -1, name); let depth = 0, i = source.indexOf('{', at); for (; i < source.length; i++) { if (source[i] === '{') depth++; else if (source[i] === '}' && --depth === 0) break; } return source.slice(at, i + 1); };

test('U1: sections (not menus) animate only where supported and only without reduced motion', () => {
  const block = ui.slice(ui.indexOf('@supports (interpolate-size:allow-keywords) and selector(::details-content)'));
  assert.ok(block.length > 0);
  assert.match(block, /@media \(prefers-reduced-motion:no-preference\)\{\s*:root\{interpolate-size:allow-keywords\}/);
  assert.match(block, /body:not\(\.account-landing-active\) details:not\(\.mlos-account,\.mlos-public-menu,\.cw-filter-disclosure\)::details-content\{block-size:0;overflow:clip;overflow-clip-margin:6px;transition:block-size \.2s ease/, 'menus and the filter sheet are left out');
  assert.match(block, /body:not\(\.account-landing-active\) details\[open\]:not\(\.mlos-account,\.mlos-public-menu,\.cw-filter-disclosure\)::details-content\{block-size:auto\}/);
});

test('U2: the switch crossfades with view transitions, and switches at once with reduced motion or no support', () => {
  const nav = read('navigation.js');
  assert.match(nav, /withViewTransition\(\(\) => \{ save\(\{ type: 'theme' \}\)/);
  assert.match(nav, /withViewTransition\(\(\) => \{ save\(\{ type: 'palette', value: palette \}\)/);
  assert.match(ui, /::view-transition-old\(root\),::view-transition-new\(root\)\{animation-duration:\.2s\}/);
  const run = ({ reduce, supported, throws = false }) => {
    const calls = [];
    const document = supported ? { startViewTransition: (fn) => { calls.push('transition'); if (throws) throw new Error('busy'); fn(); } } : {};
    const context = { document, globalThis: { matchMedia: (q) => ({ matches: reduce && q === '(prefers-reduced-motion: reduce)' }) } };
    vm.runInNewContext(extract(nav, 'withViewTransition') + '; withViewTransition(() => calls.push("update"));', { ...context, calls });
    return calls.join(',');
  };
  assert.equal(run({ reduce: false, supported: true }), 'transition,update');
  assert.equal(run({ reduce: true, supported: true }), 'update');
  assert.equal(run({ reduce: false, supported: false }), 'update');
  assert.equal(run({ reduce: false, supported: true, throws: true }), 'transition,update');
});

test('U5: known image sizes go on the img; images without a size get a 4:3 frame', () => {
  for (const file of ['medical.js', 'exam.js']) {
    const source = read(file);
    assert.match(source, /alt="' \+ escape\(label\) \+ '"' \+ mediaSize\(item\) \+ ' loading="eager"/, file);
    const mediaSize = vm.runInNewContext('(' + extract(source, 'mediaSize') + ')');
    assert.equal(mediaSize({ width: 1200, height: 900 }), ' width="1200" height="900"');
    assert.equal(mediaSize({ width: '1200', height: 900 }), ' width="1200" height="900"');
    for (const bad of [{}, { width: 0, height: 10 }, { width: 1.5, height: 2 }, { width: 50000, height: 10 }, { width: '"><x', height: 1 }]) assert.equal(mediaSize(bad), '', JSON.stringify(bad));
  }
  assert.match(ui, /\.question-media img:not\(\[width\]\)\{aspect-ratio:4\/3\}/);
  assert.doesNotMatch(ui, /\.question-media img\[width\]\[height\]\{aspect-ratio:auto\}/, 'an author rule must not override the ratio from the attributes');
});
