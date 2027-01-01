// ADR-233 (visual brief 7): installed-app polish. Shortcuts to Study Now, Library and NeuralVault, install
// screenshots for a richer install sheet, the iOS status bar tag, light manifest colours, and the install
// sheet's close button drawn with Lucide. The service worker rules (ADR-212) are unchanged: no offline shell.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { MASTERS, navigationFor } from '../src/domain/app-navigation.js';
import { SHORTCUT_ICONS, SHORTCUT_SIZES, SCREENSHOTS, shortcutSvg } from '../scripts/pwa-assets-capture.js';
import { ICONS } from '../web/icons.js';
import { publicFiles } from '../scripts/public-surface.js';

const read = path => readFile(new URL('../' + path, import.meta.url));
const text = async path => (await read(path)).toString('utf8');
const manifest = async () => JSON.parse(await text('web/manifest.webmanifest'));

/** Width and height from a PNG's IHDR chunk. */
function pngSize(bytes) {
  assert.equal(bytes.subarray(1, 4).toString('latin1'), 'PNG', 'not a PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test('the manifest offers Study Now, Library and NeuralVault as shortcuts, at the navigation\'s own addresses', async () => {
  const { shortcuts } = await manifest();
  assert.deepEqual(shortcuts.map(s => s.name), ['Study Now', 'Library', 'NeuralVault']);
  const rows = MASTERS.flatMap(m => navigationFor(m.id, {}));
  const href = (master, id) => navigationFor(master, {}).find(row => row.id === id)?.href;
  assert.equal(shortcuts[0].url, href('study', 'practice'));
  assert.equal(shortcuts[1].url, MASTERS.find(m => m.id === 'library').href);
  assert.equal(shortcuts[2].url, href('library', 'mynotes'));
  assert.ok(rows.length > 0);
  for (const [i, id] of ['study', 'library', 'vault'].entries()) {
    const s = shortcuts[i];
    assert.ok(s.short_name && s.short_name.length <= 12, s.name + ' short name');
    assert.ok(s.description, s.name + ' description');
    assert.deepEqual(s.icons.map(icon => icon.src), SHORTCUT_SIZES.map(size => '/web/shortcut-' + id + '-' + size + '.png'));
    for (const [j, size] of SHORTCUT_SIZES.entries()) {
      assert.equal(s.icons[j].sizes, size + 'x' + size);
      assert.equal(s.icons[j].type, 'image/png');
      assert.deepEqual(pngSize(await read('web/shortcut-' + id + '-' + size + '.png')), { width: size, height: size });
      assert.ok(publicFiles.includes('web/shortcut-' + id + '-' + size + '.png'));
    }
  }
});

test('shortcut icons draw the navigation row\'s own Lucide icon on the app icon\'s colours', () => {
  assert.deepEqual(SHORTCUT_ICONS, { study: 'play', library: 'reference', vault: 'edit' });
  const rows = [...MASTERS, ...MASTERS.flatMap(m => navigationFor(m.id, {}))];
  assert.equal(rows.find(r => r.id === 'practice').icon, SHORTCUT_ICONS.study);
  assert.equal(MASTERS.find(m => m.id === 'library').icon, SHORTCUT_ICONS.library);
  assert.equal(rows.find(r => r.id === 'mynotes').icon, SHORTCUT_ICONS.vault);
  const svg = shortcutSvg('play', 96);
  assert.ok(svg.includes(ICONS.play));
  assert.match(svg, /fill="#183e34"/);
  assert.match(svg, /<svg x="24" y="24" width="48" height="48"/, 'the glyph sits well inside the maskable safe zone');
});

test('install screenshots: one narrow (phone) and one wide (desktop), sized as drawn', async () => {
  const { screenshots } = await manifest();
  assert.deepEqual(screenshots.map(s => s.form_factor), ['narrow', 'wide']);
  for (const [i, shot] of SCREENSHOTS.entries()) {
    const entry = screenshots[i];
    const size = pngSize(await read('web/' + shot.name + '.png'));
    assert.deepEqual(size, { width: shot.width * shot.scale, height: shot.height * shot.scale });
    assert.equal(entry.src, '/web/' + shot.name + '.png');
    assert.equal(entry.sizes, size.width + 'x' + size.height);
    assert.equal(entry.type, 'image/png');
    assert.ok(entry.label);
    const ratio = Math.max(size.width, size.height) / Math.min(size.width, size.height);
    assert.ok(ratio <= 2.3, 'Chrome ignores screenshots longer than 2.3:1');
    assert.ok(publicFiles.includes('web/' + shot.name + '.png'));
  }
});

test('manifest colours follow the light header and page; icons include 1024px and monochrome', async () => {
  const m = await manifest();
  assert.equal(m.theme_color, '#FFFFFF');
  assert.equal(m.background_color, '#FAFAF7');
  assert.match(await text('web/navigation.css'), /--bg:#FAFAF7;--sidebar:#F5F7F3;--surface:#FFFFFF/);
  assert.deepEqual(m.icons.map(i => i.purpose), ['any', 'any', 'maskable', 'any', 'maskable', 'monochrome']);
  for (const icon of m.icons) {
    assert.ok(publicFiles.includes(icon.src.slice(1)), `manifest icon missing from publicFiles: ${icon.src}`);
    const bytes = await readFile(new URL('..' + icon.src, import.meta.url));
    assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), icon.sizes, `PNG size mismatch for ${icon.src}`);
  }
});

