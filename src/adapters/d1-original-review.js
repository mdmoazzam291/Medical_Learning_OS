import {originalEvents,headExpr,accessEnabled} from './d1-review-access.js';
// Private first-party draft review over existing library imports. Never changes imports,
// canonical catalogue, source rights, review approvals or learner data.
import { validateImport } from '../domain/content-library.js';
import { sha256Hex } from '../domain/pg-jsonb.js';
import { reviewerRow } from './d1-recalled-review.js';
import { heldOwnerReviewers, HeldReviewError } from './d1-held-review.js';
import {activePrivateSnapshot,hasPrivateRevisions} from './d1-private-question-editor.js';
const fail=(status,code)=>{throw new HeldReviewError(status,'original_review_'+code);};
const bad=()=>fail(400,'invalid'), stale=()=>fail(409,'stale_or_unavailable'), missing=()=>fail(404,'not_found');
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(v);
const validQuestion=v=>validId(v)&&!/^UPYQ-/i.test(v);
const sha=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const safeId=v=>Number.isSafeInteger(v)&&v>0;
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max?v.trim():null;
const keys=(v,k)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===k;
const all=async(db,sql,...p)=>(await db.prepare(sql).bind(...p).all()).results??[];
const one=async(db,sql,...p)=>db.prepare(sql).bind(...p).first();
const section=(url,allowed)=>{const got=[...url.searchParams.keys()];if(got.some(x=>!allowed.includes(x))||new Set(got).size!==got.length)bad();};
const cursor=v=>{if(v===null||v==='')return 0;const n=Number(v);if(!safeId(n)||String(n)!==v)bad();return n;};
const ownerReceipt=(contractId,more)=>({contractId,...more,privateOnly:true,publishesToLearners:false});
const original=q=>validQuestion(q?.questionId)&&Array.isArray(q.origins)&&q.origins.length===0;
async function batch(db,id,expected=null){
 if(!validId(id)||(expected!==null&&!sha(expected)))bad();
 const row=await one(db,"SELECT import_id,manifest,digest,status FROM content_library_imports WHERE import_id=?",id);
 if(!row)missing();
 if(row.status!=='draft'||(expected!==null&&row.digest!==expected)||await sha256Hex(row.manifest)!==row.digest)stale();
 let manifest;try{manifest=JSON.parse(row.manifest);validateImport(manifest);}catch{stale();}
 if(manifest.importId!==id)stale();
 return {row,manifest};
}
// Candidate identity must not already exist in another live import, the recalled desk or catalogue.
const collisionFree=`NOT EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id=?)
 AND NOT EXISTS(SELECT 1 FROM content_recalled_question_drafts r WHERE r.question_id=?)
 AND NOT EXISTS(SELECT 1 FROM content_library_imports i,json_each(i.manifest,'$.questions') j
 WHERE i.import_id<>? AND i.status='draft' AND json_extract(j.value,'$.questionId')=?)`;
