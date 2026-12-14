// ADR-241: the NMC foundation drafts (AI-draft layers, the objective registry, the Admin preview and
// their per-subject sources) are not in the repository. Their store of record is the private R2 bucket
// named in ops/private-data/nmc-foundation-manifest.json; a local copy lives under private-data/
// (gitignored) at the same relative path each file had in the repository. Node only.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const MANIFEST_PATH = 'ops/private-data/nmc-foundation-manifest.json';
export const manifest = JSON.parse(readFileSync(join(REPO_ROOT, MANIFEST_PATH), 'utf8'));
export const PRIVATE_ROOT = manifest.localRoot;
export const PRIVATE_DATA_SKIP = `private NMC drafts not present locally: run npm run foundation-data:pull (ADR-241)`;

/** Absolute path of the local private copy of a file that used to live at repoPath. */
export const privatePath = (repoPath) => join(REPO_ROOT, PRIVATE_ROOT, repoPath);
/** Same, as a file: URL (for tests that use new URL(...)). */
export const privateUrl = (repoPath) => new URL(`file://${privatePath(repoPath)}`);
export const hasPrivateData = (...repoPaths) => repoPaths.every((p) => existsSync(privatePath(p)));
export const readPrivateJson = (repoPath) => JSON.parse(readFileSync(privatePath(repoPath), 'utf8'));
export const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Every pinned file whose local copy is missing or differs from its pin. */
export function localMismatches() {
  const out = [];
  for (const pin of manifest.files) {
    const p = privatePath(pin.path);
    if (!existsSync(p)) { out.push({ path: pin.path, problem: 'missing' }); continue; }
    const bytes = readFileSync(p);
    if (bytes.byteLength !== pin.bytes || sha256Hex(bytes) !== pin.sha256) out.push({ path: pin.path, problem: 'differs' });
  }
  return out;
}
