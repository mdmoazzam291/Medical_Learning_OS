// Shared owner-only display over the existing recalled and original review contracts.
// Neither inventory nor assignment evidence is release/clinical approval.
import {originalBatchPage,originalList,originalReviewHref} from './original-question-workspace.js';
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(v),recallId=v=>typeof v==='string'&&/^UPYQ-[0-9a-f]{6,34}$/.test(v),sha=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v),uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const previewVersion=q=>typeof q.preview_version==='string'&&q.preview_version.startsWith(q.id+'@')&&/^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/.test(q.preview_version);
const count=v=>Number.isSafeInteger(v)&&v>=0,bit=v=>v===0||v===1;
const qualityHold=q=>q.lane==='original'&&/-QUALITY-HOLD-\d+$/i.test(q.batchId||'');
const flags=q=>count(q.assigned)&&count(q.reviewed)&&count(q.concerns)&&q.concerns<=q.reviewed&&q.reviewed<=q.assigned;
export function bankState(q){
 if(q.lane==='preview')return 'preview';
 if(q.lane==='original'&&!q.assignable)return 'unavailable';
 if(!flags(q))return 'unknown';
 if(qualityHold(q)&&!q.assigned)return 'held';
 if(q.concerns)return 'concern';if(q.assigned>q.reviewed)return 'assigned';
 return q.reviewed?'reviewed':'unassigned';
}
export function selectionScope(q){
 if(q.lane==='held'&&recallId(q.id)&&q.media_missing!==1)return 'held';
 if(q.lane==='original'&&q.assignable===true&&validId(q.id)&&validId(q.batchId)&&sha(q.batchDigest))return 'original:'+q.batchId+':'+q.batchDigest;
 return null;
}
export function assignmentPlan(rows,reviewerId,dueDays,confirm){
 if(!Array.isArray(rows)||!rows.length||rows.length>25||!uuid(reviewerId)||!Number.isInteger(dueDays)||dueDays<1||dueDays>30||confirm!==true)throw Error('Select 1–25 compatible questions, reviewer and confirmation.');
 const scope=selectionScope(rows[0]),ids=rows.map(q=>q.id);
 if(!scope||rows.some(q=>selectionScope(q)!==scope)||new Set(ids).size!==ids.length)throw Error('Select questions from one review lane and exact batch.');
 const body={ids,reviewerId,dueDays,confirm:true};
 if(rows[0].lane==='original')Object.assign(body,{importId:rows[0].batchId,digest:rows[0].batchDigest});
 return {lane:rows[0].lane,body};
}
export function verifyAssignmentReceipt(plan,r){
 if(r?.contractId!==(plan.lane==='held'?'held-owner-assign-v1':'original-owner-assign-v1')||(plan.lane==='original'&&(r.privateOnly!==true||r.publishesToLearners!==false))||
 !Array.isArray(r.receipts)||r.receipts.length!==plan.body.ids.length||!r.receipts.every((x,i)=>x.id===plan.body.ids[i]&&Number.isSafeInteger(x.assignmentId)&&x.assignmentId>0&&sha(x.digest)&&['assigned','unchanged'].includes(x.status)))throw Error('Receipt mismatch. Reconcile in the review desk before retrying.');
 return r.receipts.length;
}
export function recallBankPage(r,after=''){
 if(r?.contractId!=='held-owner-bank-list-v1'||!Array.isArray(r.items)||r.items.length>40||!(r.next===null||recallId(r.next))||new Set(r.items.map(q=>q.id)).size!==r.items.length||r.items.some(q=>!recallId(q.id)||typeof q.subject!=='string'||typeof q.stem!=='string'||!bit(q.practice_eligible)||!bit(q.catalogued)||!flags(q)||('preview_version' in q&&q.preview_version!==null&&(!q.catalogued||!previewVersion(q)))||('media_missing' in q&&q.media_missing!==null&&!bit(q.media_missing))))throw Error('Recalled inventory could not be verified.');
 if(r.items.some((q,i)=>q.id<=(i?r.items[i-1].id:after))||r.next!==null&&r.next!==r.items.at(-1)?.id)throw Error('Invalid recalled cursor.');
 return {items:r.items.map(q=>({...q,lane:q.catalogued||q.practice_eligible?'preview':'held',origin:'recalled'})),next:r.next};
}
export function originalBankRows(r,b,{subject='',search='',state='all'}={}){
 const rows=originalList(r,b).map(q=>({...q,batchId:b.importId,batchDigest:b.digest,lane:'original',origin:'original'}));
 return rows.filter(q=>(!subject||q.subject.split(',').map(x=>x.trim()).includes(subject))&&(!search||[q.id,q.stem].some(x=>x.toLowerCase().includes(search.toLowerCase())))&&(state==='all'||(state==='held'?(!q.assignable||qualityHold(q)):state==='decisions'?isDecisionRow(q):bankState(q)===state)));
}
// Cursor is the last scanned candidate, not necessarily the last matching row.
const compareCursor=(a,b)=>a.batch<b.batch?-1:a.batch>b.batch?1:a.id<b.id?-1:a.id>b.id?1:0;
const originalCursor=c=>c&&validId(c.batch)&&validId(c.id)&&!/^UPYQ-/i.test(c.id);
export function originalBankPage(r,after=null,filters={}){
 if(r?.contractId!=='original-owner-bank-v1'||r.privateOnly!==true||r.publishesToLearners!==false||!Array.isArray(r.items)||!count(r.scanned)||r.scanned>25||r.items.length>r.scanned||!(r.next===null||(r.scanned>0&&originalCursor(r.next)&&(!after||compareCursor(r.next,after)>0)))||(r.next&&filters.batch&&r.next.batch!==filters.batch))throw Error('Original inventory could not be verified.');
 let previous=after;
 const rows=r.items.map(q=>{
   const c={batch:q.batchId,id:q.id};
   if(!originalCursor(c)||(previous&&compareCursor(c,previous)<=0)||(r.next&&compareCursor(c,r.next)>0)||(filters.batch&&q.batchId!==filters.batch)||!sha(q.batchDigest))throw Error('Invalid original cursor or scope.');
   previous=c;
   return {...originalList({contractId:'original-owner-list-v1',privateOnly:true,publishesToLearners:false,importId:q.batchId,digest:q.batchDigest,items:[q]},{importId:q.batchId,digest:q.batchDigest,total:1})[0],lane:'original',origin:'original'};
 });
 const filtered=rows.filter(q=>(!filters.state||filters.state==='all')||(filters.state==='held'?(!q.assignable||qualityHold(q)):filters.state==='decisions'?isDecisionRow(q):bankState(q)===filters.state));
 return {items:filtered,next:r.next,scanned:r.scanned};
}
export const isDecisionRow=q=>['held','original'].includes(q.lane)&&flags(q)&&q.reviewed>0&&(q.concerns>0||q.reviewed===q.assigned);
const words={all:'All states',decisions:'Completed reviews and concerns','missing-media':'Missing media registration (recalled drafts)',unassigned:'Unassigned',assigned:'With reviewers',concern:'Flagged reviews',reviewed:'All reviews submitted',held:'Held drafts',preview:'Preview / catalogue',unavailable:'Unavailable',unknown:'Not reported'};
const opt=(value,label,selected)=>'<option value="'+e(value)+'"'+(value===selected?' selected':'')+'>'+e(label)+'</option>';
const batchLabel=b=>/QUALIFIED.REVIEW/i.test(b.importId)?'Original review candidates · '+b.total:/QUALITY.HOLD/i.test(b.importId)?'Original quality hold · '+b.total:b.importId+' · '+b.total;
const rowKey=q=>q.lane+':'+(q.batchId||'')+':'+q.id;
export function detailHref(q,mode='browse'){
 const from=mode==='browse'?'':mode;
 if(q.lane==='preview')return previewVersion(q)?'/web/held-review.html?'+new URLSearchParams({preview:'1',questionVersionId:q.preview_version,...(from?{from}:{})}):null;
 const path=q.lane==='original'?originalReviewHref(q.batchId,q.id):'/web/held-review.html?'+new URLSearchParams({questionId:q.id});
 return path+'&detail=1'+(from?'&from='+from:'');
}
const tag=(q)=>words[bankState(q)]||'Unknown';
function card(q,s){
 const key=rowKey(q),scope=selectionScope(q),name=q.origin==='original'?'Medretica original':'Recalled PYQ';
 const status=bankState(q),can=!!scope&&!s.locked&&s.mode==='review',href=detailHref(q,s.mode),title=e(q.stem||'Stored draft requires repair');
 const batch=qualityHold(q)?'<span class="qb-tag qb-hold">Quality hold batch</span>':'';
 const media=q.lane==='held'&&q.media_missing===1?'<span class="qb-tag qb-hold">Media registration missing</span>':'';
 const next=q.lane==='held'&&q.media_missing===1?'Repair media in Imports':status==='concern'?'Resolve recorded concern':status==='reviewed'?'Inspect current review evidence':status==='assigned'?'Await reviewer evidence':status==='unavailable'?'Resolve identity or source':status==='preview'?(href?'Inspect current preview version':'No current Admin-preview version available'):status==='held'?'Resolve quality hold':'Assign reviewer in Review';
 const pick=s.mode==='review'?'<label class="qb-pick"><input type="checkbox" aria-label="Select '+e(q.id)+'" data-qb-pick="'+e(key)+'"'+(!can?' disabled':'')+(s.selected.has(key)?' checked':'')+'></label>':'';
 return '<article class="qb-row'+(s.mode==='review'?'':' qb-release-row')+'">'+pick+(href?'<a class="qb-rowmain qb-row-link" href="'+e(href)+'" aria-label="Open question '+e(q.id)+'"><strong class="qb-prompt">'+title+'</strong>':'<div class="qb-rowmain"><strong>'+title+'</strong>')+'<small>'+e(q.id)+' · '+e(q.subject)+' · '+name+'</small><div class="qb-tags"><span class="qb-tag qb-'+e(status)+'">'+e(tag(q))+'</span>'+batch+media+'<span class="qb-tag">'+(q.lane==='preview'?(q.preview_version?'Admin preview · '+q.reviewed+'/'+q.assigned+' completed'+(q.concerns?' · '+q.concerns+' flagged':''):'Current version unavailable'):s.mode==='release'?'Private release held':'Private review')+'</span></div><small>'+e(next)+'</small>'+(href?'</a><a class="qb-inspect" href="'+e(href)+'&amp;edit=1" aria-label="Edit '+e(q.id)+'">Edit</a>':'</div>')+'</article>';
}
function alternate(a,b){const rows=[];for(let i=0;i<Math.max(a.length,b.length);i++){if(a[i])rows.push(a[i]);if(b[i])rows.push(b[i]);}return rows}
function markup(s){
 const mode=s.mode, f=s.filters, rows=alternate(s.recalled,s.original).filter(q=>mode!=='release'||isDecisionRow(q)),visible=rows.slice(s.page*25,(s.page+1)*25),total=s.summary?.reduce((n,x)=>n+x.total,0),orig=s.batches?.reduce((n,b)=>n+b.total,0);
 const readyCount=s.batches?.filter(b=>/-QUALIFIED-REVIEW-\d+$/i.test(b.importId)).reduce((n,b)=>n+b.total,0),heldCount=s.batches?.filter(b=>/-QUALITY-HOLD-\d+$/i.test(b.importId)).reduce((n,b)=>n+b.total,0);
 let html='';
 if(mode==='browse')html+='<div class="qb-snapshot"><div><small>Recalled PYQs</small><strong>'+e(total??'—')+'</strong><small>Questions</small></div><div><small>Medretica originals</small><strong>'+e(orig??'—')+(s.batchNext?'+':'')+'</strong><small>Private draft entries'+(s.batchNext?' · partial batches':'')+'</small>'+((readyCount||heldCount)?'<small>'+e(readyCount??0)+' candidate-batch entries · '+e(heldCount??0)+' quality-held</small>':'')+'</div></div>';
 if(mode==='browse'&&s.summary?.length)html+='<details><summary>Recalled questions by subject ('+e(s.summary.length)+')</summary><div class="qb-subjects">'+s.summary.map(x=>'<button type="button" class="secondary" data-qb-subject="'+e(x.subject)+'">'+e(x.subject)+' · '+e(x.total)+'</button>').join('')+'</div></details>';
 if(mode==='browse')html+='<div class="qb-queue"><h3>Quick filters</h3><div class="qb-shortcuts"><button type="button" class="secondary" data-qb-shortcut="missing-media">Missing media registration</button><a class="secondary action-link" href="#admin-reviewers">Unassigned questions</a><a class="secondary action-link" href="#admin-question-release">Reviewer decisions</a></div></div>';
 else if(mode==='release')html+='<div class="qb-queue"><h3>Private review decisions</h3><p class="muted">Inspect reviewer evidence and edit a new version. Original and recalled private drafts cannot publish through this queue. Only completed reviews and recorded concerns. Waiting or unassigned drafts belong in Review.</p></div>';
 else html+='<div class="qb-queue"><p class="muted">Review states are non-withdrawn recorded evidence, not medical approval. Preview assignments have their own reviewed-version rules.</p></div>';
 const subjects=[...new Set([...(s.summary||[]).map(x=>x.subject),...s.original.flatMap(q=>q.subject.split(',').map(v=>v.trim())),...(f.subject?[f.subject]:[])])].sort((a,b)=>a.localeCompare(b));
 html+='<form class="qb-controls" data-qb-filter><label class="qb-search"><span class="sr-only">Search ID or preview</span><input type="search" name="search" placeholder="Search ID or preview text" maxlength="120" value="'+e(f.search)+'"></label><div class="qb-filterrow"><select name="origin" aria-label="Collection">'+opt('all','All collections',f.origin)+opt('recalled','Recalled PYQs',f.origin)+opt('original','Medretica originals',f.origin)+'</select><select name="subject" aria-label="Subject">'+opt('','All subjects',f.subject)+subjects.map(v=>opt(v,v,f.subject)).join('')+'</select><select name="state" aria-label="Review status">'+Object.entries(words).filter(([k])=>mode==='release'?['decisions','reviewed','concern'].includes(k):!['unavailable','unknown','decisions'].includes(k)).map(([k,v])=>opt(k,v,f.state)).join('')+'</select><button type="submit" class="secondary">Apply</button></div>';
 if(f.origin!=='recalled'&&s.batches?.length)html+='<label class="qb-batch">Original batch<select name="batch" aria-label="Original batch">'+opt('','All original batches',f.batch)+s.batches.map(b=>opt(b.importId,batchLabel(b),f.batch)).join('')+'</select></label>';
 html+='</form>';
 if(s.batchNext&&f.origin!=='recalled')html+='<p><button type="button" class="secondary" data-qb-more-batches>Load more original batches</button></p>';
 if(s.notice)html+='<p class="qb-notice" role="status">'+e(s.notice)+'</p>';
 if(s.errors.length)html+='<p class="qb-notice" role="alert">'+s.errors.map(e).join('<br>')+'</p>';
 if(s.loading)return html+'<p role="status">Loading the selected question scope…</p>';
 html+='<div class="qb-list-head"><div><strong>Questions</strong><small>'+e(rows.length)+' matching entries in this page set · '+e(s.recalled.length)+' recalled · '+e(s.original.length)+' original</small></div><div class="qb-list-actions">'+(mode==='browse'?'<button type="button" class="secondary" data-qb-practice>Admin preview practice by subject</button>':'')+(mode==='review'?'<button class="secondary" type="button" data-qb-select-visible>Select visible</button>':'')+'<button class="secondary" type="button" data-qb-refresh>Refresh</button></div></div>';
 html+='<div class="qb-list">'+(visible.length?visible.map(q=>card(q,s)).join(''):'<p class="muted qb-empty">No matches in this page set. Check more pages if available, or change a filter.</p>')+'</div>';
 html+='<div class="qb-pages"><span>'+e(visible.length?'Showing '+(s.page*25+1)+'–'+(s.page*25+visible.length):'No rows')+'</span><div>'+(s.page?'<button class="secondary" data-qb-prev>Previous</button>':'')+(rows.length>(s.page+1)*25?'<button class="secondary" data-qb-next>Next</button>':'')+'</div></div>';
 if(s.previous.length||s.recallNext||s.originalNext)html+='<div class="qb-pages"><span>Inventory pages · not a total count</span><div>'+(s.previous.length?'<button class="secondary" data-qb-page-back>Previous inventory page</button>':'')+(!s.pageFailed&&(s.recallNext||s.originalNext)&&rows.length<=(s.page+1)*25?'<button class="secondary" data-qb-page-more>More questions →</button>':'')+'</div></div>';
 html+='<p class="muted qb-small">Search covers IDs and current preview text across both collections. Original review status is filtered within each scanned page; continue until no further page is offered. Counts above are not global search totals.</p>';
 if(s.selected.size)html+='<div class="qb-selectbar"><strong>'+s.selected.size+' selected</strong><button type="button" class="secondary" data-qb-clear>Clear</button><button type="button" data-qb-assign class="primary">Assign reviewer</button></div>';
 return html;
}
export function mountQuestionBank({root,owner,mode='browse'}){
 const s={mode,filters:{origin: new URLSearchParams(location.search).get('questionCategory')==='original'?'original':'all',subject:'',search:'',state:mode==='release'?'decisions':mode==='review'?'unassigned':'all',batch:''},summary:null,batches:null,batchNext:null,recalled:[],original:[],selected:new Map(),page:0,recallAfter:'',recallNext:null,originalAfter:null,originalNext:null,previous:[],loading:true,locked:false,errors:[],notice:''};
 let live=true,generation=0;const render=()=>{if(live){root.innerHTML=markup(s);if(s.loading||s.locked)for(const control of root.querySelectorAll('[data-qb-filter] input,[data-qb-filter] select,[data-qb-filter] button'))control.disabled=true;}};
 async function metadata(force=false,token=generation){
  if(force||s.summary===null)try{const r=await owner.questionBankSummary();if(r.contractId!=='held-owner-bank-summary-v1'||!Array.isArray(r.subjects)||r.subjects.some(q=>typeof q.subject!=='string'||!count(q.total)))throw Error();if(!live||generation!==token)return;s.summary=r.subjects;}catch{if(live&&generation===token)s.errors.push('Recalled summary not available.');}
  if(force||s.batches===null)try{const r=originalBatchPage(await owner.originalReviewBatches());if(!live||generation!==token)return;s.batches=r.items;s.batchNext=r.next;}catch{if(live&&generation===token)s.errors.push('Original batch inventory not available.');}
 }
 async function load({force=false,after='',originalAfter=null,page=0,preserve=false}={}){
  if(s.locked)return;
  const token=++generation;if(force){s.summary=null;s.batches=null;s.batchNext=null;}s.selected.clear();s.page=0;s.loading=true;s.errors=[];s.notice='';if(!preserve)s.previous=[];s.recallAfter=after;s.recallNext=null;s.pageFailed=false;s.originalAfter=originalAfter;s.originalNext=null;s.original=[];s.recalled=[];render();
  await metadata(force,token);if(!live||generation!==token)return;
  const f={...s.filters};
  if(f.origin!=='original'&&after!==null)try{const r=recallBankPage(await owner.questionBankRecalled({after,subject:f.subject,search:f.search,state:f.state}),after);if(!live||generation!==token)return;s.recalled=r.items;s.recallNext=r.next;}catch{if(live&&generation===token){s.pageFailed=true;s.errors.push('Recalled questions could not be verified. Refresh before continuing.');}}
  if(originalAfter!==false&&f.state!=='missing-media'&&f.origin!=='recalled')try{
   const r=originalBankPage(await owner.originalReviewBank({afterBatch:originalAfter?.batch,afterId:originalAfter?.id,importId:f.batch,subject:f.subject,search:f.search}),originalAfter,f);
   if(!live||generation!==token)return;s.original=r.items;s.originalNext=r.next;
  }catch{if(live&&generation===token){s.pageFailed=true;s.errors.push('Original question page could not be verified. Refresh before continuing.');}}
  if(!live||generation!==token)return;
  const available=[...s.recalled,...s.original].filter(q=>mode!=='release'||isDecisionRow(q)).length;
  s.page=Math.max(0,Math.min(page,Math.ceil(available/25)-1));
  s.loading=false;render();
 }
 function picked(input){
  if(mode!=='review'||s.loading||s.locked)return;
  const q=[...s.recalled,...s.original].find(x=>rowKey(x)===input.dataset.qbPick);if(!q)return;
  if(input.checked){const first=s.selected.values().next().value; if(!selectionScope(q)||s.selected.size>=25||(first&&selectionScope(first)!==selectionScope(q))){s.notice='Select up to 25 questions from one compatible review lane and exact batch.';render();return;}s.selected.set(rowKey(q),q);}
  else s.selected.delete(rowKey(q));render();
 }
 async function dialog(){
  if(mode!=='review'||s.locked||s.loading||!s.selected.size)return;
  const selected=[...s.selected.values()], token=generation; s.locked=true;render();
  let reviewers;
  try{const r=await owner.heldReviewers();if(r.contractId!=='held-owner-reviewers-v1'||!Array.isArray(r.items))throw Error();reviewers=r.items.filter(x=>uuid(x.id)&&typeof x.name==='string');}
  catch{if(live){s.locked=false;s.notice='Reviewer roster could not be verified. No assignment sent.';render();}return;}
  if(!live||generation!==token)return;
  const d=document.createElement('dialog');d.className='qb-drawer';d.innerHTML='<form data-qb-assignment><div class="qb-drawerhead"><h2>Assign reviewer</h2><button type="button" class="secondary" data-qb-close>Close</button></div><p>'+selected.length+' exact selected question(s) · '+e(selected[0].lane==='held'?'Recalled private drafts':selected[0].batchId)+'</p><label>Reviewer<select name="who" aria-label="Reviewer" required>'+opt('','Choose reviewer','')+reviewers.map(x=>opt(x.id,x.name,'')).join('')+'</select></label><label>Deadline (days)<input name="days" aria-label="Deadline (days)" type="number" min="1" max="30" value="7" required></label><details><summary>Selected question IDs</summary><p>'+selected.map(x=>e(x.id)).join('<br>')+'</p></details><label class="qb-consent"><input name="confirm" type="checkbox" required> I authorize private review of these selected drafts only.</label><button class="primary" type="submit">Assign selected drafts</button><p role="status" data-qb-result></p></form>';
  root.append(d);let busy=false,ambiguous=false,done=false;
  d.addEventListener('cancel',ev=>{if(busy)ev.preventDefault()});
  d.querySelector('[data-qb-close]').onclick=()=>{if(!busy)d.close()};
  d.addEventListener('close',()=>{d.remove();if(!live)return;s.locked=false;if(ambiguous){s.selected.clear();s.notice='Assignment outcome requires reconciliation. Open the exact private review record before any retry.';}render();if(done)void load({after:s.recallAfter,originalAfter:s.originalAfter,preserve:true});});
  d.querySelector('form').onsubmit=async ev=>{ev.preventDefault();if(busy||done||ambiguous||!live||generation!==token)return;const fields=ev.target.elements, result=d.querySelector('[data-qb-result]');let plan;
   try{plan=assignmentPlan(selected,fields.who.value,Number(fields.days.value),fields.confirm.checked);}catch(err){result.textContent=err.message;return;}
   busy=true;for(const c of ev.target.querySelectorAll('button,input,select'))c.disabled=true;
   try{const r=await (plan.lane==='held'?owner.questionBankAssignHeld(plan.body):owner.questionBankAssignOriginal(plan.body));const n=verifyAssignmentReceipt(plan,r);done=true;s.selected.clear();result.textContent=n+' private review receipt(s) verified. Nothing published.';}
   catch(err){ambiguous=true;result.textContent='Stopped. Reconcile the exact selected IDs before retrying. '+String(err?.code||err?.message||'Request failed');}
   finally{busy=false;d.querySelector('[data-qb-close]').disabled=false;}
  };d.showModal();
 }
 const click=ev=>{const b=ev.target.closest('button');if(!b||s.locked)return; if(b.hasAttribute('data-qb-subject')&&mode==='browse'){s.filters={origin:'recalled',subject:b.dataset.qbSubject,search:'',state:'all',batch:''};void load();}else if(b.hasAttribute('data-qb-shortcut')&&mode==='browse'){s.filters={origin:'recalled',subject:'',search:'',state:'missing-media',batch:''};void load();}else if(b.hasAttribute('data-qb-refresh'))void load({force:true});else if(b.hasAttribute('data-qb-select-visible')){
  if(mode!=='review'||s.loading)return;const visible=alternate(s.recalled,s.original).slice(s.page*25,(s.page+1)*25).filter(q=>selectionScope(q));
  const scope=s.selected.size?selectionScope(s.selected.values().next().value):null,scopes=new Set(visible.map(selectionScope));
  if(!scope&&scopes.size!==1){s.notice='Filter to one review lane and exact original batch before selecting visible questions.';render();return;}
  const chosen=scope||scopes.values().next().value;
  for(const q of visible)if(selectionScope(q)===chosen&&s.selected.size<25)s.selected.set(rowKey(q),q);
  s.notice='Selected compatible entries on this visible page only.';render();
 }else if(b.hasAttribute('data-qb-clear')){s.selected.clear();render()}else if(b.hasAttribute('data-qb-assign'))void dialog();else if(b.hasAttribute('data-qb-prev')){s.page=Math.max(0,s.page-1);s.selected.clear();render()}else if(b.hasAttribute('data-qb-next')){s.page++;s.selected.clear();render()}else if(b.hasAttribute('data-qb-page-more')&&!s.loading&&!s.pageFailed&&(s.recallNext||s.originalNext)){s.previous.push({after:s.recallAfter,originalAfter:s.originalAfter});void load({after:s.recallNext,originalAfter:s.originalNext||false,preserve:true})}else if(b.hasAttribute('data-qb-page-back')&&!s.loading&&s.previous.length){void load({...s.previous.pop(),preserve:true})}else if(b.hasAttribute('data-qb-more-batches')&&s.batchNext&&!s.loading){const after=s.batchNext,token=++generation; s.loading=true;s.selected.clear();render();owner.originalReviewBatches(after).then(r=>{if(!live||generation!==token)return;const p=originalBatchPage(r);if(p.next===after||p.items.some(b=>s.batches.some(x=>x.importId===b.importId)))throw Error();s.batches.push(...p.items);s.batchNext=p.next;s.loading=false;void load();}).catch(()=>{if(live&&generation===token){s.loading=false;s.errors.push('Batch pagination not verified. Refresh.');render();}})}};
 const change=ev=>{if(ev.target.matches('[data-qb-pick]'))picked(ev.target)};
 const submit=ev=>{if(!ev.target.matches('[data-qb-filter]'))return;ev.preventDefault();if(s.locked)return;const f=new FormData(ev.target);if(mode==='release'&&!['decisions','reviewed','concern'].includes(String(f.get('state'))))return;s.filters={origin:String(f.get('state'))==='missing-media'?'recalled':String(f.get('origin')||'all'),subject:String(f.get('subject')||''),search:String(f.get('search')||'').trim(),state:String(f.get('state')||'all'),batch:String(f.get('batch')||'')};void load()};
 const refreshDetail=()=>void load({after:s.recallAfter,originalAfter:s.originalAfter,page:s.page,preserve:true});
 root.addEventListener('qb-updated',refreshDetail);
 root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('submit',submit);void load();
 return()=>{live=false;generation++;root.removeEventListener('qb-updated',refreshDetail);root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('submit',submit);root.replaceChildren()};
}

