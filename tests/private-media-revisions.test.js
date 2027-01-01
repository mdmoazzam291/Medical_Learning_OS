import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createD1} from './helpers/d1-sqlite.js';
import {getPrivateEditor} from '../src/adapters/d1-private-question-editor.js';
import {heldAssign,heldAnswer,heldVerdict,heldWithdraw} from '../src/adapters/d1-held-review.js';
const id='UPYQ-000001',owner='owner-fictional',reviewer='11111111-1111-4111-8111-111111111111',path='assets/IMG-000000000001.png',key='recalled/IMG-000000000001.png';
const old=Uint8Array.from([137,80,78,71,13,10,26,10,1]),fresh=Uint8Array.from([137,80,78,71,13,10,26,10,2]),third=Uint8Array.from([137,80,78,71,13,10,26,10,3]);
const date=new Date('2027-01-01T00:00:00Z');
const sha=b=>createHash('sha256').update(b).digest('hex');
const m=()=>import('../src/adapters/d1-private-media-revisions.js');
async function fixture({mediaSchema=true}={}){
 const db=createD1();
 for(const f of ['0025_held_draft_reviews.sql','0026_original_draft_reviews.sql','0027_private_question_revisions.sql',...(mediaSchema?['0028_private_media_revisions.sql']:[])])db.raw.exec(readFileSync('cloudflare/d1-content/'+f,'utf8'));
 const doc={format:'mlos-recalled-question-v1',id,subject:'Fictional',label:'Recalled',recalledIn:[{exam:'Synthetic',years:[2020]}],stem:'Fictional diagram',options:[{id:'a',text:'A'},{id:'b',text:'B'}],answerKey:'a',explanation:'Fictional',questionImages:[path],explanationImages:[],completeness:'recovered_held',holdReason:'Synthetic',concepts:[]};
 db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,document,source,practice_eligible,staged_by) VALUES(?,?,?,?,0,?)').run(id,doc.subject,JSON.stringify(doc),'synthetic',owner);
 db.raw.prepare('INSERT INTO content_recalled_question_images(asset_path,object_key,mime_type,byte_size,content_sha256,uploaded_by) VALUES(?,?,?,?,?,?)').run(path,key,'image/png',old.length,sha(old),owner);
 db.raw.prepare('INSERT INTO recalled_reviewers(user_id,display_name,agreed_at,verified_at,registration_no,added_by) VALUES(?,?,?,?,?,?)').run(reviewer,'Synthetic reviewer',date.toISOString(),date.toISOString(),'fictional-registration',owner);
 const data=new Map([[key,old]]);let writes=0;
 const bucket={data,get writes(){return writes;},async get(k){const bytes=data.get(k);return bytes?{size:bytes.length,arrayBuffer:async()=>bytes.slice().buffer}:null;},async put(k,b,o){assert.equal(o.onlyIf.etagDoesNotMatch,'*');if(data.has(k))return null;data.set(k,new Uint8Array(b));writes++;return {key:k};}};
 const current=await getPrivateEditor(db,{lane:'held',questionId:id,importId:null});
 const a=(await heldAssign(db,{ids:[id],reviewerId:reviewer,confirm:true,dueDays:7},owner,date)).receipts[0].assignmentId;
 await heldAnswer(db,reviewer,{assignmentId:a,optionId:'a',confidence:3,note:null},date);
 await heldVerdict(db,reviewer,{assignmentId:a,verdict:'no_concern',note:'Fictional review',evidence:null},date);
 const input={lane:'held',questionId:id,versionRef:current.digest,role:'prompt',position:0,oldSha256:sha(old),expectedPrevious:null,requestId:'stage-1',oldAuthorityRef:'fictional-old-licence',newAuthorityRef:'fictional-new-licence',confirmPrivateStorage:true};
 return {db,bucket,doc,a,input};
}
test('identical bytes create no candidate; different bytes preserve both versions, exact retry is idempotent',async()=>{
 const api=await m(),{db,bucket,doc,input}=await fixture();
 const original=db.raw.prepare('SELECT * FROM content_recalled_question_drafts').get();
 assert.equal((await api.stagePrivateMedia(db,bucket,input,old,owner,date)).status,'identical');
 assert.equal(bucket.writes,0);
 const r=await api.stagePrivateMedia(db,bucket,input,fresh,owner,date);
 assert.equal(r.status,'private_candidate');assert.equal(r.publishesToLearners,false);assert.equal(r.oldSha256,sha(old));assert.equal(r.newSha256,sha(fresh));
 assert.deepEqual(bucket.data.get(api.privateMediaKey(sha(old))),old);
 assert.deepEqual(bucket.data.get(api.privateMediaKey(sha(fresh))),fresh);
 assert.deepEqual(await api.stagePrivateMedia(db,bucket,input,fresh,owner,date),r);assert.equal(bucket.writes,2);
 await assert.rejects(api.stagePrivateMedia(db,bucket,input,third,owner,date));
 assert.deepEqual(db.raw.prepare('SELECT * FROM content_recalled_question_drafts').get(),original);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM recalled_held_review_verdicts').get().n,1);
 assert.throws(()=>db.raw.prepare("UPDATE content_private_media_candidates SET old_authority_ref='changed'").run(),/immutable/);
});
test('missing old bytes, unknown storage authority, stale or conflicting slot fail closed; no overwrite or silent retry',async()=>{
 const api=await m(),{db,bucket,input}=await fixture();
 await assert.rejects(api.stagePrivateMedia(db,bucket,{...input,confirmPrivateStorage:false},fresh,owner,date));
 await assert.rejects(api.stagePrivateMedia(db,bucket,{...input,oldSha256:sha(third)},fresh,owner,date));
 await assert.rejects(api.stagePrivateMedia(db,bucket,{...input,position:1},fresh,owner,date));
 bucket.data.delete(key);
 await assert.rejects(api.stagePrivateMedia(db,bucket,input,fresh,owner,date));assert.equal(bucket.writes,0);
 bucket.data.set(key,old);
 bucket.data.set(api.privateMediaKey(sha(fresh)),third);
 await assert.rejects(api.stagePrivateMedia(db,bucket,input,fresh,owner,date));
 assert.deepEqual(bucket.data.get(api.privateMediaKey(sha(fresh))),third);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM content_private_media_candidates').get().n,0);
});
test('exact candidate, nonwithdrawn complete review, documented equivalence and new owner check are separate; never release',async()=>{
 const api=await m(),{db,bucket,input,a}=await fixture();
 const r=await api.stagePrivateMedia(db,bucket,input,fresh,owner,date);
 const base={candidateId:r.candidateId,expectedEvent:0,requestId:'event-1',kind:'equivalent',reviewAssignmentId:a,verificationRef:'fictional-visual-equivalence-evidence',verifierRef:'fictional-verifier',risk:'nonclinical',sameMeaning:true,oldAuthorityRef:input.oldAuthorityRef,newAuthorityRef:input.newAuthorityRef};
 const status=await api.privateMediaStatus(db,bucket,r.candidateId);
 assert.equal(status.reviewApplicability,'not_verified');
 await assert.rejects(api.recordPrivateMediaDecision(db,bucket,{...base,verificationRef:''},owner,date));
 await assert.rejects(api.recordPrivateMediaDecision(db,bucket,{...base,risk:'diagnostic'},owner,date));
 const dec=await api.recordPrivateMediaDecision(db,bucket,base,owner,date);
 assert.equal(dec.reviewApplicability,'proposed_equivalent');assert.equal(dec.ownerChecked,false);
 assert.deepEqual(await api.recordPrivateMediaDecision(db,bucket,base,owner,date),dec);
 await assert.rejects(api.recordPrivateMediaDecision(db,bucket,{...base,requestId:'wrong',kind:'owner_check'},owner,date));
 const check={candidateId:r.candidateId,expectedEvent:dec.eventId,requestId:'event-2',kind:'owner_check',confirmExactVersion:true};
 const checked=await api.recordPrivateMediaDecision(db,bucket,check,owner,date);
 assert.equal(checked.ownerChecked,true);assert.equal(checked.reviewApplicability,'proposed_equivalent');assert.equal(checked.publishesToLearners,false);
 await heldWithdraw(db,{assignmentId:a,reason:'Fictional withdrawal'},owner,date);
 const after=await api.privateMediaStatus(db,bucket,r.candidateId);
 assert.equal(after.reviewApplicability,'recheck_required');assert.equal(after.ownerChecked,false);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
});
test('competing candidates and revoked authority never revive old verification',async()=>{
 const api=await m(),{db,bucket,input,a}=await fixture();
 const [x,y]=await Promise.allSettled([
   api.stagePrivateMedia(db,bucket,input,fresh,owner,date),
   api.stagePrivateMedia(db,bucket,{...input,requestId:'other'},third,owner,date)
 ]);
 const success=[x,y].filter(r=>r.status==='fulfilled');assert.equal(success.length,1);
 const r=success[0].value;
 const actual=r.newSha256===sha(fresh)?third:fresh;
 const next=await api.stagePrivateMedia(db,bucket,{...input,requestId:'stage-2',expectedPrevious:r.candidateId},actual,owner,date);
 assert.notEqual(r.candidateId,next.candidateId);assert.equal((await api.privateMediaStatus(db,bucket,r.candidateId)).current,false);
 const decision={candidateId:next.candidateId,expectedEvent:0,requestId:'material-1',kind:'material',reason:'Fictional content change'};
 const d=await api.recordPrivateMediaDecision(db,bucket,decision,owner,date);assert.equal(d.reviewApplicability,'recheck_required');
 await assert.rejects(api.recordPrivateMediaDecision(db,bucket,{candidateId:next.candidateId,expectedEvent:d.eventId,requestId:'try-check',kind:'owner_check',confirmExactVersion:true},owner,date));
 const revoked=await api.recordPrivateMediaDecision(db,bucket,{candidateId:next.candidateId,expectedEvent:d.eventId,requestId:'revoke',kind:'revoke',reason:'Authority withdrawn'},owner,date);
 assert.equal(revoked.reviewApplicability,'revoked');assert.equal(revoked.ownerChecked,false);
 await assert.rejects(api.recordPrivateMediaDecision(db,bucket,{...decision,expectedEvent:revoked.eventId,requestId:'revive'},owner,date));
 assert.equal(db.raw.prepare('SELECT count(*) n FROM content_private_media_candidates').get().n,2);
});

