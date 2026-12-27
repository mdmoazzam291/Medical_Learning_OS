import {createD1} from './helpers/d1-sqlite.js';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
const {recalledQuestionRoutes}=await import('../src/server/recalled-question-routes.js');
import {promoteRecalledQuestions} from '../src/adapters/d1-recalled-release.js';
const C='C-00000000-0000-4000-8000-000000000001';
const C2='C-00000000-0000-4000-8000-000000000002';
const now=new Date('2026-01-01T00:00:00.000Z');
const base=(n,over={})=>({format:'mlos-recalled-question-v1',id:'UPYQ-'+n.toString(16).padStart(6,'0'),subject:'Fictional',label:'Recalled fictional placeholder',recalledIn:[{exam:'Fictional',years:[2020]}],stem:'Fictional stem '+n,options:[{id:'a',text:'Synthetic A'},{id:'b',text:'Synthetic B'}],answerKey:'a',explanation:'Fictional content solely testing structural behavior.',questionImages:[],explanationImages:[],completeness:'complete',concepts:[{conceptId:C,role:'primary',fit:'exact'}],...over});
function setup(){
 const db=createD1();db.raw.exec(readFileSync('cloudflare/d1-content/0023_stage1_foundation.sql','utf8'));
 for(const [i,id] of [C,C2].entries()){
 db.raw.prepare('INSERT INTO content_concept_identity_names(concept_id,name_norm) VALUES (?,?)').run(id,'fiction'+i);
 db.raw.prepare('INSERT INTO catalog_concepts(concept_id,position,label,aliases,subject_tags) VALUES (?,?,?,?,?)').run(id,i,'Fictional label '+i,'[]','["Fictional"]');
 }
 return db;
}
async function req(db,docs,source='fictional:source',actor='fictional-admin'){
 try{return await recalledQuestionRoutes({method:'POST'},'/recalled-questions',new URL('https://invalid.example'),db,actor,(status,data)=>({status,data}),(status,error)=>{throw Object.assign(new Error(error),{status})},async()=>({questions:docs,source}),now)}
 catch(e){return {status:e.status||500,error:e.message}}
}
const id=n=>base(n).id;
const query=(db,sql,...p)=>db.raw.prepare(sql).all(...p);
const draft=(db,n)=>query(db,'select * from content_recalled_question_drafts where question_id=?',id(n))[0];
const links=(db,n)=>query(db,'select * from content_recalled_question_concepts where question_id=? order by concept_id',id(n));
const count=db=>query(db,'select count(*) n from content_recalled_question_drafts')[0].n;
const snap=(db,n)=>({draft:draft(db,n),links:links(db,n)});
const stat=(r,n)=>r.data?.receipts?.find(x=>x.id===id(n))?.status;
const fault=(db,fn)=>({prepare:db.prepare,batch:fn});
test('valid import preserves return envelope and no catalogue/attempt/review rows',async()=>{
 const db=setup();const r=await req(db,[base(1)]);assert.equal(r.status,200);assert.equal(r.data.questions,1);assert.equal(r.data.eligible,1);assert.equal(r.data.source,'fictional:source');assert.equal(stat(r,1),'inserted');assert.equal(links(db,1).length,1);assert.equal(query(db,'select count(*) n from catalog_questions')[0].n,0);assert.equal(query(db,'select count(*) n from recalled_review_assignments')[0].n,0);
});
test('canonical object-key replay no-op leaves original source actor timestamp untouched',async()=>{
 const db=setup();await req(db,[base(1)]);db.raw.prepare('update content_recalled_question_drafts set staged_at=? where question_id=?').run('fictional-original-time',id(1));const before=snap(db,1);
 const reorder=Object.fromEntries(Object.entries(base(1)).reverse());const r=await req(db,[reorder],'fictional:source','different-actor');assert.equal(r.status,200);assert.equal(stat(r,1),'unchanged');assert.deepEqual(snap(db,1),before);
});
test('changed body/source/options/links each conflict and original remains exact',async()=>{
 const db=setup();await req(db,[base(1)]);const before=snap(db,1);
 for(const [d,source] of [[base(1,{stem:'changed'}),'fictional:source'],[base(1),'fictional:changed'],[base(1,{options:[{id:'a',text:'changed'},{id:'b',text:'B'}]}),'fictional:source'],[base(1,{concepts:[{conceptId:C2,role:'primary',fit:'exact'}]}),'fictional:source']]){
 const r=await req(db,[d],source);assert.equal(r.status,409);assert.equal(stat(r,1),'conflict');assert.deepEqual(snap(db,1),before);
 }
});
test('stored eligibility or link-row drift not normalized into a no-op or repaired',async()=>{
 const db=setup();await req(db,[base(1),base(2)]);db.raw.prepare('update content_recalled_question_drafts set practice_eligible=0 where question_id=?').run(id(1));db.raw.prepare('update content_recalled_question_concepts set fit=? where question_id=?').run('none',id(2));const a=snap(db,1),b=snap(db,2);assert.equal((await req(db,[base(1)])).status,409);assert.equal((await req(db,[base(2)])).status,409);assert.deepEqual(snap(db,1),a);assert.deepEqual(snap(db,2),b);
});
test('mixed exact and new imports only new; mixed conflict and new refuses whole preflight',async()=>{
 const db=setup();await req(db,[base(1)]);const before=snap(db,1);let r=await req(db,[base(1),base(2)]);assert.equal(r.status,200);assert.equal(stat(r,1),'unchanged');assert.equal(stat(r,2),'inserted');assert.deepEqual(snap(db,1),before);r=await req(db,[base(3),base(1,{stem:'conflict'})]);assert.equal(r.status,409);assert.equal(draft(db,3),undefined);assert.deepEqual(snap(db,1),before);
});
test('catalogue identity with matching draft is protected; catalogue-only ID protected',async()=>{
 const db=setup();await req(db,[base(1),base(2)]);await promoteRecalledQuestions(db,{ids:[id(1),id(2)],actor:'owner',now});db.raw.prepare('delete from content_recalled_question_drafts where question_id=?').run(id(2));
 const before=snap(db,1);const r=await req(db,[base(3),base(1),base(2)]);assert.equal(r.status,409);assert.equal(stat(r,1),'conflict');assert.equal(stat(r,2),'conflict');assert.equal(draft(db,3),undefined);assert.equal(draft(db,2),undefined);assert.deepEqual(snap(db,1),before);
});
test('duplicate in batch, unknown concept, malformed source/options all no writes',async()=>{
 const db=setup();for(const [docs,source] of [[[base(1),base(1)],'fictional:source'],[[base(2),base(3,{concepts:[{conceptId:'C-ffffffff-ffff-4fff-8fff-ffffffffffff',role:'primary',fit:'exact'}]})],'fictional:source'],[[base(4)],''],[[base(5,{options:[{id:'a',text:'A'},{id:'c',text:'C'}]})],'fictional:source']]){assert.equal((await req(db,docs,source)).status,400);assert.equal(count(db),0);}
});
test('before-commit interruption gives precise receipts and exact retry inserts only absent',async()=>{
 const db=setup();let n=0;const f=fault(db,async s=>{if(++n===2)throw Error('precommit fictional interruption');return db.batch(s)});let r=await req(f,[base(1),base(2),base(3)]);assert.equal(r.status,503);assert.equal(stat(r,1),'inserted');assert.equal(stat(r,2),'absent');assert.equal(stat(r,3),'not_attempted');assert.equal(count(db),1);const before=snap(db,1);r=await req(db,[base(1),base(2),base(3)]);assert.equal(r.status,200);assert.equal(stat(r,1),'unchanged');assert.equal(stat(r,2),'inserted');assert.equal(stat(r,3),'inserted');assert.deepEqual(snap(db,1),before);
});
test('post-commit lost receipt returns confirmed exact without reinsert',async()=>{
 const db=setup();let n=0;const f=fault(db,async s=>{await db.batch(s);if(++n===1)throw Error('postcommit fictional interruption');});const r=await req(f,[base(1),base(2)]);assert.equal(r.status,200);assert.equal(stat(r,1),'reconciled');assert.equal(stat(r,2),'inserted');assert.equal(count(db),2);assert.equal(links(db,1).length,1);
});
test('readback unavailable after ambiguous commit reports unknown and stops; retry exact',async()=>{
 const db=setup();let blocked=false;const f={prepare(sql){if(blocked)throw Error('fictional read unavailable');return db.prepare(sql)},async batch(s){await db.batch(s);blocked=true;throw Error('lost receipt');}};let r=await req(f,[base(1),base(2)]);assert.equal(r.status,503);assert.equal(stat(r,1),'unknown');assert.equal(stat(r,2),'not_attempted');assert.equal(count(db),1);const before=snap(db,1);r=await req(db,[base(1),base(2)]);assert.equal(r.status,200);assert.equal(stat(r,1),'unchanged');assert.deepEqual(snap(db,1),before);
});
test('concurrent identical requests only one physical insert',async()=>{
 const db=setup();let calls=0;const f=fault(db,async s=>{calls++;return db.batch(s)});const r=await Promise.all([req(f,[base(1)]),req(f,[base(1)])]);assert.deepEqual(r.map(x=>x.status),[200,200]);assert.equal(r.filter(x=>stat(x,1)==='inserted').length,1);assert.equal(count(db),1);assert.equal(links(db,1).length,1);
});
test('concurrent conflicting requests one write and one conflict (no overwrite)',async()=>{
 const db=setup();const r=await Promise.all([req(db,[base(1)],'fictional:A'),req(db,[base(1,{stem:'fiction conflict'})],'fictional:B')]);assert.deepEqual(r.map(x=>x.status).sort(),[200,409]);const win=r.findIndex(x=>x.status===200);assert.equal(draft(db,1).source,['fictional:A','fictional:B'][win]);assert.equal(count(db),1);assert.equal(links(db,1).length,1);
});
test('catalogue ID appears between preflight and batch: transaction rejects and keeps catalog unchanged',async()=>{
 const db=setup();const other=setup();await req(other,[base(1)]);await promoteRecalledQuestions(other,{ids:[id(1)],actor:'owner',now});
 const columns=Object.keys(query(other,'select * from catalog_questions')[0]);const vals=Object.values(query(other,'select * from catalog_questions')[0]);
 let once=false;const f=fault(db,async s=>{if(!once){once=true;db.raw.prepare('insert into catalog_questions ('+columns.join(',')+') values ('+columns.map(()=>'?').join(',')+')').run(...vals);}return db.batch(s)});
 const r=await req(f,[base(1)]);assert.equal(r.status,409);assert.equal(draft(db,1),undefined);assert.equal(query(db,'select count(*) n from catalog_questions')[0].n,1);
});
test('link insertion failure rolls back current draft and links',async()=>{
 const db=setup();db.raw.exec("CREATE TRIGGER fictional_fail_link BEFORE INSERT ON content_recalled_question_concepts WHEN NEW.question_id='UPYQ-000001' BEGIN SELECT RAISE(ABORT,'fictional link fault'); END");const r=await req(db,[base(1),base(2)]);assert.equal(r.status,503);assert.equal(stat(r,1),'absent');assert.equal(count(db),0);assert.equal(links(db,1).length,0);
});

