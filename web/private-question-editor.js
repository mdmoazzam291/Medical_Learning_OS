// Shared Admin-only editor interface. Server owns identity/version checks and all review authority.
const el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;};
const labeled=(name,input)=>{const n=el('label',name+' ');n.append(input);return n;};
const area=(value,max)=>{const t=el('textarea');t.value=value??'';t.maxLength=max;t.rows=3;return t;};
const button=(text)=>{const b=el('button',text);b.type='button';return b;};
export function editorQuestion(record){
 if(record?.contractId!=='private-question-editor-v1'||record.privateOnly!==true||record.publishesToLearners!==false||!['held','original','preview'].includes(record.lane))throw Error('Unverified editor receipt');
 const q=record.lane==='original'?record.document.question:record.document;
 if(!q||!Array.isArray(q.options)||q.options.length<2)throw Error('Question unavailable');
 return q;
}
export function privateEditPayload(record,values,requestId){
 const q=editorQuestion(record),held=record.lane==='held',keyField=held?'answerKey':'answerOptionId',idField=held?'id':'optionId';
 const changes={stem:values.stem,options:q.options.map((o,i)=>({[idField]:o[idField],text:values.options[i]})),[keyField]:values.key||null,explanation:values.explanation||null};
 for(const k of Object.keys(changes))if(JSON.stringify(changes[k])===JSON.stringify(q[k]))delete changes[k];
 return {lane:record.lane,questionId:record.questionId,importId:record.importId,baseDigest:record.digest,changes,reason:values.reason,confirmPrivateUse:values.confirmPrivateUse===true,showReviewerName:values.showReviewerName===true,requestId};
}
export async function mountPrivateQuestionEditor(root,{load,save,loadVersion=null,saveVisibility=null,afterSave=()=>{},close=()=>{}}){
 root.replaceChildren(el('p','Loading exact private version…'));
 const record=await load(),q=editorQuestion(record),held=record.lane==='held';if(record.isCurrent===false)throw Error('Open current version to edit');
 const h=el('h3','Edit new version · '+record.questionId+' · V'+record.version);
 const note=el('p','Private draft only. The reviewed source and all previous reviewer receipts stay unchanged. A material edit requires new review; no automatic release.');
 const stem=area(q.stem,6000),explanation=area(q.explanation,20000),reason=area('',300),options=q.options.map(o=>area(o.text,1000));
 const key=el('select');if(held){const o=el('option','Unknown / unverified');o.value='';key.append(o);}
 q.options.forEach(o=>{const id=held?o.id:o.optionId,x=el('option',id.toUpperCase());x.value=id;key.append(x);});key.value=(held?q.answerKey:q.answerOptionId)??'';
 const show=el('input');show.type='checkbox';show.checked=true; // new version: conditional display by default
 const confirm=el('input');confirm.type='checkbox';
 const copy=el('p','Credit will appear below the explanation only for an approved exact version, when the reviewer opted in and registration is verified. Current version preference: '+(record.showReviewerName?'Show if eligible':'Hidden')+'. No names in the question prompt.');
 const preserve=el('p','Source references, original exam claims, concept links and media locators are preserved. Changes needing independent concept/media authority remain separate holds.');
 const form=el('form');form.append(labeled('Question stem',stem));
 options.forEach((o,i)=>form.append(labeled('Option '+(i+1),o)));
 form.append(labeled('Proposed answer key (unverified)',key),labeled('Explanation',explanation),labeled('Reason for new version',reason),labeled('Show reviewer name on the new version, if eligible',show),copy,labeled('I authorise this private revision and confirm the material may be edited for private review',confirm),preserve);
 const timeline=el('details'),summary=el('summary','Version history');timeline.append(summary);
 const past=el('section');let historyGen=0;
 for(const v of record.history??[]){
  const row=el('p','V'+v.version+' · '+v.reason+' · '+String(v.digest));
  if(loadVersion&&v.version!==record.version){const inspect=button('Inspect V'+v.version);inspect.addEventListener('click',async()=>{
   const gen=++historyGen;past.replaceChildren(el('p','Loading immutable historical version…'));
   try{const r=await loadVersion(v);if(gen!==historyGen)return;const old=editorQuestion(r);if(r.questionId!==record.questionId||r.version!==v.version||r.digest!==v.digest)throw Error('Version receipt mismatch');
    past.replaceChildren(el('h4','Historical V'+r.version+' · read-only'),el('p',old.stem),...old.options.map(o=>el('p',(o.id??o.optionId)+'. '+o.text)),el('p','Proposed key: '+(old.answerKey??old.answerOptionId??'Unknown')),el('p',old.explanation??'No explanation'));
   }catch{if(gen===historyGen)past.replaceChildren(el('p','Version could not be verified.'));}
  });row.append(inspect);}
  timeline.append(row);
 }
 timeline.append(past);
 const cancel=button('Cancel'),submit=el('button','Save private new version');submit.type='submit';
 const status=el('p');status.setAttribute('role','status');form.append(cancel,submit,status);
 if(saveVisibility){
  const own=el('input');own.type='checkbox';own.checked=record.showReviewerName===true;
  const apply=button('Save display preference only');
  const credit=el('details');credit.append(el('summary','Change reviewer credit on current version'),labeled('Show reviewer name on this version, if eligible',own),apply);
  apply.addEventListener('click',async()=>{if(apply.disabled)return;apply.disabled=true;try{
   const v=await saveVisibility({lane:record.lane,questionId:record.questionId,importId:record.importId,baseDigest:record.digest,requestId:crypto.randomUUID(),showReviewerName:own.checked});
   if(v.digest!==record.digest||v.version!==record.version||v.showReviewerName!==own.checked)throw Error('Visibility receipt mismatch');
   status.textContent='Display preference saved; educational content and approvals unchanged.';
  }catch(e){status.textContent='Stopped: '+String(e.message||'Visibility update failed')+'. Reopen the editor to reconcile.';}finally{apply.disabled=false;}});
  form.append(credit);
 }
 cancel.addEventListener('click',()=>{root.replaceChildren();close();});
 let busy=false,requestId=crypto.randomUUID(),previous=null;
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(busy)return;
  const values={stem:stem.value,options:options.map(o=>o.value),key:key.value,explanation:explanation.value,reason:reason.value.trim(),confirmPrivateUse:confirm.checked,showReviewerName:show.checked};
  if(!confirm.checked||values.reason.length<10){status.textContent='Confirm private use and enter a reason of at least 10 characters.';return;}
  const body=privateEditPayload(record,values,requestId);
  if(!Object.keys(body.changes).length){status.textContent='No material changes. Save a new version only when content changes.';return;}
  const fingerprint=JSON.stringify(body);
  if(previous&&fingerprint!==previous){status.textContent='A prior attempt needs reconciliation. Close and reopen the editor before changing the request.';return;}
  previous=fingerprint;busy=true;submit.disabled=true;status.textContent='Saving private revision…';
  try{
   const r=await save(body);editorQuestion(r);
   if(r.questionId!==record.questionId||r.lane!==record.lane||r.version!==record.version+1||r.digest===record.digest||r.showReviewerName!==show.checked)throw Error('Receipt mismatch');
   status.textContent='Version '+r.version+' saved for private review. Previous review evidence remains historical.';
   await afterSave(r);
  }catch(err){status.textContent='Stopped: '+String(err?.message||'Request failed')+'. Reconcile the exact version before retrying; identical retry uses the same receipt.';submit.disabled=false;}
  finally{busy=false;}
 });
 root.replaceChildren(h,note,form,timeline);
}
