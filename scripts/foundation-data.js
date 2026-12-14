#!/usr/bin/env node
// ADR-241: move the private NMC foundation drafts between the local copy (private-data/, gitignored),
// the private R2 bucket and, once only, the git history they were removed from. Prints paths and
// results, never file contents (Actions logs of a public repository are public).
//
//   node scripts/foundation-data.js verify            local copy matches every pin
//   node scripts/foundation-data.js manifest          re-pin the manifest from the local copy (after an edit)
//   node scripts/foundation-data.js pull              R2 -> local copy, then verify
//   node scripts/foundation-data.js push              verify, then local copy -> R2, then check R2
//   node scripts/foundation-data.js remote-verify     every pinned object in R2 has the pinned bytes
//   node scripts/foundation-data.js seed-from-git     git history (manifest.seedCommit) -> local copy, then verify
//   node scripts/foundation-data.js sync              CI: upload whatever R2 lacks from the seed commit; fail
//                                                     if a pin is neither in R2 nor in the seed commit
// R2 access uses Wrangler: `wrangler login` locally, or CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID in CI.
// WRANGLER_BIN overrides the command (default: npx -y wrangler@4).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { MANIFEST_PATH, REPO_ROOT, manifest, privatePath, localMismatches, sha256Hex } from './private-data.js';

const bucket = manifest.bucket;
const wrangler = (args) => {
  const [cmd, ...pre] = (process.env.WRANGLER_BIN || 'npx -y wrangler@4').split(' ');
  return spawnSync(cmd, [...pre, ...args], { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
};
const matches = (bytes, pin) => bytes.byteLength === pin.bytes && sha256Hex(bytes) === pin.sha256;

function remoteBytes(pin, dir) {
  const file = join(dir, pin.sha256);
  const r = wrangler(['r2', 'object', 'get', `${bucket}/${pin.path}`, '--file', file, '--remote']);
  if (r.status !== 0 || !existsSync(file)) return null;
  return readFileSync(file);
}
function put(pin, file) {
  const r = wrangler(['r2', 'object', 'put', `${bucket}/${pin.path}`, '--file', file, '--content-type', 'application/json', '--remote']);
  if (r.status !== 0) throw new Error(`upload failed: ${pin.path} (${(r.stderr || '').split('\n').find((l) => /ERROR|error/.test(l)) || 'wrangler exit ' + r.status})`);
}
function gitBytes(commit, path) {
  const r = spawnSync('git', ['show', `${commit}:${path}`], { cwd: REPO_ROOT, maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}
function report(problems, okText) {
  for (const p of problems) console.error(`${p.problem}: ${p.path}`);
  if (problems.length) { console.error(`${problems.length} of ${manifest.files.length} pinned files not as pinned`); process.exit(1); }
  console.log(okText);
}

const command = process.argv[2];
if (command === 'verify') {
  report(localMismatches(), `local copy matches all ${manifest.files.length} pins`);
} else if (command === 'manifest') {
  const files = manifest.files.map(({ path }) => {
    const bytes = readFileSync(privatePath(path));
    JSON.parse(bytes.toString('utf8'));
    return { path, sha256: sha256Hex(bytes), bytes: bytes.byteLength };
  });
  writeFileSync(join(REPO_ROOT, MANIFEST_PATH), `${JSON.stringify({ ...manifest, files }, null, 1)}\n`);
  console.log(`re-pinned ${files.length} files; push them (npm run foundation-data:push) before merging the manifest change`);
} else if (command === 'seed-from-git') {
  const commit = process.argv[3] || manifest.seedCommit;
  for (const pin of manifest.files) {
    const bytes = gitBytes(commit, pin.path);
    if (!bytes) { console.error(`not in ${commit}: ${pin.path}`); continue; }
    mkdirSync(dirname(privatePath(pin.path)), { recursive: true });
    writeFileSync(privatePath(pin.path), bytes);
  }
  report(localMismatches(), `seeded all ${manifest.files.length} pins from ${commit}`);
} else if (command === 'pull') {
  const dir = mkdtempSync(join(tmpdir(), 'mlos-fd-'));
  try {
    for (const pin of manifest.files) {
      const bytes = remoteBytes(pin, dir);
      if (!bytes || !matches(bytes, pin)) { console.error(`${bytes ? 'differs' : 'missing'} in R2: ${pin.path}`); continue; }
      mkdirSync(dirname(privatePath(pin.path)), { recursive: true });
      writeFileSync(privatePath(pin.path), bytes);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  report(localMismatches(), `pulled all ${manifest.files.length} pins from R2 bucket ${bucket}`);
} else if (command === 'push') {
  report(localMismatches(), 'local copy matches the manifest');
  for (const pin of manifest.files) put(pin, privatePath(pin.path));
  console.log(`uploaded ${manifest.files.length} files to R2 bucket ${bucket}`);
} else if (command === 'remote-verify' || command === 'sync') {
  const dir = mkdtempSync(join(tmpdir(), 'mlos-fd-'));
  const problems = [];
  let present = 0, uploaded = 0;
  try {
    for (const pin of manifest.files) {
      const bytes = remoteBytes(pin, dir);
      if (bytes && matches(bytes, pin)) { present++; continue; }
      if (command === 'remote-verify') { problems.push({ path: pin.path, problem: bytes ? 'differs in R2' : 'missing in R2' }); continue; }
      const seed = gitBytes(manifest.seedCommit, pin.path);
      if (!seed || !matches(seed, pin)) { problems.push({ path: pin.path, problem: 'not in R2 and not in the seed commit; run npm run foundation-data:push' }); continue; }
      const file = join(dir, `${pin.sha256}.seed`);
      writeFileSync(file, seed);
      put(pin, file);
      const back = remoteBytes({ ...pin, sha256: `${pin.sha256}.back` }, dir);
      if (!back || !matches(back, pin)) { problems.push({ path: pin.path, problem: 'uploaded but read-back differs' }); continue; }
      uploaded++;
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log(`R2 bucket ${bucket}: ${present} already as pinned, ${uploaded} uploaded from ${manifest.seedCommit.slice(0, 12)}`);
  report(problems, `all ${manifest.files.length} pins present in R2`);
} else {
  console.error('usage: node scripts/foundation-data.js verify|manifest|pull|push|remote-verify|seed-from-git [commit]|sync');
  process.exit(2);
}
