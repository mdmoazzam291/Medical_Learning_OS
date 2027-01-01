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
