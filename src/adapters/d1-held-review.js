import {heldWithdrawals,headExpr,accessEnabled} from './d1-review-access.js';
// Private draft-review ledger. Does not write to catalogue, drafts, learner records or existing review tables.
import {verifiedOwnerMedia} from './d1-owner-question-media.js';
import { validateRecalledQuestion } from '../domain/recalled-question.js';
import { objectKey, checkImageUpload, MAX_IMAGE_BYTES } from '../domain/recalled-images.js';
import { imageFlagged } from './d1-recalled-image-flags.js';
import { reviewerRow } from './d1-recalled-review.js';
import {activePrivateSnapshot,hasPrivateRevisions} from './d1-private-question-editor.js';
import {sha256Hex} from '../domain/pg-jsonb.js';
const ID = /^UPYQ-[0-9a-f]{6,34}$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SHA = /^[0-9a-f]{64}$/;
const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), x=>x.toString(16).padStart(2,'0')).join('');
const digest = (doc,media) => hash(new TextEncoder().encode(JSON.stringify([doc,media])));
const all = async (db,sql,...p) => (await db.prepare(sql).bind(...p).all()).results ?? [];
const one = (db,sql,...p) => db.prepare(sql).bind(...p).first();
const keys = (x,k) => x && typeof x==='object' && !Array.isArray(x) && Object.keys(x).sort().join(',')===k;
const validId = x=>typeof x==='string'&&ID.test(x);
const safeId = n=>Number.isSafeInteger(n)&&n>0;
const txt = (x,max)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=max ? x.trim():null;
export class HeldReviewError extends Error { constructor(status,code){super(code);this.status=status;this.code=code;} }
const fail=(s,c)=>{throw new HeldReviewError(s,c);};
const bad=()=>fail(400,'held_review_invalid');
const stale=()=>fail(409,'held_review_stale_or_unavailable');
const absent=()=>fail(404,'held_review_not_found');
const parse=(row)=>{try{return validateRecalledQuestion(JSON.parse(row));}catch{stale();}};
const heldPredicate = "d.practice_eligible=0 AND NOT EXISTS (SELECT 1 FROM catalog_questions q WHERE q.question_id=d.question_id)";
const pageSize=40;
const revisionExpr="(SELECT p.digest FROM content_private_question_revisions p WHERE p.lane='held' AND p.question_id=d.question_id ORDER BY p.version DESC LIMIT 1)";
const currentEvidence=async db=>await hasPrivateRevisions(db)?' AND a.revision_digest IS '+revisionExpr:'';
const documentExpr=async db=>await hasPrivateRevisions(db)?"coalesce((SELECT p.snapshot FROM content_private_question_revisions p WHERE p.lane='held' AND p.question_id=d.question_id ORDER BY p.version DESC LIMIT 1),d.document)":"d.document";

function cursor(x){if(x===null||x==='')return '';if(!validId(x))bad();return x;}
function numCursor(x){if(x===null||x==='')return 0;const v=Number(x);if(!safeId(v)||String(v)!==x)bad();return v;}
const section=(url,allowed)=>{if([...url.searchParams.keys()].some(k=>!allowed.includes(k))||new Set(url.searchParams.keys()).size!==[...url.searchParams.keys()].length)bad();};

