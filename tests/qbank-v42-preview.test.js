import test from 'node:test';
import assert from 'node:assert/strict';
import { setup,R1,R2,L } from './helpers/recalled-review-setup.js';
import { reviewerMayViewImage,openAssignments,changeAssignment } from '../src/adapters/d1-recalled-review.js';
const base='/nmc-preview/recalled-reviewers/open?reviewer='+R1;
async function assigned(){
 const t=await setup();
 await t.owner('POST','/nmc-preview/recalled-reviewers',{userId:R1,displayName:'Fictional A'});
 await t.owner('POST','/nmc-preview/recalled-reviewers',{userId:R2,displayName:'Fictional B'});
 await t.owner('POST','/nmc-preview/recalled-reviewers',{userId:R2,active:false});
 await t.owner('POST','/nmc-preview/recalled-questions/assign-review',{});
 return t;
}
test('preview assignment page validates exact scope and returns stable bounded cursor',async()=>{
 const {owner,d1}=await assigned();
 // Scale to 503 fictional current previews by copying synthetic question metadata through SQL;
 // actual pagination uses unique immutable assignment IDs. No production data.
 const row=d1.raw.prepare('SELECT * FROM recalled_review_assignments LIMIT 1').get();
 // use existing 3 records to prove first/last and after semantics, then separate scale fixture below.
 const first=(await owner('GET',base+'&page=1')).body;
 assert.equal(first.contractId,'recalled-open-assignments-page-v1');
 assert.equal(first.reviewerId,R1);assert.equal(first.total,3);assert.equal(first.next,null);
 const after=first.items[0].assignmentId;
 const second=(await owner('GET',base+'&page=1&after='+after)).body;
 assert.deepEqual(second.items.map(x=>x.assignmentId),first.items.slice(1).map(x=>x.assignmentId));
 assert.equal((await owner('GET',base+'&page=1&subject=Nonexistent')).body.total,0);
 assert.equal((await owner('GET',base+'&page=1&image=with')).body.total,0);
 for(const bad of ['&page=2','&page=1&after=-1','&page=1&image=invalid','&page=1&reviewer='+R2])assert.equal((await owner('GET',base+bad)).status,400);
 assert.equal(row.reviewer_id,R1);
});
test('current preview prompt-media permission follows agreement and closed assignment',async()=>{
 const {owner,as,d1,v}=await assigned();
 const open=(await owner('GET',base)).body.items;
 assert.equal(await reviewerMayViewImage(d1,R1,open[0].questionVersionId),false,'agreement required');
 await as(R1)('POST','/reviewer/agree',{consentName:false,consentCertificate:false});
 assert.equal(await reviewerMayViewImage(d1,R1,open[0].questionVersionId),true);
 assert.equal(await reviewerMayViewImage(d1,R2,open[0].questionVersionId),false);
 assert.equal(await reviewerMayViewImage(d1,L,open[0].questionVersionId),false);
 await owner('POST','/nmc-preview/recalled-questions/assignment',{assignmentId:open[0].assignmentId,action:'withdraw'});
 assert.equal(await reviewerMayViewImage(d1,R1,open[0].questionVersionId),false,'withdrawn assignment denies media');
 await as(R1)('POST','/reviewer/cant-judge',{assignmentId:open[1].assignmentId});
 assert.equal(await reviewerMayViewImage(d1,R1,open[1].questionVersionId),false,'cant judge closes access');
 await as(R1)('POST','/reviewer/answer',{assignmentId:open[2].assignmentId,optionId:'a',confidence:3});
 assert.equal(await reviewerMayViewImage(d1,R1,open[2].questionVersionId),true,'answered open version still inspectable');
 await owner('POST','/nmc-preview/recalled-reviewers',{userId:R1,active:false});
 assert.equal(await reviewerMayViewImage(d1,R1,open[2].questionVersionId),false);
});
test('503 current assignments traverse all pages without duplicate or silent cutoff',async()=>{
 const {d1}=await assigned();
 const first=d1.raw.prepare("SELECT * FROM catalog_questions WHERE status='admin_preview' LIMIT 1").get();
 const teaching=d1.raw.prepare('SELECT * FROM catalog_question_teaching WHERE question_version_id=?').get(first.question_version_id);
 const insert=(table,row)=>d1.raw.prepare('INSERT INTO '+table+' ('+Object.keys(row).join(',')+') VALUES ('+Object.keys(row).map(()=>'?').join(',')+')').run(...Object.values(row));
 for(let i=0;i<500;i++){
  const id='UPYQ-'+(100000+i).toString(16).padStart(20,'0'),qv=id+'@1';
  insert('catalog_questions',{...first,question_version_id:qv,question_id:id,position:1000+i});
  insert('catalog_question_teaching',{...teaching,question_version_id:qv});
  insert('recalled_review_assignments',{question_version_id:qv,reviewer_id:R1,double_check:0,assigned_by:R2,assigned_at:'2026-12-15T00:00:00Z',due_at:'2026-12-22T00:00:00Z'});
 }
 let after='',ids=[];
 do{const r=await openAssignments(d1,{reviewerId:R1,page:true,after});assert.equal(r.total,503);assert.ok(r.items.length<=25);ids.push(...r.items.map(x=>x.assignmentId));after=r.next;}while(after!==null);
 assert.equal(ids.length,503);assert.equal(new Set(ids).size,503);
});
test('preview bulk requires supplied reviewer scope and races preserve answered work',async()=>{
 const {d1,owner,as,clock}=await assigned();
 const open=(await owner('GET',base)).body.items;
 const bulk=await owner('POST','/nmc-preview/recalled-questions/assignments',{assignmentIds:[open[0].assignmentId],reviewerId:R2,action:'withdraw'});
 assert.equal(bulk.status,200);assert.equal(bulk.body.changed.length,0);
 assert.equal(bulk.body.refused[0].reason,'recalled_assignment_not_open');
 let injected=false;const original=d1.batch.bind(d1);
 d1.batch=async statements=>{
  if(!injected&&statements.some(x=>x.params?.[0]==='recalled_preview_change_current')){
   injected=true;
   d1.raw.prepare("INSERT INTO recalled_review_answers(assignment_id,chosen_option_id,confidence,matched,answered_at) VALUES (?,'a',3,1,?)").run(open[1].assignmentId,clock.at.toISOString());
  }
  return original(statements);
 };
 const result=await owner('POST','/nmc-preview/recalled-questions/assignment',{assignmentId:open[1].assignmentId,action:'withdraw'});
 assert.equal(result.status,409);assert.equal(injected,true);
 assert.equal(d1.raw.prepare('SELECT count(*) n FROM recalled_review_assignment_events WHERE assignment_id=?').get(open[1].assignmentId).n,0);
});
test('withdraw winning a race prevents later blind answer from being written',async()=>{
 const {d1,as,owner,clock}=await assigned();
 await as(R1)('POST','/reviewer/agree',{consentName:false,consentCertificate:false});
 const id=(await owner('GET',base)).body.items[0].assignmentId;
 const original=d1.batch.bind(d1);
 d1.batch=async statements=>{
  if(statements.some(x=>x.params?.[0]==='recalled_preview_answer_current')){
   d1.raw.prepare("INSERT INTO recalled_review_assignment_events(assignment_id,action,actor_id,recorded_at) VALUES (?,'withdrawn',?,?)").run(id,R2,clock.at.toISOString());
  }
  return original(statements);
 };
 const r=await as(R1)('POST','/reviewer/answer',{assignmentId:id,optionId:'a',confidence:3});
 assert.equal(r.status,409);
 assert.equal(d1.raw.prepare('SELECT count(*) n FROM recalled_review_answers WHERE assignment_id=?').get(id).n,0);
});
test('paged management shows count/next, clears selections and pins scope across navigation',async()=>{
 const {mountReviewersAdmin}=await import('../web/reviewers-admin.js');
 const handlers={},calls=[],root={innerHTML:'',addEventListener(k,f){handlers[k]=f},removeEventListener(){},querySelector(){return null},querySelectorAll(){return []}};
 const who={userId:R1,displayName:'Fictional A',active:true,open:30};
 const page=(after)=>({contractId:'recalled-open-assignments-page-v1',reviewerId:R1,subject:'',image:'',after,total:30,items:[{assignmentId:after?26:1,subject:'Fictional',label:'Synthetic',stem:after?'Second page':'First page',dueAt:'2026-12-20',image:false}],next:after?null:'1'});
 mountReviewersAdmin({root,reviewers:async()=>({reviewers:[who],overview:{pipeline:{},overdue:[],spotCheck:[]},invites:[]}),setReviewer:async()=>({}),assignReview:async()=>({}),assignmentDesk:async()=>({}),openAssignments:async(id,scope)=>{calls.push([id,scope]);return page(scope.after)}});
 await new Promise(r=>setImmediate(r));
 await handlers.click({target:{closest:s=>s==='[data-rv-manage]'?{getAttribute:()=>R1}:null}});
 assert.match(root.innerHTML,/30 matching unanswered previews/);assert.match(root.innerHTML,/Next 25/);
 handlers.change({target:{checked:true,closest:s=>s==='[data-rv-mpick]'?{getAttribute:()=>1,checked:true}:null}});
 assert.match(root.innerHTML,/1 selected/);
 await handlers.click({target:{closest:s=>s==='[data-rv-page]'?{getAttribute:()=>'next'}:null}});
 assert.match(root.innerHTML,/Second page/);assert.match(root.innerHTML,/0 selected/);assert.match(root.innerHTML,/Previous/);
 assert.deepEqual(calls.map(x=>x[1].after),['','1']);
});

