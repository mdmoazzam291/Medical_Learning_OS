import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyRestore } from '../ops/r2-backups/verify-d1-restore.mjs';
const migration = readFileSync(new URL('../cloudflare/d1-content/0025_held_draft_reviews.sql', import.meta.url), 'utf8');
const commit = 'a'.repeat(40);
const parents = 'CREATE TABLE content_recalled_question_drafts(question_id TEXT PRIMARY KEY, subject TEXT); CREATE TABLE recalled_reviewers(user_id TEXT PRIMARY KEY);';
const filler = Array.from({length: 86}, (_, i) => 'CREATE TABLE fixture_' + i + '(id INTEGER);').join('\n');
const clean = parents + '\n' + filler + '\n' + migration;
test('backup validation checks all 15 held-review objects and preserves aggregate receipt', () => {
  const result = verifyRestore(clean, migration, commit);
  assert.equal(result.requiredSchemaObjects.length, 15);
  assert.equal(result.tables, 92);
  assert.equal(result.rows, 0);
  assert.equal(result.foreignKeyViolations, 0);
  assert.equal(result.integrity, 'ok');
  assert.equal(result.sourceCommit, commit);
  assert.match(result.migrationSha256, /^[a-f0-9]{64}$/);
});
test('rejects a missing trigger despite passing old minimum-table threshold', () => {
  assert.throws(() => verifyRestore(clean + '\nDROP TRIGGER recalled_held_review_answers_no_delete;', migration, commit), /required_schema_object_missing_or_wrong_type/);
});
test('rejects a same-name but weakened trigger', () => {
  assert.throws(() => verifyRestore(clean + '\nDROP TRIGGER recalled_held_review_answers_no_delete; CREATE TRIGGER recalled_held_review_answers_no_delete BEFORE DELETE ON recalled_held_review_answers BEGIN SELECT 1; END;', migration, commit), /required_schema_definition_mismatch/);
});
test('rejects foreign-key violations even after offline replay', () => {
  assert.throws(() => verifyRestore(clean + "\nINSERT INTO recalled_held_review_answers(assignment_id,option_id,confidence,answered_at) VALUES(1,'a',2,'fictional');", migration, commit), /foreign_key_check_failed/);
});
test('rejects missing migration despite passing old table threshold', () => {
  assert.throws(() => verifyRestore(parents + filler, migration, commit), /required_schema_object_missing_or_wrong_type/);
});
test('rejects malformed SQL and invalid commit', () => {
  assert.throws(() => verifyRestore('NOT SQL', migration, commit), /sql_restore_failed/);
  assert.throws(() => verifyRestore(clean,migration,'main'), /invalid_source_commit/);
});
test('valid populated ledger replay reports counts, never question or reviewer contents', () => {
  const sql = clean + `
INSERT INTO content_recalled_question_drafts VALUES ('fictional-draft','fictional-subject');
INSERT INTO recalled_reviewers VALUES ('fictional-reviewer');
INSERT INTO recalled_held_review_assignments(id,question_id,reviewer_id,snapshot,media,digest,assigned_by,assigned_at,due_at)
VALUES (1,'fictional-draft','fictional-reviewer','{}','[]','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','fictional-owner','fictional-time','fictional-time');
INSERT INTO recalled_held_review_answers VALUES (1,'a',2,NULL,'fictional-time');
INSERT INTO recalled_held_review_verdicts VALUES (1,'no_concern','fictional-note',NULL,'fictional-time');
INSERT INTO recalled_held_review_withdrawals VALUES (1,'fictional-owner','fictional-reason','fictional-time');
`;
  const receipt = verifyRestore(sql,migration,commit);
  assert.equal(receipt.rows,6);
  assert.doesNotMatch(JSON.stringify(receipt),/fictional-(draft|reviewer|owner|note|reason)/);
});

// Regression from production backup #38: 0027 legitimately adds revision_digest.
const extraParents = 'CREATE TABLE content_library_imports(import_id TEXT PRIMARY KEY,status TEXT); CREATE TABLE catalog_questions(question_id TEXT PRIMARY KEY);';
const later = ['0026_original_draft_reviews.sql','0027_private_question_revisions.sql'].map(name=>({name,sql:readFileSync(new URL('../cloudflare/d1-content/'+name,import.meta.url),'utf8')}));
const revised = clean+'\n'+extraParents+'\n'+later.map(x=>x.sql).join('\n');
test('0027 actual schema with exact revised held assignment and all private guards restores',()=>{
  const receipt=verifyRestore(revised,migration,commit,later);
  assert.equal(receipt.requiredSchemaObjects.length,39);
  assert.equal(receipt.schemaMigrations.length,3);
  assert.equal(receipt.integrity,'ok');
});
test('rejects stale pre-0027 and weakened revision guards even with the new schema contract',()=>{
  assert.throws(()=>verifyRestore(clean+'\n'+extraParents,migration,commit,later),/required_schema_definition_mismatch|required_schema_object_missing_or_wrong_type/);
  assert.throws(()=>verifyRestore(revised+'\nDROP TRIGGER private_revision_catalog_hold;',migration,commit,later),/required_schema_object_missing_or_wrong_type/);
  assert.throws(()=>verifyRestore(revised+'\nDROP TRIGGER private_revision_catalog_hold; CREATE TRIGGER private_revision_catalog_hold BEFORE INSERT ON catalog_questions BEGIN SELECT 1; END;',migration,commit,later),/required_schema_definition_mismatch/);
});
