import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPages } from '../scripts/build-pages.js';
import { publicFileSet } from '../scripts/public-surface.js';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');

test('explore comparison lab is in the public bundle, marked noindex, CSP-clean, and preserves disclosures', async () => {
  for (const file of ['web/explore.html', 'web/explore.css', 'web/explore.js']) {
    assert.ok(publicFileSet.has(file), `${file} must be in publicFiles`);
  }

  const html = await read('web/explore.html');
  const css = await read('web/explore.css');
  const js = await read('web/explore.js');

  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(html, /\sstyle=\\?["']|<style\b/i, 'strict CSP style-src self');
  assert.doesNotMatch(js, /\sstyle=\\?["']|<path d=/i, 'no inline style attributes or hand-drawn SVG paths');
  const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cssCode, /data:|!important/i, 'no data: URIs or !important declarations');
  assert.doesNotMatch(html, /tailwindcss\.min\.js|getlayers/i, 'no external prototype CDN or reference branding');

  for (const required of [
    'About Medretica',
    'integrated medical learning platform',
    '19 October 2026',
    'INR 0',
    'Md Moazzam',
    'support@medretica.com',
    'not a validated mastery score',
    'mobile app is <strong>planned</strong>',
    'clinical diagnosis service or treatment service',
    'data-depth-btn="glass"',
    'data-depth-btn="stage"',
    'data-depth-btn="canvas3d"'
  ]) {
    assert.ok(html.includes(required), `missing required content: ${required}`);
  }

  const output = await mkdtemp(join(tmpdir(), 'medretica-explore-'));
  try {
    await buildPages({ outputDirectory: output });
    const built = await readFile(join(output, 'web/explore.html'), 'utf8');
    for (const match of built.matchAll(/(?:href|src)="(\/[^"#]*)(?:#[^"]*)?"/g)) {
      const pathname = new URL(match[1], 'https://medretica.invalid').pathname;
      const target = pathname === '/' ? 'index.html' : pathname.slice(1);
      await assert.doesNotReject(readFile(join(output, target)), `explore link must resolve: ${target}`);
    }
    const sitemap = await readFile(join(output, 'sitemap.xml'), 'utf8');
    assert.doesNotMatch(sitemap, /\/web\/explore/, 'comparison lab stays out of sitemap until approved');
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});
