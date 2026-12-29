import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareBatch, stageBatch } from '../web/quick-intake.js';
import { intakeImage, recalledQuestionRoutes } from '../src/server/recalled-question-routes.js';
import { pgJsonbSha256 } from '../src/domain/pg-jsonb.js';

const id='UPYQ-000001', path='assets/IMG-000000000001.png';
const q={format:'mlos-recalled-question-v1',id,subject:'Fictional',label:'Recalled',
  recalledIn:[{exam:'Synthetic',years:[2020]}],stem:'Synthetic fixture',options:[{id:'a',text:'A'},{id:'b',text:'B'}],
  answerKey:null,explanation:null,questionImages:[],explanationImages:[],completeness:'recovered_held',concepts:[]};
const batch=(questions=[q],sha256={})=>new File([JSON.stringify({questions,source:'test',sha256})],'test.json');
const respond=(code,data)=>data, fail=(code,message)=>{throw Error(message);};
test('reject duplicate, non-held and unmatched files locally', async()=>{
  await assert.rejects(prepareBatch(batch([q,q]),[]),/Duplicate/);
  await assert.rejects(prepareBatch(batch([{...q,completeness:'complete'}]),[]));
  await assert.rejects(prepareBatch(batch(),[batch()]));
});
test('inspect uses one bounded lookup without a write', async()=>{
  const plan=await prepareBatch(batch(),[]);
  let calls=0;
  const db={prepare:()=>({bind:(key)=>({all:()=>{calls++;return {results:[{requested_id:key}]};}})})};
  const out=await recalledQuestionRoutes({method:'POST'},'/recalled-questions/inspect',new URL('https://example.org'),db,'admin',respond,fail,()=>plan.body);
  assert.deepEqual(out.receipts,[{id,status:'absent'}]);
  assert.equal(calls,1);
});
test('stage once and reconcile exact IDs, stop on uncertainty',async()=>{
  const plan=await prepareBatch(batch(),[]);
  const replies=['absent','inserted','unchanged'].map((status,i)=>({
    status:i===1?'recalled_questions_staged':'inspected',eligible:0,questions:1,source:'test',receipts:[{id,status}]}));
  const log=[];
  await stageBatch(plan,()=>replies.shift(),r=>log.push(r));
  assert.equal(log.length,3);
  let calls=0;
  await assert.rejects(stageBatch(plan,()=>{calls++;throw Error('timeout');},()=>{}),/timeout/);
  assert.equal(calls,1);
  await assert.rejects(stageBatch(plan,()=>({...log[0],receipts:[{id:'wrong',status:'absent'}]}),()=>{}),/mismatch/);
});
test('image requires matching bytes, held association and create-only storage',async()=>{
  const bytes=Uint8Array.of(137,80,78,71,13,10,26,10);
  const sha256=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
  const doc={...q,questionImages:[path]};
  const file=new File([bytes],path.slice(7));
  await assert.rejects(prepareBatch(batch([doc],{[path]:'0'.repeat(64)}),[file]),/SHA/);
  await prepareBatch(batch([doc],{[path]:sha256}),[file]);
  let obj,row,puts=0;
  const db={prepare:sql=>({bind:(p,key,mime,size,hash)=>({
    first:()=>sql.includes('SELECT document')?{document:JSON.stringify(doc)}:sql.includes('SELECT object_key')?row:null,
    run:()=>{assert.match(sql,/INSERT INTO/);row={object_key:key,mime_type:mime,byte_size:size,content_sha256:hash};}
  })})};
  const media={get:()=>obj,put:(key,b,opts)=>{
    assert.equal(opts.onlyIf.etagDoesNotMatch,'*');puts++;
    return obj={size:b.length,arrayBuffer:()=>b.buffer};
  }};
  const run=mode=>intakeImage({request:new Request('https://example.org',{method:'POST',body:file}),
    url:new URL('https://example.org/?'+new URLSearchParams({path,id,sha256,mode})),db,actor:'admin',now:new Date(),respond,fail,media});
  assert.equal((await run('inspect')).status,'absent');
  assert.equal((await run('create')).status,'inserted');
  assert.equal((await run('create')).status,'unchanged');
  row=null;
  await assert.rejects(run('inspect'),/orphan/);
  assert.equal(puts,1);
});
test('library requires exact digest and draft receipt',async()=>{
  const manifest={importId:'fixture'};
  const r={contractId:'content-library-stage-v1',importId:'fixture',publicationAuthority:false,status:'draft',digest:await pgJsonbSha256(manifest)};
  await stageBatch({manifest},()=>r,()=>{});
  await assert.rejects(stageBatch({manifest},()=>({...r,digest:'0'.repeat(64)}),()=>{}));
});