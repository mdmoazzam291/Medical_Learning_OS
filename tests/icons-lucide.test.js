// ADR-231 (visual brief 5): one icon set (Lucide, ISC), copied as files, drawn inline with currentColor,
// one stroke width, sized 16/20/24px, and every icon-only control has an accessible name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { ICON_FILES, iconBodies, moduleSource } from '../ops/icons/build-icons.js';
import { ICONS } from '../web/icons.js';
import { navigationMarkup, accountMarkup, icon } from '../web/navigation-view.js';
import { MASTERS, navigationFor } from '../src/domain/app-navigation.js';
import { publicFiles } from '../scripts/public-surface.js';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('web/icons.js is generated from the copied Lucide SVG files, unchanged', async () => {
  assert.equal(await read('web/icons.js'), moduleSource(await iconBodies()));
  for (const file of Object.values(ICON_FILES)) assert.match(await read('ops/icons/lucide/' + file + '.svg'), /@license lucide-static v[\d.]+ - ISC/);
});

test('the Lucide licence ships with the app and no icon package is added', async () => {
  const licence = await read('ops/icons/lucide/LICENSE');
  assert.match(licence, /^ISC License/);
  assert.equal(await read('web/LICENSE-lucide.txt'), licence);
  assert.ok(publicFiles.includes('web/icons.js') && publicFiles.includes('web/LICENSE-lucide.txt'));
  const pkg = JSON.parse(await read('package.json'));
  assert.ok(!Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).some(name => /lucide/.test(name)));
});

test('every icon the app asks for exists, and the icon helper uses currentColor and one stroke width', async () => {
  const names = new Set(MASTERS.map(m => m.icon));
  // Every navigation row and child row, admin included, draws icon(row.icon); a missing name would
  // silently fall back to the book icon.
  const walk = rows => { for (const row of rows) { if (row.icon) names.add(row.icon); walk(row.children || []); } };
  for (const m of MASTERS) walk(navigationFor(m.id, { isAdmin: true }));
  assert.ok(['play', 'clock', 'repair', 'cases', 'image', 'skills', 'compare', 'path', 'edit', 'subjects'].every(n => names.has(n)), 'navigation rows were not walked');
  for (const file of (await readdir(new URL('../web/', import.meta.url))).filter(f => f.endsWith('.js'))) {
    for (const m of (await read('web/' + file)).matchAll(/\bicon\('([a-z]+)'\)/g)) names.add(m[1]);
  }
  for (const name of names) assert.ok(ICONS[name], 'missing icon ' + name);
  assert.deepEqual(Object.keys(ICONS).sort(), Object.keys(ICON_FILES).sort());
  const svg = icon('search');
  assert.match(svg, /stroke="currentColor"/);
  assert.match(svg, /stroke-width="2"/);
  assert.match(svg, /aria-hidden="true"/);
  assert.doesNotMatch(Object.values(ICONS).join(''), /stroke-width=|style=|fill="#/);
});

test('icons are the only hand-drawn SVGs outside the concept graphs', async () => {
  const graphs = new Set(['nmc-admin-learner-preview.js', 'content-workspace-view.js']);
  for (const file of (await readdir(new URL('../web/', import.meta.url))).filter(f => f.endsWith('.js') && f !== 'icons.js')) {
    const src = await read('web/' + file);
    if (/<path d=/.test(src) && !graphs.has(file)) assert.fail(file + ' draws its own SVG path; use icon() from navigation-view.js');
  }
});

test('icon sizes in CSS are 16, 20 or 24px', async () => {
  for (const file of ['web/navigation.css', 'web/ui-foundation.css', 'web/styles.css']) {
    for (const rule of (await read(file)).matchAll(/[^{}]*\.mlos-icon[^{}]*\{([^}]*)\}/g)) {
      for (const size of rule[1].matchAll(/(?:^|;)\s*(?:width|height):(\d+)px/g)) assert.ok(['16', '20', '24'].includes(size[1]), file + ': ' + rule[0].trim());
    }
  }
});

test('every icon-only control in the navigation has an accessible name', () => {
  const prefs = { theme: 'light', palette: 'sage', expanded: false, pins: [], groups: [] };
  const variants = [
    navigationMarkup({ master: 'home', prefs, signedIn: true, currentHref: '/' }),
    navigationMarkup({ master: 'study', prefs, signedIn: true, isAdmin: true, phone: true, currentHref: '/web/medical.html' }),
    navigationMarkup({ master: 'library', prefs: { ...prefs, expanded: true }, signedIn: true, phone: true, currentHref: '/web/library.html' }),
    navigationMarkup({ master: 'home', prefs, signedIn: false, currentHref: '/' }),
    accountMarkup({ signedIn: true, workspaceTools: true, currentHref: '/' })
  ];
  let checked = 0;
  for (const html of variants) {
    for (const m of html.matchAll(/<(button|a|summary)\b([^>]*)>((?:<svg\b[^>]*>(?:(?!<\/svg>).)*<\/svg>)+)<\/\1>/g)) {
      checked++;
      assert.match(m[2], /aria-label="[^"]+"/, 'icon-only ' + m[1] + ' without a name: ' + m[0].slice(0, 120));
    }
  }
  assert.ok(checked >= 5, 'expected several icon-only controls, saw ' + checked);
});