test('legacy preview can preserve immutable replacement candidate but cannot inherit unpinned historic media review',async()=>{
 const api=await m(),{setup}=await import('./helpers/recalled-review-setup.js');
 const {d1,v:[qv]}=await setup();
 for(const f of ['0025_held_draft_reviews.sql','0026_original_draft_reviews.sql','0027_private_question_revisions.sql','0028_private_media_revisions.sql'])d1.raw.exec(readFileSync('cloudflare/d1-content/'+f,'utf8'));
 d1.raw.prepare('INSERT INTO content_recalled_question_images(asset_path,object_key,mime_type,byte_size,content_sha256,uploaded_by) VALUES(?,?,?,?,?,?)').run(path,key,'image/png',old.length,sha(old),owner);
 d1.raw.prepare('INSERT INTO catalog_question_recalled_images(question_version_id,role,position,asset_path) VALUES(?,?,?,?)').run(qv,'prompt',0,path);
 const objects=new Map([[key,old]]),bucket={async get(k){const b=objects.get(k);return b?{size:b.length,arrayBuffer:async()=>b.slice().buffer}:null;},async put(k,b,opts){assert.equal(opts.onlyIf.etagDoesNotMatch,'*');if(objects.has(k))return null;objects.set(k,new Uint8Array(b));return {key:k};}};
 const q={lane:'preview',questionId:qv.split('@')[0],versionRef:qv,role:'prompt',position:0,oldSha256:sha(old),expectedPrevious:null,requestId:'preview-media',oldAuthorityRef:'fictional-old',newAuthorityRef:'fictional-new',confirmPrivateStorage:true};
 const receipt=await api.stagePrivateMedia(d1,bucket,q,fresh,owner,date);
 assert.equal(receipt.status,'private_candidate');
 await assert.rejects(api.recordPrivateMediaDecision(d1,bucket,{candidateId:receipt.candidateId,expectedEvent:0,requestId:'preview-equivalent',kind:'equivalent',reviewAssignmentId:1,risk:'nonclinical',sameMeaning:true,oldAuthorityRef:q.oldAuthorityRef,newAuthorityRef:q.newAuthorityRef,verificationRef:'fake',verifierRef:'fictional'},owner,date));
 assert.deepEqual((await api.readPrivateMediaBytes(d1,bucket,receipt.candidateId,'old')).bytes,old);
 assert.deepEqual((await api.readPrivateMediaBytes(d1,bucket,receipt.candidateId,'new')).bytes,fresh);
 assert.equal((await api.privateMediaStatus(d1,bucket,receipt.candidateId)).reviewApplicability,'not_verified');
 assert.equal(d1.raw.prepare("SELECT status FROM catalog_questions WHERE question_version_id=?").get(qv).status,'admin_preview');
});

