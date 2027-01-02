// Isolated candidate. Owner-only private revision storage; original source documents are never edited.
import {sha256Hex} from '../domain/pg-jsonb.js';
import {validateImport} from '../domain/content-library.js';
import {validateRecalledQuestion} from '../domain/recalled-question.js';
export class PrivateEditorError extends Error {constructor(status,code){super(code);this.status=status;this.code=code;}}
const fail=(status,code)=>{throw new PrivateEditorError(status,'private_editor_'+code);};
const one=(db,sql,...p)=>db.prepare(sql).bind(...p).first();
const all=async(db,sql,...p)=>(await db.prepare(sql).bind(...p).all()).results??[];
const S=/^[0-9a-f]{64}$/;
const ID=/^[a-zA-Z0-9:_@.\-]{1,160}$/;
const HELD=/^UPYQ-[0-9a-f]{6,34}$/;
const valid=(x,r=ID)=>typeof x==='string'&&r.test(x);
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
export async function hasPrivateRevisions(db){return !!await one(db,"SELECT 1 ok FROM sqlite_master WHERE type='table' AND name='content_private_question_revisions'");}
export async function activePrivateSnapshot(db,{lane,questionId,sourceRef,sourceDigest,baseline,knownRevision=undefined}){
 const digest=await sha256Hex(baseline);
 if(knownRevision===undefined&&!await hasPrivateRevisions(db))return {version:1,snapshot:baseline,digest};
 const row=knownRevision===undefined?await one(db,'SELECT * FROM content_private_question_revisions WHERE lane=? AND question_id=? ORDER BY version DESC LIMIT 1',lane,questionId):knownRevision;
 if(!row)return {version:1,snapshot:baseline,digest};
 if(row.source_ref!==sourceRef||row.source_digest!==sourceDigest||await sha256Hex(JSON.stringify([lane,questionId,row.version,row.parent_digest,row.snapshot]))!==row.digest)fail(409,'source_changed');
 return {version:row.version,snapshot:row.snapshot,digest:row.digest,show_name:row.show_name};
}
function identity(x){
 if(!x||!['held','original'].includes(x.lane)||!valid(x.questionId,x.lane==='held'?HELD:ID)||(x.lane==='original'?!valid(x.importId)||HELD.test(x.questionId):x.importId!==null))fail(400,'invalid_identity');
}
async function base(db,x){
 identity(x);
 if(x.lane==='held'){
  const r=await one(db,"SELECT document,subject FROM content_recalled_question_drafts d WHERE question_id=? AND practice_eligible=0 AND NOT EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=d.question_id)",x.questionId);
  if(!r)fail(409,'held_source_unavailable');
  let doc;try{doc=validateRecalledQuestion(JSON.parse(r.document));}catch{fail(409,'invalid_source');}
  if(doc.id!==x.questionId||doc.subject!==r.subject)fail(409,'invalid_source');
  return {sourceRef:x.questionId,sourceDigest:await sha256Hex(r.document),baseline:r.document,raw:r.document,subject:r.subject};
 }
 const r=await one(db,"SELECT manifest,digest FROM content_library_imports WHERE import_id=? AND status='draft'",x.importId);
 if(!r||await sha256Hex(r.manifest)!==r.digest)fail(409,'original_source_unavailable');
 let m;try{m=JSON.parse(r.manifest);validateImport(m);}catch{fail(409,'invalid_source');}
 const q=m.questions.find(q=>q.questionId===x.questionId);
 if(!q||q.origins.length||m.importId!==x.importId)fail(409,'invalid_source');
 const collision=await one(db,`SELECT EXISTS(SELECT 1 FROM catalog_questions WHERE question_id=?) OR EXISTS(SELECT 1 FROM content_recalled_question_drafts WHERE question_id=?) OR EXISTS(SELECT 1 FROM content_library_imports i,json_each(i.manifest,'$.questions') j WHERE i.import_id<>? AND i.status='draft' AND json_extract(j.value,'$.questionId')=?) conflict`,x.questionId,x.questionId,x.importId,x.questionId);
 if(collision?.conflict)fail(409,'identity_collision');
 const sources=q.sourceIds.map(id=>m.sources.find(s=>s.sourceId===id));if(sources.some(s=>!s))fail(409,'invalid_source');
 return {sourceRef:x.importId,sourceDigest:r.digest,baseline:JSON.stringify({question:q,sources}),raw:r.manifest,manifest:m,subject:q.classification.subjects.join(', ')};
}
const receipt=(x,b,t)=>({contractId:'private-question-editor-v1',lane:x.lane,questionId:x.questionId,importId:x.importId,subject:b.subject,version:t.version,digest:t.digest,document:JSON.parse(t.snapshot),showReviewerName:t.show_name!==0,privateOnly:true,publishesToLearners:false});
export async function getPrivateEditor(db,x){
 if(!await hasPrivateRevisions(db))fail(503,'migration_required');
 const b=await base(db,x),current=await activePrivateSnapshot(db,{...x,...b});let t=current;
 if(x.version!==undefined&&x.version!==null){
  const n=Number(x.version);if(!Number.isSafeInteger(n)||n<1||String(n)!==String(x.version))fail(400,'invalid_version');
  if(n!==current.version){
   if(n===1)t=await activePrivateSnapshot(db,{...x,...b,knownRevision:null});
   else{const row=await one(db,'SELECT * FROM content_private_question_revisions WHERE lane=? AND question_id=? AND version=?',x.lane,x.questionId,n);if(!row)fail(404,'version_missing');t=await activePrivateSnapshot(db,{...x,...b,knownRevision:row});}
  }
 }
 const history=await all(db,'SELECT version,digest,parent_digest parentDigest,reason,created_at createdAt FROM content_private_question_revisions WHERE lane=? AND question_id=? ORDER BY version DESC LIMIT 40',x.lane,x.questionId);
 const v=await one(db,'SELECT show_name FROM content_question_credit_visibility_events WHERE lane=? AND question_id=? AND version_ref=? ORDER BY id DESC LIMIT 1',x.lane,x.questionId,t.digest);
 return {...receipt(x,b,{...t,show_name:v?.show_name??t.show_name}),isCurrent:current.digest===t.digest,currentVersion:current.version,history:[...history,{version:1,digest:await sha256Hex(b.baseline),reason:'Frozen source record'}]};
}
function edited(x,b,t){
 const obj=JSON.parse(t.snapshot),q=x.lane==='held'?obj:obj.question,c=x.changes;
 if(!c||typeof c!=='object'||Array.isArray(c)||!Object.keys(c).length)fail(400,'invalid_changes');
 const allow=x.lane==='held'?['stem','options','answerKey','explanation']:['stem','options','answerOptionId','explanation'];
 if(Object.keys(c).some(k=>!allow.includes(k)))fail(400,'unsupported_field');
 // Option IDs and cardinality preserved; a different answer remains proposed, not medical validation.
 if(c.options&&(!Array.isArray(c.options)||c.options.length!==q.options.length||c.options.some((o,i)=>!o||o[x.lane==='held'?'id':'optionId']!==q.options[i][x.lane==='held'?'id':'optionId'])))fail(400,'option_identity');
 const nq={...q,...c};
 // Derived AI claims are not silently carried into edited educational content.
 if(x.lane==='held'){delete nq.enrichment;if('explanation' in c)nq.explanationSource={kind:'unknown'};}
 else delete nq.intelligence;
 try{
  if(x.lane==='held')validateRecalledQuestion(nq);
  else validateImport({...b.manifest,questions:b.manifest.questions.map(old=>old.questionId===x.questionId?nq:old)});
 }catch{fail(400,'invalid_document');}
 const snapshot=JSON.stringify(x.lane==='held'?nq:{...obj,question:nq});
 if(snapshot===t.snapshot)fail(400,'no_change');
 return snapshot;
}
export async function savePrivateRevision(db,x,actor,now){
 if(!keys(x,'baseDigest,changes,confirmPrivateUse,importId,lane,questionId,reason,requestId,showReviewerName')||x.confirmPrivateUse!==true||typeof x.showReviewerName!=='boolean'||!valid(x.baseDigest,S)||!valid(x.requestId)||typeof x.reason!=='string'||x.reason.trim().length<10||x.reason.length>300||!valid(actor))fail(400,'invalid_request');
 if(!await hasPrivateRevisions(db))fail(503,'migration_required');
 const requestJson=JSON.stringify(x),stored=await one(db,'SELECT * FROM content_private_question_revisions WHERE request_id=?',x.requestId);
 const b=await base(db,x);
 if(stored){if(stored.actor!==actor||stored.request_json!==requestJson||stored.source_digest!==b.sourceDigest)fail(409,'request_conflict');return receipt(x,b,stored);}
 const t=await activePrivateSnapshot(db,{...x,...b});
 if(t.digest!==x.baseDigest)fail(409,'stale_version');
 const snapshot=edited(x,b,t),version=t.version+1,digest=await sha256Hex(JSON.stringify([x.lane,x.questionId,version,t.digest,snapshot]));
 const sourceGuard=x.lane==='held'?"EXISTS(SELECT 1 FROM content_recalled_question_drafts d WHERE d.question_id=? AND d.document=? AND d.practice_eligible=0 AND NOT EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=d.question_id))":"EXISTS(SELECT 1 FROM content_library_imports WHERE import_id=? AND manifest=? AND status='draft') AND NOT EXISTS(SELECT 1 FROM catalog_questions WHERE question_id=?) AND NOT EXISTS(SELECT 1 FROM content_recalled_question_drafts WHERE question_id=?) AND NOT EXISTS(SELECT 1 FROM content_library_imports i,json_each(i.manifest,'$.questions') j WHERE i.import_id<>? AND i.status='draft' AND json_extract(j.value,'$.questionId')=?)";
 try{
  const ins=await db.prepare(`INSERT INTO content_private_question_revisions(lane,question_id,source_ref,source_digest,version,parent_digest,snapshot,digest,request_id,request_json,actor,reason,created_at,show_name)
   SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${sourceGuard} AND coalesce((SELECT max(version) FROM content_private_question_revisions WHERE lane=? AND question_id=?),1)=?`).bind(x.lane,x.questionId,b.sourceRef,b.sourceDigest,version,t.digest,snapshot,digest,x.requestId,requestJson,actor,x.reason.trim(),now.toISOString(),x.showReviewerName?1:0,b.sourceRef,b.raw,...(x.lane==='original'?[x.questionId,x.questionId,b.sourceRef,x.questionId]:[]),x.lane,x.questionId,t.version).run();
  if(ins.meta?.changes!==1)fail(409,'stale_version');
 }catch(e){const saved=await one(db,'SELECT * FROM content_private_question_revisions WHERE request_id=?',x.requestId);if(saved?.actor===actor&&saved.request_json===requestJson&&saved.source_digest===b.sourceDigest)return receipt(x,b,saved);if(e instanceof PrivateEditorError)throw e;fail(409,'revision_conflict');}
 return receipt(x,b,{version,snapshot,digest,show_name:x.showReviewerName?1:0});
}

