import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createD1 } from './helpers/d1-sqlite.js';
import { heldReviewerWork, heldOwnerList, heldOwnerDetail, heldAssign, heldAssignPreview, heldAssignAllChunk, heldReviewerList, heldReviewerDetail, heldAnswer, heldVerdict, heldWithdraw, heldMedia } from '../src/adapters/d1-held-review.js';
import { listReviewers } from '../src/adapters/d1-recalled-review.js';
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

test('select-all preview and chunked assign cover every held draft, skip unavailable, exclude catalogue/practice, and are idempotent',async()=>{
 const db=fixture();
 const extra=(n,subject,eligible=0,document=null)=>{const d={...doc('UPYQ-00000'+n),subject};db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES(?,?,?,?,?,?)').run(d.id,subject,eligible,document??JSON.stringify(d),'fictional','test');return d.id;};
 extra(3,'Other');extra(4,'Other');extra(5,'Fictional',1);
 const badId=extra(6,'Other',0,JSON.stringify({id:'UPYQ-000006',subject:'Other'}));
 // Catalogue exclusion: same question_id in catalogue must not be held-assignable.
 db.raw.prepare("INSERT INTO catalog_questions(question_version_id,position,question_id,version,author_id,change_reason,stem,options,answer_option_id,explanation,provenance,status) VALUES('UPYQ-000004@1',1,'UPYQ-000004',1,'test','fictional','Stem',?, 'a','Expl',?,'in_review')").run(JSON.stringify([{id:'a',text:'A'},{id:'b',text:'B'}]),JSON.stringify({kind:'recalled_pyq'}));
 const preview=await heldAssignPreview(db,{subject:null,reviewerId:r},now);
 assert.equal(preview.contractId,'held-owner-assign-preview-v1');
 assert.equal(preview.total,4); // id, other, 000003, bad 000006; practice + catalogue excluded
 assert.deepEqual(preview.subjects,[{subject:'Fictional',total:2,alreadyAssigned:0},{subject:'Other',total:2,alreadyAssigned:0}]);
 assert.equal(preview.publishesToLearners,false);
 const subj=await heldAssignPreview(db,{subject:'Other',reviewerId:r},now);
 assert.equal(subj.total,2);
 await assert.rejects(heldAssignPreview(db,{subject:'Other',reviewerId:'not-a-uuid'},now));
 await assert.rejects(heldAssignAllChunk(db,{subject:null,reviewerId:r,dueDays:7,confirm:false,after:''},'test',now));
 // Chunk size 2 to prove cursoring across pages.
 let after='',totals={processed:0,assigned:0,unchanged:0,skipped:0},guard=0;
 for(;;){const c=await heldAssignAllChunk(db,{subject:null,reviewerId:r,dueDays:7,confirm:true,after},'test',now,2);
   totals.processed+=c.processed;totals.assigned+=c.assigned;totals.unchanged+=c.unchanged;totals.skipped+=c.skipped;
   if(c.skipped)assert.equal(c.skippedItems[0].id,badId);
   if(c.done)break;after=c.next;assert.ok(++guard<10);}
 assert.deepEqual(totals,{processed:4,assigned:3,unchanged:0,skipped:1});
 assert.equal(db.raw.prepare('SELECT count(*) n FROM recalled_held_review_assignments').get().n,3);
 assert.equal((await heldReviewerList(db,r,url())).items.length,3);
 assert.equal((await heldReviewerList(db,r2,url())).items.length,0);
 const again=await heldAssignAllChunk(db,{subject:null,reviewerId:r,dueDays:7,confirm:true,after:''},'test',now,100);
 assert.equal(again.assigned,0);assert.equal(again.unchanged,3);assert.equal(again.skipped,1);assert.equal(again.done,true);
 const afterPreview=await heldAssignPreview(db,{subject:null,reviewerId:r},now);
 assert.equal(afterPreview.alreadyAssigned,3);assert.equal(afterPreview.remaining,1);
 // Withdrawn assignment is skipped, never resurrected by select-all.
 const a=db.raw.prepare('SELECT id FROM recalled_held_review_assignments WHERE question_id=?').get(id).id;
 await heldWithdraw(db,{assignmentId:a,reason:'Fictional'},'test',now);
 const third=await heldAssignAllChunk(db,{subject:'Fictional',reviewerId:r,dueDays:7,confirm:true,after:''},'test',now,100);
 assert.equal(third.assigned,0);assert.equal(third.skipped,1);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,1);
});

