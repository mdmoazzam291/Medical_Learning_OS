import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeMediaBytes,verifyMediaList,mediaRetryState,imageReady} from '../web/private-media-proposal.js';
const identity={lane:'held',questionId:'UPYQ-000001',versionRef:'a'.repeat(64),role:'prompt',position:0};
const h={candidateId:'c'.repeat(64),requestId:'req',oldSha256:'b'.repeat(64),newSha256:'d'.repeat(64),oldAuthorityRef:'old-rights',newAuthorityRef:'new-rights',previousCandidateId:null};
const state={contractId:'private-media-list-v1',privateOnly:true,publishesToLearners:false,history:[h],current:{...h,...identity,contractId:'private-media-candidate-v1',privateOnly:true,publishesToLearners:false,clinicalApproval:false,current:true,archiveVerified:true,eventId:0,ownerChecked:false,reviewApplicability:'not_verified'}};
const pending={...h,expectedPrevious:null,body:{input:{oldAuthorityRef:h.oldAuthorityRef,newAuthorityRef:h.newAuthorityRef}}};
test('private comparison refuses malformed candidate, wrong slot and unsafe release claim',()=>{
 assert.deepEqual(verifyMediaList(state,identity),state);
 for(const changed of [{publishesToLearners:true},{position:1},{requestId:'other'},{oldAuthorityRef:'wrong'}])assert.throws(()=>verifyMediaList({...state,current:{...state.current,...changed}},identity));
});
test('ambiguous candidate receipt is reconciled by exact request and source refs, never by matching image alone',()=>{
 assert.equal(mediaRetryState(state,pending,identity),'saved');
 assert.equal(mediaRetryState(state,{...pending,body:{input:{oldAuthorityRef:'other',newAuthorityRef:h.newAuthorityRef}}},identity),'conflict');
 assert.equal(mediaRetryState(state,{...pending,requestId:'unrelated'},identity),'conflict');
 const empty={...state,history:[],current:null};assert.equal(mediaRetryState(empty,pending,identity),'retry_identical');
});
test('bounded base64 preserves exact image bytes without silent repair',()=>{
 const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,1]);
 assert.deepEqual(Uint8Array.from(Buffer.from(encodeMediaBytes(bytes),'base64')),bytes);
 assert.throws(()=>encodeMediaBytes(new Uint8Array([1,2,3])));
});

test('visual comparison refuses an undecodable image despite valid-looking metadata',async()=>{
 await imageReady({decode:async()=>{},naturalWidth:2,naturalHeight:2});
 await assert.rejects(imageReady({decode:async()=>{},naturalWidth:0,naturalHeight:0}));
 await assert.rejects(imageReady({decode:async()=>{throw Error('broken');},naturalWidth:2,naturalHeight:2}));
});
