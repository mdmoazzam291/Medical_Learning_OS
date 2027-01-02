import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source=(await readFile(new URL('../web/held-review.js',import.meta.url),'utf8'))
 .replace(/^import .*;\s*$/gm,'').replace('export function mountQuestionDetail','function mountQuestionDetail');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function node(tag){
 const n={tag,children:[],textContent:'',listeners:{},style:{},disabled:false,append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},setAttribute(k,v){this[k]=v},addEventListener(k,f){this.listeners[k]=f},focus(){},decode:async()=>{},get firstElementChild(){return this.children[0]}};
 return n;
}
const descendants=n=>[n,...(n.children||[]).flatMap(descendants)];
const find=(n,t)=>descendants(n).find(x=>x.textContent===t);
async function scenario(answered,failure){
 const root=node('main'),status=node('p'),back=node('a'),heading=node('h1'),intro=node('p');
 const host={querySelector(s){return {'#review-root':root,'#status':status,'#back':back,'h1':heading,'[data-intro],main > p':intro}[s]},dispatchEvent(){}};
 const document={createElement(tag){const n=node(tag);if(tag==='img')n.decode=async()=>{if(!mediaOK&&failure==='decode')throw Error('invalid image')};return n},querySelector(){return null}};
 let mediaOK=false,detailOK=true,details=0,writes=0;
 const payload={contractId:'held-reviewer-detail-v1',assignmentId:7,subject:'Fictional',questionId:'synthetic@1',stem:'Fictional prompt',options:[{id:'a',text:'Option A'}],images:[{role:answered?'explanation':'prompt',position:0}],...(answered?{answer:{optionId:'a'},recalledKey:'a',explanation:'Fictional explanation'}:{})};
 const response=v=>({ok:true,json:async()=>v,blob:async()=>({})});
 const fetch=async(url,opts)=>{
  if(opts.method==='POST'){writes++;throw Error('unexpected write')}
  if(url.endsWith('/next'))return response({contractId:'reviewer-work-v1',lane:'held',pending:1,assignmentId:7});
  if(url.includes('/detail?')){details++;assert.match(url,/assignmentId=7$/);return detailOK?response(payload):{ok:false,status:503,json:async()=>({error:'unavailable'})}}
  if(url.includes('/media?'))return (mediaOK||failure==='decode')?response({}):{ok:false,status:503,json:async()=>({error:'unavailable'})};
  throw Error('Unexpected request');
 };
 const context={document,URLSearchParams,URL:{createObjectURL:()=> 'blob:fictional',revokeObjectURL(){}},fetch,cloudConfig:{apiUrl:'https://fictional.invalid',publishableKey:'fictional'},createSupabaseAuth:()=>({getSession:async()=>({accessToken:'fictional'})}),location:{search:''}};
 runInNewContext(source+'\nmountQuestionDetail(host,new URLSearchParams("reviewer=1&work=1"));',{...context,host});
 await flush();await flush();
 return {root,status,get details(){return details},get writes(){return writes},ready(){mediaOK=true;detailOK=true},failDetail(){detailOK=false}};
}
for(const answered of [false,true])for(const failure of ['fetch','decode'])test('private media '+failure+' failure holds '+(answered?'verdict':'answer')+' until same assignment is retried',async()=>{
 const s=await scenario(answered,failure), save=answered?'Save review evidence':'Save blind answer';
 assert.match(s.status.textContent,/Media unavailable/);
 assert.equal(find(s.root,save),undefined);
 assert.equal(find(s.root,'Return to my assignments')?.href,'/web/reviewer.html');
 const retry=find(s.root,'Retry this assignment');assert.ok(retry);
 s.ready();await retry.listeners.click();await flush();
 assert.equal(s.details,2);assert.equal(s.writes,0);assert.ok(find(s.root,save));
});

test('failed retry of assignment detail still offers exact retry without a write',async()=>{
 const s=await scenario(false,'fetch');
 s.failDetail();await find(s.root,'Retry this assignment').listeners.click();await flush();
 assert.match(s.status.textContent,/Assignment unavailable/);
 assert.equal(find(s.root,'Save blind answer'),undefined);
 assert.ok(find(s.root,'Retry this assignment'));
 s.ready();await find(s.root,'Retry this assignment').listeners.click();await flush();
 assert.ok(find(s.root,'Save blind answer'));assert.equal(s.writes,0);assert.equal(s.details,3);
});