test('Admin reviewer stats include held assignments with verdicts, pending, overdue and subjects',async()=>{
 const db=fixture();
 const receipts=(await assign(db,[id,other])).receipts;
 await answer(db,receipts[0].assignmentId,'a');
 await heldVerdict(db,r,{assignmentId:receipts[0].assignmentId,verdict:'concern',note:'Fictional',evidence:'Fictional reference'},now);
 const later=new Date('2027-01-20T00:00:00Z');
 const list=(await listReviewers(db,later)).reviewers;
 const mine=list.find(x=>x.userId===r), otherReviewer=list.find(x=>x.userId===r2);
 assert.equal(mine.stats.held.available,true);
 assert.deepEqual([mine.stats.held.assigned,mine.stats.held.answered,mine.stats.held.matched,mine.stats.held.assessed,mine.stats.held.pending,mine.stats.held.awaitingAnswer,mine.stats.held.overdue],[2,1,1,1,1,1,1]);
 assert.deepEqual(mine.stats.held.verdicts,{no_concern:0,concern:1,cannot_verify:0});
 assert.deepEqual(mine.stats.held.subjects,[{subject:'Fictional',assigned:2,answered:1,assessed:1,pending:1,overdue:1}]);
 assert.deepEqual([mine.stats.totals.assigned,mine.stats.totals.answered,mine.stats.totals.assessed,mine.stats.totals.pending,mine.stats.totals.overdue],[2,1,1,1,1]);
 assert.equal(mine.stats.totals.lastActivityAt,now.toISOString());
 assert.deepEqual([otherReviewer.stats.held.assigned,otherReviewer.stats.totals.assigned],[0,0]);
});

test('unified bank read projection preserves legacy and supports exact ID, summary and held-evidence filters',async()=>{
 const db=fixture(true);const a=(await assign(db)).receipts[0].assignmentId;
 let summary=await heldOwnerList(db,url('?view=summary'));
 assert.equal(summary.contractId,'held-owner-bank-summary-v1');
 assert.equal(summary.subjects.reduce((n,s)=>n+s.total,0),2);
 const filtered=await heldOwnerList(db,url('?view=bank&search='+id+'&state=assigned'));
 assert.equal(filtered.contractId,'held-owner-bank-list-v1');assert.deepEqual(filtered.items.map(q=>q.id),[id]);assert.equal(filtered.items[0].assigned,1);assert.equal(filtered.items[0].reviewed,0);
 await answer(db,a);await heldVerdict(db,r,{assignmentId:a,verdict:'concern',note:'Fictional',evidence:'Fixture'},now);
 const concerns=await heldOwnerList(db,url('?view=bank&state=concern'));
 assert.equal(concerns.items[0].concerns,1);assert.equal(concerns.items[0].reviewed,1);
 await heldWithdraw(db,{assignmentId:a,reason:'Fictional'},'test',now);
 assert.equal((await heldOwnerList(db,url('?view=bank&state=concern'))).items.length,0);
 assert.equal((await heldOwnerList(db,url())).contractId,'held-owner-list-v1');
});

test('owner inspection pins current draft revision and role/position, verifies bytes, never mutates authority',async()=>{
 const {ownerHeldMedia}=await import('../src/adapters/d1-held-review.js');
 const db=fixture(true);const d=await heldOwnerDetail(db,url('?id='+id));const original=db.raw.prepare('SELECT * FROM content_recalled_question_images').all();
 const fake={get:async()=>({size:bytes.length,arrayBuffer:async()=>bytes.buffer})};
 const m=await ownerHeldMedia(db,url('?id='+id+'&digest='+d.currentDigest+'&role=prompt&position=0'),fake);
 assert.deepEqual(m.bytes,bytes);
 await assert.rejects(ownerHeldMedia(db,url('?id='+id+'&digest='+d.currentDigest+'&role=prompt&position=1'),fake));
 await assert.rejects(ownerHeldMedia(db,url('?id='+id+'&digest='+'0'.repeat(64)+'&role=prompt&position=0'),fake));
 await assert.rejects(ownerHeldMedia(db,url('?id='+id+'&digest='+d.currentDigest+'&role=prompt&position=0&path='+encodeURIComponent(exp)),fake));
 await assert.rejects(ownerHeldMedia(db,url('?id='+id+'&digest='+d.currentDigest+'&role=prompt&position=0'),{get:async()=>({size:bytes.length,arrayBuffer:async()=>Uint8Array.from([...bytes.slice(0,8),2]).buffer})}));
 assert.deepEqual(db.raw.prepare('SELECT * FROM content_recalled_question_images').all(),original);
 // Simulate a concurrent metadata change after the byte fetch; the old response cannot be served.
 const racing={get:async()=>({size:bytes.length,arrayBuffer:async()=>{
  db.raw.prepare('UPDATE content_recalled_question_images SET content_sha256=? WHERE asset_path=?').run('b'.repeat(64),path);
  return bytes.buffer;
 }})};
 await assert.rejects(ownerHeldMedia(db,url('?id='+id+'&digest='+d.currentDigest+'&role=prompt&position=0'),racing));
});

