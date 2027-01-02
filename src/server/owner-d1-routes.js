import {assignmentDesk,returnUnanswered} from '../adapters/d1-assignment-desk.js';
// owner-api concept routes on D1 (ADR-165). Same paths, body limits, checks and error codes as
// the owner-api edge function (index.ts, _shared/concept-*.js, foundation-edits.js, nmc-preview.ts).
// The caller has already run the sign-in, runtime-access, Admin and two-factor gate.
// Pinned GitHub data (foundation registry, NMC batch and preview files) is injected through deps,
// so these routes do not depend on where or how those files are fetched.
import { validateIdentityEdit, validateObjectiveEdit, sha256Text } from '../domain/foundation-edits.js';
import { validateConceptAcceptance } from '../domain/concept-acceptance.js';
import { validateConceptDraft } from '../domain/concept-drafts.js';
import { parseAcceptRequest, batchAcceptInput, batchSummary, revisionAcceptInput, revisionSummary, validateBatch } from '../domain/nmc-concept-batch.js';
import { parsePreviewFilters, previewPage } from '../domain/nmc-admin-learner-preview.js';
import { reportRoutes, ReportError } from './owner-d1-reports.js';
import { learnerRoutes, LearnerRouteError } from './owner-d1-learners.js';
import {PrivateMediaError,stagePrivateMedia,recordPrivateMediaDecision,listPrivateMediaCandidates,readPrivateMediaBytes} from '../adapters/d1-private-media-revisions.js';
import {MAX_IMAGE_BYTES} from '../domain/recalled-images.js';
import { recalledQuestionRoutes } from './recalled-question-routes.js';
import { originalOwnerBatches, originalOwnerBank, originalOwnerList, originalOwnerDetail, originalAssign, originalWithdraw } from '../adapters/d1-original-review.js';
import {getPreviewEditor,savePreviewEditor,setPreviewCreditVisibility,ownerPreviewMedia} from '../adapters/d1-preview-question-editor.js';
import {changeReviewAccess,ownerDecision,PrivateEditorError,getPrivateEditor,savePrivateRevision,setPrivateCreditVisibility} from '../adapters/d1-private-question-editor.js';
import { HeldReviewError, heldOwnerList, heldOwnerReviewers, heldOwnerDetail, ownerHeldMedia, heldAssign, heldAssignPreview, heldAssignAllChunk, heldWithdraw } from '../adapters/d1-held-review.js';
import { ConceptError, editConceptIdentity, reviseObjectiveWording, acceptConceptDraft, saveConceptDraft, inspectConceptDrafts, acceptConceptBatch, reviseConceptSubjects } from '../adapters/d1-concepts.js';

export class OwnerError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new OwnerError(status, code); };
const messageOf = (error) => (error instanceof ConceptError ? error.code : String(error?.message ?? ''));

// owner-api routePath: the path after the last "owner-api" segment.
export function ownerPath(url) {
  const parts = url.pathname.split('/').filter(Boolean);
  const i = parts.lastIndexOf('owner-api');
  return i < 0 ? null : `/${parts.slice(i + 1).join('/')}`;
}

// owner-api jsonBody: declared and actual size, JSON content type, empty body = {}.
async function jsonBody(request, maxBytes = 16384) {
  if (Number(request.headers.get('content-length') || 0) > maxBytes) fail(413, 'body_too_large');
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) fail(415, 'json_required');
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) fail(413, 'body_too_large');
  let value; try { value = JSON.parse(text || '{}'); } catch { fail(400, 'invalid_json'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'invalid_json');
  return value;
}

// Large media POSTs are bounded even when the client omits Content-Length.
async function boundedMediaJson(request,maxBytes){
 if(Number(request.headers.get('content-length')||0)>maxBytes)fail(413,'body_too_large');
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail(415,'json_required');
 if(!request.body)fail(400,'invalid_json');
 const reader=request.body.getReader(),chunks=[];let n=0;
 while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>maxBytes){await reader.cancel().catch(()=>{});fail(413,'body_too_large');}chunks.push(value);}
 const bytes=new Uint8Array(n);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
 try{const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!data||typeof data!=='object'||Array.isArray(data))fail(400,'invalid_json');return data;}catch(e){if(e instanceof OwnerError)throw e;fail(400,'invalid_json');}
}

// foundation-edits.js mapError.
function mapEditError(error, codes, invalid) {
  const code = codes.find((x) => messageOf(error).includes(x));
  fail(code === 'content_admin_required' ? 403 : code?.endsWith('_not_found') ? 404 : code === invalid ? 400 : code ? 409 : 503, code || invalid.replace('_invalid', '_unavailable'));
}
const ACCEPT_CODES = ['content_admin_required', 'concept_accept_not_found', 'concept_accept_request_conflict', 'concept_accept_stale', 'concept_already_accepted', 'concept_accept_target_changed',
  'concept_accept_identity_conflict', 'concept_accept_revision_requires_release', 'concept_accept_invalid', 'concept_accept_catalog_unavailable'];
