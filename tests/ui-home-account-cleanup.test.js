import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('signed-in Home avoids duplicating Due reviews while keeping learning-snapshot metrics', async () => {
  const appJs = await read('web/app.js');
  assert.doesNotMatch(appJs, /class="session-card"/);
  assert.doesNotMatch(appJs, /YOUR REVIEW SCHEDULE/);
  assert.match(appJs, /class="panel learning-snapshot"/);
  // ADR-236: the strip's labels come from the metric definitions through homeSnapshotMetrics.
  const metrics = await read('src/domain/metric-definitions.js');
  assert.match(appJs, /homeSnapshotMetrics\(/);
  assert.doesNotMatch(appJs, /Saved attempts/);
  for (const label of ['Due reviews', 'New to you', 'Reviewed questions']) assert.match(metrics, new RegExp(label));
});

test('signed-in Account groups security panels, provides section jump links, and collapses content governance', async () => {
  const accountJs = await read('web/account.js');
  const css = await read('web/ui-foundation.css');
  assert.match(accountJs, /class="account-jump-nav"/);
  assert.match(accountJs, /class="two-column account-security-grid"/);
  assert.match(accountJs, /id="account-two-factor"/);
  assert.match(accountJs, /<details class="panel account-governance">/);
  assert.match(accountJs, /class="account-quick-links"/);
  assert.match(css, /body\.mlos-app \.account-quick-links,/);
});

test('ui-foundation hides the duplicate account footer while keeping the persistent public policy footer', async () => {
  const css = await read('web/ui-foundation.css');
  const html = await read('web/account.html');
  assert.match(css, /body\.mlos-app>footer\.account-page:not\(\[data-public-policies\]\)\{display:none\}/);
  assert.match(html, /data-public-policies/);
});