export function mountQuestionImportHistory({root,owner}) {
 let live=true;root.innerHTML='<p class="muted">Loading stored private batches…</p>';
 Promise.allSettled([owner.originalReviewBatches(),owner.questionBankSummary()]).then(([b,r])=>{
  if(!live)return;
  let html='<h3>Stored private imports</h3>';
  try{if(r.status!=='fulfilled'||r.value.contractId!=='held-owner-bank-summary-v1'||!Array.isArray(r.value.subjects)||r.value.subjects.some(x=>!count(x.total)))throw Error();html+='<p><strong>'+e(r.value.subjects.reduce((n,x)=>n+x.total,0))+'</strong> recalled draft identities. This is inventory, not a historical batch receipt.</p>';}catch{html+='<p class="muted">Recalled inventory count unavailable.</p>';}
  try{if(b.status!=='fulfilled')throw Error();const {items,next}=originalBatchPage(b.value);html+='<div class="qb-list">'+items.map(x=>'<article class="qb-import-row"><div><strong>'+e(batchLabel(x))+'</strong><small>Private draft entries</small><details><summary>Batch reference</summary>'+e(x.importId)+'</details></div><a class="secondary action-link" href="'+e(originalReviewHref(x.importId))+'">Review batch</a></article>').join('')+'</div>'+(next?'<p class="muted">Additional batches available in Browse.</p>':'');}catch{html+='<p class="muted">Original draft batch history unavailable.</p>';}
  html+='<p class="qb-small">Download exact receipts from the intake form. A stored draft is not necessarily eligible for publication or practice.</p>';
  root.innerHTML=html;
 });
 return()=>{live=false;root.replaceChildren()};
}