test('owner-recorded review proof is pinned to current reviewer authority epoch and old image metadata',async()=>{
 const api=await m(),{db,bucket,input,a}=await fixture();
 const r=await api.stagePrivateMedia(db,bucket,input,fresh,owner,date);
 const eq=await api.recordPrivateMediaDecision(db,bucket,{candidateId:r.candidateId,expectedEvent:0,requestId:'eq-pin',kind:'equivalent',reviewAssignmentId:a,risk:'nonclinical',sameMeaning:true,oldAuthorityRef:input.oldAuthorityRef,newAuthorityRef:input.newAuthorityRef,verificationRef:'fictional-ref',verifierRef:'fictional-verifier'},owner,date);
 const checked=await api.recordPrivateMediaDecision(db,bucket,{candidateId:r.candidateId,expectedEvent:eq.eventId,requestId:'check-pin',kind:'owner_check',confirmExactVersion:true},owner,date);
 assert.equal(checked.ownerChecked,true);
 // The roster log, not just the current active flag, prevents a revoke/reactivate cycle from reviving an old proposal.
 db.raw.prepare("INSERT INTO recalled_reviewer_events(user_id,action,actor_id) VALUES(?,'deactivated',?)").run(reviewer,owner);
 db.raw.prepare("INSERT INTO recalled_reviewer_events(user_id,action,actor_id) VALUES(?,'activated',?)").run(reviewer,owner);
 assert.equal((await api.privateMediaStatus(db,bucket,r.candidateId)).ownerChecked,false);
 const oldEvent=await api.recordPrivateMediaDecision(db,bucket,{candidateId:r.candidateId,expectedEvent:0,requestId:'eq-pin',kind:'equivalent',reviewAssignmentId:a,risk:'nonclinical',sameMeaning:true,oldAuthorityRef:input.oldAuthorityRef,newAuthorityRef:input.newAuthorityRef,verificationRef:'fictional-ref',verifierRef:'fictional-verifier'},owner,date);
 assert.equal(oldEvent.eventReceipt.id,eq.eventId);assert.equal(oldEvent.eventId,checked.eventId);
 assert.equal(oldEvent.reviewApplicability,'recheck_required');
});

