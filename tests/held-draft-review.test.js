import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createD1 } from './helpers/d1-sqlite.js';
import { heldOwnerList, heldOwnerDetail, heldAssign, heldReviewerList, heldReviewerDetail, heldAnswer, heldVerdict, heldWithdraw, heldMedia } from '../src/adapters/d1-held-review.js';
const now=new Date('2026-12-31T00:00:00Z'), r='11111111-1111-4111-8111-111111111111', r2='22222222-2222-4222-8222-222222222222', id='UPYQ-000001', other='UPYQ-000002';
const path='assets/IMG-000000000001.png', exp='assets/IMG-000000000002.png';
const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,1]);
const url=(p='')=>new URL('https://example.invalid/'+p);
const doc=(id,imgs=[],exps=[])=>({format:'mlos-recalled-question-v1',id,subject:'Fictional',label:'Recalled',recalledIn:[{exam:'Synthetic',years:[2020]}],stem:'Fictional stem',options:[{id:'a',text:'A'},{id:'b',text:'B'}],answerKey:'a',explanation:'Fictional explanation',questionImages:imgs,explanationImages:exps,completeness:'recovered_held',holdReason:'Fictional hold',concepts:[]});
function fixture(images=false){
 const db=createD1();
 db.raw.exec(readFileSync('cloudflare/d1-content/0025_held_draft_reviews.sql','utf8'));
 for(const user of [r,r2])db.raw.prepare('INSERT INTO recalled_reviewers(user_id,display_name,agreed_at,added_by) VALUES(?,?,?,?)').run(user,'Fictional',now.toISOString(),'test');
 for(const d of [doc(id,images?[path]:[],images?[exp]:[]),doc(other)])db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES(?,?,0,?,?,?)').run(d.id,d.subject,JSON.stringify(d),'fictional','test');
 if(images)for(const p of [path,exp])db.raw.prepare('INSERT INTO content_recalled_question_images(asset_path,object_key,mime_type,byte_size,content_sha256,uploaded_by) VALUES(?,?,?,?,?,?)').run(p,'recalled/'+p.slice(7),'image/png',bytes.length,createHash('sha256').update(bytes).digest('hex'),'test');
 return db;
}
const assign=(db,ids=[id],reviewerId=r)=>heldAssign(db,{ids,reviewerId,confirm:true,dueDays:7},'test',now);
const answer=(db,a,optionId='a')=>heldAnswer(db,r,{assignmentId:a,optionId,confidence:3,note:null},now);
test('held assignment is bounded, atomic, idempotent and blind, with append-only feedback',async()=>{
 const db=fixture(), before=db.raw.prepare('SELECT * FROM content_recalled_question_drafts ORDER BY question_id').all();
 assert.equal((await heldOwnerList(db,url())).items.length,2);
 await assert.rejects(assign(db,[id,'UPYQ-999999']));
 assert.equal(db.raw.prepare('SELECT count(*) n FROM recalled_held_review_assignments').get().n,0);
 const receipt=(await assign(db)).receipts[0], a=receipt.assignmentId;
 assert.equal((await assign(db)).receipts[0].status,'unchanged');
 assert.equal((await heldReviewerList(db,r,url())).items.length,1);
 assert.equal((await heldReviewerList(db,r2,url())).items.length,0);
 await assert.rejects(heldReviewerDetail(db,r2,a));
 const blind=await heldReviewerDetail(db,r,a);
 assert.equal('recalledKey' in blind,false);assert.equal('explanation' in blind,false);
 await assert.rejects(heldVerdict(db,r,{assignmentId:a,verdict:'no_concern',note:'Fictional',evidence:null},now));
 assert.equal((await answer(db,a)).recalledKey,'a');
 await assert.rejects(answer(db,a,'b'));
 await heldVerdict(db,r,{assignmentId:a,verdict:'no_concern',note:'Fictional',evidence:null},now);
 assert.equal((await heldOwnerDetail(db,url('?id='+id))).assignments[0].verdict,'no_concern');
 assert.throws(()=>db.raw.prepare('DELETE FROM recalled_held_review_answers WHERE assignment_id=?').run(a));
 await heldWithdraw(db,{assignmentId:a,reason:'Fictional withdrawal'},'test',now);
 await assert.rejects(heldReviewerDetail(db,r,a));
 assert.deepEqual(db.raw.prepare('SELECT * FROM content_recalled_question_drafts ORDER BY question_id').all(),before);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
});
test('inactive reviewer, changed snapshot, eligibility and unverified images fail closed',async()=>{
 const db=fixture(true), a=(await assign(db)).receipts[0].assignmentId;
 const fake={get:async()=>({size:bytes.length,arrayBuffer:async()=>bytes.buffer})};
 assert.deepEqual((await heldMedia(db,r,a,'prompt',0,fake)).bytes,bytes);
 await assert.rejects(heldMedia(db,r,a,'explanation',0,fake));
 await assert.rejects(heldMedia(db,r2,a,'prompt',0,fake));
 await assert.rejects(heldMedia(db,r,a,'prompt',0,{get:async()=>({size:bytes.length,arrayBuffer:async()=>Uint8Array.from([...bytes.slice(0,8),2]).buffer})}));
 await answer(db,a);
 assert.deepEqual((await heldMedia(db,r,a,'explanation',0,fake)).bytes,bytes);
 db.raw.prepare('UPDATE recalled_reviewers SET active=0 WHERE user_id=?').run(r);
 await assert.rejects(heldReviewerDetail(db,r,a));await assert.rejects(assign(db,[other]));
 db.raw.prepare('UPDATE recalled_reviewers SET active=1 WHERE user_id=?').run(r);
 db.raw.prepare('UPDATE content_recalled_question_drafts SET document=? WHERE question_id=?').run(JSON.stringify({...doc(id,[path],[exp]),stem:'Changed'}),id);
 await assert.rejects(heldReviewerDetail(db,r,a));
 db.raw.prepare('UPDATE content_recalled_question_drafts SET practice_eligible=1 WHERE question_id=?').run(other);
 await assert.rejects(assign(db,[other]));
});

test('synthetic ledger rows replay in dependency order and preserve withdrawal, feedback, digests and FK integrity',async()=>{
 const source=fixture(true), a=(await assign(source)).receipts[0].assignmentId;
 await answer(source,a);
 await heldVerdict(source,r,{assignmentId:a,verdict:'concern',note:'Fictional',evidence:'Fictional reference'},now);
 await heldWithdraw(source,{assignmentId:a,reason:'Fictional'},'test',now);
 const restored=fixture(true);
 // SQL data replay as in a fresh-schema restore, never a production dump.
 for(const table of ['recalled_held_review_assignments','recalled_held_review_answers','recalled_held_review_verdicts','recalled_held_review_withdrawals']){
   const rows=source.raw.prepare('SELECT * FROM '+table).all();
   for(const row of rows){
     const cols=Object.keys(row);
     restored.raw.prepare('INSERT INTO '+table+'('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')').run(...cols.map(k=>row[k]));
   }
   assert.deepEqual(restored.raw.prepare('SELECT * FROM '+table).all(),rows);
 }
 assert.deepEqual(restored.raw.prepare('PRAGMA foreign_key_check').all(),[]);
 await assert.rejects(heldReviewerDetail(restored,r,a));
 assert.equal((await heldOwnerDetail(restored,url('?id='+id))).assignments[0].verdict,'concern');
 assert.equal(restored.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
});
