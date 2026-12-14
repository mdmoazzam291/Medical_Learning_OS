// ADR-241: fail if any private NMC foundation draft is back in the repository, under its old path,
// another path or another name. Run by `npm run check` and by the always-on `private-data-guard` CI job
// (which also covers docs-only pull requests, where `check` is skipped).
// Checks every tracked file (git ls-files), or every file outside node_modules/ and private-data/ when
// git is unavailable:
//   1. a path the manifest pins, anything under private-data/, or a moved source folder;
//   2. a file named like one of the moved drafts, anywhere;
//   3. a JSON file whose top level declares a draft-layer contract or the objective registry's version;
//   4. a file whose bytes hash to any pinned draft (a renamed exact copy).
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, manifest, sha256Hex } from './private-data.js';

export const MOVED_FOLDERS = ['ops/nmc/confusions/', 'ops/nmc/misconceptions/', 'ops/nmc/prerequisites/', 'ops/nmc/presentations/', 'ops/nmc/recall-prompts/'];
export const DRAFT_CONTRACTS = new Set(['nmc-admin-learner-preview-v1', 'nmc-clinical-presentations-v1', 'nmc-concept-confusions-v1',
  'nmc-concept-misconceptions-v1', 'nmc-concept-prerequisites-v1', 'nmc-concept-recall-prompts-v1', 'nmc-objective-guideline-flags-v1']);
const REGISTRY_VERSION = /^mbbs-foundation:original-objectives@/;
const MOVED_NAMES = new Set(manifest.files.map((f) => f.path).filter((p) => p.startsWith('data/')).map((p) => basename(p)));
const PINNED_PATHS = new Set(manifest.files.map((f) => f.path));
const PINNED_HASHES = new Map(manifest.files.map((f) => [f.sha256, f.path]));
const PINNED_SIZES = new Set(manifest.files.map((f) => f.bytes));

function trackedFiles(root) {
  const git = spawnSync('git', ['ls-files', '-z', '--cached'], { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (git.status === 0) return git.stdout.split('\0').filter(Boolean);
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(join(root, dir))) {
      const rel = dir ? `${dir}/${name}` : name;
      if (['node_modules', '.git', manifest.localRoot].includes(rel.split('/')[0])) continue;
      if (statSync(join(root, rel)).isDirectory()) walk(rel); else out.push(rel);
    }
  };
  walk('');
  return out;
}

/** Problems found in the repository at root: [{ path, reason }]. */
export function checkPrivateData(root = REPO_ROOT, files = trackedFiles(root)) {
  const problems = [];
  for (const path of files) {
    if (PINNED_PATHS.has(path)) { problems.push({ path, reason: 'pinned private draft path' }); continue; }
    if (path.startsWith(`${manifest.localRoot}/`)) { problems.push({ path, reason: 'inside the gitignored private copy' }); continue; }
    if (MOVED_FOLDERS.some((f) => path.startsWith(f))) { problems.push({ path, reason: 'moved private source folder' }); continue; }
    if (MOVED_NAMES.has(basename(path))) { problems.push({ path, reason: 'private draft file name' }); continue; }
    let bytes;
    try { bytes = readFileSync(join(root, path)); } catch { continue; } // deleted in the working tree
    if (PINNED_SIZES.has(bytes.byteLength) && PINNED_HASHES.has(sha256Hex(bytes))) {
      problems.push({ path, reason: `copy of ${PINNED_HASHES.get(sha256Hex(bytes))}` }); continue;
    }
    if (!path.endsWith('.json')) continue;
    let doc;
    try { doc = JSON.parse(bytes.toString('utf8')); } catch { continue; }
    if (doc && typeof doc === 'object' && !Array.isArray(doc)) {
      if (DRAFT_CONTRACTS.has(doc.contractId)) problems.push({ path, reason: `declares draft contract ${doc.contractId}` });
      else if (typeof doc.draftVersion === 'string' && REGISTRY_VERSION.test(doc.draftVersion)) problems.push({ path, reason: 'objective registry' });
    }
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const problems = checkPrivateData();
  for (const p of problems) console.error(`::error file=${p.path}::Private NMC draft in the repository (${p.reason}). Keep it in R2 and private-data/ only (ADR-241).`);
  if (problems.length) {
    console.error(`${problems.length} private NMC draft file(s) found. Remove them from git (git rm --cached) and keep them in the private bucket.`);
    process.exit(1);
  }
  console.log('Private-data guard passed: no NMC foundation draft among the repository files (ADR-241)');
}