test('actual owner HTTP stages one proposal, returns exact receipt, compares preserved bytes, rejects malformed/excess fields',async()=>{
 const {handleContentRequest,allowedOriginSet}=await import('../src/server/content-d1-api.js');
 const {db,bucket,input}=await fixture();
 const deps={db,recalledMedia:bucket,allowedOrigins:allowedOriginSet(''),now:()=>date,authenticate:async()=>({userId:owner,aal:'aal2'})};
 const call=(path,body)=>handleContentRequest(new Request('https://fiction.invalid/functions/v1/owner-api/nmc-preview/question-media'+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),deps);
 const getList='/list?'+new URLSearchParams({lane:input.lane,questionId:id,versionRef:input.versionRef,role:input.role,position:String(input.position)});
 assert.equal((await (await call(getList)).json()).current,null);
 assert.equal((await call('/stage',{input,bytesBase64:Buffer.from(fresh).toString('base64'),unexpected:true})).status,400);
 const stage=await call('/stage',{input,bytesBase64:Buffer.from(fresh).toString('base64')});assert.equal(stage.status,200);
 const r=await stage.json();assert.equal(r.status,'private_candidate');
 const list=await (await call(getList)).json();assert.equal(list.current.candidateId,r.candidateId);assert.equal(list.history.length,1);
 const oldMedia=await call('/bytes?candidateId='+r.candidateId+'&side=old');
 assert.equal(oldMedia.headers.get('cache-control'),'private, no-store');assert.deepEqual(new Uint8Array(await oldMedia.arrayBuffer()),old);
 assert.equal((await call('/bytes?candidateId='+r.candidateId+'&side=old&path=bad')).status,400);
 assert.equal((await call('/bytes?candidateId='+r.candidateId+'&side=unknown')).status,400);
 assert.equal((await call('/decision',{candidateId:r.candidateId,expectedEvent:0,requestId:'test-hold',kind:'uncertain',reason:'Fictional uncertainty'})).status,200);
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
});

