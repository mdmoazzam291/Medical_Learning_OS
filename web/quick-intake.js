import { pgJsonbSha256, parsePgJson } from '../src/domain/pg-jsonb.js';
import { validateImport } from '../src/domain/content-library.js';
import { validateRecalledQuestion } from '../src/domain/recalled-question.js';
import { checkImageUpload, MAX_IMAGE_BYTES } from '../src/domain/recalled-images.js';

function requireValid(ok, message) { if (!ok) throw new Error(message); }
export async function prepareBatch(file, files) {
  requireValid(file && file.size <= 3145728, 'Choose one JSON file up to 3 MiB.');
  const input = JSON.parse(await file.text());
  if (input?.schemaVersion) {
    requireValid(!files.length && file.size <= 1048576, 'Library manifests require JSON only, up to 1 MiB.');
    const manifest = validateImport(input);
    requireValid(manifest.questions.every(q => !q.origins.some(o => o.kind === 'pyq')), 'Use the held recall format for PYQs.');
    return { manifest, summary: manifest.importId + ' · ' + manifest.questions.length + ' questions · ' + manifest.notes.length + ' notes' };
  }
  const { questions, source, sha256 = {} } = input;
  requireValid(Object.keys(input).every(k => ['questions','source','sha256'].includes(k)) &&
    typeof source === 'string' && /^[a-z0-9][a-z0-9:._ -]{0,119}$/i.test(source) &&
    Array.isArray(questions) && questions.length && questions.length <= 150, 'Expected source and 1–150 recalled questions.');
  const ids = new Set(), paths = new Map();
  for (const q of questions) {
    const {practiceEligible,...doc} = validateRecalledQuestion(q);
    requireValid(!practiceEligible && doc.label === 'Recalled' && doc.completeness === 'recovered_held' && !doc.concepts.length && !doc.explanationImages.length &&
      Array.from(JSON.stringify(doc)).length <= 60000, 'Only private, unbound Recalled drafts with question images only are accepted.');
    requireValid(!ids.has(doc.id), 'Duplicate question ID.');
    ids.add(doc.id);
    for (const path of [...doc.questionImages,...doc.explanationImages]) {
      requireValid(!paths.has(path), 'Shared image paths require separate review.');
      paths.set(path,doc.id);
    }
  }
  requireValid(paths.size <= 300, 'Choose at most 300 original images per batch.');
  requireValid(sha256 && typeof sha256 === 'object' && !Array.isArray(sha256) &&
    Object.keys(sha256).length === paths.size && files.length === paths.size, 'Match every original image and checksum exactly.');
  const images = [];
  for (const f of files) {
    const path = 'assets/' + f.name, id = paths.get(path);
    requireValid(id && f.size <= MAX_IMAGE_BYTES, 'Unexpected, duplicate or oversized image.');
    const bytes = new Uint8Array(await f.arrayBuffer());
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), n=>n.toString(16).padStart(2,'0')).join('');
    requireValid(!checkImageUpload(path,bytes).error && hash === sha256[path], 'Image format or SHA-256 mismatch.');
    images.push({path,id,sha256:hash,file:f});
    paths.delete(path);
  }
  return {body:{questions,source},images,summary:ids.size+' held recalls · '+images.length+' images'};
}

export async function stageBatch(plan, send, record) {
  if (plan.manifest) {
    const expected = await pgJsonbSha256(parsePgJson(JSON.stringify(plan.manifest)));
    const r = await send('content-library-api/imports',{manifest:plan.manifest});
    record(r);
    requireValid(r.contractId === 'content-library-stage-v1' && r.importId === plan.manifest.importId &&
      r.publicationAuthority === false && r.digest === expected && r.status === 'draft', 'Check library receipt and current status.');
    return;
  }
  const base = 'owner-api/nmc-preview/';
  const verify = async (phase, allowed) => {
    const inspect = phase !== 'stage';
    const r = await send(base+'recalled-questions'+(inspect?'/inspect':'/intake'),plan.body);
    record(r);
    requireValid(r.status === (inspect?'inspected':'recalled_questions_staged') &&
      (inspect || (r.eligible === 0 && r.questions === plan.body.questions.length && r.source === plan.body.source)) &&
      Array.isArray(r.receipts) && r.receipts.length === plan.body.questions.length &&
      plan.body.questions.every((q,i)=>r.receipts[i]?.id===q.id && allowed.includes(r.receipts[i].status)), 'Question receipt mismatch.');
  };
  const image = async ({path,id,sha256,file},mode,allowed) => {
    const r = await send(base+'recalled-images/intake?'+new URLSearchParams({path,id,sha256,mode}),mode==='create'?file:null);
    record(r);
    requireValid(r.path===path && r.id===id && r.sha256===sha256 && allowed.includes(r.status),'Image receipt mismatch.');
    return r.status;
  };
  await verify('before',['absent','unchanged']);
  const missing = [];
  for (const item of plan.images) if (await image(item,'inspect',['absent','unchanged'])==='absent') missing.push(item);
  await verify('stage',['inserted','unchanged','reconciled']);
  await verify('after',['unchanged']);
  for (const item of missing) await image(item,'create',['inserted','unchanged']);
  for (const item of plan.images) await image(item,'inspect',['unchanged']);
  if (plan.images.length) await verify('after',['unchanged']);
}

