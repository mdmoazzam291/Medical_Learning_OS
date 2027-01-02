import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,R1,R2,L} from './helpers/recalled-review-setup.js';
import {readFileSync} from 'node:fs';
import {reviewersAdminMarkup,reviewHistoryMarkup,historyMediaSlots} from '../web/reviewers-admin.js';
import {heldAssign,heldAnswer,heldVerdict,heldWithdraw} from '../src/adapters/d1-held-review.js';
import {stageImport} from '../src/adapters/d1-library.js';
import {parsePgJson} from '../src/domain/pg-jsonb.js';
import {originalAssign,originalAnswer,originalVerdict} from '../src/adapters/d1-original-review.js';
const now=new Date('2026-12-31T00:00:00Z');
const path=(id,lane,after='')=>'/nmc-preview/recalled-reviewers/history?'+new URLSearchParams({reviewer:id,lane,...(after?{after}:{})});
test('reviewer cards offer read-only history even before first review',()=>{
 const html=reviewersAdminMarkup({reviewers:[{userId:R1,displayName:'Fictional Reviewer',active:true,level:'L1'}],overview:{},view:'reviewers'});
 assert.match(html,/data-rv-history="/);assert.match(html,/Reviewed questions/);
});
test('Admin history is reviewer-specific, preserves exact lane and withdrawn evidence, and is read-only',async()=>{
 const {d1,owner,as,v}=await setup();
 d1.raw.exec(readFileSync('cloudflare/d1-content/0025_held_draft_reviews.sql','utf8'));
 d1.raw.exec(readFileSync('cloudflare/d1-content/0026_original_draft_reviews.sql','utf8'));
 const a=as(R1),b=as(R2);
 for(const [id,reviewer] of [[R1,a],[R2,b]]){await owner('POST','/nmc-preview/recalled-reviewers',{userId:id,displayName:'Synthetic '+id.slice(-1)});await reviewer('POST','/reviewer/agree',{consentName:false,consentCertificate:false});}
 await owner('POST','/nmc-preview/recalled-questions/assign-review',{});
 const a1=(await a('GET','/reviewer/queue')).body.items.find(x=>x.questionVersionId===v[0]);
 await a('POST','/reviewer/answer',{assignmentId:a1.assignmentId,optionId:'a',confidence:3});
 const b1=(await b('GET','/reviewer/queue')).body.items[0];await b('POST','/reviewer/answer',{assignmentId:b1.assignmentId,optionId:'a',confidence:2});
 const id='UPYQ-000001';
 const doc={format:'mlos-recalled-question-v1',id,subject:'Fictional',label:'Recalled',recalledIn:[{exam:'Synthetic',years:[2020]}],stem:'Held synthetic stem',options:[{id:'a',text:'A'},{id:'b',text:'B'}],answerKey:'a',explanation:'Hidden explanation',questionImages:[],explanationImages:[],completeness:'recovered_held',holdReason:'Synthetic',concepts:[]};
 d1.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES(?,?,0,?,?,?)').run(id,'Fictional',JSON.stringify(doc),'test','test');
 const h=(await heldAssign(d1,{ids:[id],reviewerId:R1,confirm:true,dueDays:7},'test',now)).receipts[0].assignmentId;
 await heldAnswer(d1,R1,{assignmentId:h,optionId:'a',confidence:3,note:null},now);
 await heldVerdict(d1,R1,{assignmentId:h,verdict:'concern',note:'Synthetic concern',evidence:'Synthetic receipt'},now);
 await heldWithdraw(d1,{assignmentId:h,reason:'Synthetic withdrawal'},'test',now);
 const q={questionId:'ORIGINAL-fixture-1',stem:'Original synthetic stem',options:[{optionId:'A',text:'One'},{optionId:'B',text:'Two'}],answerOptionId:'B',explanation:'Hidden rationale',conceptLinks:[{conceptId:'fixture-concept',role:'primary'}],sourceIds:['fixture-source'],origins:[],classification:{subjects:['physiology'],systems:[],organs:[],domains:[],tasks:[]}};
 const m={schemaVersion:1,importId:'fixture-history-import',concepts:[],sources:[{sourceId:'fixture-source',title:'Fixture authority',url:null,version:'v1',evidence:'Synthetic test'}],questions:[q],notes:[],noteQuestionLinks:[]};
 const receipt=await stageImport(d1,parsePgJson(JSON.stringify(m)),null);
 const o=(await originalAssign(d1,{importId:m.importId,digest:receipt.digest,ids:[q.questionId],reviewerId:R1,dueDays:7,confirm:true},'test',now)).receipts[0].assignmentId;
 await originalAnswer(d1,R1,{assignmentId:o,optionId:'B',confidence:2,note:null},now);
 await originalVerdict(d1,R1,{assignmentId:o,verdict:'no_concern',note:'Synthetic review',evidence:null},now);
 const before=d1.raw.prepare('SELECT count(*) n FROM original_draft_review_events').get().n;
 for(const [lane,want] of [['study',a1.assignmentId],['held',h],['original',o]]){
  const result=await owner('GET',path(R1,lane));assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.reviewerId,R1);assert.equal(result.body.lane,lane);
  assert.equal(result.body.items.length,1);assert.equal(result.body.items[0].assignmentId,want);
  assert.equal('answerKey' in result.body.items[0],false);assert.equal('explanation' in result.body.items[0],false);
  if(lane==='held')assert.deepEqual([result.body.items[0].decision,result.body.items[0].withdrawn],['concern',true]);
  if(lane==='original')assert.equal(result.body.items[0].questionId,q.questionId);
 }
 // Drill-down is exact, completed, owned and read-only. A later source change cannot replace the receipt.
 const hp=path(R1,'held')+'&assignment='+h,op=path(R1,'original')+'&assignment='+o;
 const hExact=await owner('GET',hp),oExact=await owner('GET',op);
 assert.equal(hExact.status,200,JSON.stringify(hExact.body));assert.equal(hExact.body.contractId,'owner-reviewer-receipt-v1');
 assert.equal(hExact.body.stem,doc.stem);assert.equal(hExact.body.answerOptionId,'a');assert.equal(hExact.body.explanation,doc.explanation);
 assert.equal(oExact.status,200,JSON.stringify(oExact.body));assert.equal(oExact.body.stem,q.stem);assert.equal(oExact.body.explanation,q.explanation);
 assert.equal((await owner('GET',path(R2,'held')+'&assignment='+h)).status,400);
 assert.equal((await owner('GET',hp+'&after=1')).status,400);
 assert.equal((await owner('GET',path(R1,'study')+'&assignment='+a1.assignmentId)).status,400);
 assert.notEqual((await as(L)('GET',hp)).status,200);
 assert.equal((await owner('GET',path(R2,'held'))).body.items.length,0);
 assert.equal((await owner('GET',path(R1,'held',String(h)))).body.items.length,0);
 assert.equal((await as(L)('GET',path(R1,'held'))).status!==200,true);
 const escaped=reviewHistoryMarkup({userId:R1,lane:'held',items:[{assignmentId:1,questionId:id,versionRef:'a'.repeat(64),subject:'Fictional',stem:'<script>not markup</script>',decision:'concern',recordedAt:'2027-01-01',note:'<img onerror=x>',withdrawn:true}]},[{userId:R1,displayName:'Reviewer <x>'}]);
 assert.match(escaped,/Withdrawn \(historical\)/);assert.doesNotMatch(escaped,/<script>|<img onerror/);
 assert.equal((await owner('GET',path(R1,'invalid'))).status,400);
 assert.equal((await owner('GET',path(R1,'held')+'&reviewer='+R2)).status,400);
 assert.equal(d1.raw.prepare('SELECT count(*) n FROM original_draft_review_events').get().n,before);
 // Historical snapshots are separate receipts; cursor pages must not repeat them.
 for(let i=0;i<41;i++){
   const digest=i.toString(16).padStart(64,'0');
   const a=d1.raw.prepare('INSERT INTO recalled_held_review_assignments(question_id,reviewer_id,snapshot,media,digest,assigned_by,assigned_at,due_at) VALUES(?,?,?,?,?,?,?,?)').run(id,R1,JSON.stringify({...doc,stem:'Fictional snapshot '+i}),'[]',digest,'test',now.toISOString(),now.toISOString()).lastInsertRowid;
   d1.raw.prepare('INSERT INTO recalled_held_review_answers(assignment_id,option_id,confidence,answered_at) VALUES(?,?,?,?)').run(a,'a',2,now.toISOString());
   d1.raw.prepare('INSERT INTO recalled_held_review_verdicts(assignment_id,verdict,note,recorded_at) VALUES(?,?,?,?)').run(a,'no_concern','Synthetic',now.toISOString());
 }
 const first=(await owner('GET',path(R1,'held'))).body;
 assert.equal(first.items.length,40);assert.ok(first.next);
 const second=(await owner('GET',path(R1,'held',first.next))).body;
 assert.equal(second.items.length,2);assert.equal(second.next,null);
 assert.equal(new Set([...first.items,...second.items].map(x=>x.assignmentId)).size,42);
 const timelineFirst=(await owner('GET',path(R1,'all'))).body;
 assert.equal(timelineFirst.contractId,'owner-reviewer-timeline-v1');assert.equal(timelineFirst.items.length,40);
 const timelineSecond=(await owner('GET',path(R1,'all',timelineFirst.next))).body;
 const timeline=[...timelineFirst.items,...timelineSecond.items];
 assert.equal(timeline.length,44);assert.equal(timelineSecond.next,null);
 assert.equal(new Set(timeline.map(x=>x.lane+':'+x.assignmentId)).size,44);
 assert.deepEqual(new Set(timeline.map(x=>x.lane)),new Set(['study','held','original']));
 assert.ok(timeline.every((x,i)=>!i||timeline[i-1].recordedAt>=x.recordedAt));
 assert.equal((await owner('GET',path(R1,'all','not-a-cursor'))).status,400);
 assert.equal((await owner('GET',path(R1,'all')+'&assignment='+h)).status,400);
 assert.notEqual((await as(L)('GET',path(R1,'all'))).status,200);
 assert.equal((await owner('GET',path(R2,'all'))).body.items.some(x=>x.lane!=='study'),false);
 const markup=reviewHistoryMarkup({userId:R1,lane:'all',items:timeline.filter(x=>x.assignmentId===o)},[]);
 assert.match(markup,/data-receipt-lane="original"/);
 assert.match(markup,/data-receipt-lane="held"/);


});