export async function heldOwnerList(db,url) {
  const view=url.searchParams.get('view');
  if(view==='summary'){
    section(url,['view']);
    const subjects=await all(db,'SELECT subject,count(*) total FROM content_recalled_question_drafts GROUP BY subject ORDER BY subject');
    return {contractId:'held-owner-bank-summary-v1',subjects};
  }
  if(view==='bank')return heldBankList(db,url);
  section(url,['after','subject']);
  const after=cursor(url.searchParams.get('after')), subj=url.searchParams.get('subject'),docExpr=await documentExpr(db),rv=await currentEvidence(db);
  if(subj!==null&&txt(subj,60)!==subj)bad();
  const rows=await all(db,`SELECT d.question_id id,d.subject,substr(json_extract(${docExpr},'$.stem'),1,240) stem,
    d.practice_eligible,EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=d.question_id) catalogued,
    (SELECT count(*) FROM recalled_held_review_assignments a WHERE a.question_id=d.question_id AND a.snapshot=${docExpr} ${rv} AND NOT EXISTS(SELECT 1 FROM ${await heldWithdrawals(db)} w WHERE w.assignment_id=a.id)) assigned
    FROM content_recalled_question_drafts d WHERE d.question_id>? ${subj!==null?'AND d.subject=?':''} ORDER BY d.question_id LIMIT ${pageSize+1}`,after,...(subj!==null?[subj]:[]));
  return {contractId:'held-owner-list-v1',items:rows.slice(0,pageSize),next:rows.length>pageSize?rows[pageSize-1].id:null};
}
// Owner-only projection over the same IDs. The legacy list/assignment endpoints stay unchanged.
// Non-withdrawn review evidence is an inventory signal, not current media authority or approval.
async function heldBankList(db,url){
  section(url,['view','after','subject','search','state']);
  const after=cursor(url.searchParams.get('after')),subj=url.searchParams.get('subject'),search=url.searchParams.get('search')||'',state=url.searchParams.get('state')||'all';
  if((subj!==null&&txt(subj,60)!==subj)||search.length>120||!['all','unassigned','assigned','reviewed','concern','preview','held','decisions','missing-media'].includes(state))bad();
  const docExpr=await documentExpr(db),rv=await currentEvidence(db);
  const withdrawals=await heldWithdrawals(db);
  const counts=(predicate='')=>`(SELECT count(*) FROM recalled_held_review_assignments a WHERE a.question_id=d.question_id
    AND a.snapshot=${docExpr} ${rv} AND NOT EXISTS(SELECT 1 FROM ${withdrawals} w WHERE w.assignment_id=a.id) ${predicate})`;
  const filters=['d.question_id>?'],params=[after];
  if(subj!==null){filters.push('d.subject=?');params.push(subj);}
  if(search){
    if(validId(search)){filters.push('d.question_id=?');params.push(search);}
    else{filters.push(`(instr(lower(d.question_id),lower(?))>0 OR instr(lower(coalesce(substr(json_extract(${docExpr},'$.stem'),1,240),'')),lower(?))>0)`);params.push(search,search);}
  }
  const held='catalogued=0 AND practice_eligible=0';
  const missingMedia=(field,role)=>`EXISTS(SELECT 1 FROM json_each(${docExpr},'$.${field}') j WHERE NOT EXISTS(SELECT 1 FROM content_recalled_question_draft_images x JOIN content_recalled_question_images r ON r.asset_path=x.asset_path WHERE x.question_id=d.question_id AND x.role='${role}' AND x.position=CAST(j.key AS INTEGER) AND x.asset_path=j.value))`;
  // Inventory tracks completed submissions. Release authority remains in reviewSummaries.
  const previewCount=condition=>`(SELECT count(*) FROM recalled_review_assignments a
    LEFT JOIN recalled_review_answers n ON n.assignment_id=a.id
    LEFT JOIN recalled_review_verdicts v ON v.assignment_id=a.id
    WHERE a.question_version_id=q.question_version_id
    AND NOT EXISTS(SELECT 1 FROM recalled_review_assignment_events e WHERE e.assignment_id=a.id AND e.action='withdrawn')
    AND (${condition}))`;
  const completed="n.matched=1 OR v.verdict IS NOT NULL OR EXISTS(SELECT 1 FROM recalled_review_assignment_events e WHERE e.assignment_id=a.id AND e.action='cant_judge')";
  const measure=(draft,preview)=>`CASE WHEN q.question_version_id IS NULL THEN ${counts(draft)} ELSE ${previewCount(preview)} END`;
  const current='('+held+' OR preview_version IS NOT NULL)';
  const predicates={all:'1',decisions:held+' AND reviewed>0 AND (concerns>0 OR reviewed=assigned)','missing-media':held+' AND media_missing=1',preview:'(catalogued=1 OR practice_eligible=1)',held,unassigned:held+' AND assigned=0',assigned:current+' AND assigned>reviewed AND concerns=0',reviewed:current+' AND assigned>0 AND assigned=reviewed AND concerns=0',concern:current+' AND concerns>0'};
  const rows=await all(db,`SELECT * FROM (SELECT d.question_id id,d.subject,coalesce(substr(json_extract(${docExpr},'$.stem'),1,240),'') stem,
    d.practice_eligible,EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=d.question_id) catalogued,
    q.question_version_id preview_version,
    ${state==='missing-media'?`CASE WHEN d.practice_eligible=0 AND NOT EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=d.question_id) THEN (${missingMedia('questionImages','prompt')} OR ${missingMedia('explanationImages','explanation')}) ELSE 0 END`:'NULL'} media_missing,
    ${measure('','1')} assigned,${measure("AND EXISTS(SELECT 1 FROM recalled_held_review_verdicts v WHERE v.assignment_id=a.id)",completed)} reviewed,
    ${measure("AND EXISTS(SELECT 1 FROM recalled_held_review_verdicts v WHERE v.assignment_id=a.id AND v.verdict IN ('concern','cannot_verify'))",
      "v.verdict IN ('key_wrong','unsure') OR EXISTS(SELECT 1 FROM recalled_review_assignment_events e WHERE e.assignment_id=a.id AND e.action='cant_judge')")} concerns
    FROM content_recalled_question_drafts d LEFT JOIN catalog_questions q ON q.question_id=d.question_id
    AND q.version=(SELECT max(v.version) FROM catalog_questions v WHERE v.question_id=d.question_id)
    AND q.status='admin_preview' AND json_extract(q.provenance,'$.kind')='recalled_pyq' WHERE ${filters.join(' AND ')}) WHERE ${predicates[state]} ORDER BY id LIMIT ${pageSize+1}`,...params);
  return {contractId:'held-owner-bank-list-v1',items:rows.slice(0,pageSize),next:rows.length>pageSize?rows[pageSize-1].id:null};
}

