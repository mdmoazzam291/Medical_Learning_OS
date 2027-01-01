// Proposed private candidate ledger only. No active media substitution, catalogue,
// learner eligibility or medical approval. Existing image and 0027 holds remain.
import {sha256Hex} from '../domain/pg-jsonb.js';
import {activePrivateSnapshot} from './d1-private-question-editor.js';
import {validateRecalledQuestion} from '../domain/recalled-question.js';
import {ASSET_PATH,objectKey,MAX_IMAGE_BYTES,sniffImageType} from '../domain/recalled-images.js';
const SHA=/^[0-9a-f]{64}$/,QID=/^UPYQ-[0-9a-f]{6,34}$/,QVER=/^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/;
const REF=/^[a-zA-Z0-9:_.@/-]{1,240}$/;
const one=(db,sql,...p)=>db.prepare(sql).bind(...p).first();
const all=async(db,sql,...p)=>(await db.prepare(sql).bind(...p).all()).results??[];
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys;
const ref=v=>typeof v==='string'&&REF.test(v);
const text=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export class PrivateMediaError extends Error{constructor(status,code){super(code);this.status=status;this.code=code;}}
const fail=(status,code)=>{throw new PrivateMediaError(status,'private_media_'+code);};
const bad=()=>fail(400,'invalid'),stale=()=>fail(409,'stale_or_conflict'),missing=()=>fail(503,'unavailable');
export function privateMediaKey(sha){if(!SHA.test(sha??''))bad();return 'private-question-media/v1/'+sha;}
async function present(db){
 const n=await one(db,"SELECT count(*) n FROM sqlite_master WHERE type='table' AND name IN('content_private_media_candidates','content_private_media_events')");
 if(n?.n!==2)fail(503,'migration_required');
}
function identity(x){
 if(!x||!QID.test(x.questionId??'')||!['held','preview'].includes(x.lane)||
 (x.lane==='held'?!SHA.test(x.versionRef??''):!QVER.test(x.versionRef??'')||x.versionRef.split('@')[0]!==x.questionId)||
 !['prompt','explanation'].includes(x.role)||!Number.isSafeInteger(x.position)||x.position<0||x.position>5)bad();
}
const validMedia=m=>m&&ASSET_PATH.test(m.path??'')&&m.key===objectKey(m.path)&&SHA.test(m.sha256??'')&&
 Number.isSafeInteger(m.size)&&m.size>0&&m.size<=MAX_IMAGE_BYTES&&/^image\/(png|jpeg|webp|gif)$/.test(m.mime??'');
