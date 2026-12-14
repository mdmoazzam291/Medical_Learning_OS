#!/usr/bin/env node
// Stand-in for `wrangler r2 object get|put <bucket>/<key> --file <f> --remote` over a local folder
// (FAKE_R2_ROOT), for tests of scripts/foundation-data.js. FAKE_R2_FAIL_EVERY=n fails every n-th call.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const args = process.argv.slice(2);
const root = process.env.FAKE_R2_ROOT;
const every = Number(process.env.FAKE_R2_FAIL_EVERY || 0);
if (every) {
  const counter = join(root, '.calls');
  const n = (existsSync(counter) ? Number(readFileSync(counter, 'utf8')) : 0) + 1;
  writeFileSync(counter, String(n));
  if (n % every === 0) { console.error('ERROR simulated transient failure'); process.exit(1); }
}
const [, , op, objectPath] = args;
const key = objectPath.split('/').slice(1).join('/');
const file = args[args.indexOf('--file') + 1];
if (!args.includes('--remote')) { console.error('ERROR --remote missing'); process.exit(1); }
if (op === 'get') {
  if (!existsSync(join(root, key))) { console.error('ERROR The specified key does not exist.'); process.exit(1); }
  copyFileSync(join(root, key), file);
} else if (op === 'put') {
  mkdirSync(dirname(join(root, key)), { recursive: true });
  copyFileSync(file, join(root, key));
} else { console.error('ERROR unsupported'); process.exit(1); }