const DRAFT_CODES = ['content_admin_required', 'concept_draft_not_found', 'concept_draft_request_conflict', 'concept_draft_stale', 'concept_draft_target_changed', 'concept_draft_invalid'];
const uuid = (x) => typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);

// deps: db; foundationData() -> { pack }; nmcBatch() -> { batch, sha256, isRevision }; nmcPreview() -> validated preview data.
export async function ownerRoutes(request, path, deps, auth, now, respond) {
  const db = deps.db; const actor = auth.userId; const url = new URL(request.url); const params = url.searchParams;
  if (!['GET', 'POST'].includes(request.method)) fail(405, 'method_not_allowed');

  if (path === '/concept-identity-edits' || path === '/foundation-objective-edits') {
    const identity = path === '/concept-identity-edits';
    const input = request.method === 'POST' ? await jsonBody(request, 16384) : undefined;
    if (request.method !== 'POST') fail(405, 'method_not_allowed');
    if (identity) {
      if (params.size) fail(400, 'concept_edit_invalid');
      let checked; try { checked = validateIdentityEdit(input); } catch { fail(400, 'concept_edit_invalid'); }
      try { return respond(200, await editConceptIdentity(db, { actor, input: checked, now })); } catch (e) {
        mapEditError(e, ['content_admin_required', 'concept_edit_not_found', 'concept_edit_request_conflict', 'concept_edit_stale', 'concept_edit_no_change',
          'concept_edit_identity_conflict', 'concept_edit_learner_visible', 'concept_edit_invalid'], 'concept_edit_invalid');
      }
    }
    if (params.size) fail(400, 'objective_edit_invalid');
    let checked; try { checked = validateObjectiveEdit(input); } catch { fail(400, 'objective_edit_invalid'); }
    let pack; try { ({ pack } = await deps.foundationData()); } catch { fail(503, 'objective_edit_unavailable'); }
    const row = pack.objectives.find((r) => r.objective.objectiveVersionId === checked.objectiveVersionId);
    if (!row) fail(404, 'objective_edit_not_found');
    let latest; try { latest = await db.prepare('SELECT wording_sha256 FROM foundation_objective_current_wordings WHERE objective_version_id = ?').bind(checked.objectiveVersionId).first(); } catch { fail(503, 'objective_edit_unavailable'); }
    const current = latest?.wording_sha256 || await sha256Text(row.wording);
    if (checked.baseWordingSha256 !== current) fail(409, 'objective_edit_stale');
    try { return respond(200, await reviseObjectiveWording(db, { actor, input: checked, now })); } catch (e) {
      mapEditError(e, ['content_admin_required', 'objective_edit_request_conflict', 'objective_edit_stale', 'objective_edit_no_change', 'objective_edit_invalid'], 'objective_edit_invalid');
    }
  }

  if (path === '/concept-draft-accept') {
    const input = request.method === 'POST' ? await jsonBody(request, 8192) : undefined;
    if (request.method !== 'POST') fail(405, 'method_not_allowed');
    if (params.size) fail(400, 'concept_accept_invalid');
    let checked; try { checked = validateConceptAcceptance(input); } catch { fail(400, 'concept_accept_invalid'); }
    try { return respond(200, await acceptConceptDraft(db, { actor, input: checked, now })); } catch (e) {
      const code = ACCEPT_CODES.find((x) => messageOf(e).includes(x));
      fail(code === 'content_admin_required' ? 403 : code === 'concept_accept_not_found' ? 404 : code === 'concept_accept_invalid' ? 400
        : code === 'concept_accept_catalog_unavailable' || !code ? 503 : 409, code || 'concept_accept_unavailable');
    }
  }

  if (path === '/concept-drafts' || path.startsWith('/concept-drafts/')) {
    const match = /^\/concept-drafts(?:\/([a-fA-F0-9-]{36}))?$/.exec(path);
    if (!match) fail(404, 'not_found');
    const proposalId = match[1] || null;
    const input = request.method === 'POST' ? await jsonBody(request, 262144) : undefined;
    if (request.method === 'POST' && proposalId) fail(405, 'method_not_allowed');
    for (const key of params.keys()) if (!['offset', 'revision'].includes(key) || params.getAll(key).length !== 1) fail(400, 'concept_draft_invalid');
    if (proposalId && !uuid(proposalId)) fail(400, 'concept_draft_invalid');
    let run;
    if (request.method === 'GET') {
      const offset = params.get('offset') || '0'; const revision = params.get('revision');
      if (!/^(0|[1-9]\d{0,4})$/.test(offset) || Number(offset) > 50000 || (revision && !/^[1-9]\d{0,3}$|^10000$/.test(revision)) || (!proposalId && revision) || (proposalId && params.has('offset'))) fail(400, 'concept_draft_invalid');
      run = () => inspectConceptDrafts(db, { actor, proposalId, revision: revision ? Number(revision) : null, offset: Number(offset) });
    } else {
      if (params.size) fail(400, 'concept_draft_invalid');
      let checked; try { checked = validateConceptDraft(input); } catch { fail(400, 'concept_draft_invalid'); }
      run = () => saveConceptDraft(db, { actor, input: checked, now });
    }
    try { return respond(200, await run()); } catch (e) {
      const code = DRAFT_CODES.find((x) => messageOf(e).includes(x));
      fail(code === 'content_admin_required' ? 403 : code === 'concept_draft_not_found' ? 404 : code === 'concept_draft_invalid' ? 400 : code ? 409 : 503, code || 'concept_draft_unavailable');
    }
  }

  if (path === '/nmc-preview' || path.startsWith('/nmc-preview/')) return nmcPreviewRoutes(request, path, url, deps, actor, now, respond, auth);
  try {
    return (await reportRoutes(request, path, deps, auth, now, respond, jsonBody)) ?? (await learnerRoutes(request, path, deps, auth, now, respond, jsonBody));
  } catch (e) { if (e instanceof ReportError || e instanceof LearnerRouteError) fail(e.status, e.code); throw e; }
}