const scope=x=>[x.lane,x.questionId,x.versionRef,x.role,x.position];
const latest=(db,x)=>one(db,`SELECT * FROM content_private_media_candidates WHERE lane=? AND question_id=? AND version_ref=? AND role=? AND position=? ORDER BY seq DESC LIMIT 1`,...scope(x));
const fromRow=r=>({lane:r.lane,questionId:r.question_id,versionRef:r.version_ref,role:r.role,position:r.position});
const slotOrder=(a,b)=>(a.role==='prompt'?0:1)-(b.role==='prompt'?0:1)||a.position-b.position;
async function base(db,x){
 identity(x);
 let raw,slots,version,draftSnapshot=null,binding=null,expected;
 if(x.lane==='held'){
  const d=await one(db,`SELECT d.document,d.subject FROM content_recalled_question_drafts d WHERE question_id=? AND practice_eligible=0 AND NOT EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=d.question_id)`,x.questionId);
  if(!d)stale();
  const t=await activePrivateSnapshot(db,{lane:'held',questionId:x.questionId,sourceRef:x.questionId,sourceDigest:await sha256Hex(d.document),baseline:d.document});
  if(t.digest!==x.versionRef)stale();
  let q;try{q=validateRecalledQuestion(JSON.parse(t.snapshot));}catch{stale();}
  if(q.id!==x.questionId||q.subject!==d.subject)stale();
  expected=[...q.questionImages.map((path,position)=>({path,role:'prompt',position})),...q.explanationImages.map((path,position)=>({path,role:'explanation',position}))];
  slots=await all(db,`SELECT x.asset_path path,x.role,x.position,r.object_key key,r.content_sha256 sha256,r.byte_size size,r.mime_type mime FROM content_recalled_question_draft_images x LEFT JOIN content_recalled_question_images r ON r.asset_path=x.asset_path WHERE x.question_id=?`,x.questionId);
  draftSnapshot=t.snapshot;binding=t.version>1?t.digest:null;version=t.version;
  raw=[d.document,t.snapshot,binding];
 }else{
  const q=await one(db,`SELECT q.* FROM catalog_questions q WHERE q.question_version_id=? AND q.status='admin_preview' AND q.version=(SELECT max(v.version) FROM catalog_questions v WHERE v.question_id=q.question_id)`,x.versionRef);
  if(!q||q.question_id!==x.questionId||JSON.parse(q.provenance??'null')?.kind!=='recalled_pyq')stale();
  slots=await all(db,`SELECT x.asset_path path,x.role,x.position,r.object_key key,r.content_sha256 sha256,r.byte_size size,r.mime_type mime FROM catalog_question_recalled_images x LEFT JOIN content_recalled_question_images r ON r.asset_path=x.asset_path WHERE x.question_version_id=?`,x.versionRef);
  expected=slots.map(({path,role,position})=>({path,role,position}));
  const teaching=await one(db,'SELECT * FROM catalog_question_teaching WHERE question_version_id=?',x.versionRef);
  const concepts=await all(db,'SELECT * FROM catalog_question_concepts WHERE question_version_id=? ORDER BY position',x.versionRef);
  const sources=await all(db,'SELECT * FROM catalog_question_sources WHERE question_version_id=? ORDER BY source_id',x.versionRef);
  raw=[q,teaching,concepts,sources];version=q.version;
 }
 slots.sort(slotOrder);expected.sort(slotOrder);
 if(slots.length!==expected.length||slots.length>12||slots.some((s,i)=>!validMedia(s)||s.path!==expected[i].path||s.role!==expected[i].role||s.position!==expected[i].position||!['prompt','explanation'].includes(s.role)||s.position<0||s.position>5)||
  new Set(slots.map(s=>s.role+':'+s.position)).size!==slots.length)stale();
 const old=slots.find(s=>s.role===x.role&&s.position===x.position);if(!old)stale();
 const mutations=[];
 for(const s of slots){const meta=await one(db,`SELECT r.uploaded_at,r.uploaded_by,
 (SELECT max(e.id) FROM content_recalled_image_flag_events e WHERE e.asset_path=r.asset_path) flag_epoch
 FROM content_recalled_question_images r WHERE r.asset_path=?`,s.path);if(!meta)stale();mutations.push(meta);}
 return {pin:await sha256Hex(JSON.stringify([x.lane,x.questionId,x.versionRef,raw,slots,mutations])),slots,old,version,draftSnapshot,binding};
}
async function bytesAt(bucket,key,size,digest,mime){
 if(!bucket?.get)missing();const o=await bucket.get(key);
 if(!o||o.size!==size||size<1||size>MAX_IMAGE_BYTES)stale();
 const b=new Uint8Array(await o.arrayBuffer());if(b.length!==size||sniffImageType(b)!==mime||await hash(b)!==digest)stale();return b;
}
async function archive(bucket,b,digest,mime){
 if(!bucket?.get||!bucket?.put)missing();
 const key=privateMediaKey(digest);
 const current=await bucket.get(key);
 if(!current)await bucket.put(key,b,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:mime},customMetadata:{sha256:digest}});
 // Conditional create may lose a race. The existing exact bytes are the only safe retry.
 await bytesAt(bucket,key,b.length,digest,mime);
}
const staged=r=>({contractId:'private-media-candidate-v1',status:'private_candidate',candidateId:r.candidate_id,requestId:r.request_id,lane:r.lane,questionId:r.question_id,versionRef:r.version_ref,role:r.role,position:r.position,oldSha256:r.old_sha256,newSha256:r.new_sha256,oldAuthorityRef:r.old_authority_ref,newAuthorityRef:r.new_authority_ref,previousCandidateId:r.previous_candidate_id,privateOnly:true,publishesToLearners:false,clinicalApproval:false});
export async function stagePrivateMedia(db,bucket,input,candidate,actor,now){
 if(!exact(input,'confirmPrivateStorage,expectedPrevious,lane,newAuthorityRef,oldAuthorityRef,oldSha256,position,questionId,requestId,role,versionRef')||input.confirmPrivateStorage!==true||!ref(input.requestId)||!ref(input.oldAuthorityRef)||!ref(input.newAuthorityRef)||!ref(actor)||!SHA.test(input.oldSha256??'')||
 !(input.expectedPrevious===null||SHA.test(input.expectedPrevious??''))||!(candidate instanceof Uint8Array)||candidate.length<1||candidate.length>MAX_IMAGE_BYTES)bad();
 identity(input);const mime=sniffImageType(candidate);if(!mime)bad();await present(db);
 const newSha=await hash(candidate);
 const requestDigest=await sha256Hex(JSON.stringify([actor,input.lane,input.questionId,input.versionRef,input.role,input.position,input.oldSha256,input.expectedPrevious,input.requestId,input.oldAuthorityRef,input.newAuthorityRef,newSha]));
 const prior=await one(db,'SELECT * FROM content_private_media_candidates WHERE request_id=?',input.requestId);
 if(prior){if(prior.actor!==actor||prior.request_digest!==requestDigest)stale();return staged(prior);}
 const b=await base(db,input);
 if(b.old.sha256!==input.oldSha256||(await latest(db,input))?.candidate_id!==(input.expectedPrevious??undefined))stale();
 const original=await bytesAt(bucket,b.old.key,b.old.size,b.old.sha256,b.old.mime);
 if(newSha===b.old.sha256){
  if(!original.every((n,i)=>n===candidate[i])||original.length!==candidate.length)stale();
  if((await base(db,input)).pin!==b.pin)stale();
  return {contractId:'private-media-candidate-v1',status:'identical',oldSha256:newSha,privateOnly:true,publishesToLearners:false,clinicalApproval:false};
 }
 // Preserve exact old bytes before storing the candidate. No existing legacy key is ever modified.
 await archive(bucket,original,b.old.sha256,b.old.mime);await archive(bucket,candidate,newSha,mime);
 if((await base(db,input)).pin!==b.pin)stale();
 const candidateId=await sha256Hex(JSON.stringify([requestDigest,b.pin]));
 try{
  await db.prepare(`INSERT INTO content_private_media_candidates(candidate_id,lane,question_id,version_ref,base_pin,role,position,previous_candidate_id,old_sha256,new_sha256,old_mime,new_mime,old_size,new_size,old_authority_ref,new_authority_ref,actor,request_id,request_digest,recorded_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(candidateId,input.lane,input.questionId,input.versionRef,b.pin,input.role,input.position,input.expectedPrevious,b.old.sha256,newSha,b.old.mime,mime,b.old.size,candidate.length,input.oldAuthorityRef,input.newAuthorityRef,actor,input.requestId,requestDigest,now.toISOString()).run();
 }catch{const saved=await one(db,'SELECT * FROM content_private_media_candidates WHERE request_id=?',input.requestId);if(saved?.actor===actor&&saved.request_digest===requestDigest)return staged(saved);stale();}
 const saved=await one(db,'SELECT * FROM content_private_media_candidates WHERE candidate_id=?',candidateId);
 if(!saved)stale();
 // A cross-system interruption or base change leaves a historical private proposal only.
 if((await base(db,input)).pin!==b.pin)stale();
 return staged(saved);
}
async function candidateRow(db,candidateId){await present(db);if(!SHA.test(candidateId??''))bad();const r=await one(db,'SELECT * FROM content_private_media_candidates WHERE candidate_id=?',candidateId);if(!r)fail(404,'not_found');return r;}
async function reviewMatches(db,r,b,assignmentId){
 if(r.lane!=='held'||!Number.isSafeInteger(assignmentId)||assignmentId<1)return false;
 const a=await one(db,`SELECT a.*,v.verdict,n.option_id,n.confidence,rv.active,rv.agreed_at,rv.verified_at,rv.registration_no,EXISTS(SELECT 1 FROM recalled_held_review_withdrawals w WHERE w.assignment_id=a.id) withdrawn
 FROM recalled_held_review_assignments a JOIN recalled_held_review_verdicts v ON v.assignment_id=a.id JOIN recalled_held_review_answers n ON n.assignment_id=a.id JOIN recalled_reviewers rv ON rv.user_id=a.reviewer_id WHERE a.id=? AND a.question_id=?`,assignmentId,r.question_id);
 if(!a||a.withdrawn||a.active!==1||!a.agreed_at||!a.verified_at||!a.registration_no||a.verdict!=='no_concern'||!a.option_id||a.confidence===1||a.snapshot!==b.draftSnapshot||(a.revision_digest??null)!==b.binding)return false;
 // Match the entire frozen historic media set, not just the selected picture.
 let oldMedia;try{oldMedia=JSON.parse(a.media).sort(slotOrder);}catch{return false;}
 if(JSON.stringify(oldMedia)!==JSON.stringify(b.slots))return false;
 const digest=await sha256Hex(JSON.stringify(b.binding?[a.snapshot,a.media,b.binding]:[a.snapshot,a.media]));
 if(digest!==a.digest)return false;
 // Every current assignment on that exact snapshot must be answered, positively reviewed, and nonwithdrawn.
 const other=await one(db,`SELECT 1 blocked FROM recalled_held_review_assignments a LEFT JOIN recalled_held_review_verdicts v ON v.assignment_id=a.id
 WHERE a.question_id=? AND a.snapshot=? AND a.media=? AND a.revision_digest IS ?
 AND NOT EXISTS(SELECT 1 FROM recalled_held_review_withdrawals w WHERE w.assignment_id=a.id)
 AND (v.verdict IS NULL OR v.verdict<>'no_concern') LIMIT 1`,r.question_id,b.draftSnapshot,a.media,b.binding);
 if(other)return false;
 const evidence=await all(db,`SELECT a.id,a.digest,a.reviewer_id,n.answered_at,n.option_id,n.confidence,v.verdict,v.recorded_at,w.recorded_at withdrawn,
 rv.active,rv.agreed_at,rv.verified_at,rv.registration_no,
 (SELECT max(e.id) FROM recalled_reviewer_events e WHERE e.user_id=a.reviewer_id) reviewer_epoch
 FROM recalled_held_review_assignments a LEFT JOIN recalled_held_review_answers n ON n.assignment_id=a.id LEFT JOIN recalled_held_review_verdicts v ON v.assignment_id=a.id
 LEFT JOIN recalled_held_review_withdrawals w ON w.assignment_id=a.id LEFT JOIN recalled_reviewers rv ON rv.user_id=a.reviewer_id
 WHERE a.question_id=? AND a.snapshot=? AND a.media=? AND a.revision_digest IS ? ORDER BY a.id`,r.question_id,b.draftSnapshot,a.media,b.binding);
 return sha256Hex(JSON.stringify(evidence));
}
const lastEvent=(db,candidateId)=>one(db,'SELECT * FROM content_private_media_events WHERE candidate_id=? ORDER BY id DESC LIMIT 1',candidateId);
async function bytesIntact(bucket,r){await bytesAt(bucket,privateMediaKey(r.old_sha256),r.old_size,r.old_sha256,r.old_mime);await bytesAt(bucket,privateMediaKey(r.new_sha256),r.new_size,r.new_sha256,r.new_mime);}
export async function privateMediaStatus(db,bucket,candidateId){
 const r=await candidateRow(db,candidateId),x=fromRow(r),e=await lastEvent(db,candidateId);
 const latestRow=await latest(db,x);let b=null;try{b=await base(db,x);}catch{}
 let current=latestRow?.candidate_id===candidateId&&b?.pin===r.base_pin;
 let intact=false;if(current)try{await bytesIntact(bucket,r);intact=true;}catch{}
 let reviewApplicability='not_verified',ownerChecked=false;
 if(e?.kind==='revoke')reviewApplicability='revoked';
 else if(!current||!intact)reviewApplicability='recheck_required';
 else if(e?.kind==='material'||e?.kind==='uncertain')reviewApplicability='recheck_required';
 else if(e?.kind==='equivalent'||e?.kind==='owner_check'){
  const eq=e.kind==='equivalent'?e:await one(db,'SELECT * FROM content_private_media_events WHERE id=? AND candidate_id=? AND kind=\'equivalent\'',e.previous_event_id,candidateId);
  let payload;try{payload=JSON.parse(eq?.payload??'null');}catch{}
  let matches=!!payload&&SHA.test(payload.reviewAuthorityPin??'')&&(await reviewMatches(db,r,b,payload.reviewAssignmentId))===payload.reviewAuthorityPin;
  if(matches)try{for(const s of b.slots)await bytesAt(bucket,s.key,s.size,s.sha256,s.mime);const after=await base(db,x);matches=after.pin===b.pin&&(await reviewMatches(db,r,after,payload.reviewAssignmentId))===payload.reviewAuthorityPin;}catch{matches=false;}
  reviewApplicability=matches?'proposed_equivalent':'recheck_required';ownerChecked=matches&&e.kind==='owner_check';
 }
 // Recheck proposal/event cursor after asynchronous object reads. Stale data never offers a live decision.
 const end=await lastEvent(db,candidateId),last=await latest(db,x);
 if((end?.id??0)!==(e?.id??0)||last?.candidate_id!==candidateId){current=false;reviewApplicability=e?.kind==='revoke'?'revoked':'recheck_required';ownerChecked=false;}
 return {...staged(r),current,archiveVerified:intact,eventId:e?.id??0,reviewApplicability,ownerChecked,sourceAuthority:'owner_recorded_not_independently_verified',referenceAuthorityVerified:false,independentMedicalApproval:false};
}
export async function recordPrivateMediaDecision(db,bucket,input,actor,now){
 if(!input||!SHA.test(input.candidateId??'')||!Number.isSafeInteger(input.expectedEvent)||input.expectedEvent<0||!ref(input.requestId)||!ref(actor)||!['equivalent','material','uncertain','owner_check','revoke'].includes(input.kind))bad();
 const common='candidateId,expectedEvent,kind,requestId';
 if(input.kind==='equivalent'){
  if(!exact(input,'candidateId,expectedEvent,kind,newAuthorityRef,oldAuthorityRef,requestId,reviewAssignmentId,risk,sameMeaning,verificationRef,verifierRef')||!Number.isSafeInteger(input.reviewAssignmentId)||input.reviewAssignmentId<1||input.risk!=='nonclinical'||input.sameMeaning!==true||!ref(input.oldAuthorityRef)||!ref(input.newAuthorityRef)||!ref(input.verificationRef)||!ref(input.verifierRef)||input.verifierRef===actor)bad();
 }else if(input.kind==='owner_check'){if(!exact(input,'candidateId,confirmExactVersion,expectedEvent,kind,requestId')||input.confirmExactVersion!==true)bad();}
 else if(!exact(input,common.replace('requestId','reason,requestId'))||!text(input.reason,400))bad();
 const r=await candidateRow(db,input.candidateId);
 const requestDigest=await sha256Hex(JSON.stringify([actor,Object.keys(input).sort().map(k=>[k,input[k]])]));
 const old=await one(db,'SELECT * FROM content_private_media_events WHERE request_id=?',input.requestId);
 if(old){if(old.actor!==actor||old.request_digest!==requestDigest||old.candidate_id!==r.candidate_id)stale();return {...await privateMediaStatus(db,bucket,r.candidate_id),eventReceipt:{id:old.id,kind:old.kind,requestId:old.request_id}};}
 const state=await privateMediaStatus(db,bucket,r.candidate_id);
 if(!state.current||state.eventId!==input.expectedEvent||state.reviewApplicability==='revoked')stale();
 let authorityPin=null;
 if(input.kind==='equivalent'){
  if(state.eventId!==0||!state.archiveVerified||(input.oldAuthorityRef!==r.old_authority_ref||input.newAuthorityRef!==r.new_authority_ref))stale();
  const b=await base(db,fromRow(r));authorityPin=await reviewMatches(db,r,b,input.reviewAssignmentId);if(b.pin!==r.base_pin||!authorityPin)stale();
  for(const s of b.slots)await bytesAt(bucket,s.key,s.size,s.sha256,s.mime);
  const after=await base(db,fromRow(r));if(after.pin!==b.pin||(await reviewMatches(db,r,after,input.reviewAssignmentId))!==authorityPin)stale();
 }else if(input.kind==='owner_check'&&state.reviewApplicability!=='proposed_equivalent')stale();
 try{await db.prepare(`INSERT INTO content_private_media_events(candidate_id,previous_event_id,kind,payload,actor,request_id,request_digest,recorded_at) VALUES(?,?,?,?,?,?,?,?)`).bind(r.candidate_id,input.expectedEvent,input.kind,JSON.stringify({...input,...(authorityPin?{reviewAuthorityPin:authorityPin}:{})}),actor,input.requestId,requestDigest,now.toISOString()).run();}
 catch{const e=await one(db,'SELECT * FROM content_private_media_events WHERE request_id=?',input.requestId);if(!e||e.actor!==actor||e.request_digest!==requestDigest)stale();}
 const e=await one(db,'SELECT * FROM content_private_media_events WHERE request_id=?',input.requestId);if(!e||e.actor!==actor||e.request_digest!==requestDigest)stale();
 return {...await privateMediaStatus(db,bucket,r.candidate_id),eventReceipt:{id:e.id,kind:e.kind,requestId:e.request_id}};
}
// Historical immutable bytes for exact owner comparison only. Never a learner route.
export async function readPrivateMediaBytes(db,bucket,candidateId,side){
 const r=await candidateRow(db,candidateId);if(!['old','new'].includes(side))bad();
 const sha=r[side+'_sha256'],mime=r[side+'_mime'];
 return {bytes:await bytesAt(bucket,privateMediaKey(sha),r[side+'_size'],sha,mime),mime,sha256:sha};
}
export async function listPrivateMediaCandidates(db,bucket,input){
 identity(input);await present(db);
 const r=await latest(db,input);
 if(!r)return {contractId:'private-media-list-v1',current:null,history:[],privateOnly:true,publishesToLearners:false};
 const history=await all(db,`SELECT candidate_id candidateId,request_id requestId,old_sha256 oldSha256,new_sha256 newSha256,old_authority_ref oldAuthorityRef,new_authority_ref newAuthorityRef,previous_candidate_id previousCandidateId,recorded_at recordedAt FROM content_private_media_candidates WHERE lane=? AND question_id=? AND version_ref=? AND role=? AND position=? ORDER BY seq DESC LIMIT 40`,...scope(input));
 const events=await all(db,'SELECT id,kind,recorded_at recordedAt,payload FROM content_private_media_events WHERE candidate_id=? ORDER BY id DESC LIMIT 40',r.candidate_id);
 return {contractId:'private-media-list-v1',current:await privateMediaStatus(db,bucket,r.candidate_id),history,events:events.map(({payload,...e})=>({...e,details:JSON.parse(payload)})),privateOnly:true,publishesToLearners:false};
}