test('150 IDs chunked by at most 90 bindings; exact retry zero physical writes; 151 denied',async()=>{
 const db=setup();let batches=0,maxBindings=0;const binding={prepare(sql){const p=db.prepare(sql);if(sql.includes('WITH incoming(id)'))return {bind(...params){maxBindings=Math.max(maxBindings,params.length);return p.bind(...params)}};return p;},async batch(s){batches++;return db.batch(s)}};
 const docs=Array.from({length:150},(_,i)=>base(1000+i));let r=await req(binding,docs);assert.equal(r.status,200);assert.equal(batches,150);assert.equal(maxBindings,90);assert.equal(r.data.receipts.filter(x=>x.status==='inserted').length,150);
 r=await req(binding,docs);assert.equal(r.status,200);assert.equal(batches,150);assert.equal(r.data.receipts.filter(x=>x.status==='unchanged').length,150);assert.equal((await req(binding,[...docs,base(1400)])).status,400);assert.equal(count(db),150);
});
test('second inspection chunk conflict prevents all earlier writes',async()=>{
 const db=setup();await req(db,[base(1150,{stem:'immutable conflicting fixture'})]);let calls=0;const f=fault(db,async s=>{calls++;return db.batch(s)});
 const r=await req(f,Array.from({length:150},(_,i)=>base(1001+i)));assert.equal(r.status,409);assert.equal(calls,0);assert.equal(count(db),1);
});
test('null request body rejected safely',async()=>{
 const db=setup();let got;try{got=await recalledQuestionRoutes({method:'POST'},'/recalled-questions',new URL('https://invalid.example'),db,'fixture',(status,data)=>({status,data}),(status,error)=>{throw Object.assign(new Error(error),{status})},async()=>null,now)}catch(e){got={status:e.status||500,error:e.message}}assert.equal(got.status,400);assert.equal(count(db),0);
});

