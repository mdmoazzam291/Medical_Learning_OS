// Owner-only metadata. The assignment ID is scoped to one lane, reviewer and immutable digest.
import {heldWithdrawals,originalEvents,headExpr} from './d1-review-access.js';
import {hasPrivateRevisions} from './d1-private-question-editor.js';
const refuse=(status=400)=>{throw Object.assign(new Error('assignment_scope_invalid'),{status});};
const validId=x=>Number.isSafeInteger(x)&&x>0;
const exact=(x,keys)=>x&&Object.keys(x).sort().join(',')===keys;
async function scope(db,lane,reviewerId){
 if(!['held','original'].includes(lane)||typeof reviewerId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(reviewerId))refuse();
 const held=lane==='held',head=await headExpr(db,lane);
 const revisions=await hasPrivateRevisions(db);
 const latest="FROM content_private_question_revisions p WHERE p.lane='"+lane+"' AND p.question_id=a.question_id ORDER BY p.version DESC LIMIT 1";
 const current=held?(revisions?'a.snapshot=coalesce((SELECT p.snapshot '+latest+'),d.document) AND a.revision_digest IS (SELECT p.digest '+latest+')':'a.snapshot=d.document'):
 (revisions?'a.digest=coalesce((SELECT p.digest '+latest+'),a.digest)':'1');
 const events=held?null:await originalEvents(db);
 const answered=held?'EXISTS(SELECT 1 FROM recalled_held_review_answers n WHERE n.assignment_id=a.id)':"EXISTS(SELECT 1 FROM original_draft_review_events n WHERE n.assignment_id=a.id AND n.kind='answer')";
 const verdict=held?'EXISTS(SELECT 1 FROM recalled_held_review_verdicts v WHERE v.assignment_id=a.id)':"EXISTS(SELECT 1 FROM original_draft_review_events v WHERE v.assignment_id=a.id AND v.kind='verdict')";
 const from=held?`FROM recalled_held_review_assignments a JOIN content_recalled_question_drafts d ON d.question_id=a.question_id
 WHERE a.reviewer_id=? AND d.practice_eligible=0 AND NOT EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=d.question_id)
 AND NOT EXISTS(SELECT 1 FROM ${await heldWithdrawals(db)} w WHERE w.assignment_id=a.id)`:
 `FROM original_draft_review_assignments a JOIN content_library_imports i ON i.import_id=a.import_id
 WHERE a.reviewer_id=? AND i.status='draft' AND i.digest=a.import_digest
 AND NOT EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=a.question_id)
 AND NOT EXISTS(SELECT 1 FROM content_recalled_question_drafts r WHERE r.question_id=a.question_id)
 AND NOT EXISTS(SELECT 1 FROM content_library_imports other,json_each(other.manifest,'$.questions') j
 WHERE other.status='draft' AND other.import_id<>a.import_id AND json_extract(j.value,'$.questionId')=a.question_id)
 AND NOT EXISTS(SELECT 1 FROM ${events} e WHERE e.assignment_id=a.id AND e.kind='withdraw')`;
 return {held,head,answered,from:from+' AND '+current+' AND NOT '+verdict};
}
export async function assignmentDesk(db,input,now){
 if(!exact(input,'after,lane,reviewerId,subject')&&!exact(input,'after,lane,media,reviewerId,subject'))refuse();
 const {lane,reviewerId,subject,after,media=''}=input;
 if(!['','prompt','explanation','none','unknown'].includes(media)||(lane!=='held'&&'media' in input))refuse();
 if(typeof subject!=='string'||subject.length>150||typeof after!=='string'||(after!==''&&(!validId(+after)||String(+after)!==after)))refuse();
 const {held,head,answered,from}=await scope(db,lane,reviewerId);
 const person=await db.prepare('SELECT active,agreed_at FROM recalled_reviewers WHERE user_id=?').bind(reviewerId).first();
 if(!person)refuse(404);
 const label=held?'d.subject':"json_extract(a.snapshot,'$.question.classification.subjects[0]')";
 // Count references in the exact assignment snapshot, not registered objects or delivered media.
 const refs=field=>`CASE WHEN json_type(a.snapshot,'$.${field}')='array' THEN json_array_length(a.snapshot,'$.${field}') ELSE NULL END`;
 const prompt=refs('questionImages'),explanation=refs('explanationImages');
 const mediaFilter={prompt:` AND (${prompt})>0`,explanation:` AND (${explanation})>0`,none:` AND (${prompt})=0 AND (${explanation})=0`,unknown:` AND ((${prompt}) IS NULL OR (${explanation}) IS NULL)`}[media]||'';
 const fields=`a.id assignmentId,a.question_id questionId,a.digest,a.due_at dueAt,${held?'NULL':'a.import_id'} importId,
 ${label} subject,${answered} started,${head} accessHead${held?', '+prompt+' promptReferences, '+explanation+' explanationReferences':''}`;
 const filter=subject?' AND '+label+'=?':'',args=subject?[reviewerId,subject]:[reviewerId];
 const rows=(await db.prepare(`WITH scoped AS (SELECT ${fields} ${from}${filter}${mediaFilter}),
 totals AS (SELECT count(*) total,count(CASE WHEN started THEN 1 END) inProgress,count(CASE WHEN dueAt<? THEN 1 END) overdue FROM scoped),
 page AS (SELECT * FROM scoped WHERE assignmentId>? ORDER BY assignmentId LIMIT 26)
 SELECT * FROM totals LEFT JOIN page ON 1 ORDER BY assignmentId`).bind(...args,now.toISOString(),+after).all()).results;
 const {total,inProgress,overdue}=rows[0];
 const items=rows.filter(x=>x.assignmentId!=null).slice(0,25).map(({total,inProgress,overdue,...item})=>item);
 return {contractId:'assignment-desk-v1',lane,reviewerId,...('media' in input?{media}:{}),eligible:person.active===1&&!!person.agreed_at,total,started:inProgress,overdue,items,next:rows.length>25?String(items.at(-1).assignmentId):null};
}
export async function returnUnanswered(db,input,actor,now){
 if(!exact(input,'confirm,items,lane,reason,reviewerId')||input.confirm!==true)refuse();
 const {items,reason,reviewerId,lane}=input;
 if(!Array.isArray(items)||!items.length||items.length>25||new Set(items.map(x=>x?.assignmentId)).size!==items.length||
 items.some(x=>!exact(x,'assignmentId,digest')||!validId(x.assignmentId)||typeof x.digest!=='string'||!/^[a-f0-9]{64}$/.test(x.digest))||
 typeof reason!=='string'||!reason.trim()||reason.length>400)refuse();
 const {held,head,answered,from}=await scope(db,lane,reviewerId);
 // Materialize and validate the entire selection inside the write. A racing answer blocks the whole batch.
 const insert=held?'INSERT INTO recalled_held_review_withdrawals(assignment_id,reason,actor,recorded_at)':
 'INSERT INTO original_draft_review_events(assignment_id,kind,payload,actor,recorded_at)';
 const sql=`WITH picked AS MATERIALIZED (SELECT a.id ${from} AND NOT ${answered} AND ${head}=0
 AND a.id IN (SELECT json_extract(value,'$.assignmentId') FROM json_each(?))
 AND EXISTS(SELECT 1 FROM json_each(?) j WHERE json_extract(j.value,'$.assignmentId')=a.id AND json_extract(j.value,'$.digest')=a.digest))
 ${insert} SELECT id,${held?'':"'withdraw',"}?,?,? FROM picked WHERE (SELECT count(*) FROM picked)=? RETURNING assignment_id`;
 const json=JSON.stringify(items);
 const rows=(await db.prepare(sql).bind(reviewerId,json,json,held?reason.trim():JSON.stringify({reason:reason.trim()}),actor,now.toISOString(),items.length).all()).results;
 if(rows.length!==items.length)refuse(409);
 return {contractId:'assignment-return-v1',lane,reviewerId,returned:rows.map(x=>x.assignment_id)};
}
