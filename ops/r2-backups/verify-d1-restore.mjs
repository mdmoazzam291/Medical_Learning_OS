// Offline validation of a D1 SQL export. No row contents or SQL errors reach logs.
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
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

export function verifyRestore(sql, migrationSql, gitSha) {
  if (!/^[0-9a-f]{40}$/.test(gitSha)) throw Error('invalid_source_commit');
  const expected = new DatabaseSync(':memory:');
  let restored;
  try {
    // Reconstruct the exact expected objects from the checked-in migration (no real content).
    expected.exec('CREATE TABLE content_recalled_question_drafts(question_id TEXT PRIMARY KEY, subject TEXT); CREATE TABLE recalled_reviewers(user_id TEXT PRIMARY KEY);');
    expected.exec(migrationSql);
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
    for (const item of required) {
      const actual = check.get(item.name), canonical = template.get(item.name);
      if (!actual || !canonical || actual.type !== item.type || actual.tbl_name !== item.tbl_name) throw Error('required_schema_object_missing_or_wrong_type:' + item.name);
      if (normalize(actual.sql) !== normalize(canonical.sql)) throw Error('required_schema_definition_mismatch:' + item.name);
    }
    const names = restored.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all().map(row => row.name);
    if (names.length < MIN_TABLES) throw Error('too_few_tables');
    const rows = names.reduce((sum, name) => sum + Number(restored.prepare('SELECT count(*) AS n FROM ' + quoted(name)).get().n), 0);
    return { contract: 'd1-restore-check-v2', sourceCommit: gitSha, migration: '0025_held_draft_reviews.sql',
      migrationSha256: sha256(migrationSql), tables: names.length, rows,
      requiredSchemaObjects: required.map(x => x.name), integrity: 'ok', foreignKeyViolations: 0 };
  } finally { expected.close(); restored?.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [sqlPath, migrationPath, gitSha] = process.argv.slice(2);
    console.log(JSON.stringify(verifyRestore(readFileSync(sqlPath, 'utf8'), readFileSync(migrationPath, 'utf8'), gitSha)));
  } catch (error) {
    // Only our fixed codes and static schema-object names are safe to print.
    const code = String(error?.message || '');
    const safe = /^(invalid_source_commit|sql_restore_failed|foreign_keys_not_enabled|integrity_check_failed|foreign_key_check_failed|too_few_tables|(?:required_schema_object_missing_or_wrong_type|required_schema_definition_mismatch):(?:recalled_held_review_[a-z_]+|content_recalled_question_drafts_subject_id))$/.test(code);
    console.error('D1 restore verification failed: ' + (safe ? code : 'unexpected_error'));
    process.exitCode = 1;
  }
}
