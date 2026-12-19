import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createD1 } from './helpers/d1-sqlite.js';
import { SUBJECT_INDEX } from '../src/domain/subject-index.js';
import { recordAttempt, startSession } from '../src/adapters/d1-study.js';
const migration = readFileSync(new URL('../cloudflare/d1-content/0023_stage1_foundation.sql', import.meta.url), 'utf8');
const learner = '00000000-0000-4000-8000-000000000042';
const session = '00000000-0000-4000-8000-000000000043';
const eventId = '00000000-0000-4000-8000-000000000044';
const when = new Date('2026-01-01T00:00:00Z');
function apply(db, sql = migration) {
  db.exec('BEGIN IMMEDIATE');
  try { db.exec(sql); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
}
function open(t, migrate = true) {
  const db = createD1();
  t.after(() => db.raw.close());
  db.raw.exec(`
    INSERT INTO content_admin_account(singleton,admin_user_id,bootstrap_source) VALUES(1,'reviewer','Fictional test');
    INSERT INTO catalog_concepts(concept_id,position,label) VALUES('c',1,'Fictional concept');
    INSERT INTO catalog_questions(question_version_id,position,question_id,version,author_id,change_reason,stem,options,answer_option_id,explanation,provenance,status)
    VALUES('q@1',1,'q',1,'author','Fictional','Opaque','[{"optionId":"a"},{"optionId":"b"}]','a','Opaque','{"kind":"original"}','in_review');
    INSERT INTO catalog_question_concepts VALUES('q@1',0,'c','primary');
    INSERT INTO catalog_sources VALUES('s',0,'Fictional source',NULL,'1','owned','Fictional fixture');
    INSERT INTO catalog_question_sources VALUES('q@1',0,'s');
  `);
  for (const kind of ['medical', 'references', 'rights']) {
    db.raw.prepare(`INSERT INTO content_review_events(question_version_id,review_kind,reviewer_id,decision,notes,target_sha256,target_type,target_id)
      VALUES('q@1',?,'reviewer','approved','Fictional fixture',?,'question_version','q@1')`).run(kind, 'a'.repeat(64));
  }
  db.raw.exec("UPDATE catalog_questions SET status='published',published_at='2026-01-01' WHERE question_version_id='q@1'");
  if (migrate) apply(db.raw);
  return db;
}
const ref = (db, id = 'r', subject = 'physiology', root = 1) =>
  db.prepare('INSERT INTO s1_reference VALUES(?,?,?,?,?,?,?)').run(id, 'synthetic-edition', id, 'X0', subject, 'opaque-source', root);
const link = (db, { id = 'l', revision = 1, r = 'r', task = 'mechanism', context = '[]', channel = 'mcq', basis = 'named', aspect = 'mechanism', concept = 'c' } = {}) =>
  db.prepare('INSERT INTO s1_link VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id, revision, r, concept, aspect, task, context, channel, basis, 'author', 'Fictional link');
const publish = (db, l = 'l', gen = 1, rev = 1, action = 'publish', actor = 'reviewer') =>
  db.prepare('INSERT INTO s1_link_event VALUES(?,?,?,?,?,?,?)').run(l, gen, rev, action, actor, 'Fictional attestation', when.toISOString());
const binding = (db, rev = 1, l = 'l', lv = 1) =>
  db.prepare(`INSERT INTO s1_binding SELECT question_version_id,?,?,?,answer_option_id,'single-option-v1',json_array(stem,json(options),answer_option_id),'author'
    FROM catalog_questions WHERE question_version_id='q@1'`).run(rev, l, lv);
const mapEvent = (db, gen = 1, rev = 1, action = 'publish') =>
  db.prepare("INSERT INTO s1_binding_event VALUES('q@1',?,?,?,?,?,?)").run(gen, rev, action, 'reviewer', 'Fictional binding review', when.toISOString());
const change = (db, id, op, from, to) =>
  db.prepare('INSERT INTO s1_reference_change VALUES(?,?,?,?,?,?)').run(id, op, JSON.stringify(from), JSON.stringify(to), 'reviewer', 'Fictional transition');
const complete = db => { ref(db); link(db); publish(db); binding(db); mapEvent(db); };
const count = (db, table) => db.prepare(`SELECT count(*) n FROM ${table}`).get().n;

test('fresh installation on the full checked-in D1 chain, including repository subject vocabulary', t => {
  const { raw: db } = open(t);
  SUBJECT_INDEX.forEach(({ id }) => ref(db, id, id));
  assert.equal(count(db, 's1_reference'), 19);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});
test('populated upgrade: actual legacy writer and receipt replay work before and after', async t => {
  const db = open(t, false);
  await startSession(db, { learner, id: session, ids: ['q@1'], started: when });
  const event = { eventId, type: 'question.answered', schemaVersion: 1, learnerId: learner, conceptId: 'c', questionVersionId: 'q@1', correct: true, occurredAt: when.toISOString() };
  const input = { learner, session, requestKey: 'fixture-answer', position: 0, option: 'a', event, receipt: { event, selectedOptionId: 'a', catalogVersion: String(db.raw.prepare('SELECT version FROM catalog_meta WHERE id=1').get().version) }, now: when };
  const first = await recordAttempt(db, input);
  assert.ok(first.receipt, JSON.stringify(first));
  const before = db.raw.prepare('SELECT * FROM study_attempts').all();
  assert.equal(before.length, 1);
  apply(db.raw);
  assert.deepEqual(await recordAttempt(db, input), first);
  assert.deepEqual(db.raw.prepare('SELECT * FROM study_attempts').all(), before);
});
test('interrupted DDL rolls back, reruns once, and duplicate application preserves rows', t => {
  const { raw: db } = open(t, false);
  assert.throws(() => apply(db, migration.slice(0, migration.indexOf('CREATE TABLE s1_link')) + 'INVALID STATEMENT;'));
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 's1_%'").get().n, 0);
  apply(db);
  complete(db);
  assert.throws(() => apply(db));
  assert.equal(count(db, 's1_active_binding'), 1);
});
test('shared cross-subject task, multiple exact demands, and no duplicate within one appearance', t => {
  const { raw: db } = open(t);
  ref(db); link(db); publish(db);
  ref(db, 'r2', 'pathology'); link(db, { id: 'other-subject', r: 'r2' }); publish(db, 'other-subject');
  link(db, { id: 'other-task', task: 'different' }); publish(db, 'other-task');
  const row = db.prepare('SELECT count(*) placements,count(DISTINCT task_id) tasks FROM s1_eligible_task').get();
  assert.equal(row.placements, 3); assert.equal(row.tasks, 2);
  link(db, { id: 'duplicate' }); assert.throws(() => publish(db, 'duplicate'));
});
test('missing refs, invalid context, AI actor, and implied or observed links cannot bind', t => {
  const { raw: db } = open(t);
  assert.throws(() => link(db));
  ref(db);
  assert.throws(() => link(db, { concept: 'missing' }));
  for (const context of ['["z","a"]', '["a","a"]', '[null]', '["unknown"]', '["a", "b"]']) assert.throws(() => link(db, { context }));
  link(db, { basis: 'implied' });
  assert.throws(() => publish(db, 'l', 1, 1, 'publish', 'ai'));
  publish(db); binding(db); assert.throws(() => mapEvent(db));
  link(db, { id: 'observed', channel: 'observed' }); publish(db, 'observed');
  binding(db, 2, 'observed'); assert.throws(() => mapEvent(db, 1, 2));
});
test('same-version material and revoked stock review invalidate structural binding', t => {
  const { raw: db } = open(t);
  complete(db);
  db.exec("UPDATE catalog_questions SET stem='Another fictional item' WHERE question_version_id='q@1'");
  assert.equal(count(db, 's1_active_binding'), 0);
  db.exec("UPDATE catalog_questions SET stem='Opaque' WHERE question_version_id='q@1'; DELETE FROM content_review_events WHERE review_kind='medical'");
  assert.equal(count(db, 's1_active_binding'), 0);
});
test('stale generation and withdrawal cannot replace or revive an old task binding', t => {
  const { raw: db } = open(t);
  complete(db); binding(db, 2);
  assert.throws(() => mapEvent(db, 1, 2));
  assert.equal(db.prepare('SELECT revision FROM s1_active_binding').get().revision, 1);
  mapEvent(db, 2, 2); mapEvent(db, 3, 2, 'withdraw');
  assert.throws(() => mapEvent(db, 4, 1));
  assert.equal(count(db, 's1_active_binding'), 0);
  binding(db, 3); mapEvent(db, 4, 3);
  assert.equal(db.prepare('SELECT revision FROM s1_active_binding').get().revision, 3);
});
test('changing a placement hides the binding without reassigning historical provenance', t => {
  const { raw: db } = open(t);
  complete(db); link(db, { revision: 2, task: 'different' }); publish(db, 'l', 2, 2);
  assert.equal(count(db, 's1_active_binding'), 0);
  assert.equal(db.prepare('SELECT link_revision FROM s1_binding').get().link_revision, 1);
});
test('split, merge, withdraw and their indexed memberships are transactional', t => {
  const { raw: db } = open(t);
  complete(db);
  for (const id of ['r2', 'r3', 'r4']) ref(db, id, 'physiology', 0);
  assert.throws(() => change(db, 'x', 'split', ['r'], ['r2', 'missing']));
  db.exec('BEGIN IMMEDIATE'); change(db, 'x', 'split', ['r'], ['r2', 'r3']);
  assert.equal(count(db, 's1_reference_member'), 3); db.exec('ROLLBACK');
  assert.equal(count(db, 's1_active_binding'), 1);
  change(db, 'x', 'split', ['r'], ['r2', 'r3']);
  assert.equal(count(db, 's1_active_binding'), 0);
  assert.throws(() => change(db, 'back', 'replace', ['r2'], ['r']));
  change(db, 'y', 'merge', ['r2', 'r3'], ['r4']);
  change(db, 'z', 'withdraw', ['r4'], []);
  assert.equal(count(db, 's1_active_reference'), 0);
});
test('append-only protections and point plan use indexed membership', t => {
  const { raw: db } = open(t);
  complete(db);
  assert.throws(() => db.exec('INSERT OR REPLACE INTO s1_reference SELECT * FROM s1_reference'));
  assert.throws(() => db.exec('INSERT OR REPLACE INTO s1_binding_event SELECT * FROM s1_binding_event'));
  assert.throws(() => db.exec('DELETE FROM s1_link'));
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT task_id FROM s1_active_binding WHERE question_version_id='q@1'").all().map(x => x.detail).join('\n');
  assert.match(plan, /s1_reference_member/);
  assert.doesNotMatch(plan, /SCAN m(?:\s|$)/);
});

test('context identity rejects alternate byte spellings including escaped NUL', t => {
  const { raw: db } = open(t);
  ref(db); link(db, { context: '["adult"]' }); publish(db);
  const invalid = [
    '["\\u0061\\u0064\\u0075\\u006c\\u0074"]', '["ad\\u0075lt"]', '["adult\\u0000hidden"]',
    '["adult\\\\hidden"]', '["adult\0hidden"]', '["adult"]\0',
  ];
  const accepted = invalid.filter((context, i) => {
    try { link(db, { id: 'alternate-' + i, context }); return true; } catch { return false; }
  });
  assert.deepEqual(accepted, []);
  assert.equal(count(db, 's1_active_link'), 1);
});
test('context JSON is compact and has sorted, unique, bounded ASCII tags', t => {
  const { raw: db } = open(t);
  ref(db);
  const invalid = [' []', '[ ]', '["a", "b"]', '["a","a"]', '["b","a"]', '[null]', 'null', '[true]', '[1]', '[{}]', '[[]]', '[""]', '["unknown"]', '["Adult"]', '["é"]', '["e\u0301"]', '["ａ"]'];
  for (const context of invalid) assert.throws(() => link(db, { context }), context);
  link(db, { context: '[]' });
  link(db, { id: 'tag-48', context: JSON.stringify(['a'.repeat(48)]) });
  assert.throws(() => link(db, { id: 'tag-49', context: JSON.stringify(['a'.repeat(49)]) }));
  const tags = Array.from({ length: 16 }, (_, i) => String.fromCharCode(97 + i));
  const atLimit = tags.map((c, i) => c.repeat(i < 14 ? 48 : i === 14 ? 46 : 1));
  assert.equal(JSON.stringify(atLimit).length, 768);
  link(db, { id: 'limits', context: JSON.stringify(atLimit) });
  atLimit[15] = 'pp';
  assert.equal(JSON.stringify(atLimit).length, 769);
  assert.throws(() => link(db, { id: 'over-length', context: JSON.stringify(atLimit) }));
  assert.throws(() => link(db, { id: 'over-count', context: JSON.stringify([...tags, 'q']) }));
});
test('exact concept, aspect, task code and evidence channel cannot alias', t => {
  const { raw: db } = open(t);
  ref(db);
  for (const concept of ['C', 'c ', 'c\0hidden', 'ｃ']) assert.throws(() => link(db, { concept }));
  for (const aspect of ['Mechanism', 'mechanism ', 'mechanism\0hidden']) assert.throws(() => link(db, { aspect }));
  for (const channel of ['MCQ', 'mcq ', 'mcq\0hidden']) assert.throws(() => link(db, { channel }));
  const invalid = ['Mechanism', 'mechanism ', 'unknown', 'méchanism', 'mechanism\0hidden', 'mechanism\0'];
  const accepted = invalid.filter((task, i) => {
    try { link(db, { id: 'task-alt-' + i, task }); return true; } catch { return false; }
  });
  assert.deepEqual(accepted, []);
  link(db); link(db, { id: 'skill-evidence', channel: 'observed' });
  assert.equal(db.prepare('SELECT count(DISTINCT task_id) AS n FROM s1_link').get().n, 2);
});
test('canonical contexts deduplicate across views but separate distinct demands', t => {
  const { raw: db } = open(t);
  ref(db); ref(db, 'path-r', 'pathology');
  for (const fields of [
    { id: 'phys', context: '["adult"]' },
    { id: 'path', r: 'path-r', context: '["adult"]' },
    { id: 'phys-other-context', context: '["child"]' },
    { id: 'path-other-task', r: 'path-r', task: 'investigation', context: '["adult"]' },
  ]) { link(db, fields); publish(db, fields.id); }
  link(db, { id: 'duplicate-plain', context: '["adult"]' });
  assert.throws(() => publish(db, 'duplicate-plain'), /s1_link_ineligible_or_duplicate/);
  const bySubject = db.prepare('SELECT subject_id, COUNT(DISTINCT task_id) AS n FROM s1_eligible_task GROUP BY subject_id ORDER BY subject_id').all();
  assert.deepEqual(bySubject.map(({ subject_id, n }) => [subject_id, n]), [['pathology', 2], ['physiology', 2]]);
  const union = db.prepare("SELECT COUNT(DISTINCT task_id) AS n FROM s1_eligible_task WHERE subject_id IN ('physiology','pathology')").get().n;
  const integrated = db.prepare("SELECT COUNT(DISTINCT task_id) AS n FROM s1_eligible_task WHERE concept_id='c'").get().n;
  assert.equal(union, 3); assert.equal(integrated, union);
});
