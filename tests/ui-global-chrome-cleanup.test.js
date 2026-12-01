import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('ui-foundation hides duplicate legacy in-page nav bars when global nav is mounted while preserving contextual return links', async () => {
  const css = await read('web/ui-foundation.css');
  assert.match(css, /body\.mlos-app \.study-entry-page \.study-entry-topbar/);
  assert.match(css, /body\.mlos-app \.library-page>nav\[aria-label="Workspace"\]/);
  assert.match(css, /body\.mlos-app \.nmc-page>nav\[aria-label="Workspace"\]/);
  assert.match(css, /body\.mlos-app \.account-page>a\.text-button\[href="\/"\]/);
  assert.match(css, /body\.mlos-app \.vault-topbar:not\(:has\(a\.action-link\)\)\{display:none\}/);
  assert.doesNotMatch(css, /\.vault-topbar a\.action-link\{[^}]*display:none/);
});

test('signed-in workspace footer uses compact layout without hiding policy links, and home omits duplicate footer', async () => {
  const css = await read('web/ui-foundation.css');
  const appJs = await read('web/app.js');
  assert.match(css, /body\.mlos-app\[data-public-navigation="false"\] \.public-policy-footer\{/);
  assert.doesNotMatch(css, /body\.mlos-app\[data-public-navigation="false"\] \.public-policy-footer\{[^}]*display:\s*none/);
  assert.doesNotMatch(appJs, /<footer>Medretica<\/footer>/);
});

test('public home note reflects web, phone install, and Android APK availability', async () => {
  const html = await read('web/index.html');
  assert.match(html, /download the Android app \(APK\)/);
  assert.doesNotMatch(html, /A mobile app is planned\./);
});
