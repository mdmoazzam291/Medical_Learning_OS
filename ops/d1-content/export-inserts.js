// Cutover step 4b (ADR-179): turns the local copy made by copy-rehearsal.js into SQL files that load
// the remote D1 database, and writes the expected row counts. Usage:
//   node ops/d1-content/export-inserts.js d1-copy.sqlite out-dir
// mlos_* tables are created by the guard files (0004) after the load, so they are not exported.
// Output: out-dir/load-000.sql … (parents before children, ~2 MB each, deferred foreign keys) and
// out-dir/counts.json ({table: rows}, empty tables included). Prints counts only, never row contents.
// The files hold the copied data: keep them out of the repository and artifacts; delete after use.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync } from 'node:fs';

const [src, outDir] = process.argv.slice(2);
if (!src || !outDir) { console.error('usage: export-inserts.js <copy.sqlite> <out-dir>'); process.exit(2); }
mkdirSync(outDir, { recursive: true });
const db = new DatabaseSync(src, { readOnly: true });
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'mlos_%' ORDER BY name").all().map((r) => r.name);

// Parents before children (self references ignored); any cycle falls to the end in name order.
const parents = new Map(tables.map((t) => [t, new Set(db.prepare(`PRAGMA foreign_key_list("${t}")`).all().map((f) => f.table).filter((p) => p !== t && tables.includes(p)))]));
const ordered = [];
const done = new Set();
while (ordered.length < tables.length) {
  const ready = tables.filter((t) => !done.has(t) && [...parents.get(t)].every((p) => done.has(p)));
  if (!ready.length) { for (const t of tables) if (!done.has(t)) { ordered.push(t); done.add(t); } break; }
  for (const t of ready) { ordered.push(t); done.add(t); }
}

const lit = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  if (v instanceof Uint8Array) return `X'${Buffer.from(v).toString('hex')}'`;
  return `'${String(v).replaceAll("'", "''")}'`;
};
const HEADER = 'PRAGMA defer_foreign_keys = on;\n';
const LIMIT = 2_000_000;
const counts = {};
let files = 0;
let buf = HEADER;
const flush = () => { if (buf.length > HEADER.length) { writeFileSync(`${outDir}/load-${String(files++).padStart(3, '0')}.sql`, buf); buf = HEADER; } };

for (const t of ordered) {
  const cols = db.prepare(`PRAGMA table_info("${t}")`).all().map((c) => c.name);
  counts[t] = Number(db.prepare(`SELECT count(*) AS n FROM "${t}"`).get().n);
  if (!counts[t]) continue;
  // catalog_meta already holds its one seeded row (0003_catalog.sql); replace it. No other table is seeded.
  const verb = t === 'catalog_meta' ? 'INSERT OR REPLACE' : 'INSERT';
  const colList = cols.map((c) => `"${c}"`).join(',');
  for (const row of db.prepare(`SELECT ${colList} FROM "${t}" ORDER BY rowid`).iterate()) {
    buf += `${verb} INTO "${t}" (${colList}) VALUES (${cols.map((c) => lit(row[c])).join(',')});\n`;
    if (buf.length > LIMIT) flush();
  }
}
flush();
writeFileSync(`${outDir}/counts.json`, JSON.stringify(counts, null, 1));
console.log(JSON.stringify({ tables: tables.length, rows: Object.values(counts).reduce((a, b) => a + b, 0), files }));
