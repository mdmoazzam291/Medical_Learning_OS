import {mountOwnerImageComparison,canOwnerCheckPreview} from '/web/owner-image-comparison.js';
import {mountPrivateQuestionEditor} from '/web/private-question-editor.js';
import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import {createCloudOwner} from '/src/adapters/cloud-owner.js';
import { createCloudReview } from '/src/adapters/cloud-review.js';
import { cloudConfig } from '/web/cloud-config.js';
import { snapshotAssignAllRun, assignAllChunkBody, assertAssignAllReceipt } from '/web/held-assign-all-run.js';
// The standalone page remains available for assigned reviewers and legacy deep links.
export function mountQuestionDetail(host,query){
const auth=createSupabaseAuth({...cloudConfig});
const base=(cloudConfig.apiUrl||cloudConfig.projectUrl).replace(/\/$/,'')+'/functions/v1/';
const root=host.querySelector('#review-root'), status=host.querySelector('#status');

const reviewer=query.get('reviewer')==='1', original=query.get('original')==='1', preview=query.get('preview')==='1'&&!reviewer;
const prefix=reviewer?(original?'study-api/reviewer/original/':'study-api/reviewer/held/'):(original?'owner-api/nmc-preview/original-review/':'owner-api/nmc-preview/held-review/');
if(host!==document)host.querySelector('h1').textContent=original?'Medretica Original':'Recalled PYQ';
if(!reviewer&&!original){host.querySelector('#back').href='/web/admin.html#admin-questions';host.querySelector('#back').textContent='← Question Bank';}
if(original){if(!reviewer)host.querySelector('#back').href='/web/admin.html?questionCategory=original#admin-questions';if(host===document)host.querySelector('h1').textContent='Original Question Bank · private review';host.querySelector('#back').textContent=reviewer?'Review Desk':'← Question Bank';const intro=host.querySelector('[data-intro],main > p');if(intro)intro.textContent='First-party draft questions. Proposed keys and explanations remain unverified. Review evidence never publishes or enables practice.';}
if(!reviewer&&query.get('from')==='review'){host.querySelector('#back').href='/web/admin.html#admin-reviewers';host.querySelector('#back').textContent='← Review';}
if(!reviewer&&query.get('from')==='release'){host.querySelector('#back').href='/web/admin.html#admin-question-release';host.querySelector('#back').textContent='← Release Desk';}
const el=(tag,text=null)=>{const e=document.createElement(tag);if(text!==null)e.textContent=text;return e;};
const report=(e)=>{status.textContent='Stopped. '+String(e?.message||'Request failed')+'. Reconcile before repeating a write.';};
const params=(values)=>{const p=new URLSearchParams(Object.entries(values).filter(([,v])=>v!==null&&v!==''&&v!==undefined));return p.size?'?'+p:'';};
async function request(path,{body=null,binary=false}={}){
  const session=await auth.getSession();if(!session?.accessToken)throw Error('Sign in required');
  const response=await fetch(base+prefix+path,{method:body===null?'GET':'POST',cache:'no-store',redirect:'error',headers:{apikey:cloudConfig.publishableKey,Authorization:'Bearer '+session.accessToken,...(body===null?{}:{'Content-Type':'application/json'})},body:body===null?undefined:JSON.stringify(body)});
  if(!response.ok){let error;try{error=(await response.json()).error;}catch{}throw Error('HTTP '+response.status+' '+(error||'Request failed'));}
  return binary?response.blob():response.json();
}
async function editorRequest(path,{body=null}={}){
  if(reviewer)throw Error('Admin access required');
  const session=await auth.getSession();if(!session?.accessToken)throw Error('Sign in required');
  const res=await fetch(base+'owner-api/nmc-preview/question-editor'+path,{method:body===null?'GET':'POST',cache:'no-store',redirect:'error',headers:{apikey:cloudConfig.publishableKey,Authorization:'Bearer '+session.accessToken,...(body===null?{}:{'Content-Type':'application/json'})},body:body===null?undefined:JSON.stringify(body)});
  const payload=await res.json();if(!res.ok)throw Error('HTTP '+res.status+' '+(payload.error||'Editor unavailable'));return payload;
}
async function ownerImage(path){
 const session=await auth.getSession();if(!session?.accessToken)throw Error('Sign in required');
 const res=await fetch(base+'owner-api/nmc-preview/'+path,{cache:'no-store',redirect:'error',headers:{apikey:cloudConfig.publishableKey,Authorization:'Bearer '+session.accessToken}});
 if(!res.ok||!/^image\/(jpeg|png|webp|gif)$/.test(res.headers.get('content-type')||''))throw Error('Image unavailable');
 return res.blob();
}
async function ownerMediaJson(path,body=undefined){
 const session=await auth.getSession();if(!session?.accessToken)throw Error('Sign in required');
 const r=await fetch(base+'owner-api/nmc-preview/question-media/'+path,{method:body===undefined?'GET':'POST',cache:'no-store',redirect:'error',headers:{apikey:cloudConfig.publishableKey,Authorization:'Bearer '+session.accessToken,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok)throw Error('Private image proposal unavailable');return r.json();
}
function ownerMediaSlots(root,slots,makePath,context){
 for(const i of slots){
  if(!Number.isInteger(i.position)||i.position<0||i.position>5||!['prompt','explanation'].includes(i.role)){root.append(el('p','Registered '+(i.role==='explanation'?'explanation':'question')+' image '+(Number.isInteger(i.position)?i.position+1:'')+' unavailable in the protected current-version route. Keep on hold.'));continue;}
  const identity={lane:context.lane,questionId:context.questionId,versionRef:context.versionRef,role:i.role,position:i.position};
  const api={list:x=>ownerMediaJson('list'+params(x)),stage:x=>ownerMediaJson('stage',x),decision:x=>ownerMediaJson('decision',x),bytes:(candidateId,side)=>ownerImage('question-media/bytes'+params({candidateId,side}))};
  void mountOwnerImageComparison(root,{title:(i.role==='prompt'?'Question':'Explanation')+' image '+(i.position+1),load:()=>ownerImage(makePath(i)),privateProposal:{api,identity,assignments:context.assignments||[]}});
 }
}
function decisions(container,d,scope){
 const panel=el('details'),box=el('div');
 panel.append(el('summary','Owner decision · private text only'),box);container.append(panel);
 const matches=r=>r.contractId==='private-owner-decision-v1'&&r.privateOnly===true&&r.publishesToLearners===false&&
   r.questionId===scope.questionId&&r.lane===scope.lane&&r.importId===scope.importId&&r.digest===d.currentDigest&&r.version===d.revision;
 async function load(){
  box.replaceChildren(el('p','Checking this version…'));
  try{
   const r=await editorRequest('/decision'+params(scope));
   if(!matches(r))throw Error();
   box.replaceChildren(details('Version '+r.version+' · '+r.digest),details('Inspection does not resolve corrections or grant clinical, rights or release approval.'));
   const history=el('details');
   history.append(el('summary',r.more?'Latest 10 receipts':'Receipts ('+r.history.length+')'));
   for(const a of r.history)history.append(details('#'+a.id+' · '+a.recorded_at+' · '+a.actor+' · '+a.event+' '+a.category+' '+a.reason));
   const last=r.history[0];
   box.append(details(last?'Last action · '+last.event+' '+last.category+' '+last.reason:'No recorded action'),history);
   const action=select([['','Choose action'],...(r.canInspect?[['inspect','Record private inspection']]:[]),['correct','Request correction'],...(last&&last.event!=='withdraw'?[['withdraw','Withdraw latest action']]:[])]);
   const category=select(['key','explanation','stimulus','evidence','wording'].map(v=>[v,v]));
   const reason=el('textarea');reason.maxLength=1200;
   const group=label('Correction type',category),note=label('Reason',reason);
   const sync=()=>{group.hidden=action.value!=='correct';note.hidden=!['correct','withdraw'].includes(action.value);};
   action.addEventListener('change',sync);sync();
   if(!r.canInspect)box.append(details('Image inspection remains on hold.'));
   box.append(label('Decision',action),group,note,button('Record decision',async()=>{
    const event=action.value;
    if(!event||(event!=='inspect'&&!reason.value.trim()))throw Error('Choose an action and enter the required reason');
    const body={...scope,digest:r.digest,version:r.version,sourceDigest:r.sourceDigest,previous:r.previous,operationId:crypto.randomUUID(),
      event,category:event==='correct'?category.value:'',reason:event==='inspect'?'':reason.value.trim()};
    try{
     const saved=await editorRequest('/decision',{body});
     if(!matches(saved)||!saved.id)throw Error();
     status.textContent='Private receipt #'+saved.id;await load();
    }catch{box.replaceChildren(details('Save unconfirmed. Check receipts before trying again.'),button('Check receipts',load));}
   }));
  }catch{box.replaceChildren(details('Decision unavailable. Check owner access, version and storage.'),button('Check again',load));}
 }
 panel.addEventListener('toggle',()=>{if(panel.open&&!box.childElementCount)void load();});
}
function accessControl(row,a,d,importId,refresh){
 const close=!a.withdrawn;
 if(close&&!a.accessHead)return;
 if(!close&&(a.historical||a.answer||a.answered_at||a.verdict||d.practiceEligible||d.catalogued||
    d.document.questionImages?.length||d.document.explanationImages?.length))return;
 const action=close?'close':'restore',panel=el('details'),reason=field('text'),confirm=field('checkbox');
 reason.maxLength=400;
 panel.append(el('summary',close?'Withdraw restored access':'Restore same reviewer'),
   details(close?'This removes access and preserves all receipts.':'Previously seen. Keeps the original due date and assignment. Other reviewers keep access.'),
   label('Reason',reason),label('Confirm for '+a.reviewer,confirm),
   button(close?'Withdraw restored access':'Restore assignment',async()=>{
    if(!confirm.checked||!reason.value.trim())throw Error('Enter a reason and confirm this reviewer');
    const body={lane:original?'original':'held',questionId:d.id,importId,assignmentId:a.id,reviewerId:a.reviewer_id,
     previous:a.accessHead,digest:a.digest,action,reason:reason.value.trim(),confirm:true};
    try{
     const r=await editorRequest('/access',{body});
     if(r.contractId!=='private-review-access-v1'||r.assignmentId!==a.id||r.lane!==body.lane||r.action!==action||!(r.accessHead>a.accessHead))throw Error();
     status.textContent='Access receipt #'+r.accessHead;
     await refresh();
    }catch{panel.replaceChildren(el('summary','Access change unconfirmed'),button('Check current access',refresh));}
   }));
 row.append(panel);
}
function transfer(row,a,d,importId,refresh){
 accessControl(row,a,d,importId,refresh);
 if(a.accessHead)return;
 if(a.historical||a.withdrawn||a.answer||a.answered_at||a.verdict)return;
 const panel=el('details'),body=el('div');row.append(panel);
 panel.append(el('summary','Transfer unanswered assignment'),body);
 panel.addEventListener('toggle',async()=>{
  if(!panel.open||body.childElementCount)return;
  body.append(details('Checking reviewers…'));
  try{
   const list=await request('reviewers');
   if(list.contractId!=='held-owner-reviewers-v1')throw Error();
   const who=select([['','Select another reviewer'],...list.items.filter(x=>x.id!==a.reviewer_id).map(x=>[x.id,x.name+' · '+x.id.slice(-6)])]);
   const reason=field('text'),confirm=field('checkbox');reason.maxLength=400;
   body.replaceChildren(label('Replacement',who),label('Reason',reason),
    label('Remove current access and assign this version for 7 days. Returning access requires separate owner action.',confirm),
    button('Confirm transfer',async()=>{
     if(!confirm.checked||!who.value||!reason.value.trim())throw Error('Choose reviewer, reason and confirmation');
     const plan={ids:[d.id],reviewerId:who.value,confirm:true,dueDays:7,...(original?{importId,digest:d.importDigest}:{})};
     const payload={lane:original?'original':'held',assignmentId:a.id,digest:a.digest,confirm:true,reason:reason.value.trim(),plan};
     body.replaceChildren(details('Transferring…'));
     try{
      const r=await editorRequest('/transfer',{body:payload});
      if(r.contractId!=='private-transfer-v1'||r.withdrawn!==a.id||r.replacement?.digest!==a.digest||r.replacement.id!==d.id||!r.replacement.assignmentId)throw Error();
      body.replaceChildren(details('Replacement #'+r.replacement.assignmentId));
      await refresh();
     }catch{body.replaceChildren(details('Transfer unconfirmed. Check assignments before retrying.'),button('Refresh assignments',refresh));}
    }));
  }catch{body.replaceChildren(details('Reviewer list unavailable. Reopen question.'));}
 });
}
function editControl(detail,identity,onSaved){
 const editor=el('section');
 const b=button('Edit',async()=>{
  const isPreview=identity.lane==='preview';
  await mountPrivateQuestionEditor(editor,{load:()=>editorRequest(isPreview?'/preview'+params({questionVersionId:identity.questionVersionId}):params({lane:identity.lane,questionId:identity.questionId,importId:identity.importId})),save:body=>editorRequest(isPreview?'/preview':'',{body}),loadVersion:isPreview?null:v=>editorRequest(params({lane:identity.lane,questionId:identity.questionId,importId:identity.importId,version:v.version})),saveVisibility:body=>editorRequest(isPreview?'/preview/visibility':'/visibility',{body}),afterSave:async r=>{host.dispatchEvent(new Event('qb-saved'));await onSaved(r);},close:()=>{b.hidden=false;host.dispatchEvent(new Event('qb-clean'));}});
  b.hidden=true;editor.scrollIntoView({block:'start'});editor.querySelector('textarea')?.focus({preventScroll:true});
 });
 detail.append(b,editor);
 if(query.get('edit')==='1'){query.delete('edit');b.click();}

}
async function previewOwner(){
 const me=await createCloudReview({...cloudConfig,auth}).me();if(!me.isAdmin)throw Error('Admin access required');
 host.querySelector('h1').textContent='Question detail · Admin preview';
 const wrap=el('section');root.replaceChildren(wrap);
 let selected=query.get('questionVersionId');
 const show=async()=>{const d=await editorRequest('/preview'+params({questionVersionId:selected}));if(d.contractId!=='private-question-editor-v1'||d.lane!=='preview'||d.digest!==selected||d.document?.questionVersionId!==selected||d.document?.status!=='admin_preview'||d.privateOnly!==true||d.publishesToLearners!==false)throw Error('Exact current preview receipt mismatch');wrap.replaceChildren(el('h2',d.questionId+' · V'+d.version),details(d.document.stem));
 const q=d.document,slots=[...(q.images||[])].sort((a,b)=>a.position-b.position);
 const mediaPath=i=>'question-editor/preview-media'+params({questionVersionId:d.digest,role:i.role,position:i.position});
 const mediaContext={lane:'preview',questionId:d.questionId,versionRef:d.digest};
 ownerMediaSlots(wrap,slots.filter(i=>i.role==='prompt'),mediaPath,mediaContext);
 if(!slots.length)textPreview(wrap,q,q.answerOptionId,q.options.map(o=>({id:o.optionId,text:o.text})));
 optionsView({options:q.options.map(o=>({id:o.optionId,text:o.text}))},wrap);
 wrap.append(details('Proposed answer: '+(q.answerOptionId||'unknown')),details(q.explanation||'No explanation'));
 ownerMediaSlots(wrap,slots.filter(i=>i.role==='explanation'),mediaPath,mediaContext);
 wrap.append(el('h3','Recorded reviewer evidence'));
 if(q.review?.reviews?.length)for(const r of q.review.reviews){
  const card=el('article');card.append(details((r.reviewer||'Reviewer')+' · '+(r.state||'Unknown')));
  if(r.chosen)card.append(details('Selected option: '+r.chosen));
  if(r.comment)card.append(details(r.comment));if(r.source)card.append(details('Reference: '+r.source));
  if(r.explanationNote)card.append(details('Explanation: '+r.explanationNote));wrap.append(card);
 }else wrap.append(el('p','No reviewer receipt available for this version.'));
 if(q.review?.kept)wrap.append(details('Existing owner key decision: '+(q.review.kept.note||'Recorded')));
 const check=el('section');check.append(el('h3','Owner decision'),el('p','This records a private exact-version owner check only. It does not publish, grant medical approval or remove rights holds.'));
 if(q.ownerCheck?.checked===true)check.append(el('p','Owner check recorded for this version.'),button('Remove owner check',async()=>{
  const r=await createCloudOwner({...cloudConfig,auth}).recalledCheck({questionVersionId:d.digest,checked:false});
  if(r.contractId!=='recalled-question-check-v1'||r.questionVersionId!==d.digest||r.checked!==false)throw Error('Owner decision receipt mismatch');await show();
 }));
 else if(canOwnerCheckPreview(q)){
  const confirm=field('checkbox');check.append(label('I inspected this exact question, answer, explanation and review findings',confirm),button('Record owner check',async()=>{
   if(!confirm.checked)throw Error('Explicit confirmation required');const r=await createCloudOwner({...cloudConfig,auth}).recalledCheck({questionVersionId:d.digest,checked:true});
   if(r.contractId!=='recalled-question-check-v1'||r.questionVersionId!==d.digest||r.checked!==true)throw Error('Owner decision receipt mismatch');await show();
  }));
 }else check.append(el('p','Held for image authority, review or missing evidence. No owner check offered here.'));
 const gates=el('details');
 gates.append(el('summary','Release checks · '+selected),
   details(q.review?.blocked||q.review?.needsYou?'Reviewer concerns require attention.':q.review?.reviewed?'Review evidence recorded.':'Review incomplete or unavailable.'),
   details(q.ownerCheck?.checked?'Private check recorded.':'Private check outstanding.'),
   details(q.options.some(o=>o.optionId===q.answerOptionId)?'Proposed key matches an option.':'Missing or invalid proposed key.'),
   details(slots.length?'Image-backed release held.':'No registered images on this version.'),
   details('Use Release for server checks on source, explanation, clinical evidence, relationships, practice holds and eligibility. This view cannot authorize publication.'));
 wrap.append(check,gates);

 editControl(wrap,{lane:'preview',questionVersionId:selected},async r=>{selected=r.digest;await show();status.textContent='Saved exact private preview version '+r.version+'. Re-review required.';});};
 await show();
}
function button(label,fn){const b=el('button',label);b.type='button';b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}catch(e){report(e);}finally{b.disabled=false;}});return b;}
function label(name,input){const l=el('label',name+' ');l.append(input);return l;}
function field(type,value=''){const i=el('input');i.type=type;i.value=value;return i;}
function select(items){const s=el('select');for(const [val,name] of items){const o=el('option',name);o.value=val;s.append(o);}return s;}
function details(text){const p=el('p',text);p.style.whiteSpace='pre-wrap';return p;}
function textPreview(container,q,key,options){
 if(!q.stem||!key||!options?.some(o=>o.id===key))return;
 const tryIt=el('details'),feedback=el('p','Choose one option. This private simulation does not save a learner attempt or establish clinical approval.');
 feedback.setAttribute('role','status');
 tryIt.append(el('summary','Practice privately · text only'));
 for(const option of options)tryIt.append(button(option.text,async()=>{
   feedback.textContent=(option.id===key?'Matches the proposed key. ':'Different from the proposed key. ')+(q.explanation||'');
 }));
 tryIt.append(feedback);container.append(tryIt);
}
function optionsView(d,section){for(const o of d.options||[])section.append(details(o.id.toUpperCase()+'. '+o.text));}
let imageUrls=[];
function clearImages(){for(const u of imageUrls)URL.revokeObjectURL(u);imageUrls=[];}
async function showMedia(d,section,isCurrent){
  for(const i of d.images||[]){const img=el('img');img.alt=(i.role==='prompt'?'Question':'Explanation')+' image '+(i.position+1);img.style.maxWidth='100%';section.append(img);
    const url=URL.createObjectURL(await request('media'+params({assignmentId:d.assignmentId,role:i.role,position:i.position}),{binary:true}));
    if(!isCurrent()){URL.revokeObjectURL(url);return false;}
    imageUrls.push(url);img.src=url;await img.decode();if(!isCurrent())return false;}
  return isCurrent();
}
async function owner(){
  const me=await createCloudReview({...cloudConfig,auth}).me();
  if(!me.isAdmin)throw Error('Admin access required');
  const subject=field('text'), id=field('text',query.get('questionId')||'');subject.placeholder='Exact subject (optional)';id.placeholder='UPYQ ID';
  const list=el('section'), detail=el('section'), nav=el('div'), receipt=el('pre');receipt.style.whiteSpace='pre-wrap';
  const selected=new Set();let after='',next=null;let busy=false;
  const direct=query.get('detail')==='1'&&!!id.value;
  const reviewers=direct?{items:[]}:await request('reviewers');const who=select([['','Choose reviewer'],...reviewers.items.map(x=>[x.id,x.name])]);
  who.addEventListener('change',()=>{previewKey='';resumeAfter='';});
  const due=field('number','7');due.min='1';due.max='30';due.addEventListener('change',()=>{previewKey='';resumeAfter='';});
  const confirm=field('checkbox');
  const selectAll=field('checkbox'), summary=el('pre');summary.style.whiteSpace='pre-wrap';
  let previewKey='', resumeAfter='';
  const lockControls=(locked)=>{for(const c of [subject,id,who,due,confirm,selectAll,preview,assign,filterButton,inspectButton])c.disabled=locked;};
  const filterSubject=()=>subject.value.trim()||null;
  const preview=button('Preview select-all count',async()=>{
    if(busy)throw Error('Assignment in progress');
    if(!who.value)throw Error('Choose a reviewer first');
    const r=await request('assign-preview',{body:{subject:filterSubject(),reviewerId:who.value}});
    if(r.contractId!=='held-owner-assign-preview-v1'||r.privateOnly!==true||r.publishesToLearners!==false)throw Error('Preview receipt mismatch');
    previewKey=JSON.stringify([r.subject,r.reviewerId,Number(due.value)]);resumeAfter='';
    summary.textContent='Select-all preview (private review only; learners see nothing)\nTotal held drafts: '+r.total+'\nAlready assigned to this reviewer: '+r.alreadyAssigned+'\nRemaining to assign: '+r.remaining+'\n'+r.subjects.map(x=>x.subject+': '+x.total+' held, '+x.alreadyAssigned+' already assigned').join('\n')+'\nUnavailable or withdrawn drafts will be skipped and reported, not published.';
    status.textContent='Preview ready. Tick select-all and authorisation, then assign all.';
  });
  const assignAll=button('Assign all held drafts in filter',async()=>{
    if(busy||!selectAll.checked||!who.value||!confirm.checked)throw Error('Tick select-all, choose a reviewer, and confirm private review');
    const run=snapshotAssignAllRun({subject:filterSubject(),reviewerId:who.value,dueDays:due.value,previewKey});
    busy=true;lockControls(true);const totals={processed:0,assigned:0,unchanged:0,skipped:0};const skipped=[];
    try{
      let after=resumeAfter;
      for(;;){
        const r=await request('assign-all',{body:assignAllChunkBody(run,after)});
        assertAssignAllReceipt(run,r);
        totals.processed+=r.processed;totals.assigned+=r.assigned;totals.unchanged+=r.unchanged;totals.skipped+=r.skipped;skipped.push(...r.skippedItems);
        resumeAfter=r.next||'';status.textContent='Assigning private held drafts… processed '+totals.processed+', assigned '+totals.assigned+', unchanged '+totals.unchanged+', skipped '+totals.skipped+'.';
        if(r.done)break;
        if(!r.next||r.next===after)throw Error('Assign-all cursor did not advance; reconcile before repeating');
        after=r.next;
      }
      resumeAfter='';confirm.checked=false;selectAll.checked=false;
      receipt.textContent=JSON.stringify({totals,skippedItems:skipped.slice(0,25)},null,2);
      status.textContent='Select-all private assignment finished. Assigned '+totals.assigned+', unchanged '+totals.unchanged+', skipped '+totals.skipped+'. Learners see nothing.';
      try{await page();}catch{status.textContent+=' List refresh failed; assignments above are complete, reload to refresh the list.';}
    }catch(e){status.textContent='Select-all stopped after processed '+totals.processed+'. Press assign all again to resume safely; already assigned drafts stay unchanged. '+(e?.message||'');throw e;}
    finally{busy=false;lockControls(false);}
  });
  const assign=button('Assign selected held drafts',async()=>{
    if(busy||!selected.size||!who.value||!confirm.checked)throw Error('Select held questions, a reviewer, and confirm private review');
    if(selected.size>25)throw Error('At most 25 in one batch');
    busy=true;try{const ids=[...selected];const r=await request('assign',{body:{ids,reviewerId:who.value,dueDays:Number(due.value),confirm:true}});
      if(r.contractId!=='held-owner-assign-v1'||r.receipts.length!==ids.length||!ids.every((x,i)=>r.receipts[i].id===x&&['assigned','unchanged'].includes(r.receipts[i].status)))throw Error('Receipt mismatch');
      receipt.textContent=JSON.stringify(r.receipts,null,2);status.textContent='Private review assignments recorded.';selected.clear();confirm.checked=false;await page();
    }finally{busy=false;}
  });
  let ownerDetailSequence=0;
  const show=async(idValue,afterAssignment='')=>{
    const token=++ownerDetailSequence;detail.replaceChildren();
    const d=await request('detail'+params({id:idValue,after:afterAssignment}));if(token!==ownerDetailSequence)return;if(d.contractId!=='held-owner-detail-v1'||d.id!==idValue)throw Error('Exact detail receipt mismatch');if(direct&&(d.practiceEligible||d.catalogued))throw Error('Private draft lane changed; return to Question Bank for the current preview');const doc=d.document;
    detail.append(el('h2',d.id+' · '+d.subject+(d.revision?' · V'+d.revision:'')),el('p','Current private draft · not a historical receipt'),details(doc.stem||'Stored draft requires repair.'));
    const mediaPath=i=>'held-review/owner-media'+params({id:d.id,digest:d.currentDigest,role:i.role,position:i.position});
    const mediaContext={lane:'held',questionId:d.id,versionRef:d.currentDigest,assignments:d.assignments};
    ownerMediaSlots(detail,(doc.questionImages||[]).map((_,position)=>({role:'prompt',position})),mediaPath,mediaContext);
    if(!doc.questionImages?.length&&!doc.explanationImages?.length)textPreview(detail,doc,doc.answerKey,doc.options);
    else detail.append(el('p','Text simulation unavailable. Inspect the registered images and version before deciding.'));
    optionsView(doc,detail);detail.append(details('Recalled answer: '+(doc.answerKey||'unknown')),details(doc.explanation||'No recalled explanation.'));
    ownerMediaSlots(detail,(doc.explanationImages||[]).map((_,position)=>({role:'explanation',position})),mediaPath,mediaContext);
    detail.append(el('h3','Release readiness'),el('p','Private recalled draft — no version-aware publication route. '+(doc.answerKey?'Proposed recalled key present; verification independent.':'Answer key missing or unverified.')+' Source and assessment authority remain separate holds.'));
    detail.append(el('h3','Assignment evidence'));
    for(const a of d.assignments){const row=el('div');row.append(details(a.reviewer+' · assignment '+a.id+(a.historical?' · Historical version':'')+' · '+(a.withdrawn?'Withdrawn':a.verdict|| (a.answered_at?'Answered':'Pending'))),details([a.option_id,a.answer_note,a.verdict_note,a.evidence].filter(Boolean).join('\n')));
      transfer(row,a,d,null,()=>show(idValue,afterAssignment));
      if(!a.withdrawn&&!a.accessHead){const reason=field('text');row.append(label('Withdraw access · reason',reason),button('Withdraw access',async()=>{if(!reason.value.trim())throw Error('Enter a reason');const r=await request('withdraw',{body:{assignmentId:a.id,reason:reason.value}});if(r.assignmentId!==a.id||r.status!=='withdrawn')throw Error('Receipt mismatch');await show(idValue,afterAssignment);}));}detail.append(row);}
    if(d.next)detail.append(button('More assignment evidence',()=>show(idValue,d.next)));
    if(!d.practiceEligible&&!d.catalogued)decisions(detail,d,{lane:'held',questionId:idValue,importId:null});
    if(!d.practiceEligible)editControl(detail,{lane:'held',questionId:idValue,importId:null},async()=>{await show(idValue);});
  };
  async function page(){
    const r=await request('list'+params({subject:subject.value.trim(),after}));if(r.contractId!=='held-owner-list-v1')throw Error('Wrong list contract');
    selected.clear();list.replaceChildren();next=r.next;
    for(const q of r.items){const row=el('div');const pick=field('checkbox');pick.disabled=Boolean(q.catalogued||q.practice_eligible);
      pick.addEventListener('change',()=>{if(pick.checked){if(selected.size>=25){pick.checked=false;status.textContent='Select at most 25.';return;}selected.add(q.id);}else selected.delete(q.id);});
      row.append(label(q.id+' · '+q.subject,pick),details(q.stem||'Stored draft requires repair.'),el('p',q.catalogued?'Existing catalogue reviewer desk':q.practice_eligible?'Existing practice path':q.assigned+' private assignments'),button('Inspect',()=>show(q.id)));list.append(row,el('hr'));
    }
    nav.replaceChildren(button('First page',async()=>{after='';await page();}),...(next?[button('Next page',async()=>{after=next;await page();})]:[]));
    if(!r.items.length)list.append(el('p','No questions on this page.'));
    status.textContent='Showing '+r.items.length+' questions. Held drafts only may be selected here.';
  }
  const filterButton=button('Filter',async()=>{if(busy)throw Error('Assignment in progress');after='';previewKey='';resumeAfter='';await page();});
  const inspectButton=button('Inspect exact ID',()=>show(id.value.trim()));
  if(direct){root.append(detail);await show(id.value);return;}
  root.append(label('Subject',subject),filterButton,label('Question ID',id),inspectButton,el('hr'),label('Reviewer',who),label('Due days',due),label('I authorize these selected drafts for private review only',confirm),assign,el('hr'),label('Select all held drafts in current subject filter (or all subjects if blank)',selectAll),preview,assignAll,summary,receipt,list,nav,detail);
  await page();if(id.value)await show(id.value);
}
// Same private review workspace; only original imports are listed. The exact batch digest
// and independent question IDs are pinned at selection. No automatic publication.
async function originalOwner(){
  const me=await createCloudReview({...cloudConfig,auth}).me();
  if(!me.isAdmin)throw Error('Admin access required');
  const batches=select([['','Choose original draft batch']]), who=select([['','Choose reviewer']]), subject=field('text'), exactId=field('text',query.get('questionId')||''), due=field('number','7'), confirm=field('checkbox');
  due.min='1';due.max='30';
  const direct=query.get('detail')==='1'&&!!query.get('importId')&&!!exactId.value;
  const reviewerRows=direct?{items:[]}:await request('reviewers');
  for(const r of reviewerRows.items){const o=el('option',r.name);o.value=r.id;who.append(o);}
  const list=el('section'),detail=el('section'),receipt=el('pre');receipt.style.whiteSpace='pre-wrap';
  let generation=0,detailGeneration=0,busy=false,pin=null;const selected=new Set();
  async function loadBatches(){
    let after='';
    for(;;){
      const r=await request('batches'+params({after}));
      if(r.contractId!=='original-owner-batches-v1'||r.publishesToLearners!==false)throw Error('Batch receipt mismatch');
      for(const b of r.items){const o=el('option',b.importId+' · '+b.total+' original drafts');o.value=b.importId;batches.append(o);}
      if(!r.next)break;
      if(r.next===after)throw Error('Batch cursor failed');after=r.next;
    }
  }
  async function show(id,after=''){
    const token=generation,dt=++detailGeneration,scope=pin;
    if(!scope)throw Error('Select a draft batch');
    const d=await request('detail'+params({importId:scope.importId,id,after}));
    if(token!==generation||dt!==detailGeneration)return;
    if(d.contractId!=='original-owner-detail-v1'||d.id!==id||d.privateOnly!==true||d.publishesToLearners!==false)throw Error('Exact detail receipt mismatch');
    detail.replaceChildren(el('h2',d.id+' · '+d.subject+(d.revision?' · V'+d.revision:'')),el('p','Current private draft · not a historical receipt'),details(d.document.stem));
    if(!d.document.images?.length&&!d.document.questionImages?.length&&!d.document.explanationImages?.length)textPreview(detail,d.document,d.document.answerOptionId,d.document.options.map(o=>({id:o.optionId,text:o.text})));
    optionsView({options:d.document.options.map(o=>({id:o.optionId,text:o.text}))},detail);
    detail.append(details('Unverified proposed key: '+d.document.answerOptionId),details(d.document.explanation));
    detail.append(el('p','Original question media is not yet supported in this private lane. Any image-dependent requirement remains held.'));
    detail.append(el('h3','Release readiness'),el('p','Private original draft — no individually reviewed-version release route yet. Review evidence and owner check are not clinical approval or automatic publication.'));
    for(const s of d.sources)detail.append(details(s.title+' · '+s.version+' · '+s.evidence));
    for(const a of d.assignments){
      const row=el('div');
      row.append(details(a.reviewer+(a.historical?' · Historical version':'')+' · '+(a.withdrawn?'Withdrawn':a.verdict|| (a.answer?'Answered':'Pending'))));
      if(a.answer)row.append(details(JSON.stringify(a.answer)));
      if(a.reviewEvidence)row.append(details(JSON.stringify(a.reviewEvidence)));
      transfer(row,a,d,scope.importId,()=>show(id,after));
      if(!a.withdrawn&&!a.accessHead){const reason=field('text');row.append(label('Withdraw access · reason',reason),button('Withdraw access',async()=>{
        if(token!==generation||dt!==detailGeneration||busy||!reason.value.trim())throw Error('Select current batch and enter reason');
        const v=await request('withdraw',{body:{assignmentId:a.id,reason:reason.value}});
        if(v.status!=='withdrawn'||v.assignmentId!==a.id)throw Error('Receipt mismatch');await show(id,after);
      }));}
      detail.append(row);
    }
    if(d.next)detail.append(button('More assignment evidence',()=>show(id,d.next)));
    decisions(detail,d,{lane:'original',questionId:id,importId:scope.importId});
    editControl(detail,{lane:'original',questionId:id,importId:scope.importId},async()=>{await show(id);});
  }
  async function page(){
    if(busy)return;
    const token=++generation;pin=null;selected.clear();confirm.checked=false;list.replaceChildren();detail.replaceChildren();
    if(!batches.value){status.textContent='Choose an original draft batch.';return;}
    const r=await request('list'+params({importId:batches.value}));
    if(token!==generation)return;
    if(r.contractId!=='original-owner-list-v1'||r.importId!==batches.value||r.publishesToLearners!==false)throw Error('Batch receipt mismatch');
    pin={importId:r.importId,digest:r.digest};
    const rows=r.items.filter(x=>(!subject.value.trim()||x.subject.toLowerCase().includes(subject.value.trim().toLowerCase()))&&(!exactId.value.trim()||x.id===exactId.value.trim()));
    for(const q of rows){const row=el('div'),pick=field('checkbox');pick.disabled=!q.assignable;
      pick.addEventListener('change',()=>{if(busy||token!==generation){pick.checked=selected.has(q.id);return;}if(pick.checked){if(selected.size>=25){pick.checked=false;status.textContent='Select at most 25.';return;}selected.add(q.id);}else selected.delete(q.id);});
      row.append(label(q.id+' · '+q.subject,pick),details(q.stem),details(q.assignable?q.assigned+' private assignments':'Unavailable · reconcile identity or source'),button('Inspect',()=>show(q.id)));list.append(row,el('hr'));
    }
    status.textContent='Showing '+rows.length+' original drafts. All remain unapproved.';
  }
  const filter=button('Filter',page);
  batches.addEventListener('change',()=>{exactId.value='';page().catch(report);});
  const assign=button('Assign selected original drafts',async()=>{
    if(busy||!pin||!selected.size||!who.value||!confirm.checked)throw Error('Choose an exact batch, drafts, reviewer and private review authorisation');
    const snapshot={...pin,ids:[...selected],reviewerId:who.value,dueDays:Number(due.value),confirm:true};
    busy=true;for(const c of [batches,who,subject,exactId,due,confirm,filter])c.disabled=true;
    try{
      const r=await request('assign',{body:snapshot});
      if(r.contractId!=='original-owner-assign-v1'||r.publishesToLearners!==false||r.receipts.length!==snapshot.ids.length||!snapshot.ids.every((id,i)=>r.receipts[i].id===id&&['assigned','unchanged'].includes(r.receipts[i].status)))throw Error('Assignment receipt mismatch; reconcile');
      receipt.textContent=JSON.stringify(r.receipts,null,2);status.textContent='Private original review assignments recorded.';selected.clear();confirm.checked=false;
    }finally{busy=false;for(const c of [batches,who,subject,exactId,due,confirm,filter])c.disabled=false;}
    await page();
  });
  if(direct){pin={importId:query.get('importId')};root.append(detail);await show(exactId.value);return;}
  root.append(label('Original draft batch',batches),label('Subject',subject),label('Exact question ID (optional)',exactId),filter,label('Reviewer',who),label('Due days',due),label('I authorize private review of these selected original drafts only',confirm),assign,receipt,list,detail);
  await loadBatches();if(query.get('importId')&&[...batches.options].some(x=>x.value===query.get('importId')))batches.value=query.get('importId');await page();
  // A reviewer-history link pins an exact original batch and question. Match the held-review deep-link behavior.
  if(pin&&pin.importId===query.get('importId')&&exactId.value.trim())await show(exactId.value.trim());
}
async function review(){
  const back=host.querySelector('#back');
  back.href='/web/reviewer.html';back.textContent='← My assignments';
  const work=query.get('work')==='1';
  async function nextQuestion(){
    const token=++generation;
    status.textContent='Checking your assignments…';
    const data=await request('next');
    if(token!==generation)return;
    if(data.contractId!=='reviewer-work-v1'||data.lane!==(original?'original':'held')||!Number.isSafeInteger(data.pending)||data.pending<0)throw Error('Unverified assignment count');
    if(!data.pending){
      clearImages();detail.replaceChildren();
      status.textContent='No more pending questions in this collection.';
      const done=el('a','Return to my assignments');done.href=back.href;queue.replaceChildren(done);return;
    }
    if(!Number.isSafeInteger(data.assignmentId)||data.assignmentId<1)throw Error('Invalid assignment');
    status.textContent=data.pending+' pending in this collection';
    await show(data.assignmentId);
  }
  if(work){
    host.querySelector('h1').textContent='Review questions';
    host.querySelector('[data-intro],main > p').textContent=(original?'Medretica Originals':'Recalled PYQs')+' · Private review';
  }
  const queue=el('section'), detail=el('section');root.append(queue,detail);let generation=0;
  async function page(after=''){
    const r=await request('list'+params({after}));if(r.contractId!==(original?'original-reviewer-list-v1':'held-reviewer-list-v1'))throw Error('Wrong review list contract');
    queue.replaceChildren(el('h2',original?'Assigned original drafts':'Assigned private drafts'));
    for(const x of r.items)queue.append(button(x.questionId+' · '+x.subject+' · '+(x.verdict|| (x.answeredAt?'Answered':'Pending')),()=>show(x.assignmentId)));
    if(!r.items.length)queue.append(el('p',original?'No assigned original drafts.':'No assigned held drafts.'));
    if(r.next)queue.append(button('Next page',()=>page(r.next)));
    if(after)queue.append(button('First page',()=>page()));
    status.textContent='Private assignments only.';
  }
  function holdAssignment(assignmentId,token,message) {
    if(token!==generation)return;
    clearImages();
    const backToInbox=el('a','Return to my assignments');backToInbox.href=back.href;
    const notice=details(message+' This assignment remains on hold. Existing review evidence is preserved.');
    notice.setAttribute('role','alert');
    detail.replaceChildren(el('h2','Private assignment on hold'),notice,button('Retry this assignment',async()=>{
      if(token!==generation)return;
      const retryToken=generation+1;
      status.textContent='Retrying assignment…';
      await show(assignmentId);
      if(generation===retryToken&&status.textContent==='Retrying assignment…')status.textContent='Private assignment ready.';
    }),backToInbox);
    status.textContent=message+' Review is on hold; retry this assignment or return to your inbox.';
  }
  async function show(assignmentId){
    const token=++generation;clearImages();detail.replaceChildren();
    let d;
    try{d=await request('detail'+params({assignmentId}));if(token!==generation)return;
      if(d.assignmentId!==assignmentId||d.contractId!==(original?'original-reviewer-detail-v1':'held-reviewer-detail-v1'))throw Error('Receipt mismatch');}
    catch{holdAssignment(assignmentId,token,'Assignment unavailable.');return;}
    await render(d,token);
  }
  async function render(d,token){
    if(token!==generation)return;
    clearImages();detail.replaceChildren(el('h2',d.subject+' · '+d.questionId),details(d.stem));if(d.recheck)detail.append(el('p','Previously assigned question. This is a recheck.'));optionsView(d,detail);if(work){detail.firstElementChild.tabIndex=-1;detail.firstElementChild.focus();}
    try{
      if(!await showMedia(d,detail,()=>token===generation))return;
    }catch{
      // No judgement on an incomplete stimulus; no automatic return or write.
      holdAssignment(d.assignmentId,token,'Media unavailable.');
      return;
    }
    if(!d.answer){
      const choice=select([['','Cannot judge'],...d.options.map(o=>[o.id,o.id.toUpperCase()+'. '+o.text])]),confidence=select([['1','Low'],['2','Medium'],['3','High']]),note=el('textarea');note.maxLength=2000;
      detail.append(label('Your answer',choice),label('Confidence',confidence),label('Note (required if cannot judge)',note),button('Save blind answer',async()=>{
        const r=await request('answer',{body:{assignmentId:d.assignmentId,...(d.accessHead?{accessHead:d.accessHead}:{}),optionId:choice.value||null,confidence:choice.value?Number(confidence.value):null,note:note.value.trim()||null}});
        if(r.assignmentId!==d.assignmentId||!r.answer)throw Error('Receipt mismatch');host.dispatchEvent(new Event('rv-saved'));status.textContent='Answer saved. You can resume before submitting a verdict.';await render(r,token);
      }));
    }else{
      detail.append(details('Your answer: '+(d.answer.optionId||'Cannot judge')),details((original?'Unverified proposed key: ':'Unverified recalled key: ')+((original?d.proposedKey:d.recalledKey)||'Unknown')),details(d.explanation||(original?'No proposed explanation.':'No recalled explanation.')));
      if(original)for(const s of d.sources||[])detail.append(details(s.title+' · '+s.version+' · '+s.evidence));
      if(d.verdict){
        detail.append(details('Review evidence saved: '+d.verdict.decision+' · '+d.verdict.note));
        if(work){
          status.textContent='Review saved';
          const next=button('Next question',nextQuestion);detail.append(next);next.focus();
        }
        return;
      }
      const decision=select([['','Choose a verdict'],['no_concern','No concern identified'],['concern','Concern / correction suggested'],['cannot_verify','Cannot verify']]);
      const note=el('textarea'),evidence=el('textarea');note.maxLength=2000;evidence.maxLength=500;
      detail.append(label('Review decision',decision),label('Reason or correction proposal',note),label('Evidence (required for a concern)',evidence),button('Save review evidence',async()=>{
        if(!decision.value)throw Error('Choose a verdict or return to resume later');
        const r=await request('verdict',{body:{assignmentId:d.assignmentId,verdict:decision.value,note:note.value,evidence:evidence.value.trim()||null}});
        if(r.assignmentId!==d.assignmentId||!r.verdict)throw Error('Receipt mismatch');host.dispatchEvent(new Event('rv-saved'));await render(r,token);if(!work)await page();
      }));
    }
  }
  if(work)await nextQuestion();else await page();
}
(reviewer?review():preview?previewOwner():original?originalOwner():owner()).catch(report);
return clearImages;
}
if(!document.querySelector('#admin-app')&&document.querySelector('main > #review-root'))mountQuestionDetail(document,new URLSearchParams(location.search));
