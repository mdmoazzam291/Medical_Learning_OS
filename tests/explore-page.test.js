import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPages } from '../scripts/build-pages.js';
import { publicFileSet } from '../scripts/public-surface.js';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');

test('explore page is in the public bundle, indexable, CSP-clean, and preserves disclosures and footer', async () => {
  for (const file of ['web/explore.html', 'web/explore.css', 'web/explore.js']) {
    assert.ok(publicFileSet.has(file), `${file} must be in publicFiles`);
  }

  const html = await read('web/explore.html');
  const css = await read('web/explore.css');
  const js = await read('web/explore.js');

  assert.doesNotMatch(html, /<meta name="robots" content="noindex">/, 'explore is indexable (owner approved 27 Dec 2026)');
  assert.doesNotMatch(html, /\sstyle=\\?["']|<style\b/i, 'strict CSP style-src self');
  assert.doesNotMatch(js, /\sstyle=\\?["']|<path d=/i, 'no inline style attributes or hand-drawn SVG paths');
  const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(cssCode, /data:|!important/i, 'no data: URIs or !important declarations');
  assert.doesNotMatch(html, /tailwindcss\.min\.js|getlayers/i, 'no external prototype CDN or reference branding');
  assert.doesNotMatch(html, /Design Lab|Option 1|Option 2/i, 'design-lab framing must not ship');
  assert.doesNotMatch(html + js, /illustrative|canonical concept|workspace tree|preserved verbatim|proposed plans|Version 1\.0|Device Reduced Motion|Focused option state|Secondary option|no fake score|generated drafts|concept identity/i, 'developer/internal wording must not ship');
  assert.match(html, /<link rel="canonical" href="https:\/\/medretica\.com\/web\/explore">/);
  assert.match(html, /property="og:title" content="Explore Medretica"/);

  for (const required of [
    'Explore',
    'integrated medical learning platform',
    'INR 0',
    'not a validated mastery score',
    'mobile app is <strong>planned</strong>',
    'clinical diagnosis service or treatment service',
    'Revision &gt; doomscrolling',
    'id="exp-particles"',
    'id="exp-atlas-canvas"',
    'id="exp-tree"',
    'data-flow-panel="0"',
    // Approved footer, exact content and hrefs.
    '<strong>Medretica</strong> · Medical Learning Operating System',
    'Medretica is owned and operated by Md Moazzam as a sole proprietor.',
    '<a href="/web/services.html">About Medretica &amp; Services</a>',
    '<a href="/web/contact.html">Contact Us</a>',
    '<a href="/web/refunds.html">Refunds &amp; Cancellations</a>',
    '<a href="/web/delivery.html">Digital Service Delivery</a>',
    '<a href="/web/terms.html">Terms &amp; Conditions</a>',
    '<a href="/web/privacy.html">Privacy Notice</a>',
    '<a href="mailto:support@medretica.com">support@medretica.com</a> · Email support only',
    '>medretica.com</a>'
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
    assert.match(sitemap, /<loc>https:\/\/medretica\.com\/web\/explore<\/loc>/, 'explore is in sitemap (owner approved indexing)');
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});
