// Copy rehearsal (step 20, ADR-177): copies every table shared by Postgres and the D1 schema into a
// local D1 (node:sqlite), in D1's storage form (tests/helpers/pg-to-d1-copy.js), then checks it:
// row counts per table, foreign keys, the guards install over the copied rows, and the catalog
// rebuilds. Prints counts and problems only, never row contents. Writes nothing to the source.
//
// Dry run (default): the source is the full repo migration chain in PGlite (no production data).
//   PGLITE_MODULE_URL=file://…/pglite/dist/index.js node ops/d1-content/copy-rehearsal.js
// Real source (read-only; owner decision): a Postgres URL and node-postgres installed in a temp folder.
//   DATABASE_URL=postgres://… PG_MODULE_URL=file://…/pg/lib/index.js node ops/d1-content/copy-rehearsal.js [--out file.sqlite]
// Use a read-only database role for DATABASE_URL. --out keeps the local copy (it then holds the
// copied data: keep it out of the repository and delete it after use).
import { createD1 } from '../../tests/helpers/d1-sqlite.js';
import { copyTable } from '../../tests/helpers/pg-to-d1-copy.js';
import { catalogLoadStatements, runStatements, readCatalog } from '../../src/adapters/d1-catalog.js';

// Owner decision 2026-11-27 21:15 IST (ADR-177): the MedMCQA staging tables are dropped at cutover, not moved.
const DROPPED_AT_CUTOVER = new Set(['dataset_question_staging', 'dataset_question_concept_matches']);
const outIndex = process.argv.indexOf('--out');
const out = outIndex > 0 ? process.argv[outIndex + 1] : null;

async function source() {
  if (process.env.DATABASE_URL) {
    const { default: pgModule } = await import(process.env.PG_MODULE_URL || 'pg');
    const client = new pgModule.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    await client.query('set default_transaction_read_only = on');
    return { db: client, kind: 'postgres', close: () => client.end() };
  }
  const { migratedPg } = await import('../../tests/helpers/pg-migration-chain.js');
  const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
  return { db: await migratedPg(PGlite), kind: 'dry-run (repo migration chain)', close: async () => {} };
}

const { db: pg, kind, close } = await source();
const d1 = createD1({ guards: false });
d1.raw.exec('PRAGMA foreign_keys = OFF;');
const pgTables = new Set((await pg.query("select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'")).rows.map((r) => r.table_name));
const d1Tables = new Set(d1.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name));
const report = { source: kind, tables: {}, problems: [], pgOnly: [], d1Only: [] };

// The catalog: study_catalog's jsonb body becomes the catalog_* rows.
if (pgTables.has('study_catalog')) {
  const row = (await pg.query("select body, version, to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') updated_at from public.study_catalog where id = 1")).rows[0];
  if (row) {
    try { await runStatements(d1, catalogLoadStatements(row.body, { version: Number(row.version), updatedAt: row.updated_at })); report.tables.study_catalog = { source: 1, copied: 'catalog_* rows' }; }
    catch (e) { report.problems.push(`study_catalog: ${e.message}`); }
  }
}
for (const t of [...pgTables].sort()) {
  if (t === 'study_catalog') continue;
  if (!d1Tables.has(t)) { report.pgOnly.push(t); if (!DROPPED_AT_CUTOVER.has(t)) report.problems.push(`${t}: in Postgres but not in the D1 schema`); continue; }
  const sourceCount = Number((await pg.query(`select count(*)::integer n from public."${t}"`)).rows[0].n);
  try {
    await copyTable(pg, d1, t);
    const copied = d1.raw.prepare(`SELECT count(*) AS n FROM "${t}"`).get().n;
    report.tables[t] = { source: sourceCount, copied };
    if (copied !== sourceCount) report.problems.push(`${t}: ${sourceCount} rows in the source, ${copied} copied`);
  } catch (e) { report.problems.push(`${t}: ${String(e.message).slice(0, 200)}`); }
}
for (const t of d1Tables) if (!pgTables.has(t) && !t.startsWith('catalog_') && !t.startsWith('mlos_')) report.d1Only.push(t);
for (const v of d1.raw.prepare('PRAGMA foreign_key_check').all()) report.problems.push(`foreign key: ${v.table} row ${v.rowid} → ${v.parent}`);
d1.raw.exec('PRAGMA foreign_keys = ON;');
try { d1.applyGuards(); } catch (e) { report.problems.push(`guards: ${e.message}`); }
try { await readCatalog(d1); } catch (e) { report.problems.push(`catalog rebuild: ${e.message}`); }
report.tableCount = Object.keys(report.tables).length;
report.rowCount = Object.values(report.tables).reduce((s, x) => s + (typeof x.copied === 'number' ? x.copied : 0), 0);
if (out) { d1.raw.exec(`VACUUM INTO '${out.replaceAll("'", "''")}'`); report.writtenTo = out; }
await close();
console.log(JSON.stringify(report, null, 1));
if (report.problems.length) process.exitCode = 1;
