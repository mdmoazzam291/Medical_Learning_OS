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
