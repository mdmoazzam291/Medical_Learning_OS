import test from 'node:test';import assert from 'node:assert/strict';
import {bankState,selectionScope,assignmentPlan,verifyAssignmentReceipt,recallBankPage,originalBankRows} from '../web/question-bank-admin.js';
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