// Question Bank uses the identical importer with an extra origin-selection guard. This
// confirmation neither approves rights nor modifies the server's source authority.
export function assertQuestionIntakeScope(plan,kind,confirm) {
  requireValid(confirm===true,'Confirm that private processing/storage of this exact material is authorized.');
  if(kind==='recalled'){requireValid(plan?.body&&!plan.manifest,'Choose the recalled held-batch format.');return;}
  requireValid(['original','external'].includes(kind)&&plan?.manifest&&!plan.body,'Choose a matching library question manifest.');
  const m=plan.manifest;
  requireValid(m.questions?.length&&!m.notes?.length&&!m.noteQuestionLinks?.length,'Use the content-library import screen for notes or mixed content.');
  requireValid(m.questions.every(q=>Array.isArray(q.origins)&&(kind==='original'?q.origins.length===0:q.origins.length>0&&q.origins.every(o=>o.kind==='platform'))),'Collection selection conflicts with question source metadata.');
}
export function assertQuestionIntakeRelease(kind){
  requireValid(kind!=='external','External QBank private review workflow is not available. Keep this collection on hold; do not relabel it as original.');
}
export async function mountQuickIntake(root, {questionOnly=false}={}) {
  const el = id => root.querySelector('#'+id);
  const controls=el('controls'), status=el('status'), send=el('send'), save=el('save');
  const [{auth},{cloudConfig},{createCloudReview}] = await Promise.all([
    import('./content-library-client.js'),import('./cloud-config.js'),import('../src/adapters/cloud-review.js')]);
  const me = await createCloudReview({...cloudConfig,auth}).me();
  requireValid(me.isAdmin===true,'Admin access required.');
  const post = async (path,body) => {
    const session=await auth.getSession();
    requireValid(session?.accessToken,'Sign in again.');
    const binary = body instanceof File;
    const response=await fetch((cloudConfig.apiUrl||cloudConfig.projectUrl)+'/functions/v1/'+path,{
      method:'POST',cache:'no-store',redirect:'error',
      headers:{apikey:cloudConfig.publishableKey,Authorization:'Bearer '+session.accessToken,
        'Content-Type':binary?'application/octet-stream':'application/json'},
      body:binary?body:JSON.stringify(body)});
    let data;
    try { data=await response.json(); } catch { throw new Error('HTTP '+response.status+' · response unreadable; reconcile before retry.'); }
    if (!response.ok) {
      if (Array.isArray(data?.receipts)) record(data);
      throw new Error('HTTP '+response.status+' · '+(data?.error||'Request failed.'));
    }
    return data;
  };
  let plan, receipts=[], link;
  function record(r) {
    receipts.push(r);
    const text=JSON.stringify(receipts,null,2);
    el('receipts').textContent=text;
    if(link) URL.revokeObjectURL(link);
    save.href=link=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    save.hidden=false;
  }
  controls.disabled=false;
  status.textContent='Choose your files.';
  controls.onchange=()=>{plan=null;send.disabled=true;status.textContent='Validate the selection.';};
  el('check').onclick=async()=>{
    controls.disabled=true;
    send.disabled=true;
    plan=null;
    try {
      plan=await prepareBatch(el('batch').files[0],[...el('assets').files]);
      if(questionOnly)assertQuestionIntakeScope(plan,el('qbank-import-kind').value,el('qbank-import-authority').checked);
      status.textContent=plan.summary+' · Local validation passed.';
      if(questionOnly&&el('qbank-import-kind').value==='external'){status.textContent+=' · External review integration unavailable: staging held.';return;}
      send.disabled=false;
    } catch(e) { plan=null;status.textContent=e.message; }
    finally { controls.disabled=false; }
  };
  send.onclick=async()=>{
    if(!plan || controls.disabled)return;
    if(questionOnly){try{assertQuestionIntakeScope(plan,el('qbank-import-kind').value,el('qbank-import-authority').checked);assertQuestionIntakeRelease(el('qbank-import-kind').value);}catch(e){plan=null;send.disabled=true;status.textContent=e.message;return;}}
    controls.disabled=true;
    receipts=[];save.hidden=true;el('receipts').textContent='';
    status.textContent='Checking and staging…';
    try { await stageBatch(plan,post,record); status.textContent='Private staging verified. Save the receipts.'; }
    catch(e) { status.textContent='Stopped. '+e.message+' Inspect receipts and reconcile before retrying.'; }
    finally { plan=null;send.disabled=true;controls.disabled=false; }
  };
}
if(typeof document!=='undefined'&&typeof location!=='undefined'&&/^\/web\/quick-intake(?:\.html)?$/.test(location.pathname)&&document.querySelector('#main #controls')) {
  mountQuickIntake(document.querySelector('#main')).catch(()=>{document.getElementById('status').textContent='Admin verification failed. Sign in with Admin access and reload.';});
}
