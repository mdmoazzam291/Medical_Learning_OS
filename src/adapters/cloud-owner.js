import {MAX_IMAGE_BYTES} from '../domain/recalled-images.js';
export class CloudOwnerError extends Error {
  constructor(status, code, body = null) {
    super(code);
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

function cleanApiBase(url) {
  if (typeof url !== 'string' || !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/.test(url.replace(/\/+$/, ''))) throw new Error('invalid_api_url');
  return url.replace(/\/+$/, '');
}
function cleanBase(url) {
  if (typeof url !== 'string' || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) throw new Error('invalid_supabase_url');
  return url.replace(/\/$/, '');
}

export function createCloudOwner({ projectUrl, apiUrl = projectUrl, publishableKey, auth, fetchFn = fetch }) {
  cleanBase(projectUrl);
  // API calls go to apiUrl (ADR-178): the Supabase project today, the content Worker after cutover.
  const base = cleanApiBase(apiUrl);
  if (typeof publishableKey !== 'string' || !publishableKey.startsWith('sb_publishable_')) throw new Error('invalid_publishable_key');
  if (!auth || typeof auth.getSession !== 'function') throw new Error('invalid_auth');

  async function request(path, { method = 'GET', body, retry = true, fn = 'owner-api', binary = false } = {}) {
    const session = await auth.getSession();
    if (!session?.accessToken) throw new CloudOwnerError(401, 'not_authenticated');

    const response = await fetchFn(`${base}/functions/v1/${fn}${path}`, {
      method,
      ...(binary?{cache:'no-store',redirect:'error'}:{}),
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${session.accessToken}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });

    if (response.status === 401 && retry) {
      const refreshed = await auth.getSession({ forceRefresh: true });
      if (refreshed?.accessToken && refreshed.accessToken !== session.accessToken) {
        return request(path, { method, body, retry: false, fn, binary });
      }
    }

    if(binary&&response.ok){
      if(!/^image\/(png|jpeg|webp|gif)$/.test(response.headers.get('content-type')??''))throw new CloudOwnerError(409,'owner_media_unavailable');
      const blob=await response.blob();if(!blob.size||blob.size>MAX_IMAGE_BYTES)throw new CloudOwnerError(409,'owner_media_unavailable');
      return blob;
    }
    let payload = null;
    try { payload = await response.json(); } catch {}
    if (!response.ok) throw new CloudOwnerError(response.status, payload?.error || 'owner_request_failed', payload);
    return payload;
  }

  return {
    dashboard() { return request('/dashboard'); },
    contentIntegrity() { return request('/content-integrity'); },
    conceptDrafts({proposalId = null, revision = null, offset = 0} = {}) { return request('/concept-drafts' + (proposalId ? '/' + encodeURIComponent(proposalId) + (revision ? '?revision=' + revision : '') : '?offset=' + offset)); },
    saveConceptDraft(input) { return request('/concept-drafts', {method: 'POST', body: input}); },
    syllabusBaselineDrafts({baselineId=null,revision=null,offset=0}={}) { return request('/syllabus-baseline-drafts'+(baselineId?'/'+encodeURIComponent(baselineId)+(revision?'?revision='+revision:''):'?offset='+offset)); },
    saveSyllabusBaselineDraft(input) { return request('/syllabus-baseline-drafts',{method:'POST',body:input}); },
    syllabusReviewPreflight({baselineId,revision}) { return request('/syllabus-review-preflight/'+encodeURIComponent(baselineId)+'?revision='+encodeURIComponent(revision)); },
    acceptConceptDraft(input) { return request('/concept-draft-accept', {method: 'POST', body: input}); },
    contentCoverage(filters = {}) { return request('/content-coverage?' + new URLSearchParams(Object.entries(filters).filter(([,v]) => v !== '' && v != null))); },
    conceptBatch(batchId = null) { return request('/nmc-preview/batch' + (batchId ? '?batchId=' + encodeURIComponent(batchId) : '')); },
    stagedConceptBatches() { return request('/nmc-preview/staged-batches'); },
    prerequisiteDrafts(q = '') { return request('/nmc-preview/prerequisite-drafts' + (q ? '?q=' + encodeURIComponent(q) : '')); },
    recalledQuestions(query = {}) { const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v)).toString(); return request('/nmc-preview/recalled-questions' + (q ? '?' + q : '')); },
    recalledEdit(input) { return request('/nmc-preview/recalled-questions/edit', { method: 'POST', body: input }); },
    promoteRecalled() { return request('/nmc-preview/recalled-questions/promote', { method: 'POST', body: {} }); },
    recalledReleaseHistory(after=null) { return request('/nmc-preview/recalled-questions/release-history'+(after===null?'':'?after='+encodeURIComponent(after))); },
    recalledReleaseQueue() { return request('/nmc-preview/recalled-questions/release-queue'); },
    recalledReviewerImage(questionVersionId,role,position) { return request('/nmc-preview/question-editor/preview-media?'+new URLSearchParams({questionVersionId,role,position}),{binary:true}); },
    recalledReviewer(questionVersionId) { return request('/nmc-preview/recalled-questions/reviewer?questionVersionId=' + encodeURIComponent(questionVersionId)); },
    // ADR-249: Founding Reviewers.
    recalledReviewers() { return request('/nmc-preview/recalled-reviewers'); },
    setRecalledReviewer(input) { return request('/nmc-preview/recalled-reviewers', { method: 'POST', body: input }); },
    cancelRecalledInvite(id) { return request('/nmc-preview/recalled-reviewers/invites/cancel', { method: 'POST', body: { id } }); },
    assignRecalledReview(dueDays, preview = false, filter = null, pick = {}) { return request('/nmc-preview/recalled-questions/assign-review', { method: 'POST', body: { dueDays, ...(preview ? { preview: true } : {}), ...(filter ? { filter } : {}), ...(pick.reviewerIds ? { reviewerIds: pick.reviewerIds } : {}), ...(pick.limit ? { limit: pick.limit } : {}) } }); },
    // Held drafts (private review only; learners see nothing): same owner routes as /web/held-review.
    originalReviewBank(filters = {}) { return request('/nmc-preview/original-review/bank?' + new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([,v])=>v!==undefined&&v!==null&&v!=='')))); },
    originalReviewBatches(after = '') { return request('/nmc-preview/original-review/batches' + (after ? '?after=' + encodeURIComponent(after) : '')); },
    originalReviewList(importId) { return request('/nmc-preview/original-review/list?importId=' + encodeURIComponent(importId)); },
    questionBankSummary() { return request('/nmc-preview/held-review/list?view=summary'); },
    questionBankRecalled(filters = {}) { return request('/nmc-preview/held-review/list?' + new URLSearchParams({view:'bank',...Object.fromEntries(Object.entries(filters).filter(([,v])=>v!==undefined&&v!==null&&v!==''))})); },
    questionBankAssignHeld(body) { return request('/nmc-preview/held-review/assign', {method:'POST',body,retry:false}); },
    questionBankAssignOriginal(body) { return request('/nmc-preview/original-review/assign', {method:'POST',body,retry:false}); },
    assignmentDesk(query) { return request('/nmc-preview/question-editor/assignments?'+new URLSearchParams(query)); },
    returnUnanswered(body) { return request('/nmc-preview/question-editor/return',{method:'POST',body,retry:false}); },
    heldReviewers() { return request('/nmc-preview/held-review/reviewers'); },
    heldAssignPreview(body) { return request('/nmc-preview/held-review/assign-preview', { method: 'POST', body }); },
    heldAssignAllChunk(body) { return request('/nmc-preview/held-review/assign-all', { method: 'POST', body }); },
    // ADR-254.
    recalledCategories() { return request('/nmc-preview/recalled-questions/categories'); },
    reviewerSubmissions(reviewerId,lane,after='') { return request('/nmc-preview/recalled-reviewers/history?' + new URLSearchParams({reviewer:reviewerId,lane,...(after?{after}:{})})); },
    reviewerSubmissionReceipt(reviewerId,lane,assignmentId) { return request('/nmc-preview/recalled-reviewers/history?' + new URLSearchParams({reviewer:reviewerId,lane,assignment:String(assignmentId)})); },
    openRecalledAssignments(reviewerId, scope) { return request('/nmc-preview/recalled-reviewers/open?' + new URLSearchParams({reviewer:reviewerId,...(scope?{page:'1',after:scope.after||'',subject:scope.subject||'',image:scope.image||''}:{})})); },
    changeRecalledAssignments(input) { return request('/nmc-preview/recalled-questions/assignments', { method: 'POST', body: input }); },
    // ADR-252: withdraw, extend or reassign one open assignment.
    changeRecalledAssignment(input) { return request('/nmc-preview/recalled-questions/assignment', { method: 'POST', body: input }); },
    keepRecalledKey(questionVersionId, note) { return request('/nmc-preview/recalled-questions/keep-key', { method: 'POST', body: { questionVersionId, note } }); },
    releaseRecalled(questionVersionIds, confirm) { return request('/nmc-preview/recalled-questions/release', { method: 'POST', body: { questionVersionIds, confirm } }); },
    undoRecalledRelease(questionVersionId) { return request('/nmc-preview/recalled-questions/undo-release', { method: 'POST', body: { questionVersionId } }); },
    recalledCheck(input) { return request('/nmc-preview/recalled-questions/check', { method: 'POST', body: input }); },
    recalledExplanationClearance(input) { return request('/nmc-preview/recalled-questions/explanation-clearance', { method: 'POST', body: input }); },
    recalledHistory(questionId) { return request('/nmc-preview/recalled-questions/history?id=' + encodeURIComponent(questionId)); },
    recalledImageFlag(input) { return request('/nmc-preview/recalled-images/flag', { method: 'POST', body: input }); },
    recalledImageStatus() { return request('/nmc-preview/recalled-images'); },
    // ADR-201: one image file per request, raw bytes; the path is the asset path used in the question files.
    // ADR-207: assetPath null stores a new image (returns its assetPath) for an owner edit to attach.
    async uploadRecalledImage(assetPath, file, retry = true) {
      const session = await auth.getSession();
      if (!session?.accessToken) throw new CloudOwnerError(401, 'not_authenticated');
      const target = assetPath === null ? 'recalled-images/new' : `recalled-images?path=${encodeURIComponent(assetPath)}`;
      const response = await fetchFn(`${base}/functions/v1/owner-api/nmc-preview/${target}`, {
        method: 'POST', headers: { apikey: publishableKey, Authorization: `Bearer ${session.accessToken}`, 'Content-Type': file.type || 'application/octet-stream' }, body: file });
      if (response.status === 401 && retry) {
        const refreshed = await auth.getSession({ forceRefresh: true });
        if (refreshed?.accessToken && refreshed.accessToken !== session.accessToken) return this.uploadRecalledImage(assetPath, file, false);
      }
      let payload = null; try { payload = await response.json(); } catch {}
      if (!response.ok) throw new CloudOwnerError(response.status, payload?.error || 'cloud_request_failed');
      return payload;
    },
    stageRecalledQuestions(questions, source) { return request('/nmc-preview/recalled-questions', { method: 'POST', body: { questions, source } }); },
    stageParentDrafts(links, source) { return request('/nmc-preview/parent-drafts', { method: 'POST', body: { links, source } }); },
    stagePrerequisiteDrafts(links, source) { return request('/nmc-preview/prerequisite-drafts', { method: 'POST', body: { links, source } }); },
    stageConceptBatch(batch) { return request('/nmc-preview/staged-batches', { method: 'POST', body: { batch } }); },
    acceptConceptBatch(input) { return request('/nmc-preview/batch-accept', {method: 'POST', body: input}); },
    adminLearnerPreview(filters = {}) { return request('/nmc-preview?' + new URLSearchParams(Object.entries(filters).filter(([,v]) => v !== '' && v != null))); },
    editConceptIdentity(input) { return request('/concept-identity-edits', {method: 'POST', body: input}); },
    editObjectiveWording(input) { return request('/foundation-objective-edits', {method: 'POST', body: input}); },
    foundationObjectiveDrafts(filters = {}) { return request('/foundation-objective-drafts?' + new URLSearchParams(Object.entries(filters).filter(([,v]) => v !== '' && v != null))); },
    sourceWatch() { return request('/source-watch'); },
    auditEvents({ limit = 50 } = {}) { return request('/audit-events?limit=' + encodeURIComponent(limit)); },
    billingSummary() { return request('/billing-summary'); },
    learnerFunnel() { return request('/learner-funnel'); },
    learnerCalibration() { return request('/learner-calibration'); },
    accessSignals() { return request('/access-signals'); },
    traceWatermark(text) { return request('/trace-watermark', { method: 'POST', body: { text } }); },
    recordSourceSighting(input) { return request('/source-watch/sightings', { method: 'POST', body: input }); },
    searchLearners(query) {
      return request('/learners?q=' + encodeURIComponent(String(query || '').trim()));
    },
    learnerDetail(learnerId) {
      return request('/learner?id=' + encodeURIComponent(String(learnerId || '').trim()));
    },
    learnerAction(input) {
      return request('/learner-actions', { method: 'POST', body: input });
    }
  };
}
