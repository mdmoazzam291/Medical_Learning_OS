import test from 'node:test';
import assert from 'node:assert/strict';
import {mountRecalledPilot,releaseTrayMarkup} from '../web/recalled-question-pilot.js';
test('partial receipt and collision stop on exact IDs; no implicit retry or false all-not-stored claim',async()=>{
 const handlers={},root={innerHTML:'',addEventListener:(t,f)=>handlers[t]=f,removeEventListener(){},querySelector(){return null}};
 let calls=0;
 mountRecalledPilot({root,load:async()=>({subjects:[]}),stage:async()=>{calls++;throw Object.assign(new Error('recalled_questions_unavailable'),{code:'recalled_questions_unavailable',body:{receipts:[{id:'UPYQ-000001',status:'inserted'},{id:'UPYQ-000002',status:'unknown'},{id:'UPYQ-000003',status:'not_attempted'}]}})}});
 await new Promise(r=>setTimeout(r,5));const pick=()=>handlers.change({target:{matches:s=>s==='[data-rq-file]',files:[{name:'fixture.json',text:async()=>'[]'},{name:'second.json',text:async()=>'[]'}]}});
 await pick();assert.equal(calls,1);assert.match(root.innerHTML,/1 inserted/);assert.match(root.innerHTML,/UPYQ-000002 · unknown/);assert.match(root.innerHTML,/UPYQ-000003 · not_attempted/);assert.doesNotMatch(root.innerHTML,/Not stored:/);assert.match(root.innerHTML,/Stopped:/);
});
test('source/draft and image authority holds remain inspectable without release button',()=>{
 const state={queue:{releasedTotal:0,ready:[],notChecked:[],undoable:[],sourceOrDraftHeld:[{questionVersionId:'held-source',stem:'Synthetic'}],imageVersionHeld:[{questionVersionId:'held-image',stem:'Synthetic'}]}};
 const html=releaseTrayMarkup(state);assert.match(html,/held-source/);assert.match(html,/held-image/);assert.match(html,/image-version authority/);assert.doesNotMatch(html,/data-rq-release=/);
});

test('held drafts remain visible for repair but cannot be answered or reveal practice feedback',async()=>{
 const {questionMarkup}=await import('../web/recalled-question-pilot.js');
 const q={id:'UPYQ-abcdef',label:'Recalled fictional placeholder',stem:'Fictional incomplete stimulus.',options:[{id:'a',text:'Synthetic A'},{id:'b',text:'Synthetic B'}],concepts:[],answerKey:'a',questionImages:['assets/IMG-123456789abc.png'],explanationImages:[],completeness:'complete',practiceEligible:false,practiceHoldReason:'images_pending'};
 const html=questionMarkup(q,{confidence:'sure',choice:'a'});
 assert.match(html,/Not in practice: .*image/i);
 assert.match(html,/data-rq-choose="a" disabled/);
 assert.match(html,/rq-confidence" disabled/);
 assert.doesNotMatch(html,/rq-feedback|Correct answer|Not quite/);
});

test('default practice never samples held records; opt-in makes a held record inspectable without answering',async()=>{
 const handlers={},root={innerHTML:'',addEventListener:(t,f)=>handlers[t]=f,removeEventListener(){},querySelector(){return null}};
 const questions=[
  {id:'UPYQ-abcdef',eligible:false,practiceEligible:false,practiceHoldReason:'primary_concept_unsupported',stem:'Fictional held'},
  {id:'UPYQ-abcdef1',eligible:true,practiceEligible:true,stem:'Fictional usable'}
 ].map(q=>({...q,label:'Recalled fictional placeholder',subject:'Anaesthesia',options:[{id:'a',text:'A'},{id:'b',text:'B'}],concepts:[],questionImages:[],explanationImages:[],answerKey:'a',completeness:'complete'}));
 const visited=[];
 const stop=mountRecalledPilot({root,random:()=>0,stage:async()=>({}),load:async query=>{
  if(query.id){visited.push(query.id); return {question:questions.find(q=>q.id===query.id)};}
  if(query.subject)return {questions};return {subjects:[{subject:'Anaesthesia',total:2,eligible:1}]};
 }});
 await new Promise(r=>setTimeout(r,5));
 const click=(selector,value='')=>handlers.click({target:{closest:s=>s===selector?{getAttribute:()=>value}:null}});
 const toggle=checked=>handlers.change({target:{matches:s=>s==='[data-rq-all]',checked}});
 await click('[data-rq-subject]','Anaesthesia');assert.deepEqual(visited,['UPYQ-abcdef1']);assert.match(root.innerHTML,/Fictional usable/);
 await toggle(true);await click('[data-rq-next]');assert.match(root.innerHTML,/Fictional held/);assert.match(root.innerHTML,/unsupported primary concept/);
 handlers.change({target:{name:'rq-conf',value:'sure',matches:()=>false}});click('[data-rq-choose]','a');assert.doesNotMatch(root.innerHTML,/rq-feedback/);
 await toggle(false);assert.match(root.innerHTML,/Fictional usable/);
 stop();
});

test('old coarse positive flag cannot enable an unrendered image in Admin practice',async()=>{
 const {questionMarkup}=await import('../web/recalled-question-pilot.js');
 const q={id:'UPYQ-abcde1',label:'Recalled fictional placeholder',stem:'Fictional stimulus.',options:[{id:'a',text:'A'},{id:'b',text:'B'}],concepts:[],answerKey:'a',questionImages:['assets/IMG-123456789abc.png'],explanationImages:[],completeness:'complete',practiceEligible:true};
 const html=questionMarkup(q,{confidence:'sure',choice:'a'});assert.match(html,/Not in practice: required image/);assert.doesNotMatch(html,/rq-feedback/);assert.match(html,/data-rq-choose="a" disabled/);
});

test('delayed former-subject practice detail cannot replace the active subject',async()=>{
 const handlers={},root={innerHTML:'',addEventListener:(t,f)=>handlers[t]=f,removeEventListener(){},querySelector(){return null}};
 const usable=(id,subject)=>({id,subject,eligible:true,practiceEligible:true,label:'Recalled fictional placeholder',stem:'Synthetic '+subject,options:[{id:'a',text:'A'},{id:'b',text:'B'}],concepts:[],questionImages:[],explanationImages:[],answerKey:'a',completeness:'complete'});
 const a=usable('UPYQ-abcda1','Alpha'),b=usable('UPYQ-abcdb1','Beta');let resolveA;
 const stop=mountRecalledPilot({root,random:()=>0,stage:async()=>({}),load:async query=>{
  if(query.id===a.id)return new Promise(resolve=>{resolveA=resolve});
  if(query.id===b.id)return {question:b};
  if(query.subject)return {questions:[query.subject==='Alpha'?a:b]};
  return {subjects:[{subject:'Alpha',total:1,eligible:1},{subject:'Beta',total:1,eligible:1}]};
 }});
 await new Promise(r=>setTimeout(r,5));
 const pick=subject=>handlers.click({target:{closest:s=>s==='[data-rq-subject]'?{getAttribute:()=>subject}:null}});
 const first=pick('Alpha');await new Promise(r=>setTimeout(r,0));await pick('Beta');
 resolveA({question:a});await first;
 assert.match(root.innerHTML,/Synthetic Beta/);assert.doesNotMatch(root.innerHTML,/Synthetic Alpha/);stop();
});
