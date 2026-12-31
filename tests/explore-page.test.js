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

test('explore v2.1 final: 19-subject atlas, modules, review gate and visitor Practice 5', async () => {
  const html = await read('web/explore.html');
  const css = await read('web/explore.css');
  const js = await read('web/explore.js');

  const subjects = {
    'pre-clinical': ['Anatomy', 'Physiology', 'Biochemistry'],
    'para-clinical': ['Pathology', 'Pharmacology', 'Microbiology', 'Forensic Medicine', 'Community Medicine'],
    clinical: ['Medicine', 'Surgery', 'Obstetrics and Gynaecology', 'Paediatrics', 'Orthopaedics', 'Ophthalmology', 'ENT', 'Anaesthesia', 'Dermatology', 'Psychiatry', 'Radiology']
  };
  const buttons = [...html.matchAll(/data-subject="([^"]+)" data-phase="([^"]+)"/g)];
  assert.equal(buttons.length, 19, 'exactly 19 subject buttons');
  for (const [phase, names] of Object.entries(subjects)) {
    assert.deepEqual(buttons.filter((b) => b[2] === phase).map((b) => b[1]), names, `${phase} subjects`);
  }
  for (const required of [
    'data-phase-filter="all"', 'data-phase-filter="pre-clinical"', 'data-phase-filter="para-clinical"', 'data-phase-filter="clinical"',
    'id="exp-subject-search"', 'id="exp-subject-detail"', 'aria-live="polite"',
    'id="exp-subject-prev"', 'id="exp-subject-next"', 'id="exp-explored"',
    'data-lens="neet-pg"', 'data-lens="ini-cet"', 'NEET-PG lens', 'INI-CET',
    'Concept', 'Question', 'Explanation', 'Your note', 'Due review',
    'Study Now', 'QBank', 'Exams', 'NeuralVault', 'Progress',
    'id="practice"', 'Practice 5', 'id="exp-practice-shuffle"', 'id="exp-practice-back"', 'id="exp-practice-next"',
    'How material earns its place', 'reviewed pool is still building', 'shown empty',
    'educational use only', 'not a clinical service',
    'href="/web/account.html"', 'id="exp-motion-btn"', 'Pause motion'
  ]) {
    assert.ok(html.includes(required), `missing required content: ${required}`);
  }
  assert.match(html, /All <span class="exp-count">19<\/span>/);
  assert.match(html, /Pre-clinical <span class="exp-count">3<\/span>/);
  assert.match(html, /Para-clinical <span class="exp-count">5<\/span>/);
  assert.match(html, /Clinical <span class="exp-count">11<\/span>/);

  // Visitor practice reads the public published-only endpoint; there is no
  // seed, sample or fallback question anywhere on the page.
  assert.ok(js.includes('https://api.medretica.com/functions/v1/content-api/public/visitor-practice'));
  assert.match(js, /empty slot/i);
  assert.doesNotMatch(html + js, /prototype|not live|seed question|sample question|mock question|demo question/i);
  assert.doesNotMatch(js, /authorization/i, 'visitor practice sends no auth header');
  assert.match(js, /ArrowRight/);
  assert.match(js, /exp-option-correct/);
  assert.match(js, /exp-option-incorrect/);
  assert.match(js, /not a rank, not a mastery score/);

  // 44px targets and responsive breakpoints for the new sections.
  for (const selector of ['.exp-filter-btn', '.exp-lens-btn', '.exp-subject-btn', '.exp-practice-option']) {
    assert.match(css, new RegExp(selector.replace('.', '\\.') + '[^\\{]*\\{[^}]*min-height: (?:44|56|64)px'), `${selector} touch target`);
  }
  assert.match(css, /@media \(max-width: 1024px\)/);
  assert.match(css, /@media \(max-width: 820px\)/);
  assert.match(css, /@media \(max-width: 640px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('explore hero matches v2.1 Final: centred dense orb, nav, rail, paused frame', async () => {
  const html = await read('web/explore.html');
  const css = await read('web/explore.css');
  const js = await read('web/explore.js');
  for (const required of [
    'Medical learning,<br><span class="exp-grad">connected.</span>',
    'Explore Medretica · Free beta',
    'NEET-PG and INI-CET',
    'Start free beta — ₹0',
    'See how it connects ↓',
    'No AutoPay mandate · Reviewed pool only · No rank guarantee',
    'Open Medretica',
    'Explore · Beta',
    'data-rail="Start"', 'data-rail="Study"', 'data-rail="Notes"', 'data-rail="Progress"',
    'data-rail="Atlas"', 'data-rail="Modules"', 'data-rail="Free beta"',
    'One concept · Every area connected',
    'exp-scroll-cue', 'exp-motion-float'
  ]) assert.ok(html.includes(required), `hero missing: ${required}`);
  assert.doesNotMatch(html, /Explore<br><span class="exp-grad">Medretica<\/span>/, 'old left hero H1 must not ship');
  assert.match(css, /\.exp-hero \{[^}]*align-items:center; text-align:center/);
  assert.match(css, /exp-rail a\.exp-rail-active/);
  // Paused/reduced-motion still draws the dense orb frame, banner is sr-only.
  assert.match(html, /id="exp-reduce-badge" class="exp-sr-only"/);
  assert.match(js, /drawParticles\(performance\.now\(\), true\)/);
  assert.match(js, /orbiting rings \+ starfield/);
});
