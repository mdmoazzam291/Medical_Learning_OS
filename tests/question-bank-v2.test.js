import test from 'node:test';import assert from 'node:assert/strict';
import {bankState,selectionScope,assignmentPlan,verifyAssignmentReceipt,recallBankPage,originalBankPage,originalBankRows,detailHref,isDecisionRow} from '../web/question-bank-admin.js';
const sha='a'.repeat(64),who='11111111-1111-4111-8111-111111111111';
const held={id:'UPYQ-000001',lane:'held',subject:'Physiology',stem:'Fiction one',assigned:0,reviewed:0,concerns:0}, original={id:'mock-original',lane:'original',batchId:'batch-1',batchDigest:sha,subject:'Anatomy',stem:'Fiction two',assigned:1,reviewed:1,concerns:0,assignable:true};
test('private evidence state is separate from preview route and unavailable identity',()=>{
 assert.equal(bankState(held),'unassigned');assert.equal(bankState({...held,assigned:1,reviewed:0}),'assigned');assert.equal(bankState({...held,assigned:2,reviewed:1,concerns:1}),'concern');assert.equal(bankState(original),'reviewed');assert.equal(bankState({...original,batchId:'Medretica-QUALITY-HOLD-16',assigned:0,reviewed:0}),'held');
 assert.equal(bankState({...held,lane:'preview'}),'preview');assert.equal(bankState({...original,assignable:false}),'unavailable');
});
test('private assignment freezes exact scope; reject mixed lane, batch, duplicate, stale or ineligible IDs',()=>{
 assert.equal(selectionScope(held),'held');assert.equal(selectionScope(original),'original:batch-1:'+sha);assert.equal(selectionScope({...held,lane:'preview'}),null);
 let p=assignmentPlan([held],who,7,true);assert.deepEqual(p,{lane:'held',body:{ids:[held.id],reviewerId:who,dueDays:7,confirm:true}});
 let o=assignmentPlan([original],who,7,true);assert.equal(o.body.digest,sha);assert.equal(o.body.importId,'batch-1');
 for(const rows of [[held,original],[original,{...original,id:'q2',batchId:'batch-2'}],[held,held],[{...original,assignable:false}],[{...held,lane:'preview'}],[]])assert.throws(()=>assignmentPlan(rows,who,7,true));
 assert.throws(()=>assignmentPlan([held],who,7,false));assert.throws(()=>assignmentPlan([held],who,31,true));
});
test('receipt requires exact IDs and valid assignment/digest; original cannot claim publication',()=>{
 const p=assignmentPlan([original],who,7,true),r={contractId:'original-owner-assign-v1',privateOnly:true,publishesToLearners:false,receipts:[{id:original.id,assignmentId:1,digest:sha,status:'assigned'}]};
 assert.equal(verifyAssignmentReceipt(p,r),1);assert.throws(()=>verifyAssignmentReceipt(p,{...r,publishesToLearners:true}));assert.throws(()=>verifyAssignmentReceipt(p,{...r,receipts:[{...r.receipts[0],id:'wrong'}]}));
});
test('recalled projection fails on inconsistent route/metadata and original filtering retains exact batch',()=>{
 const r={contractId:'held-owner-bank-list-v1',items:[{id:held.id,subject:held.subject,stem:held.stem,practice_eligible:0,catalogued:0,assigned:0,reviewed:0,concerns:0}],next:null};
 assert.equal(recallBankPage(r).items[0].lane,'held');assert.throws(()=>recallBankPage({...r,items:[{...r.items[0],assigned:0,reviewed:1}]}));
 const b={importId:'batch-1',digest:sha,total:1},data={contractId:'original-owner-list-v1',privateOnly:true,publishesToLearners:false,importId:b.importId,digest:sha,items:[{id:original.id,subject:'Anatomy',stem:'Fiction two',assignable:true,assigned:1,answered:1,reviewed:1,concerns:0}]};
 assert.equal(originalBankRows(data,b,{subject:'Anatomy',state:'reviewed',search:'Fiction'}).length,1);assert.equal(originalBankRows(data,b,{subject:'Physiology'}).length,0);
});

test('current preview routing fails closed, avoids held fallback and never borrows historical authority',()=>{
 const q={...held,lane:'preview',catalogued:1,practice_eligible:1,preview_version:held.id+'@2'};
 assert.match(detailHref(q),/preview=1&questionVersionId=UPYQ-000001%402/);
 assert.equal(detailHref({...q,preview_version:null}),null);
 assert.equal(detailHref({...q,preview_version:'UPYQ-000002@1'}),null);
 assert.match(detailHref(held,'review'),/detail=1&from=review/);
 assert.equal(selectionScope({...held,media_missing:1}),null);
 assert.equal(isDecisionRow({...held,assigned:2,reviewed:1}),false);
 assert.equal(isDecisionRow({...held,assigned:2,reviewed:1,concerns:1}),true);
 assert.equal(isDecisionRow({...held,assigned:1,reviewed:1}),true);
 assert.equal(isDecisionRow({...q,assigned:1,reviewed:1}),false);
});

test('original cursor accepts sparse pages, rejects replay, wrong scope and out-of-order identities',()=>{
 const item={...original,answered:1};
 const base={contractId:'original-owner-bank-v1',privateOnly:true,publishesToLearners:false,scanned:25,items:[item],next:{batch:'batch-1',id:'z'}};
 assert.equal(originalBankPage(base,null,{state:'reviewed'}).items.length,1);
 assert.equal(originalBankPage({...base,items:[]},null,{state:'all'}).next.id,'z');
 assert.throws(()=>originalBankPage(base,base.next));
 assert.throws(()=>originalBankPage(base,null,{batch:'other'}));
 assert.throws(()=>originalBankPage({...base,items:[item,item]}));
 assert.throws(()=>originalBankPage({...base,publishesToLearners:true}));
});
