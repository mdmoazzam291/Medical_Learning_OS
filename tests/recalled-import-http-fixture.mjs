import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createD1} from './helpers/d1-sqlite.js';
import {recalledQuestionRoutes} from '../src/server/recalled-question-routes.js';
const pinned=readFileSync(new URL('../src/server/owner-d1-routes.js',import.meta.url),'utf8');
const buf=Buffer.from(pinned);
const blobSha=createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
assert.equal(blobSha,'1458f0d5a2c6138af12ccae718cf39f4f24e9097');
const match=pinned.match(/async function jsonBody\(request, maxBytes = 16384\) \{[\s\S]*?\n\}/);
assert.ok(match);
const failSrc=pinned.match(/export class OwnerError[^\n]+\nconst fail = [^\n]+/)[0].replace('export class','class');
const jsonBody=new Function(failSrc+'\n'+match[0]+'\nreturn jsonBody')();
const routeSource=readFileSync(new URL('../src/server/recalled-question-routes.js',import.meta.url),'utf8');
assert.ok(pinned.includes('recalledQuestionRoutes(request, sub, url, db, actor, respond, fail, jsonBody, now'));
assert.ok(routeSource.includes('const body = await jsonBody(request, 3 * 1024 * 1024);'));
const routeHash=createHash('sha1').update(`blob ${Buffer.byteLength(routeSource)}\0`).update(routeSource).digest('hex');
const candidateSha256=createHash('sha256').update(routeSource).digest('hex');
assert.equal(candidateSha256,'fb99c8370e95f5efe70a0bb727a57978195d44554fab74f43de6831a44f3d460');
const max=3*1024*1024;
const root=fileURLToPath(new URL('..',import.meta.url));
const db=createD1({root});
db.raw.exec(readFileSync(new URL('../cloudflare/d1-content/0023_stage1_foundation.sql',import.meta.url),'utf8'));
const actor='fictional-admin',now=new Date('2026-01-01T00:00:00.000Z');
const URL_='https://invalid.example/owner-api/nmc-preview/recalled-questions';
const base=(n,over={})=>({format:'mlos-recalled-question-v1',id:'UPYQ-'+n.toString(16).padStart(6,'0'),subject:'Fictional',label:'Recalled fictional structural test',recalledIn:[{exam:'Fictional',years:[2020]}],stem:'Fictional stem '+n,options:[{id:'a',text:'Synthetic A'},{id:'b',text:'Synthetic B'}],answerKey:'a',explanation:'Fictional test explanation',questionImages:[],explanationImages:[],completeness:'complete',concepts:[],...over});
const wrapper=docs=>JSON.stringify({questions:docs,source:'fictional:http'});
const pad=(text,bytes)=>text+' '.repeat(bytes-Buffer.byteLength(text));
const count=()=>db.raw.prepare('SELECT COUNT(*) n FROM content_recalled_question_drafts').get().n;
const beforeAfter=[];
let tests=[];
async function check(name,{body,headers={'Content-Type':'application/json'},status,delta=0,error=null,helper=false,maxBytes=max,expectedReceipts=null}) {
 const prior=count();let result;let limitForwarded=null;
 const request=new Request(URL_,{method:'POST',body,headers});
 try {
   if(helper) {await jsonBody(request,maxBytes);result={status:200};}
   else result=await recalledQuestionRoutes(request,'/recalled-questions',new URL(URL_),db,actor,(status,data)=>({status,data}),(status,error)=>{throw Object.assign(new Error(error),{status})},(req,limit)=>{limitForwarded=limit;return jsonBody(req,limit)},now);
 }catch(e){result={status:e.status||500,error:e.message}}
 const observed={name,bytes:Buffer.byteLength(body),declaredLength:headers['Content-Length']??null,status:result.status,error:result.error??result.data?.error??null,delta:count()-prior,limitForwarded,receipts:result.data?.receipts?.map(r=>r.status)??null};
 const ok=result.status===status&&observed.delta===delta&&(!error||observed.error===error)&&(helper||limitForwarded===max)&&(!expectedReceipts||JSON.stringify(expectedReceipts)===JSON.stringify(observed.receipts));
 tests.push({...observed,expectedStatus:status,expectedDelta:delta,expectedError:error,pass:ok});
 if(!ok)console.error('FAIL',name,observed);
}
await check('valid real Request to route',{body:wrapper([base(1)]),status:200,delta:1});
await check('exact 3 MiB padded valid JSON succeeds',{body:pad(wrapper([base(2)]),max),status:200,delta:1});
await check('3 MiB plus 1 actual bytes fails absent content-length',{body:pad(wrapper([base(3)]),max+1),status:413,error:'body_too_large'});
await check('declared oversize fails even if body small',{body:wrapper([base(4)]),headers:{'Content-Type':'application/json','Content-Length':String(max+1)},status:413,error:'body_too_large'});
await check('lying small header cannot bypass actual-byte cap',{body:pad(wrapper([base(5)]),max+1),headers:{'Content-Type':'application/json','Content-Length':'1'},status:413,error:'body_too_large'});
await check('UTF8 oversize below JS character count fails',{body:JSON.stringify({x:'界'.repeat(Math.floor(max/3)+1)}),status:413,error:'body_too_large'});
await check('UTF8 under cap actual valid parser object',{body:JSON.stringify({x:'界'.repeat(Math.floor((max-12)/3))}),status:200,helper:true});
await check('wrong content-type rejects',{body:wrapper([base(6)]),headers:{'Content-Type':'text/plain'},status:415,error:'json_required'});
await check('application/jsonx rejects',{body:wrapper([base(6)]),headers:{'Content-Type':'application/jsonx'},status:415,error:'json_required'});
await check('application/json charset accepts',{body:wrapper([base(6)]),headers:{'Content-Type':'application/json; charset=UTF-8'},status:200,delta:1});
await check('invalid JSON rejects',{body:'{',status:400,error:'invalid_json'});
await check('array JSON rejects',{body:'[]',status:400,error:'invalid_json'});
await check('null JSON rejects',{body:'null',status:400,error:'invalid_json'});
await check('blank body parsed as object, invalid route fields reject',{body:'',status:400,error:'recalled_questions_invalid'});
await check('151 records under body cap rejects',{body:wrapper(Array.from({length:151},(_,i)=>base(1000+i))),status:400,error:'recalled_questions_invalid'});
await check('150 records under body cap accepted',{body:wrapper(Array.from({length:150},(_,i)=>base(2000+i))),status:200,delta:150});
await check('single giant normalized document preflight refuses storage limit',{body:wrapper([base(3000,{recalledIn:[{exam:'Fictional',years:Array(13000).fill(2020)}]})]),status:400,error:'recalled_questions_invalid',delta:0});
await check('mixed request: normalized oversized document fails before any write',{body:wrapper([base(3101),base(3102,{recalledIn:[{exam:'Fictional',years:Array(13000).fill(2020)}]}),base(3103)]),status:400,error:'recalled_questions_invalid',delta:0});
// Direct fictional local SQLite constraint boundary: schema rejects 60001 Unicode code points.
function sqlBoundary(n,id,char) {
 const doc=JSON.stringify({x:char.repeat(n-8)});
 assert.equal([...doc].length,n);
 try {db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES (?,?,?,?,?,?)').run(id,'Fictional',0,doc,'fictional:boundary',actor);return {chars:n,bytes:Buffer.byteLength(doc),allowed:true};}
 catch(e){return {chars:n,bytes:Buffer.byteLength(doc),allowed:false,error:e.code}}
}
const limits=[sqlBoundary(60000,'UPYQ-900001','界'),sqlBoundary(60001,'UPYQ-900002','界')];
assert.equal(limits[0].allowed,true);assert.equal(limits[1].allowed,false);
const result={node:process.version,helperBlobSha:blobSha,candidateRouteBlobSha:routeHash,candidateRouteSha256:candidateSha256,routeForwardedBytes:max,tests,limits,pass:tests.filter(t=>t.pass).length,total:tests.length,finalForeignKeyCheck:db.raw.prepare('PRAGMA foreign_key_check').all(),note:'Fictional local runtime only; not deployed Worker or Cloudflare D1 limits or real quota. Source helper extracted verbatim, exact source validated against connector blob SHA. The corrected integrated R2 candidate route is independently pinned by its observed SHA256, not upstream GitHub.'};
console.log(JSON.stringify(result,null,2));
if(tests.some(t=>!t.pass))process.exitCode=1;
