import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {adminViewFor,adminMenuHref} from '../src/domain/admin-view-registry.js';
import {releaseTrayMarkup,pilotMarkup} from '../web/recalled-question-pilot.js';
import {bankState} from '../web/question-bank-admin.js';
const q={ready:[{questionVersionId:'mock@1',stem:'Fictional'}],notReviewed:[{questionVersionId:'mock@2',stem:'Awaiting'}],notChecked:[],undoable:[],releasedTotal:0,imageVersionHeld:[{questionVersionId:'mock@3',stem:'Image hold'}],imageNeedsReplacing:[{questionVersionId:'UPYQ-000001@1',stem:'Blurry image'}],needsYou:[]};
test('Release uses same visible Question Bank navigation and a distinct subview',()=>{
 assert.equal(adminViewFor('/web/admin.html','#admin-question-release').id,'questions');
 assert.equal(adminMenuHref('/web/admin.html#admin-question-release'),'/web/admin.html#admin-questions');
 const markup=readFileSync('web/owner-console.js','utf8');
 assert.equal((markup.match(/data-qb-nav="release"/g)||[]).length,2);
 assert.match(markup,/owner-question-release/);
});
test('release-only tray never exposes import, bulk promotion, keep-key bypass or practice',()=>{
 const h=pilotMarkup({releaseOnly:true,queue:q});
 assert.match(h,/Fictional/);assert.match(h,/Image hold/);assert.match(h,/Blurry image/);assert.match(h,/questionVersionId=UPYQ-000001%401/);
 assert.doesNotMatch(h,/data-rq-file|data-rq-images|data-rq-promote|data-rq-keep=|data-rq-subject/);
 assert.match(h,/data-rq-release="mock@1"/);
 assert.doesNotMatch(h,/data-rq-release="mock@3"/);
});
test('private review status does not mean release readiness',()=>{
 assert.equal(bankState({lane:'held',assigned:1,reviewed:1,concerns:0}),'reviewed');
 const source=readFileSync('web/question-bank-admin.js','utf8');
 assert.match(source,/Private release held/);
 assert.match(source,/mode==='release'/);
});
test('comparison only reports identity or pending equivalence, never grants approval',async()=>{
 const {compareImageBytes}=await import('../web/owner-image-comparison.js');
 const png=Uint8Array.from([137,80,78,71,13,10,26,10,1]);
 assert.equal(await compareImageBytes(png,png),'identical');
 assert.equal(await compareImageBytes(png,Uint8Array.from([...png,2])),'needs_verification');
 await assert.rejects(compareImageBytes(png,new Uint8Array([1,2,3])));
});
test('owner check can only be requested for current text-only preview after recorded review',async()=>{
 const {canOwnerCheckPreview}=await import('../web/owner-image-comparison.js');
 const d={status:'admin_preview',questionVersionId:'UPYQ-000001@1',answerOptionId:'a',images:[],review:{reviewed:true,blocked:false,needsYou:false,reviews:[{state:'agrees'}]}};
 assert.equal(canOwnerCheckPreview(d),true);
 for(const changed of [{images:[{role:'prompt',position:0}]},{images:undefined},{review:{reviewed:true,blocked:true}},{review:{reviewed:false,blocked:false}},{review:null},{review:{reviewed:true,blocked:false,needsYou:false,reviews:[],kept:{note:'override'}}},{status:'retired'},{answerOptionId:null}])assert.equal(canOwnerCheckPreview({...d,...changed}),false);
});
