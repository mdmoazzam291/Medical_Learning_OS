import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createD1} from './helpers/d1-sqlite.js';
import {stageImport} from '../src/adapters/d1-library.js';
import {parsePgJson} from '../src/domain/pg-jsonb.js';
import * as held from '../src/adapters/d1-held-review.js';
import * as original from '../src/adapters/d1-original-review.js';
const now=new Date('2027-01-01T00:00:00Z'),R='11111111-1111-4111-8111-111111111111',R2='22222222-2222-4222-8222-222222222222',hId='UPYQ-000001',oId='original-fictional';
const url=s=>new URL('https://example.invalid/?'+s);
const dbFixture=async()=>{
 const db=createD1();
 for(const f of ['0025_held_draft_reviews.sql','0026_original_draft_reviews.sql','0027_private_question_revisions.sql'])db.raw.exec(readFileSync('cloudflare/d1-content/'+f,'utf8'));
 for(const id of [R,R2])db.raw.prepare('INSERT INTO recalled_reviewers(user_id,display_name,agreed_at,added_by) VALUES(?,?,?,?)').run(id,'Synthetic',now.toISOString(),'test');
 const body={format:'mlos-recalled-question-v1',id:hId,subject:'Fictional',label:'Recalled',recalledIn:[{exam:'Synthetic',years:[2020]}],stem:'Fictional held stem',options:[{id:'a',text:'A'},{id:'b',text:'B'}],answerKey:'a',explanation:'Synthetic',questionImages:[],explanationImages:[],completeness:'recovered_held',holdReason:'Fixture',concepts:[]};
 db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES(?,?,0,?,?,?)').run(hId,body.subject,JSON.stringify(body),'fixture','test');
 const q={questionId:oId,stem:'Fictional original',options:[{optionId:'A',text:'A'},{optionId:'B',text:'B'}],answerOptionId:'A',explanation:'Synthetic',conceptLinks:[{conceptId:'fixture-concept',role:'primary'}],sourceIds:['fixture-source'],origins:[],classification:{subjects:['physiology'],systems:[],organs:[],domains:[],tasks:[]}};
 const manifest={schemaVersion:1,importId:'fixture-revision',concepts:[],sources:[{sourceId:'fixture-source',title:'Fixture authority',url:null,version:'v1',evidence:'Synthetic'}],questions:[q],notes:[],noteQuestionLinks:[]};
 const imp=await stageImport(db,parsePgJson(JSON.stringify(manifest)),null);
 return {db,body,manifest,imp};
};
test('save private original revision preserves immutable import and review history, rejects stale writer, permits exact new review',async()=>{
 const {getPrivateEditor,savePrivateRevision}=await import('../src/adapters/d1-private-question-editor.js');
 const {db,imp}=await dbFixture(), before=db.raw.prepare('SELECT * FROM content_library_imports').get();
 const assign=rev=>original.originalAssign(db,{importId:'fixture-revision',digest:imp.digest,ids:[oId],reviewerId:rev,dueDays:7,confirm:true},'test',now);
 const a=(await assign(R)).receipts[0].assignmentId;
 await original.originalAnswer(db,R,{assignmentId:a,optionId:'A',confidence:3,note:null},now);
 const first=await getPrivateEditor(db,{lane:'original',questionId:oId,importId:'fixture-revision'});
 const request={lane:'original',questionId:oId,importId:'fixture-revision',baseDigest:first.digest,changes:{stem:'Revised fictional original'},reason:'Correct synthetic wording',confirmPrivateUse:true,showReviewerName:true,requestId:'revision-request-1'};
 const second=await savePrivateRevision(db,request,'test',now);
 assert.equal(second.version,2);assert.notEqual(second.digest,first.digest);
 assert.deepEqual(await savePrivateRevision(db,request,'test',now),second);
 await assert.rejects(savePrivateRevision(db,{...request,changes:{stem:'Different revision'}},'test',now));
 await assert.rejects(savePrivateRevision(db,{...request,requestId:'stale-request-2'},'test',now));
 await assert.rejects(original.originalVerdict(db,R,{assignmentId:a,verdict:'no_concern',note:'Synthetic review',evidence:null},now));
 const oldQueue=(await original.originalReviewerList(db,R,url(''))).items;
 assert.equal(oldQueue.some(x=>x.assignmentId===a),false);
 const next=(await assign(R2)).receipts[0].assignmentId;assert.notEqual(next,a);
 const blind=await original.originalReviewerDetail(db,R2,next);assert.equal(blind.stem,'Revised fictional original');assert.equal('proposedKey' in blind,false);
 await original.originalAnswer(db,R2,{assignmentId:next,optionId:'A',confidence:3,note:null},now);
 await original.originalVerdict(db,R2,{assignmentId:next,verdict:'no_concern',note:'Synthetic review',evidence:null},now);
 const list=(await original.originalOwnerList(db,url('importId=fixture-revision'))).items[0];
 assert.deepEqual([list.stem,list.assigned,list.reviewed],['Revised fictional original',1,1]);
 assert.deepEqual(db.raw.prepare('SELECT * FROM content_library_imports').get(),before);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
 assert.throws(()=>db.raw.prepare("UPDATE content_library_imports SET status='published',receipt='{}' WHERE import_id='fixture-revision'").run());
});
test('held revisions retain source, unverified key, reject unsafe fields, and exact current review is used',async()=>{
 const {getPrivateEditor,savePrivateRevision}=await import('../src/adapters/d1-private-question-editor.js');
 const {db,body}=await dbFixture();const assign=r=>held.heldAssign(db,{ids:[hId],reviewerId:r,confirm:true,dueDays:7},'test',now);
 const a=(await assign(R)).receipts[0].assignmentId;
 const first=await getPrivateEditor(db,{lane:'held',questionId:hId,importId:null});
 const request={lane:'held',questionId:hId,importId:null,baseDigest:first.digest,changes:{stem:'Revised held question',answerKey:'b'},reason:'Correct synthetic wording',confirmPrivateUse:true,showReviewerName:true,requestId:'held-edit-1'};
 await assert.rejects(savePrivateRevision(db,{...request,changes:{practiceEligible:true}},'test',now));
 await assert.rejects(savePrivateRevision(db,{...request,changes:{questionImages:['assets/IMG-000000000001.png']}},'test',now));
 const second=await savePrivateRevision(db,request,'test',now);assert.equal(second.version,2);
 assert.equal(JSON.parse(db.raw.prepare('SELECT document FROM content_recalled_question_drafts WHERE question_id=?').get(hId).document).stem,body.stem);
 await assert.rejects(held.heldReviewerDetail(db,R,a));assert.equal((await held.heldReviewerList(db,R,url(''))).items.length,0);
 const next=(await assign(R2)).receipts[0].assignmentId;
 const blind=await held.heldReviewerDetail(db,R2,next);assert.equal(blind.stem,'Revised held question');assert.equal('recalledKey' in blind,false);
 const after=await held.heldAnswer(db,R2,{assignmentId:next,optionId:'b',confidence:3,note:null},now);assert.equal(after.recalledKey,'b');
 await held.heldVerdict(db,R2,{assignmentId:next,verdict:'no_concern',note:'Synthetic',evidence:null},now);
 const list=(await held.heldOwnerList(db,url('view=bank'))).items.find(x=>x.id===hId);assert.deepEqual([list.stem,list.assigned,list.reviewed],['Revised held question',1,1]);
 assert.equal(db.raw.prepare('SELECT practice_eligible FROM content_recalled_question_drafts WHERE question_id=?').get(hId).practice_eligible,0);
 const third=await savePrivateRevision(db,{...request,baseDigest:second.digest,requestId:'held-revert-2',changes:{stem:body.stem,answerKey:body.answerKey},showReviewerName:false},'test',now);
 assert.equal(third.version,3);assert.notEqual(third.digest,first.digest);assert.equal(third.showReviewerName,false);
 await assert.rejects(held.heldReviewerDetail(db,R,a));await assert.rejects(held.heldReviewerDetail(db,R2,next));
 const thirdAssignment=(await assign(R)).receipts[0].assignmentId;assert.notEqual(thirdAssignment,a);
 assert.equal((await held.heldReviewerDetail(db,R,thirdAssignment)).stem,body.stem);assert.equal((await held.heldReviewerDetail(db,R,thirdAssignment)).recheck,true);
 assert.throws(()=>db.raw.prepare('INSERT INTO recalled_held_review_answers(assignment_id,option_id,confidence,answered_at) VALUES(?,?,?,?)').run(a,'a',2,now.toISOString()),/private_revision_stale/);
 const historical=await getPrivateEditor(db,{lane:'held',questionId:hId,importId:null,version:2});
 assert.equal(historical.isCurrent,false);assert.equal(historical.document.stem,'Revised held question');
 assert.equal(historical.digest,second.digest);
 assert.throws(()=>db.raw.prepare("UPDATE content_private_question_revisions SET reason='changed' WHERE lane='held' AND version=2").run(),/private_revision_immutable/);
 assert.throws(()=>db.raw.prepare("DELETE FROM content_private_question_revisions WHERE lane='held'").run(),/private_revision_immutable/);
 const {setPrivateCreditVisibility}=await import('../src/adapters/d1-private-question-editor.js');
 const vis={lane:'held',questionId:hId,importId:null,baseDigest:third.digest,requestId:'visibility-1',showReviewerName:true};
 await setPrivateCreditVisibility(db,vis,'test',now);
 const current=await getPrivateEditor(db,{lane:'held',questionId:hId,importId:null});assert.equal(current.digest,third.digest);assert.equal(current.version,3);assert.equal(current.showReviewerName,true);
 await assert.rejects(setPrivateCreditVisibility(db,{...vis,baseDigest:second.digest,requestId:'visibility-stale'},'test',now));

});
test('credit policy requires exact accepted version, opted-in and verified reviewer, after answer only',async()=>{
 const {reviewerCredits}=await import('../src/domain/reviewer-attribution.js');
 const targetDigest='a'.repeat(64),base={targetDigest,released:true,afterAnswer:true,visibility:true,reviewers:[{displayName:'Synthetic Reviewer',consented:true,registrationVerified:true,reviewDigest:targetDigest,accepted:true,withdrawn:false}]};
 assert.deepEqual(reviewerCredits(base),['Synthetic Reviewer']);
 for(const change of [{released:false},{afterAnswer:false},{visibility:false},{targetDigest:'b'.repeat(64)},{reviewers:[{...base.reviewers[0],consented:false}]},{reviewers:[{...base.reviewers[0],registrationVerified:false}]},{reviewers:[{...base.reviewers[0],accepted:false}]},{reviewers:[{...base.reviewers[0],withdrawn:true}]}])assert.deepEqual(reviewerCredits({...base,...change}),[]);
});
test('unified preview editor reuses exact catalogue version path and saves visibility in same local transaction',async()=>{
 const {setup}=await import('./helpers/recalled-review-setup.js');
 const {d1,owner,v:[v1]}=await setup();
 for(const f of ['0025_held_draft_reviews.sql','0026_original_draft_reviews.sql','0027_private_question_revisions.sql'])d1.raw.exec(readFileSync('cloudflare/d1-content/'+f,'utf8'));
 const path='/nmc-preview/question-editor/preview';
 const first=await owner('GET',path+'?questionVersionId='+encodeURIComponent(v1));
 assert.equal(first.status,200);assert.equal(first.body.showReviewerName,true);
 const req={lane:'preview',questionId:first.body.questionId,importId:null,baseDigest:v1,changes:{stem:'New synthetic question version'},reason:'Correct synthetic wording',confirmPrivateUse:true,showReviewerName:false,requestId:'preview-revision-test'};
 const next=await owner('POST',path,req);
 assert.equal(next.status,200,JSON.stringify(next.body));assert.equal(next.body.version,2);assert.equal(next.body.showReviewerName,false);
 assert.equal((await owner('POST',path,req)).body.digest,next.body.digest);
 assert.equal((await owner('POST',path,{...req,showReviewerName:true})).status,409);
 assert.equal((await owner('GET',path+'?questionVersionId='+encodeURIComponent(v1))).status,409);
 assert.equal(d1.raw.prepare('SELECT count(*) n FROM catalog_questions WHERE question_id=?').get(first.body.questionId).n,2);
 assert.equal(d1.raw.prepare("SELECT count(*) n FROM catalog_questions WHERE status='published' AND question_id=?").get(first.body.questionId).n,0);
 const visibility=await owner('POST',path+'/visibility',{lane:'preview',questionId:first.body.questionId,importId:null,baseDigest:next.body.digest,showReviewerName:true,requestId:'preview-visibility-only'});
 assert.equal(visibility.status,200);assert.equal(visibility.body.version,2);assert.equal(visibility.body.digest,next.body.digest);assert.equal(visibility.body.showReviewerName,true);
});
test('shared editor builds only changed fields, exact source identity and explicit attribution/authority preference',async()=>{
 const {privateEditPayload}=await import('../web/private-question-editor.js');
 const q={stem:'Old',options:[{id:'a',text:'A'},{id:'b',text:'B'}],answerKey:'a',explanation:'Old explanation'};
 const record={contractId:'private-question-editor-v1',lane:'held',questionId:hId,importId:null,version:2,digest:'a'.repeat(64),document:q,privateOnly:true,publishesToLearners:false};
 const body=privateEditPayload(record,{stem:'New',options:['A','B'],key:'a',explanation:'Old explanation',reason:'Change wording',confirmPrivateUse:true,showReviewerName:false},'request');
 assert.deepEqual(body.changes,{stem:'New'});assert.equal(body.showReviewerName,false);assert.equal(body.baseDigest,record.digest);assert.equal(body.confirmPrivateUse,true);
 assert.throws(()=>privateEditPayload({...record,privateOnly:false},{},'request'));
});

