// Owner-only private candidate UI, never an active replacement or publication control.
import {MAX_IMAGE_BYTES,sniffImageType} from '../src/domain/recalled-images.js';
const SHA=/^[a-f0-9]{64}$/;
const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;return n;};
const line=(label,field)=>{const n=el('label',label+' ');n.append(field);return n;};
const field=(type='text')=>{const n=el('input');n.type=type;return n;};
const button=(t,fn)=>{const b=el('button',t);b.type='button';b.addEventListener('click',fn);return b;};
export async function imageReady(img){
 if(typeof img.decode==='function')await img.decode();
 else if(!img.complete)await new Promise((resolve,reject)=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',reject,{once:true});});
 if(!img.naturalWidth||!img.naturalHeight)throw Error('Image cannot be decoded.');
}
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
export function encodeMediaBytes(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>MAX_IMAGE_BYTES||!sniffImageType(bytes))throw Error('Invalid image bytes.');
 let out='';for(let i=0;i<bytes.length;i+=16384)out+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(out);
}
export function verifyMediaList(r,identity){
 if(r?.contractId!=='private-media-list-v1'||r.privateOnly!==true||r.publishesToLearners!==false||!Array.isArray(r.history)||r.history.length>40||
 r.history.some(h=>!SHA.test(h.candidateId??'')||!SHA.test(h.oldSha256??'')||!SHA.test(h.newSha256??'')||typeof h.requestId!=='string'||typeof h.oldAuthorityRef!=='string'||typeof h.newAuthorityRef!=='string'||!(h.previousCandidateId===null||SHA.test(h.previousCandidateId??'')))||new Set(r.history.map(h=>h.candidateId)).size!==r.history.length)throw Error('Candidate list could not be verified.');
 const c=r.current;
 if(c===null){if(r.history.length)throw Error('Candidate list mismatch');return r;}
 if(c?.contractId!=='private-media-candidate-v1'||c.privateOnly!==true||c.publishesToLearners!==false||c.clinicalApproval!==false||c.candidateId!==r.history[0]?.candidateId||c.requestId!==r.history[0]?.requestId||!['oldSha256','newSha256','oldAuthorityRef','newAuthorityRef','previousCandidateId'].every(k=>c[k]===r.history[0]?.[k])||
 !['lane','questionId','versionRef','role','position'].every(k=>c[k]===identity[k])||!Number.isSafeInteger(c.eventId)||c.eventId<0||
 typeof c.current!=='boolean'||typeof c.archiveVerified!=='boolean'||typeof c.ownerChecked!=='boolean'||!['not_verified','proposed_equivalent','recheck_required','revoked'].includes(c.reviewApplicability))throw Error('Candidate identity mismatch.');
 return r;
}
// Absence is not evidence of no prior write: reconcile exactly by request before retry.
export function mediaRetryState(list,pending,identity){
 const r=verifyMediaList(list,identity),match=r.history.find(x=>x.requestId===pending.requestId);
 if(match)return match.newSha256===pending.newSha256&&match.oldSha256===pending.oldSha256&&match.oldAuthorityRef===pending.body.input.oldAuthorityRef&&match.newAuthorityRef===pending.body.input.newAuthorityRef&&match.previousCandidateId===pending.expectedPrevious?'saved':'conflict';
 return (r.current?.candidateId??null)===pending.expectedPrevious?'retry_identical':'conflict';
}
export function mountPrivateProposal(root,{api,identity,assignments=[],alive=()=>true}){
 let originalSha=null,picked=null,data=null,busy=false,uncertain=null,pendingDecision=null,viewedCandidate=null,closed=false,urls=[],renderSerial=0;
 const host=el('section');host.className='owner-media-proposal';root.append(host);
 function active(){return !closed&&host.isConnected&&alive();}
 const clearUrls=()=>{for(const u of urls)URL.revokeObjectURL(u);urls=[];};
 const cleanup=new MutationObserver(()=>{if(!active()){clearUrls();cleanup.disconnect();closed=true;}});
 cleanup.observe(document.body,{childList:true,subtree:true});window.addEventListener('pagehide',()=>{closed=true;clearUrls();cleanup.disconnect();},{once:true});
 let message='Checking private revision storage…';
 const load=async()=>verifyMediaList(await api.list(identity),identity);
 async function refresh(){if(busy)return;busy=true;try{data=await load();message='';}catch{data=null;message='Private revision storage is unavailable or not enabled. Local comparison still works.';}finally{busy=false;render();}}
 function render(){
  if(!active())return;const serial=++renderSerial;viewedCandidate=null;clearUrls();host.replaceChildren(el('h4','Private image revision'),el('p','A saved candidate does not change the active question, grant clinical approval or release it.'));
  const status=el('p',message);status.setAttribute('role','status');host.append(status);const warn=t=>{message=t;status.textContent=t;};
  if(!data){host.append(button('Refresh private history',refresh));return;}
  const c=data.current;
  const showPair=async h=>{
   if(busy)return;busy=true;try{
    const [a,b]=await Promise.all([api.bytes(h.candidateId,'old'),api.bytes(h.candidateId,'new')]);
    const arrA=new Uint8Array(await a.arrayBuffer()),arrB=new Uint8Array(await b.arrayBuffer());
    if(!active()||serial!==renderSerial||!compare.isConnected||await hash(arrA)!==h.oldSha256||await hash(arrB)!==h.newSha256||!sniffImageType(arrA)||!sniffImageType(arrB))throw Error('Archived pair mismatch');
    compare.replaceChildren();clearUrls();viewedCandidate=null;const imgs=[];
    for(const [title,array] of [['Preserved old image',arrA],['Saved candidate',arrB]]){
     const f=el('figure');f.append(el('figcaption',title));const img=el('img');img.alt=title;const u=URL.createObjectURL(new Blob([array],{type:sniffImageType(array)}));urls.push(u);img.src=u;f.append(img);compare.append(f);imgs.push(img);
    }
    await Promise.all(imgs.map(imageReady));if(active()&&serial===renderSerial&&compare.isConnected)viewedCandidate=h.candidateId;
   }catch{if(active()&&serial===renderSerial){viewedCandidate=null;clearUrls();compare.replaceChildren(el('p','Archived bytes unavailable, changed or cannot be decoded. No equivalence decision.'));}}finally{busy=false;}
  };
  const compare=el('div');compare.className='owner-media-grid';
  if(c){
   host.append(el('p','Current proposal: '+c.reviewApplicability.replaceAll('_',' ')+' · '+(c.ownerChecked?'Private owner check recorded':'Owner check not recorded')));
   host.append(el('p',c.current&&c.archiveVerified?'Exact archived pair available, not active.':'Historical or unavailable. Keep held.'));
   const detail=el('details');detail.append(el('summary','Version and source references'),el('p','Old SHA-256: '+c.oldSha256),el('p','New SHA-256: '+c.newSha256),el('p','Old authority: '+String(c.oldAuthorityRef??'unknown')),el('p','New authority: '+String(c.newAuthorityRef??'unknown')),el('p','Authority references are owner-recorded, not independently verified.'));
   host.append(detail,button('Compare saved pair',()=>showPair(c)),compare);
   if(data.history.length>1){
    const h=el('details');h.append(el('summary','Earlier private image versions'));
    for(const x of data.history.slice(1))h.append(el('p',x.recordedAt+' · '+x.candidateId.slice(0,12)),button('Compare historical '+x.candidateId.slice(0,8),()=>showPair(x)));
    host.append(h);
   }
   if(data.events?.length){const h=el('details');h.append(el('summary','Decision history'));for(const e of data.events)h.append(el('p',e.kind+' · '+e.recordedAt+' · '+e.id));host.append(h);}
   async function decide(payload){
    if(busy||uncertain||pendingDecision)return;return sendDecision({candidateId:c.candidateId,expectedEvent:c.eventId,requestId:crypto.randomUUID(),...payload});
   }
   async function sendDecision(req){
    if(busy)return;busy=true;
    try{const r=await api.decision(req);
     if(r?.candidateId!==c.candidateId||r.eventReceipt?.requestId!==req.requestId||r.eventReceipt?.kind!==req.kind||r.publishesToLearners!==false)throw Error();
     data=await load();pendingDecision=null;message='Private decision recorded; no active image changed.';
    }catch{pendingDecision={req,reconciled:false};message='Decision response uncertain. Reconcile the exact request before retrying.';}
    finally{busy=false;render();}
   }
   if(pendingDecision){
    host.append(button('Reconcile interrupted decision',async()=>{
     if(busy)return;busy=true;try{data=await load();const req=pendingDecision.req,found=data.events?.find(e=>e.details?.requestId===req.requestId);
       if(found&&found.kind===req.kind&&Object.entries(req).every(([k,v])=>found.details?.[k]===v)){pendingDecision=null;message='Exact decision receipt found. No retry needed.';}
       else if(found||data.current?.candidateId!==req.candidateId||data.current?.eventId!==req.expectedEvent){pendingDecision=null;message='A newer or conflicting decision exists. Review the current history.';}
       else{pendingDecision.reconciled=true;message='No receipt found, exact event cursor unchanged. Retry only this request.';}
     }catch{message='Unable to reconcile. Do not retry.';}finally{busy=false;render();}
    }));
    if(pendingDecision.reconciled)host.append(button('Retry identical decision',()=>sendDecision(pendingDecision.req)));
   }
   if(c.current&&c.archiveVerified&&!uncertain&&!pendingDecision&&c.reviewApplicability!=='revoked'){
    if(c.eventId===0){
     const choose=el('details');choose.append(el('summary','Record media-only decision'));
     if(identity.lane==='held'){
      const selector=el('select');const empty=el('option','Choose exact completed review');empty.value='';selector.append(empty);
      for(const a of assignments.filter(a=>!a.historical&&!a.withdrawn&&a.verdict==='no_concern')){const o=el('option',(a.reviewer||'Reviewer')+' · assignment '+a.id);o.value=String(a.id);selector.append(o);}
      const verifier=field(),evidence=field(),same=field('checkbox');
      choose.append(el('p','For a nonclinical same-image clarity correction only. Document an independent equivalence observation covering all content, labels, cues and context. Diagnostic or uncertain images need qualified assessment.'),line('Exact historical review',selector),line('Documented verifier reference',verifier),line('Visual equivalence evidence reference',evidence),line('I confirm these references document the same visual content and a nonclinical clarity-only change',same),button('Record provisional equivalence',()=>{if(viewedCandidate!==c.candidateId){return warn('Open Compare saved pair before recording equivalence.');}if(!same.checked||!selector.value||!verifier.value.trim()||!evidence.value.trim()){return warn('Complete the exact evidence fields first.');}return decide({kind:'equivalent',reviewAssignmentId:Number(selector.value),risk:'nonclinical',sameMeaning:true,oldAuthorityRef:c.oldAuthorityRef,newAuthorityRef:c.newAuthorityRef,verificationRef:evidence.value.trim(),verifierRef:verifier.value.trim()});}));
     }else choose.append(el('p','Legacy preview review did not pin exact image bytes; cannot carry forward that review. Keep on targeted re-review.'));
     const why=field();choose.append(line('Reason for material or uncertain change',why),button('Hold for targeted re-review',()=>{if(!why.value.trim())return warn('Enter a reason.');return decide({kind:'uncertain',reason:why.value.trim()});}),button('Record material change',()=>{if(!why.value.trim())return warn('Enter a reason.');return decide({kind:'material',reason:why.value.trim()});}));host.append(choose);
    }
    if(c.reviewApplicability==='proposed_equivalent'&&!c.ownerChecked){
     const confirm=field('checkbox');host.append(line('I checked this exact archived image pair and documented media-only evidence',confirm),button('Record new private owner check',()=>{if(viewedCandidate!==c.candidateId){return warn('Compare the preserved pair before recording a new owner check.');}if(!confirm.checked){return warn('Explicit owner confirmation required.');}return decide({kind:'owner_check',confirmExactVersion:true});}));
    }
   }
   if(c.current&&!uncertain&&!pendingDecision&&c.reviewApplicability!=='revoked'){
    const revoke=el('details');revoke.append(el('summary','Withdraw candidate authority'));const why=field();revoke.append(line('Reason',why),button('Revoke this proposal',()=>{if(!why.value.trim())return warn('Enter a revocation reason.');return decide({kind:'revoke',reason:why.value.trim()});}));host.append(revoke);
   }
  }
  async function stage(req){
   if(busy)return;busy=true;
   try{const r=await api.stage(req.body);
    if(r?.publishesToLearners!==false||(r.status!=='private_candidate'&&r.status!=='identical')||(r.status==='private_candidate'&&(r.requestId!==req.requestId||r.oldSha256!==req.oldSha256||r.newSha256!==req.newSha256||!SHA.test(r.candidateId??''))))throw Error('Receipt mismatch');
    data=await load();uncertain=null;picked=null;message=r.status==='identical'?'Identical bytes; no revision created.':'Saved private image candidate. Active question and past review unchanged.';
   }catch{uncertain=req;message='Response uncertain. Reconcile the exact request before retrying.';}
   finally{busy=false;render();}
  }
  if(uncertain){
   host.append(button('Reconcile the interrupted save',async()=>{
    if(busy)return;busy=true;try{data=await load();const result=mediaRetryState(data,uncertain,identity);
     if(result==='saved'){uncertain=null;picked=null;message='Exact request found in private version history. No retry needed.';}
     else if(result==='conflict'){uncertain=null;picked=null;message='A different or newer candidate exists. Reopen the current record before preparing another version.';}
     else {uncertain.reconciled=true;message='No receipt found and previous candidate unchanged. You may retry this exact request.';}
    }catch{message='Reconciliation unavailable. Do not retry.';}finally{busy=false;render();}
   }));
   if(uncertain.reconciled)host.append(button('Retry identical request',()=>stage(uncertain)));
  }else if(picked&&originalSha&&data&&!pendingDecision){
   const old=field(),fresh=field(),permission=field('checkbox');
   const form=el('div');form.append(el('p','Save the different bytes as a private proposal; both old and new bytes are preserved.'),line('Old image private-storage authority reference',old),line('Replacement private-storage authority reference',fresh),line('I confirm authorized private processing and storage for both exact images',permission),button('Save private image candidate',async()=>{
    if(busy)return;
    if(!permission.checked||!old.value.trim()||!fresh.value.trim()){return warn('Both source references and private-storage confirmation are required.');}
    const bytes=picked,requestId=crypto.randomUUID(),expectedPrevious=data.current?.candidateId??null;busy=true;
    let newSha,body;try{newSha=await hash(bytes);body={input:{...identity,oldSha256:originalSha,expectedPrevious,requestId,oldAuthorityRef:old.value.trim(),newAuthorityRef:fresh.value.trim(),confirmPrivateStorage:true},bytesBase64:encodeMediaBytes(bytes)};}catch{message='Could not prepare candidate.';busy=false;return render();}
    busy=false;return stage({requestId,oldSha256:originalSha,newSha256:newSha,expectedPrevious,body});
   }));host.append(form);
  }
  host.append(button('Refresh private history',refresh));
 }
 void refresh();
 return {async original(bytes){originalSha=await hash(bytes);render();},candidate(bytes){picked=bytes;render();},dispose(){closed=true;cleanup.disconnect();clearUrls();host.remove();}};
}
