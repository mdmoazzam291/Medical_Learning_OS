// Owner-only presentation over the existing private review contracts. No writes.
const e=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(v);
const sha=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const contract=(v,id)=>v?.contractId===id&&v.privateOnly===true&&v.publishesToLearners===false&&Array.isArray(v.items);
const states={all:'All assignment states',unassigned:'Not assigned',assigned:'With reviewers',unavailable:'Unavailable',awaiting:'Awaiting review evidence',reviewed:'Review evidence recorded',concerns:'Concern recorded'};
const PAGE=25;
const progressKnown=q=>[q.answered,q.reviewed,q.concerns].every(count)&&q.concerns<=q.reviewed&&q.reviewed<=q.answered&&q.answered<=q.assigned;
const progressFieldsPresent=q=>['answered','reviewed','concerns'].some(k=>k in q);
const memberships=q=>q.subject.split(',').map(s=>s.trim()).filter(Boolean);
export function originalBatchPage(r){
 if(!contract(r,'original-owner-batches-v1')||!(r.next===null||validId(r.next))||r.items.some(b=>!validId(b.importId)||!sha(b.digest)||!count(b.total)||!b.total))throw Error('Unverified batch response');
 return {items:r.items,next:r.next};
}
export function originalList(r,b){
 if(!contract(r,'original-owner-list-v1')||r.importId!==b.importId||r.digest!==b.digest||r.items.length!==b.total||
    new Set(r.items.map(x=>x.id)).size!==r.items.length||r.items.some(q=>!validId(q.id)||typeof q.subject!=='string'||!q.subject||typeof q.stem!=='string'||!count(q.assigned)||typeof q.assignable!=='boolean'||(progressFieldsPresent(q)&&!progressKnown(q))))throw Error('Unverified or changed draft batch; reload the inventory');
 return r.items;
}
export function originalDraftRows(rows,{subject='',search='',state='all'}={}){
 const needle=search.trim().toLowerCase();
 return rows.filter(q=>(!subject||memberships(q).includes(subject))&&(!needle||[q.id,q.stem].some(v=>v.toLowerCase().includes(needle)))&&
   (state==='all'||(state==='unavailable'?!q.assignable:state==='assigned'?q.assignable&&q.assigned>0:state==='unassigned'?q.assignable&&!q.assigned:state==='reviewed'?progressKnown(q)&&q.reviewed>0:state==='awaiting'?progressKnown(q)&&q.assigned>q.reviewed:state==='concerns'?progressKnown(q)&&q.concerns>0:false)));
}
export function originalReviewHref(importId,questionId){
 return '/web/held-review.html?'+new URLSearchParams({original:'1',importId,...(questionId?{questionId}:{})});
}
const option=(val,label,current)=>'<option value="'+e(val)+'"'+(val===current?' selected':'')+'>'+e(label)+'</option>';
function card(q,batchId){
 const status=!q.assignable?'Unavailable':q.assigned?q.assigned+' active assignment'+(q.assigned===1?'':'s'):'Not assigned';
 const link=q.assignable?'<a class="secondary action-link" href="'+e(originalReviewHref(batchId,q.id))+'">Inspect or assign →</a>':'<span class="muted">Resolve identity or source before assignment</span>';
 const progress=progressKnown(q)?'<small>'+e(q.answered)+' answered · '+e(q.reviewed)+' review evidence record(s) · '+e(q.concerns)+' concern(s)</small>':'<small>Review progress not reported by service</small>';
 return '<article class="oq-question"><div><strong>'+e(q.id)+'</strong><span class="oq-status">'+e(status)+'</span></div><small>'+e(q.subject)+'</small><p>'+e(q.stem)+'</p>'+progress+'<div>'+link+'</div></article>';
}
export function originalWorkspaceMarkup(s){
 let out='<div class="section-heading"><div><h4>Medretica Original QBank</h4><p class="muted">First-party private draft entries. Assignment availability is not approval, and review never enables practice or publishes.</p></div><button type="button" class="secondary" data-oq-refresh>Refresh</button></div>';
 if(s.error)return out+'<p role="alert">'+e(s.error)+'</p>';
 if(!s.batches)return out+'<p role="status" class="muted">Loading private batches…</p>';
 if(!s.batches.length)return out+'<p>No original draft batches reported by the private review service.</p>';
 const total=s.batches.reduce((n,b)=>n+b.total,0);
 out+='<div class="oq-metrics"><article><small>Private draft entries</small><strong>'+e(total)+'</strong></article><article><small>Draft batches</small><strong>'+e(s.batches.length)+'</strong></article><article><small>Release status</small><strong>Private only</strong></article></div>';
 out+='<p class="muted">Counts are draft entries in the current inventory, not unique clinically approved questions. Select one batch to browse.</p><label class="oq-field">Original draft batch<select data-oq-batch aria-label="Original draft batch">'+option('','Choose a batch',s.batchId)+s.batches.map(b=>option(b.importId,b.importId+' · '+b.total+' draft entries',s.batchId)).join('')+'</select></label>';
 if(!s.batchId)return out;
 out+='<a class="primary action-link" href="'+e(originalReviewHref(s.batchId))+'">Review desk · assign selected drafts →</a>';
 if(!s.rows)return out+'<p role="status" class="muted">Loading selected batch…</p>';
 const rows=originalDraftRows(s.rows,s.filters), f=s.filters||{}, subjects=[...new Set(s.rows.flatMap(memberships))].sort((a,b)=>a.localeCompare(b));
 const start=s.page*PAGE, end=Math.min(start+PAGE,rows.length);
 const assigned=s.rows.filter(q=>q.assignable&&q.assigned>0).length, unavailable=s.rows.filter(q=>!q.assignable).length;
 out+='<div class="oq-metrics"><article><small>Not assigned</small><strong>'+e(s.rows.length-assigned-unavailable)+'</strong></article><article><small>With reviewers</small><strong>'+e(assigned)+'</strong></article><article><small>Unavailable</small><strong>'+e(unavailable)+'</strong></article></div>';
 const known=s.rows.every(progressKnown);
 if(known){const reviewCount=s.rows.filter(q=>q.reviewed>0).length, concerns=s.rows.filter(q=>q.concerns>0).length, waiting=s.rows.filter(q=>q.assigned>q.reviewed).length;
  out+='<div class="oq-metrics"><article><small>Awaiting review evidence</small><strong>'+e(waiting)+'</strong></article><article><small>Review evidence recorded</small><strong>'+e(reviewCount)+'</strong></article><article><small>Concern recorded</small><strong>'+e(concerns)+'</strong></article></div><p class="muted">These question-entry counts can overlap. Counts include non-withdrawn assignments and do not indicate reviewer authority or medical approval.</p>';
 }else out+='<p class="muted">Review evidence totals not reported by this service version.</p>';
 out+='<form data-oq-filter class="oq-filters"><label class="oq-field">Subject<select name="subject" aria-label="Subject">'+option('','All subjects',f.subject||'')+subjects.map(v=>option(v,v,f.subject)).join('')+'</select></label><label class="oq-field">Assignment state<select name="state" aria-label="Assignment state">'+Object.entries(states).filter(([v])=>known||!['awaiting','reviewed','concerns'].includes(v)).map(([v,label])=>option(v,label,f.state||'all')).join('')+'</select></label><label class="oq-field">Search question ID or preview text<input name="search" type="search" value="'+e(f.search||'')+'"></label><button class="secondary" type="submit">Apply filters</button></form>';
 out+='<p role="status" class="muted">'+(rows.length?e(start+1)+'–'+e(end)+' of '+e(rows.length):'No entries match these filters')+' · '+e(s.rows.length)+' draft entries in batch. Search covers the preview, not the full question.</p><div class="oq-list">'+rows.slice(start,end).map(q=>card(q,s.batchId)).join('')+'</div>';
 if(s.page||end<rows.length)out+='<div class="oq-pages"><button class="secondary" type="button" data-oq-prev'+(s.page?'':' disabled')+'>Previous</button><button class="secondary" type="button" data-oq-next'+(end<rows.length?'':' disabled')+'>Next</button></div>';
 return out;
}
export function mountOriginalQuestionWorkspace({root,loadBatches,loadList}){
 let s={batches:null,batchId:'',rows:null,filters:{},page:0,error:''}, generation=0, live=true;
 const render=()=>{if(live)root.innerHTML=originalWorkspaceMarkup(s);};
 const reset=()=>{s.filters={};s.page=0;s.rows=null;s.error='';};
 async function refresh(){
  const token=++generation; s={...s,batches:null,batchId:''};reset();render();
  try{
   let after='',all=[],seen=new Set(),cursors=new Set();
   for(let page=0;;page++){
    if(page>=100)throw Error('Batch inventory exceeds review scan limit');
    const p=originalBatchPage(await loadBatches(after));
    if(!live||generation!==token)return;
    for(const b of p.items){if(seen.has(b.importId))throw Error('Duplicate batch response');seen.add(b.importId);all.push(b);}
    if(!p.next)break;
    if(cursors.has(p.next)||p.next<=after)throw Error('Batch cursor did not advance');cursors.add(p.next);after=p.next;
   }
   s.batches=all;render();
  }catch(err){if(live&&generation===token){s.error='Could not verify original inventory. Refresh to retry.';render();}}
 }
 async function selectBatch(id){
  const token=++generation,b=s.batches?.find(x=>x.importId===id);s.batchId=b?id:'';reset();render();if(!b)return;
  try{const result=originalList(await loadList(id),b);if(live&&generation===token){s.rows=result;render();}}
  catch(err){if(live&&generation===token){s.error='Could not verify selected batch. Refresh the inventory before assigning.';render();}}
 }
 const click=ev=>{const target=ev.target.closest('button');if(!target)return;
  if(target.hasAttribute('data-oq-refresh')){void refresh();return;}
  if(!s.rows)return;
  if(target.hasAttribute('data-oq-prev')&&s.page){s.page--;render();}
  if(target.hasAttribute('data-oq-next')&&(s.page+1)*PAGE<originalDraftRows(s.rows,s.filters).length){s.page++;render();}
 };
 const change=ev=>{if(ev.target.matches('[data-oq-batch]'))void selectBatch(ev.target.value);};
 const submit=ev=>{if(!ev.target.matches('[data-oq-filter]'))return;ev.preventDefault();if(!s.rows)return;const form=new FormData(ev.target);s.filters={subject:String(form.get('subject')||''),state:String(form.get('state')||'all'),search:String(form.get('search')||'')};s.page=0;render();};
 root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('submit',submit);void refresh();
 return()=>{live=false;generation++;root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('submit',submit);root.replaceChildren();};
}
