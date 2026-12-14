#!/usr/bin/env node
// Stand-in for `wrangler r2 object get|put <bucket>/<key> --file <f> --remote` over a local folder
// (FAKE_R2_ROOT), for tests of scripts/foundation-data.js. FAKE_R2_FAIL_EVERY=n makes about one key in n fail its first get and first put.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const args = process.argv.slice(2);
const root = process.env.FAKE_R2_ROOT;
const every = Number(process.env.FAKE_R2_FAIL_EVERY || 0);
const [, , op, objectPath] = args;
if (every) {
  // Deterministic transient failure: every n-th key (by hash) fails its first get and first put once.
  const h = createHash('sha256').update(objectPath).digest();
  const marker = join(root, `.failed-${op}-${h.toString('hex').slice(0, 16)}`);
  if (h[0] % every === 0 && !existsSync(marker)) { writeFileSync(marker, ''); console.error('ERROR simulated transient failure'); process.exit(1); }
}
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
