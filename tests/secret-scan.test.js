import test from 'node:test';
import assert from 'node:assert/strict';
import { scanText, checkSecrets, SECRET_PATTERNS } from '../scripts/check-secrets.js';

// Token-shaped samples are assembled at run time so this file never matches the scanner itself.
const sample = (...parts) => parts.join('');
const cases = {
  'private-key-block': sample('-----BEGIN ', 'PRIVATE KEY-----'),
  'age-secret-key': sample('AGE-SECRET-KEY-1', 'Q'.repeat(58)),
  'access-key-id': sample('AKIA', 'ABCDEFGHIJKLMNOP'),
  'code-host-token': sample('ghp', '_', 'a'.repeat(36)),
  'code-host-fine-grained-token': sample('git', 'hub_pat_', 'A'.repeat(60)),
  'chat-token': sample('xo', 'xb-', '1234567890-abc'),
  'cloud-api-key': sample('AI', 'za', 'B'.repeat(35)),
  'payment-live-key': sample('sk', '_live_', 'C'.repeat(24)),
  'email-api-key': sample('re', '_', 'Abcdefgh', '_', 'D'.repeat(20)),
  'database-secret-key': sample('sb', '_secret_', 'E'.repeat(24)),
  'service-role-jwt': sample('ey', 'J', 'hbGciOiJIUzI1NiJ9', '.', 'ey', 'J', 'yb2xlIjoic2VydmljZV9yb2xlIn0', '.', 'F'.repeat(24)),
};

test('the service-role token is found at every base64 alignment of its payload', () => {
  const payloads = ['', 'x', 'xy']
    .map(pad => Buffer.from(`{"p":"${pad}","role":"service_role"}`).toString('base64url'));
  for (const payload of payloads) {
    const token = sample('ey', 'JhbGciOiJIUzI1NiJ9', '.', payload, '.', 'G'.repeat(24));
    assert.ok(scanText(token, 't.js').some(f => f.pattern === 'service-role-jwt'), payload);
  }
});

test('every credential pattern has a detecting sample', () => {
  assert.deepEqual(Object.keys(cases).sort(), SECRET_PATTERNS.map(p => p.id).sort());
  for (const [id, text] of Object.entries(cases)) {
    const found = scanText(`const x = "${text}";`, 'f.js');
    assert.ok(found.some(f => f.pattern === id), `${id} not detected`);
  }
});

test('ordinary code and short prefixes are not flagged', () => {
  const text = ['const ghp = "ghp_short";', 'const key = process.env.API_KEY;', 're_run_check();', 'AKIA is a prefix'].join('\n');
  assert.deepEqual(scanText(text, 'f.js'), []);
});

test('findings report path and line, and the allowlist needs a matching path, pattern and reason', () => {
  const files = ['a.js', 'b.js'];
  const content = { 'a.js': 'ok\n' + cases['access-key-id'], 'b.js': cases['access-key-id'] };
  const result = checkSecrets({ files, read: p => content[p], allowlist: [{ path: 'b.js', pattern: 'access-key-id', reason: 'documented fake example' }] });
  assert.deepEqual(result.findings, [{ path: 'a.js', line: 2, pattern: 'access-key-id' }]);
});
