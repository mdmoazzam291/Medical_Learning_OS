// Offline validation of a D1 SQL export. No row contents or SQL errors reach logs.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

export const HELD_TABLES = [
  'recalled_held_review_assignments',
  'recalled_held_review_answers',
  'recalled_held_review_verdicts',
  'recalled_held_review_withdrawals',
];
export const MIN_TABLES = 86;
const indexes = [
  ['content_recalled_question_drafts_subject_id', 'content_recalled_question_drafts'],
  ['recalled_held_review_assignment_reviewer', HELD_TABLES[0]],
  ['recalled_held_review_assignment_question', HELD_TABLES[0]],
];
const required = [
  ...HELD_TABLES.map(name => ({ type: 'table', name, tbl_name: name })),
  ...indexes.map(([name, tbl_name]) => ({ type: 'index', name, tbl_name })),
  ...HELD_TABLES.flatMap(tbl_name => ['update', 'delete'].map(action => ({
    type: 'trigger', name: tbl_name + '_no_' + action, tbl_name,
  }))),
];
const normalize = sql => sql.replace(/\s+/g, ' ').trim().replace(/;$/, '');
const sha256 = value => createHash('sha256').update(value).digest('hex');
const quoted = name => '"' + name.replaceAll('"', '""') + '"';

export function verifyRestore(sql, migrationSql, gitSha, laterMigrations = []) {
  if (!/^[0-9a-f]{40}$/.test(gitSha)) throw Error('invalid_source_commit');
  const expected = new DatabaseSync(':memory:');
  let restored;
  try {
    // Reconstruct the exact expected objects from the checked-in migration (no real content).
    expected.exec('CREATE TABLE content_recalled_question_drafts(question_id TEXT PRIMARY KEY, subject TEXT); CREATE TABLE recalled_reviewers(user_id TEXT PRIMARY KEY);');
    expected.exec('CREATE TABLE content_library_imports(import_id TEXT PRIMARY KEY,status TEXT); CREATE TABLE catalog_questions(question_id TEXT PRIMARY KEY);');
    expected.exec(migrationSql);
    const allowed = ['0026_original_draft_reviews.sql','0027_private_question_revisions.sql','0028_private_media_revisions.sql','docs/proposals/v3-4/private-owner-decisions.sql','docs/proposals/restore/access.sql'];
    const v4Hashes=['1b627a84253c854eee613538b97153107ea299dc4c7c9d2926ff0ef3811414e3','9611947bea509fe37d04c41125c693f2072c8958c198dabe0dc154287d1e8225'];
    if (!Array.isArray(laterMigrations) || ![0,2,3,5].includes(laterMigrations.length) || laterMigrations.some((x,i)=>x.name!==allowed[i] || typeof x.sql!=='string' || !x.sql.trim() || (i>=3&&sha256(x.sql)!==v4Hashes[i-3]))) throw Error('invalid_migration_contract');
    for (const m of laterMigrations) expected.exec(m.sql);
    // Every explicit schema object produced by the pinned migrations must match.
    // Baseline parent stubs are not themselves part of this review-ledger contract.
    const parentNames = new Set(['content_recalled_question_drafts','recalled_reviewers','content_library_imports','catalog_questions']);
    const requiredObjects = laterMigrations.length ? expected.prepare("SELECT type,name,tbl_name FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY name").all().filter(x=>!parentNames.has(x.name)) : required;

    restored = new DatabaseSync(':memory:');
    // SQL export ordering may not be dependency-ordered. Validate all FKs explicitly
    // after importing, before reporting success. No application or production mutation.
    restored.exec('PRAGMA foreign_keys=OFF;');
    try { restored.exec(sql); } catch { throw Error('sql_restore_failed'); }
    restored.exec('PRAGMA foreign_keys=ON;');
    if (restored.prepare('PRAGMA foreign_keys').get().foreign_keys !== 1) throw Error('foreign_keys_not_enabled');
    const integrity = restored.prepare('PRAGMA integrity_check').all();
    if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') throw Error('integrity_check_failed');
    if (restored.prepare('PRAGMA foreign_key_check').get()) throw Error('foreign_key_check_failed');
    const lookup = db => db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name=?');
    const check = lookup(restored), template = lookup(expected);
    for (const item of requiredObjects) {
      const actual = check.get(item.name), canonical = template.get(item.name);
      if (!actual || !canonical || actual.type !== item.type || actual.tbl_name !== item.tbl_name) throw Error('required_schema_object_missing_or_wrong_type:' + item.name);
      if (normalize(actual.sql) !== normalize(canonical.sql)) throw Error('required_schema_definition_mismatch:' + item.name);
    }
    const names = restored.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all().map(row => row.name);
    if (names.length < MIN_TABLES) throw Error('too_few_tables');
    const rows = names.reduce((sum, name) => sum + Number(restored.prepare('SELECT count(*) AS n FROM ' + quoted(name)).get().n), 0);
    return { contract: 'd1-restore-check-v2', sourceCommit: gitSha, migration: '0025_held_draft_reviews.sql',
      migrationSha256: sha256(migrationSql), tables: names.length, rows,
      schemaMigrations: [{name:'0025_held_draft_reviews.sql',sha256:sha256(migrationSql)},...laterMigrations.map(x=>({name:x.name,sha256:sha256(x.sql)}))],
      requiredSchemaObjects: requiredObjects.map(x => x.name), integrity: 'ok', foreignKeyViolations: 0 };
  } finally { expected.close(); restored?.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [sqlPath, migrationPath, gitSha] = process.argv.slice(2);
    const root = dirname(migrationPath);
    const names = ['0026_original_draft_reviews.sql','0027_private_question_revisions.sql'];
    // The deployed main must contain the exact 0026/0027 files. Once 0028
    // reaches main it too is required, rather than silently accepting an older dump.
    if (existsSync(join(root,'0028_private_media_revisions.sql'))) names.push('0028_private_media_revisions.sql');
    const later = names.map(name=>({name,sql:readFileSync(join(root,name),'utf8')}));
    // V4 ledgers were applied as separately authorized SQL, not numbered migrations.
    // Main now requires both exact installed definitions; do not execute them against production.
    for(const name of ['docs/proposals/v3-4/private-owner-decisions.sql','docs/proposals/restore/access.sql'])later.push({name,sql:readFileSync(join(root,'../..',name),'utf8')});
    console.log(JSON.stringify(verifyRestore(readFileSync(sqlPath, 'utf8'), readFileSync(migrationPath, 'utf8'), gitSha,later)));
  } catch (error) {
    // Only our fixed codes and static schema-object names are safe to print.
    const code = String(error?.message || '');
    const safe = /^(invalid_source_commit|invalid_migration_contract|sql_restore_failed|foreign_keys_not_enabled|integrity_check_failed|foreign_key_check_failed|too_few_tables|(?:required_schema_object_missing_or_wrong_type|required_schema_definition_mismatch):(?:recalled_held_review_[a-z_]+|content_recalled_question_drafts_subject_id|original_draft_review_[a-z_]+|content_private_[a-z_]+|content_credit_[a-z_]+|content_question_credit_[a-z_]+|private_revision_[a-z_]+|private_media_[a-z_]+|private_owner_decisions|decision_[a-z_]+|private_review_access(?:_head)?|access_[a-z_]+|effective_(?:held_withdrawals|original_events)))$/.test(code);
    console.error('D1 restore verification failed: ' + (safe ? code : 'unexpected_error'));
    process.exitCode = 1;
  }
}
