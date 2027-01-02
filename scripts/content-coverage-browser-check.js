import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildPages} from './build-pages.js';
import {publicFileSet} from './public-surface.js';
import {coveragePage,parseCoverageFilters} from '../src/domain/content-coverage.js';
const engines=await import(process.env.PLAYWRIGHT_MODULE_URL||'playwright');
const output=await mkdtemp(join(tmpdir(),'mlos-coverage-'));await buildPages({outputDirectory:output});
const server=createServer(async(req,res)=>{const p=new URL(req.url,'http://localhost').pathname.slice(1);if(!publicFileSet.has(p)){res.writeHead(404);return res.end();}try{res.writeHead(200,{'Content-Type':p.endsWith('.html')?'text/html':p.endsWith('.css')?'text/css':'text/javascript'});res.end(await readFile(join(output,p)));}catch{res.writeHead(404);res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
const classification={subjects:['medicine'],systems:['nervous'],organs:[],domains:[],tasks:[]};
const snapshot={snapshotId:'11111111-1111-4111-8111-111111111111',asOf:'2026-10-29T00:00:00Z',expiresAt:'2026-10-29T00:05:00Z',catalogVersion:446,registryVersion:'foundation@1',concepts:[{conceptId:'a',label:'Alpha synthetic',aliases:[],classification},{conceptId:'empty',label:'Empty synthetic <script>window.injected=true</script>',aliases:[],classification}],questions:[{questionId:'one',questionVersionId:'one@1',version:1,status:'published',conceptLinks:[{conceptId:'a',role:'primary'}],classification,origins:[]}],notes:[],candidates:[]};
const user={id:snapshot.snapshotId,email:'fixture@example.invalid'};
let browser;const errors=[];
try{
 browser=await engines[process.env.BROWSER_ENGINE||'chromium'].launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}: {})});
 for(const [name,width,height] of [['phone',390,844],['tablet',820,1180],['desktop',1440,1000]]){
  const context=await browser.newContext({viewport:{width,height}});await context.addInitScript(user=>localStorage.setItem('mlos-supabase-auth-v1',JSON.stringify({accessToken:'synthetic',refreshToken:'synthetic',expiresAt:2100000000,user})),user);
  let returned=false;let failure=0,slow=false,reads=0,originalReads=0;const writes=[],assignments=[];
  const recalledRows=[{id:'UPYQ-000001',subject:'Physiology',stem:'Synthetic recalled draft',assigned:0,reviewed:0,concerns:0,practice_eligible:0,catalogued:0},{id:'UPYQ-000002',subject:'Pathology',stem:'Synthetic preview draft',assigned:0,reviewed:0,concerns:0,practice_eligible:1,catalogued:1,preview_version:'UPYQ-000002@1'},{id:'UPYQ-000004',subject:'Anatomy',stem:'Synthetic missing registration',assigned:0,reviewed:0,concerns:0,practice_eligible:0,catalogued:0,media_missing:1}];
  const reviewerId='11111111-1111-4111-8111-111111111111';
  const digest='a'.repeat(64),originalBatch={importId:'fictional-original-batch',digest,total:3};
  const originalRows=[{id:'fixture-q1',subject:'Anatomy, Physiology',stem:'Synthetic first draft',assigned:0,answered:0,reviewed:0,concerns:0,assignable:true},{id:'fixture-q2',subject:'Pathology',stem:'Synthetic assigned draft',assigned:2,answered:1,reviewed:1,concerns:1,assignable:true},{id:'fixture-q3',subject:'Physiology',stem:'Synthetic held draft',assigned:0,answered:0,reviewed:0,concerns:0,assignable:false}];
  const oldPNG=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGPYBwYMEAoAPmYI6X8UA0IAAAAASUVORK5CYII=","base64"),newPNG=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGOQAwMGCAUACeYBadT3gZgAAAAASUVORK5CYII=","base64"),mediaHash=b=>createHash('sha256').update(b).digest('hex');
  let mediaCandidate=null,mediaEvents=[];
  const previewId='UPYQ-000002',previewVersion=previewId+'@1';
  const previewDocument={questionId:previewId,questionVersionId:previewVersion,version:1,status:'admin_preview',stem:'Fictional comparison diagram',options:[{optionId:'A',text:'One'},{optionId:'B',text:'Two'}],answerOptionId:'A',explanation:'Fictional explanation',images:[{role:'prompt',position:0,assetPath:'assets/IMG-000000000002.png'}],review:{reviewed:true,blocked:false,needsYou:false,reviews:[{reviewer:'Synthetic reviewer',state:'agrees'}]},ownerCheck:{checked:false}};
  let editorVersion=1,editorName=true;
  let editorQuestion={questionId:'fixture-q1',stem:'Synthetic first draft',options:[{optionId:'A',text:'One'},{optionId:'B',text:'Two'}],answerOptionId:'A',explanation:'Synthetic explanation',conceptLinks:[{conceptId:'fixture-concept',role:'primary'}],classification:{subjects:['physiology']}};
  const editorRecord=()=>({contractId:'private-question-editor-v1',lane:'original',questionId:'fixture-q1',importId:originalBatch.importId,subject:'Physiology',version:editorVersion,digest:String(editorVersion).repeat(64),document:{question:editorQuestion,sources:[]},showReviewerName:editorName,privateOnly:true,publishesToLearners:false,history:[{version:1,digest:'1'.repeat(64),reason:'Frozen source'}]});
  const envelope=(contractId,extra)=>({contractId,privateOnly:true,publishesToLearners:false,...extra});
  await context.route(/^https:\/\/(iyapppmeieqhflnzslao\.supabase\.co|api\.medretica\.com)\//,async route=>{
   const req=route.request(),url=new URL(req.url()),path=url.pathname;const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(req.method()!=='GET')writes.push(path);
   if(path.endsWith('/auth/v1/user'))return reply(user);
   if(path.endsWith('/review-api/me'))return reply({isAdmin:true,reviewKinds:['medical','references','rights']});
   if(path.endsWith('/review-api/transfer-pairs'))return reply({pairs:[]});
   if(path.endsWith('/owner-api/dashboard'))return reply({contractId:'owner-admin-dashboard-v1',owner:{singleton:true,email:user.email},generatedAt:snapshot.asOf,users:{total:0,recent:[]},learning:{},content:{concepts:2,questions:1,sources:0},learnerAdministration:{auditEvents:0},reviewAuthority:{temporary:true,grants:[]},ai:{telemetryAvailable:false},infrastructure:{database:'healthy',cloudflare:{status:'healthy'}}});
   if(path.endsWith('/owner-api/content-coverage')){reads++;if(failure)return reply({error:'synthetic_failure'},failure);if(slow&&url.searchParams.get('search')==='Alpha')await new Promise(resolve=>setTimeout(resolve,400));return reply(coveragePage(snapshot,parseCoverageFilters(url.searchParams)));}
   if(path.endsWith('/held-review/list')){
    if(url.searchParams.get('view')==='summary')return reply({contractId:'held-owner-bank-summary-v1',subjects:[{subject:'Physiology',total:1},{subject:'Pathology',total:1},{subject:'Anatomy',total:1}]});
    assert.equal(url.searchParams.get('view'),'bank');
    const subj=url.searchParams.get('subject'),state=url.searchParams.get('state'),search=url.searchParams.get('search');
    return reply({contractId:'held-owner-bank-list-v1',items:recalledRows.filter(x=>(!subj||x.subject===subj)&&(!search||x.id.includes(search)||x.stem.includes(search))&&(!state||state==='all'||state==='unassigned'&&!x.catalogued&&!x.assigned||state==='preview'&&x.catalogued||state==='missing-media'&&!x.catalogued&&x.media_missing===1||state==='decisions'&&!x.catalogued&&x.reviewed>0&&(x.concerns>0||x.assigned===x.reviewed))),next:null});
   }
   if(path.endsWith('/question-editor/assignments')){
    assert.equal(url.searchParams.get('reviewerId'),reviewerId);
    const lane=url.searchParams.get('lane'),media=url.searchParams.get('media');
    assert.equal(lane,'held');assert.ok(['','prompt','explanation','none','unknown'].includes(media));assert.equal(req.method(),'GET');
    const items=[{assignmentId:1,questionId:'UPYQ-000001',digest:'a'.repeat(64),subject:'Synthetic',started:0,dueAt:'2027-01-10',accessHead:0,promptReferences:1,explanationReferences:1},
      {assignmentId:2,questionId:'UPYQ-000002',digest:'b'.repeat(64),subject:'Synthetic',started:1,dueAt:'2027-01-10',accessHead:0,promptReferences:0,explanationReferences:0}].slice(returned?1:0).filter(x=>!media||media==='prompt'&&x.promptReferences>0||media==='explanation'&&x.explanationReferences>0||media==='none'&&x.promptReferences===0&&x.explanationReferences===0||media==='unknown'&&(x.promptReferences===null||x.explanationReferences===null));
    return reply({contractId:'assignment-desk-v1',reviewerId,lane,media,items,eligible:true,next:null,started:items.filter(x=>x.started).length,total:items.length,overdue:0});
   }
   if(path.endsWith('/question-editor/return')){
    const b=req.postDataJSON();assert.deepEqual(b.items,[{assignmentId:1,digest:'a'.repeat(64)}]);assert.equal(b.confirm,true);
    returned=true;return reply({contractId:'assignment-return-v1',lane:'held',reviewerId,returned:[1]});
   }
   if(path.endsWith('/held-review/reviewers')||path.endsWith('/original-review/reviewers'))return reply({contractId:'held-owner-reviewers-v1',items:[{id:reviewerId,name:'Synthetic reviewer'}]});
   if(path.endsWith('/held-review/assign')||path.endsWith('/original-review/assign')){
    const b=req.postDataJSON(),isOriginal=path.endsWith('/original-review/assign');assert.equal(b.reviewerId,reviewerId);assert.equal(b.confirm,true);assert.equal(b.dueDays,7);
    assert.deepEqual(b.ids,[isOriginal?'fixture-q1':'UPYQ-000001']);
    if(isOriginal){assert.equal(b.importId,originalBatch.importId);assert.equal(b.digest,digest);originalRows[0].assigned=1;}else recalledRows[0].assigned=1;
    assignments.push(b.ids[0]);const receipts=[{id:b.ids[0],assignmentId:assignments.length,digest,status:'assigned'}];
    return reply(isOriginal?envelope('original-owner-assign-v1',{receipts}):{contractId:'held-owner-assign-v1',receipts});
   }
   if(path.endsWith('/original-review/batches')){originalReads++;return reply(envelope('original-owner-batches-v1',{items:[originalBatch],next:null}));}
   if(path.endsWith('/question-editor/preview')&&req.method()==='GET')return reply(envelope('private-question-editor-v1',{lane:'preview',questionId:previewId,digest:previewVersion,version:1,document:previewDocument,showReviewerName:true,history:[]}));
   if(path.endsWith('/question-editor/preview-media')){
    assert.equal(req.method(),'GET');assert.equal(url.searchParams.get('questionVersionId'),previewVersion);
    if(url.searchParams.get('role')==='explanation'&&url.searchParams.get('position')==='1')return reply({error:'synthetic_missing'},409);
    return route.fulfill({status:200,contentType:'image/png',body:oldPNG});
   }
   if(path.endsWith('/recalled-questions/reviewer')){
     assert.equal(req.method(),'GET');assert.equal(url.searchParams.get('questionVersionId'),previewVersion);
     return reply({contractId:'admin-reviewer-question-v1',...previewDocument,images:[...previewDocument.images,{role:'explanation',position:0,assetPath:'assets/IMG-000000000003.png'},{role:'explanation',position:1,assetPath:'assets/IMG-000000000004.png'}]});
   }
   if(path.endsWith('/question-media/list')){
    assert.equal(url.searchParams.get('lane'),'preview');assert.equal(url.searchParams.get('versionRef'),previewVersion);
    return reply(envelope('private-media-list-v1',{current:mediaCandidate,history:mediaCandidate?[mediaCandidate]:[],events:mediaEvents}));
   }
   if(path.endsWith('/question-media/stage')){
    const b=req.postDataJSON(),i=b.input;assert.equal(i.versionRef,previewVersion);assert.equal(i.oldSha256,mediaHash(oldPNG));assert.equal(i.confirmPrivateStorage,true);assert.equal(i.oldAuthorityRef,'fictional-old-rights');assert.equal(i.newAuthorityRef,'fictional-new-rights');assert.deepEqual(Buffer.from(b.bytesBase64,'base64'),newPNG);
    mediaCandidate=envelope('private-media-candidate-v1',{status:'private_candidate',candidateId:'c'.repeat(64),requestId:i.requestId,lane:i.lane,questionId:i.questionId,versionRef:i.versionRef,role:i.role,position:i.position,oldSha256:mediaHash(oldPNG),newSha256:mediaHash(newPNG),oldAuthorityRef:i.oldAuthorityRef,newAuthorityRef:i.newAuthorityRef,previousCandidateId:null,current:true,archiveVerified:true,eventId:0,reviewApplicability:'not_verified',ownerChecked:false,clinicalApproval:false});
    return reply(mediaCandidate);
   }
   if(path.endsWith('/question-media/bytes'))return route.fulfill({status:200,contentType:'image/png',body:url.searchParams.get('side')==='old'?oldPNG:newPNG});
   if(path.endsWith('/question-media/decision')){
    const b=req.postDataJSON();assert.equal(b.kind,'uncertain');assert.equal(b.candidateId,mediaCandidate.candidateId);assert.equal(b.expectedEvent,0);
    mediaCandidate={...mediaCandidate,eventId:1,reviewApplicability:'recheck_required'};
    mediaEvents=[{id:1,kind:'uncertain',recordedAt:'2027-01-01T00:00:00Z',details:b}];
    return reply({...mediaCandidate,eventReceipt:{id:1,kind:b.kind,requestId:b.requestId}});
   }
   if(path.endsWith('/question-editor')&&req.method()==='GET'){assert.equal(url.searchParams.get('lane'),'original');assert.equal(url.searchParams.get('questionId'),'fixture-q1');return reply(editorRecord());}
   if(path.endsWith('/question-editor')&&req.method()==='POST'){const b=req.postDataJSON();assert.equal(b.baseDigest,String(editorVersion).repeat(64));assert.equal(b.confirmPrivateUse,true);assert.equal(b.showReviewerName,false);assert.deepEqual(b.changes,{stem:'Corrected synthetic stem'});editorQuestion={...editorQuestion,...b.changes};editorVersion++;editorName=false;return reply(editorRecord());}
   if(path.endsWith('/original-review/detail')){assert.equal(req.method(),'GET');assert.equal(url.searchParams.get('importId'),originalBatch.importId);assert.equal(url.searchParams.get('id'),'fixture-q1');return reply(envelope('original-owner-detail-v1',{id:'fixture-q1',subject:'Physiology',document:editorQuestion,sources:[],assignments:[{id:19,reviewer:'Synthetic reviewer',verdict:'concern',reviewEvidence:{note:'Fictional concern'},historical:editorVersion>1}],next:null}));}
   if(path.endsWith('/original-review/bank')){originalReads++;const subject=url.searchParams.get('subject'),search=url.searchParams.get('search')?.toLowerCase();if(search==='later fixture'){const later=url.searchParams.has('afterBatch');return reply(envelope('original-owner-bank-v1',{items:later?[{...originalRows[0],id:'later-identity',stem:'Later fixture',batchId:'zz-later-batch',batchDigest:digest}]:[],scanned:later?1:25,next:later?null:{batch:'fictional-original-batch',id:'fixture-q3'}}));}const items=originalRows.filter(q=>(!subject||q.subject.split(', ').includes(subject))&&(!search||[q.id,q.stem].some(v=>v.toLowerCase().includes(search)))).map(q=>({...q,batchId:originalBatch.importId,batchDigest:digest}));return reply(envelope('original-owner-bank-v1',{items,scanned:originalRows.length,next:null}));}
   if(path.endsWith('/original-review/list')){originalReads++;assert.equal(url.searchParams.get('importId'),originalBatch.importId);return reply(envelope('original-owner-list-v1',{importId:originalBatch.importId,digest,items:originalRows}));}
   if(path.endsWith('/recalled-reviewers/history')){assert.equal(req.method(),'GET');assert.equal(url.searchParams.get('reviewer'),reviewerId);const lane=url.searchParams.get('lane');if(url.searchParams.has('assignment')){assert.equal(lane,'original');assert.equal(url.searchParams.get('assignment'),'19');return reply(envelope('owner-reviewer-receipt-v1',{reviewerId,lane,assignmentId:19,questionId:'fixture-q1',versionRef:digest,stem:'Synthetic historic exact text',options:[{id:'A',text:'Original A'},{id:'B',text:'Original B'}],answerOptionId:'A',explanation:'Frozen synthetic historic rationale',media:[]}));}if(lane==='all')return reply({contractId:'owner-reviewer-timeline-v1',reviewerId,lane,items:[{lane:'original',assignmentId:19,questionId:'fixture-q1',versionRef:digest,importId:originalBatch.importId,subject:'Physiology',stem:'Synthetic reviewed draft',decision:'concern',recordedAt:'2027-01-01T00:00:00Z',note:'Synthetic reviewer concern',evidence:'Synthetic reference',withdrawn:false},{lane:'study',assignmentId:20,questionId:previewId,versionRef:previewVersion,subject:'Pathology',stem:'Fictional comparison diagram',decision:'agrees',recordedAt:'2027-01-01T00:00:00Z',withdrawn:false}],next:null});return reply({contractId:'owner-reviewer-submissions-v1',reviewerId,lane,items:lane==='original'?[{assignmentId:19,questionId:'fixture-q1',versionRef:digest,importId:originalBatch.importId,subject:'Physiology',stem:'Synthetic reviewed draft',decision:'concern',recordedAt:'2027-01-01T00:00:00Z',note:'Synthetic reviewer concern',evidence:'Synthetic reference',withdrawn:false}]:lane==='study'?[{assignmentId:20,questionId:previewId,versionRef:previewVersion,subject:'Pathology',stem:'Fictional comparison diagram',decision:'agrees',recordedAt:'2027-01-01T00:00:00Z',withdrawn:false}]:[],next:null});}
   if(path.endsWith('/recalled-reviewers'))return reply({contractId:'recalled-reviewers-v3',reviewers:[{userId:reviewerId,displayName:'Synthetic reviewer',active:true,agreed:true,level:'L1',stats:{original:{assigned:1,answered:0,assessed:0,pending:1,overdue:0,concerns:0}}}],overview:{pipeline:{unassigned:0,waiting:0,reviewed:0,needsYou:0},overdue:[]},invites:[]});
   if(path.endsWith('/recalled-questions/release-history'))return reply({contractId:'recalled-release-history-v1',items:[],next:null});
   if(path.endsWith('/recalled-questions/release-queue'))return reply({ready:[],notChecked:[],undoable:[],releasedTotal:0,imageVersionHeld:[{questionVersionId:'UPYQ-000002@1',label:'Synthetic',stem:'Synthetic image hold'}]});
   if(path.endsWith('/recalled-questions/categories'))return reply({subjects:[]});
   if(path.endsWith('/recalled-questions'))return reply({items:[],subjects:[]});
   if(path.includes('/owner-api/'))return reply({flags:[],alerts:[]});
   return reply({});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/web/admin.html#owner-coverage');
  const root=page.locator('#owner-coverage-body');await root.getByText('Baseline incomplete',{exact:true}).waitFor();await root.getByRole('heading',{name:'Alpha synthetic',exact:true}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'Content inventory',exact:true}).count(),1);assert.equal(await root.locator('.coverage-row').count(),2);assert.equal(await root.getByLabel('Concept subject').locator('option').count(),21);assert.equal(await page.evaluate(()=>window.injected===true),false);
  await root.getByLabel('Question collection').selectOption('pyq');await root.getByRole('button',{name:'Apply filters',exact:true}).click();await root.getByRole('heading',{name:'Alpha synthetic',exact:true}).waitFor();assert.equal(await root.locator('.coverage-row').count(),2);assert.match(await root.locator('.coverage-metrics').textContent(),/Unique assessed questions0/);assert.match(page.url(),/cv_home=pyq/);
  await page.reload();await root.getByRole('heading',{name:'Alpha synthetic',exact:true}).waitFor();assert.equal(await root.getByLabel('Question collection').inputValue(),'pyq');
  await root.getByRole('button',{name:'Clear filters',exact:true}).click();await root.getByRole('heading',{name:'Alpha synthetic',exact:true}).waitFor();await page.goBack();await root.getByRole('heading',{name:'Alpha synthetic',exact:true}).waitFor();assert.equal(await root.getByLabel('Question collection').inputValue(),'pyq');
  await page.goto(origin+'/web/admin.html?cv_limit=1#owner-coverage');await root.getByRole('heading',{name:'Alpha synthetic',exact:true}).waitFor();
  await root.getByRole('button',{name:'Next page',exact:true}).click();await root.getByRole('heading',{name:/Empty synthetic/}).waitFor();assert.equal(await root.locator('.coverage-row').count(),1);
  await root.getByRole('button',{name:'Previous page',exact:true}).click();await root.getByRole('heading',{name:'Alpha synthetic',exact:true}).waitFor();
  slow=true;await root.getByLabel('Concept name or ID').fill('Alpha');await root.getByRole('button',{name:'Apply filters',exact:true}).click();await root.getByLabel('Concept name or ID').fill('Empty');await root.getByRole('button',{name:'Apply filters',exact:true}).click();await root.getByRole('heading',{name:/Empty synthetic/}).waitFor();await page.waitForTimeout(500);assert.equal(await root.locator('.coverage-row').count(),1);assert.equal(await root.getByLabel('Concept name or ID').inputValue(),'Empty');slow=false;
  for(const status of [503,410,403]){failure=status;await root.getByRole('button',{name:'Refresh inventory',exact:true}).click();await root.getByRole('heading',{name:status===410?'Snapshot expired':status===403?'Admin access required':'Inventory unavailable',exact:true}).waitFor();assert.equal(await root.locator('.coverage-row').count(),0);}
  failure=0;await root.getByRole('button',{name:'Refresh inventory',exact:true}).click();await root.getByRole('heading',{name:/Empty synthetic/}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.equal(writes.length,0);assert.ok(reads>=8);
  if(process.env.SCREENSHOT_DIR){await mkdir(process.env.SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:join(process.env.SCREENSHOT_DIR,'coverage-'+name+'-'+(process.env.BROWSER_ENGINE||'chromium')+'.png'),fullPage:true});}
  console.log('Coverage browser passed:',name,process.env.BROWSER_ENGINE||'chromium');
  await page.goto(origin+'/web/admin.html#admin-questions');
  const bank=page.locator('#owner-question-bank');
  await page.getByRole('heading',{name:'Question Bank',exact:true,level:1}).waitFor();
  await bank.getByText('Synthetic recalled draft',{exact:true}).waitFor();
  assert.equal(await bank.locator('.qb-row').count(),6);
  assert.equal(originalReads,2);
  assert.equal(await bank.locator('[data-qb-pick]').count(),0);
  assert.match(await bank.getByRole('link',{name:'Open question UPYQ-000002',exact:true}).getAttribute('href'),/preview=1&questionVersionId=UPYQ-000002%401/);
  await bank.getByRole('button',{name:'Missing media registration',exact:true}).click();
  await bank.getByText('Synthetic missing registration',{exact:true}).waitFor();assert.equal(await bank.locator('.qb-row').count(),1);
  await bank.getByLabel('Review status').selectOption('all');
  await bank.getByLabel('Collection').selectOption('original');await bank.getByRole('button',{name:'Apply',exact:true}).click();
  await bank.getByText('Synthetic first draft',{exact:true}).waitFor();assert.equal(await bank.locator('.qb-row').count(),3);
  await bank.getByLabel('Subject',{exact:true}).selectOption('Physiology');await bank.getByRole('button',{name:'Apply',exact:true}).click();
  await bank.getByText('Synthetic first draft',{exact:true}).waitFor();assert.equal(await bank.locator('.qb-row').count(),2);
  await bank.getByRole('searchbox').fill('later fixture');await bank.getByRole('button',{name:'Apply',exact:true}).click();
  await bank.getByRole('button',{name:'More questions →'}).click();await bank.getByText('Later fixture',{exact:true}).waitFor();
  await bank.getByRole('button',{name:'Previous inventory page'}).click();await bank.getByText(/No matches in this page set/).waitFor();

  await page.locator('#admin-questions .qb-tabs').getByRole('link',{name:'Review',exact:true}).click();
  const queue=page.locator('#owner-question-work-queue');
  await page.getByRole('heading',{name:'Question Bank · Review',exact:true,level:1}).waitFor();
  await queue.getByText('Synthetic recalled draft',{exact:true}).waitFor();
  assert.equal(await queue.getByLabel('Review status').inputValue(),'unassigned');
  await queue.getByLabel('Select UPYQ-000001',{exact:true}).check();
  await queue.getByLabel('Select fixture-q1',{exact:true}).click();
  await queue.getByText(/one compatible review lane/).waitFor();
  assert.equal(await queue.getByLabel('Select fixture-q1',{exact:true}).isChecked(),false);
  assert.equal(writes.length,0);
  await queue.getByRole('button',{name:'Assign reviewer',exact:true}).click();
  let drawer=page.locator('.qb-drawer');
  await drawer.getByLabel('Reviewer',{exact:true}).selectOption(reviewerId);await drawer.getByLabel(/I authorize private review/).check();
  await drawer.getByRole('button',{name:'Assign selected drafts'}).click();
  await drawer.getByText(/1 private review receipt/).waitFor();
  await drawer.getByRole('button',{name:'Close'}).click();
  await drawer.waitFor({state:'detached'});
  await queue.getByText('Synthetic first draft',{exact:true}).waitFor();
  await queue.getByLabel('Collection',{exact:true}).selectOption('original');
  await queue.getByLabel('Review status',{exact:true}).selectOption('all');
  await queue.getByRole('button',{name:'Apply',exact:true}).click();
  await queue.getByText('Synthetic first draft',{exact:true}).waitFor();assert.equal(await queue.locator('.qb-row').count(),3);
  assert.equal(await queue.getByLabel('Select fixture-q3',{exact:true}).isEnabled(),false);
  await queue.getByLabel('Subject',{exact:true}).selectOption('Physiology');await queue.getByRole('button',{name:'Apply',exact:true}).click();
  await queue.getByText('Synthetic first draft',{exact:true}).waitFor();assert.equal(await queue.locator('.qb-row').count(),2);
  await queue.getByLabel('Select fixture-q1',{exact:true}).check();
  await queue.getByRole('button',{name:'Assign reviewer',exact:true}).click();
  drawer=page.locator('.qb-drawer');await drawer.getByLabel('Reviewer',{exact:true}).selectOption(reviewerId);await drawer.getByLabel(/I authorize private review/).check();await drawer.getByRole('button',{name:'Assign selected drafts'}).click();await drawer.getByText(/1 private review receipt/).waitFor();
  await drawer.getByRole('button',{name:'Close'}).click();assert.deepEqual(assignments,['UPYQ-000001','fixture-q1']);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.getByRole('button',{name:'Reviewer team & tools',exact:true}).click();
  await page.locator('#owner-reviewers').getByRole('heading',{name:'Synthetic reviewer'}).waitFor();
  await page.locator('#owner-reviewers').getByText(/Medretica originals: assigned 1/).waitFor();
  await page.getByRole('button',{name:'Manage assignments',exact:true}).click();
  const manage=page.locator('.qb-desk');
  await manage.getByText(/2 pending/).waitFor();
  assert.equal(await manage.locator('[data-desk-item]:disabled').count(),1);
  const writesBeforeFilter=writes.length;
  for(const [media,label] of [['prompt','UPYQ-000001'],['explanation','UPYQ-000001'],['none','UPYQ-000002']]){
    await manage.getByLabel('Media references',{exact:true}).selectOption(media);
    await manage.getByRole('button',{name:'Apply / refresh',exact:true}).click();
    await manage.getByText(/1 pending/).waitFor();
    await manage.getByText(label,{exact:false}).waitFor();
    assert.equal(await manage.locator('[data-desk-item]').count(),1);
  }
  await manage.getByLabel('Media references',{exact:true}).selectOption('unknown');
  await manage.getByRole('button',{name:'Apply / refresh',exact:true}).click();
  await manage.getByText(/0 pending/).waitFor();
  assert.equal(await manage.locator('[data-desk-item]').count(),0);
  await manage.getByLabel('Media references',{exact:true}).selectOption('');
  await manage.getByRole('button',{name:'Apply / refresh',exact:true}).click();
  await manage.getByText(/2 pending/).waitFor();
  assert.equal(writes.length,writesBeforeFilter);
  assert.equal(await manage.locator('[data-desk-item]:disabled').count(),1);
  await manage.locator('[data-desk-all]').check();
  await manage.locator('[data-desk-reason]').fill('Fictional workload adjustment');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  if(process.env.SCREENSHOT_DIR)await page.screenshot({path:join(process.env.SCREENSHOT_DIR,'desk-'+name+'.png')});
  page.once('dialog',d=>d.accept());
  await manage.locator('[data-desk-return]').click();
  await manage.getByText(/1 pending/).waitFor();
  assert.equal(returned,true);assert.ok(writes.pop().endsWith('/question-editor/return'));
  await manage.locator('[data-rv-manage-close]').click();
  await page.locator('#owner-reviewers').getByRole('button',{name:/Reviewed questions/}).click();
  const history=page.locator('#owner-reviewers .rv-manage');
  await history.getByRole('heading',{name:'Reviewed questions: Synthetic reviewer'}).waitFor();
  await history.getByText('Synthetic reviewed draft',{exact:false}).waitFor();
  await history.locator('summary').filter({hasText:'Synthetic reviewed draft'}).click();await history.getByText('Synthetic reviewer concern',{exact:true}).waitFor();
  assert.match(await history.getByRole('link',{name:'Open current question',exact:true}).getAttribute('href'),/original=1.*questionId=fixture-q1.*detail=1/);
  await history.getByRole('button',{name:'Inspect exact historical receipt →'}).click();
  await history.getByText('Frozen synthetic historic rationale',{exact:true}).waitFor();
  assert.equal(writes.length,2);

  await history.getByRole('button',{name:'Recalled private drafts'}).click();await history.getByText('No completed review receipts in this collection.').waitFor();
  await history.getByRole('button',{name:'Admin preview',exact:true}).click();
  const reviewedPreview=history.locator('summary').filter({hasText:'Fictional comparison diagram'});
  await reviewedPreview.waitFor();await reviewedPreview.click();
  const beforeImageInspection=writes.length;
  await history.getByRole('button',{name:'Inspect reviewed question version →'}).click();
  const inspected=history.locator('[data-rv-inspected]');
  await inspected.getByText('Fictional explanation',{exact:true}).waitFor();
  for(const name of ['Question image 1','Explanation image 1']){
    const img=inspected.getByRole('img',{name,exact:true});
    await img.waitFor();await img.evaluate(n=>n.decode());assert.equal(await img.evaluate(n=>n.naturalWidth),2);
  }
  await inspected.getByText('Image unavailable or version cannot be verified. Keep on hold.').waitFor();
  assert.equal(writes.length,beforeImageInspection);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await history.getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('#admin-reviewers .qb-tabs').getByRole('link',{name:'Imports',exact:true}).click();
  const intake=page.locator('#owner-question-intake');
  await page.getByRole('heading',{name:'Question Bank',exact:true,level:1}).waitFor();
  assert.equal(await intake.getByRole('link',{name:'Other content, NMC & relationship imports',exact:true}).getAttribute('href'),'/web/content-import.html');
  await intake.getByRole('button',{name:'Validate files'}).waitFor();await intake.getByLabel('Question collection').selectOption('recalled');
  const fixture={questions:[{format:'mlos-recalled-question-v1',id:'UPYQ-000003',subject:'Fictional',label:'Recalled',recalledIn:[{exam:'Synthetic',years:[2020]}],stem:'Synthetic fixture',options:[{id:'a',text:'A'},{id:'b',text:'B'}],answerKey:null,explanation:null,questionImages:[],explanationImages:[],completeness:'recovered_held',concepts:[]}],source:'fictional',sha256:{}};
  await intake.getByLabel('Structured JSON file').setInputFiles({name:'fictional.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
  await intake.getByRole('button',{name:'Validate files'}).click();await intake.getByText(/Confirm that private processing/).waitFor();
  assert.equal(await intake.getByRole('button',{name:'Stage private drafts'}).isEnabled(),false);
  await intake.getByLabel(/I confirm authorized private processing/).check();await intake.getByRole('button',{name:'Validate files'}).click();await intake.getByText(/Local validation passed/).waitFor();
  assert.equal(await intake.getByRole('button',{name:'Stage private drafts'}).isEnabled(),true);
  assert.equal(writes.length,2);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.locator('#admin-questions .qb-tabs').getByRole('link',{name:'Release',exact:true}).click();
  const release=page.locator('#admin-question-release');
  await release.getByRole('heading',{name:'Release Desk',exact:true}).waitFor();
  await release.getByText(/Release blockers and owner decisions/).click();await release.getByText('Held: image-version authority (1)',{exact:true}).waitFor();
  await release.getByText('No recalled release events on this page.',{exact:true}).waitFor();
  assert.equal(await release.locator('[data-rq-promote]').count(),0);assert.equal(await release.locator('[data-rq-inspect]').count(),0);assert.deepEqual(await release.getByLabel('Review status').locator('option').allTextContents(),['Completed reviews and concerns','Flagged reviews','All reviews submitted']);
  assert.equal(await release.locator('[data-rq-release]').count(),0);
  await release.getByLabel('Review status').selectOption('concern');
  await release.getByRole('button',{name:'Apply',exact:true}).click();
  await release.getByText('Synthetic assigned draft',{exact:true}).waitFor();
  assert.equal(await release.getByText('Private release held',{exact:true}).count(),1);
  assert.equal(await release.locator('[data-qb-assign]').count(),0);
  assert.equal(writes.length,2);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  console.log('Unified private questions browser passed:',name);
  // Synthetic endpoint only; exercise the actual unified version editor at each viewport.
  await page.goto(origin+'/web/held-review.html?original=1&importId='+encodeURIComponent(originalBatch.importId)+'&questionId=fixture-q1&detail=1');
  await page.getByText('Practice privately · text only',{exact:true}).click();
  await page.getByRole('button',{name:'One',exact:true}).click();
  await page.getByText(/Matches the proposed key/).waitFor();
  assert.equal(writes.length,2);
  await page.getByRole('button',{name:'Edit',exact:true}).waitFor();
  await page.getByRole('button',{name:'Edit',exact:true}).click();
  const editor=page.locator('#review-root').getByRole('heading',{name:/Edit new version · fixture-q1 · V1/});await editor.waitFor();
  const show=page.getByLabel('Show reviewer name on the new version, if eligible',{exact:true});assert.equal(await show.isChecked(),true);
  await page.getByLabel('Question stem',{exact:true}).fill('Corrected synthetic stem');
  await page.getByLabel('Reason for new version',{exact:true}).fill('Correct synthetic wording');
  await show.uncheck();
  await page.getByLabel('I authorise this private revision and confirm the material may be edited for private review',{exact:true}).check();
  await page.getByRole('button',{name:'Save private new version',exact:true}).click();
  await page.getByText('Corrected synthetic stem',{exact:true}).waitFor();
  await page.getByText(/Historical version/).waitFor();
  assert.equal(editorVersion,2);assert.equal(editorName,false);assert.equal(writes.length,3);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  console.log('Unified question version editor browser passed:',name);
  // Actual private comparison UI, with isolated synthetic HTTP responses and no real media.
  await page.goto(origin+'/web/held-review.html?preview=1&questionVersionId='+encodeURIComponent(previewVersion)+'&from=release');
  await page.getByRole('heading',{name:'Question image 1',exact:true}).waitFor();
  const imageSection=page.locator('.owner-media-comparison');
  await imageSection.getByRole('heading',{name:'Private image revision',exact:true}).waitFor();
  await imageSection.getByLabel('Compare a clearer copy (local only)',{exact:true}).setInputFiles({name:'fixture-clearer.png',mimeType:'image/png',buffer:newPNG});
  await imageSection.getByRole('button',{name:'Save private image candidate',exact:true}).waitFor();
  await imageSection.getByLabel('Old image private-storage authority reference',{exact:true}).fill('fictional-old-rights');
  await imageSection.getByLabel('Replacement private-storage authority reference',{exact:true}).fill('fictional-new-rights');
  await imageSection.getByLabel('I confirm authorized private processing and storage for both exact images',{exact:true}).check();
  await imageSection.getByRole('button',{name:'Save private image candidate',exact:true}).click();
  await imageSection.getByText('Saved private image candidate. Active question and past review unchanged.',{exact:true}).waitFor();
  await imageSection.getByRole('button',{name:'Compare saved pair',exact:true}).click();
  await imageSection.getByAltText('Preserved old image',{exact:true}).waitFor();
  await imageSection.getByAltText('Saved candidate',{exact:true}).waitFor();
  await imageSection.getByText('Record media-only decision',{exact:true}).click();
  await imageSection.getByText(/Legacy preview review did not pin exact image bytes/).waitFor();
  await imageSection.getByLabel('Reason for material or uncertain change',{exact:true}).fill('Fictional uncertain comparison');
  await imageSection.getByRole('button',{name:'Hold for targeted re-review',exact:true}).click();
  await imageSection.getByText('Private decision recorded; no active image changed.',{exact:true}).waitFor();
  assert.equal(writes.length,5);assert.ok(writes.every(x=>!x.endsWith('/release')&&!x.endsWith('/promote')));
  assert.equal(mediaCandidate.reviewApplicability,'recheck_required');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  console.log('Immutable private image candidate browser passed:',name);


  await context.close();
 }
 assert.deepEqual(errors,[]);
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await rm(output,{recursive:true,force:true});}