export async function heldOwnerReviewers(db,now) {
  return {contractId:'held-owner-reviewers-v1',items:await all(db,`SELECT user_id id,display_name name FROM recalled_reviewers WHERE active=1 AND agreed_at IS NOT NULL AND (away_until IS NULL OR away_until<?) ORDER BY display_name,user_id LIMIT 200`,now.toISOString().slice(0,10))};
}
async function snapshotMedia(db,doc) {
  const expected=[...doc.questionImages.map((path,position)=>({path,role:'prompt',position})),...doc.explanationImages.map((path,position)=>({path,role:'explanation',position}))];
  const rows=await all(db,`SELECT x.asset_path path,x.role,x.position,r.object_key key,r.content_sha256 sha256,r.byte_size size,r.mime_type mime FROM content_recalled_question_draft_images x LEFT JOIN content_recalled_question_images r ON r.asset_path=x.asset_path WHERE x.question_id=? ORDER BY x.role,x.position`,doc.id);
  if(rows.length!==expected.length)stale();
  const out=[];
  for(const e of expected){
    const r=rows.find(x=>x.path===e.path&&x.role===e.role&&x.position===e.position);
    if(!r||r.key!==objectKey(e.path)||!SHA.test(r.sha256)||!Number.isSafeInteger(r.size)||r.size<1||r.size>MAX_IMAGE_BYTES||!/^image\/(png|jpeg|webp|gif)$/.test(r.mime)||await imageFlagged(db,r.path))stale();
    out.push(r);
  }
  return out;
}
async function currentDraft(db,id){
  const d=await one(db,`SELECT d.document,d.subject FROM content_recalled_question_drafts d WHERE d.question_id=? AND ${heldPredicate}`,id);
  if(!d)stale(); const source=d.document;
  const revision=await activePrivateSnapshot(db,{lane:'held',questionId:id,sourceRef:id,sourceDigest:await sha256Hex(source),baseline:source}).catch(()=>stale());
  const doc=parse(revision.snapshot);if(doc.id!==id||doc.subject!==d.subject)stale();return {d:{...d,document:revision.snapshot,baseDocument:source},doc,revision};
}
async function availableReviewer(db,reviewerId,now){
  if(typeof reviewerId!=='string'||!UUID.test(reviewerId))bad();
  const r=await reviewerRow(db,reviewerId), day=now.toISOString().slice(0,10);
  if(!r?.agreed_at||(r.away_until&&r.away_until>=day))fail(409,'held_reviewer_unavailable');
  return {r,day};
}
async function planAssignment(db,id,r){
  const {d,doc,revision}=await currentDraft(db,id), media=JSON.stringify(await snapshotMedia(db,doc)), revisionDigest=revision.version>1?revision.digest:null, h=await (revisionDigest?sha256Hex(JSON.stringify([d.document,media,revisionDigest])):digest(d.document,media));
  const existing=await one(db,`SELECT a.id,EXISTS(SELECT 1 FROM ${await heldWithdrawals(db)} w WHERE w.assignment_id=a.id) withdrawn FROM recalled_held_review_assignments a WHERE a.question_id=? AND a.reviewer_id=? AND a.digest=?`,id,r.user_id,h);
  if(existing?.withdrawn)fail(409,'held_review_withdrawn_assignment');
  return {id,document:d.document,baseDocument:d.baseDocument,revisionDigest,media,h,existing};
}
async function insertPlans(db,plans,r,actor,now,dueDays,transfer){
  const at=now.toISOString(),day=at.slice(0,10),due=new Date(now.getTime()+dueDays*86400000).toISOString(),st=[],hasLedger=await hasPrivateRevisions(db);
  for(const p of plans)if(!p.existing) {
    st.push(db.prepare(`INSERT INTO mlos_batch_assertions(code,ok) SELECT 'held_review_snapshot_current',
      EXISTS(SELECT 1 FROM content_recalled_question_drafts d WHERE d.question_id=? AND d.document=? AND ${heldPredicate})
      AND EXISTS(SELECT 1 FROM recalled_reviewers r WHERE r.user_id=? AND r.active=1 AND r.agreed_at IS NOT NULL AND (r.away_until IS NULL OR r.away_until<?))`).bind(p.id,p.baseDocument,r.user_id,day));
    st.push(db.prepare('INSERT INTO recalled_held_review_assignments(question_id,reviewer_id,snapshot,media,digest,assigned_by,assigned_at,due_at'+(hasLedger?',revision_digest':'')+') VALUES (?,?,?,?,?,?,?,?'+(hasLedger?',?':'')+')').bind(p.id,r.user_id,p.document,p.media,p.h,actor,at,due,...(hasLedger?[p.revisionDigest]:[])));
  }
  if(transfer){
    const p=plans[0];
    if(!p||plans.length!==1||p.existing||p.h!==transfer.digest)stale();
    st.push(db.prepare(`INSERT INTO mlos_batch_assertions(code,ok) SELECT 'held_review_snapshot_current',
      EXISTS(SELECT 1 FROM recalled_held_review_assignments a WHERE id=? AND question_id=? AND digest=? AND reviewer_id<>?
      AND NOT EXISTS(SELECT 1 FROM recalled_held_review_answers WHERE assignment_id=a.id)
      AND NOT EXISTS(SELECT 1 FROM recalled_held_review_withdrawals WHERE assignment_id=a.id))`).bind(transfer.assignmentId,p.id,p.h,r.user_id));
    st.push(db.prepare('INSERT INTO recalled_held_review_withdrawals(assignment_id,actor,reason,recorded_at) VALUES(?,?,?,?)').bind(transfer.assignmentId,actor,transfer.reason,at));
  }
  if(st.length)try{await db.batch(st);}catch{fail(409,'held_review_assign_conflict_reconcile');}
}
const validSubject=x=>x===null||txt(x,60)===x;
export async function heldAssignPreview(db,body,now){
  if(!keys(body,'reviewerId,subject')||!validSubject(body.subject))bad();
  const {r}=await availableReviewer(db,body.reviewerId,now);const docExpr=await documentExpr(db),rv=await currentEvidence(db);
  const rows=await all(db,`SELECT d.subject,count(*) total,
    sum(CASE WHEN EXISTS(SELECT 1 FROM recalled_held_review_assignments a WHERE a.question_id=d.question_id AND a.reviewer_id=? AND a.snapshot=${docExpr} ${rv} AND NOT EXISTS(SELECT 1 FROM ${await heldWithdrawals(db)} w WHERE w.assignment_id=a.id)) THEN 1 ELSE 0 END) already_assigned
    FROM content_recalled_question_drafts d WHERE ${heldPredicate} ${body.subject!==null?'AND d.subject=?':''}
    GROUP BY d.subject ORDER BY d.subject`,r.user_id,...(body.subject!==null?[body.subject]:[]));
  const subjects=rows.map(x=>({subject:x.subject,total:x.total,alreadyAssigned:x.already_assigned??0}));
  const total=subjects.reduce((n,x)=>n+x.total,0), alreadyAssigned=subjects.reduce((n,x)=>n+x.alreadyAssigned,0);
  return {contractId:'held-owner-assign-preview-v1',subject:body.subject,reviewerId:r.user_id,total,alreadyAssigned,remaining:total-alreadyAssigned,subjects,privateOnly:true,publishesToLearners:false};
}
export async function heldAssignAllChunk(db,body,actor,now,chunkSize=100){
  if(!keys(body,'after,confirm,dueDays,reviewerId,subject')||body.confirm!==true||!validSubject(body.subject)||!(body.after===''||validId(body.after))||!Number.isInteger(body.dueDays)||body.dueDays<1||body.dueDays>30||!Number.isInteger(chunkSize)||chunkSize<1||chunkSize>100)bad();
  const {r}=await availableReviewer(db,body.reviewerId,now);
  const rows=await all(db,`SELECT d.question_id id FROM content_recalled_question_drafts d WHERE d.question_id>? AND ${heldPredicate} ${body.subject!==null?'AND d.subject=?':''} ORDER BY d.question_id LIMIT ${chunkSize+1}`,body.after,...(body.subject!==null?[body.subject]:[]));
  const page=rows.slice(0,chunkSize), plans=[], skipped=[];
  for(const {id} of page){
    try{plans.push(await planAssignment(db,id,r));}
    catch(e){if(e instanceof HeldReviewError&&e.status===409)skipped.push({id,code:e.code});else throw e;}
  }
  await insertPlans(db,plans,r,actor,now,body.dueDays);
  const assigned=plans.filter(p=>!p.existing).length, unchanged=plans.length-assigned;
  return {contractId:'held-owner-assign-all-v1',subject:body.subject,reviewerId:r.user_id,processed:page.length,assigned,unchanged,skipped:skipped.length,skippedItems:skipped.slice(0,25),next:rows.length>chunkSize?page[page.length-1].id:null,done:rows.length<=chunkSize,privateOnly:true,publishesToLearners:false};
}
export async function heldAssign(db,body,actor,now,transfer=null){
  if(!keys(body,'confirm,dueDays,ids,reviewerId')||body.confirm!==true||!Array.isArray(body.ids)||body.ids.length<1||body.ids.length>25||!body.ids.every(validId)||new Set(body.ids).size!==body.ids.length||!Number.isInteger(body.dueDays)||body.dueDays<1||body.dueDays>30)bad();
  const {r}=await availableReviewer(db,body.reviewerId,now);
  const plans=[];
  for(const id of body.ids)plans.push(await planAssignment(db,id,r));
  await insertPlans(db,plans,r,actor,now,body.dueDays,transfer);
  const receipts=[];
  for(const p of plans){const row=await one(db,'SELECT id FROM recalled_held_review_assignments WHERE question_id=? AND reviewer_id=? AND digest=?',p.id,r.user_id,p.h);if(!row)fail(503,'held_review_receipt_unavailable');receipts.push({id:p.id,assignmentId:row.id,digest:p.h,status:p.existing?'unchanged':'assigned'});}
  return {contractId:'held-owner-assign-v1',receipts};
}
export async function heldOwnerDetail(db,url){
  section(url,['id','after']);const id=url.searchParams.get('id');if(!validId(id))bad();const after=numCursor(url.searchParams.get('after'));
  const d=await one(db,'SELECT question_id id,subject,document,practice_eligible,EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=content_recalled_question_drafts.question_id) catalogued FROM content_recalled_question_drafts WHERE question_id=?',id);if(!d)absent();
  const rows=await all(db,`SELECT ${await headExpr(db,'held')} accessHead,a.id,a.reviewer_id,r.display_name reviewer,a.digest,a.snapshot,${await hasPrivateRevisions(db)?'a.revision_digest':'NULL revision_digest'},a.assigned_at,a.due_at,n.option_id,n.confidence,n.note answer_note,n.answered_at,v.verdict,v.note verdict_note,v.evidence,v.recorded_at,w.reason withdrawn
  FROM recalled_held_review_assignments a JOIN recalled_reviewers r ON r.user_id=a.reviewer_id LEFT JOIN recalled_held_review_answers n ON n.assignment_id=a.id LEFT JOIN recalled_held_review_verdicts v ON v.assignment_id=a.id LEFT JOIN ${await heldWithdrawals(db)} w ON w.assignment_id=a.id WHERE a.question_id=? AND a.id>? ORDER BY a.id LIMIT ${pageSize+1}`,id,after);
  const revision=await activePrivateSnapshot(db,{lane:'held',questionId:id,sourceRef:id,sourceDigest:await sha256Hex(d.document),baseline:d.document}).catch(()=>stale());
  return {contractId:'held-owner-detail-v1',id,subject:d.subject,document:JSON.parse(revision.snapshot),revision:revision.version,currentDigest:revision.digest,practiceEligible:d.practice_eligible===1,catalogued:d.catalogued===1,assignments:rows.slice(0,pageSize).map(({snapshot,revision_digest,...a})=>({...a,historical:snapshot!==revision.snapshot||revision_digest!==(revision.version>1?revision.digest:null)})),next:rows.length>pageSize?String(rows[pageSize-1].id):null};
}
export async function heldWithdraw(db,body,actor,now){
  if(!keys(body,'assignmentId,reason')||!safeId(body.assignmentId)||!txt(body.reason,400))bad();
  if(await accessEnabled(db)&&await one(db,"SELECT 1 FROM private_review_access WHERE lane='held' AND assignment_id=?",body.assignmentId))stale();
  if(!await one(db,'SELECT 1 ok FROM recalled_held_review_assignments WHERE id=?',body.assignmentId))absent();
  await db.prepare('INSERT INTO recalled_held_review_withdrawals(assignment_id,actor,reason,recorded_at) VALUES(?,?,?,?) ON CONFLICT(assignment_id) DO NOTHING').bind(body.assignmentId,actor,body.reason.trim(),now.toISOString()).run();
  return {contractId:'held-owner-withdraw-v1',assignmentId:body.assignmentId,status:'withdrawn'};
}
async function agreed(db,userId){
  const r=await reviewerRow(db,userId);if(!r?.agreed_at)fail(403,'held_reviewer_agreement_required');return r;
}
async function owned(db,userId,id){
  if(!safeId(id))bad();const r=await agreed(db,userId);
  const a=await one(db,`SELECT ${await headExpr(db,'held')} accessHead,a.*,n.option_id,n.confidence,n.note answer_note,n.answered_at,v.verdict,v.note verdict_note,v.evidence
    FROM recalled_held_review_assignments a LEFT JOIN recalled_held_review_answers n ON n.assignment_id=a.id LEFT JOIN recalled_held_review_verdicts v ON v.assignment_id=a.id
    WHERE a.id=? AND a.reviewer_id=? AND NOT EXISTS(SELECT 1 FROM ${await heldWithdrawals(db)} w WHERE w.assignment_id=a.id)`,id,r.user_id);
  if(!a)absent();
  const {d,doc,revision}=await currentDraft(db,a.question_id);
  const binding=revision.version>1?revision.digest:null;
  if((a.revision_digest??null)!==binding||d.document!==a.snapshot||JSON.stringify(await snapshotMedia(db,doc))!==a.media||await (binding?sha256Hex(JSON.stringify([a.snapshot,a.media,binding])):digest(a.snapshot,a.media))!==a.digest)stale();
  return {a,doc,media:JSON.parse(a.media)};
}
async function reviewerRows(db,userId,url){
  if(url)section(url,['after']);
 const after=url?numCursor(url.searchParams.get('after')):0,r=await agreed(db,userId),docExpr=await documentExpr(db),rv=await currentEvidence(db);
  // Only assigned IDs and minimal metadata. Stale question text is never returned.
  const visible=`FROM recalled_held_review_assignments a JOIN content_recalled_question_drafts d ON d.question_id=a.question_id
    LEFT JOIN recalled_held_review_answers n ON n.assignment_id=a.id LEFT JOIN recalled_held_review_verdicts v ON v.assignment_id=a.id
    WHERE a.reviewer_id=? AND a.id>? AND ${heldPredicate} AND ${docExpr}=a.snapshot ${rv} AND NOT EXISTS(SELECT 1 FROM ${await heldWithdrawals(db)} w WHERE w.assignment_id=a.id)`;
 if(!url){
   const row=await one(db,`SELECT a.id assignmentId, d.subject subject,
     n.assignment_id IS NOT NULL AS resume, count(*) OVER () AS pending
     ${visible} AND v.assignment_id IS NULL
     ORDER BY resume DESC, a.due_at, a.id LIMIT 1`,r.user_id,0);
   return row ? {pending:row.pending,assignmentId:row.assignmentId,subject:row.subject,resume:!!row.resume} : {pending:0};
 }
 const rows=await all(db,`SELECT a.id assignmentId,a.question_id questionId,d.subject,a.due_at dueAt,n.answered_at answeredAt,v.verdict
    ${visible}
 ORDER BY a.id LIMIT ${pageSize+1}`,r.user_id,after);
  return {contractId:'held-reviewer-list-v1',items:rows.slice(0,pageSize),next:rows.length>pageSize?String(rows[pageSize-1].assignmentId):null};
}
export function heldReviewerList(db,user,url){return reviewerRows(db,user,url);}
export function heldReviewerWork(db,user){return reviewerRows(db,user,null);}
export async function heldReviewerDetail(db,userId,id){
  const {a,doc,media}=await owned(db,userId,id);
  const recheck=!!await one(db,'SELECT 1 ok FROM recalled_held_review_assignments WHERE question_id=? AND reviewer_id=? AND id<>? AND digest<>? LIMIT 1',a.question_id,a.reviewer_id,a.id,a.digest);
  return {contractId:'held-reviewer-detail-v1',assignmentId:id,digest:a.digest,accessHead:a.accessHead,recheck:!!a.accessHead||recheck,questionId:doc.id,subject:doc.subject,stem:doc.stem,options:doc.options,recalledIn:doc.recalledIn,
    images:media.filter(x=>x.role==='prompt'||a.answered_at).map(x=>({role:x.role,position:x.position})),
    ...(a.answered_at?{answer:{optionId:a.option_id,confidence:a.confidence,note:a.answer_note},recalledKey:doc.answerKey,explanation:doc.explanation,verdict:a.verdict?{decision:a.verdict,note:a.verdict_note,evidence:a.evidence}:null}:{})};
}
// Final ownership and snapshot guards are repeated inside the write's SELECT.
const writeGuard=async db=>`EXISTS(SELECT 1 FROM recalled_held_review_assignments a JOIN recalled_reviewers r ON r.user_id=a.reviewer_id JOIN content_recalled_question_drafts d ON d.question_id=a.question_id
 WHERE a.id=? AND r.user_id=? AND r.active=1 AND r.agreed_at IS NOT NULL AND ${await documentExpr(db)}=a.snapshot ${await currentEvidence(db)} AND ${heldPredicate}
 AND ${await headExpr(db,'held')}=? AND NOT EXISTS(SELECT 1 FROM ${await heldWithdrawals(db)} w WHERE w.assignment_id=a.id))`;
