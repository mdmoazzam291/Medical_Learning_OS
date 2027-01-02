import {heldWithdrawals,originalEvents} from './d1-review-access.js';
// Read-only owner projection of completed review receipts, never approval or publication.
// Select only the requested reviewer's exact immutable assignment; no learner evidence.
import {sha256Hex} from '../domain/pg-jsonb.js';
import {hasPrivateRevisions} from './d1-private-question-editor.js';
import { RecalledReviewError } from './d1-recalled-review.js';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PAGE=40;
const invalid=()=>{throw new RecalledReviewError('recalled_reviewer_invalid');};
export async function reviewerSubmissions(db,url){
 const p=url.searchParams, keys=[...p.keys()], rid=p.get('reviewer'), lane=p.get('lane'), cursor=p.get('after'), exact=p.get('assignment');
 if(keys.some(k=>!['reviewer','lane','after','assignment'].includes(k))||new Set(keys).size!==keys.length||!UUID.test(rid??'')||!['study','held','original','all'].includes(lane))invalid();
 const assignment=exact===null?null:Number(exact);
 if(assignment!==null&&(['study','all'].includes(lane)||cursor!==null||!Number.isSafeInteger(assignment)||assignment<=0||String(assignment)!==exact))invalid();
 const after=cursor===null||lane==='all'?Number.MAX_SAFE_INTEGER:Number(cursor);
 if(!Number.isSafeInteger(after)||after<=0||(lane!=='all'&&cursor!==null&&String(after)!==cursor))invalid();
 let timelineAfter=null;
 if(lane==='all'&&cursor!==null){
  try{timelineAfter=JSON.parse(cursor);}catch{invalid();}
  if(!Array.isArray(timelineAfter)||timelineAfter.length!==3||typeof timelineAfter[0]!=='string'||timelineAfter[0].length>64||!['held','original','study'].includes(timelineAfter[1])||!Number.isSafeInteger(timelineAfter[2])||timelineAfter[2]<=0||JSON.stringify(timelineAfter)!==cursor)invalid();
 }
 // Versioned source snapshots, not the mutable latest question, supply the preview.
 const revisions=assignment!==null&&await hasPrivateRevisions(db);
 const queries={
 study:`SELECT a.id assignmentId,q.question_id questionId,q.question_version_id versionRef,coalesce(d.subject,'Unclassified') subject,substr(q.stem,1,240) stem,
 CASE WHEN c.action='cant_judge' THEN 'cannot_verify' WHEN v.verdict IS NOT NULL THEN v.verdict WHEN n.matched=1 AND n.confidence=1 THEN 'guessed' WHEN n.matched=1 THEN 'agrees' END decision,
 coalesce(c.recorded_at,v.recorded_at,n.answered_at) recordedAt,coalesce(c.note,v.comment) note,v.source evidence,
 EXISTS(SELECT 1 FROM recalled_review_assignment_events w WHERE w.assignment_id=a.id AND w.action='withdrawn') withdrawn
 FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id=a.question_version_id
 LEFT JOIN content_recalled_question_drafts d ON d.question_id=q.question_id
 LEFT JOIN recalled_review_answers n ON n.assignment_id=a.id LEFT JOIN recalled_review_verdicts v ON v.assignment_id=a.id
 LEFT JOIN recalled_review_assignment_events c ON c.id=(SELECT min(x.id) FROM recalled_review_assignment_events x WHERE x.assignment_id=a.id AND x.action='cant_judge')
 WHERE a.reviewer_id=? AND a.id<? AND (n.matched=1 OR v.assignment_id IS NOT NULL OR c.id IS NOT NULL)`,
 held:`SELECT ${assignment===null?'':`a.snapshot snapshot,a.media media,${revisions?'a.revision_digest':'NULL'} revision_digest,`}a.id assignmentId,a.question_id questionId,a.digest versionRef,json_extract(a.snapshot,'$.subject') subject,substr(json_extract(a.snapshot,'$.stem'),1,240) stem,
 v.verdict decision,v.recorded_at recordedAt,v.note note,v.evidence evidence,
 EXISTS(SELECT 1 FROM ${await heldWithdrawals(db)} w WHERE w.assignment_id=a.id) withdrawn
 FROM recalled_held_review_assignments a JOIN recalled_held_review_verdicts v ON v.assignment_id=a.id
 WHERE a.reviewer_id=? AND a.id<?`,
 original:`SELECT ${assignment===null?'':'a.snapshot snapshot,'}a.id assignmentId,a.question_id questionId,a.digest versionRef,a.import_id importId,a.import_digest importDigest,
 json_extract(a.snapshot,'$.question.classification.subjects') subject,substr(json_extract(a.snapshot,'$.question.stem'),1,240) stem,
 json_extract(v.payload,'$.decision') decision,v.recorded_at recordedAt,json_extract(v.payload,'$.note') note,json_extract(v.payload,'$.evidence') evidence,
 EXISTS(SELECT 1 FROM ${await originalEvents(db)} w WHERE w.assignment_id=a.id AND w.kind='withdraw') withdrawn
 FROM original_draft_review_assignments a JOIN original_draft_review_events v ON v.assignment_id=a.id AND v.kind='verdict'
 WHERE a.reviewer_id=? AND a.id<?`
 };
 const reviewerId=rid.toLowerCase();
 const seen=await db.prepare('SELECT 1 ok FROM recalled_reviewers WHERE user_id=?').bind(reviewerId).first();
 if(!seen)invalid();
 // All lanes retain their existing predicates, exact version and independent IDs.
 if(lane==='all'){
  const union=['study','held','original'].map(l=>`SELECT '${l}' lane,q.assignmentId,q.questionId,q.versionRef,q.subject,q.stem,q.decision,q.recordedAt,q.note,q.evidence,q.withdrawn,${l==='original'?'importId batchRef':'NULL batchRef'} FROM (${queries[l]}) q`).join(' UNION ALL ');
  const where=timelineAfter?'WHERE (coalesce(recordedAt,\'\')<? OR (coalesce(recordedAt,\'\')=? AND (lane>? OR (lane=? AND assignmentId<?))))':'';
  const args=['study','held','original'].flatMap(()=>[reviewerId,after]);
  if(timelineAfter)args.push(timelineAfter[0],timelineAfter[0],timelineAfter[1],timelineAfter[1],timelineAfter[2]);
  const rs=(await db.prepare(`SELECT * FROM (${union}) ${where} ORDER BY coalesce(recordedAt,'') DESC,lane,assignmentId DESC LIMIT ${PAGE+1}`).bind(...args).all()).results??[];
  const items=rs.slice(0,PAGE).map(({batchRef,...x})=>({...x,...(x.lane==='original'?{importId:batchRef}:{}),subject:x.lane==='original'?JSON.parse(x.subject).join(', '):x.subject,withdrawn:x.withdrawn===1}));
  const last=items.at(-1);
  return {contractId:'owner-reviewer-timeline-v1',reviewerId,lane,items,next:rs.length>PAGE?JSON.stringify([last.recordedAt??'',last.lane,last.assignmentId]):null};
 }
 // Exact receipt inspection: reuse the completed-review and reviewer predicates, never read a current draft.
 const rows=(await db.prepare(queries[lane]+(assignment===null?' ORDER BY a.id DESC LIMIT '+(PAGE+1):' AND a.id=? LIMIT 1')).bind(reviewerId,after,...(assignment===null?[]:[assignment])).all()).results??[];
 if(assignment!==null){
  const r=rows[0];if(!r||r.assignmentId!==assignment||typeof r.snapshot!=='string'||r.snapshot.length>200000||!/^[0-9a-f]{64}$/.test(r.versionRef))invalid();
  let q;try{const parsed=JSON.parse(r.snapshot);q=lane==='original'?parsed.question:parsed;}catch{invalid();}
  const original=lane==='original';
  // Recheck the immutable stored receipt digest, not the latest question.
  if(!original){
   const computed=await sha256Hex(JSON.stringify(r.revision_digest?[r.snapshot,r.media,r.revision_digest]:[r.snapshot,r.media]));
   if(computed!==r.versionRef)invalid();
  }else if(await sha256Hex(r.snapshot)!==r.versionRef){
   if(!revisions)invalid();
   const p=await db.prepare("SELECT * FROM content_private_question_revisions WHERE lane='original' AND question_id=? AND source_ref=? AND source_digest=? AND digest=?").bind(r.questionId,r.importId,r.importDigest,r.versionRef).first();
   if(!p||p.snapshot!==r.snapshot||await sha256Hex(JSON.stringify(['original',r.questionId,p.version,p.parent_digest,p.snapshot]))!==r.versionRef)invalid();
  }
  if(!q||(original?q.questionId:q.id)!==r.questionId||typeof q.stem!=='string'||!Array.isArray(q.options)||q.options.length>10||q.options.some(o=>!o||typeof o.text!=='string'||typeof (original?o.optionId:o.id)!=='string'))invalid();
  const key=original?q.answerOptionId:q.answerKey;
  if(key!=null&&typeof key!=='string'||q.explanation!=null&&typeof q.explanation!=='string')invalid();
  const media=[];
  if(!original)for(const [role,items] of [['prompt',q.questionImages],['explanation',q.explanationImages]]){
   if(!Array.isArray(items)||items.length>20)invalid();
   for(let position=0;position<items.length;position++)media.push({role,position});
  }
  return {contractId:'owner-reviewer-receipt-v1',reviewerId,lane,assignmentId:assignment,questionId:r.questionId,versionRef:r.versionRef,privateOnly:true,publishesToLearners:false,stem:q.stem,options:q.options.map(o=>({id:original?o.optionId:o.id,text:o.text})),answerOptionId:key??null,explanation:q.explanation??null,media};
 }
 const items=rows.slice(0,PAGE).map(x=>({...x,subject:lane==='original'?JSON.parse(x.subject).join(', '):x.subject,withdrawn:x.withdrawn===1}));
 return {contractId:'owner-reviewer-submissions-v1',reviewerId,lane,items,next:rows.length>PAGE?String(items.at(-1).assignmentId):null};
}
