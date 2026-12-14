import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildPages} from './build-pages.js';
import {publicFileSet} from './public-surface.js';
import {coveragePage,parseCoverageFilters} from '../src/domain/content-coverage.js';
import {readFoundationDrafts} from '../supabase/functions/owner-api/_shared/nmc-learning-foundation.js';
import {hasPrivateData,readPrivateJson,PRIVATE_DATA_SKIP} from './private-data.js';
import sourceCatalogue from '../data/nmc-reference-catalogue.json' with {type:'json'};
import referenceOverlay from '../data/nmc-reference-overlay.json' with {type:'json'};
import {foundationDraftPage,canonicalIdentityDigest} from '../src/domain/nmc-learning-foundation.js';
// ADR-244: the registry is private. Without the local copy (public CI) this check cannot run; say so and stop.
if(!hasPrivateData('data/nmc-learning-foundation-drafts.json')){console.log('Foundation objective browser check skipped: '+PRIVATE_DATA_SKIP);process.exit(0);}
const drafts=readPrivateJson('data/nmc-learning-foundation-drafts.json');
const conceptIds=[...new Set(drafts.objectives.map(row=>row.objective.conceptId))];
const draftCatalog={version:drafts.authoredCatalogVersion,concepts:conceptIds.map((conceptId,i)=>({conceptId,label:'Synthetic objective '+i,aliases:[],subjectTags:['medicine']}))};
const identityDigests=new Map();
for(const concept of draftCatalog.concepts)identityDigests.set(concept.conceptId,await canonicalIdentityDigest(concept));
for(const row of drafts.objectives){
 row.canonicalIdentitySha256=identityDigests.get(row.objective.conceptId);
 row.wording='Synthetic original objective <script>window.injected=true</script>';
}
const previewAdmin={
 rpc:async()=>({data:{isAdmin:true}}),
 from:name=>name==='study_catalog'
  ?{select:()=>({eq:()=>({single:async()=>({data:{version:448,body:{concepts:[]}}})})})}
  :name==='foundation_objective_current_wordings'?{select:()=>({range:async()=>({data:[]})})}
  :{select:()=>({in:async()=>({data:[]})})},
};
const {namesOnlyPreview,namesOnlyRelationships}=await readFoundationDrafts({admin:previewAdmin,actor:'fixture',method:'GET',params:new URLSearchParams()});
const engines=await import(process.env.PLAYWRIGHT_MODULE_URL||'playwright');
const output=await mkdtemp(join(tmpdir(),'mlos-coverage-'));await buildPages({outputDirectory:output});
const server=createServer(async(req,res)=>{const p=new URL(req.url,'http://localhost').pathname.slice(1);if(!publicFileSet.has(p)){res.writeHead(404);return res.end();}try{res.writeHead(200,{'Content-Type':p.endsWith('.html')?'text/html':p.endsWith('.css')?'text/css':'text/javascript'});res.end(await readFile(join(output,p)));}catch{res.writeHead(404);res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
const classification={subjects:['medicine'],systems:['nervous'],organs:[],domains:[],tasks:[]};
const snapshot={snapshotId:'11111111-1111-4111-8111-111111111111',asOf:'2026-10-29T00:00:00Z',expiresAt:'2026-10-29T00:05:00Z',catalogVersion:446,registryVersion:'foundation@1',concepts:[{conceptId:'a',label:'Alpha synthetic',aliases:[],classification},{conceptId:'empty',label:'Empty synthetic <script>window.injected=true</script>',aliases:[],classification}],questions:[{questionId:'one',questionVersionId:'one@1',version:1,status:'published',conceptLinks:[{conceptId:'a',role:'primary'}],classification,origins:[]}],notes:[],candidates:[]};
const user={id:snapshot.snapshotId,email:'fixture@example.invalid'};
let browser;const errors=[];
try{
 browser=await engines[process.env.BROWSER_ENGINE||'chromium'].launch({headless:true});
 for(const [name,width,height] of [['phone',390,844],['tablet',820,1180],['desktop',1440,1000]]){
  const context=await browser.newContext({viewport:{width,height}});await context.addInitScript(user=>localStorage.setItem('mlos-supabase-auth-v1',JSON.stringify({accessToken:'synthetic',refreshToken:'synthetic',expiresAt:2100000000,user})),user);
  let failure=0,slow=false,reads=0;const writes=[];
  await context.route(/^https:\/\/(iyapppmeieqhflnzslao\.supabase\.co|api\.medretica\.com)\//,async route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname;const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(req.method()!=='GET')writes.push(path);
   if(path.endsWith('/auth/v1/user'))return reply(user);
   if(path.endsWith('/review-api/me'))return reply({isAdmin:true,reviewKinds:['medical','references','rights']});
   if(path.endsWith('/review-api/transfer-pairs'))return reply({pairs:[]});
   if(path.endsWith('/owner-api/dashboard'))return reply({contractId:'owner-admin-dashboard-v1',owner:{singleton:true,email:user.email},generatedAt:snapshot.asOf,users:{total:0,recent:[]},learning:{},content:{concepts:2,questions:1,sources:0},learnerAdministration:{auditEvents:0},reviewAuthority:{temporary:true,grants:[]},ai:{telemetryAvailable:false},infrastructure:{database:'healthy',cloudflare:{status:'healthy'}}});
   if(path.endsWith('/owner-api/foundation-objective-drafts')){reads++;if(failure)return reply({error:'synthetic_failure'},failure);if(slow)await new Promise(resolve=>setTimeout(resolve,400));return reply({...await foundationDraftPage(drafts,sourceCatalogue,draftCatalog,Object.fromEntries(url.searchParams),referenceOverlay),namesOnlyPreview,namesOnlyRelationships});}
   if(path.endsWith('/owner-api/content-coverage')){reads++;if(failure)return reply({error:'synthetic_failure'},failure);if(slow&&url.searchParams.get('search')==='Alpha')await new Promise(resolve=>setTimeout(resolve,400));return reply(coveragePage(snapshot,parseCoverageFilters(url.searchParams)));}
   if(path.includes('/owner-api/'))return reply({flags:[],alerts:[]});
   return reply({});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/web/admin.html#owner-foundation');
  const root=page.locator('#owner-foundation-objectives');
  await root.getByRole('button',{name:'Load objective drafts',exact:true}).waitFor();
  await root.getByRole('button',{name:'Load objective drafts',exact:true}).click();
  await root.getByText('Accepted mappings: 0 · Learner activation: off · Coverage: not established',{exact:true}).waitFor();
  const preview=root.locator('details').filter({has:page.getByText('Names-only draft preview',{exact:true})});
  await preview.locator('summary').click();
  assert.deepEqual(await preview.locator('ul').evaluateAll(lists=>lists.map(list=>list.children.length)),[121,2,6,1]);
  assert.equal(await preview.locator('ul').last().textContent(),'PS2.1');
  assert.equal(await preview.locator('ul').nth(2).getByText('PS2.1',{exact:true}).count(),0);
  const relationships=root.locator('details').filter({has:page.getByText('Proposed concept relationships',{exact:true})});
  await relationships.locator('summary').click();
  assert.equal(await relationships.locator('li').count(),5);
  await relationships.getByText('Delayed puberty (OG23.2) is narrower than Puberty (PY9.2)',{exact:true}).waitFor();
  await root.getByText('Original objectives and canonical identities',{exact:true}).click();await root.getByText('Synthetic objective 0',{exact:true}).first().waitFor();
  assert.match(await root.textContent(),/AN57.5/);assert.match(await root.textContent(),/PY10.10/);assert.equal(await page.evaluate(()=>window.injected===true),false);
  await root.getByRole('button',{name:'Next references',exact:true}).click();await root.getByText(/showing 51–100/).waitFor();
  await root.getByLabel('Code or topic',{exact:true}).fill('AN57.5');await root.getByRole('button',{name:'Filter references',exact:true}).click();await root.getByText(/1 filtered source appearances/).waitFor();
  await root.getByRole('combobox',{name:'Objective reference subject',exact:true}).selectOption('physiology');await root.getByRole('button',{name:'Filter references',exact:true}).click();await root.getByText(/0 filtered source appearances/).waitFor();
  failure=503;await root.getByRole('button',{name:'Refresh drafts',exact:true}).click();await root.getByText('Drafts could not be loaded. Check Admin access and retry.',{exact:true}).waitFor();
  failure=0;slow=true;await root.getByRole('button',{name:'Load objective drafts',exact:true}).click();await page.evaluate(()=>window.dispatchEvent(new Event('storage')));await page.waitForTimeout(500);await root.getByRole('button',{name:'Load objective drafts',exact:true}).waitFor();assert.equal(await root.getByText('Synthetic objective 0',{exact:true}).count(),0);
  slow=false;await root.getByRole('button',{name:'Load objective drafts',exact:true}).click();await root.getByText('Accepted mappings: 0 · Learner activation: off · Coverage: not established',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1),false);
  await page.screenshot({path:join(process.env.SCREENSHOT_DIR||tmpdir(),'foundation-objectives-'+name+'.png'),fullPage:true});
  assert.deepEqual(writes,[]);await context.close();
 }
 assert.deepEqual(errors,[]);console.log('Foundation objective Admin synthetic checks passed: phone/tablet/desktop, draft-only, escaping, filters/paging, outage and stale read.');
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await rm(output,{recursive:true,force:true});}