test('missing-registration filter checks exact declared slot and registry, only when requested; current preview version does not fall back',async()=>{
 const db=fixture(true);
 const query=state=>heldOwnerList(db,url('?view=bank&state='+state));
 assert.equal((await query('all')).items.find(x=>x.id===id).media_missing,null);
 // Fixture triggers register exact draft association from the document. Remove or mismatch only in isolated metadata.
 assert.equal((await query('missing-media')).items.length,0);
 db.raw.prepare('DELETE FROM content_recalled_question_images WHERE asset_path=?').run(exp);
 assert.deepEqual((await query('missing-media')).items.map(x=>x.id),[id]);
 db.raw.prepare('INSERT INTO content_recalled_question_images(asset_path,object_key,mime_type,byte_size,content_sha256,uploaded_by) VALUES(?,?,?,?,?,?)').run(exp,'recalled/'+exp.slice(7),'image/png',bytes.length,createHash('sha256').update(bytes).digest('hex'),'test');
 assert.equal((await query('missing-media')).items.length,0);
 const insert=db.raw.prepare('INSERT INTO catalog_questions(question_version_id,position,question_id,version,supersedes,author_id,change_reason,stem,options,answer_option_id,explanation,provenance,status,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
 const provenance=JSON.stringify({kind:'recalled_pyq'});
 insert.run(other+'@1',1,other,1,null,'fixture','fixture','Fictional preview','[{"optionId":"a","text":"A"},{"optionId":"b","text":"B"}]','a','Fictional',provenance,'admin_preview',now.toISOString());
 assert.equal((await query('preview')).items.find(x=>x.id===other).preview_version,other+'@1');
 insert.run(other+'@2',2,other,2,other+'@1','fixture','fixture','Fictional revision','[{"optionId":"a","text":"A"},{"optionId":"b","text":"B"}]','a','Fictional',provenance,'draft',null);
 assert.equal((await query('preview')).items.find(x=>x.id===other).preview_version,null);
});

test('subject handoff: all 457 synthetic Medicine drafts reach only the assigned reviewer across 12 pages',async()=>{
 const db=fixture(), ids=[];
 for(let i=0;i<457;i++){
  const key='UPYQ-'+(0x800000+i).toString(16);
  ids.push(key);
  db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES(?,?,0,?,?,?)')
   .run(key,'Medicine',JSON.stringify({...doc(key),subject:'Medicine'}),'fictional','test');
 }
 let after='',assigned=0;
 for(let n=0;n<10;n++){
  const x=await heldAssignAllChunk(db,{subject:'Medicine',reviewerId:r,dueDays:7,confirm:true,after},'test',now,100);
  assigned+=x.assigned;
  if(x.done)break;
  after=x.next;
 }
 assert.equal(assigned,457);
 const work=await heldReviewerWork(db,r);assert.equal(work.pending,457);assert.equal(work.subject,'Medicine');assert.equal(work.resume,false);assert.deepEqual(await heldReviewerWork(db,r2),{pending:0});
 const seen=[];after='';
 for(let page=0;page<12;page++){
  const x=await heldReviewerList(db,r,url(after?'?after='+after:''));
  assert.equal(x.items.length,page===11?17:40);
  assert.ok(x.items.every(i=>i.subject==='Medicine'&&!('stem' in i)));
  seen.push(...x.items.map(i=>i.questionId));after=x.next;
 }
 assert.equal(after,null);assert.deepEqual(seen,ids);
 assert.equal((await heldReviewerList(db,r2,url())).items.length,0);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
});

test('unified inbox resumes an answered assignment, excluding verdicts and withdrawals',async()=>{
 const db=fixture();
 const [a,b]=(await assign(db,[id,other])).receipts;
 await answer(db,b.assignmentId);
 assert.deepEqual(await heldReviewerWork(db,r),{pending:2,assignmentId:b.assignmentId,subject:'Fictional',resume:true});
 await heldVerdict(db,r,{assignmentId:b.assignmentId,verdict:'no_concern',note:'Synthetic',evidence:null},now);
 assert.equal((await heldReviewerWork(db,r)).assignmentId,a.assignmentId);
 await heldWithdraw(db,{assignmentId:a.assignmentId,reason:'Fixture'},'test',now);
 assert.deepEqual(await heldReviewerWork(db,r),{pending:0});
});

import {assignmentDesk,returnUnanswered} from '../src/adapters/d1-assignment-desk.js';
test('assignment desk guards whole selection against stale work and preserves independent access',async()=>{
 const db=fixture();await assign(db,[id,other]);await assign(db,[id],r2);
 const query={reviewerId:r,lane:'held',after:'',subject:'Fictional'};
 const page=await assignmentDesk(db,query,now);
 assert.equal(page.total,2);assert.equal(page.started,0);assert.equal(page.eligible,true);
 const items=page.items.map(({assignmentId,digest})=>({assignmentId,digest}));
 const input={lane:'held',reviewerId:r,items,reason:'Fixture recall',confirm:true};
 const send=(changes={})=>returnUnanswered(db,{...input,...changes},'test',now);
 await assert.rejects(send({reviewerId:r2}));
 await assert.rejects(send({items:[items[0],items[0]]}));
 await assert.rejects(send({confirm:false}));
 await assert.rejects(send({items:[{...items[0],digest:'0'.repeat(64)}]}));
 await answer(db,items[1].assignmentId);
 await assert.rejects(send(),{status:409});
 assert.equal((await assignmentDesk(db,query,now)).started,1);
 assert.equal((await assignmentDesk(db,query,now)).total,2);
 const first={items:items.slice(0,1)};
 assert.deepEqual((await send(first)).returned,[items[0].assignmentId]);
 await assert.rejects(send(first),{status:409});
 assert.equal((await heldReviewerWork(db,r)).pending,1);
 assert.equal((await heldReviewerWork(db,r2)).pending,1);
 assert.equal((await assignmentDesk(db,{...query,subject:'Other'},now)).total,0);
});

test('held management counts the complete queue and pages by immutable assignment ID',async()=>{
 const db=fixture(),ids=[id,other];
 for(let i=3;i<=27;i++){
  const key='UPYQ-'+String(i).padStart(6,'0');ids.push(key);
  db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES(?,?,0,?,?,?)').run(key,'Fictional',JSON.stringify(doc(key)),'synthetic','fixture');
 }
 await assign(db,ids.slice(0,25));await assign(db,ids.slice(25));
 const page=after=>assignmentDesk(db,{lane:'held',reviewerId:r,subject:'',after},new Date('2027-01-10T00:00:00Z'));
 const a=await page(''),b=await page(a.next);
 assert.deepEqual([a.total,a.overdue,a.items.length,b.total,b.items.length,b.next],[27,27,25,27,2,null]);
 assert.equal(new Set([...a.items,...b.items].map(x=>x.questionId)).size,27);
 await assert.rejects(page('-1'));
 const items=a.items.map(({assignmentId,digest})=>({assignmentId,digest}));
 const receipt=await returnUnanswered(db,{reviewerId:r,lane:'held',items,confirm:true,reason:'Fictional bulk return'},'fixture',now);
 assert.equal(receipt.returned.length,25);assert.equal((await page('')).total,2);
});

test('assignment desk filters exact reviewer and snapshot media references without changing receipts',async()=>{
 const db=fixture(true);await assign(db,[id,other]);await assign(db,[id],r2);
 const query={reviewerId:r,lane:'held',after:'',subject:'Fictional'};
 const all=await assignmentDesk(db,query,now);assert.equal(all.total,2);
 const media=await assignmentDesk(db,{...query,media:'prompt'},now);
 assert.equal(media.total,1);assert.equal(media.items[0].questionId,id);assert.equal(media.items[0].promptReferences,1);assert.equal(media.items[0].explanationReferences,1);
 const explanation=await assignmentDesk(db,{...query,media:'explanation'},now);assert.equal(explanation.total,1);
 const text=await assignmentDesk(db,{...query,media:'none'},now);assert.equal(text.total,1);assert.equal(text.items[0].questionId,other);
 await assert.rejects(assignmentDesk(db,{...query,media:'invalid'},now));
 assert.equal((await assignmentDesk(db,{...query,reviewerId:r2,media:'none'},now)).total,0);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM recalled_held_review_assignments').get().n,3);
});

test('filtered held desk keeps bounded pages and preserves reviewer scope',async()=>{
 const db=fixture(true),ids=[id];
 for(let i=3;i<=29;i++){
  const key='UPYQ-'+String(i).padStart(6,'0');ids.push(key);
  db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES(?,?,0,?,?,?)').run(key,'Fictional',JSON.stringify(doc(key,[path])),'synthetic','fixture');
 }
 await assign(db,ids.slice(0,25));await assign(db,ids.slice(25));await assign(db,[other]);await assign(db,[id],r2);
 const page=after=>assignmentDesk(db,{reviewerId:r,lane:'held',subject:'Fictional',media:'prompt',after},now);
 const a=await page(''),b=await page(a.next);
 assert.equal(a.total,28);assert.equal(a.items.length,25);assert.equal(b.items.length,3);assert.equal(b.next,null);
 assert.equal(new Set([...a.items,...b.items].map(x=>x.assignmentId)).size,28);
 assert.ok([...a.items,...b.items].every(x=>x.promptReferences===1));
 assert.equal((await assignmentDesk(db,{reviewerId:r,lane:'held',subject:'Fictional',media:'none',after:''},now)).total,1);
});
