import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1-sqlite.js';
import { stageImport } from '../src/adapters/d1-library.js';
import { parsePgJson } from '../src/domain/pg-jsonb.js';
import * as review from '../src/adapters/d1-original-review.js';
const now=new Date('2027-01-01T00:00:00Z'), r='11111111-1111-4111-8111-111111111111',r2='22222222-2222-4222-8222-222222222222';
const classification={subjects:['physiology'],systems:[],organs:[],domains:[],tasks:[]};
const q=(id,origins=[])=>({questionId:id,stem:'Fictional stem '+id,options:[{optionId:'A',text:'One'},{optionId:'B',text:'Two'}],answerOptionId:'B',explanation:'Private proposed rationale',conceptLinks:[{conceptId:'fixture-concept',role:'primary'}],sourceIds:['fixture-source'],origins,classification});
const input=(id,questions=[q('ORIGINAL-fixture-1'),q('ORIGINAL-fixture-2')])=>({schemaVersion:1,importId:id,concepts:[],sources:[{sourceId:'fixture-source',title:'Fixture authority',url:null,version:'v1',evidence:'Only fictional software test'}],questions,notes:[],noteQuestionLinks:[]});
const url=s=>new URL('https://example.invalid/'+s);
async function fixture(){
 const db=createD1();
 db.raw.exec(readFileSync('cloudflare/d1-content/0026_original_draft_reviews.sql','utf8'));
 for(const user of [r,r2])db.raw.prepare('INSERT INTO recalled_reviewers(user_id,display_name,agreed_at,added_by) VALUES(?,?,?,?)').run(user,'Fictional',now.toISOString(),'test');
 const receipt=await stageImport(db,parsePgJson(JSON.stringify(input('fixture-import'))),null);
 return {db,receipt};
}
const assign=(db,digest,ids=['ORIGINAL-fixture-1'],reviewerId=r)=>review.originalAssign(db,{importId:'fixture-import',digest,ids,reviewerId,dueDays:7,confirm:true},'test-owner',now);
test('original imports are assignable independently; exact blind answers and append-only review are not release authority',async()=>{
 const {db,receipt}=await fixture();
 const batches=await review.originalOwnerBatches(db,url(''));
 assert.equal(batches.items[0].importId,'fixture-import');
 const list=await review.originalOwnerList(db,url('?importId=fixture-import'));
 assert.equal(list.items.length,2);assert.equal(list.digest,receipt.digest);
 await assert.rejects(assign(db,receipt.digest,['ORIGINAL-fixture-1','missing']));
 await assert.rejects(assign(db,receipt.digest,['ORIGINAL-fixture-1'],[r]));
 assert.equal(db.raw.prepare('SELECT count(*) n FROM original_draft_review_assignments').get().n,0);
 const a=(await assign(db,receipt.digest)).receipts[0].assignmentId;
 assert.equal((await assign(db,receipt.digest)).receipts[0].status,'unchanged');
 assert.equal((await review.originalReviewerList(db,r,url(''))).items.length,1);
 assert.equal((await review.originalReviewerList(db,r2,url(''))).items.length,0);
 await assert.rejects(review.originalReviewerDetail(db,r2,a));
 const blind=await review.originalReviewerDetail(db,r,a);
 assert.equal(blind.stem,'Fictional stem ORIGINAL-fixture-1');
 assert.ok(!('proposedKey' in blind)&&!('explanation' in blind)&&!('sources' in blind));
 await assert.rejects(review.originalVerdict(db,r,{assignmentId:a,verdict:'no_concern',note:'Fictional',evidence:null},now));
 const after=await review.originalAnswer(db,r,{assignmentId:a,optionId:'B',confidence:2,note:null},now);
 assert.equal(after.proposedKey,'B');assert.equal(after.explanation,'Private proposed rationale');
 assert.deepEqual(await review.originalAnswer(db,r,{assignmentId:a,optionId:'B',confidence:2,note:null},now),after);
 await assert.rejects(review.originalAnswer(db,r,{assignmentId:a,optionId:'A',confidence:2,note:null},now));
 await review.originalVerdict(db,r,{assignmentId:a,verdict:'concern',note:'Fictional',evidence:'Fixture'},now);
 assert.equal((await review.originalOwnerDetail(db,url('?importId=fixture-import&id=ORIGINAL-fixture-1'))).assignments[0].verdict,'concern');
 assert.throws(()=>db.raw.prepare('DELETE FROM original_draft_review_events WHERE assignment_id=?').run(a));
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
 assert.equal(db.raw.prepare('SELECT status FROM content_library_imports').get().status,'draft');
 await review.originalWithdraw(db,{assignmentId:a,reason:'Fictional'},'test-owner',now);
 await review.originalWithdraw(db,{assignmentId:a,reason:'Fictional'},'test-owner',now);
 await assert.rejects(review.originalWithdraw(db,{assignmentId:a,reason:'Different'},'test-owner',now));
 await assert.rejects(review.originalReviewerDetail(db,r,a));
 await assert.rejects(assign(db,receipt.digest));
});
test('stale material, mismatched digest, third-party or recalled origins, reviewer revocation and conflicting IDs fail closed',async()=>{
 const {db,receipt}=await fixture();
 await assert.rejects(assign(db,'0'.repeat(64)));
 const a=(await assign(db,receipt.digest)).receipts[0].assignmentId;
 db.raw.prepare('UPDATE recalled_reviewers SET active=0 WHERE user_id=?').run(r);
 await assert.rejects(review.originalReviewerDetail(db,r,a));
 await assert.rejects(assign(db,receipt.digest,['ORIGINAL-fixture-2']));
 db.raw.prepare('UPDATE recalled_reviewers SET active=1 WHERE user_id=?').run(r);
 const old=db.raw.prepare('SELECT manifest FROM content_library_imports').get().manifest;
 assert.throws(()=>db.raw.prepare("UPDATE content_library_imports SET manifest=json_set(manifest,'$.questions[0].explanation','Changed')").run(),/immutable_import/);
 // Disposable corruption injection only: prove review fails closed even if storage guard is lost.
 db.raw.exec("DROP TRIGGER content_library_imports_protect");
 db.raw.prepare("UPDATE content_library_imports SET manifest=json_set(manifest,'$.questions[0].explanation','Changed')").run();
 await assert.rejects(review.originalReviewerDetail(db,r,a));
 db.raw.prepare('UPDATE content_library_imports SET manifest=?').run(old);
 await stageImport(db,parsePgJson(JSON.stringify(input('second-import',[q('ORIGINAL-fixture-1')]))),null);
 await assert.rejects(review.originalReviewerDetail(db,r,a));
 await assert.rejects(assign(db,receipt.digest));
 const platform=await stageImport(db,parsePgJson(JSON.stringify(input('platform',[q('foreign-item',[{kind:'platform',platformId:'third-party',edition:'fixture',evidence:'fictional'}])]))),null);
 await assert.rejects(review.originalAssign(db,{importId:'platform',digest:platform.digest,ids:['foreign-item'],reviewerId:r,dueDays:7,confirm:true},'test',now));
});

