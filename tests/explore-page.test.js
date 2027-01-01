import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPages } from '../scripts/build-pages.js';
import { publicFileSet } from '../scripts/public-surface.js';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const files = ['web/explore.html','web/explore.css','web/explore.js','web/explore-noscript.css','web/explore-grain.svg',
  'web/fonts/sora-latin-600.woff2.b64','web/fonts/manrope-latin.woff2.b64','web/fonts/jetbrains-mono-latin-500.woff2.b64','web/fonts/OFL-explore.txt'];

test('explore exact v2.1: public bundle, indexable, CSP-clean, disclosures and footer', async () => {
  for (const file of files) assert.ok(publicFileSet.has(file), `${file} must be in publicFiles`);
  const html = await read('web/explore.html'); const css = await read('web/explore.css'); const js = await read('web/explore.js');
  assert.doesNotMatch(html, /noindex/i);
  assert.doesNotMatch(html, /\sstyle=|<style\b/i, 'strict CSP style-src self');
  assert.doesNotMatch(js, /\sstyle=\\?["']/i, 'no inline style attributes generated');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,''), /data:|!important/i);
  assert.doesNotMatch(html + js, /(?<!Array\.)prototype|not live|seed question|sample question|mock question|nitrous oxide/i);
  assert.match(html, /<link rel="canonical" href="https:\/\/medretica\.com\/web\/explore">/);
  assert.match(html, /property="og:title" content="Explore Medretica"/);
  for (const required of ['Medical learning, <em>connected.</em>','integrated medical learning platform','INR 0',
    'not a validated mastery score','mobile app is','planned','clinical diagnosis service or treatment service',
    'educational use only','Revision &gt; doomscrolling','id="stage"','id="visitorPractice"','id="atlasSearch"',
    '<strong>Medretica</strong> · Medical Learning Operating System',
    'Medretica is owned and operated by Md Moazzam as a sole proprietor.',
    '<a href="/web/services.html">About Medretica &amp; Services</a>','<a href="/web/contact.html">Contact Us</a>',
    '<a href="/web/refunds.html">Refunds &amp; Cancellations</a>','<a href="/web/delivery.html">Digital Service Delivery</a>',
    '<a href="/web/terms.html">Terms &amp; Conditions</a>','<a href="/web/privacy.html">Privacy Notice</a>',
    'support@medretica.com','medretica.com']) assert.ok(html.includes(required), `missing: ${required}`);
  const output = await mkdtemp(join(tmpdir(), 'medretica-explore-'));
  try {
    await buildPages({ outputDirectory: output });
    const built = await readFile(join(output, 'web/explore.html'), 'utf8');
    for (const match of built.matchAll(/(?:href|src)="(\/[^"#]*)(?:#[^"]*)?"/g)) {
      const pathname = new URL(match[1], 'https://medretica.invalid').pathname;
      const target = pathname === '/' ? 'index.html' : pathname.slice(1);
      await assert.doesNotReject(readFile(join(output, target)), `explore link must resolve: ${target}`);
    }
    assert.match(await readFile(join(output,'sitemap.xml'),'utf8'), /<loc>https:\/\/medretica\.com\/web\/explore<\/loc>/);
  } finally { await rm(output, { recursive:true, force:true }); }
});

test('explore exact v2.1: atlas, modules, visitor practice published-only', async () => {
  const html = await read('web/explore.html'); const css = await read('web/explore.css'); const js = await read('web/explore.js');
  const buttons = [...html.matchAll(/class="subject" data-subject="([^"]+)" data-phase="([^"]+)"/g)];
  assert.equal(buttons.length, 19);
  assert.deepEqual(buttons.filter(b=>b[2]==='pre').map(b=>b[1]), ['Anatomy','Physiology','Biochemistry']);
  assert.equal(buttons.filter(b=>b[2]==='para').length, 5);
  assert.equal(buttons.filter(b=>b[2]==='clinical').length, 11);
  for (const required of ['data-journey="pre"','data-journey="para"','data-journey="clinical"','data-filter="all"',
    'id="atlasSearch"','id="atlasDetail"','data-lens="NEET-PG"','data-lens="INI-CET"','Concept','Question','Explanation','Your note','Due review',
    'Study Now','QBank','Exams','NeuralVault','Progress','How material earns its place','id="vpShuffle"','id="vpBack"','id="vpNext"',
    'href="/web/account.html"','id="motionToggle"','Pause motion']) assert.ok(html.includes(required), `missing: ${required}`);
  assert.ok(js.includes('https://api.medretica.com/functions/v1/content-api/public/visitor-practice'));
  assert.match(js, /honestly empty/); assert.doesNotMatch(js, /authorization/i);
  assert.match(css, /font-family:"Sora"/); assert.match(css, /font-family:"Manrope"/); assert.match(css, /font-family:"JetBrains Mono"/);
  assert.match(css, /@media \(max-width: ?640px\)/); assert.match(css, /prefers-reduced-motion: reduce/);
});

test('explore hero is exact v2.1, not approximation', async () => {
  const html = await read('web/explore.html'); const css = await read('web/explore.css');
  for (const required of ['<h1>Medical learning, <em>connected.</em></h1>','Explore Medretica · Free beta','NEET-PG and INI-CET',
    'Start free beta — ₹0','See how it connects ↓','No AutoPay mandate · Reviewed pool only · No rank guarantee',
    'Open Medretica ↗','Explore · Beta','data-rail="top"','data-rail="workspace"','One concept · <b>Every area connected</b>','scroll-cue'])
    assert.ok(html.includes(required), `hero missing: ${required}`);
  assert.doesNotMatch(html, /exp-hero|exp-particles|Explore<br>/, 'old approximation markup must not ship');
  assert.match(css, /\.hero\{/); assert.match(css, /#stage\{position:fixed/);
});