export async function heldAnswer(db,userId,body,now){
  if(!keys(body,body?.accessHead===undefined?'assignmentId,confidence,note,optionId':'accessHead,assignmentId,confidence,note,optionId')||!safeId(body.assignmentId))bad();
  const {a,doc}=await owned(db,userId,body.assignmentId);const note=body.note===null?null:txt(body.note,2000);
  if((body.accessHead??0)!==a.accessHead)stale();
  if((body.note!==null&&!note)||(body.optionId===null?body.confidence!==null||!note:!doc.options.some(o=>o.id===body.optionId)||!Number.isInteger(body.confidence)||body.confidence<1||body.confidence>3))bad();
  if(a.answered_at){if(a.option_id!==body.optionId||a.confidence!==body.confidence||a.answer_note!==note)fail(409,'held_review_answer_immutable');}
  else {const w=await db.prepare(`INSERT INTO recalled_held_review_answers(assignment_id,option_id,confidence,note,answered_at) SELECT ?,?,?,?,? WHERE ${await writeGuard(db)} ON CONFLICT(assignment_id) DO NOTHING`).bind(a.id,body.optionId,body.confidence,note,now.toISOString(),a.id,a.reviewer_id,a.accessHead).run();if(w.meta?.changes!==1)fail(409,'held_review_answer_reconcile');}
  return heldReviewerDetail(db,userId,a.id);
}
export async function heldVerdict(db,userId,body,now){
  if(!keys(body,'assignmentId,evidence,note,verdict')||!safeId(body.assignmentId)||!['no_concern','concern','cannot_verify'].includes(body.verdict)||!txt(body.note,2000)||(body.evidence!==null&&!txt(body.evidence,500))||(body.verdict==='concern'&&!body.evidence))bad();
  const {a}=await owned(db,userId,body.assignmentId);if(!a.answered_at)fail(409,'held_review_answer_first');
  const note=body.note.trim(),evidence=body.evidence===null?null:body.evidence.trim();
  if(a.verdict){if(a.verdict!==body.verdict||a.verdict_note!==note||a.evidence!==evidence)fail(409,'held_review_verdict_immutable');}
  else {const w=await db.prepare(`INSERT INTO recalled_held_review_verdicts(assignment_id,verdict,note,evidence,recorded_at) SELECT ?,?,?,?,? WHERE ${await writeGuard(db)} ON CONFLICT(assignment_id) DO NOTHING`).bind(a.id,body.verdict,note,evidence,now.toISOString(),a.id,a.reviewer_id,a.accessHead).run();if(w.meta?.changes!==1)fail(409,'held_review_verdict_reconcile');}
  return heldReviewerDetail(db,userId,a.id);
}
export async function heldMedia(db,userId,id,role,pos,bucket){
  if(!['prompt','explanation'].includes(role)||!Number.isInteger(pos)||pos<0||pos>19)bad();
  const {a,media}=await owned(db,userId,id);
  if(role==='explanation'&&!a.answered_at)absent();
  const m=media.find(x=>x.role===role&&x.position===pos);if(!m)absent();if(!bucket)fail(503,'held_review_media_unavailable');
  const o=await bucket.get(m.key);if(!o||o.size!==m.size)stale();
  const b=new Uint8Array(await o.arrayBuffer());
  const checked=checkImageUpload(m.path,b,{anyType:true});
  if(b.byteLength!==m.size||checked.mimeType!==m.mime||await hash(b)!==m.sha256)stale();
  // Recheck the caller and snapshot after object fetch; never cache private review media.
  await owned(db,userId,id);return {bytes:b,mime:m.mime};
}


// Inspect current stored media, even if flagged for replacement, without granting authority.
export async function ownerHeldMedia(db,url,bucket){
 section(url,['id','digest','role','position']);
 const id=url.searchParams.get('id'),hashPin=url.searchParams.get('digest'),role=url.searchParams.get('role'),pos=url.searchParams.get('position');
 if(!validId(id)||!SHA.test(hashPin??'')||!['prompt','explanation'].includes(role)||!/^[0-5]$/.test(pos??''))bad();
 return verifiedOwnerMedia({bucket,stale,unavailable:()=>fail(503,'held_review_media_unavailable'),resolve:async()=>{
  const {doc,revision}=await currentDraft(db,id);if(revision.digest!==hashPin)stale();
  const path=(role==='prompt'?doc.questionImages:doc.explanationImages)[Number(pos)];if(!path)absent();
  return one(db,`SELECT x.asset_path path,r.object_key key,r.content_sha256 sha,r.byte_size size,r.mime_type mime FROM content_recalled_question_draft_images x JOIN content_recalled_question_images r ON r.asset_path=x.asset_path WHERE x.question_id=? AND x.role=? AND x.position=? AND x.asset_path=?`,id,role,Number(pos),path);
 }});
}