test('offline restore replays historical revisions, then reinstates exact stale guards before serving reviews',async()=>{
 const {getPrivateEditor,savePrivateRevision}=await import('../src/adapters/d1-private-question-editor.js');
 const {db}=await dbFixture(),{db:restored}=await dbFixture();
 const assign=user=>held.heldAssign(db,{ids:[hId],reviewerId:user,confirm:true,dueDays:7},'test',now);
 const old=(await assign(R)).receipts[0].assignmentId;
 await held.heldAnswer(db,R,{assignmentId:old,optionId:'a',confidence:3,note:null},now);
 const first=await getPrivateEditor(db,{lane:'held',questionId:hId,importId:null});
 const next=await savePrivateRevision(db,{lane:'held',questionId:hId,importId:null,baseDigest:first.digest,changes:{stem:'Restorable revised stem'},reason:'Fictional restore check',requestId:'restore-test',confirmPrivateUse:true,showReviewerName:false},'test',now);
 const current=(await assign(R2)).receipts[0].assignmentId;await held.heldAnswer(db,R2,{assignmentId:current,optionId:'a',confidence:2,note:null},now);await held.heldVerdict(db,R2,{assignmentId:current,verdict:'no_concern',note:'Synthetic',evidence:null},now);
 // In a fresh isolated restore install guard definitions AFTER historical row replay.
 // Existing production backup validation must separately verify this ordering.
 const guards=restored.raw.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name IN ('private_revision_held_assign_guard','private_revision_held_answer_guard','private_revision_held_verdict_guard','private_revision_original_assign_guard','private_revision_original_event_guard') ORDER BY name").all();
 for(const g of guards)restored.raw.exec('DROP TRIGGER '+g.name);
 for(const table of ['content_private_question_revisions','content_question_credit_visibility_events','recalled_held_review_assignments','recalled_held_review_answers','recalled_held_review_verdicts']){
  const rows=db.raw.prepare('SELECT * FROM '+table).all();for(const row of rows){const columns=Object.keys(row);restored.raw.prepare('INSERT INTO '+table+'('+columns.join(',')+') VALUES('+columns.map(()=>'?').join(',')+')').run(...Object.values(row));}
  assert.deepEqual(restored.raw.prepare('SELECT * FROM '+table).all(),rows);
 }
 for(const g of guards)restored.raw.exec(g.sql);
 assert.equal(restored.raw.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 assert.equal(restored.raw.prepare('PRAGMA foreign_key_check').all().length,0);
 assert.deepEqual(restored.raw.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name IN ('private_revision_held_assign_guard','private_revision_held_answer_guard','private_revision_held_verdict_guard','private_revision_original_assign_guard','private_revision_original_event_guard') ORDER BY name").all(),guards);
 assert.equal((await getPrivateEditor(restored,{lane:'held',questionId:hId,importId:null})).digest,next.digest);
 await assert.rejects(held.heldReviewerDetail(restored,R,old));
 assert.equal((await held.heldReviewerDetail(restored,R2,current)).verdict.decision,'no_concern');
 assert.throws(()=>restored.raw.prepare("INSERT INTO recalled_held_review_verdicts(assignment_id,verdict,note,recorded_at) VALUES(?,?,?,?)").run(old,'no_concern','Synthetic',now.toISOString()),/private_revision_stale/);
});
