import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// An unknown address must show a page. With nosniff and no Content-Type the browser
// downloaded the bare "Not found" body as a file (seen on the live site, 13 Dec 2026).
test('static server answers an unknown address with an HTML 404 page', async t => {
  const server = spawn(process.execPath, [fileURLToPath(new URL('../scripts/serve.js', import.meta.url))], {
    env: { ...process.env, PORT: '0', MLOS_HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => server.kill());
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start')), 10_000);
    server.stdout.on('data', chunk => {
      const match = String(chunk).match(/http:\/\/[\d.]+:\d+/);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.on('exit', code => reject(new Error('server exited ' + code)));
  });
  const response = await fetch(base + '/web/no-such-page.html');
  assert.equal(response.status, 404);
  assert.match(response.headers.get('content-type'), /^text\/html; charset=utf-8/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.match(response.headers.get('content-security-policy'), /style-src 'self'/);
  const body = await response.text();
  assert.match(body, /<h1>Page not found<\/h1>/);
  // The logo mark is drawn by navigation.css; without it the brand shows an empty gap.
  assert.match(body, /href="\/web\/navigation\.css"/);
  assert.match(body, /class="policy-document not-found-page"/);
  assert.match(body, /href="\/"/);
  assert.doesNotMatch(body, /style=|<script/, 'no inline style or script, so the page CSP holds');
  const head = await fetch(base + '/missing', { method: 'HEAD' });
  assert.equal(head.status, 404);
  assert.equal(await head.text(), '');
});
