import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('../web/appearance-boot.js', import.meta.url), 'utf8');

function boot(stored, { throws = false } = {}) {
  const dataset = {};
  const localStorage = { getItem: key => { if (throws) throw new Error('blocked'); return key === 'mlos-navigation-v1' ? stored : null; } };
  vm.runInNewContext(source, { document: { documentElement: { dataset } }, localStorage, JSON });
  return dataset;
}

test('saved palette, theme and surface style apply before first paint', () => {
  assert.deepEqual(boot(JSON.stringify({ palette: 'lavender_precision', theme: 'dark', surfaceStyle: 'glass' })),
    { appearance: 'dark', palette: 'lavender_precision', surfaceStyle: 'glass' });
});

test('missing, invalid or blocked storage falls back to the default appearance', () => {
  const defaults = { appearance: 'light', palette: 'sage_precision', surfaceStyle: 'standard' };
  assert.deepEqual(boot(null), defaults);
  assert.deepEqual(boot('not json'), defaults);
  assert.deepEqual(boot('null'), defaults);
  assert.deepEqual(boot(JSON.stringify({ palette: 'neon', theme: 'blue', surfaceStyle: 'x' })), defaults);
  assert.deepEqual(boot(null, { throws: true }), defaults);
});

test('every page with shared navigation loads the boot script in <head> before stylesheets', async () => {
  const dir = new URL('../web/', import.meta.url);
  const pages = (await readdir(dir)).filter(name => name.endsWith('.html'));
  let checked = 0;
  for (const name of pages) {
    const html = await readFile(new URL(name, dir), 'utf8');
    if (!html.includes('/web/navigation.js')) continue;
    checked += 1;
    const head = html.slice(0, html.indexOf('</head>'));
    const bootAt = head.indexOf('<script src="/web/appearance-boot.js"></script>');
    assert.ok(bootAt > -1, `${name} must load appearance-boot.js in <head>`);
    const firstStylesheet = head.indexOf('rel="stylesheet"');
    assert.ok(firstStylesheet === -1 || bootAt < firstStylesheet, `${name} must apply appearance before stylesheets`);
  }
  assert.ok(checked >= 20, `expected the navigation pages to be checked, saw ${checked}`);
});

test('ADR-229 theme-color follows the saved palette and appearance once the page is parsed and on change', () => {
  const dataset = {};
  const metas = [0, 1].map(() => { const attrs = { content: '#FFFFFF' }; return { attrs, getAttribute: k => attrs[k], setAttribute: (k, v) => { attrs[k] = v; } }; });
  let ready; let observer;
  const document = { documentElement: { dataset }, querySelectorAll: () => metas, addEventListener: (type, fn) => { if (type === 'DOMContentLoaded') ready = fn; } };
  class MutationObserver { constructor(fn) { observer = fn; } observe() {} }
  const localStorage = { getItem: () => JSON.stringify({ palette: 'lavender_precision', theme: 'dark' }) };
  vm.runInNewContext(source, { document, localStorage, JSON, MutationObserver });
  ready();
  assert.deepEqual(metas.map(m => m.attrs.content), ['#242229', '#242229']);
  dataset.appearance = 'light';
  observer();
  assert.deepEqual(metas.map(m => m.attrs.content), ['#FFFFFF', '#FFFFFF']);
  dataset.palette = 'sage_precision'; dataset.appearance = 'dark';
  observer();
  assert.deepEqual(metas.map(m => m.attrs.content), ['#213128', '#213128']);
});

test('ADR-229 every app page has light and dark theme-color variants instead of the fixed dark green', async () => {
  const dir = new URL('../web/', import.meta.url);
  for (const name of (await readdir(dir)).filter(n => n.endsWith('.html'))) {
    const html = await readFile(new URL(name, dir), 'utf8');
    // account.html is frozen by the sign-in baseline (public-guest-navigation.test.js); appearance-boot.js still updates its tag at runtime.
    if (!html.includes('/web/appearance-boot.js') || name === 'account.html') continue;
    assert.equal(html.includes('content="#183e34"'), false, name + ' still fixes theme-color to dark green');
    assert.ok(html.includes('<meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">'), name + ' needs a light theme-color');
    assert.ok(html.includes('<meta name="theme-color" content="#213128" media="(prefers-color-scheme: dark)">'), name + ' needs a dark theme-color');
  }
});

test('UI audit #9: with nothing saved, the first paint follows the device dark setting; a saved choice wins', () => {
  const run = (stored, dark) => {
    const dataset = {};
    const localStorage = { getItem: key => key === 'mlos-navigation-v1' ? stored : null };
    vm.runInNewContext(source, { document: { documentElement: { dataset } }, localStorage, JSON, matchMedia: query => ({ matches: dark && query === '(prefers-color-scheme: dark)' }) });
    return dataset.appearance;
  };
  assert.equal(run(null, true), 'dark');
  assert.equal(run(null, false), 'light');
  assert.equal(run(JSON.stringify({ theme: 'light' }), true), 'light');
  assert.equal(run(JSON.stringify({ theme: 'dark' }), false), 'dark');
  const dataset = {};
  vm.runInNewContext(source, { document: { documentElement: { dataset } }, localStorage: { getItem: () => null }, JSON, matchMedia: () => { throw new Error('no media'); } });
  assert.equal(dataset.appearance, 'light');
});
