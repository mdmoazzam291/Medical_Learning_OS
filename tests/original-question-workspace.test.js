import test from 'node:test';
import assert from 'node:assert/strict';
import { originalDraftRows, originalReviewHref, originalBatchPage, originalList, originalWorkspaceMarkup } from '../web/original-question-workspace.js';
const digest='a'.repeat(64), x={id:'q-1',subject:'Anatomy, Physiology',stem:'Fictional prompt <script>',assigned:0,assignable:true}, y={id:'q-2',subject:'Anatomy',stem:'Other prompt',assigned:2,assignable:true}, z={id:'q-3',subject:'Physiology',stem:'Missing evidence',assigned:0,assignable:false};
const envelope=(contractId,extra)=>({contractId,privateOnly:true,publishesToLearners:false,...extra});
test('original rows filter by exact subject membership, preview text and private assignment state',()=>{
 assert.deepEqual(originalDraftRows([x,y,z],{subject:'Physiology'}),[x,z]);
 assert.deepEqual(originalDraftRows([x,y,z],{search:'fictional'}),[x]);
 assert.deepEqual(originalDraftRows([x,y,z],{state:'assigned'}),[y]);
 assert.deepEqual(originalDraftRows([x,y,z],{state:'unavailable'}),[z]);
 assert.deepEqual(originalDraftRows([x,y,z],{state:'unassigned'}),[x]);
});
test('links are exact and never carry authority or trigger assignment',()=>{
 const url=new URL(originalReviewHref('batch-1','q-1'),'https://example.test');
 assert.equal(url.pathname,'/web/held-review.html');assert.deepEqual(Object.fromEntries(url.searchParams),{original:'1',importId:'batch-1',questionId:'q-1'});
});
test('only authorized typed batch/list responses may render',()=>{
 const b={importId:'batch-1',digest,total:3};
 assert.deepEqual(originalBatchPage(envelope('original-owner-batches-v1',{items:[b],next:null})),{items:[b],next:null});
 assert.throws(()=>originalBatchPage({...envelope('original-owner-batches-v1',{items:[b],next:null}),publishesToLearners:true}));
 assert.throws(()=>originalList(envelope('original-owner-list-v1',{importId:'other',digest,items:[x]}),b));
 assert.throws(()=>originalList(envelope('original-owner-list-v1',{importId:b.importId,digest,items:[x,x,z]}),b));
 assert.throws(()=>originalList(envelope('original-owner-list-v1',{importId:b.importId,digest,items:[x]}),b));
 assert.deepEqual(originalList(envelope('original-owner-list-v1',{importId:b.importId,digest,items:[x,y,z]}),b),[x,y,z]);
});
test('rendered workspace reports private counts, escapes content, preserves unavailable and labels missing evidence',()=>{
 const html=originalWorkspaceMarkup({batches:[{importId:'batch-1',digest,total:3}],batchId:'batch-1',rows:[x,y,z],filters:{},page:0});
 assert.match(html,/Private draft entries/);assert.match(html,/3 draft entries/);assert.match(html,/Not assigned/);assert.match(html,/2 active assignments/);assert.match(html,/Unavailable/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);assert.match(html,/Review desk/);assert.match(html,/not approval/i);
 assert.doesNotMatch(originalWorkspaceMarkup({batches:null,rows:null,filters:{},page:0}),/0 draft entries/);
});

test('review progress counts distinguish pending, recorded concerns and unknown service data',()=>{
 const old={...x}, pending={...x,id:'pending',assigned:2,answered:1,reviewed:0,concerns:0}, reviewed={...y,assigned:2,answered:2,reviewed:1,concerns:1};
 assert.deepEqual(originalDraftRows([old,pending,reviewed],{state:'awaiting'}),[pending,reviewed]);
 assert.deepEqual(originalDraftRows([old,pending,reviewed],{state:'reviewed'}),[reviewed]);
 assert.deepEqual(originalDraftRows([old,pending,reviewed],{state:'concerns'}),[reviewed]);
 const batch={importId:'batch-1',digest,total:2};
 assert.throws(()=>originalList(envelope('original-owner-list-v1',{importId:batch.importId,digest,items:[pending,{...reviewed,reviewed:3}]}),batch));
 assert.match(originalWorkspaceMarkup({batches:[batch],batchId:batch.importId,rows:[pending,reviewed],filters:{},page:0}),/Review evidence recorded/);
 assert.match(originalWorkspaceMarkup({batches:[batch],batchId:batch.importId,rows:[old,reviewed],filters:{},page:0}),/Review evidence totals not reported/);
});