test('exact reviewed preview displays separate question and explanation media, and never uses raw asset paths',()=>{
 const qv='UPYQ-000001@1',who='u1';
 const markup=reviewHistoryMarkup({userId:who,lane:'study',items:[{assignmentId:1,questionId:'UPYQ-000001',versionRef:qv,subject:'Fictional',stem:'Synthetic stem',decision:'agrees',recordedAt:'2027-01-01'}],inspected:{questionVersionId:qv,stem:'Synthetic stem',options:[{text:'Synthetic response'}],answerOptionId:'a',explanation:'Synthetic explanation <safe>',media:[{role:'prompt',position:0,url:'blob:synthetic-1'},{role:'explanation',position:0,url:'blob:synthetic-2'},{role:'explanation',position:1,url:null}]}},[{userId:who,displayName:'Synthetic reviewer'}]);
 assert.match(markup,/Question image 1/);
 assert.match(markup,/Explanation image 1/);
 assert.match(markup,/Synthetic explanation &lt;safe&gt;/);
 assert.match(markup,/src="blob:synthetic-1"/);
 assert.match(markup,/src="blob:synthetic-2"/);
 assert.ok(markup.indexOf('blob:synthetic-1')<markup.indexOf('Synthetic response'));
 assert.ok(markup.indexOf('blob:synthetic-2')>markup.indexOf('Synthetic explanation'));
 assert.match(markup,/Image unavailable/);
 assert.match(markup,/not proof of historical image authority/);
 assert.doesNotMatch(markup,/<safe>|src="assets\//);
});

test('history image uses secured exact version and slot, with no-store and no redirect; missing data fails closed',async()=>{
 const {createCloudOwner}=await import('../src/adapters/cloud-owner.js');
 const calls=[];let status=200,type='image/png';
 const owner=createCloudOwner({projectUrl:'https://fixture.supabase.co',apiUrl:'https://fixture.invalid',publishableKey:'sb_publishable_fixture',auth:{getSession:async()=>({accessToken:'synthetic'})},fetchFn:async(url,init)=>{
  calls.push({url,init});return new Response(new Uint8Array([1,2,3]),{status,headers:{'content-type':type}});
 }});
 const b=await owner.recalledReviewerImage('UPYQ-000001@1','explanation',1);
 assert.equal(b.size,3);const {url,init}=calls[0],u=new URL(url);
 assert.match(u.pathname,/\/owner-api\/nmc-preview\/question-editor\/preview-media$/);
 assert.deepEqual(Object.fromEntries(u.searchParams),{questionVersionId:'UPYQ-000001@1',role:'explanation',position:'1'});
 assert.equal(init.method,'GET');assert.equal(init.cache,'no-store');assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer synthetic');
 status=409;await assert.rejects(owner.recalledReviewerImage('UPYQ-000001@1','prompt',0),{status:409});
 status=200;type='text/html';await assert.rejects(owner.recalledReviewerImage('UPYQ-000001@1','prompt',0),{status:409});
});

test('valid larger historical slot sets keep text and explicitly hold unsupported media',()=>{
 const slots=Array.from({length:20},(_,position)=>({role:'prompt',position,assetPath:'synthetic'}));
 assert.equal(historyMediaSlots(slots).length,20);
 assert.equal(historyMediaSlots(slots).filter(i=>i.fetchable).length,6);
 assert.equal(historyMediaSlots([{role:'prompt',position:0},{role:'prompt',position:0}]),null);
 assert.equal(historyMediaSlots([{role:'prompt',position:20}]),null);
 const qv='UPYQ-000001@1',who='u1';
 const markup=reviewHistoryMarkup({userId:who,lane:'study',items:[{assignmentId:1,versionRef:qv,questionId:'UPYQ-000001',stem:'Fictional stem'}],inspected:{questionVersionId:qv,stem:'Preserved text',options:[],media:[{role:'prompt',position:6,url:null}],mediaWarning:true}},[]);
 assert.match(markup,/Preserved text/);assert.match(markup,/Question image 7/);assert.match(markup,/Image unavailable/);assert.match(markup,/Media metadata cannot be verified/);
});

test('all declared historical preview positions remain visible, only protected positions fetchable',()=>{
 const slots=historyMediaSlots([{role:'prompt',position:0},{role:'explanation',position:19}]);
 assert.deepEqual(slots.map(x=>x.fetchable),[true,false]);
 assert.equal(historyMediaSlots([{role:'prompt',position:20}]),null);
 assert.equal(historyMediaSlots([{role:'prompt',position:1},{role:'prompt',position:1}]),null);
});