test('every app page that links the manifest sets the iOS status bar style, except the frozen sign-in landing', async () => {
  const pages = (await readdir(new URL('../web/', import.meta.url))).filter(f => f.endsWith('.html'));
  let tagged = 0;
  for (const page of pages) {
    const html = await text('web/' + page);
    if (!html.includes('rel="manifest"')) continue;
    if (page === 'account.html') { assert.ok(!html.includes('apple-mobile-web-app-status-bar-style'), 'account.html is frozen'); continue; }
    assert.equal((html.match(/<meta name="apple-mobile-web-app-status-bar-style" content="default">/g) || []).length, 1, page);
    assert.ok(!html.includes('apple-mobile-web-app-capable'), page + ': the manifest already sets standalone');
    tagged++;
  }
  assert.ok(tagged >= 19);
});

test('install sheet close button draws Lucide x, and the service worker keeps ADR-212 (offline page + CSS only)', async () => {
  const js = await text('web/pwa-register.js');
  assert.ok(!js.includes("'✕'"));
  assert.ok(ICONS.close.includes('M18 6 6 18') && ICONS.close.includes('m6 6 12 12'));
  assert.match(js, /\['M18 6 6 18', 'm6 6 12 12'\]/);
  assert.match(js, /setAttribute\('aria-label', 'Close'\)/);
  const sw = await text('sw.js');
  assert.match(sw, /const CACHE = 'medretica-shell-v3';/);
  assert.match(sw, /const PRECACHE = \[OFFLINE_URL, OFFLINE_CSS, '\/web\/icon-192\.png'\];/);
  assert.match(sw, /response\.redirected/);
  assert.match(sw, /status: 503/);
  assert.match(sw, /never cache learner pages/);
});

test('Pages build emits hardening headers and edge worker handles HEAD /__edge-health', async () => {
  const buildPagesSrc = await text('scripts/build-pages.js');
  for (const header of [
    'Strict-Transport-Security:',
    'Referrer-Policy:',
    'Permissions-Policy:',
    'X-Frame-Options: DENY',
  ]) {
    assert.ok(buildPagesSrc.includes(header), 'missing header: ' + header);
  }
  const edgeWorker = (await import('../cloudflare/edge-worker.js')).default;
  const headRes = await edgeWorker.fetch(new Request('https://edge.example/__edge-health', { method: 'HEAD' }), {});
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), '');
  assert.equal(headRes.headers.get('x-mlos-edge'), 'cloudflare');
});