// The original private lane has no version-aware release history yet. Never turn review into release.
export function mountReleaseHistory({root,owner}){
 let live=true,cursor=null,busy=false;
 async function load(after=null){
  if(busy)return;busy=true;root.innerHTML='<h3>Released and undone · recalled catalogue</h3><p role="status">Loading exact release events…</p>';
  try{
   const r=await owner.recalledReleaseHistory(after);if(!live)return;
   if(r?.contractId!=='recalled-release-history-v1'||!Array.isArray(r.items)||r.items.length>40||
     !(r.next===null||Number.isSafeInteger(r.next)&&r.next===r.items.at(-1)?.id)||
     r.items.some((x,i)=>!Number.isSafeInteger(x.id)||x.id<1||(i>0&&x.id>=r.items[i-1].id)||(after!==null&&x.id>=after)||!/^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/.test(x.questionVersionId)||!['released','undone'].includes(x.action)||typeof x.at!=='string'||typeof x.currentStatus!=='string'))throw Error();
   cursor=r.next;
   root.innerHTML='<h3>Released and undone · recalled catalogue</h3><p class="muted">Historical release events, not a count of unique questions. Current status is shown separately. The existing ten-minute undo is above.</p><div class="qb-list">'+(r.items.length?r.items.map(x=>'<article class="qb-row qb-release-row"><div class="qb-rowmain"><strong>'+e(x.questionVersionId)+'</strong><small>'+e(x.at)+'</small><div class="qb-tags"><span class="qb-tag">'+e(x.action)+'</span><span class="qb-tag">Current: '+e(x.currentStatus)+'</span></div></div></article>').join(''):'<p class="qb-empty">No recalled release events on this page.</p>')+'</div><div class="qb-pages"><button type="button" class="secondary" data-release-first>Refresh history</button>'+(cursor!==null?'<button type="button" class="secondary" data-release-more>Older events</button>':'')+'</div>';
  }catch{if(live)root.innerHTML='<h3>Release history</h3><p role="alert">Unable to verify release history.</p><button type="button" class="secondary" data-release-first>Retry read</button>';}
  finally{busy=false;}
 }
 const click=ev=>{if(ev.target.closest('[data-release-first]'))void load();else if(ev.target.closest('[data-release-more]')&&cursor!==null)void load(cursor);};
 root.addEventListener('click',click);void load();return()=>{live=false;root.removeEventListener('click',click);root.replaceChildren();};
}
