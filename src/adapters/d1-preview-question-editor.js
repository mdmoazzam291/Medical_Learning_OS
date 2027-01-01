// Reuse the approved Admin-preview edit path; no promotion or learner publication.
import {editRecalledQuestion,readReviewerQuestion,recalledHistory} from './d1-recalled-release.js';
import {PrivateEditorError,hasPrivateRevisions} from './d1-private-question-editor.js';
import {sha256Hex} from '../domain/pg-jsonb.js';
const fail=(s,c)=>{throw new PrivateEditorError(s,'private_editor_'+c);};
const VERSION=/^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/;
const one=(db,sql,...p)=>db.prepare(sql).bind(...p).first();
async function preview(db,qv,{historical=false}={}){
 if(!await hasPrivateRevisions(db))fail(503,'migration_required');
 if(typeof qv!=='string'||!VERSION.test(qv))fail(400,'invalid_version');
 const q=await readReviewerQuestion(db,{questionVersionId:qv}).catch(()=>fail(404,'question_missing'));
 const latest=await one(db,'SELECT max(version) version FROM catalog_questions WHERE question_id=?',q.questionId);
 if(!historical&&(q.status!=='admin_preview'||q.version!==latest?.version))fail(409,'stale_or_ineligible');
 const v=await one(db,"SELECT show_name FROM content_question_credit_visibility_events WHERE lane='preview' AND question_id=? AND version_ref=? ORDER BY id DESC LIMIT 1",q.questionId,qv);
 const h=await recalledHistory(db,q.questionId);
 return {contractId:'private-question-editor-v1',lane:'preview',questionId:q.questionId,importId:null,subject:q.teaching?.label??'Recalled',version:q.version,digest:qv,document:q,showReviewerName:v?.show_name!==0,history:h.versions.map(x=>({version:x.version,digest:x.questionVersionId,reason:x.reason})),privateOnly:true,publishesToLearners:false};
}
export async function getPreviewEditor(db,versionRef){return preview(db,versionRef);}
export async function savePreviewEditor(db,x,actor,now){
 if(!x||Object.keys(x).sort().join(',')!=='baseDigest,changes,confirmPrivateUse,importId,lane,questionId,reason,requestId,showReviewerName'||x.lane!=='preview'||x.importId!==null||!VERSION.test(x.baseDigest??'')||x.questionId!==x.baseDigest.split('@')[0]||typeof x.requestId!=='string'||! /^[a-zA-Z0-9:_@.\-]{1,160}$/.test(x.requestId)||typeof x.showReviewerName!=='boolean'||x.confirmPrivateUse!==true)fail(400,'invalid_request');
 if(!await hasPrivateRevisions(db))fail(503,'migration_required');
 const requestDigest=await sha256Hex(JSON.stringify(x)),seen=await one(db,'SELECT * FROM content_question_credit_visibility_events WHERE request_id=?',x.requestId);
 if(seen){if(seen.actor!==actor||seen.request_digest!==requestDigest||seen.lane!=='preview'||seen.question_id!==x.questionId)fail(409,'request_conflict');return preview(db,seen.version_ref,{historical:true});}
 const current=await preview(db,x.baseDigest);
 const r=await editRecalledQuestion(db,{questionId:x.questionId,baseVersion:current.version,changes:x.changes,reason:x.reason,actor,now,creditVisibility:{showReviewerName:x.showReviewerName,requestId:x.requestId,requestDigest}}).catch(async()=>{const saved=await one(db,'SELECT * FROM content_question_credit_visibility_events WHERE request_id=?',x.requestId);if(saved?.actor===actor&&saved.request_digest===requestDigest)return {questionVersionId:saved.version_ref};fail(409,'preview_edit_reconcile');});
 return preview(db,r.questionVersionId,{historical:true});
}

export async function setPreviewCreditVisibility(db,x,actor,now){
 if(!x||Object.keys(x).sort().join(',')!=='baseDigest,importId,lane,questionId,requestId,showReviewerName'||x.lane!=='preview'||x.importId!==null||!VERSION.test(x.baseDigest??'')||x.questionId!==x.baseDigest.split('@')[0]||typeof x.requestId!=='string'||! /^[a-zA-Z0-9:_@.\-]{1,160}$/.test(x.requestId)||typeof x.showReviewerName!=='boolean')fail(400,'invalid_visibility');
 const q=await preview(db,x.baseDigest);
 const requestDigest=await sha256Hex(JSON.stringify(x)),seen=await one(db,'SELECT * FROM content_question_credit_visibility_events WHERE request_id=?',x.requestId);
 if(seen){if(seen.actor!==actor||seen.request_digest!==requestDigest)fail(409,'request_conflict');return q;}
 const r=await db.prepare(`INSERT INTO content_question_credit_visibility_events(lane,question_id,version_ref,show_name,actor,request_id,request_digest,recorded_at)
 SELECT 'preview',?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_version_id=? AND q.status='admin_preview' AND q.version=(SELECT max(version) FROM catalog_questions WHERE question_id=q.question_id))`).bind(x.questionId,x.baseDigest,x.showReviewerName?1:0,actor,x.requestId,requestDigest,now.toISOString(),x.baseDigest).run();
 if(r.meta?.changes!==1)fail(409,'stale_version');
 return preview(db,x.baseDigest);
}
