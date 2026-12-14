// ADR-244: scripts/foundation-data.js moves the private NMC drafts between private-data/ and R2.
// Runs against a fake Wrangler over a temporary folder; needs the local private copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasPrivateData, manifest, PRIVATE_DATA_SKIP, REPO_ROOT } from '../scripts/private-data.js';

const skip = !hasPrivateData(...manifest.files.map((f) => f.path)) && PRIVATE_DATA_SKIP;
const fake = fileURLToPath(new URL('./helpers/fake-wrangler.js', import.meta.url));
const run = (root, command, extra = {}) => spawnSync(process.execPath, ['scripts/foundation-data.js', command], {
  cwd: REPO_ROOT, encoding: 'utf8', env: { ...process.env, WRANGLER_BIN: `${process.execPath} ${fake}`, FAKE_R2_ROOT: root, ...extra },
});

test('push, remote-verify and a refused altered object, with transient failures retried', { skip }, () => {
  const root = mkdtempSync(join(tmpdir(), 'mlos-fake-r2-'));
  try {
    const pushed = run(root, 'push', { FAKE_R2_FAIL_EVERY: '7' });
    assert.equal(pushed.status, 0, pushed.stderr);
    assert.ok(readdirSync(root).some((f) => f.startsWith('.failed-put-')), 'some uploads failed once and were retried');
    const ok = run(root, 'remote-verify', { FAKE_R2_FAIL_EVERY: '7' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /all 99 pins present in R2 with the pinned bytes/);
    writeFileSync(join(root, 'data/nmc-concept-tags.json'), '{}');
    rmSync(join(root, 'ops/nmc/confusions/pairs.json'));
    const bad = run(root, 'remote-verify');
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /differs in R2: data\/nmc-concept-tags\.json/);
    assert.match(bad.stderr, /missing in R2: ops\/nmc\/confusions\/pairs\.json/);
    assert.doesNotMatch(bad.stdout + bad.stderr, /"schemaVersion"/, 'never prints file contents');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
test('the local copy matches every pin', { skip }, () => {
  const r = spawnSync(process.execPath, ['scripts/foundation-data.js', 'verify'], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});