test('original-review evidence restores without creating a catalogue record or restoring withdrawn access',async()=>{
 const {db,receipt}=await fixture(),a=(await assign(db,receipt.digest)).receipts[0].assignmentId;
 await review.originalAnswer(db,r,{assignmentId:a,optionId:'A',confidence:1,note:'Fictional'},now);
 await review.originalVerdict(db,r,{assignmentId:a,verdict:'cannot_verify',note:'Fictional',evidence:null},now);
 await review.originalWithdraw(db,{assignmentId:a,reason:'Fictional'},'test-owner',now);
 const {db:restored}=await fixture();
 for(const table of ['original_draft_review_assignments','original_draft_review_events']){
  const rows=db.raw.prepare('SELECT * FROM '+table).all();
  for(const row of rows){let cols=Object.keys(row);restored.raw.prepare('INSERT INTO '+table+'('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')').run(...cols.map(c=>row[c]));}
  assert.deepEqual(restored.raw.prepare('SELECT * FROM '+table).all(),rows);
 }
 assert.deepEqual(restored.raw.prepare('PRAGMA foreign_key_check').all(),[]);
 await assert.rejects(review.originalReviewerDetail(restored,r,a));
 assert.equal((await review.originalOwnerDetail(restored,url('?importId=fixture-import&id=ORIGINAL-fixture-1'))).assignments[0].verdict,'cannot_verify');
 assert.equal(restored.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
});

test('original dashboard projects review event counts without exposing verdict text, answers or keys',async()=>{
 const {db,receipt}=await fixture();
 const read=async()=>{const q=(await review.originalOwnerList(db,url('?importId=fixture-import'))).items[0];return {assigned:q.assigned,answered:q.answered,reviewed:q.reviewed,concerns:q.concerns};};
 assert.deepEqual(await read(),{assigned:0,answered:0,reviewed:0,concerns:0});
 const a=(await assign(db,receipt.digest)).receipts[0].assignmentId;
 const b=(await assign(db,receipt.digest,['ORIGINAL-fixture-1'],r2)).receipts[0].assignmentId;
 assert.deepEqual(await read(),{assigned:2,answered:0,reviewed:0,concerns:0});
 await review.originalAnswer(db,r,{assignmentId:a,optionId:'B',confidence:2,note:null},now);
 assert.deepEqual(await read(),{assigned:2,answered:1,reviewed:0,concerns:0});
 await review.originalVerdict(db,r,{assignmentId:a,verdict:'concern',note:'Fictional',evidence:'Fixture'},now);
 assert.deepEqual(await read(),{assigned:2,answered:1,reviewed:1,concerns:1});
 const visible=(await review.originalOwnerList(db,url('?importId=fixture-import'))).items[0];
 assert.ok(!('answer' in visible)&&!('verdict' in visible)&&!('answerOptionId' in visible));
 await review.originalWithdraw(db,{assignmentId:a,reason:'Fictional'},'test-owner',now);
 assert.deepEqual(await read(),{assigned:1,answered:0,reviewed:0,concerns:0});
 assert.equal(db.raw.prepare('SELECT count(*) n FROM original_draft_review_events').get().n,3);
 assert.ok(b);
});

test('reviewer team shows original private work separately from recalled totals',async()=>{
 const {listReviewers}=await import('../src/adapters/d1-recalled-review.js');
 const {db,receipt}=await fixture();const a=(await assign(db,receipt.digest)).receipts[0].assignmentId;
 let stats=(await listReviewers(db,now)).reviewers.find(x=>x.userId===r).stats;
 assert.equal(stats.original.assigned,1);assert.equal(stats.original.pending,1);assert.equal(stats.totals.assigned,0);
 await review.originalAnswer(db,r,{assignmentId:a,optionId:'B',confidence:2,note:null},now);
 await review.originalVerdict(db,r,{assignmentId:a,verdict:'concern',note:'Fictional concern',evidence:'Fixture'},now);
 stats=(await listReviewers(db,now)).reviewers.find(x=>x.userId===r).stats;
 assert.equal(stats.original.assessed,1);assert.equal(stats.original.concerns,1);assert.equal(stats.original.pending,0);assert.equal(stats.totals.assigned,0);
 await review.originalWithdraw(db,{assignmentId:a,reason:'Fictional'},'test',now);
 stats=(await listReviewers(db,now)).reviewers.find(x=>x.userId===r).stats;assert.equal(stats.original.assigned,0);
});

test('original work returns only my current pending metadata',async()=>{
 const {db,receipt}=await fixture();
 const a=(await assign(db,receipt.digest)).receipts[0].assignmentId;
 assert.deepEqual(await review.originalReviewerWork(db,r2),{pending:0});
 assert.deepEqual(await review.originalReviewerWork(db,r),{pending:1,assignmentId:a,subject:'physiology',resume:false});
 await review.originalAnswer(db,r,{assignmentId:a,optionId:'B',confidence:2,note:null},now);
 assert.equal((await review.originalReviewerWork(db,r)).resume,true);
 await review.originalVerdict(db,r,{assignmentId:a,verdict:'concern',note:'Fictional',evidence:'Fixture'},now);
 assert.deepEqual(await review.originalReviewerWork(db,r),{pending:0});
});

import {assignmentDesk,returnUnanswered} from '../src/adapters/d1-assignment-desk.js';
test('original desk binds exact import and refuses stale or duplicate return',async()=>{
 const {db,receipt}=await fixture();await assign(db,receipt.digest);
 const query={reviewerId:r,lane:'original',subject:'',after:''};
 const page=await assignmentDesk(db,query,now);
 assert.equal(page.total,1);assert.equal(page.items[0].importId,'fixture-import');
 const {assignmentId,digest}=page.items[0];
 const send=()=>returnUnanswered(db,{lane:'original',reviewerId:r,items:[{assignmentId,digest}],reason:'Fixture',confirm:true},'test',now);
 assert.deepEqual((await send()).returned,[assignmentId]);
 await assert.rejects(send(),{status:409});
 assert.equal((await assignmentDesk(db,query,now)).total,0);
});

test('global original inventory uses bounded exact batch/question cursor and discovers later batches',async()=>{
 const {db}=await fixture();
 for(let i=0;i<5;i++)await stageImport(db,parsePgJson(JSON.stringify(input('later-'+i,[q('later-q-'+i)]))),null);
 const big=Array.from({length:30},(_,i)=>q('zz-q-'+String(i).padStart(2,'0')));
 await stageImport(db,parsePgJson(JSON.stringify(input('zz-batch',big))),null);
 let cursor=null,seen=[],pages=0;
 do {
  const p=await review.originalOwnerBank(db,url(cursor?'?'+new URLSearchParams({afterBatch:cursor.batch,afterId:cursor.id}):''));
  assert.ok(p.scanned<=25);assert.equal(p.privateOnly,true);assert.equal(p.publishesToLearners,false);
  for(const x of p.items)seen.push(x.batchId+'/'+x.id);
  cursor=p.next;assert.ok(++pages<10);
 }while(cursor);
 assert.equal(seen.length,37);assert.equal(new Set(seen).size,37);
 const exact=await review.originalOwnerBank(db,url('?search=zz-q-29'));
 assert.equal(exact.items.length,1);assert.equal(exact.items[0].batchId,'zz-batch');
 assert.equal(exact.next,null);
 const empty=await review.originalOwnerBank(db,url('?subject=nonexistent'));
 assert.equal(empty.items.length,0);assert.ok(empty.next);
 await assert.rejects(review.originalOwnerBank(db,url('?afterBatch=zz-batch')));
 await assert.rejects(review.originalOwnerBank(db,url('?afterBatch=zz-batch&afterId=zz-q-00&importId=fixture-import')));
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
});