const collisionParams=(id,qid)=>[qid,qid,id,qid];
async function target(db,b,qid,knownRevision=undefined){
 if(!validQuestion(qid))bad();
 const qs=b.manifest.questions.filter(q=>q.questionId===qid);
 if(qs.length!==1||!original(qs[0]))stale();
 if(!(await one(db,'SELECT '+collisionFree+' ok',...collisionParams(b.row.import_id,qid)))?.ok)stale();
 const q=qs[0], sources=q.sourceIds.map(id=>b.manifest.sources.find(s=>s.sourceId===id));
 if(sources.some(s=>!s)||!q.classification.subjects.length)stale();
 const snapshot=JSON.stringify({question:q,sources});
 if(snapshot.length>200000)stale();
 const revision=await activePrivateSnapshot(db,{lane:'original',questionId:qid,sourceRef:b.row.import_id,sourceDigest:b.row.digest,baseline:snapshot,knownRevision}).catch(()=>stale());
 const current=JSON.parse(revision.snapshot);
 return {q:current.question,sources:current.sources,snapshot:revision.snapshot,digest:revision.digest,version:revision.version};
}
async function reviewer(db,id,now=null){
 const r=await reviewerRow(db,id);
 if(!r?.agreed_at)fail(403,'reviewer_required');
 if(now&&r.away_until&&r.away_until>=now.toISOString().slice(0,10))fail(409,'reviewer_unavailable');
 return r;
}
export async function originalOwnerBatches(db,url){
 section(url,['after']);const after=url.searchParams.get('after')||'';if(after&&!validId(after))bad();
 const rows=await all(db,`SELECT i.import_id importId,i.digest,
 (SELECT count(*) FROM json_each(i.manifest,'$.questions') j WHERE json_type(j.value,'$.origins')='array' AND json_array_length(j.value,'$.origins')=0 AND lower(json_extract(j.value,'$.questionId')) NOT LIKE 'upyq-%') total
 FROM content_library_imports i WHERE i.status='draft' AND i.import_id>? ORDER BY i.import_id LIMIT 101`,after);
 return ownerReceipt('original-owner-batches-v1',{items:rows.slice(0,100).filter(r=>r.total>0),next:rows.length>100?rows[99].importId:null});
}
export const originalOwnerReviewers=heldOwnerReviewers;
async function batchRevisions(db,importId){
 if(!await hasPrivateRevisions(db))return new Map();
 const rows=await all(db,`SELECT p.* FROM content_private_question_revisions p WHERE p.lane='original' AND p.source_ref=? AND p.version=(SELECT max(version) FROM content_private_question_revisions WHERE lane=p.lane AND question_id=p.question_id)`,importId);
 return new Map(rows.map(x=>[x.question_id,x]));
}
async function projectOriginalRows(db,b,ids=null){
 const counts=await all(db,`SELECT a.question_id,a.digest,count(*) assigned,
 SUM(EXISTS(SELECT 1 FROM original_draft_review_events e WHERE e.assignment_id=a.id AND e.kind='answer')) answered,
 SUM(EXISTS(SELECT 1 FROM original_draft_review_events e WHERE e.assignment_id=a.id AND e.kind='verdict')) reviewed,
 SUM(EXISTS(SELECT 1 FROM original_draft_review_events e WHERE e.assignment_id=a.id AND e.kind='verdict' AND json_extract(e.payload,'$.decision') IN ('concern','cannot_verify'))) concerns
 FROM original_draft_review_assignments a
 WHERE a.import_id=? AND a.import_digest=? AND NOT EXISTS(SELECT 1 FROM ${await originalEvents(db)} e WHERE e.assignment_id=a.id AND e.kind='withdraw') GROUP BY a.question_id,a.digest`,b.row.import_id,b.row.digest);
 const map=new Map(counts.map(({question_id,digest,...r})=>[question_id+':'+digest,r]));
 const items=[],revisions=await batchRevisions(db,b.row.import_id);
 for(const q of b.manifest.questions.filter(q=>original(q)&&(!ids||ids.has(q.questionId)))){
  let assignable=true,t=null;try{t=await target(db,b,q.questionId,revisions.get(q.questionId)??null);}catch(e){if(!(e instanceof HeldReviewError))throw e;assignable=false;}
  items.push({id:q.questionId,subject:(t?.q??q).classification.subjects.join(', '),stem:(t?.q??q).stem.slice(0,240),...(map.get(q.questionId+':'+t?.digest)||{assigned:0,answered:0,reviewed:0,concerns:0}),assignable});
 }
 return items;
}

