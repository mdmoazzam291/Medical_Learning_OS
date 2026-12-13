// ADR-233: draws the installed-app assets that the manifest points to, so they can be remade the same way.
// - Shortcut icons (Study Now, Library, NeuralVault): the app icon's forest square with the Lucide icon
//   that the navigation already uses for that row, in the app icon's lime, inside the maskable safe zone.
// - Install sheet screenshots: the signed-out public homepage, phone (narrow) and desktop (wide).
// CI only (browser checks never run on an agent's machine). Run after the app server is up:
//   PWA_ASSETS_DIR=<dir> node scripts/pwa-assets-capture.js
// The files land in <dir>/pwa/ (inside the layout screenshot zip in CI); copy them into web/ to update them.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ICONS } from '../web/icons.js';

export const SHORTCUT_ICONS = Object.freeze({ study: 'play', library: 'reference', vault: 'edit' });
export const SHORTCUT_SIZES = Object.freeze([96, 192]);
export const SCREENSHOTS = Object.freeze([
  { name: 'install-narrow', width: 390, height: 844, scale: 2 },
  { name: 'install-wide', width: 1280, height: 800, scale: 1 }
]);
const FOREST = '#183e34';
const LIME = '#d6ebaa';

/** A self-contained SVG: forest square, the Lucide glyph at half the size, centred (inside the 80% safe zone). */
export function shortcutSvg(iconName, size) {
  const body = ICONS[iconName];
  if (!body) throw new Error('unknown icon ' + iconName);
  const glyph = size / 2;
  const offset = (size - glyph) / 2;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
    '<rect width="' + size + '" height="' + size + '" fill="' + FOREST + '"/>' +
    '<svg x="' + offset + '" y="' + offset + '" width="' + glyph + '" height="' + glyph + '" viewBox="0 0 24 24" fill="none" stroke="' + LIME + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>' +
    '</svg>';
}

async function main() {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_URL || 'playwright');
  const origin = process.env.APP_URL || 'http://127.0.0.1:3000';
  const out = join(process.env.PWA_ASSETS_DIR || 'pwa-assets', 'pwa');
  await mkdir(out, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [id, iconName] of Object.entries(SHORTCUT_ICONS)) {
      for (const size of SHORTCUT_SIZES) {
        const context = await browser.newContext({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
        const page = await context.newPage();
        const svg = shortcutSvg(iconName, size);
        await writeFile(join(out, 'shortcut-' + id + '.svg'), svg);
        await page.setContent('<!doctype html><html><body>' + svg + '</body></html>');
        await page.locator('svg').first().screenshot({ path: join(out, 'shortcut-' + id + '-' + size + '.png'), omitBackground: false });
        await context.close();
      }
    }
    for (const shot of SCREENSHOTS) {
      const context = await browser.newContext({ viewport: { width: shot.width, height: shot.height }, deviceScaleFactor: shot.scale, colorScheme: 'light' });
      // Signed out, so nothing but the public page loads; anything off this origin is refused.
      await context.route('**/*', route => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
      const page = await context.newPage();
      await page.goto(origin + '/');
      await page.getByRole('heading', { name: 'Your Medical Learning Operating System.', exact: true }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(out, shot.name + '.png') });
      await context.close();
    }
  } finally {
    await browser.close();
  }
  console.log('PWA assets written to ' + out + ': ' + Object.keys(SHORTCUT_ICONS).length * SHORTCUT_SIZES.length + ' shortcut icons, ' + SCREENSHOTS.length + ' install screenshots');
}

if (process.argv[1] && process.argv[1].endsWith('pwa-assets-capture.js')) await main();
