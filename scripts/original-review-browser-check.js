// Browser-only integration with fictional fixtures. No live network or hosted data.
// API authorization and durable ledger are covered separately by content-worker-auth and original-draft-review.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE_URL||'playwright');
const launch={headless:true};
if(process.env.CHROMIUM_EXECUTABLE) {launch.executablePath=process.env.CHROMIUM_EXECUTABLE;launch.args=['--no-sandbox','--disable-dev-shm-usage'];}
const browser=await chromium.launch(launch);
const origin='http://fixture.medretica.invalid',root=process.cwd(),id='fictional-original-1',importId='fictional-original-batch',digest='a'.repeat(64);
const q={questionId:id,stem:'Fictional prompt',options:[{optionId:'A',text:'One'},{optionId:'B',text:'Two'}],answerOptionId:'A',explanation:'Fictional proposed explanation',classification:{subjects:['physiology']}};
const source={title:'Fictional source',version:'v1',evidence:'Fictional receipt'};
let assignment=false,answer=null,verdict=null,assignCount=0,answerCount=0,verdictCount=0;
const brief=()=>({contractId:'original-reviewer-detail-v1',assignmentId:7,digest,questionId:id,subject:'physiology',stem:q.stem,options:q.options.map(o=>({id:o.optionId,text:o.text})),images:[],...(answer?{answer,proposedKey:q.answerOptionId,explanation:q.explanation,sources:[source],verdict}: {})});
const json=(route,v)=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(v)});
try{
 for(const viewport of [{width:390,height:844},{width:820,height:1180},{width:1280,height:800}]){
  assignment=false;answer=null;verdict=null;assignCount=answerCount=verdictCount=0;
  const context=await browser.newContext({viewport});const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==origin)return route.abort();
   if(u.pathname==='/fixture-portal')return route.fulfill({contentType:'text/html',body:`<meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/web/reviewer.css"><main id="root"></main><script type="module">
    import {mountReviewer} from '/web/reviewer-view.js';
    mountReviewer({root:document.querySelector('#root'),getSession:async()=>({id:'synthetic'}),cloud:{
      reviewerMe:async()=>({reviewer:true,agreed:true}),
      reviewerQueue:async()=>({done:0,open:0,items:[],work:{held:{pending:0},original:{pending:1,assignmentId:7,subject:'physiology'}}})
    }});
   </script>`});
   if(u.pathname==='/src/adapters/supabase-auth.js')return route.fulfill({contentType:'text/javascript',body:"export const createSupabaseAuth=()=>({getSession:async()=>({accessToken:'fictional'})});"});
   if(u.pathname==='/src/adapters/cloud-review.js')return route.fulfill({contentType:'text/javascript',body:"export const createCloudReview=()=>({me:async()=>({isAdmin:true})});"});
   if(u.pathname==='/web/cloud-config.js')return route.fulfill({contentType:'text/javascript',body:"export const cloudConfig={apiUrl:'"+origin+"',publishableKey:'fictional'};"});
   if(u.pathname.includes('/functions/v1/')){
    const p=u.pathname.split('/').pop();
    if(p==='next')return json(route,{contractId:'reviewer-work-v1',lane:'original',pending:1,assignmentId:7});
    if(p==='reviewers')return json(route,{items:[{id:'fictional-reviewer',name:'Fictional reviewer'}]});
    if(p==='batches')return json(route,{contractId:'original-owner-batches-v1',publishesToLearners:false,items:[{importId,digest,total:1}],next:null});
    if(p==='list'&&u.pathname.includes('owner-api'))return json(route,{contractId:'original-owner-list-v1',importId,digest,publishesToLearners:false,items:[{id,subject:'physiology',stem:q.stem,assigned:assignment?1:0,assignable:true}]});
    if(p==='assign'){const body=route.request().postDataJSON();assert.equal(body.importId,importId);assert.equal(body.digest,digest);assert.deepEqual(body.ids,[id]);assert.equal(body.confirm,true);assignment=true;assignCount++;return json(route,{contractId:'original-owner-assign-v1',publishesToLearners:false,receipts:[{id,assignmentId:7,digest,status:'assigned'}]});}
    if(p==='list')return json(route,{contractId:'original-reviewer-list-v1',items:assignment?[{assignmentId:7,questionId:id,subject:'physiology',answeredAt:answer?'now':null,verdict:verdict?.decision}]:[],next:null});
    if(p==='detail')return json(route,brief());
    if(p==='answer'){assert.equal(answer,null);const b=route.request().postDataJSON();answer={optionId:b.optionId,confidence:b.confidence,note:b.note};answerCount++;return json(route,brief());}
    if(p==='verdict'){assert.ok(answer);const b=route.request().postDataJSON();verdict={decision:b.verdict,note:b.note,evidence:b.evidence};verdictCount++;return json(route,brief());}
    throw Error('Unexpected fixture API '+p);
   }
   const f=resolve(root,'.'+u.pathname);if(!f.startsWith(root+sep)||!existsSync(f))return route.fulfill({status:404,body:''});
   const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}[extname(f)]||'application/octet-stream';return route.fulfill({contentType:mime,body:readFileSync(f)});
  });
  await page.goto(origin+'/web/held-review.html?original=1&importId='+importId+'&questionId='+id);
  await page.getByLabel('Exact question ID (optional)').waitFor();
  assert.equal(await page.getByLabel('Exact question ID (optional)').inputValue(),id);
  await page.getByLabel(id+' · physiology').waitFor();
  assert.equal(assignCount,0);
  assert.equal(await page.getByLabel('I authorize private review of these selected original drafts only').isChecked(),false);
  assert.equal(await page.getByLabel('Original draft batch').inputValue(),importId);await page.getByLabel(/^Reviewer/).selectOption('fictional-reviewer');
  await page.getByLabel(id+' · physiology').check();
  await page.getByLabel('I authorize private review of these selected original drafts only').check();
  await page.getByRole('button',{name:'Assign selected original drafts'}).click();
  await page.getByText(id+' · physiology',{exact:true}).waitFor();
  assert.equal(assignCount,1);
  await page.goto(origin+'/fixture-portal');
  await page.locator('.rv-inbox a').first().click();
  const modal=page.locator('dialog.rv-assignment[open]');
  await modal.getByText(q.stem,{exact:true}).waitFor();
  assert.equal(page.url(),origin+'/fixture-portal');
  assert.equal(await modal.getByText(q.explanation,{exact:true}).count(),0);
  assert.equal(await modal.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
  await modal.locator('#back').click();await modal.waitFor({state:'detached'});
  assert.equal(answerCount,0);
  await page.goto(origin+'/web/held-review.html?original=1&reviewer=1');
  await page.getByRole('button',{name:id+' · physiology · Pending'}).click();
  await page.getByText(q.stem,{exact:true}).waitFor();
  assert.equal(await page.getByText(q.explanation,{exact:true}).count(),0);
  assert.equal(await page.getByText('Fictional source',{exact:false}).count(),0);
  await page.getByLabel('Your answer').selectOption('A');await page.getByLabel('Confidence').selectOption('2');
  await page.getByRole('button',{name:'Save blind answer'}).click();
  await page.getByText(q.explanation,{exact:true}).waitFor();
  await page.getByLabel('Review decision').selectOption('concern');
  await page.getByLabel('Reason or correction proposal').fill('Fictional concern');
  await page.getByLabel('Evidence (required for a concern)').fill('Fictional evidence');
  await page.getByRole('button',{name:'Save review evidence'}).click();
  await page.getByText('Review evidence saved: concern · Fictional concern',{exact:true}).waitFor();
  assert.equal(answerCount,1);assert.equal(verdictCount,1);assert.deepEqual(errors,[]);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);assert.equal(overflow,false);
  console.log('PASS original private review',viewport.width,viewport.height);
  await context.close();
 }
}finally{await browser.close();}
