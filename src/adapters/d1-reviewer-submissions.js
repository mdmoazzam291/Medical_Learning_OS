// Read-only owner projection of completed review receipts, never approval or publication.
// Select only the requested reviewer's exact immutable assignment; no learner evidence.
import { RecalledReviewError } from './d1-recalled-review.js';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PAGE=40;
const invalid=()=>{throw new RecalledReviewError('recalled_reviewer_invalid');};
export async function reviewerSubmissions(db,url){
 const p=url.searchParams, keys=[...p.keys()], rid=p.get('reviewer'), lane=p.get('lane'), cursor=p.get('after');
 if(keys.some(k=>!['reviewer','lane','after'].includes(k))||new Set(keys).size!==keys.length||!UUID.test(rid??'')||!['study','held','original'].includes(lane))invalid();
 const after=cursor===null?Number.MAX_SAFE_INTEGER:Number(cursor);
 if(!Number.isSafeInteger(after)||after<=0||(cursor!==null&&String(after)!==cursor))invalid();
 // Versioned source snapshots, not the mutable latest question, supply the preview.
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
 held:`SELECT a.id assignmentId,a.question_id questionId,a.digest versionRef,json_extract(a.snapshot,'$.subject') subject,substr(json_extract(a.snapshot,'$.stem'),1,240) stem,
 v.verdict decision,v.recorded_at recordedAt,v.note note,v.evidence evidence,
 EXISTS(SELECT 1 FROM recalled_held_review_withdrawals w WHERE w.assignment_id=a.id) withdrawn
 FROM recalled_held_review_assignments a JOIN recalled_held_review_verdicts v ON v.assignment_id=a.id
 WHERE a.reviewer_id=? AND a.id<?`,
 original:`SELECT a.id assignmentId,a.question_id questionId,a.digest versionRef,a.import_id importId,a.import_digest importDigest,
 json_extract(a.snapshot,'$.question.classification.subjects') subject,substr(json_extract(a.snapshot,'$.question.stem'),1,240) stem,
 json_extract(v.payload,'$.decision') decision,v.recorded_at recordedAt,json_extract(v.payload,'$.note') note,json_extract(v.payload,'$.evidence') evidence,
 EXISTS(SELECT 1 FROM original_draft_review_events w WHERE w.assignment_id=a.id AND w.kind='withdraw') withdrawn
 FROM original_draft_review_assignments a JOIN original_draft_review_events v ON v.assignment_id=a.id AND v.kind='verdict'
 WHERE a.reviewer_id=? AND a.id<?`
 };
 const reviewerId=rid.toLowerCase();
 const seen=await db.prepare('SELECT 1 ok FROM recalled_reviewers WHERE user_id=?').bind(reviewerId).first();
 if(!seen)invalid();
 const rows=(await db.prepare(queries[lane]+' ORDER BY a.id DESC LIMIT '+(PAGE+1)).bind(reviewerId,after).all()).results??[];
 const items=rows.slice(0,PAGE).map(x=>({...x,subject:lane==='original'?JSON.parse(x.subject).join(', '):x.subject,withdrawn:x.withdrawn===1}));
 return {contractId:'owner-reviewer-submissions-v1',reviewerId,lane,items,next:rows.length>PAGE?String(items.at(-1).assignmentId):null};
}
