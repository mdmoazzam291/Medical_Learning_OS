export class CloudStudyError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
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

export function createCloudStudy({ projectUrl, apiUrl = projectUrl, publishableKey, auth, fetchFn = fetch }) {
  cleanBase(projectUrl);
  // API calls go to apiUrl (ADR-178): the Supabase project today, the content Worker after cutover.
  const base = cleanApiBase(apiUrl);
  if (typeof publishableKey !== 'string' || !publishableKey.startsWith('sb_publishable_')) throw new Error('invalid_publishable_key');
  if (!auth || typeof auth.getSession !== 'function') throw new Error('invalid_auth');

  async function requestFunction(functionName, path, { method = 'GET', body, retry = true } = {}) {
    const session = await auth.getSession();
    if (!session?.accessToken) throw new CloudStudyError(401, 'not_authenticated');
    const response = await fetchFn(`${base}/functions/v1/${functionName}${path}`, {
      method,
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
        return requestFunction(functionName, path, { method, body, retry: false });
      }
    }
    let payload = null;
    try { payload = await response.json(); } catch {}
    if (!response.ok) throw new CloudStudyError(response.status, payload?.error || 'cloud_request_failed');
    return payload;
  }

  const request = (path, options = {}) => requestFunction('study-api', path, options);

  return {
    questions(filter = 'all') { return request(`/questions?filter=${encodeURIComponent(filter)}`); },
    // ADR-201: recalled-question image as a Blob, fetched with the signed-in session (no public links).
    async recalledImage(questionVersionId, role, position, retry = true) {
      const session = await auth.getSession();
      if (!session?.accessToken) throw new CloudStudyError(401, 'not_authenticated');
      const q = new URLSearchParams({ questionVersionId, role, position: String(position) });
      const response = await fetchFn(`${base}/functions/v1/study-api/recalled-images?${q}`, { headers: { apikey: publishableKey, Authorization: `Bearer ${session.accessToken}` } });
      if (response.status === 401 && retry) {
        const refreshed = await auth.getSession({ forceRefresh: true });
        if (refreshed?.accessToken && refreshed.accessToken !== session.accessToken) return this.recalledImage(questionVersionId, role, position, false);
      }
      if (!response.ok) { let code = 'recalled_image_unavailable'; try { code = (await response.json()).error || code; } catch {} throw new CloudStudyError(response.status, code); }
      return response.blob();
    },
    mediaPrompt(questionVersionId) {
      return request(`/media?questionVersionId=${encodeURIComponent(questionVersionId)}`);
    },
    progress() { return request('/progress'); },
    recentActivity(offset = 0) { return request(`/activity?offset=${encodeURIComponent(offset)}`); },
    attemptReview(id) { return request(`/attempts/${encodeURIComponent(id)}/review`); },
    examHistory(offset = 0) { return request(`/exam-simulator/history?offset=${encodeURIComponent(offset)}`); },
    retentionProbeConsent() { return request('/retention-probe/consent'); },
    setRetentionProbeConsent({
      decision,
      protocolSha256,
      attestationVersion = 'retention-probe-learner-consent-v1',
      attested
    }) {
      return request('/retention-probe/consent', {
        method: 'POST',
        body: { decision, protocolSha256, attestationVersion, attested }
      });
    },
    due(limit = 20) { return request(`/revision/due?limit=${encodeURIComponent(limit)}`); },
    forecast(days = 14) { return request(`/revision/forecast?days=${encodeURIComponent(days)}`); },
    fsrsShadow() { return request('/revision/fsrs-shadow'); },
    policyEvaluation() { return request('/revision/policy-evaluation'); },
    conceptDiagnostics() { return request('/diagnostics/concepts'); },
    mistakeDiagnostics() { return request('/diagnostics/mistakes'); },
    examDna(examId = null) {
      const suffix = examId === null ? '' : `?examId=${encodeURIComponent(examId)}`;
      return request(`/exam-dna${suffix}`);
    },
    examSimulatorReadiness(ruleSetId) {
      return request(`/exam-simulator/readiness?ruleSetId=${encodeURIComponent(ruleSetId)}`);
    },
    examSimulatorTestReadiness(ruleSetId) {
      return request(`/exam-simulator/test-readiness?ruleSetId=${encodeURIComponent(ruleSetId)}`);
    },
    startTestExamRun(ruleSetId) {
      return request('/exam-simulator/test-runs', {
        method: 'POST',
        body: { ruleSetId }
      });
    },
    startExamRun(ruleSetId) {
      return request('/exam-simulator/runs', {
        method: 'POST',
        body: { ruleSetId }
      });
    },
    resumeExamRun() {
      return request('/exam-simulator/runs/current');
    },
    examRun(runId) {
      return request(`/exam-simulator/runs/${encodeURIComponent(runId)}`);
    },
    examRunAutopsy(runId) {
      return request(`/exam-simulator/runs/${encodeURIComponent(runId)}/autopsy`);
    },
    setExamRunAnswer(runId, { requestId, expectedRevision, questionVersionId, optionId }) {
      return request(`/exam-simulator/runs/${encodeURIComponent(runId)}/answer`, {
        method: 'POST',
        body: { requestId, expectedRevision, questionVersionId, optionId }
      });
    },
    setExamRunReview(runId, { requestId, expectedRevision, questionVersionId, markedForReview }) {
      return request(`/exam-simulator/runs/${encodeURIComponent(runId)}/review`, {
        method: 'POST',
        body: { requestId, expectedRevision, questionVersionId, markedForReview }
      });
    },
    cancelExamRun(runId, { requestId, expectedRevision }) {
      return request(`/exam-simulator/runs/${encodeURIComponent(runId)}/cancel`, {
        method: 'POST',
        body: { requestId, expectedRevision }
      });
    },
    vaultConcepts() { return request('/vault/concepts'); },
    vaultSearch(query) { return request(`/vault/search?q=${encodeURIComponent(query)}`); },
    vaultConcept(conceptId) {
      return request(`/vault/concepts/${encodeURIComponent(conceptId)}`);
    },
    createVaultAnnotation({ conceptId, bodyMarkdown, anchorNoteVersionId = null }) {
      return request('/vault/annotations', {
        method: 'POST',
        body: { conceptId, bodyMarkdown, anchorNoteVersionId }
      });
    },
    createVaultCorrection({ conceptId, targetType, targetId, bodyMarkdown }) {
      return request('/vault/corrections', {
        method: 'POST',
        body: { conceptId, targetType, targetId, bodyMarkdown }
      });
    },
    reportContentIssue({
      conceptId,
      targetType,
      targetId,
      reportKind,
      details = null,
      correctionAnnotationId = null,
      shareCorrection = false
    }) {
      return request('/content-reports', {
        method: 'POST',
        body: {
          conceptId,
          targetType,
          targetId,
          reportKind,
          details,
          correctionAnnotationId,
          shareCorrection
        }
      });
    },
    updateVaultAnnotation(annotationId, expectedRevision, bodyMarkdown) {
      return request(`/vault/annotations/${encodeURIComponent(annotationId)}`, {
        method: 'PATCH',
        body: { expectedRevision, bodyMarkdown }
      });
    },
    deleteVaultAnnotation(annotationId) {
      return request(`/vault/annotations/${encodeURIComponent(annotationId)}`, {
        method: 'DELETE'
      });
    },
    studyNow(availableMinutes, maxItems = 50) {
      return request('/study-now/start', {
        method: 'POST',
        body: { availableMinutes, maxItems }
      });
    },
    studyNowOutcomes() { return request('/study-now/outcomes'); },
    studyNowIntegrity() { return request('/study-now/integrity'); },
    memoryJudgment(attemptId, rating) {
      return request('/memory-judgments', { method: 'POST', body: { attemptId, rating } });
    },
    answerCalibration() { return request('/answer-confidence/calibration'); },
    // ADR-249: Founding Reviewer routes.
    reviewerMe() { return request('/reviewer/me'); },
    reviewerQueue() { return request('/reviewer/queue'); },
    reviewerAgree(input) { return request('/reviewer/agree', { method: 'POST', body: input }); },
    reviewerAnswer(input) { return request('/reviewer/answer', { method: 'POST', body: input }); },
    reviewerVerdict(input) { return request('/reviewer/verdict', { method: 'POST', body: input }); },
    // ADR-251.
    reviewerHistory() { return request('/reviewer/history'); },
    reviewerReport(input) { return request('/reviewer/report', { method: 'POST', body: input }); },
    // ADR-252.
    reviewerCantJudge(input) { return request('/reviewer/cant-judge', { method: 'POST', body: input }); },
    reviewerRate(input) { return request('/reviewer/rate', { method: 'POST', body: input }); },
    reviewerAway(awayUntil) { return request('/reviewer/away', { method: 'POST', body: { awayUntil } }); },
    answerConfidence(sessionId, confidence) {
      return request('/answer-confidence', {
        method: 'POST',
        body: { sessionId, confidence }
      });
    },
    async exportData() {
      const [core, experimental] = await Promise.all([
        request('/export'),
        request('/answer-confidence/export')
      ]);
      return {
        ...core,
        answerConfidence: Array.isArray(experimental?.answerConfidence) ? experimental.answerConfidence : []
      };
    },
    start({ limit = 15, filter = 'all' } = {}) { return request('/sessions', { method: 'POST', body: { limit, filter } }); },
    session(id) { return request(`/sessions/${encodeURIComponent(id)}`); },
    sessionSummary(id) { return request(`/sessions/${encodeURIComponent(id)}/summary`); },
    answer(id, { requestId, position, optionId, confidence }) {
      const body = { requestId, position, optionId };
      if (confidence) body.confidence = confidence;
      return request(`/sessions/${encodeURIComponent(id)}/answer`, { method: 'POST', body });
    },
    visualDetection(id, {
      requestId,
      position,
      optionId,
      mediaAssetVersionId,
      helpUsed = false,
      interventionRef = null
    }) {
      return request(`/sessions/${encodeURIComponent(id)}/visual-detection`, {
        method: 'POST',
        body: { requestId, position, optionId, mediaAssetVersionId, helpUsed, interventionRef }
      });
    },
    next(id, position) { return request(`/sessions/${encodeURIComponent(id)}/next`, { method: 'POST', body: { position } }); },
    openSession() { return request('/sessions/open'); },
    cancel(id) { return request(`/sessions/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: {} }); },
    bookmark(questionVersionId, bookmarked) {
      return request('/bookmarks', { method: 'POST', body: { questionVersionId, bookmarked } });
    }
  };
}