// Visibility-only settings are append-only and target the exact current version. No reviewer name is sent.
export async function setPrivateCreditVisibility(db,x,actor,now){
 if(!keys(x,'baseDigest,importId,lane,questionId,requestId,showReviewerName')||!valid(x.baseDigest,S)||!valid(x.requestId)||typeof x.showReviewerName!=='boolean'||!valid(actor))fail(400,'invalid_visibility');
 const current=await getPrivateEditor(db,x);
 if(current.digest!==x.baseDigest)fail(409,'stale_version');
 const existing=await one(db,'SELECT * FROM content_question_credit_visibility_events WHERE request_id=?',x.requestId);
 const show=x.showReviewerName?1:0;
 if(existing){if(existing.actor!==actor||existing.lane!==x.lane||existing.question_id!==x.questionId||existing.version_ref!==x.baseDigest||existing.show_name!==show)fail(409,'request_conflict');return {...current,showReviewerName:x.showReviewerName};}
 const r=await db.prepare(`INSERT INTO content_question_credit_visibility_events(lane,question_id,version_ref,show_name,actor,request_id,recorded_at)
 SELECT ?,?,?,?,?,?,? WHERE coalesce((SELECT digest FROM content_private_question_revisions WHERE lane=? AND question_id=? ORDER BY version DESC LIMIT 1),?)=?`).bind(x.lane,x.questionId,x.baseDigest,show,actor,x.requestId,now.toISOString(),x.lane,x.questionId,x.baseDigest,x.baseDigest).run();
 if(r.meta?.changes!==1)fail(409,'stale_version');
 return {...current,showReviewerName:x.showReviewerName};
}

