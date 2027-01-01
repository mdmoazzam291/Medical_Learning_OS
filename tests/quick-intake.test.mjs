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
    first:()=>sql.includes('SELECT document')?{document:JSON.stringify(doc),practice_eligible:0}:sql.includes("role='prompt'")?{found:1}:sql.includes('SELECT object_key')?row:null,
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

test('private-only preflight rejects nonheld, alternate labels, and explanation media before database access', async()=>{
  const bad=[
    {...q,completeness:'complete',answerKey:'a'},
    {...q,label:'Recalled review'},
    {...q,explanationImages:[path]},
    {...q,concepts:[{conceptId:'C-00000000-0000-0000-0000-000000000001',role:'primary',fit:'exact'}]}
  ];
  for(const d of bad){
    await assert.rejects(prepareBatch(batch([d]),[]));
    const db={prepare:()=>{throw Error('unexpected DB access');}};
    for(const sub of ['/recalled-questions/inspect','/recalled-questions/intake']) await assert.rejects(recalledQuestionRoutes({method:'POST'},sub,new URL('https://example.org'),db,'admin',respond,fail,()=>({questions:[d],source:'test'})),/held_intake_required/);
  }
});

test('image preflight rejects malformed request, conflicting objects and unsafe associations without writes', async()=>{
  const bytes=Uint8Array.of(137,80,78,71,13,10,26,10);
  const sha256=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
  let row, obj, draft, catalogue=false, flag=false, shared=false, writes=0;
  const db={prepare:sql=>({bind:()=>({first:()=>{
    if(sql.includes('SELECT object_key'))return row;
    if(sql.includes('SELECT document')) return draft;
    if(sql.includes("role='prompt'"))return {found:1};
    if(sql.includes('SELECT action'))return flag?{action:'flagged'}:null;
    if(sql.includes('catalog_question_recalled_images'))return catalogue?{found:1}:null;
    if(sql.includes('question_id<>?'))return shared?{found:1}:null;
  },run:()=>{writes++;}})})};
  const media={get:()=>obj,put:()=>{writes++;throw Error('unexpected write');}};
  const run=(mode='inspect',extra='')=>intakeImage({
    request:new Request('https://example.org',{method:'POST',body:bytes}),
    url:new URL('https://example.org/?'+new URLSearchParams({path,id,sha256,mode})+extra),
    db,actor:'admin',now:new Date(),respond,fail,media});
  await assert.rejects(run('inspect','&mode=create'),/invalid_asset/);
  catalogue=true; await assert.rejects(run(),/protected_asset/); catalogue=false;
  flag=true; await assert.rejects(run(),/protected_asset/); flag=false;
  shared=true; await assert.rejects(run(),/shared_asset/); shared=false;
  obj={size:bytes.length,arrayBuffer:()=>bytes.buffer};
  await assert.rejects(run(),/orphan/);
  row={object_key:'recalled/'+path.slice(7),mime_type:'image/png',byte_size:bytes.length,content_sha256:sha256};
  await assert.rejects(run(),/held_reference_required/);
  draft={document:JSON.stringify({...q,explanationImages:[path]}),practice_eligible:0};
  await assert.rejects(run(),/held_reference_required/);
  draft={document:JSON.stringify({...q,questionImages:[path]}),practice_eligible:0};
  assert.equal((await run()).status,'unchanged');
  obj={size:bytes.length,arrayBuffer:()=>new Uint8Array(bytes.length).buffer};
  await assert.rejects(run(),/asset_mismatch/);
  assert.equal(writes,0);
});

test('media preflight conflicts block staging entire cohort', async()=>{
  const bytes=Uint8Array.of(137,80,78,71,13,10,26,10);
  const sha256=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
  const plan=await prepareBatch(batch([{...q,questionImages:[path]}],{[path]:sha256}),[new File([bytes],path.slice(7))]);
  const calls=[];
  await assert.rejects(stageBatch(plan,async(p)=>{
    calls.push(p);
    if(p.endsWith('/inspect'))return {status:'inspected',receipts:[{id,status:'absent'}]};
    return {status:'conflict',path,id,sha256};
  },()=>{}),/Image receipt mismatch/);
  assert.equal(calls.length,2);
  assert.match(calls[1],/mode=inspect/);
});

