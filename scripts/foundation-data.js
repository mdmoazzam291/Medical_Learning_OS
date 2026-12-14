#!/usr/bin/env node
// ADR-244: move the private NMC foundation drafts between the local copy (private-data/, gitignored),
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
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { MANIFEST_PATH, REPO_ROOT, manifest, privatePath, localMismatches, sha256Hex } from './private-data.js';

const bucket = manifest.bucket;
const CONCURRENCY = Number(process.env.FOUNDATION_DATA_CONCURRENCY || 6);
function wrangler(args) {
  const [cmd, ...pre] = (process.env.WRANGLER_BIN || 'npx -y wrangler@4').split(' ');
  return new Promise((resolve) => {
    const child = spawn(cmd, [...pre, ...args], { cwd: REPO_ROOT, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', () => resolve({ status: 1, stderr }));
    child.on('close', (status) => resolve({ status, stderr }));
  });
}
/** Run fn over items, a few at a time; every item runs; returns the errors thrown, in item order. */
async function pool(items, fn) {
  const errors = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      try { await fn(items[i], i); } catch (e) { errors.push({ i, message: e instanceof Error ? e.message : String(e) }); }
    }
  }));
  return errors.sort((a, b) => a.i - b.i).map((e) => e.message);
}
const ATTEMPTS = 3;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const matches = (bytes, pin) => bytes.byteLength === pin.bytes && sha256Hex(bytes) === pin.sha256;

/** The object's bytes, or null when it is missing or cannot be read (one retry). */
async function remoteBytes(pin, dir, tag = 'get') {
  const file = join(dir, `${pin.sha256}.${tag}`);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt) await pause(500 * attempt);
    rmSync(file, { force: true });
    const r = await wrangler(['r2', 'object', 'get', `${bucket}/${pin.path}`, '--file', file, '--remote']);
    if (r.status === 0 && existsSync(file)) return readFileSync(file);
  }
  return null;
}
async function put(pin, file) {
  let r;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt) await pause(500 * attempt);
    r = await wrangler(['r2', 'object', 'put', `${bucket}/${pin.path}`, '--file', file, '--content-type', 'application/json', '--remote']);
    if (r.status === 0) return;
  }
  throw new Error(`upload failed: ${pin.path} (${(r.stderr || '').split('\n').find((l) => /ERROR|error/.test(l)) || 'wrangler exit ' + r.status})`);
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
    await pool(manifest.files, async (pin) => {
      const bytes = await remoteBytes(pin, dir);
      if (!bytes || !matches(bytes, pin)) { console.error(`${bytes ? 'differs' : 'missing'} in R2: ${pin.path}`); return; }
      mkdirSync(dirname(privatePath(pin.path)), { recursive: true });
      writeFileSync(privatePath(pin.path), bytes);
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
  report(localMismatches(), `pulled all ${manifest.files.length} pins from R2 bucket ${bucket}`);
} else if (command === 'push') {
  report(localMismatches(), 'local copy matches the manifest');
  const failed = await pool(manifest.files, (pin) => put(pin, privatePath(pin.path)));
  for (const m of failed) console.error(m);
  if (failed.length) process.exit(1);
  console.log(`uploaded ${manifest.files.length} files to R2 bucket ${bucket}; check them with: node scripts/foundation-data.js remote-verify`);
} else if (command === 'remote-verify' || command === 'sync') {
  const dir = mkdtempSync(join(tmpdir(), 'mlos-fd-'));
  const problems = [];
  let present = 0, uploaded = 0;
  try {
    await pool(manifest.files, async (pin) => {
      const bytes = await remoteBytes(pin, dir);
      if (bytes && matches(bytes, pin)) { present++; return; }
      if (command === 'remote-verify') { problems.push({ path: pin.path, problem: bytes ? 'differs in R2' : 'missing in R2' }); return; }
      const seed = gitBytes(manifest.seedCommit, pin.path);
      if (!seed || !matches(seed, pin)) { problems.push({ path: pin.path, problem: 'not in R2 and not in the seed commit; run npm run foundation-data:push' }); return; }
      const file = join(dir, `${pin.sha256}.seed`);
      writeFileSync(file, seed);
      try { await put(pin, file); } catch (e) { problems.push({ path: pin.path, problem: e.message }); return; }
      const back = await remoteBytes(pin, dir, 'back');
      if (!back || !matches(back, pin)) { problems.push({ path: pin.path, problem: 'uploaded but read-back differs' }); return; }
      uploaded++;
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log(`R2 bucket ${bucket}: ${present} already as pinned, ${uploaded} uploaded from ${manifest.seedCommit.slice(0, 12)}`);
  report(problems.sort((a, b) => a.path.localeCompare(b.path)), `all ${manifest.files.length} pins present in R2 with the pinned bytes`);
} else {
  console.error('usage: node scripts/foundation-data.js verify|manifest|pull|push|remote-verify|seed-from-git [commit]|sync');
  process.exit(2);
}