test('held assignment manager renders reference filters and preserves cursor scope',async()=>{
 const {mountReviewersAdmin}=await import('../web/reviewers-admin.js');
 const handlers={},calls=[],root={innerHTML:'',addEventListener(k,f){handlers[k]=f},removeEventListener(){},querySelector(q){if(q==='[data-desk-subject]')return {value:'Fictional'};if(q==='[data-desk-media]')return {value:'prompt'};return null;},querySelectorAll(){return []}};
 const who={userId:R1,displayName:'Fictional A',active:true,open:30};
 let mismatch=false;const page=q=>({contractId:'assignment-desk-v1',reviewerId:R1,lane:'held',media:mismatch?'none':q.media,total:26,started:0,overdue:0,eligible:true,items:[{assignmentId:q.after?26:1,subject:'Fictional',questionId:'UPYQ-000001',dueAt:'2026-12-20',promptReferences:1,explanationReferences:0,started:0,accessHead:0}],next:q.after?null:'1'});
 mountReviewersAdmin({root,reviewers:async()=>({reviewers:[who],overview:{pipeline:{},overdue:[],spotCheck:[]},invites:[]}),setReviewer:async()=>({}),assignReview:async()=>({}),assignmentDesk:async q=>{calls.push(q);return page(q);},openAssignments:async()=>({contractId:'recalled-open-assignments-page-v1',reviewerId:R1,subject:'',image:'',after:'',total:0,items:[],next:null})});
 await new Promise(r=>setImmediate(r));
 await handlers.click({target:{closest:s=>s==='[data-rv-manage]'?{getAttribute:()=>R1}:null}});
 await handlers.click({target:{closest:s=>s==='[data-rv-lane]'?{dataset:{rvLane:'held'}}:null}});
 assert.match(root.innerHTML,/Question image referenced/);assert.match(root.innerHTML,/References only; availability/);
 await handlers.click({target:{closest:s=>s==='[data-desk-page]'?{dataset:{deskPage:''}}:null}});
 await handlers.click({target:{closest:s=>s==='[data-desk-page]'?{dataset:{deskPage:'next'}}:null}});
 assert.deepEqual(calls.map(x=>[x.media,x.after]),[['',''],['prompt',''],['prompt','1']]);
 assert.match(root.innerHTML,/1 question \/ 0 explanation image references/);
 mismatch=true;await handlers.click({target:{closest:s=>s==='[data-desk-page]'?{dataset:{deskPage:''}}:null}});
 assert.match(root.innerHTML,/Queue unavailable/);assert.doesNotMatch(root.innerHTML,/data-desk-return/);
});
