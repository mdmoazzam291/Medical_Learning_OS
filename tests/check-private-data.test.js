// ADR-241: the guard that keeps the private NMC foundation drafts out of the repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { checkPrivateData, DRAFT_CONTRACTS, MOVED_FOLDERS } from '../scripts/check-private-data.js';
import { manifest } from '../scripts/private-data.js';

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'mlos-guard-'));
  for (const [path, body] of Object.entries(files)) { mkdirSync(join(root, dirname(path)), { recursive: true }); writeFileSync(join(root, path), body); }
  return { root, paths: Object.keys(files), done: () => rmSync(root, { recursive: true, force: true }) };
}
const reasons = (files) => { const t = tree(files); try { return checkPrivateData(t.root, t.paths).map((p) => `${p.path}: ${p.reason}`); } finally { t.done(); } };

test('the repository itself holds no private NMC draft', () => {
  assert.deepEqual(checkPrivateData(), []);
});
test('pinned paths, moved folders, the private copy and draft file names are refused', () => {
  const got = reasons({
    'data/nmc-concept-tags.json': '{}',
    'ops/nmc/misconceptions/new-subject.json': '[]',
    'private-data/data/anything.json': '{}',
    'docs/evidence/nmc-learning-foundation-drafts.json': '{}',
    'data/nmc-reference-catalogue.json': '{"contractId":"nmc-reference-catalogue-v1"}',
  });
  assert.deepEqual(got, [
    'data/nmc-concept-tags.json: pinned private draft path',
    'ops/nmc/misconceptions/new-subject.json: moved private source folder',
    'private-data/data/anything.json: inside the gitignored private copy',
    'docs/evidence/nmc-learning-foundation-drafts.json: private draft file name',
  ]);
  assert.ok(MOVED_FOLDERS.every((f) => manifest.files.some((p) => p.path.startsWith(f))), 'every moved folder has pinned files');
});
test('renamed copies are caught by content: draft contracts and the registry version', () => {
  const got = reasons({
    'docs/evidence/layer.json': JSON.stringify({ contractId: 'nmc-concept-misconceptions-v1', misconceptions: [] }),
    'web/registry-copy.json': JSON.stringify({ draftVersion: 'mbbs-foundation:original-objectives@38', objectives: [] }),
    'docs/evidence/other.json': JSON.stringify({ contractId: 'nmc-concept-batch-v1' }),
  });
  assert.deepEqual(got, ['docs/evidence/layer.json: declares draft contract nmc-concept-misconceptions-v1', 'web/registry-copy.json: objective registry']);
  assert.equal(DRAFT_CONTRACTS.size, 7);
});