test('verified immutable bytes remain inspectable after old registry mutation, but old proposal cannot regain current applicability',async()=>{
 const api=await m(),{db,bucket,input,a}=await fixture();
 const r=await api.stagePrivateMedia(db,bucket,input,fresh,owner,date);
 const eq=await api.recordPrivateMediaDecision(db,bucket,{candidateId:r.candidateId,expectedEvent:0,requestId:'eq-then-change',kind:'equivalent',reviewAssignmentId:a,risk:'nonclinical',sameMeaning:true,oldAuthorityRef:input.oldAuthorityRef,newAuthorityRef:input.newAuthorityRef,verificationRef:'fictional-ref',verifierRef:'fictional-verifier'},owner,date);
 await api.recordPrivateMediaDecision(db,bucket,{candidateId:r.candidateId,expectedEvent:eq.eventId,requestId:'check-then-change',kind:'owner_check',confirmExactVersion:true},owner,date);
 db.raw.prepare("INSERT INTO content_recalled_image_flag_events(asset_path,action,actor_id,recorded_at) VALUES(?,'flagged',?,?)").run(path,owner,date.toISOString());
 const state=await api.privateMediaStatus(db,bucket,r.candidateId);assert.equal(state.current,false);assert.equal(state.ownerChecked,false);
 assert.deepEqual((await api.readPrivateMediaBytes(db,bucket,r.candidateId,'old')).bytes,old);
 assert.equal(state.publishesToLearners,false);
});
test('candidate and decision ledgers replay without mutating historic reviewer or catalogue records',async()=>{
 const api=await m(),{db,bucket,input,a}=await fixture(),t=await fixture();
 const r=await api.stagePrivateMedia(db,bucket,input,fresh,owner,date);
 const decision=await api.recordPrivateMediaDecision(db,bucket,{candidateId:r.candidateId,expectedEvent:0,requestId:'restore-eq',kind:'equivalent',reviewAssignmentId:a,risk:'nonclinical',sameMeaning:true,oldAuthorityRef:input.oldAuthorityRef,newAuthorityRef:input.newAuthorityRef,verificationRef:'fictional-ref',verifierRef:'fictional-verifier'},owner,date);
 await api.recordPrivateMediaDecision(db,bucket,{candidateId:r.candidateId,expectedEvent:decision.eventId,requestId:'restore-check',kind:'owner_check',confirmExactVersion:true},owner,date);
 for(const table of ['content_private_media_candidates','content_private_media_events']){
  const rows=db.raw.prepare('SELECT * FROM '+table+' ORDER BY '+(table.endsWith('candidates')?'seq':'id')).all();
  for(const row of rows){const keys=Object.keys(row);t.db.raw.prepare('INSERT INTO '+table+'('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')').run(...keys.map(k=>row[k]));}
  assert.deepEqual(t.db.raw.prepare('SELECT * FROM '+table).all(),rows);
 }
 assert.deepEqual(t.db.raw.prepare('PRAGMA foreign_key_check').all(),[]);
 // Distinct fixture recreation may differ timestamps; historical objects remain verifiable independent of live pin.
 assert.deepEqual((await api.readPrivateMediaBytes(t.db,bucket,r.candidateId,'new')).bytes,fresh);
 assert.equal(t.db.raw.prepare('SELECT count(*) n FROM recalled_held_review_verdicts').get().n,1);
 assert.equal(t.db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
});

test('legacy mutable upload refuses changed bytes for any historically held-reviewed image',async()=>{
 const {db,bucket}=await fixture({mediaSchema:false});
 // Faithfully model the old unrestricted writer; it overwrites bytes when no condition is supplied.
 bucket.put=async(k,b)=>{bucket.data.set(k,new Uint8Array(b));return {key:k};};
 const {handleContentRequest,allowedOriginSet}=await import('../src/server/content-d1-api.js');
 const deps={db,recalledMedia:bucket,allowedOrigins:allowedOriginSet(''),now:()=>date,authenticate:async()=>({userId:owner,aal:'aal2'})};
 const r=await handleContentRequest(new Request('https://fiction.invalid/functions/v1/owner-api/nmc-preview/recalled-images?path='+encodeURIComponent(path),{method:'POST',headers:{'content-type':'image/png'},body:fresh}),deps);
 assert.equal(r.status,409);assert.equal((await r.json()).error,'recalled_reviewed_image_version_required');
 assert.deepEqual(bucket.data.get(key),old);assert.equal(db.raw.prepare('SELECT content_sha256 FROM content_recalled_question_images WHERE asset_path=?').get(path).content_sha256,sha(old));
});


test('once proposed media ledger is installed, registered paths cannot change bytes even before reviewer assignment',async()=>{
 const {db,bucket}=await fixture();
 // Other independent unrevised held draft with no review and a registered prompt image.
 const newId='UPYQ-000002',p='assets/IMG-000000000002.png',k='recalled/IMG-000000000002.png';
 const doc=JSON.parse(db.raw.prepare('SELECT document FROM content_recalled_question_drafts WHERE question_id=?').get(id).document);doc.id=newId;doc.questionImages=[p];
 db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,document,source,practice_eligible,staged_by) VALUES(?,?,?,?,0,?)').run(newId,doc.subject,JSON.stringify(doc),'fictional',owner);
 db.raw.prepare('INSERT INTO content_recalled_question_images(asset_path,object_key,mime_type,byte_size,content_sha256,uploaded_by) VALUES(?,?,?,?,?,?)').run(p,k,'image/png',old.length,sha(old),owner);
 bucket.data.set(k,old);bucket.put=async(k,b)=>{bucket.data.set(k,new Uint8Array(b));return {key:k};};
 const {handleContentRequest,allowedOriginSet}=await import('../src/server/content-d1-api.js');
 const res=await handleContentRequest(new Request('https://fiction.invalid/functions/v1/owner-api/nmc-preview/recalled-images?path='+encodeURIComponent(p),{method:'POST',headers:{'content-type':'image/png'},body:fresh}),
 {db,recalledMedia:bucket,allowedOrigins:allowedOriginSet(''),now:()=>date,authenticate:async()=>({userId:owner,aal:'aal2'})});
 assert.equal(res.status,409);assert.equal((await res.json()).error,'recalled_image_version_required');assert.deepEqual(bucket.data.get(k),old);
});