test('normalized stored-document limit is preflighted before any draft write',async()=>{
 const db=setup();const big=base(2,{recalledIn:[{exam:'Fictional',years:Array(13000).fill(2020)}]});const r=await req(db,[base(1),big,base(3)]);
 assert.equal(r.status,400);assert.equal(r.data.field,'document_length');assert.equal(count(db),0);
});

async function readPractice(db, queryString='') {
 return recalledQuestionRoutes({method:'GET'},'/recalled-questions',new URL('https://invalid.example?'+queryString),db,'fictional-admin',(status,data)=>({status,data}),(status,error)=>{throw Object.assign(Error(error),{status})},async()=>null,now);
}

test('Admin practice detail, list and counts exclude held drafts without mutating intake or review history',async()=>{
 const db=setup(), asset='assets/IMG-123456789abc.png', uploaded='assets/IMG-abcdef123456.png';
 const fixtures=[
  base(101,{subject:'Anaesthesia'}),
  base(102,{subject:'Anaesthesia',concepts:[{conceptId:C,role:'primary',fit:'contains'}]}),
  base(103,{subject:'Anaesthesia',questionImages:[asset]}),
  base(104,{subject:'Anaesthesia',concepts:[{conceptId:C,role:'primary',fit:'none'}]}),
  base(105,{subject:'Anaesthesia',answerKey:null}),
  base(106,{subject:'Anaesthesia',completeness:'incomplete'}),
  base(107,{subject:'Anaesthesia',concepts:[]}),
  base(108,{subject:'Anaesthesia'}),
  base(109,{subject:'Anaesthesia'}),
  base(110,{subject:'Anaesthesia',questionImages:[uploaded]}),
 ];
 assert.equal((await req(db,fixtures)).status,200);
 db.raw.prepare('UPDATE content_recalled_question_drafts SET practice_eligible=0 WHERE question_id=?').run(id(108));
 db.raw.prepare('UPDATE content_recalled_question_concepts SET fit=? WHERE question_id=?').run('contains',id(109));
 db.raw.prepare('INSERT INTO content_recalled_question_images (asset_path,object_key,mime_type,byte_size,content_sha256,uploaded_by,uploaded_at) VALUES (?,?,?,?,?,?,?)').run(uploaded,'recalled/IMG-abcdef123456.png','image/png',8,'a'.repeat(64),'fictional-admin',now.toISOString());
 const before=fixtures.map((_,i)=>snap(db,101+i));
 const list=(await readPractice(db,'subject=Anaesthesia')).data.questions;
 assert.equal(list.length,10);
 const expected=[true,true,false,false,false,false,false,false,false,false];
 assert.deepEqual(list.map(q=>q.eligible),expected);
 assert.deepEqual(list.map(q=>q.practiceHoldReason??null),[null,null,'images_pending','primary_concept_unsupported','not_practice_eligible','not_practice_eligible','primary_concept_missing','not_practice_eligible','draft_link_mismatch','practice_media_not_rendered']);
 const subjects=(await readPractice(db)).data.subjects;
 assert.deepEqual(subjects,[{subject:'Anaesthesia',total:10,eligible:2}]);
 for(let i=0;i<fixtures.length;i++){
  const q=(await readPractice(db,'id='+fixtures[i].id)).data.question;
  assert.equal(q.practiceEligible,expected[i],fixtures[i].id);
  assert.equal(q.practiceHoldReason??null,list[i].practiceHoldReason??null);
 }
 assert.deepEqual(fixtures.map((_,i)=>snap(db,101+i)),before);
 for(const table of ['catalog_questions','recalled_review_assignments','recalled_review_answers','recalled_review_verdicts'])assert.equal(query(db,'SELECT count(*) n FROM '+table)[0].n,0);
});
