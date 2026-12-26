import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPages } from '../scripts/build-pages.js';
import { pageMarkup } from '../web/reviewer-view.js';
import { guestContent } from '../web/guest-view.js';

const read = (path) => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('content-import form starts disabled, has favicon/noindex, and concept-http-check has favicon', async () => {
  const html = await read('web/content-import.html');
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /<meta name="color-scheme" content="light dark">/);
  assert.match(html, /<link rel="icon" href="\/web\/favicon\.svg\?v=medretica-2"/);
  assert.match(html, /<fieldset id="stage-fieldset" disabled>/);
  assert.match(html, /id="import-auth-note" hidden/);
  const js = await read('web/content-import.js');
  assert.match(js, /stageFieldset\.disabled=false/);
  assert.match(js, /stageFieldset\.disabled=true/);
  assert.match(await read('web/concept-http-check.html'), /<link rel="icon" href="\/web\/favicon\.svg\?v=medretica-2"/);
});

test('reviewer signed-out state uses real button classes instead of nonexistent .button', () => {
  const markup = pageMarkup({ phase: 'signed-out' }, '/web/account.html?returnTo=%2Fweb%2Freviewer.html');
  assert.match(markup, /<a class="primary action-link" href="/);
  assert.doesNotMatch(markup, /class="button"/);
});

test('staff and utility pages carry noindex, robots.txt disallows them, and Pages build emits 404.html', async () => {
  for (const page of ['admin', 'review', 'content-import', 'retention', 'retention-origin', 'oauth-consent', 'offline']) {
    assert.match(await read(`web/${page}.html`), /<meta name="robots" content="noindex">/, page);
  }
  const robots = await read('robots.txt');
  for (const path of ['/web/admin', '/web/review', '/web/content-import', '/web/retention', '/web/oauth-consent', '/web/concept-http-check']) {
    assert.ok(robots.includes(`Disallow: ${path}`), path);
  }
  const output = await mkdtemp(join(tmpdir(), 'mlos-404-'));
  try {
    await buildPages({ outputDirectory: output });
    const notFound = await readFile(join(output, '404.html'), 'utf8');
    assert.match(notFound, /<h1>Page not found<\/h1>/);
    assert.match(notFound, /<meta name="robots" content="noindex">/);
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test('nmc-catalogue includes footer, metadata, PWA tags, and a styled integrated guest card', async () => {
  const html = await read('web/nmc-catalogue.html');
  assert.match(html, /<meta name="color-scheme" content="light dark">/);
  assert.match(html, /<meta name="description"/);
  assert.match(html, /<link rel="manifest" href="\/web\/manifest\.webmanifest">/);
  assert.match(html, /<script src="\/web\/pwa-register\.js"><\/script>/);
  assert.match(html, /data-public-policies/);
  assert.match(await read('web/nmc-catalogue.js'), /panel guest-card/);
});

test('public header and offline retry keep 44px touch targets and cleaned-up copy/metadata', async () => {
  const navCss = await read('web/navigation.css');
  assert.match(navCss, /\.mlos-public-header \.mlos-brand\{[^}]*min-height:44px;min-width:44px/);
  assert.match(navCss, /\.mlos-public-header \.mlos-theme\{min-width:44px;min-height:44px\}/);
  assert.match(navCss, /\.mlos-public-menu summary\{[^}]*min-height:44px;min-width:44px/);
  assert.match(await read('web/offline.css'), /\.retry\{[^}]*min-height:44px/);
  assert.doesNotMatch(await read('web/services.html'), /<title>About Medretica &amp; Services · Medretica<\/title>/);
  assert.match(await read('web/plans.html'), /Sample reviewed practice/);
  assert.match(await read('web/plans.html'), /Skip to content/);
  const reviewSrc = await read('web/review.js');
  const signedOutBody = reviewSrc.slice(reviewSrc.indexOf('function signedOut()'), reviewSrc.indexOf('function unauthorized()'));
  assert.doesNotMatch(signedOutBody, /M04c|Supabase account session|Cloud account/);
  assert.doesNotMatch(await read('web/retention.js'), /feasibility surface/);
  assert.match(guestContent('study', '/web/medical.html'), /href="\/web\/services\.html"/);
  for (const page of ['contact', 'delivery', 'refunds', 'terms', 'privacy', 'help', 'plans', 'nmc-catalogue']) {
    const html = await read(`web/${page}.html`);
    assert.match(html, /property="og:title"/, page);
    assert.match(html, /property="og:description"/, page);
  }
});