// nmc-preview.ts: Admin learner preview page, pinned concept batch status and acceptance.
async function nmcPreviewRoutes(request, path, url, deps, actor, now, respond, auth) {
  const db = deps.db;
  const sub = path.slice('/nmc-preview'.length) || '/';
  // Private media candidates, never active replacements or publication. Existing Admin/MFA gate.
  if(sub.startsWith('/question-media/')){
    const bucket=deps.recalledMedia??null,keys=[...url.searchParams.keys()].sort().join(',');
    try{
      if(request.method==='GET'&&sub==='/question-media/list'){
        if(keys!=='lane,position,questionId,role,versionRef'||!/^[0-5]$/.test(url.searchParams.get('position')??''))fail(400,'private_media_invalid');
        const x=Object.fromEntries(url.searchParams);x.position=Number(x.position);
        return respond(200,await listPrivateMediaCandidates(db,bucket,x));
      }
      if(request.method==='GET'&&sub==='/question-media/bytes'){
        if(keys!=='candidateId,side')fail(400,'private_media_invalid');
        const data=await readPrivateMediaBytes(db,bucket,url.searchParams.get('candidateId'),url.searchParams.get('side'));
        const h=new Headers(respond(200,{}).headers);h.set('Content-Type',data.mime);h.set('Cache-Control','private, no-store');h.set('X-Content-Type-Options','nosniff');
        return new Response(data.bytes,{status:200,headers:h});
      }
      if(request.method==='POST'&&!url.search&&sub==='/question-media/stage'){
        const body=await boundedMediaJson(request,4*Math.ceil(MAX_IMAGE_BYTES/3)+8192);
        if(Object.keys(body).sort().join(',')!=='bytesBase64,input'||typeof body.bytesBase64!=='string'||body.bytesBase64.length>4*Math.ceil(MAX_IMAGE_BYTES/3)||body.bytesBase64.length<4||body.bytesBase64.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(body.bytesBase64))fail(400,'private_media_invalid');
        let bytes;try{const binary=atob(body.bytesBase64);if(btoa(binary)!==body.bytesBase64)fail(400,'private_media_invalid');bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));}catch{fail(400,'private_media_invalid');}
        return respond(200,await stagePrivateMedia(db,bucket,body.input,bytes,actor,now));
      }
      if(request.method==='POST'&&!url.search&&sub==='/question-media/decision')return respond(200,await recordPrivateMediaDecision(db,bucket,await jsonBody(request,8192),actor,now));
      fail(404,'route_not_found');
    }catch(e){if(e instanceof PrivateMediaError||e instanceof PrivateEditorError)fail(e.status,e.code);if(e instanceof OwnerError)throw e;fail(503,'private_media_unavailable');}
  }
  // Binary owner-only media uses the same Admin/MFA gate and CORS as the JSON routes.
  if(sub==='/held-review/owner-media'||sub==='/question-editor/preview-media'){
    if(request.method!=='GET')fail(405,'method_not_allowed');
    try{
      const data=await (sub==='/held-review/owner-media'?ownerHeldMedia:ownerPreviewMedia)(db,url,deps.recalledMedia);
      const headers=new Headers(respond(200,{}).headers);
      headers.set('Content-Type',data.mime);headers.set('Cache-Control','private, no-store');headers.set('X-Content-Type-Options','nosniff');
      return new Response(data.bytes,{status:200,headers});
    }catch(e){if(e instanceof HeldReviewError||e instanceof PrivateEditorError)fail(e.status,e.code);if(e instanceof OwnerError)throw e;fail(503,'owner_media_unavailable');}
  }
  // Unified editor is a private owner route. No publication or learner write.
  if(sub==='/question-editor/assignments'||sub==='/question-editor/return'||sub==='/question-editor/access'||sub==='/question-editor/decision'||sub==='/question-editor/transfer'){
    const params=url.searchParams;
    if(auth.aal!=='aal2'||!uuid(actor)||actor!==deps.decisionOwner)fail(403,'decision_owner_required');
    try{
      if(sub.endsWith('/assignments')){
        if(request.method!=='GET'||[...params.keys()].length!==new Set(params.keys()).size)fail(400,'invalid_scope');
        return respond(200,await assignmentDesk(db,Object.fromEntries(params),now));
      }
      if(request.method==='GET'&&sub.endsWith('/decision')){
        if([...params.keys()].length!==new Set(params.keys()).size)fail(400,'invalid_identity');
        return respond(200,await ownerDecision(db,{importId:null,...Object.fromEntries(params)},actor));
      }
      if(request.method!=='POST'||url.search)fail(400,'invalid_action');
      const x=await jsonBody(request,8192);
      if(sub.endsWith('/return'))return respond(200,await returnUnanswered(db,x,actor,now));
      if(sub.endsWith('/access'))return respond(200,await changeReviewAccess(db,x,actor,now));
      if(sub.endsWith('/decision'))return respond(200,await ownerDecision(db,x,actor,true));
      if(!x||Object.keys(x).sort().join(',')!=='assignmentId,confirm,digest,lane,plan,reason'||x.confirm!==true||
          !Number.isSafeInteger(x.assignmentId)||x.assignmentId<1||typeof x.reason!=='string'||!x.reason.trim()||x.reason.length>400||
          !['held','original'].includes(x.lane)||typeof x.digest!=='string'||!/^[a-f0-9]{64}$/.test(x.digest))fail(400,'invalid_transfer');
      const result=await (x.lane==='held'?heldAssign:originalAssign)(db,x.plan,actor,now,x);
      return respond(200,{contractId:'private-transfer-v1',withdrawn:x.assignmentId,replacement:result.receipts[0],privateOnly:true});
    }catch(e){
      if(e instanceof OwnerError)throw e;
      if(e instanceof PrivateEditorError||e instanceof HeldReviewError)fail(e.status,e.code);
      if([400,403,404,409].includes(e.status))fail(e.status,'transfer_refused');
      fail(503,'private_action_unavailable');
    }
  }
  if(sub==='/question-editor'||sub==='/question-editor/visibility'||sub==='/question-editor/preview'||sub==='/question-editor/preview/visibility'){
    try{
      if(sub==='/question-editor/preview/visibility'&&request.method==='POST'&&!url.search)return respond(200,await setPreviewCreditVisibility(db,await jsonBody(request,8192),actor,now));
      if(sub==='/question-editor/preview'){
        if(request.method==='GET'&&[...url.searchParams.keys()].join() === 'questionVersionId')return respond(200,await getPreviewEditor(db,url.searchParams.get('questionVersionId')));
        if(request.method==='POST'&&!url.search)return respond(200,await savePreviewEditor(db,await jsonBody(request,262144),actor,now));
        fail(400,'private_editor_invalid_identity');
      }
      if(request.method==='GET'&&sub==='/question-editor'){
        const got=[...url.searchParams.keys()];if(got.some(k=>!['lane','questionId','importId','version'].includes(k))||new Set(got).size!==got.length)fail(400,'private_editor_invalid_identity');
        return respond(200,await getPrivateEditor(db,{lane:url.searchParams.get('lane'),questionId:url.searchParams.get('questionId'),importId:url.searchParams.get('importId'),version:url.searchParams.get('version')}));
      }
      if(request.method==='POST'&&!url.search)return respond(200,await (sub.endsWith('/visibility')?setPrivateCreditVisibility(db,await jsonBody(request,8192),actor,now):savePrivateRevision(db,await jsonBody(request,262144),actor,now)));
      fail(404,'route_not_found');
    }catch(e){if(e instanceof PrivateEditorError)fail(e.status,e.code);if(e instanceof OwnerError)throw e;fail(503,'private_editor_unavailable');}
  }
  // Original draft review is the same Admin/MFA-gated desk, but never promotes an import.
  if (sub.startsWith('/original-review/')) {
    try {
      if (request.method === 'GET' && sub === '/original-review/batches') return respond(200, await originalOwnerBatches(db,url));
      if (request.method === 'GET' && sub === '/original-review/bank') return respond(200, await originalOwnerBank(db,url));
      if (request.method === 'GET' && sub === '/original-review/list') return respond(200, await originalOwnerList(db,url));
      if (request.method === 'GET' && sub === '/original-review/detail') return respond(200, await originalOwnerDetail(db,url));
      if (request.method === 'GET' && sub === '/original-review/reviewers' && !url.search) return respond(200, await heldOwnerReviewers(db,now));
      if (request.method === 'POST' && !url.search && sub === '/original-review/assign') return respond(200, await originalAssign(db,await jsonBody(request,8192),actor,now));
      if (request.method === 'POST' && !url.search && sub === '/original-review/withdraw') return respond(200, await originalWithdraw(db,await jsonBody(request,2048),actor,now));
      fail(404,'route_not_found');
    } catch(e) {
      if(e instanceof HeldReviewError) fail(e.status,e.code);
      if(e instanceof OwnerError) throw e;
      fail(503,'original_review_unavailable');
    }
  }
  // Held-draft review is owner-gated; independent from catalogue promotion and release.
  if (sub.startsWith('/held-review/')) {
    try {
      if (request.method === 'GET' && sub === '/held-review/list') return respond(200, await heldOwnerList(db, url));
      if (request.method === 'GET' && sub === '/held-review/reviewers' && !url.search) return respond(200, await heldOwnerReviewers(db, now));
      if (request.method === 'GET' && sub === '/held-review/detail') return respond(200, await heldOwnerDetail(db, url));
      if (request.method === 'POST' && !url.search && sub === '/held-review/assign') return respond(200, await heldAssign(db, await jsonBody(request, 8192), actor, now));
      if (request.method === 'POST' && !url.search && sub === '/held-review/assign-preview') return respond(200, await heldAssignPreview(db, await jsonBody(request, 2048), now));
      if (request.method === 'POST' && !url.search && sub === '/held-review/assign-all') return respond(200, await heldAssignAllChunk(db, await jsonBody(request, 2048), actor, now));
      if (request.method === 'POST' && !url.search && sub === '/held-review/withdraw') return respond(200, await heldWithdraw(db, await jsonBody(request, 2048), actor, now));
      fail(404, 'route_not_found');
    } catch (e) {
      if (e instanceof HeldReviewError) fail(e.status, e.code);
      if (e instanceof OwnerError) throw e;
      fail(503, 'held_review_unavailable');
    }
  }
  const recalled = await recalledQuestionRoutes(request, sub, url, db, actor, respond, fail, jsonBody, now, deps.recalledMedia ?? null, deps.signin ?? null);
  if (recalled) return recalled;
  // ADR-193: a batchId other than the pinned batch is read from content_concept_staged_batches and
  // checked against its stored SHA-256 before use; a missing or altered staged batch fails closed.
  const loadBatch = async (batchId) => {
    const pinned = await deps.nmcBatch();
    if (!batchId || batchId === pinned.batch.batchId) return pinned;
    if (typeof batchId !== 'string' || !/^[a-z0-9][a-z0-9:._-]{0,119}$/.test(batchId)) fail(400, 'batch_invalid');
    let row; try { row = await db.prepare('SELECT document, batch_sha256 FROM content_concept_staged_batches WHERE batch_id = ?').bind(batchId).first(); } catch { fail(503, 'batch_state_unavailable'); }
    if (!row) fail(404, 'batch_not_found');
    if (await sha256Text(row.document) !== row.batch_sha256) fail(409, 'batch_digest_mismatch');
    let batch; try { batch = validateBatch(JSON.parse(row.document)); } catch { fail(409, 'batch_invalid'); }
    if (batch.batchId !== batchId) fail(409, 'batch_invalid');
    return { batch, sha256: row.batch_sha256, isRevision: false };
  };
  if (sub === '/staged-batches' && request.method === 'GET') {
    if ([...url.searchParams.keys()].length) fail(400, 'batch_invalid');
    let rows; try { rows = (await db.prepare('SELECT s.batch_id, s.staged_at, a.accepted_at, a.item_count FROM content_concept_staged_batches s LEFT JOIN content_concept_batch_acceptances a ON a.batch_id = s.batch_id ORDER BY s.batch_id').all()).results ?? []; } catch { fail(503, 'batch_state_unavailable'); }
    return respond(200, { contractId: 'nmc-concept-staged-batches-v1', batches: rows.map((r) => ({ batchId: r.batch_id, stagedAt: r.staged_at, acceptedAt: r.accepted_at ?? null, items: r.item_count ?? null })) });
  }
  // ADR-194: Admin uploads a batch file to stage it. Staging creates no identity; the stored text is the
  // canonical JSON of the validated batch and its SHA-256, so the accept route can recheck both.
  if (sub === '/staged-batches' && request.method === 'POST') {
    const body = await jsonBody(request, 1024 * 1024);
    if (Object.keys(body).length !== 1 || !body.batch || typeof body.batch !== 'object') fail(400, 'batch_invalid');
    let batch; try { batch = validateBatch(body.batch); } catch { fail(400, 'batch_invalid'); }
    if (!/^[a-z0-9][a-z0-9:._-]{0,119}$/.test(batch.batchId) || !batch.concepts.length || batch.concepts.length > 300) fail(400, 'batch_invalid');
    if (batch.learnerActivation !== false || batch.clinicalApproval !== false) fail(400, 'batch_invalid');
    const text = JSON.stringify(body.batch);
    const sha = await sha256Text(text);
    try {
      const done = await db.prepare('SELECT 1 FROM content_concept_batch_acceptances WHERE batch_id = ?').bind(batch.batchId).first();
      if (done) fail(409, 'batch_already_accepted');
      const existing = await db.prepare('SELECT batch_sha256 FROM content_concept_staged_batches WHERE batch_id = ?').bind(batch.batchId).first();
      if (existing) {
        if (existing.batch_sha256 === sha) return respond(200, { status: 'batch_already_staged', batchId: batch.batchId, sha256: sha, concepts: batch.concepts.length });
        fail(409, 'batch_id_conflict');
      }
      await db.prepare('INSERT INTO content_concept_staged_batches (batch_id, batch_sha256, document, staged_by) VALUES (?, ?, ?, ?)').bind(batch.batchId, sha, text, actor).run();
    } catch (e) { if (e instanceof OwnerError) throw e; fail(503, 'batch_state_unavailable'); }
    return respond(201, { status: 'batch_staged', batchId: batch.batchId, sha256: sha, concepts: batch.concepts.length });
  }
  // ADR-195: AI-draft prerequisite links stored in D1. Upload replaces rows by (prerequisite, concept);
  // both ids must be accepted identities; cycles are refused. Read returns links for one concept.
  if (sub === '/prerequisite-drafts' && request.method === 'POST') {
    const body = await jsonBody(request, 2 * 1024 * 1024);
    const links = body?.links, source = body?.source;
    if (Object.keys(body).length !== 2 || !Array.isArray(links) || !links.length || links.length > 5000 || typeof source !== 'string' || !/^[a-z0-9][a-z0-9:._ -]{0,119}$/i.test(source)) fail(400, 'prerequisites_invalid');
    const rows = links.map((l) => {
      if (!l || typeof l !== 'object' || Object.keys(l).some((k) => !['prerequisiteConceptId', 'conceptId', 'strength', 'reason'].includes(k))) fail(400, 'prerequisites_invalid');
      const { prerequisiteConceptId: a, conceptId: b, strength, reason } = l;
      if (typeof a !== 'string' || typeof b !== 'string' || a === b || !/^C-[0-9a-f-]{36}$/.test(a) || !/^C-[0-9a-f-]{36}$/.test(b) || !['essential', 'helpful'].includes(strength) || typeof reason !== 'string' || !reason.trim() || reason.length > 400) fail(400, 'prerequisites_invalid');
      return [a, b, strength, reason.trim()];
    });
    const ids = [...new Set(rows.flatMap((r) => [r[0], r[1]]))];
    const known = new Set();
    try {
      for (let i = 0; i < ids.length; i += 90) {
        const part = ids.slice(i, i + 90);
        const res = await db.prepare(`SELECT DISTINCT concept_id FROM content_concept_identity_names WHERE concept_id IN (${part.map(() => '?').join(',')})`).bind(...part).all();
        for (const r of res.results ?? []) known.add(r.concept_id);
      }
    } catch { fail(503, 'prerequisites_unavailable'); }
    const unknown = ids.filter((x) => !known.has(x));
    if (unknown.length) return respond(400, { error: 'prerequisites_unknown_concepts', unknown: unknown.slice(0, 20), count: unknown.length });
    let existing; try { existing = (await db.prepare('SELECT prerequisite_concept_id a, concept_id b FROM content_concept_prerequisite_drafts').all()).results ?? []; } catch { fail(503, 'prerequisites_unavailable'); }
    const graph = new Map();
    const key = (a, b) => a + '>' + b;
    const incoming = new Set(rows.map((r) => key(r[0], r[1])));
    for (const e of existing) if (!incoming.has(key(e.a, e.b))) (graph.get(e.a) ?? graph.set(e.a, []).get(e.a)).push(e.b);
    for (const r of rows) (graph.get(r[0]) ?? graph.set(r[0], []).get(r[0])).push(r[1]);
    const state = new Map();
    const cyclic = (u) => { state.set(u, 1); for (const v of graph.get(u) ?? []) { if (state.get(v) === 1) return true; if (!state.has(v) && cyclic(v)) return true; } state.set(u, 2); return false; };
    for (const u of graph.keys()) if (!state.has(u) && cyclic(u)) fail(409, 'prerequisites_cycle');
    try {
      const stmt = db.prepare('INSERT OR REPLACE INTO content_concept_prerequisite_drafts (prerequisite_concept_id, concept_id, strength, reason, source, staged_by) VALUES (?, ?, ?, ?, ?, ?)');
      for (let i = 0; i < rows.length; i += 100) await db.batch(rows.slice(i, i + 100).map((r) => stmt.bind(r[0], r[1], r[2], r[3], source, actor)));
    } catch { fail(503, 'prerequisites_unavailable'); }
    return respond(200, { status: 'prerequisites_staged', links: rows.length, source });
  }
  // ADR-197: single-parent drafts. Upload replaces a concept's parent; ids must be accepted identities;
  // parent chains must not loop.
  if (sub === '/parent-drafts' && request.method === 'POST') {
    const body = await jsonBody(request, 1024 * 1024);
    const links = body?.links, source = body?.source;
    if (Object.keys(body).length !== 2 || !Array.isArray(links) || !links.length || links.length > 5000 || typeof source !== 'string' || !/^[a-z0-9][a-z0-9:._ -]{0,119}$/i.test(source)) fail(400, 'parents_invalid');
    const idRe = /^C-[0-9a-f-]{36}$/;
    const rows = links.map((l) => {
      if (!l || typeof l !== 'object' || Object.keys(l).some((k) => !['conceptId', 'parentConceptId'].includes(k)) || !idRe.test(l.conceptId) || !idRe.test(l.parentConceptId) || l.conceptId === l.parentConceptId) fail(400, 'parents_invalid');
      return [l.conceptId, l.parentConceptId];
    });
    if (new Set(rows.map((r) => r[0])).size !== rows.length) fail(400, 'parents_invalid');
    const ids = [...new Set(rows.flat())];
    const known = new Set();
    try {
      for (let i = 0; i < ids.length; i += 90) {
        const part = ids.slice(i, i + 90);
        const res = await db.prepare(`SELECT DISTINCT concept_id FROM content_concept_identity_names WHERE concept_id IN (${part.map(() => '?').join(',')})`).bind(...part).all();
        for (const r of res.results ?? []) known.add(r.concept_id);
      }
    } catch { fail(503, 'parents_unavailable'); }
    const unknown = ids.filter((x) => !known.has(x));
    if (unknown.length) return respond(400, { error: 'parents_unknown_concepts', unknown: unknown.slice(0, 20), count: unknown.length });
    let existing; try { existing = (await db.prepare('SELECT concept_id c, parent_concept_id p FROM content_concept_parent_drafts').all()).results ?? []; } catch { fail(503, 'parents_unavailable'); }
    const parent = new Map(existing.map((e) => [e.c, e.p]));
    for (const [c, p] of rows) parent.set(c, p);
    for (const start of parent.keys()) { const seen = new Set(); let c = start; while (parent.has(c)) { if (seen.has(c)) fail(409, 'parents_cycle'); seen.add(c); c = parent.get(c); } }
    try {
      const stmt = db.prepare('INSERT OR REPLACE INTO content_concept_parent_drafts (concept_id, parent_concept_id, source, staged_by) VALUES (?, ?, ?, ?)');
      for (let i = 0; i < rows.length; i += 100) await db.batch(rows.slice(i, i + 100).map((r) => stmt.bind(r[0], r[1], source, actor)));
    } catch { fail(503, 'parents_unavailable'); }
    return respond(200, { status: 'parents_staged', links: rows.length, source });
  }
  if (sub === '/prerequisite-drafts' && request.method === 'GET') {
    const keys = [...url.searchParams.keys()];
    if (keys.some((k) => k !== 'q') || url.searchParams.getAll('q').length > 1) fail(400, 'prerequisites_invalid');
    const q = (url.searchParams.get('q') || '').trim().toLowerCase().replace(/\s+/g, ' ');
    try {
      const total = (await db.prepare('SELECT count(*) n FROM content_concept_prerequisite_drafts').first())?.n ?? 0;
      if (!q) return respond(200, { contractId: 'concept-prerequisite-drafts-v1', total, concept: null });
      if (q.length > 240) fail(400, 'prerequisites_invalid');
      const hit = await db.prepare('SELECT concept_id FROM content_concept_identity_names WHERE name_norm = ? LIMIT 1').bind(q).first();
      if (!hit) return respond(200, { contractId: 'concept-prerequisite-drafts-v1', total, concept: null });
      const id = hit.concept_id;
      const label = `(SELECT json_extract(accepted_document,'$.label') FROM content_concept_current_identities i WHERE i.concept_id = %)`;
      const after = (await db.prepare(`SELECT prerequisite_concept_id conceptId, ${label.replace('%', 'prerequisite_concept_id')} label, strength, reason FROM content_concept_prerequisite_drafts WHERE concept_id = ? ORDER BY strength, label`).bind(id).all()).results ?? [];
      const leadsTo = (await db.prepare(`SELECT concept_id conceptId, ${label.replace('%', 'd.concept_id')} label, strength, reason FROM content_concept_prerequisite_drafts d WHERE prerequisite_concept_id = ? ORDER BY strength, label`).bind(id).all()).results ?? [];
      const me = await db.prepare(`SELECT json_extract(accepted_document,'$.label') label FROM content_concept_current_identities WHERE concept_id = ?`).bind(id).first();
      const parentRow = await db.prepare(`SELECT parent_concept_id conceptId, ${label.replace('%', 'parent_concept_id')} label FROM content_concept_parent_drafts WHERE concept_id = ?`).bind(id).first();
      const children = (await db.prepare(`SELECT d.concept_id conceptId, ${label.replace('%', 'd.concept_id')} label FROM content_concept_parent_drafts d WHERE parent_concept_id = ? ORDER BY label`).bind(id).all()).results ?? [];
      return respond(200, { contractId: 'concept-prerequisite-drafts-v1', total, concept: { conceptId: id, label: me?.label ?? q, after, leadsTo, parent: parentRow ?? null, children } });
    } catch (e) { if (e instanceof OwnerError) throw e; fail(503, 'prerequisites_unavailable'); }
  }
  if (sub === '/batch' && request.method === 'GET') {
    const keys = [...url.searchParams.keys()];
    if (keys.some((k) => k !== 'batchId') || url.searchParams.getAll('batchId').length > 1) fail(400, 'batch_invalid');
    const { batch, isRevision } = await loadBatch(url.searchParams.get('batchId'));
    const table = isRevision ? 'content_concept_revision_batches' : 'content_concept_batch_acceptances';
    let done; try { done = await db.prepare(`SELECT batch_id, accepted_at, item_count FROM ${table} WHERE batch_id = ?`).bind(batch.batchId).first(); } catch { fail(503, 'batch_state_unavailable'); }
    return respond(200, isRevision ? revisionSummary(batch, done ?? null) : batchSummary(batch, done ?? null));
  }
  if (sub === '/batch-accept' && request.method === 'POST') {
    const body = await jsonBody(request, 8192);
    const requested = body && typeof body === 'object' && !Array.isArray(body) && typeof body.batchId === 'string' ? body.batchId : null;
    let loaded; try { loaded = await loadBatch(requested); } catch (e) { if (e instanceof OwnerError && e.code === 'batch_not_found') fail(400, 'batch_accept_invalid'); throw e; }
    const { batch, sha256, isRevision } = loaded;
    let decision;
    try { decision = parseAcceptRequest(body, batch.batchId); } catch { fail(400, 'batch_accept_invalid'); }
    try {
      return respond(200, isRevision
        ? await reviseConceptSubjects(db, { actor, input: revisionAcceptInput(batch, sha256, decision), now })
        : await acceptConceptBatch(db, { actor, input: batchAcceptInput(batch, sha256, decision), now }));
    } catch (e) {
      const code = messageOf(e).match(/concept_[a-z_]+/)?.[0] || 'batch_accept_failed';
      fail(code === 'content_admin_required' ? 403 : 409, code);
    }
  }
  if (sub !== '/' || request.method !== 'GET') fail(404, 'not_found');
  let filters;
  try {
    if ([...url.searchParams.keys()].some((k) => url.searchParams.getAll(k).length !== 1)) throw new Error();
    filters = parsePreviewFilters(Object.fromEntries(url.searchParams));
  } catch { fail(400, 'preview_filter_invalid'); }
  const data = await deps.nmcPreview();
  try { return respond(200, previewPage(data, filters)); } catch { fail(400, 'preview_filter_invalid'); }
}