const decisionInsert = `INSERT INTO private_owner_decisions(id,lane,question_id,source_ref,source_digest,revision,digest,actor,authority,scope,
 operation_id,fingerprint,previous,event,category,reason)
SELECT (SELECT coalesce(max(id),0)+1 FROM private_owner_decisions),?,?,?,?,?,?,?,'owner','private_text_only',?,?,?,?,?,?
WHERE NOT EXISTS(SELECT 1 FROM catalog_questions WHERE question_id=?)
 AND NOT EXISTS(SELECT 1 FROM content_library_imports i,json_each(i.manifest,'$.questions') j
 WHERE i.status='draft' AND (?='held' OR i.import_id<>?) AND json_extract(j.value,'$.questionId')=?)
 AND ((?='held' AND EXISTS(SELECT 1 FROM content_recalled_question_drafts
    WHERE question_id=? AND document=? AND practice_eligible=0))
 OR (?='original' AND NOT EXISTS(SELECT 1 FROM content_recalled_question_drafts WHERE question_id=?)
 AND EXISTS(SELECT 1 FROM content_library_imports i,json_each(i.manifest,'$.questions') j
    WHERE i.import_id=? AND i.status='draft' AND i.digest=? AND i.manifest=?
    AND json_extract(j.value,'$.questionId')=? AND json_array_length(j.value,'$.origins')=0)))
RETURNING id,recorded_at;
`;
export async function ownerDecision(db,x,actor,write=false){
 const fields='importId,lane,questionId';
 if(!valid(actor)||!keys(x,write?'category,digest,event,importId,lane,operationId,previous,questionId,reason,sourceDigest,version':fields))fail(400,'invalid_decision');
 identity(x);
 if(!await one(db,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='private_owner_decisions'"))fail(503,'migration_required');
 const scope={lane:x.lane,questionId:x.questionId,importId:x.importId};
 const b=await base(db,scope);
 const t=await activePrivateSnapshot(db,{...scope,...b});
 const doc=JSON.parse(t.snapshot);
 const media=x.lane==='held' && (doc.questionImages?.length||doc.explanationImages?.length);
 const pins={...scope,sourceDigest:b.sourceDigest,version:t.version,digest:t.digest};
 const receipt={contractId:'private-owner-decision-v1',privateOnly:true,publishesToLearners:false,...pins};
 if(!write){
  const rows=await all(db,'SELECT id,event,category,reason,actor,recorded_at FROM private_owner_decisions WHERE lane=? AND question_id=? AND source_ref=? AND source_digest=? AND revision=? AND digest=? ORDER BY id DESC LIMIT 11',x.lane,x.questionId,b.sourceRef,b.sourceDigest,t.version,t.digest);
  return {...receipt,previous:rows[0]?.id??0,canInspect:!media,history:rows.slice(0,10),more:rows.length>10};
 }
 const {operationId:op,previous:prev,event,category,reason}=x;
 if(!valid(op)||!Number.isSafeInteger(prev)||prev<0||typeof reason!=='string'||reason.length>1200||reason!==reason.trim()||
    !['inspect','correct','withdraw'].includes(event)||(event==='inspect'?reason!==''||media:!reason)||
    (event==='correct'?!['key','stimulus','explanation','evidence','wording'].includes(category):category!=='')||
    (event==='withdraw'&&!prev))fail(400,'invalid_action');
 const fp=await sha256Hex(JSON.stringify([actor,x.lane,x.questionId,x.importId,x.version,x.digest,x.sourceDigest,prev,event,category,reason]));
 const replay=async()=>{
  const old=await one(db,'SELECT id,actor,fingerprint,recorded_at FROM private_owner_decisions WHERE operation_id=?',op);
  if(!old)return null;
  if(old.actor!==actor||old.fingerprint!==fp)fail(409,'operation_conflict');
  return {...receipt,id:old.id,recorded_at:old.recorded_at,replay:true};
 };
 if(t.version!==x.version||t.digest!==x.digest||b.sourceDigest!==x.sourceDigest)fail(409,'stale_decision');
 const seen=await replay();if(seen)return seen;
 const args={lane:x.lane,qid:x.questionId,src:b.sourceRef,base:b.sourceDigest,rev:t.version,digest:t.digest,actor,op,fp,prev,event,category,reason,raw:b.raw};
 let saved;
 try{saved=await one(db,decisionInsert,...['lane', 'qid', 'src', 'base', 'rev', 'digest', 'actor', 'op', 'fp', 'prev', 'event', 'category', 'reason', 'qid', 'lane', 'src', 'qid', 'lane', 'qid', 'raw', 'lane', 'qid', 'src', 'base', 'raw', 'qid'].map(k=>args[k]));}
 catch(err){
  const old=await replay();if(old)return old;
  if(!String(err).includes('decision_conflict'))throw err;
 }
 if(!saved)fail(409,'stale_decision');
 return {...receipt,...saved,replay:false};
}

// Restore visibility only. Reuse the assignment, its due date and all prior exposure.
export async function changeReviewAccess(db,x,actor,now){
 if(!valid(actor)||!keys(x,'action,assignmentId,confirm,digest,importId,lane,previous,questionId,reason,reviewerId')||
    x.confirm!==true||!['restore','close'].includes(x.action)||!Number.isSafeInteger(x.previous)||x.previous<0||
    !valid(x.digest,S)||!valid(x.reviewerId)||!Number.isSafeInteger(x.assignmentId)||x.assignmentId<1||
    typeof x.reason!=='string'||!x.reason.trim()||x.reason.length>400)fail(400,'invalid_access');
 identity(x);
 const held=x.lane==='held',table=held?'recalled_held_review_assignments':'original_draft_review_assignments';
 const a=await one(db,`SELECT * FROM ${table} WHERE id=? AND reviewer_id=? AND digest=? AND question_id=?`,x.assignmentId,x.reviewerId,x.digest,x.questionId);
 if(!a||(!held&&x.importId!==a.import_id))fail(409,'assignment_changed');
 let guard='1',args=[];
 if(x.action==='restore'){
  const b=await base(db,x);
  const t=await activePrivateSnapshot(db,{...x,...b});
  if(a.snapshot!==t.snapshot)fail(409,'snapshot_changed');
  if(held){
   const doc=JSON.parse(t.snapshot);
   if(doc.questionImages?.length||doc.explanationImages?.length||a.media!=='[]'||a.revision_digest!==(t.version>1?t.digest:null))fail(409,'media_or_revision');
   guard='EXISTS(SELECT 1 FROM content_recalled_question_drafts WHERE question_id=? AND document=? AND practice_eligible=0)';
   args=[x.questionId,b.raw];
  }else{
   if(a.import_digest!==b.sourceDigest||a.digest!==t.digest)fail(409,'import_changed');
   guard="EXISTS(SELECT 1 FROM content_library_imports WHERE import_id=? AND digest=? AND status='draft' AND manifest=?) AND NOT EXISTS(SELECT 1 FROM content_recalled_question_drafts WHERE question_id=?)";
   args=[x.importId,b.sourceDigest,b.raw,x.questionId];
  }
  guard+=` AND NOT EXISTS(SELECT 1 FROM catalog_questions WHERE question_id=?)
   AND NOT EXISTS(SELECT 1 FROM content_library_imports i,json_each(i.manifest,'$.questions') j
    WHERE i.status='draft' AND i.import_id IS NOT ? AND json_extract(j.value,'$.questionId')=?)
   AND coalesce((SELECT max(version) FROM content_private_question_revisions WHERE lane=? AND question_id=?),1)=?
   AND EXISTS(SELECT 1 FROM recalled_reviewers WHERE user_id=? AND active=1 AND agreed_at IS NOT NULL AND (away_until IS NULL OR away_until<?))`;
  args.push(x.questionId,x.importId,x.questionId,x.lane,x.questionId,t.version,x.reviewerId,now.toISOString().slice(0,10));
 }
 let row;
 try{
  row=await one(db,`INSERT INTO private_review_access(lane,assignment_id,digest,action,previous,actor,reason,recorded_at)
   SELECT ?,?,?,?,?,?,?,? WHERE ${guard} RETURNING id`,x.lane,x.assignmentId,x.digest,x.action,x.previous,actor,x.reason.trim(),now.toISOString(),...args);
 }catch(e){if(!String(e).includes('access_conflict'))throw e;}
 if(!row)fail(409,'access_conflict');
 return {contractId:'private-review-access-v1',lane:x.lane,assignmentId:x.assignmentId,action:x.action,accessHead:row.id,privateOnly:true,publishesToLearners:false};
}
