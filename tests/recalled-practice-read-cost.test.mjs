import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readRecalledDraftPractice } from '../src/adapters/d1-recalled-release.js';

const C = 'C-00000000-0000-4000-8000-000000000001';
const U = 'C-00000000-0000-4000-8000-000000000002';
const IMG = 'assets/IMG-000000000001.png';
const id = n => 'UPYQ-' + n.toString(16).padStart(6, '0');
const primary = (conceptId = C, fit = 'exact') => ({ conceptId, role:'primary', fit });
const doc = (n, over = {}) => ({
  format:'mlos-recalled-question-v1', id:id(n), subject:'Fictional', label:'Recalled fictional fixture',
  recalledIn:[{exam:'Fictional', years:[2020]}], stem:'Synthetic fixture', options:[{id:'a',text:'A'},{id:'b',text:'B'}],
  answerKey:'a', explanation:'Synthetic explanation', questionImages:[], explanationImages:[],
  completeness:'complete', concepts:[primary()], ...over
});

// Local SQLite only. Mirror the relevant production keys and window-view shape;
// instrument evaluation of the expensive view rather than equating SQLite cost with billed D1 rows.
function fixture() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE content_recalled_question_drafts(question_id TEXT PRIMARY KEY,subject TEXT NOT NULL,document TEXT NOT NULL,practice_eligible INTEGER NOT NULL);
    CREATE INDEX draft_subject ON content_recalled_question_drafts(subject,practice_eligible);
    CREATE TABLE content_recalled_question_concepts(question_id TEXT,concept_id TEXT,role TEXT,fit TEXT,PRIMARY KEY(question_id,concept_id));
    CREATE INDEX link_concept ON content_recalled_question_concepts(concept_id,role);
    CREATE TABLE content_concept_identity_names(concept_id TEXT,name_norm TEXT,PRIMARY KEY(concept_id,name_norm));
    CREATE TABLE content_recalled_question_images(asset_path TEXT PRIMARY KEY);
    CREATE TABLE content_concept_acceptances(concept_id TEXT PRIMARY KEY,accepted_document TEXT,accepted_identity_digest TEXT);
    CREATE TABLE content_concept_identity_revisions(concept_id TEXT,revision INTEGER,revised_document TEXT,revised_identity_digest TEXT,PRIMARY KEY(concept_id,revision));
    CREATE VIEW content_concept_current_identities AS
      SELECT concept_id, accepted_document, identity_digest, identity_revision FROM (
        SELECT concept_id, counted_document(accepted_document) AS accepted_document, identity_digest, identity_revision,
          row_number() OVER (PARTITION BY concept_id ORDER BY identity_revision DESC) AS rn
        FROM (
          SELECT concept_id,accepted_document,accepted_identity_digest AS identity_digest,1 AS identity_revision FROM content_concept_acceptances
          UNION ALL SELECT concept_id,revised_document,revised_identity_digest,revision FROM content_concept_identity_revisions
        )
      ) WHERE rn=1;
  `);
  let viewCalls = 0;
  raw.function('counted_document', value => { viewCalls++; return value; });
  raw.prepare('INSERT INTO content_concept_identity_names VALUES(?,?)').run(C,'fictional');
  raw.prepare('INSERT INTO content_concept_acceptances VALUES(?,?,?)').run(C,'{"label":"Original"}','d');
  raw.prepare('INSERT INTO content_concept_identity_revisions VALUES(?,?,?,?)').run(C,2,'{"label":"Current label"}','e');
  const put = (n, body, eligible, links=body.concepts??[]) => {
    raw.prepare('INSERT INTO content_recalled_question_drafts VALUES(?,?,?,?)').run(id(n),'Fictional',JSON.stringify(body),eligible);
    for(const l of links) raw.prepare('INSERT INTO content_recalled_question_concepts VALUES(?,?,?,?)').run(id(n),l.conceptId,l.role,l.fit);
  };
  const sql = [];
  const db = { prepare(query) {
    return {bind(...params) {
      sql.push({query,params});
      return {all:async()=>({results:raw.prepare(query).all(...params)}),first:async()=>raw.prepare(query).get(...params)??null};
    }};
  }};
  return {raw,db,put,sql,viewCalls:()=>viewCalls};
}

function mixedFixture() {
  const f = fixture();
  f.put(1,doc(1),1);
  f.put(2,doc(2,{completeness:'recovered_held'}),0);
  f.put(3,doc(3,{concepts:[]}),1);
  f.put(4,doc(4,{concepts:[primary(U)]}),1);
  f.put(5,doc(5),1,[primary(C,'none')]);
  f.put(6,doc(6,{questionImages:[IMG]}),1);
  f.put(7,doc(7,{explanationImages:['assets/IMG-000000000002.png']}),1);
  f.put(8,doc(8,{answerKey:'z'}),0);
  f.put(9,doc(9,{completeness:'recovered_held'}),1);
  f.put(10,doc(10,{id:id(99)}),1);
  f.put(11,doc(11,{concepts:[],completeness:'recovered_held'}),0);
  f.raw.prepare('INSERT INTO content_recalled_question_images VALUES(?)').run(IMG);
  return f;
}
const expected = [null,'not_practice_eligible','primary_concept_missing','draft_concept_unknown','draft_link_mismatch','practice_media_not_rendered','images_pending','invalid_stored_draft','not_practice_eligible','invalid_stored_draft','not_practice_eligible'];
test('held, malformed, orphan links, media and stale eligible flags preserve exact list/detail holds and labels', async()=> {
  const f=mixedFixture(), initial=f.raw.prepare('SELECT total_changes() n').get().n;
  const list=await readRecalledDraftPractice(f.db,{subject:'Fictional'});
  assert.deepEqual(list.map(x=>x.practiceHoldReason),expected);
  assert.deepEqual(list.map(x=>x.eligible),expected.map(x=>x===null));
  assert.equal(list[1].concept,'Current label');
  assert.equal(list[10].concept,null);
  for(let n=1;n<=11;n++){
    const q=await readRecalledDraftPractice(f.db,{id:id(n)});
    assert.equal(q.practiceHoldReason,list[n-1].practiceHoldReason);
    assert.equal(q.row.concept,list[n-1].concept);
  }
  assert.deepEqual(await readRecalledDraftPractice(f.db),[{subject:'Fictional',total:11,eligible:1}]);
  assert.equal(f.raw.prepare('SELECT total_changes() n').get().n,initial);
  f.raw.close();
});

test('3,511 mixed rows: exact count across pages, 800 cap, no current-identity view in count query',async()=>{
  const f=mixedFixture();
  f.raw.exec('BEGIN');
  for(let n=12;n<=3511;n++)f.put(n,doc(n,{concepts:[],completeness:'recovered_held'}),0);
  f.raw.exec('COMMIT');
  const initial=f.raw.prepare('SELECT total_changes() n').get().n;
  assert.deepEqual(await readRecalledDraftPractice(f.db),[{subject:'Fictional',total:3511,eligible:1}]);
  assert.equal(f.viewCalls(),0);
  assert.equal(f.sql.filter(x=>x.query.includes('ORDER BY d.question_id LIMIT 250')).length,15);
  assert.ok(f.sql.every(x=>!x.query.includes('content_concept_current_identities')));
  assert.ok(f.sql.filter(x=>x.query.includes('LIMIT 250')).every(x=>x.query.includes('CASE WHEN d.practice_eligible=1')));
  const list=await readRecalledDraftPractice(f.db,{subject:'Fictional'});
  assert.equal(list.length,800);
  assert.equal(list.filter(x=>x.eligible).length,1);
  assert.equal(f.raw.prepare('SELECT total_changes() n').get().n,initial);
  f.raw.close();
});

test('held-only subjects without primary links never evaluate current-identity view',async()=>{
  const f=fixture();
  for(let n=1;n<=300;n++)f.put(n,doc(n,{concepts:[],completeness:'recovered_held'}),0);
  assert.deepEqual(await readRecalledDraftPractice(f.db),[{subject:'Fictional',total:300,eligible:0}]);
  const list=await readRecalledDraftPractice(f.db,{subject:'Fictional'});
  assert.equal(list.length,300);
  assert.ok(list.every(x=>x.concept===null&&x.eligible===false));
  assert.equal(f.viewCalls(),0);
  f.raw.close();
});

test('empty and multi-subject inventories preserve sorted exact counts including all-held subjects',async()=>{
  const f=fixture();
  assert.deepEqual(await readRecalledDraftPractice(f.db),[]);
  f.put(1,doc(1),1);
  f.put(2,doc(2,{concepts:[],completeness:'recovered_held'}),0);
  f.raw.prepare('UPDATE content_recalled_question_drafts SET subject=?, document=json_set(document,\'$.subject\',?) WHERE question_id=?').run('Zeta','Zeta',id(1));
  f.raw.prepare('UPDATE content_recalled_question_drafts SET subject=?, document=json_set(document,\'$.subject\',?) WHERE question_id=?').run('Alpha','Alpha',id(2));
  assert.deepEqual(await readRecalledDraftPractice(f.db),[{subject:'Alpha',total:1,eligible:0},{subject:'Zeta',total:1,eligible:1}]);
  assert.deepEqual(await readRecalledDraftPractice(f.db,{subject:'Missing'}),[]);
  assert.equal(await readRecalledDraftPractice(f.db,{id:id(99)}),null);
  assert.ok(f.sql.every(x=>x.query.startsWith('SELECT ')));
  f.raw.close();
});
