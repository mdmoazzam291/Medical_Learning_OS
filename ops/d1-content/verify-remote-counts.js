// Cutover step 6 (ADR-179): compares row counts per table between counts.json (from export-inserts.js)
// and the remote D1 database. Usage: node ops/d1-content/verify-remote-counts.js counts.json <d1-name>
// Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID. Prints table names and counts only.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [countsFile, dbName] = process.argv.slice(2);
const expected = JSON.parse(readFileSync(countsFile, 'utf8'));
const tables = Object.keys(expected);
const sql = tables.map((t) => `SELECT '${t}' AS t, count(*) AS n FROM "${t}"`).join(' UNION ALL ');
const out = execFileSync('npx', ['wrangler', 'd1', 'execute', dbName, '--remote', '--json', '--command', sql], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const rows = JSON.parse(out).flatMap((r) => r.results ?? []);
const got = Object.fromEntries(rows.map((r) => [r.t, Number(r.n)]));
const bad = tables.filter((t) => got[t] !== expected[t]).map((t) => `${t}: expected ${expected[t]}, remote ${got[t] ?? 'missing'}`);
console.log(JSON.stringify({ tables: tables.length, rows: Object.values(got).reduce((a, b) => a + b, 0), mismatches: bad }, null, 1));
if (bad.length) process.exit(1);