export async function originalOwnerList(db,url){
 section(url,['importId']);const b=await batch(db,url.searchParams.get('importId'));
 return ownerReceipt('original-owner-list-v1',{importId:b.row.import_id,digest:b.row.digest,items:await projectOriginalRows(db,b)});
}
// Scan a bounded ordered slice across all private first-party manifests. Search
// narrows candidates on baseline OR latest revision; exact projection then
// filters the verified current text. No authority or count inferred from SQL preview.
export async function originalOwnerBank(db,url){
 section(url,['afterBatch','afterId','importId','search','subject']);
 const afterBatch=url.searchParams.get('afterBatch')||'',afterId=url.searchParams.get('afterId')||'',importId=url.searchParams.get('importId')||'',search=url.searchParams.get('search')||'',subject=url.searchParams.get('subject')||'';
 if(Boolean(afterBatch)!==Boolean(afterId)||(afterBatch&&!validId(afterBatch))||(afterId&&!validQuestion(afterId))||(importId&&!validId(importId))||search.length>120||subject.length>60||(importId&&afterBatch&&importId!==afterBatch))bad();
 const revisions=await hasPrivateRevisions(db);
 const rev=revisions?` OR EXISTS(SELECT 1 FROM content_private_question_revisions p WHERE p.lane='original' AND p.source_ref=i.import_id AND p.question_id=json_extract(j.value,'$.questionId')
  AND p.version=(SELECT max(version) FROM content_private_question_revisions WHERE lane=p.lane AND question_id=p.question_id)
  AND instr(lower(substr(json_extract(p.snapshot,'$.question.stem'),1,240)),lower(?))>0)`:'';
 const rows=await all(db,`SELECT DISTINCT i.import_id importId,json_extract(j.value,'$.questionId') id
 FROM content_library_imports i,json_each(i.manifest,'$.questions') j
 WHERE i.status='draft' AND json_type(j.value,'$.origins')='array' AND json_array_length(j.value,'$.origins')=0
 AND lower(json_extract(j.value,'$.questionId')) NOT LIKE 'upyq-%'
 AND (i.import_id>? OR (i.import_id=? AND json_extract(j.value,'$.questionId')>?))
 ${importId?'AND i.import_id=?':''}
 ${search?`AND (instr(lower(json_extract(j.value,'$.questionId')),lower(?))>0 OR instr(lower(substr(json_extract(j.value,'$.stem'),1,240)),lower(?))>0${rev})`:''}
 ORDER BY i.import_id,id LIMIT 26`,afterBatch,afterBatch,afterId,...(importId?[importId]:[]),...(search?[search,search,...(revisions?[search]:[])]:[]));
 const slice=[],groups=new Map(),items=[];
 for(const row of rows.slice(0,25)){if(!validId(row.importId)||!validQuestion(row.id))stale();if(!groups.has(row.importId)){if(groups.size===4)break;groups.set(row.importId,new Set());}slice.push(row);groups.get(row.importId).add(row.id);}
 for(const [id,ids] of groups){
  const b=await batch(db,id), projected=await projectOriginalRows(db,b,ids);
  if(projected.length!==ids.size)stale();
  for(const q of projected){
   if((subject&&!q.subject.split(',').map(x=>x.trim()).includes(subject))||(search&&![q.id,q.stem].some(x=>x.toLowerCase().includes(search.toLowerCase()))))continue;
   items.push({...q,batchId:id,batchDigest:b.row.digest});
  }
 }
 items.sort((a,b)=>a.batchId<b.batchId?-1:a.batchId>b.batchId?1:a.id<b.id?-1:a.id>b.id?1:0);
 return ownerReceipt('original-owner-bank-v1',{items,scanned:slice.length,next:rows.length>slice.length?{batch:slice.at(-1).importId,id:slice.at(-1).id}:null});
}
function reviewEvents(rows){const m=Object.fromEntries(rows.map(r=>[r.kind,JSON.parse(r.payload)]));return m;}
async function events(db,id){return reviewEvents(await all(db,`SELECT kind,payload FROM ${await originalEvents(db)} WHERE assignment_id=?`,id));}
export async function originalOwnerDetail(db,url){
 section(url,['importId','id','after']);const b=await batch(db,url.searchParams.get('importId')),qid=url.searchParams.get('id'),after=cursor(url.searchParams.get('after'));
 const t=await target(db,b,qid), rows=await all(db,`SELECT ${await headExpr(db,'original')} accessHead,a.id,a.reviewer_id,r.display_name reviewer,a.digest,a.assigned_at,a.due_at,
 (SELECT payload FROM original_draft_review_events WHERE assignment_id=a.id AND kind='answer') ans,
 (SELECT payload FROM original_draft_review_events WHERE assignment_id=a.id AND kind='verdict') verdict,
 (SELECT payload FROM ${await originalEvents(db)} WHERE assignment_id=a.id AND kind='withdraw') withdrawn
 FROM original_draft_review_assignments a JOIN recalled_reviewers r ON r.user_id=a.reviewer_id WHERE a.import_id=? AND a.question_id=? AND a.id>? ORDER BY a.id LIMIT 41`,b.row.import_id,qid,after);
 const assignments=rows.slice(0,40).map(x=>({...x,answer:x.ans?JSON.parse(x.ans):null,verdict:x.verdict?JSON.parse(x.verdict).decision:null,reviewEvidence:x.verdict?JSON.parse(x.verdict):null,withdrawn:Boolean(x.withdrawn),historical:x.digest!==t.digest}));
 return ownerReceipt('original-owner-detail-v1',{importDigest:b.row.digest,id:qid,subject:t.q.classification.subjects.join(', '),document:t.q,sources:t.sources,revision:t.version,currentDigest:t.digest,assignments,next:rows.length>40?String(rows[39].id):null});
}
const currentGuard=`EXISTS(SELECT 1 FROM content_library_imports i WHERE i.import_id=? AND i.digest=? AND i.status='draft' AND i.manifest=?)
 AND ${collisionFree}`;