test('integrated held-only batch uses migration 0024, exact receipts and indexed conflict check', async()=>{
  const {createD1}=await import('./helpers/d1-sqlite.js');
  const d1=createD1();
  const bytes=Uint8Array.of(137,80,78,71,13,10,26,10);
  const sha256=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
  const plan=await prepareBatch(batch([{...q,questionImages:[path]}],{[path]:sha256}),[new File([bytes],path.slice(7))]);
  const objects=new Map(), sql=[];
  const media={
    async get(k){return objects.get(k)??null;},
    async put(k,b,opts){assert.equal(opts.onlyIf.etagDoesNotMatch,'*');if(objects.has(k))return null;
      const copy=b.slice();const obj={size:copy.byteLength,arrayBuffer:()=>copy.buffer};objects.set(k,obj);return obj;}
  };
  const db={prepare(query){sql.push(query);return d1.prepare(query);},batch:statements=>d1.batch(statements)};
  const receipts=[];
  const send=async(route,body)=>{
    const url=new URL('https://example.org/'+route),sub=url.pathname.slice('/owner-api/nmc-preview'.length);
    const binary=body instanceof File;
    return recalledQuestionRoutes(new Request(url,{method:'POST',body:binary?body:null}),sub,url,db,'admin',respond,fail,async()=>body,new Date(),media);
  };
  await stageBatch(plan,send,r=>receipts.push(r));
  assert.equal(receipts.filter(r=>r.status==='recalled_questions_staged').length,1);
  assert.equal(receipts.filter(r=>r.status==='inserted').length,1);
  const counts=()=>[
    d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_drafts').get().n,
    d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_draft_images').get().n,
    d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_images').get().n,
    d1.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,
    d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_drafts WHERE practice_eligible=1').get().n
  ];
  assert.deepEqual(counts(),[1,1,1,0,0]);
  assert.equal(d1.raw.prepare("SELECT asset_path FROM content_recalled_question_draft_images WHERE question_id=? AND role='prompt'").get(id).asset_path,path);
  assert.ok(sql.every(q=>!q.includes('json_each')),sql.join('\n'));
  await stageBatch(plan,send,()=>{});assert.deepEqual(counts(),[1,1,1,0,0]);assert.equal(objects.size,1);
  const other={...q,id:'UPYQ-000002',questionImages:[path]};
  const conflict=await send('owner-api/nmc-preview/recalled-questions/intake',{source:'test',questions:[other]});
  assert.equal(conflict.error,'shared_or_protected_intake_asset');assert.deepEqual(counts(),[1,1,1,0,0]);
  // Asset absent in R2 but still registered: stop, no optimistic recreation.
  objects.clear();
  await assert.rejects(stageBatch(plan,send,()=>{}),/asset_conflict_or_orphan/);
  assert.deepEqual(counts(),[1,1,1,0,0]);assert.equal(objects.size,0);
  d1.raw.close();
});

test('Question Bank import must match explicitly selected origin; no notes or missing authority', async()=>{
 const {assertQuestionIntakeScope}=await import('../web/quick-intake.js');
 const recalled={body:{questions:[{}],source:'fixture'}};
 assert.doesNotThrow(()=>assertQuestionIntakeScope(recalled,'recalled',true));
 assert.throws(()=>assertQuestionIntakeScope(recalled,'original',true));
 assert.throws(()=>assertQuestionIntakeScope(recalled,'recalled',false));
 const original={manifest:{questions:[{origins:[]}],notes:[],noteQuestionLinks:[]}};
 assert.doesNotThrow(()=>assertQuestionIntakeScope(original,'original',true));
 assert.throws(()=>assertQuestionIntakeScope(original,'external',true));
 assert.throws(()=>assertQuestionIntakeScope({manifest:{...original.manifest,notes:[{}]}},'original',true));
 const external={manifest:{questions:[{origins:[{kind:'platform'}]}],notes:[],noteQuestionLinks:[]}};
 assert.doesNotThrow(()=>assertQuestionIntakeScope(external,'external',true));
 assert.throws(()=>assertQuestionIntakeScope(external,'original',true));
});

test('External category stays distinct and held from integrated question review staging',async()=>{
 const {assertQuestionIntakeRelease}=await import('../web/quick-intake.js');
 assert.throws(()=>assertQuestionIntakeRelease('external'),/on hold/);
 assert.doesNotThrow(()=>assertQuestionIntakeRelease('original'));
 assert.doesNotThrow(()=>assertQuestionIntakeRelease('recalled'));
});
