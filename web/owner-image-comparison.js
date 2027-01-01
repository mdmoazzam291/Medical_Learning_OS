import {mountPrivateProposal,imageReady} from './private-media-proposal.js';
import {sniffImageType,MAX_IMAGE_BYTES} from '../src/domain/recalled-images.js';
const valid=b=>b instanceof Uint8Array&&b.length>0&&b.length<=MAX_IMAGE_BYTES&&sniffImageType(b);
export async function compareImageBytes(current,candidate){
 if(!valid(current)||!valid(candidate))throw Error('Unsupported or unavailable image bytes.');
 return current.length===candidate.length&&current.every((v,i)=>v===candidate[i])?'identical':'needs_verification';
}
const element=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
// A local comparison is not a stored revision, source clearance or medical attestation.
export async function mountOwnerImageComparison(root,{title,load,isCurrent=()=>true,privateProposal=null}){
 const section=element('section');section.className='owner-media-comparison';
 const header=element('h4',title),notice=element('p','Loading registered image…');notice.setAttribute('role','status');
 section.append(header,notice);root.append(section);
 let oldUrl=null,newUrl=null,sequence=0,proposal=null;
 const dispose=()=>{sequence++;proposal?.dispose();if(oldUrl)URL.revokeObjectURL(oldUrl);if(newUrl)URL.revokeObjectURL(newUrl);oldUrl=newUrl=null;};
 function active(){return section.isConnected&&isCurrent();}
 const watcher=new MutationObserver(()=>{if(!active()){dispose();watcher.disconnect();}});
 watcher.observe(document.body,{childList:true,subtree:true});
 window.addEventListener('pagehide',()=>{dispose();watcher.disconnect();},{once:true});
 let current;
 try{
  const blob=await load();if(!active())return;
  if(!blob||blob.size>MAX_IMAGE_BYTES)throw Error();
  current=new Uint8Array(await blob.arrayBuffer());if(!valid(current))throw Error();
  if(!active())return;
  const grid=element('div');grid.className='owner-media-grid';
  const shown=element('figure');shown.append(element('figcaption','Registered current image'));
  const img=element('img');img.alt=title;img.src=oldUrl=URL.createObjectURL(new Blob([current],{type:sniffImageType(current)}));shown.append(img);grid.append(shown);
  const candidate=element('figure');candidate.hidden=true;const next=element('img');next.alt='Local replacement candidate';candidate.append(element('figcaption','Proposed clearer copy'),next);grid.append(candidate);
  const file=element('input');file.type='file';file.accept='image/png,image/jpeg,image/webp,image/gif';
  const label=element('label','Compare a clearer copy (local only)');label.append(file);
  notice.textContent='Current stored bytes verified against registry; not proof of historical review authority.';
  section.append(grid,label);
  await imageReady(img);if(!active())return;
  if(privateProposal){proposal=mountPrivateProposal(section,{...privateProposal,alive:active});void proposal.original(current);}
  file.addEventListener('change',async()=>{
   const token=++sequence;if(newUrl)URL.revokeObjectURL(newUrl);newUrl=null;candidate.hidden=true;next.removeAttribute('src');
   proposal?.candidate(null);const f=file.files?.[0];if(!f)return;
   try{if(f.size>MAX_IMAGE_BYTES)throw Error();const bytes=new Uint8Array(await f.arrayBuffer());const result=await compareImageBytes(current,bytes);
    if(!active()||token!==sequence)return;
    if(result==='identical'){notice.textContent='Identical bytes. No new image version or review needed.';return;}
    next.src=newUrl=URL.createObjectURL(new Blob([bytes],{type:sniffImageType(bytes)}));candidate.hidden=false;await imageReady(next);if(!active()||token!==sequence)return;proposal?.candidate(bytes);
    notice.textContent='Different bytes. A clearer copy may retain review only after immutable version and equivalence verification. Active image unchanged; release remains held.';
   }catch{if(active()&&token===sequence){if(newUrl)URL.revokeObjectURL(newUrl);newUrl=null;candidate.hidden=true;next.removeAttribute('src');proposal?.candidate(null);notice.textContent='Invalid or undecodable candidate. No change saved.';}}
  });
 }catch{if(active()){notice.textContent='Image missing, inconsistent or unavailable. Keep on hold; no equivalence decision is possible.';const input=section.querySelector('input[type=file]');if(input)input.disabled=true;if(privateProposal&&!proposal)proposal=mountPrivateProposal(section,{...privateProposal,alive:active});}}
 return dispose;
}


// This is the UI visibility rule for the existing owner check; the server still
// applies all its independent release gates. It never records medical approval.
export function canOwnerCheckPreview(q){
 return q?.status==='admin_preview'&&/^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/.test(q.questionVersionId??'')&&
  !!q.answerOptionId&&Array.isArray(q.images)&&q.images.length===0&&q.review?.reviewed===true&&
  q.review.blocked===false&&q.review.needsYou===false&&Array.isArray(q.review.reviews)&&
  q.review.reviews.some(r=>r.state==='agrees'||r.state==='reviewer_wrong')&&
  !q.review.reviews.some(r=>r.state==='pending');
}