const currentParams=(b,qid)=>[b.row.import_id,b.row.digest,b.row.manifest,...collisionParams(b.row.import_id,qid)];
export async function originalAssign(db,body,actor,now,transfer=null){
 if(!keys(body,'confirm,digest,dueDays,ids,importId,reviewerId')||body.confirm!==true||!sha(body.digest)||!validId(body.importId)||!uuid(body.reviewerId)||!Array.isArray(body.ids)||body.ids.length<1||body.ids.length>25||!body.ids.every(validQuestion)||new Set(body.ids).size!==body.ids.length||!Number.isInteger(body.dueDays)||body.dueDays<1||body.dueDays>30)bad();
 const r=await reviewer(db,body.reviewerId,now), b=await batch(db,body.importId,body.digest);
 const at=now.toISOString(),day=at.slice(0,10),due=new Date(now.getTime()+body.dueDays*86400000).toISOString();
 const plans=[],revisions=await batchRevisions(db,b.row.import_id);
 for(const id of body.ids){
  const t=await target(db,b,id,revisions.get(id)??null);
  const x=await one(db,`SELECT a.id,EXISTS(SELECT 1 FROM ${await originalEvents(db)} e WHERE e.assignment_id=a.id AND e.kind='withdraw') withdrawn
   FROM original_draft_review_assignments a WHERE import_id=? AND question_id=? AND reviewer_id=? AND import_digest=? AND digest=?`,b.row.import_id,id,r.user_id,b.row.digest,t.digest);
  if(x?.withdrawn)fail(409,'withdrawn_assignment');
  plans.push({id,t,x});
 }
 const st=[];
 // One bounded exact import assertion for the transaction, not a large manifest per item.
 if(plans.some(p=>!p.x))st.push(db.prepare(`INSERT INTO mlos_batch_assertions(code,ok) SELECT 'original_review_import_current',
  EXISTS(SELECT 1 FROM content_library_imports i WHERE i.import_id=? AND i.digest=? AND i.status='draft' AND i.manifest=?)
  AND EXISTS(SELECT 1 FROM recalled_reviewers r WHERE r.user_id=? AND r.active=1 AND r.agreed_at IS NOT NULL AND (r.away_until IS NULL OR r.away_until<?))`).bind(b.row.import_id,b.row.digest,b.row.manifest,r.user_id,day));
 for(const {id,t,x} of plans)if(!x){
  st.push(db.prepare(`INSERT INTO mlos_batch_assertions(code,ok) SELECT 'original_review_identity_current', ${collisionFree}`).bind(...collisionParams(b.row.import_id,id)));
  st.push(db.prepare('INSERT INTO original_draft_review_assignments(import_id,import_digest,question_id,reviewer_id,snapshot,digest,assigned_by,assigned_at,due_at) VALUES(?,?,?,?,?,?,?,?,?)').bind(b.row.import_id,b.row.digest,id,r.user_id,t.snapshot,t.digest,actor,at,due));
 }
 if(transfer){
  const p=plans[0];
  if(!p||plans.length!==1||p.x||p.t.digest!==transfer.digest)fail(409,'assignment_conflict');
  st.push(db.prepare(`INSERT INTO mlos_batch_assertions(code,ok) SELECT 'original_review_identity_current',
   EXISTS(SELECT 1 FROM original_draft_review_assignments a WHERE id=? AND import_id=? AND import_digest=? AND question_id=? AND digest=? AND reviewer_id<>?
   AND NOT EXISTS(SELECT 1 FROM original_draft_review_events WHERE assignment_id=a.id))`).bind(transfer.assignmentId,body.importId,body.digest,p.id,p.t.digest,r.user_id));
  st.push(db.prepare("INSERT INTO original_draft_review_events(assignment_id,kind,payload,actor,recorded_at) VALUES(?,'withdraw',?,?,?)").bind(transfer.assignmentId,JSON.stringify({reason:transfer.reason}),actor,at));
 }
 if(st.length)try{await db.batch(st);}catch{fail(409,'assignment_conflict_reconcile');}
 const receipts=[];
 for(const {id,t,x} of plans){
  const a=await one(db,'SELECT id FROM original_draft_review_assignments WHERE import_id=? AND question_id=? AND reviewer_id=? AND import_digest=? AND digest=?',b.row.import_id,id,r.user_id,b.row.digest,t.digest);
  if(!a)fail(503,'receipt_unavailable');
  receipts.push({id,assignmentId:a.id,digest:t.digest,status:x?'unchanged':'assigned'});
 }
 return ownerReceipt('original-owner-assign-v1',{receipts});
}
export async function originalWithdraw(db,body,actor,now){
 if(!keys(body,'assignmentId,reason')||!safeId(body.assignmentId)||!text(body.reason,400))bad();
 if(await accessEnabled(db)&&await one(db,"SELECT 1 FROM private_review_access WHERE lane='original' AND assignment_id=?",body.assignmentId))stale();
  if(!await one(db,'SELECT id FROM original_draft_review_assignments WHERE id=?',body.assignmentId))missing();
 const payload=JSON.stringify({reason:body.reason.trim()});
 await db.prepare("INSERT INTO original_draft_review_events(assignment_id,kind,payload,actor,recorded_at) VALUES(?,'withdraw',?,?,?) ON CONFLICT(assignment_id,kind) DO NOTHING").bind(body.assignmentId,payload,actor,now.toISOString()).run();
 const row=await one(db,"SELECT payload,actor FROM original_draft_review_events WHERE assignment_id=? AND kind='withdraw'",body.assignmentId);
 if(!row||row.payload!==payload||row.actor!==actor)fail(409,'withdrawal_immutable');
 return ownerReceipt('original-owner-withdraw-v1',{assignmentId:body.assignmentId,status:'withdrawn'});
}
async function owned(db,user,id){
 if(!safeId(id))bad();const r=await reviewer(db,user);
 const a=await one(db,`SELECT ${await headExpr(db,'original')} accessHead,a.* FROM original_draft_review_assignments a WHERE a.id=? AND a.reviewer_id=?
 AND NOT EXISTS(SELECT 1 FROM ${await originalEvents(db)} e WHERE e.assignment_id=a.id AND e.kind='withdraw')`,id,r.user_id);
 if(!a)missing();
 const b=await batch(db,a.import_id,a.import_digest),t=await target(db,b,a.question_id);
 if(t.snapshot!==a.snapshot||t.digest!==a.digest)stale();
 return {a,b,t,r,e:await events(db,id)};
}
async function reviewerRows(db,user,url){
 if(url)section(url,['after']);
 const after=url?cursor(url.searchParams.get('after')):0,r=await reviewer(db,user);
 const current=await hasPrivateRevisions(db)?"AND (NOT EXISTS(SELECT 1 FROM content_private_question_revisions p WHERE p.lane='original' AND p.question_id=a.question_id) OR a.digest=(SELECT p.digest FROM content_private_question_revisions p WHERE p.lane='original' AND p.question_id=a.question_id ORDER BY p.version DESC LIMIT 1))":"";
 const visible=`FROM original_draft_review_assignments a JOIN content_library_imports i ON i.import_id=a.import_id
 WHERE a.reviewer_id=? AND a.id>? AND i.status='draft' AND i.digest=a.import_digest ${current}
 AND NOT EXISTS(SELECT 1 FROM ${await originalEvents(db)} e WHERE e.assignment_id=a.id AND e.kind='withdraw')`;
 if(!url){
   const row=await one(db,`SELECT a.id assignmentId, json_extract(a.snapshot,'$.question.classification.subjects[0]') subject,
     EXISTS(SELECT 1 FROM original_draft_review_events e WHERE e.assignment_id=a.id AND e.kind='answer') AS resume, count(*) OVER () AS pending
     ${visible} AND NOT EXISTS(SELECT 1 FROM original_draft_review_events e WHERE e.assignment_id=a.id AND e.kind='verdict')
     ORDER BY resume DESC, a.due_at, a.id LIMIT 1`,r.user_id,0);
   return row ? {pending:row.pending,assignmentId:row.assignmentId,subject:row.subject,resume:!!row.resume} : {pending:0};
 }
 const rows=await all(db,`SELECT a.id assignmentId,a.question_id questionId,a.due_at dueAt,
 (SELECT recorded_at FROM original_draft_review_events WHERE assignment_id=a.id AND kind='answer') answeredAt,
 (SELECT json_extract(payload,'$.decision') FROM original_draft_review_events WHERE assignment_id=a.id AND kind='verdict') verdict,
 a.snapshot ${visible}
 ORDER BY a.id LIMIT 41`,r.user_id,after);
 // Only metadata; no stem, answer, explanation, sources or other reviewers' content in list.
 return {contractId:'original-reviewer-list-v1',items:rows.slice(0,40).map(({snapshot,...x})=>({...x,subject:JSON.parse(snapshot).question.classification.subjects.join(', ')})),next:rows.length>40?String(rows[39].assignmentId):null};
}
export function originalReviewerList(db,user,url){return reviewerRows(db,user,url);}
export function originalReviewerWork(db,user){return reviewerRows(db,user,null);}
export async function originalReviewerDetail(db,user,id){
 const {a,t,e}=await owned(db,user,id);
 const recheck=!!await one(db,'SELECT 1 ok FROM original_draft_review_assignments WHERE import_id=? AND question_id=? AND reviewer_id=? AND id<>? AND digest<>? LIMIT 1',a.import_id,a.question_id,a.reviewer_id,a.id,a.digest);
 return {contractId:'original-reviewer-detail-v1',assignmentId:id,digest:a.digest,accessHead:a.accessHead,recheck:!!a.accessHead||recheck,questionId:t.q.questionId,subject:t.q.classification.subjects.join(', '),
 stem:t.q.stem,options:t.q.options.map(o=>({id:o.optionId,text:o.text})),images:[],
 ...(e.answer?{answer:e.answer,proposedKey:t.q.answerOptionId,explanation:t.q.explanation,sources:t.sources,verdict:e.verdict??null}:{})};
}
async function saveEvent(db,o,kind,data,now){
 const {a,b,r,e}=o,payload=JSON.stringify(data);
 if(e.withdraw)stale();
 if(e[kind]){
  if(JSON.stringify(e[kind])!==payload)fail(409,kind+'_immutable');
  return;
 }
 const w=await db.prepare(`INSERT INTO original_draft_review_events(assignment_id,kind,payload,actor,recorded_at)
 SELECT ?,?,?,?,? WHERE ${currentGuard}
 AND EXISTS(SELECT 1 FROM original_draft_review_assignments a JOIN recalled_reviewers r ON r.user_id=a.reviewer_id WHERE a.id=? AND r.user_id=? AND r.active=1 AND r.agreed_at IS NOT NULL
 AND ${await headExpr(db,'original')}=? AND NOT EXISTS(SELECT 1 FROM ${await originalEvents(db)} e WHERE e.assignment_id=a.id AND e.kind='withdraw'))
 ${kind==='verdict'?"AND EXISTS(SELECT 1 FROM original_draft_review_events WHERE assignment_id=? AND kind='answer')":""}
 ON CONFLICT(assignment_id,kind) DO NOTHING`).bind(a.id,kind,payload,r.user_id,now.toISOString(),...currentParams(b,a.question_id),a.id,r.user_id,a.accessHead,...(kind==='verdict'?[a.id]:[])).run();
 if(w.meta?.changes!==1){
  const latest=await events(db,a.id);
  if(latest.withdraw||JSON.stringify(latest[kind])!==payload)fail(409,kind+'_reconcile');
 }
}
export async function originalAnswer(db,user,body,now){
 if(!keys(body,body?.accessHead===undefined?'assignmentId,confidence,note,optionId':'accessHead,assignmentId,confidence,note,optionId')||!safeId(body.assignmentId))bad();
 const o=await owned(db,user,body.assignmentId),note=body.note===null?null:text(body.note,2000);
 if((body.accessHead??0)!==o.a.accessHead)stale();
 if((body.note!==null&&!note)||(body.optionId===null?body.confidence!==null||!note:!o.t.q.options.some(x=>x.optionId===body.optionId)||!Number.isInteger(body.confidence)||body.confidence<1||body.confidence>3))bad();
 await saveEvent(db,o,'answer',{optionId:body.optionId,confidence:body.confidence,note},now);
 return originalReviewerDetail(db,user,body.assignmentId);
}
export async function originalVerdict(db,user,body,now){
 if(!keys(body,'assignmentId,evidence,note,verdict')||!safeId(body.assignmentId)||!['no_concern','concern','cannot_verify'].includes(body.verdict)||!text(body.note,2000)||(body.evidence!==null&&!text(body.evidence,500))||(body.verdict==='concern'&&!body.evidence))bad();
 const o=await owned(db,user,body.assignmentId);if(!o.e.answer)fail(409,'answer_first');
 await saveEvent(db,o,'verdict',{decision:body.verdict,note:body.note.trim(),evidence:body.evidence===null?null:body.evidence.trim()},now);
 return originalReviewerDetail(db,user,body.assignmentId);
}
