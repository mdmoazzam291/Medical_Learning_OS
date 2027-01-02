// study-api routes on the content Worker (step 20, ADR-170): the learner gate, the request quota,
// feature entitlements, answer confidence, the question list, bookmarks and the session loop
// (start, state, summary, answer, next, cancel); ADR-171 adds revision due, FSRS shadow, progress,
// diagnostics, policy evaluation, Study Now (start, outcomes, integrity) and memory ratings.
// Same paths, checks, status codes and response bodies as supabase/functions/study-api; data
// from D1 through src/adapters/d1-study.js and d1-study-evidence.js. ADR-172 adds NeuralVault
// (search, concepts, notes, corrections), content reports, activity, attempt review and the
// learner export (src/adapters/d1-vault.js); ADR-173 the exam simulator and Exam DNA
// (src/adapters/d1-exam.js, with study-api's shared exam runtime and GT autopsy unchanged); ADR-174
// question media, server-scored visual detection and retention-probe consent
// (src/adapters/d1-visual-consent.js). Every study-api route is ported.
// deps: { db, identity, keyFor, supabaseUrl, allowedOrigins:Set, watermarkSalt,
//         signMedia?(objectPath, seconds) -> url, fsrsLib?: ts-fsrs { fsrs, createEmptyCard, Rating },
//         now?: () => Date, authenticate?: test only }
import { authenticateLearner, AuthFailure } from '../adapters/content-worker-auth.js';
import { readCatalog } from '../adapters/d1-catalog.js';
import { restRow } from '../adapters/d1-owner.js';
import { pgJsonbText, parsePgJson } from '../domain/pg-jsonb.js';
import { quotaBucketForRoute } from '../domain/access-protection.js';
import { reviewerMe, agree as reviewerAgree, reviewerQueue, reviewerHistory, reviewerReportTarget, cantJudge as reviewerCantJudge, rateExplanation as reviewerRate, setAway as reviewerAway, submitAnswer as reviewerAnswer, submitVerdict as reviewerVerdict, reviewerMayViewImage, claimInvite as reviewerClaimInvite, RecalledReviewError } from '../adapters/d1-recalled-review.js';
import { embedWatermark, watermarkCode } from '../domain/content-watermark.js';
import { originalReviewerWork, originalReviewerList, originalReviewerDetail, originalAnswer, originalVerdict } from '../adapters/d1-original-review.js';
import { HeldReviewError, heldReviewerWork, heldReviewerList, heldReviewerDetail, heldAnswer, heldVerdict, heldMedia } from '../adapters/d1-held-review.js';
import { buildSessionSummary } from '../../supabase/functions/study-api/_shared/session-summary.js';
import { buildCanonicalPostAnswerTeaching } from '../../supabase/functions/study-api/_shared/post-answer-teaching.js';
import { startSession, recordAttempt, advanceSession, cancelSession, requestQuota, featureEntitlements, featureAllowed, rebuildRevisionState,
  recordScheduleDecision, recordRecommendationTransport, recordAnswerConfidence, mediaPrompt, adminStatus } from '../adapters/d1-study.js';
import { adminPreviewOnlyConceptIds } from '../domain/content-library.js';
import { conceptWatchFor } from '../domain/concept-watch.js';
import { answerCalibration } from '../domain/answer-calibration.js';
import { calibrationAttempts } from '../adapters/d1-calibration.js';
import { reviewForecast, FORECAST_DEFAULT_DAYS, FORECAST_MIN_DAYS, FORECAST_MAX_DAYS } from '../domain/review-forecast.js';
import { recalledTeachingView, worthReviewing } from '../domain/recalled-release.js';
import { readRecalledTeaching, readRecalledImages, readRecalledCheck, readExplanationClearance } from '../adapters/d1-recalled-release.js';
import { questionImagesWithFlags } from '../adapters/d1-recalled-image-flags.js';
import { recordMemoryJudgment, startRecommendationSession, conceptEvidence, mistakeEvidence, fsrsShadowEvidence, schedulePolicyOutcomes, recommendationOutcomes, studyNowIntegrity } from '../adapters/d1-study-evidence.js';
import { buildFsrsShadowSchedule, FSRS_SHADOW_ENGINE } from '../domain/fsrs-shadow-schedule.js';
import { preparationQuestionScope } from '../domain/preparation-pathways.js';
import { pgTextCompare, questionReviewSha256, mediaReviewTarget } from '../domain/review-targets.js';
import { loadMediaLinks } from '../adapters/d1-reviews.js';
import { recordVisualInteraction, retentionConsent, recordRetentionConsent } from '../adapters/d1-visual-consent.js';
import { buildServerScoredVisualDetectionEvent } from '../../supabase/functions/study-api/_shared/visual-detection.js';
import preparationCurriculum from '../../data/preparation-curriculum.js';
import { catalogConcept, createAnnotation, createPersonalCorrection, reportContentIssue, updateAnnotation, deleteAnnotation } from '../adapters/d1-vault.js';
import { d1RestReader } from '../adapters/d1-rest-reader.js';
import { mockReadiness, assembleMock, mockTestReadiness, assembleTestMock, createRun, applyTransition, examDnaObservations } from '../adapters/d1-exam.js';
import { createLockedSectionRuntimeRun, advanceExamRunClock, setExamAnswer, setExamReview, cancelExamRun, examRunProgress, scoreLockedSectionExamRun, seededQuestionOrder } from '../../supabase/functions/study-api/_shared/exam-runtime.js';
import { buildGtAutopsyV1 } from '../../supabase/functions/study-api/_shared/gt-autopsy.js';
import { readLearnerNavigation } from '../../supabase/functions/study-api/_shared/learner-navigation.js';
import { readLearnerAttemptReview } from '../../supabase/functions/study-api/_shared/attempt-review.js';

// Time on one question, capped at an hour: a question left open (closed tab, phone asleep)
// must not write hours into the attempt ledger or calibration evidence.
export const MAX_ANSWER_DURATION_MS = 3_600_000;
export function answerDurationMs(nowMs, startedMs) {
  return Math.min(MAX_ANSWER_DURATION_MS, Math.max(0, Number.isFinite(startedMs) ? nowMs - startedMs : 0));
}

// Tables the shared read modules query, with their column types.
const REST_TABLES = {
  study_attempts: { uuid: ['id', 'learner_id'], ts: ['recorded_at'], json: ['event', 'receipt', 'presentation'] },
  exam_runs: { uuid: ['id', 'learner_id'], ts: ['started_at', 'completed_at'], json: ['state'] },
};
const RUN_COLUMNS = 'id, learner_id, exam_id, rule_set_id, engine_id, status, state_revision, state, started_at, scheduled_end_at, completed_at, created_at, updated_at';
const RUN_SPEC = { ts: ['started_at', 'scheduled_end_at', 'completed_at', 'created_at', 'updated_at'], json: ['state'] };
const ANNOTATION_COLUMNS = 'id, concept_id, body_markdown, anchor_note_version_id, annotation_kind, correction_target_type, correction_target_id, correction_target_sha256, revision, created_at, updated_at';

class ApiError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new ApiError(status, code); };
const plain = (v) => (v == null ? v : JSON.parse(pgJsonbText(v))); // jsonb text -> the JSON a client receives
const doc = (text) => (text == null ? null : plain(parsePgJson(text)));
const identifier = (value) => { if (typeof value !== 'string' || !/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(value)) fail(400, 'invalid_identifier'); return value; };
const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) => { if (!Number.isInteger(value) || value < min || value > max) fail(400, 'invalid_integer'); return value; };
const exactFields = (value, required, optional = []) => {
  if (required.some((k) => !(k in value)) || Object.keys(value).some((k) => !required.includes(k) && !optional.includes(k))) fail(400, 'invalid_fields');
};
const CONFIDENCE = new Set(['guess', 'unsure', 'fairly_sure', 'certain']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const STUDY_DEFAULT_ORIGINS = ['http://127.0.0.1:3000', 'http://localhost:3000', 'https://medical-learning-os-preview.onrender.com', 'https://medical-learning-os-web.medicalos.workers.dev'];
export function studyOriginSet(value) { return new Set([...STUDY_DEFAULT_ORIGINS, ...String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean)]); }
function corsHeaders(origin, allowed) {
  return { ...(origin && allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}), 'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
export function studyPath(url) {
  const parts = url.pathname.split('/').filter(Boolean);
  const i = parts.lastIndexOf('study-api');
  return `/${(i >= 0 ? parts.slice(i + 1) : parts).join('/')}`;
}
function transportKind(request, allowed) {
  const origin = request.headers.get('origin');
  if (!origin || !allowed.has(origin) || request.headers.get('sec-fetch-mode') !== 'cors') return 'authenticated-api';
  try { const host = new URL(origin).hostname; return host === 'localhost' || host === '127.0.0.1' ? 'local-browser-cors' : 'hosted-browser-cors'; } catch { return 'authenticated-api'; }
}
async function jsonBody(request, maxBytes = 8192) {
  if (Number(request.headers.get('content-length') || 0) > maxBytes) fail(413, 'body_too_large');
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) fail(415, 'json_required');
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) fail(413, 'body_too_large');
  let value; try { value = JSON.parse(text || '{}'); } catch { fail(400, 'invalid_json'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'invalid_json');
  return value;
}

// study-api's catalog filters (ADR-147: admin_preview only for the Admin, inside a session).
const playable = (status) => (q) => q && q.status === status && typeof q.publishedAt === 'string' && typeof q.questionVersionId === 'string'
  && typeof q.stem === 'string' && Array.isArray(q.options) && typeof q.answerOptionId === 'string';
const published = (body) => (body?.schemaVersion === 1 && Array.isArray(body.questions) ? body.questions.filter(playable('published')) : []);
const adminPreview = (body) => (body?.schemaVersion === 1 && Array.isArray(body.questions) ? body.questions.filter(playable('admin_preview')) : []);
function summarize(events) {
  const concepts = new Map(); let correct = 0;
  for (const event of events) {
    if (event?.correct === true) correct += 1;
    const conceptId = String(event?.conceptId || '');
    if (!conceptId) continue;
    const item = concepts.get(conceptId) ?? { conceptId, attempts: 0, correct: 0 };
    item.attempts += 1; if (event?.correct === true) item.correct += 1;
    concepts.set(conceptId, item);
  }
  return { attempts: events.length, correct, accuracy: events.length ? correct / events.length : null,
    concepts: [...concepts.values()].map((item) => ({ ...item, accuracy: item.attempts ? item.correct / item.attempts : null })) };
}
const REVISION_COLUMNS = 'question_version_id, concept_id, attempts, correct, incorrect, consecutive_correct, latest_correct, first_attempt_at, last_attempt_at, last_duration_ms, policy_id, policy_version, due_at, projection_version, evidence_event_count, evidence_last_event_id, projected_at';
function studyNowEstimateMs(lastDurationMs) {
  const observed = Number(lastDurationMs);
  const base = Number.isFinite(observed) && observed >= 0 ? observed : 60000;
  return Math.min(300000, Math.max(60000, base + 45000));
}
// study-api's buildStudyNowPlan (due first, then new learning, within the time budget).
function buildStudyNowPlan(revisionRows, published, availableMinutes, maxItems, generatedAt) {
  const nowMs = Date.parse(generatedAt); const budgetMs = availableMinutes * 60000;
  const due = revisionRows.filter((row) => published.has(row.question_version_id))
    .map((row) => ({ row, dueMs: Date.parse(row.due_at), estimatedMs: studyNowEstimateMs(row.last_duration_ms) }))
    .filter((item) => Number.isFinite(item.dueMs) && item.dueMs <= nowMs)
    .sort((a, b) => a.dueMs - b.dueMs || String(a.row.question_version_id).localeCompare(String(b.row.question_version_id)));
  const selected = []; let estimatedMs = 0; let dueSelectedCount = 0;
  for (const item of due) {
    if (selected.length >= maxItems) break;
    if (estimatedMs + item.estimatedMs > budgetMs) continue;
    selected.push({ questionVersionId: item.row.question_version_id, dueAt: item.row.due_at, overdueMs: Math.max(0, nowMs - item.dueMs), estimatedMs: item.estimatedMs,
      reason: item.row.latest_correct === false ? 'mistake-repair' : 'due-revision' });
    estimatedMs += item.estimatedMs; dueSelectedCount += 1;
  }
  const seen = new Set(revisionRows.map((row) => String(row.question_version_id)));
  const unseen = [...published.keys()].filter((qv) => !seen.has(qv));
  let newLearningSelectedCount = 0; const newLearningEstimateMs = 120000;
  for (const questionVersionId of unseen) {
    if (selected.length >= maxItems) break;
    if (estimatedMs + newLearningEstimateMs > budgetMs) continue;
    selected.push({ questionVersionId, estimatedMs: newLearningEstimateMs, reason: 'new-learning' });
    estimatedMs += newLearningEstimateMs; newLearningSelectedCount += 1;
  }
  return { generatedAt, availableMinutes, budgetMs, estimatedMs, estimatedMinutes: Math.ceil(estimatedMs / 60000), dueCount: due.length, newLearningCount: unseen.length,
    selectedCount: selected.length, dueSelectedCount, newLearningSelectedCount, deferredDueCount: due.length - dueSelectedCount,
    deferredNewLearningCount: unseen.length - newLearningSelectedCount, selected, strategy: 'due-then-new-v2', provisional: true };
}
function learnerQuestion(q) {
  const primary = q.conceptLinks?.find((link) => link?.role === 'primary');
  return { questionVersionId: q.questionVersionId, questionId: q.questionId, version: q.version, conceptId: primary?.conceptId ?? null, stem: q.stem,
    options: q.options.map((o) => ({ optionId: o.optionId, text: o.text })), conceptLinks: q.conceptLinks, provenance: q.provenance };
}

export async function handleStudyRequest(request, deps) {
  const origin = request.headers.get('origin');
  const allowed = deps.allowedOrigins;
  const headers = { ...corsHeaders(origin, allowed), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const respond = (status, payload, extra = {}) => new Response(JSON.stringify(payload), { status, headers: { ...headers, ...extra } });
  try {
    if (origin && !allowed.has(origin)) fail(403, 'origin_not_allowed');
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin, allowed) });
    const now = () => (deps.now ? deps.now() : new Date());
    const db = deps.db;
    const auth = deps.authenticate ? await deps.authenticate(request) : await authenticateLearner({
      authorization: request.headers.get('authorization'), identity: deps.identity, supabaseUrl: deps.supabaseUrl, keyFor: deps.keyFor, nowSeconds: Math.floor(now().getTime() / 1000) });
    const learner = auth.userId;
    const url = new URL(request.url);
    const path = studyPath(url);

    // Request quota (ADR-143): after the sign-in check; fails open on a database error.
    const bucket = quotaBucketForRoute(request.method, path);
    if (bucket) {
      let q = null;
      try { q = await requestQuota(db, { user: learner, bucket, now: now(), random: deps.random }); } catch { console.error(JSON.stringify({ event: 'learner_quota_unavailable', bucket })); }
      if (q?.allowed === false) {
        const retry = Math.max(1, Math.min(86400, Number(q.retryAfterSeconds) || 60));
        return respond(429, { error: 'rate_limited', bucket, retryAfterSeconds: retry, throttled: q.throttled === true }, { 'Retry-After': String(retry) });
      }
    }

    let adminCheck = null;
    const isAdmin = () => (adminCheck ??= adminStatus(db, { user: learner, now: now() }).then((s) => s.isAdmin === true, () => false));
    // ADR-151: concepts reached only through Admin-preview questions are hidden from learners' Vault;
    // the Admin check runs only when such concepts exist.
    const hiddenVaultConcepts = async (catalogBody, publishedNoteConceptIds) => {
      const hidden = adminPreviewOnlyConceptIds(catalogBody, { publishedNoteConceptIds: publishedNoteConceptIds.map(String) });
      return hidden.size && !(await isAdmin()) ? hidden : new Set();
    };
    const sessionQuestion = async (body, qv) => published(body).find((q) => q.questionVersionId === qv)
      ?? (await isAdmin() ? adminPreview(body).find((q) => q.questionVersionId === qv) : undefined);
    const catalog = async () => { try { return await readCatalog(db); } catch { return fail(500, 'catalog_unavailable'); } };
    const allRows = async (sql, ...p) => (await db.prepare(sql).bind(...p).all()).results;
    const one = (sql, ...p) => db.prepare(sql).bind(...p).first();
    // PostgREST casts the id to uuid; a value that does not cast is a read error (500), not 404.
    const sessionRow = async (id, cols) => {
      const t = String(id);
      if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) fail(500, 'study_read_failed');
      const h = t.replace(/-/g, '').toLowerCase();
      return one(`SELECT ${cols} FROM study_sessions WHERE id = ? AND learner_id = ?`, `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`, learner);
    };

    const revisionState = async () => (await allRows(`SELECT ${REVISION_COLUMNS} FROM study_revision_state WHERE learner_id = ?`, learner))
      .map((r) => restRow(r, { ts: ['first_attempt_at', 'last_attempt_at', 'due_at', 'projected_at'], bool: ['latest_correct'] }))
      .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at) || pgTextCompare(a.question_version_id, b.question_version_id));
    const rebuildAll = async () => { try { await rebuildRevisionState(db, { learner, now: now() }); } catch { fail(500, 'revision_projection_failed'); } };
    const originalEvents = async () => (await allRows('SELECT event, presentation FROM study_attempts WHERE learner_id = ? ORDER BY recorded_at, id', learner))
      .filter((r) => { const p = doc(r.presentation); return !p || p.representation === 'original'; }).map((r) => doc(r.event));
    const openSessionId = async () => (await one('SELECT id FROM study_sessions WHERE learner_id = ? AND closed = 0', learner))?.id ?? null;
    const evidenceRead = async (fn, code) => { try { return await fn(db, { learner, now: now() }); } catch { return fail(500, code); } };
    const vaultAnnotations = async (conceptId = null) => (await allRows(`SELECT ${ANNOTATION_COLUMNS} FROM neural_personal_annotations WHERE learner_id = ?${conceptId === null ? '' : ' AND concept_id = ?'}`, learner, ...(conceptId === null ? [] : [conceptId])))
      .map((r) => restRow(r, { ts: ['created_at', 'updated_at'] }))
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const publishedNotes = async (columns) => (await allRows(`SELECT ${columns} FROM neural_canonical_note_versions WHERE status = 'published'`))
      .map((r) => restRow(r, { ts: ['published_at'] })).sort((a, b) => pgTextCompare(a.concept_id, b.concept_id));
    const ordered = (list, ...keys) => list.sort((a, b) => { for (const [k, kind] of keys) { const x = a[k]; const y = b[k];
      const c = kind === 'time' ? Date.parse(x) - Date.parse(y) : kind === 'text' ? pgTextCompare(x, y) : (x < y ? -1 : x > y ? 1 : 0); if (c) return c; } return 0; });
    // ---- exam simulator helpers (study-api's, over D1) ----
    const rpcMessage = (e) => String(e?.message ?? e ?? '');
    const runUuid = (id, code = 'exam_run_read_failed') => { const t = String(id); if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) fail(500, code);
      const x = t.replace(/-/g, '').toLowerCase(); return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`; };
    const requireExamRunAccess = (row) => { if (row?.state?.assembly?.testingOnly === true && auth.internalExamTester !== true) fail(403, 'internal_exam_test_forbidden'); return row; };
    const getExamRuleSet = async (ruleSetId) => {
      let found; try { found = await allRows("SELECT rule_set_id, exam_id, version, verification_status, total_questions, total_duration_seconds, rule_set, rule_set_sha256 FROM exam_rule_sets WHERE rule_set_id = ? AND verification_status = 'verified'", ruleSetId); }
      catch { fail(500, 'exam_rule_set_read_failed'); }
      if (!found.length) fail(404, 'exam_rule_set_not_available');
      return restRow(found[0], { json: ['rule_set'] });
    };
    const getOpenExamRun = async () => {
      let found; try { found = await allRows(`SELECT ${RUN_COLUMNS} FROM exam_runs WHERE learner_id = ? AND status = 'in_progress'`, learner); } catch { fail(500, 'exam_run_read_failed'); }
      if (found.length > 1) fail(500, 'exam_run_read_failed');
      return found[0] ? restRow(found[0], RUN_SPEC) : null;
    };
    const getExamRun = async (runId) => {
      const row = await one(`SELECT ${RUN_COLUMNS} FROM exam_runs WHERE id = ? AND learner_id = ?`, runUuid(runId), learner);
      if (!row) fail(404, 'exam_run_not_found');
      return restRow(row, RUN_SPEC);
    };
    const getExamRunEvent = async (runId, requestKey) => {
      const row = await one('SELECT event_type, event, revision_after FROM exam_run_events WHERE run_id = ? AND learner_id = ? AND request_key = ?', runUuid(runId), learner, requestKey);
      return row ? restRow(row, { json: ['event'] }) : null;
    };
    const getExamReceipt = async (runId) => { const row = await one('SELECT receipt FROM exam_run_receipts WHERE run_id = ? AND learner_id = ?', runUuid(runId), learner); return row ? doc(row.receipt) : null; };
    const getExamRunEvents = async (runId) => (await allRows('SELECT event_type, event, revision_after, occurred_at FROM exam_run_events WHERE run_id = ? AND learner_id = ? ORDER BY revision_after', runUuid(runId), learner))
      .map((r) => restRow(r, { json: ['event'], ts: ['occurred_at'] }));
    const getExamMediaMetadata = async (qvs) => {
      if (!qvs.length) return [];
      const links = await allRows("SELECT question_version_id, media_asset_version_id FROM content_question_media_links WHERE role = 'prompt' AND question_version_id IN (SELECT value FROM json_each(?))", JSON.stringify(qvs));
      const assetIds = [...new Set(links.map((r) => String(r.media_asset_version_id)))];
      if (!assetIds.length) return [];
      const modality = new Map((await allRows('SELECT media_asset_version_id, modality FROM content_media_assets WHERE media_asset_version_id IN (SELECT value FROM json_each(?))', JSON.stringify(assetIds)))
        .map((r) => [String(r.media_asset_version_id), String(r.modality)]));
      return links.flatMap((r) => { const m = modality.get(String(r.media_asset_version_id)); return m ? [{ questionVersionId: String(r.question_version_id), modality: m }] : []; });
    };
    const examCatalogQuestionMap = async () => { const cat = await catalog(); const list = Array.isArray(cat.body?.questions) ? cat.body.questions : [];
      return { catalog: cat, byVersion: new Map(list.filter((q) => typeof q?.questionVersionId === 'string').map((q) => [String(q.questionVersionId), q])) }; };
    const buildExamCompletionReceipt = async (run) => {
      const [rule, catalogData] = await Promise.all([getExamRuleSet(String(run.ruleSetId)), examCatalogQuestionMap()]);
      const answerKey = {};
      for (const qv of run.sections.flatMap((section) => section.questionVersionIds)) {
        const q = catalogData.byVersion.get(String(qv));
        if (!q || typeof q.answerOptionId !== 'string' || !q.answerOptionId) fail(500, 'exam_answer_key_unavailable');
        answerKey[String(qv)] = q.answerOptionId;
      }
      const score = scoreLockedSectionExamRun({ run, ruleSetId: String(rule.rule_set_id), scoring: rule.rule_set.rules.scoring, answerKey });
      return { contractId: 'exam-completion-v1', ...score, ruleSetSha256: rule.rule_set_sha256, catalogVersionAtScoring: catalogData.catalog.version, assembly: run.assembly ?? null };
    };
    const syncExamClock = async (row, at) => {
      if (row.status !== 'in_progress') return row;
      const nextState = advanceExamRunClock(row.state, at);
      if (JSON.stringify(nextState) === JSON.stringify(row.state)) return row;
      const completed = nextState.status === 'completed';
      const completionReceipt = completed ? await buildExamCompletionReceipt(nextState) : null;
      const event = { fromSectionIndex: row.state.currentSectionIndex, toSectionIndex: nextState.currentSectionIndex, serverObservedAt: at, scheduledCompletionAt: completed ? nextState.completedAt : null };
      const requestKey = completed ? `clock:complete:${nextState.completedAt}` : `clock:section:${nextState.currentSectionIndex}:${nextState.sections[nextState.currentSectionIndex].scheduledStartAt}`;
      let data;
      try { data = await applyTransition(db, { learner, run: row.id, requestKey, expectedRevision: row.state_revision, eventType: completed ? 'run.completed' : 'clock.advanced', event, nextState, occurredAt: at, completionReceipt, now: now() }); }
      catch (e) { if (rpcMessage(e).includes('exam_revision_conflict')) return await getExamRun(String(row.id)); fail(500, 'exam_clock_write_failed'); }
      return { ...row, state_revision: Number(data?.revision ?? row.state_revision + 1), status: String(data?.status ?? nextState.status), state: data?.state ?? nextState,
        completed_at: nextState.completedAt ?? row.completed_at, updated_at: at };
    };
    const examRunView = async (row, at, resumedExisting = false) => {
      const st8 = row.state; const progress = examRunProgress(st8, at); const catalogData = await examCatalogQuestionMap();
      const currentSection = st8.currentSectionIndex === null ? null : st8.sections[st8.currentSectionIndex];
      const questions = currentSection ? await Promise.all(currentSection.questionVersionIds.map(async (qv) => {
        const q = catalogData.byVersion.get(String(qv)); if (!q) fail(500, 'exam_question_version_unavailable');
        return { ...learnerQuestion(q), media: await learnerMedia(String(qv)) }; })) : [];
      const responses = currentSection ? Object.fromEntries(currentSection.questionVersionIds.map((qv) => [qv, st8.responses?.[qv] ?? { optionId: null, markedForReview: false, answeredAt: null, updatedAt: null }])) : {};
      const receipt = st8.status === 'completed' ? await getExamReceipt(String(row.id)) : null;
      return { contractId: 'exam-run-view-v1', runId: row.id, examId: row.exam_id, ruleSetId: row.rule_set_id, engineId: row.engine_id, revision: row.state_revision, status: st8.status,
        startedAt: st8.startedAt, scheduledEndAt: st8.scheduledEndAt, completedAt: st8.completedAt, serverNow: at, caveats: st8.caveats, assembly: st8.assembly ?? null, termination: st8.termination ?? null,
        resumedExisting, progress, currentSection: currentSection ? { sectionId: currentSection.sectionId, label: currentSection.label, scheduledStartAt: currentSection.scheduledStartAt,
          scheduledEndAt: currentSection.scheduledEndAt, closedAt: currentSection.closedAt, questions, responses } : null, receipt };
    };
    const readinessRoute = async (fn, code) => {
      const raw = url.searchParams.get('ruleSetId'); if (!raw) fail(400, 'exam_rule_set_required');
      const ruleSetId = identifier(raw);
      try { return { ...(await fn(db, { ruleSetId })), generatedAt: now().toISOString() }; } catch (e) {
        if (e instanceof ApiError) throw e; if (rpcMessage(e).includes('exam_rule_set_not_available')) fail(404, 'exam_rule_set_not_available'); return fail(500, code); }
    };
    const newRunRow = (rule, state, data, runId, at) => ({ id: data?.runId ?? runId, learner_id: learner, exam_id: rule.exam_id, rule_set_id: rule.rule_set_id, engine_id: state.engineId,
      status: data?.status ?? state.status, state_revision: Number(data?.revision ?? 0), state: data?.state ?? state, started_at: state.startedAt, scheduled_end_at: state.scheduledEndAt,
      completed_at: null, created_at: at, updated_at: at });
    const featureEnabled = async (feature) => { try { return { ok: true, value: await featureAllowed(db, { user: learner, feature, now: now() }) }; } catch { return { ok: false }; } };
    const questions = async (filter = 'all') => {
      if (!['all', 'incorrect', 'bookmarks'].includes(filter)) fail(400, 'invalid_filter');
      const { body } = await catalog();
      let list = published(body);
      if (filter === 'bookmarks') {
        const marks = new Set((await allRows('SELECT question_version_id FROM study_bookmarks WHERE learner_id = ?', learner)).map((r) => r.question_version_id));
        list = list.filter((q) => marks.has(q.questionVersionId));
      }
      if (filter === 'incorrect') {
        const latest = new Map();
        for (const e of await originalEvents()) latest.set(String(e.questionVersionId), e.correct === true);
        list = list.filter((q) => latest.get(q.questionVersionId) === false);
      }
      return list.map(learnerQuestion);
    };
    const learnerMedia = async (qv) => {
      let data; try { data = await mediaPrompt(db, qv); } catch { return fail(500, 'media_prompt_failed'); }
      const media = [];
      for (const item of Array.isArray(data?.media) ? data.media : []) {
        const ref = String(item?.deliveryRef ?? '');
        if (ref.startsWith('https://')) { media.push(item); continue; }
        const prefix = 'storage://mlos-media/';
        if (!ref.startsWith(prefix)) fail(500, 'media_delivery_ref_invalid');
        const objectPath = ref.slice(prefix.length);
        if (!objectPath || objectPath.startsWith('/') || objectPath.includes('..')) fail(500, 'media_delivery_ref_invalid');
        let signed = null; try { signed = deps.signMedia ? await deps.signMedia(objectPath, 900) : null; } catch { signed = null; }
        if (!signed) fail(500, 'media_delivery_failed');
        media.push({ ...item, deliveryRef: signed });
      }
      const v = data?.visualInteraction;
      const visualInteraction = v?.schemaVersion === 1 && v?.taskType === 'detection' && typeof v?.mediaAssetVersionId === 'string' && media.some((m) => m?.mediaAssetVersionId === v.mediaAssetVersionId)
        ? { schemaVersion: 1, taskType: 'detection', mediaAssetVersionId: v.mediaAssetVersionId } : null;
      return { contractId: 'content-media-prompt-v1', questionVersionId: qv, media, visualInteraction };
    };

    const sessionState = async (sessionId) => {
      const s = await sessionRow(sessionId, 'id, position, closed, question_version_ids, question_presentations');
      if (!s) fail(404, 'session_not_found');
      const ids = doc(s.question_version_ids);
      const result = { sessionId: s.id, position: s.position, total: ids.length, closed: s.closed === 1, question: null, receipt: null, memoryJudgment: null, recommendationContext: null };
      if (s.closed === 1) return result;
      const [{ body }, attempt, rec] = await Promise.all([catalog(),
        one('SELECT id, receipt FROM study_attempts WHERE session_id = ? AND learner_id = ? AND position = ?', s.id, learner, s.position),
        one('SELECT strategy, available_minutes, plan, created_at FROM study_recommendation_events WHERE session_id = ? AND learner_id = ?', s.id, learner)]);
      const current = ids[s.position];
      const plan = rec ? doc(rec.plan) : null;
      const chosen = Array.isArray(plan?.selected) ? plan.selected.find((item) => String(item?.questionVersionId ?? '') === current) : null;
      const reason = ['mistake-repair', 'due-revision', 'new-learning'].includes(chosen?.reason) ? chosen.reason : null;
      const recommendationContext = rec && reason ? { source: 'study-now', reason, strategy: String(rec.strategy ?? ''), availableMinutes: Number(rec.available_minutes), createdAt: restRow(rec, { ts: ['created_at'] }).created_at } : null;
      const receipt = attempt ? doc(attempt.receipt) : null;
      let memoryJudgment = null;
      if (attempt?.id) {
        const j = await one('SELECT id, attempt_id, question_version_id, rating, scale_id, prompt_id, recorded_at FROM study_memory_judgments WHERE learner_id = ? AND attempt_id = ?', learner, attempt.id);
        memoryJudgment = j ? { schemaVersion: 1, type: 'memory.rating', id: j.id, attemptId: j.attempt_id, questionVersionId: j.question_version_id, rating: j.rating,
          ratingLabel: ['', 'Again', 'Hard', 'Good', 'Easy'][j.rating], scaleId: j.scale_id, promptId: j.prompt_id, recordedAt: restRow(j, { ts: ['recorded_at'] }).recorded_at } : null;
      }
      const q = await sessionQuestion(body, current);
      if (!q) return { ...result, blocked: 'question_no_longer_published', receipt, memoryJudgment, recommendationContext };
      let revisionCues = [];
      if (attempt?.id) {
        const m = await one('SELECT intelligence FROM content_library_question_metadata WHERE question_id = ?', q.questionId);
        const intelligence = m ? doc(m.intelligence) : null;
        if (intelligence?.sourceQuestionVersionId === q.questionVersionId) {
          revisionCues = (intelligence.derivatives || []).filter((d) => d.representation === 'revision-cue' && d.sourceQuestionVersionId === q.questionVersionId)
            .map((d) => ({ variantId: d.variantId, version: d.version, stem: d.stem }));
        }
      }
      const media = await learnerMedia(q.questionVersionId);
      const presentation = doc(s.question_presentations)?.[q.questionVersionId];
      return { ...result,
        question: { ...learnerQuestion(q),
          ...(presentation ? { stem: presentation.stem, options: presentation.options, representation: presentation.representation, variantId: presentation.variantId, variantVersion: presentation.variantVersion, sourceQuestionId: q.questionId, sourceQuestionVersionId: q.questionVersionId } : { representation: 'original' }),
          // Invisible per-learner trace mark (ADR-143); visible text is unchanged.
          stem: embedWatermark(presentation ? presentation.stem : q.stem, await watermarkCode(learner, deps.watermarkSalt || 'medretica-watermark-v1')),
          media: media.media, visualInteraction: media.visualInteraction,
          ...(q.provenance?.kind === 'recalled_pyq' ? { recalledImages: { prompt: (await readRecalledImages(db, q.questionVersionId)).prompt } } : {}) },
        receipt, revisionCues, memoryJudgment, recommendationContext };
    };

    // ---- answer confidence (beta; formerly learner-experiment-api) ----
    if (path === '/answer-confidence' || path.startsWith('/answer-confidence/')) {
      const sub = path.slice('/answer-confidence'.length) || '/';
      if (url.search) fail(400, 'query_not_supported');
      if (request.method === 'GET' && sub === '/status') {
        const f = await featureEnabled('answer_confidence_capture');
        if (!f.ok) fail(500, 'feature_entitlement_unavailable');
        return respond(200, { contractId: 'answer-confidence-feature-status-v1', featureKey: 'answer_confidence_capture', enabled: f.value === true, authority: 'server_entitlement' });
      }
      if (request.method === 'GET' && sub === '/export') {
        const list = await allRows('SELECT id, attempt_id, question_version_id, confidence, scale_id, prompt_id, recorded_at FROM study_answer_confidence_events WHERE learner_id = ? ORDER BY recorded_at, id', learner);
        return respond(200, { contractId: 'answer-confidence-export-v1', answerConfidence: list.map((r) => ({ schemaVersion: 1, type: 'confidence.recorded', id: r.id, attemptId: r.attempt_id,
          questionVersionId: r.question_version_id, confidence: r.confidence, scaleId: r.scale_id, promptId: r.prompt_id, recordedAt: restRow(r, { ts: ['recorded_at'] }).recorded_at,
          inferenceAuthority: false, scoringAuthority: false, recommendationAuthority: false })) });
      }
      if (request.method === 'GET' && sub === '/calibration') {
        // ADR-223: computed on read from saved attempts and confidence events; nothing is stored.
        // The query is shared with owner-api's pooled view (ADR-239): src/adapters/d1-calibration.js.
        const attempts = await calibrationAttempts(db, learner);
        const f = await featureEnabled('answer_confidence_capture');
        const summary = answerCalibration(attempts);
        return respond(200, { ...summary, captureEnabled: f.ok && f.value === true });
      }
      if (request.method === 'POST' && sub === '/') {
        const input = await jsonBody(request, 4096);
        if (Object.keys(input).some((k) => !['sessionId', 'confidence'].includes(k)) || !('sessionId' in input) || !('confidence' in input)) fail(400, 'invalid_fields');
        if (typeof input.sessionId !== 'string' || !UUID.test(input.sessionId)) fail(400, 'invalid_session_id');
        const confidence = String(input.confidence || '');
        if (!CONFIDENCE.has(confidence)) fail(400, 'answer_confidence_invalid');
        const f = await featureEnabled('answer_confidence_capture');
        if (!f.ok) fail(500, 'feature_entitlement_unavailable');
        if (f.value !== true) fail(403, 'feature_not_enabled');
        let data; try { data = await recordAnswerConfidence(db, { learner, session: input.sessionId, confidence, now: now() }); } catch { fail(500, 'answer_confidence_write_failed'); }
        if (data?.error === 'session_not_found') fail(404, data.error);
        if (data?.error === 'accepted_attempt_not_found' || data?.error === 'conflicting_answer_confidence') fail(409, data.error);
        if (data?.error) fail(500, 'answer_confidence_write_failed');
        return respond(200, data);
      }
      return fail(404, 'not_found');
    }

    if (request.method === 'GET' && path === '/features') {
      if (url.search) fail(400, 'query_not_supported');
      try { return respond(200, await featureEntitlements(db, { user: learner, now: now() })); } catch { return fail(500, 'feature_entitlements_unavailable'); }
    }

    if (request.method === 'GET' && path === '/questions') {
      const filter = url.searchParams.get('filter') || 'all';
      if ([...url.searchParams.keys()].some((k) => k !== 'filter')) fail(400, 'query_not_supported');
      return respond(200, { questions: await questions(filter) });
    }


    if (request.method === 'GET' && path === '/revision/due') {
      if ([...url.searchParams.keys()].some((k) => k !== 'limit')) fail(400, 'query_not_supported');
      const rawLimit = url.searchParams.get('limit');
      const limit = rawLimit === null ? 20 : integer(Number(rawLimit), 1, 50);
      await rebuildAll();
      const [cat, revisionRows] = await Promise.all([catalog(), revisionState()]);
      const pub = new Map(published(cat.body).map((q) => [q.questionVersionId, q]));
      const generatedAt = now().toISOString(); const nowMs = Date.parse(generatedAt);
      const eligible = revisionRows.filter((row) => pub.has(row.question_version_id)).map((row) => ({ row, dueMs: Date.parse(row.due_at) })).filter((i) => Number.isFinite(i.dueMs));
      const due = eligible.filter((i) => i.dueMs <= nowMs); const upcoming = eligible.filter((i) => i.dueMs > nowMs);
      const seen = new Set(revisionRows.map((row) => String(row.question_version_id)));
      const unseenCount = [...pub.keys()].filter((qv) => !seen.has(qv)).length;
      const items = due.slice(0, limit).map(({ row, dueMs }) => ({ question: learnerQuestion(pub.get(row.question_version_id)),
        schedule: { dueAt: row.due_at, overdueMs: Math.max(0, nowMs - dueMs), policyId: row.policy_id, policyVersion: row.policy_version, projectionVersion: row.projection_version },
        evidence: { attempts: row.attempts, correct: row.correct, incorrect: row.incorrect, consecutiveCorrect: row.consecutive_correct, latestCorrect: row.latest_correct,
          firstAttemptAt: row.first_attempt_at, lastAttemptAt: row.last_attempt_at, lastDurationMs: row.last_duration_ms, eventCount: row.evidence_event_count } }));
      return respond(200, { generatedAt, policy: { id: 'bootstrap-binary-v1', version: 1, evidence: 'binary-correctness', provisional: true }, dueCount: due.length, unseenCount,
        studyNowAvailableCount: due.length + unseenCount, returnedCount: items.length, nextDueAt: upcoming.length ? upcoming[0].row.due_at : null, items });
    }

    // ADR-236: the learner's own reviews due on each of the next `days` Asia/Kolkata days (1–28,
    // default 14), today first, overdue counted in today. Read only; published questions only, as /revision/due.
    if (request.method === 'GET' && path === '/revision/forecast') {
      if ([...url.searchParams.keys()].some((k) => k !== 'days')) fail(400, 'query_not_supported');
      const rawDays = url.searchParams.get('days');
      const days = rawDays === null ? FORECAST_DEFAULT_DAYS : integer(Number(rawDays), FORECAST_MIN_DAYS, FORECAST_MAX_DAYS);
      await rebuildAll();
      const [cat, revisionRows] = await Promise.all([catalog(), revisionState()]);
      const pub = new Set(published(cat.body).map((q) => q.questionVersionId));
      return respond(200, reviewForecast(revisionRows.filter((row) => pub.has(row.question_version_id)).map((row) => row.due_at), { now: now(), days }));
    }

    if (request.method === 'GET' && path === '/revision/fsrs-shadow') {
      if (url.search) fail(400, 'query_not_supported');
      const [evidence, liveRows] = await Promise.all([evidenceRead(fsrsShadowEvidence, 'fsrs_shadow_projection_failed'), revisionState()]);
      const generatedAt = now().toISOString();
      if (evidence.hasReplayableEvidence && !deps.fsrsLib) fail(500, 'fsrs_shadow_projection_failed'); // the engine is not bundled
      const shadowSchedule = buildFsrsShadowSchedule(evidence, liveRows, generatedAt, deps.fsrsLib);
      return respond(200, { generatedAt, mode: 'shadow-scheduler', schedulerControl: false, candidateEngine: FSRS_SHADOW_ENGINE, livePolicyId: evidence.livePolicyId ?? 'bootstrap-binary-v1',
        evidence, shadowSchedule, shadowScheduleReason: !evidence.hasReplayableEvidence ? 'no_real_memory_ratings' : shadowSchedule?.itemCount > 0 ? 'real_memory_ratings_replayed' : 'no_fully_rated_question_history' });
    }

    // The learner's unfinished session, if any, so Study and Library can always offer "Continue" (read only).
    if (request.method === 'GET' && path === '/sessions/open') {
      if (url.search) fail(400, 'query_not_supported');
      const r = await one('SELECT id, position, question_version_ids FROM study_sessions WHERE learner_id = ? AND closed = 0', learner);
      return respond(200, { contractId: 'study-open-session-v1', session: r ? { sessionId: r.id, position: Number(r.position), total: doc(r.question_version_ids)?.length ?? 0 } : null });
    }

    if (request.method === 'GET' && path === '/progress') {
      if (url.search) fail(400, 'query_not_supported');
      return respond(200, summarize(await originalEvents()));
    }

    if (request.method === 'GET' && path === '/diagnostics/mistakes') {
      if (url.search) fail(400, 'query_not_supported');
      const [data, cat] = await Promise.all([evidenceRead(mistakeEvidence, 'mistake_evidence_projection_failed'), catalog()]);
      const conceptMap = new Map((Array.isArray(cat.body?.concepts) ? cat.body.concepts : []).map((c) => [String(c.conceptId), c]));
      const pub = new Map(published(cat.body).map((q) => [String(q.questionVersionId), q]));
      const fingerprints = (Array.isArray(data?.fingerprints) ? data.fingerprints : []).map((row) => {
        const conceptId = String(row.conceptId ?? ''); const concept = conceptMap.get(conceptId);
        const episodes = (Array.isArray(row.episodes) ? row.episodes : []).map((episode) => { const q = pub.get(String(episode.questionVersionId ?? ''));
          return { ...episode, currentQuestion: q ? { questionVersionId: q.questionVersionId, stem: q.stem } : null }; });
        const reasons = ['error-cause-not-observed', 'transfer-error-pattern-not-modeled'];
        if (Number(row.affectedQuestionVersions ?? 0) < 2) reasons.push('single-question-version-error-evidence');
        if (!episodes.some((e) => Number.isInteger(e.memoryRating))) reasons.push('no-error-memory-self-report');
        return { conceptId, label: concept?.label ?? conceptId, aliases: Array.isArray(concept?.aliases) ? concept.aliases : [], subjectTags: Array.isArray(concept?.subjectTags) ? concept.subjectTags : [],
          observed: { ...row, episodes }, interpretation: { status: 'observational-only', causeInferenceEnabled: false, causes: [] }, uncertainty: { reasons } };
      });
      return respond(200, { generatedAt: now().toISOString(), contractId: data?.contractId ?? 'mistake-observation-v1', scope: 'observed-mistake-evidence', causeInferenceEnabled: false, fingerprints });
    }

    if (request.method === 'GET' && path === '/diagnostics/concepts') {
      const [data, cat] = await Promise.all([evidenceRead(conceptEvidence, 'concept_evidence_projection_failed'), catalog()]);
      const catalogConcepts = new Map((Array.isArray(cat.body?.concepts) ? cat.body.concepts : []).map((c) => [String(c.conceptId), c]));
      const concepts = (Array.isArray(data?.concepts) ? data.concepts : []).map((row) => {
        const conceptId = String(row.conceptId ?? ''); const concept = catalogConcepts.get(conceptId); const reasons = [];
        if (Number(row.distinctQuestionVersions ?? 0) < 2) reasons.push('single-question-version-only');
        if (Number(row.repeatAttemptCount ?? 0) < 1) reasons.push('no-repeat-retrieval');
        if (Number(row.ratedAttempts ?? 0) === 0) reasons.push('no-memory-self-report');
        else if (Number(row.ratedAttempts ?? 0) < Number(row.totalAttempts ?? 0)) reasons.push('partial-memory-self-report');
        reasons.push('transfer-evidence-not-modeled');
        if (!concept) reasons.push('concept-not-in-current-catalog');
        return { conceptId, label: concept?.label ?? conceptId, aliases: Array.isArray(concept?.aliases) ? concept.aliases : [], subjectTags: Array.isArray(concept?.subjectTags) ? concept.subjectTags : [],
          observed: row, inference: { status: 'withheld', knowledgeState: 'unestimated', mastery: null, forgetting: null, confidence: null },
          uncertainty: { reasons, distinctQuestionVersions: Number(row.distinctQuestionVersions ?? 0), repeatAttemptCount: Number(row.repeatAttemptCount ?? 0), ratingCoverage: row.ratingCoverage ?? null } };
      });
      return respond(200, { generatedAt: now().toISOString(), contractId: data?.contractId ?? 'concept-observation-v1', scope: 'observed-concept-evidence', inferenceEnabled: false, concepts });
    }

    if (request.method === 'GET' && path === '/revision/policy-evaluation') {
      const data = await evidenceRead(schedulePolicyOutcomes, 'schedule_policy_outcomes_failed');
      return respond(200, { generatedAt: now().toISOString(), scope: 'descriptive-schedule-policy-outcomes', causal: false, livePolicyId: 'bootstrap-binary-v1', outcomes: Array.isArray(data) ? data : [] });
    }

    if (request.method === 'GET' && path === '/study-now/outcomes') {
      const data = await evidenceRead(recommendationOutcomes, 'study_outcome_projection_failed');
      return respond(200, { generatedAt: now().toISOString(), scope: 'descriptive-recommendation-outcomes', causal: false, outcomes: Array.isArray(data) ? data : [] });
    }

    if (request.method === 'GET' && path === '/study-now/integrity') {
      if (url.search) fail(400, 'query_not_supported');
      const data = await evidenceRead(studyNowIntegrity, 'study_now_integrity_unavailable');
      if (!data) fail(500, 'study_now_integrity_unavailable');
      return respond(200, data);
    }

    if (request.method === 'POST' && path === '/study-now/start') {
      const input = await jsonBody(request);
      exactFields(input, ['availableMinutes'], ['maxItems']);
      const availableMinutes = integer(input.availableMinutes, 5, 120);
      const maxItems = input.maxItems === undefined ? 50 : integer(input.maxItems, 1, 50);
      const existing = await openSessionId();
      if (existing) {
        return respond(200, { plan: { generatedAt: now().toISOString(), availableMinutes, selectedCount: null, strategy: 'resume-existing', provisional: true, resumedExisting: true }, session: await sessionState(existing) });
      }
      await rebuildAll();
      const [cat, revisionRows] = await Promise.all([catalog(), revisionState()]);
      const preparation = preparationQuestionScope(published(cat.body), preparationCurriculum, auth.userMetadata?.mlos_preparation_profile);
      const pub = new Map(preparation.questions.map((q) => [q.questionVersionId, q]));
      const generatedAt = now().toISOString();
      const plan = { ...buildStudyNowPlan(revisionRows, pub, availableMinutes, maxItems, generatedAt),
        preparation: { status: preparation.status, registryVersion: preparation.registryVersion, profile: preparation.profile, fallbackReason: preparation.fallbackReason } };
      const ids = plan.selected.map((item) => item.questionVersionId);
      if (!ids.length) return respond(200, { plan, session: null });
      const proposedId = crypto.randomUUID();
      let data; try { data = await startRecommendationSession(db, { learner, id: proposedId, ids, started: generatedAt, availableMinutes, plan, now: now() }); } catch { fail(500, 'study_write_failed'); }
      if (data?.error) fail(data.error === 'session_not_found' ? 404 : 409, data.error);
      const actualId = String(data?.id || proposedId);
      if (data?.resumed === true || actualId !== proposedId) {
        return respond(200, { plan: { ...plan, selectedCount: null, strategy: 'resume-existing', resumedExisting: true, recommendationId: null }, session: await sessionState(actualId) });
      }
      return respond(200, { plan: { ...plan, resumedExisting: false, recommendationId: data?.recommendationId ?? null }, session: await sessionState(actualId) });
    }

    if (request.method === 'POST' && path === '/memory-judgments') {
      const input = await jsonBody(request);
      exactFields(input, ['attemptId', 'rating']);
      const attemptId = identifier(input.attemptId);
      const rating = integer(input.rating, 1, 4);
      let data; try { data = await recordMemoryJudgment(db, { learner, attempt: attemptId, rating, now: now() }); } catch { fail(500, 'memory_judgment_write_failed'); }
      if (data?.error) fail(data.error === 'attempt_not_found' ? 404 : 409, data.error);
      try {
        // The FSRS shadow decision for the question's latest answer; never blocks the rating.
        const [attempts, evidence, liveRows] = await Promise.all([
          allRows('SELECT id, event, presentation FROM study_attempts WHERE learner_id = ? ORDER BY recorded_at, id', learner), fsrsShadowEvidence(db, { learner, now: now() }), revisionState()]);
        const qv = String(data?.questionVersionId || '');
        const latest = attempts.filter((r) => doc(r.presentation)?.representation === 'original').filter((r) => String(doc(r.event)?.questionVersionId || '') === qv).at(-1);
        if (latest?.id === attemptId) {
          if (!deps.fsrsLib) throw new Error('fsrs_engine_unavailable');
          const shadow = buildFsrsShadowSchedule(evidence ?? {}, liveRows, now().toISOString(), deps.fsrsLib);
          const item = shadow?.items?.find((c) => c.questionVersionId === qv);
          if (item) {
            const decided = await recordScheduleDecision(db, { learner, attempt: attemptId, policyId: 'fsrs-shadow', policyVersion: 1, role: 'shadow', configVersion: FSRS_SHADOW_ENGINE.configVersion,
              proposedDueAt: item.fsrsDueAt, now: now(), decision: { engine: FSRS_SHADOW_ENGINE, ratedReviewCount: item.ratedReviewCount, stability: item.stability, difficulty: item.difficulty,
                scheduledDays: item.scheduledDays, reps: item.reps, lapses: item.lapses, state: item.state, liveDueAt: item.liveDueAt, dueDeltaMs: item.dueDeltaMs } }).catch(() => ({ error: 'schedule_decision_failed' }));
            if (decided?.error) console.warn(JSON.stringify({ event: 'schedule_decision_deferred', policyId: 'fsrs-shadow', role: 'shadow', code: decided.error }));
          }
        }
      } catch (e) { console.warn(JSON.stringify({ event: 'fsrs_shadow_decision_deferred', code: e instanceof Error ? e.message : 'shadow_decision_failed' })); }
      return respond(200, data);
    }

    if (request.method === 'GET' && path === '/exam-simulator/test-readiness') {
      if (auth.internalExamTester !== true) fail(403, 'internal_exam_test_forbidden');
      return respond(200, await readinessRoute(mockTestReadiness, 'exam_mock_test_readiness_failed'));
    }
    if (request.method === 'GET' && path === '/exam-simulator/readiness') return respond(200, await readinessRoute(mockReadiness, 'exam_mock_readiness_failed'));

    if (request.method === 'POST' && (path === '/exam-simulator/runs' || path === '/exam-simulator/test-runs')) {
      const testing = path === '/exam-simulator/test-runs';
      if (url.search) fail(400, 'query_not_supported');
      if (testing && auth.internalExamTester !== true) fail(403, 'internal_exam_test_forbidden');
      const input = await jsonBody(request);
      exactFields(input, ['ruleSetId']);
      const ruleSetId = identifier(input.ruleSetId);
      const at = now().toISOString();
      const existing = await getOpenExamRun();
      if (existing) {
        const synced = await syncExamClock(existing, at);
        const existingIsTest = synced.state?.assembly?.testingOnly === true;
        if (testing) {
          if (synced.status === 'in_progress' && !existingIsTest) return respond(409, { error: 'exam_production_run_already_open' });
          if (synced.status === 'in_progress' && synced.rule_set_id !== ruleSetId) return respond(409, { error: 'exam_run_already_open' });
          if (synced.status === 'in_progress' && existingIsTest) return respond(200, await examRunView(synced, at, true));
        } else {
          if (synced.status === 'in_progress' && existingIsTest) return respond(409, { error: 'exam_internal_test_run_already_open' });
          if (synced.status === 'in_progress' && synced.rule_set_id !== ruleSetId) return respond(409, { error: 'exam_run_already_open', run: await examRunView(synced, at, true) });
          if (synced.status === 'in_progress') return respond(200, await examRunView(synced, at, true));
        }
      }
      let readiness;
      try { readiness = await (testing ? mockTestReadiness : mockReadiness)(db, { ruleSetId }); } catch (e) {
        if (rpcMessage(e).includes('exam_rule_set_not_available')) fail(404, 'exam_rule_set_not_available');
        fail(500, testing ? 'exam_mock_test_readiness_failed' : 'exam_mock_readiness_failed');
      }
      const notReady = testing ? 'exam_mock_test_not_ready' : 'exam_mock_not_ready';
      if (readiness?.ready !== true) return respond(409, { error: notReady, readiness: { ...readiness, generatedAt: at } });
      const rule = await getExamRuleSet(ruleSetId);
      const runId = crypto.randomUUID(); const assemblySeed = crypto.randomUUID();
      let assembly;
      try { assembly = await (testing ? assembleTestMock : assembleMock)(db, { ruleSetId, seed: assemblySeed }); } catch { fail(500, testing ? 'exam_mock_test_assembly_failed' : 'exam_mock_assembly_failed'); }
      if (assembly?.ready !== true || !Array.isArray(assembly?.questionVersionIds) || (testing && assembly?.testingOnly !== true)) return respond(409, { error: notReady, readiness: assembly });
      const orderedIds = await seededQuestionOrder(assembly.questionVersionIds.map((v) => identifier(v)), assemblySeed);
      const caveats = Array.isArray(rule.rule_set?.caveats) ? rule.rule_set.caveats : [];
      const baseState = createLockedSectionRuntimeRun({ runId, examId: String(rule.exam_id), ruleSetId: String(rule.rule_set_id),
        caveats: testing ? [...caveats, 'Internal engineering test content may include AI-test-reviewed items that are not production published.'] : caveats,
        sections: rule.rule_set.rules.sections, totalQuestions: Number(rule.total_questions), totalDurationSeconds: Number(rule.total_duration_seconds), questionVersionIds: orderedIds, startedAt: at });
      const state = { ...structuredClone(baseState), assembly: testing
        ? { policyId: String(assembly.policyId || 'human-published-plus-ai-test-reviewed-v1'), catalogVersion: Number(assembly.catalogVersion), ruleSetSha256: String(rule.rule_set_sha256),
          examBlueprintFidelity: assembly.examBlueprintFidelity === true, contentMixFidelity: String(assembly.contentMixFidelity || 'exam-priority-planned-not-yet-validated'), testingOnly: true,
          productionEquivalent: false, aiTestOnlyQuestions: Number(assembly.aiTestOnlyQuestions ?? 0) }
        : { policyId: String(assembly.policyId || 'distinct-published-randomized-v1'), catalogVersion: Number(assembly.catalogVersion), ruleSetSha256: String(rule.rule_set_sha256),
          examBlueprintFidelity: assembly.examBlueprintFidelity === true, contentMixFidelity: String(assembly.contentMixFidelity || 'unstratified-reviewed-pool') } };
      let data;
      try { data = await createRun(db, { learner, run: runId, examId: rule.exam_id, ruleSetId: rule.rule_set_id, engineId: state.engineId, state, startedAt: state.startedAt, scheduledEndAt: state.scheduledEndAt, now: now() }); }
      catch (e) {
        if (rpcMessage(e).includes('exam_run_already_open')) {
          const open = await getOpenExamRun();
          if (testing) { if (open?.state?.assembly?.testingOnly === true) return respond(200, await examRunView(open, at, true)); return respond(409, { error: 'exam_production_run_already_open' }); }
          if (open) return respond(200, await examRunView(open, at, true));
        }
        fail(500, 'exam_run_create_failed');
      }
      return respond(200, await examRunView(newRunRow(rule, state, data, runId, at), at, false));
    }

    if (request.method === 'GET' && path === '/exam-simulator/runs/current') {
      if (url.search) fail(400, 'query_not_supported');
      const row = await getOpenExamRun();
      if (!row) return respond(200, { contractId: 'exam-run-view-v1', run: null });
      requireExamRunAccess(row);
      const at = now().toISOString();
      return respond(200, await examRunView(await syncExamClock(row, at), at, true));
    }

    const examRunReadMatch = path.match(/^\/exam-simulator\/runs\/([a-zA-Z0-9-]+)$/);
    if (request.method === 'GET' && examRunReadMatch) {
      if (url.search) fail(400, 'query_not_supported');
      const at = now().toISOString();
      const row = requireExamRunAccess(await getExamRun(identifier(examRunReadMatch[1])));
      return respond(200, await examRunView(await syncExamClock(row, at), at, true));
    }

    const examRunAutopsyMatch = path.match(/^\/exam-simulator\/runs\/([a-zA-Z0-9-]+)\/autopsy$/);
    if (request.method === 'GET' && examRunAutopsyMatch) {
      if (url.search) fail(400, 'query_not_supported');
      const runId = identifier(examRunAutopsyMatch[1]); const at = now().toISOString();
      let row = requireExamRunAccess(await getExamRun(runId));
      row = await syncExamClock(row, at);
      if (row.status !== 'completed' || row.state?.status !== 'completed') return respond(409, { error: 'gt_autopsy_requires_completed_run', status: row.state?.status ?? row.status });
      const receipt = await getExamReceipt(runId);
      if (!receipt) fail(500, 'gt_autopsy_receipt_unavailable');
      const qvs = row.state.sections.flatMap((section) => (Array.isArray(section?.questionVersionIds) ? section.questionVersionIds.map((id) => identifier(id)) : []));
      const [catalogData, events, media] = await Promise.all([examCatalogQuestionMap(), getExamRunEvents(runId), getExamMediaMetadata(qvs)]);
      const questions = qvs.map((qv) => { const q = catalogData.byVersion.get(qv); if (!q) fail(500, 'exam_question_version_unavailable'); return q; });
      const concepts = Array.isArray(catalogData.catalog.body?.concepts) ? catalogData.catalog.body.concepts : [];
      let autopsy;
      try { autopsy = buildGtAutopsyV1({ run: row.state, receipt, questions, concepts, events, media }); } catch (e) {
        console.warn(JSON.stringify({ event: 'gt_autopsy_projection_failed', code: e instanceof Error ? e.message : 'gt_autopsy_projection_failed' }));
        fail(500, 'gt_autopsy_projection_failed');
      }
      return respond(200, autopsy);
    }

    const examRunActionMatch = path.match(/^\/exam-simulator\/runs\/([a-zA-Z0-9-]+)\/(answer|review)$/);
    if (request.method === 'POST' && examRunActionMatch) {
      if (url.search) fail(400, 'query_not_supported');
      const runId = identifier(examRunActionMatch[1]); const action = examRunActionMatch[2];
      const input = await jsonBody(request); const at = now().toISOString();
      exactFields(input, action === 'answer' ? ['requestId', 'expectedRevision', 'questionVersionId', 'optionId'] : ['requestId', 'expectedRevision', 'questionVersionId', 'markedForReview']);
      const requestId = identifier(input.requestId); const expectedRevision = integer(input.expectedRevision, 0, 1000000); const questionVersionId = identifier(input.questionVersionId);
      const optionId = action === 'answer' ? (input.optionId === null ? null : identifier(input.optionId)) : null;
      const markedForReview = action === 'review' ? input.markedForReview : null;
      if (action === 'review' && typeof markedForReview !== 'boolean') fail(400, 'invalid_review_flag');
      const prior = await getExamRunEvent(runId, requestId);
      if (prior) {
        const same = action === 'answer' ? prior.event_type === 'answer.set' && prior.event?.questionVersionId === questionVersionId && prior.event?.optionId === optionId
          : prior.event_type === 'review.set' && prior.event?.questionVersionId === questionVersionId && prior.event?.markedForReview === markedForReview;
        if (!same) fail(409, 'exam_request_key_collision');
        const current = await syncExamClock(requireExamRunAccess(await getExamRun(runId)), at);
        return respond(200, { ...(await examRunView(current, at, true)), idempotent: true });
      }
      let row = await syncExamClock(requireExamRunAccess(await getExamRun(runId)), at);
      if (row.status !== 'in_progress') return respond(409, { error: 'exam_run_completed', run: await examRunView(row, at, true) });
      if (Number(row.state_revision) !== expectedRevision) return respond(409, { error: 'exam_revision_conflict', run: await examRunView(row, at, true) });
      let nextState; let event; let eventType;
      try {
        if (action === 'answer') {
          if (optionId !== null) {
            const q = (await examCatalogQuestionMap()).byVersion.get(questionVersionId);
            if (!q) fail(500, 'exam_question_version_unavailable');
            if (!Array.isArray(q.options) || !q.options.some((o) => o?.optionId === optionId)) fail(400, 'invalid_option');
          }
          nextState = setExamAnswer(row.state, { questionVersionId, optionId, at }); eventType = 'answer.set'; event = { questionVersionId, optionId, serverRecordedAt: at };
        } else {
          nextState = setExamReview(row.state, { questionVersionId, markedForReview, at }); eventType = 'review.set'; event = { questionVersionId, markedForReview, serverRecordedAt: at };
        }
      } catch (e) {
        if (e instanceof ApiError) throw e;
        const code = e instanceof Error ? e.message : 'exam_transition_rejected';
        if (['section_locked', 'future_section_locked', 'question_not_in_exam_run', 'exam_run_completed'].includes(code)) return respond(409, { error: code, run: await examRunView(row, at, true) });
        throw e;
      }
      let data;
      try { data = await applyTransition(db, { learner, run: runId, requestKey: requestId, expectedRevision, eventType, event, nextState, occurredAt: at, completionReceipt: null, now: now() }); }
      catch (e) {
        const m = rpcMessage(e);
        if (m.includes('exam_revision_conflict')) return respond(409, { error: 'exam_revision_conflict', run: await examRunView(await getExamRun(runId), at, true) });
        if (m.includes('exam_request_key_collision')) fail(409, 'exam_request_key_collision');
        if (m.includes('exam_run_not_open')) fail(409, 'exam_run_completed');
        fail(500, 'exam_run_write_failed');
      }
      row = { ...row, state_revision: Number(data?.revision ?? expectedRevision + 1), status: String(data?.status ?? nextState.status), state: data?.state ?? nextState, updated_at: at };
      return respond(200, await examRunView(row, at, false));
    }

    const examRunCancelMatch = path.match(/^\/exam-simulator\/runs\/([a-zA-Z0-9-]+)\/cancel$/);
    if (request.method === 'POST' && examRunCancelMatch) {
      if (url.search) fail(400, 'query_not_supported');
      const runId = identifier(examRunCancelMatch[1]);
      const input = await jsonBody(request);
      exactFields(input, ['requestId', 'expectedRevision']);
      const requestId = identifier(input.requestId); const expectedRevision = integer(input.expectedRevision, 0, 1000000);
      const reason = 'user_abandoned'; const at = now().toISOString();
      const prior = await getExamRunEvent(runId, requestId);
      if (prior) {
        if (!(prior.event_type === 'run.cancelled' && prior.event?.reason === reason)) fail(409, 'exam_request_key_collision');
        const current = requireExamRunAccess(await getExamRun(runId));
        return respond(200, { ...(await examRunView(current, at, true)), idempotent: true });
      }
      let row = await syncExamClock(requireExamRunAccess(await getExamRun(runId)), at);
      if (row.status === 'completed') return respond(409, { error: 'exam_run_completed', run: await examRunView(row, at, true) });
      if (row.status === 'cancelled') return respond(409, { error: 'exam_run_cancelled', run: await examRunView(row, at, true) });
      if (Number(row.state_revision) !== expectedRevision) return respond(409, { error: 'exam_revision_conflict', run: await examRunView(row, at, true) });
      let nextState;
      try { nextState = cancelExamRun(row.state, { at, reason }); } catch (e) {
        const code = e instanceof Error ? e.message : 'exam_transition_rejected';
        if (['exam_run_completed', 'exam_run_cancelled', 'exam_run_not_open'].includes(code)) return respond(409, { error: code, run: await examRunView(row, at, true) });
        throw e;
      }
      let data;
      try { data = await applyTransition(db, { learner, run: runId, requestKey: requestId, expectedRevision, eventType: 'run.cancelled', event: { reason, fromSectionIndex: row.state.currentSectionIndex, serverRecordedAt: at }, nextState, occurredAt: at, completionReceipt: null, now: now() }); }
      catch (e) {
        const m = rpcMessage(e);
        if (m.includes('exam_revision_conflict')) return respond(409, { error: 'exam_revision_conflict', run: await examRunView(await getExamRun(runId), at, true) });
        if (m.includes('exam_request_key_collision')) fail(409, 'exam_request_key_collision');
        if (m.includes('exam_run_not_open')) fail(409, 'exam_run_cancelled');
        fail(500, 'exam_run_cancel_failed');
      }
      row = { ...row, state_revision: Number(data?.revision ?? expectedRevision + 1), status: String(data?.status ?? nextState.status), state: data?.state ?? nextState, updated_at: at };
      return respond(200, await examRunView(row, at, false));
    }

    if (request.method === 'GET' && path === '/exam-dna') {
      const param = url.searchParams.get('examId');
      const examId = param === null || param === '' ? null : identifier(param);
      let data; try { data = await examDnaObservations(db, { examId }); } catch { fail(500, 'exam_dna_projection_failed'); }
      return respond(200, { ...data, generatedAt: now().toISOString() });
    }

    if (request.method === 'GET' && path === '/vault/search') {
      const qRaw = url.searchParams.get('q') ?? '';
      if ([...url.searchParams.keys()].some((k) => k !== 'q')) fail(400, 'query_not_supported');
      const q = qRaw.trim().toLocaleLowerCase();
      if (q.length < 2 || q.length > 120) fail(400, 'vault_search_query_invalid');
      const [cat, notes, annotations] = await Promise.all([catalog(), publishedNotes('id, concept_id, version, title, body_markdown, published_at'), vaultAnnotations()]);
      const noteByConcept = new Map(notes.map((r) => [String(r.concept_id), r]));
      const byConcept = new Map();
      for (const row of annotations) { const k = String(row.concept_id); const list = byConcept.get(k) ?? []; list.push(row); byConcept.set(k, list); }
      const normalize = (v) => String(v ?? '').toLocaleLowerCase();
      const hiddenConcepts = await hiddenVaultConcepts(cat.body, [...noteByConcept.keys()]);
      const results = (Array.isArray(cat.body?.concepts) ? cat.body.concepts : []).filter((c) => !hiddenConcepts.has(String(c.conceptId))).flatMap((concept, catalogOrder) => {
        const conceptId = String(concept.conceptId); const canonical = noteByConcept.get(conceptId); const personal = byConcept.get(conceptId) ?? [];
        const fields = { label: normalize(concept.label), aliases: normalize((Array.isArray(concept.aliases) ? concept.aliases : []).join(' ')),
          subjectTags: normalize((Array.isArray(concept.subjectTags) ? concept.subjectTags : []).join(' ')), canonicalTitle: normalize(canonical?.title),
          canonicalBody: normalize(canonical?.body_markdown), personal: normalize(personal.map((r) => r.body_markdown).join(' ')) };
        const matchedIn = Object.entries(fields).filter(([, v]) => v.includes(q)).map(([f]) => f);
        if (!matchedIn.length) return [];
        const rank = (fields.label === q ? 0 : fields.label.includes(q) ? 1 : 10) + (fields.aliases.includes(q) ? 2 : 0) + (fields.subjectTags.includes(q) ? 3 : 0)
          + (fields.canonicalTitle.includes(q) ? 4 : 0) + (fields.personal.includes(q) ? 5 : 0) + (fields.canonicalBody.includes(q) ? 6 : 0);
        return [{ conceptId, label: concept.label, aliases: Array.isArray(concept.aliases) ? concept.aliases : [], subjectTags: Array.isArray(concept.subjectTags) ? concept.subjectTags : [], matchedIn,
          canonicalNote: canonical ? { noteVersionId: canonical.id, version: canonical.version, title: canonical.title, publishedAt: canonical.published_at } : null,
          annotationCount: personal.length, rank, catalogOrder }];
      }).sort((a, b) => a.rank - b.rank || a.catalogOrder - b.catalogOrder || String(a.conceptId).localeCompare(String(b.conceptId)))
        .slice(0, 50).map(({ rank, catalogOrder, ...row }) => row);
      return respond(200, { query: qRaw.trim(), count: results.length, results });
    }

    if (request.method === 'GET' && path === '/vault/concepts') {
      if (url.search) fail(400, 'query_not_supported');
      const [cat, notes, annotations] = await Promise.all([catalog(), publishedNotes('id, concept_id, version, title, published_at'), vaultAnnotations()]);
      const noteByConcept = new Map(notes.map((r) => [String(r.concept_id), r]));
      const counts = new Map(); const corrections = new Map();
      for (const row of annotations) { const k = String(row.concept_id); counts.set(k, (counts.get(k) ?? 0) + 1); if (row.annotation_kind === 'correction') corrections.set(k, (corrections.get(k) ?? 0) + 1); }
      const hiddenConcepts = await hiddenVaultConcepts(cat.body, [...noteByConcept.keys()]);
      const concepts = Array.isArray(cat.body?.concepts) ? cat.body.concepts.filter((c) => !hiddenConcepts.has(String(c.conceptId))).map((concept) => { const canonical = noteByConcept.get(String(concept.conceptId));
        return { conceptId: concept.conceptId, label: concept.label, aliases: Array.isArray(concept.aliases) ? concept.aliases : [], subjectTags: Array.isArray(concept.subjectTags) ? concept.subjectTags : [],
          canonicalNote: canonical ? { noteVersionId: canonical.id, version: canonical.version, title: canonical.title, publishedAt: canonical.published_at } : null,
          annotationCount: counts.get(String(concept.conceptId)) ?? 0, correctionCount: corrections.get(String(concept.conceptId)) ?? 0 }; }) : [];
      return respond(200, { catalogVersion: cat.version, count: concepts.length, concepts });
    }

    const vaultConceptMatch = path.match(/^\/vault\/concepts\/([^/]{1,480})$/);
    if (request.method === 'GET' && vaultConceptMatch) {
      if (url.search) fail(400, 'query_not_supported');
      let conceptId; try { conceptId = identifier(decodeURIComponent(vaultConceptMatch[1])); } catch { fail(400, 'invalid_identifier'); }
      let concept; let notes; let annotations; let cat;
      try {
        [cat, concept, notes, annotations] = await Promise.all([catalog(), catalogConcept(db, conceptId),
          allRows("SELECT id, concept_id, version, title, body_markdown, source_ids, content_sha256, published_at FROM neural_canonical_note_versions WHERE concept_id = ? AND status = 'published'", conceptId),
          vaultAnnotations(conceptId)]);
      } catch (e) { if (e instanceof ApiError) throw e; fail(500, 'vault_read_failed'); }
      if (notes.length > 1) fail(500, 'vault_read_failed'); // maybeSingle over more than one row
      if (!concept) fail(404, 'vault_concept_not_found');
      if ((await hiddenVaultConcepts(cat.body, notes[0] ? [notes[0].concept_id] : [])).has(conceptId)) fail(404, 'vault_concept_not_found');
      const canonical = notes[0] ? restRow(notes[0], { ts: ['published_at'], json: ['source_ids'] }) : null;
      const catalogQuestions = Array.isArray(cat.body?.questions) ? cat.body.questions : [];
      return respond(200, { concept,
        canonicalNote: canonical ? { noteVersionId: canonical.id, conceptId: canonical.concept_id, version: canonical.version, title: canonical.title, bodyMarkdown: canonical.body_markdown,
          sourceIds: canonical.source_ids, contentSha256: canonical.content_sha256, publishedAt: canonical.published_at } : null,
        annotations: annotations.map((row) => {
          const annotationKind = row.annotation_kind === 'correction' ? 'correction' : 'note';
          const targetType = annotationKind === 'correction' ? row.correction_target_type : null; const targetId = annotationKind === 'correction' ? row.correction_target_id : null;
          let targetState = null; let targetLabel = null;
          if (annotationKind === 'correction' && targetType === 'canonical_note') {
            targetLabel = canonical?.id === targetId ? canonical?.title ?? null : 'Earlier canonical note version';
            targetState = canonical ? (canonical.id === targetId && canonical.content_sha256 === row.correction_target_sha256 ? 'current' : 'canonical-updated') : 'target-unavailable';
          }
          if (annotationKind === 'correction' && targetType === 'question_version') {
            const tq = catalogQuestions.find((x) => x?.questionVersionId === targetId);
            targetLabel = tq?.stem ?? 'Earlier question version';
            targetState = !tq ? 'target-unavailable' : tq.status === 'published' ? 'current' : tq.status === 'retired' ? 'question-retired' : 'target-unavailable';
          }
          return { annotationId: row.id, annotationKind, conceptId: row.concept_id, bodyMarkdown: row.body_markdown, anchorNoteVersionId: row.anchor_note_version_id,
            anchorState: row.anchor_note_version_id ? (canonical ? (row.anchor_note_version_id === canonical.id ? 'current' : 'canonical-updated') : 'anchor-unavailable') : 'unanchored',
            targetType, targetId, targetSha256: annotationKind === 'correction' ? row.correction_target_sha256 : null, targetState, targetLabel, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at };
        }) });
    }

    if (request.method === 'GET' && ['/activity', '/exam-simulator/history'].includes(path)) {
      try {
        return respond(200, await readLearnerNavigation({ admin: d1RestReader(db, REST_TABLES), learnerId: learner, path, search: url.search, internalExamTester: auth.internalExamTester === true }));
      } catch (error) {
        const code = error instanceof Error ? error.message : 'navigation_read_failed';
        fail(['query_not_supported', 'offset_invalid'].includes(code) ? 400 : 500, code);
      }
    }

    const attemptReviewMatch = path.match(/^\/attempts\/([a-zA-Z0-9:_@.\-]{1,160})\/review$/);
    if (request.method === 'GET' && attemptReviewMatch) {
      try {
        return respond(200, await readLearnerAttemptReview({ admin: d1RestReader(db, REST_TABLES), learnerId: learner, attemptId: attemptReviewMatch[1], search: url.search, getCatalog: catalog, isContentAdmin: isAdmin }));
      } catch (error) {
        const code = error instanceof Error ? error.message : 'attempt_review_read_failed';
        fail(code === 'attempt_not_found' ? 404 : ['query_not_supported', 'invalid_identifier'].includes(code) ? 400 : 500,
          ['attempt_not_found', 'query_not_supported', 'invalid_identifier', 'attempt_evidence_invalid'].includes(code) ? code : 'attempt_review_read_failed');
      }
    }

    if (request.method === 'GET' && path === '/export') {
      const [sessions, events, bookmarks, recommendations, memoryJudgments, scheduleDecisions, annotations, reports] = await Promise.all([
        allRows('SELECT id, position, closed, question_version_ids, created_at FROM study_sessions WHERE learner_id = ?', learner),
        originalEvents(),
        allRows('SELECT question_version_id FROM study_bookmarks WHERE learner_id = ?', learner),
        allRows('SELECT id, session_id, strategy, available_minutes, plan, created_at FROM study_recommendation_events WHERE learner_id = ?', learner),
        allRows('SELECT id, attempt_id, question_version_id, rating, scale_id, prompt_id, recorded_at FROM study_memory_judgments WHERE learner_id = ?', learner),
        allRows('SELECT id, attempt_id, question_version_id, policy_id, policy_version, role, config_version, evidence_cutoff_at, proposed_due_at, decision, created_at FROM study_schedule_decision_events WHERE learner_id = ?', learner),
        vaultAnnotations(),
        allRows('SELECT id, concept_id, target_type, target_id, target_sha256, report_kind, details, suggested_correction, created_at, contract_id FROM learner_content_issue_reports WHERE learner_id = ?', learner)]);
      const rest = (list, spec) => list.map((r) => restRow(r, spec));
      return respond(200, { schemaVersion: 1, scope: 'cloud-study', learnerId: learner, events,
        bookmarks: bookmarks.map((r) => r.question_version_id).sort(pgTextCompare),
        sessions: ordered(rest(sessions, { ts: ['created_at'], json: ['question_version_ids'], bool: ['closed'] }), ['created_at', 'time'], ['id']),
        recommendations: ordered(rest(recommendations, { ts: ['created_at'], json: ['plan'] }), ['created_at', 'time'], ['id']),
        memoryJudgments: ordered(rest(memoryJudgments, { ts: ['recorded_at'] }), ['recorded_at', 'time'], ['id']),
        scheduleDecisions: ordered(rest(scheduleDecisions, { ts: ['evidence_cutoff_at', 'proposed_due_at', 'created_at'], json: ['decision'] }), ['evidence_cutoff_at', 'time'], ['id']),
        neuralVault: { annotations,
          contentIssueReports: ordered(rest(reports, { ts: ['created_at'] }), ['created_at', 'time'], ['id']).map((row) => ({ reportId: row.id, contractId: row.contract_id, conceptId: row.concept_id,
            targetType: row.target_type, targetId: row.target_id, targetSha256: row.target_sha256, reportKind: row.report_kind, details: row.details, suggestedCorrection: row.suggested_correction,
            createdAt: row.created_at, canonicalAuthority: false, learnerModelAuthority: false })) } });
    }

    if (request.method === 'POST' && path === '/vault/annotations') {
      const input = await jsonBody(request, 24576);
      exactFields(input, ['conceptId', 'bodyMarkdown'], ['anchorNoteVersionId']);
      const conceptId = identifier(input.conceptId);
      if (typeof input.bodyMarkdown !== 'string' || new TextEncoder().encode(input.bodyMarkdown).byteLength > 20000) fail(400, 'invalid_note_body');
      const anchor = input.anchorNoteVersionId === undefined || input.anchorNoteVersionId === null ? null : identifier(input.anchorNoteVersionId);
      let data; try { data = await createAnnotation(db, { learner, conceptId, bodyMarkdown: input.bodyMarkdown, anchorNoteVersionId: anchor, now: now() }); } catch { fail(500, 'vault_write_failed'); }
      if (data?.error) fail(data.error === 'neural_concept_unknown' ? 404 : 409, data.error);
      return respond(200, data);
    }

    if (request.method === 'POST' && path === '/vault/corrections') {
      if (url.search) fail(400, 'query_not_supported');
      const input = await jsonBody(request, 24576);
      exactFields(input, ['conceptId', 'targetType', 'targetId', 'bodyMarkdown']);
      const conceptId = identifier(input.conceptId);
      const targetType = String(input.targetType || '');
      if (!['canonical_note', 'question_version'].includes(targetType)) fail(400, 'neural_correction_target_invalid');
      const targetId = identifier(input.targetId);
      if (typeof input.bodyMarkdown !== 'string' || !input.bodyMarkdown.trim() || new TextEncoder().encode(input.bodyMarkdown).byteLength > 20000) fail(400, 'invalid_note_body');
      let data;
      try { data = await createPersonalCorrection(db, { learner, conceptId, targetType, targetId, bodyMarkdown: input.bodyMarkdown, now: now() }); } catch (error) {
        const message = String(error?.message || '');
        if (message.includes('neural_correction_target_unavailable')) fail(409, 'neural_correction_target_unavailable');
        if (message.includes('neural_correction_target_invalid') || message.includes('neural_correction_invalid')) fail(400, 'neural_correction_invalid');
        fail(500, 'vault_write_failed');
      }
      if (data?.error) fail(data.error === 'neural_correction_already_exists' ? 409 : 400, data.error);
      return respond(200, data);
    }

    if (request.method === 'POST' && path === '/content-reports') {
      if (url.search) fail(400, 'query_not_supported');
      const input = await jsonBody(request, 24576);
      exactFields(input, ['conceptId', 'targetType', 'targetId', 'reportKind', 'shareCorrection'], ['details', 'correctionAnnotationId']);
      const conceptId = identifier(input.conceptId);
      const targetType = String(input.targetType || '');
      if (!['canonical_note', 'question_version'].includes(targetType)) fail(400, 'learner_content_report_invalid');
      const targetId = identifier(input.targetId);
      const reportKind = String(input.reportKind || '');
      if (!['incorrect', 'outdated', 'ambiguous', 'missing_context', 'other'].includes(reportKind)) fail(400, 'learner_content_report_invalid');
      if (typeof input.shareCorrection !== 'boolean') fail(400, 'learner_content_report_invalid');
      const details = input.details === undefined || input.details === null || String(input.details).trim() === '' ? null : String(input.details).trim();
      if (details !== null && details.length > 4000) fail(400, 'learner_content_report_invalid');
      const correctionAnnotationId = input.correctionAnnotationId === undefined || input.correctionAnnotationId === null ? null : identifier(input.correctionAnnotationId);
      let data;
      try { data = await reportContentIssue(db, { learner, conceptId, targetType, targetId, reportKind, details, correctionAnnotationId, shareCorrection: input.shareCorrection, now: now(), includeAdminPreview: targetType === 'question_version' && await isAdmin() }); } catch (error) {
        const message = String(error?.message || '');
        if (message.includes('neural_correction_target_unavailable')) fail(409, 'content_report_target_unavailable');
        if (message.includes('learner_content_report_')) fail(400, message.match(/learner_content_report_[a-z_]+/)?.[0] || 'learner_content_report_invalid');
        fail(500, 'content_report_write_failed');
      }
      if (data?.error) fail(data.error === 'learner_content_report_already_submitted' ? 409 : 400, data.error);
      if (data?.canonicalAuthority !== false || data?.learnerModelAuthority !== false) fail(500, 'content_report_write_failed');
      return respond(200, data);
    }

    const vaultAnnotationMatch = path.match(/^\/vault\/annotations\/([a-zA-Z0-9-]+)$/);
    if (request.method === 'PATCH' && vaultAnnotationMatch) {
      const input = await jsonBody(request, 24576);
      exactFields(input, ['expectedRevision', 'bodyMarkdown']);
      if (typeof input.bodyMarkdown !== 'string' || new TextEncoder().encode(input.bodyMarkdown).byteLength > 20000) fail(400, 'invalid_note_body');
      const annotationId = identifier(vaultAnnotationMatch[1]); const expectedRevision = integer(input.expectedRevision, 1, 1000000);
      let data; try { data = await updateAnnotation(db, { learner, annotationId, expectedRevision, bodyMarkdown: input.bodyMarkdown, now: now() }); } catch { fail(500, 'vault_write_failed'); }
      if (data?.error) fail(data.error === 'neural_annotation_not_found' ? 404 : 409, data.error);
      return respond(200, data);
    }
    if (request.method === 'DELETE' && vaultAnnotationMatch) {
      const annotationId = identifier(vaultAnnotationMatch[1]);
      let data; try { data = await deleteAnnotation(db, { learner, annotationId }); } catch { fail(500, 'vault_write_failed'); }
      if (data?.error) fail(404, data.error);
      return respond(200, data);
    }

    const summaryMatch = path.match(/^\/sessions\/([a-zA-Z0-9-]+)\/summary$/);
    if (request.method === 'GET' && summaryMatch) {
      const s = await sessionRow(identifier(summaryMatch[1]), 'id, closed, question_version_ids');
      if (!s) fail(404, 'session_not_found');
      const ids = doc(s.question_version_ids);
      const [attempts, { body }] = await Promise.all([
        allRows('SELECT position, event, presentation FROM study_attempts WHERE session_id = ? AND learner_id = ? ORDER BY position LIMIT 50', s.id, learner), catalog()]);
      let revisions = null;
      try {
        revisions = ids.length ? (await allRows('SELECT question_version_id, due_at FROM study_revision_state WHERE learner_id = ? AND question_version_id IN (SELECT value FROM json_each(?)) LIMIT 50', learner, JSON.stringify(ids)))
          .map((r) => restRow(r, { ts: ['due_at'] })) : [];
      } catch { revisions = null; } // Missing schedule is not zero scheduled reviews.
      return respond(200, buildSessionSummary({ session: { id: s.id, closed: s.closed === 1, question_version_ids: ids },
        attempts: attempts.map((r) => ({ position: r.position, event: doc(r.event), presentation: doc(r.presentation) })), revisions, concepts: body.concepts, generatedAt: now().toISOString() }));
    }

    const sessionMatch = path.match(/^\/sessions\/([a-zA-Z0-9-]+)$/);
    if (request.method === 'GET' && sessionMatch) return respond(200, await sessionState(sessionMatch[1]));

    if (request.method === 'POST' && path === '/sessions') {
      const input = await jsonBody(request);
      exactFields(input, [], ['limit', 'filter']);
      const limit = input.limit === undefined ? 15 : integer(input.limit, 1, 50);
      const filter = input.filter === undefined ? 'all' : String(input.filter);
      if (!['all', 'incorrect', 'bookmarks'].includes(filter)) fail(400, 'invalid_filter');
      const ids = (await questions(filter)).slice(0, limit).map((q) => q.questionVersionId);
      if (!ids.length) fail(409, 'no_published_questions');
      const id = crypto.randomUUID();
      let data; try { data = await startSession(db, { learner, id, ids, started: now().toISOString(), now: now() }); } catch { fail(500, 'study_write_failed'); }
      if (data?.error) fail(data.error === 'session_not_found' ? 404 : 409, data.error);
      return respond(200, await sessionState(data?.id || id));
    }

    if (request.method === 'POST' && path === '/bookmarks') {
      const input = await jsonBody(request);
      exactFields(input, ['questionVersionId', 'bookmarked']);
      const qv = identifier(input.questionVersionId);
      if (typeof input.bookmarked !== 'boolean') fail(400, 'invalid_bookmark');
      try {
        if (input.bookmarked) {
          if (!(await questions('all')).some((q) => q.questionVersionId === qv)) fail(404, 'question_not_available');
          await db.prepare('INSERT INTO study_bookmarks (learner_id, question_version_id, created_at) VALUES (?, ?, ?) ON CONFLICT (learner_id, question_version_id) DO NOTHING').bind(learner, qv, now().toISOString()).run();
        } else {
          await db.prepare('DELETE FROM study_bookmarks WHERE learner_id = ? AND question_version_id = ?').bind(learner, qv).run();
        }
      } catch (e) { if (e instanceof ApiError) throw e; fail(500, 'study_write_failed'); }
      return respond(200, { questionVersionId: qv, bookmarked: input.bookmarked });
    }

    if (request.method === 'GET' && path === '/retention-probe/consent') {
      if (url.search) fail(400, 'query_not_supported');
      let data; try { data = await retentionConsent(db, { learner }); } catch { fail(500, 'retention_probe_consent_unavailable'); }
      // No preregistered optional protocol: the read is SQL NULL in Postgres.
      if (data === null) return respond(200, { contractId: 'retention-probe-learner-consent-v1', availability: 'inactive', reason: 'no_preregistered_protocol', protocol: null,
        decision: 'not_decided', optedIn: false, lastDecisionAt: null, consentEventId: null, activationAuthority: false, probeSchedulingEnabled: false, masteryInferenceAuthority: false });
      return respond(200, data);
    }
    if (request.method === 'POST' && path === '/retention-probe/consent') {
      if (url.search) fail(400, 'query_not_supported');
      const input = await jsonBody(request, 4096);
      exactFields(input, ['decision', 'protocolSha256', 'attestationVersion', 'attested']);
      const decision = String(input.decision ?? ''); const protocolSha256 = String(input.protocolSha256 ?? ''); const attestationVersion = String(input.attestationVersion ?? '');
      if (!['opt_in', 'withdraw'].includes(decision)) fail(400, 'invalid_retention_probe_consent_decision');
      if (!/^[0-9a-f]{64}$/.test(protocolSha256)) fail(400, 'invalid_retention_probe_protocol_hash');
      if (attestationVersion !== 'retention-probe-learner-consent-v1' || input.attested !== true) fail(400, 'retention_probe_consent_attestation_required');
      let data;
      try { data = await recordRetentionConsent(db, { learner, decision, protocolSha256, attestationVersion, now: now() }); }
      catch (e) {
        const message = String(e?.code ?? '');
        if (message.includes('retention_probe_protocol_changed')) fail(409, 'retention_probe_protocol_changed');
        if (message.includes('retention_probe_protocol_unavailable')) fail(409, 'retention_probe_protocol_unavailable');
        if (message.includes('invalid_retention_probe_consent')) fail(400, 'invalid_retention_probe_consent');
        fail(500, 'retention_probe_consent_write_failed');
      }
      if (!data) fail(500, 'retention_probe_consent_write_failed');
      return respond(200, data);
    }

    if (request.method === 'GET' && path === '/media') {
      if ([...url.searchParams.keys()].some((k) => k !== 'questionVersionId')) fail(400, 'query_not_supported');
      const raw = url.searchParams.get('questionVersionId');
      if (!raw) fail(400, 'question_version_required');
      const qv = identifier(raw);
      const { body } = await catalog();
      if (!(await sessionQuestion(body, qv))) fail(404, 'question_not_available');
      return respond(200, await learnerMedia(qv));
    }

    // ADR-249: Founding Reviewer routes. Any signed-in account may ask whether it is a reviewer; the rest need an
    // active reviewer who has accepted the agreement. The key is sent only after the reviewer's answer is saved.
    // Held drafts are accessible only through an active, agreed reviewer's own immutable assignment.
    // No catalogue lookup or learner-study evidence is created by these routes.
    if (path.startsWith('/reviewer/held/') || path.startsWith('/reviewer/original/')) {
      const originalReview=path.startsWith('/reviewer/original/');
      const reviewPrefix=originalReview?'/reviewer/original/':'/reviewer/held/';
      const exact = names => [...url.searchParams.keys()].sort().join(',') === names;
      const id = () => {
        const value = url.searchParams.get('assignmentId'), n = Number(value);
        if (!Number.isSafeInteger(n) || n < 1 || String(n) !== value) fail(400, 'held_review_invalid');
        return n;
      };
      const marked = async data => ({ ...data, stem: embedWatermark(data.stem, await watermarkCode(learner, deps.watermarkSalt || 'medretica-watermark-v1')) });
      try {
        if (request.method === 'GET' && path === reviewPrefix+'next' && !url.search) {
          const work = await (originalReview ? originalReviewerWork : heldReviewerWork)(db, learner);
          return respond(200, { contractId: 'reviewer-work-v1', lane: originalReview ? 'original' : 'held', ...work });
        }
        if (request.method === 'GET' && path === reviewPrefix+'list') return respond(200, await (originalReview?originalReviewerList:heldReviewerList)(db, learner, url));
        if (request.method === 'GET' && path === reviewPrefix+'detail' && exact('assignmentId')) return respond(200, await marked(await (originalReview?originalReviewerDetail:heldReviewerDetail)(db, learner, id())));
        if (request.method === 'POST' && !url.search && path === reviewPrefix+'answer') return respond(200, await marked(await (originalReview?originalAnswer:heldAnswer)(db, learner, await jsonBody(request, 8192), now())));
        if (request.method === 'POST' && !url.search && path === reviewPrefix+'verdict') return respond(200, await marked(await (originalReview?originalVerdict:heldVerdict)(db, learner, await jsonBody(request, 8192), now())));
        if (request.method === 'GET' && path === '/reviewer/held/media' && exact('assignmentId,position,role')) {
          const pos = url.searchParams.get('position');
          if (!/^(0|[1-9][0-9]?)$/.test(pos)) fail(400, 'held_review_invalid');
          const data = await heldMedia(db, learner, id(), url.searchParams.get('role'), Number(pos), deps.recalledMedia);
          return new Response(data.bytes, {status:200, headers:{...corsHeaders(origin,allowed),'Cache-Control':'private, no-store','Content-Type':data.mime,'X-Content-Type-Options':'nosniff'}});
        }
        fail(404, 'route_not_found');
      } catch(e) {
        if(e instanceof HeldReviewError) fail(e.status,e.code);
        if(e?.status) throw e;
        fail(503,'held_review_unavailable');
      }
    }
    if (path === '/reviewer/me' || path.startsWith('/reviewer/')) {
      const reviewerCall = async (fn) => {
        try { return respond(200, await fn()); } catch (e) {
          if (e instanceof RecalledReviewError) {
            const status = ['recalled_reviewer_required', 'recalled_reviewer_agreement_required'].includes(e.code) ? 403 : e.code === 'recalled_review_not_found' ? 404
              : ['recalled_review_stale', 'recalled_review_already_answered', 'recalled_review_answer_first', 'recalled_review_no_verdict_needed', 'recalled_review_closed'].includes(e.code) ? 409 : 400;
            fail(status, e.code);
          }
          if (e?.status) throw e;
          fail(503, 'recalled_review_unavailable');
        }
      };
      // ADR-255: an account that is not a reviewer yet claims a pending invite for its confirmed email. Only this
      // route asks the sign-in directory, and only while an invite is open; a failed lookup changes nothing.
      if (request.method === 'GET' && path === '/reviewer/me') {
        return await reviewerCall(async () => {
          let claim = null;
          try { claim = await reviewerClaimInvite(db, deps.signin ?? null, learner, now()); } catch { claim = null; }
          const me = await reviewerMe(db, learner);
          return !me.reviewer && claim?.waiting === 'confirm_email' ? { ...me, inviteWaiting: 'confirm_email' } : me;
        });
      }
      // ADR-251: question stems carry the reviewer's invisible trace mark (ADR-143), so a leaked unreleased question
      // can be traced to the account that saw it.
      const mark = async (items) => { const code = await watermarkCode(learner, deps.watermarkSalt || 'medretica-watermark-v1'); return items.map((x) => ({ ...x, stem: embedWatermark(x.stem, code) })); };
      if (request.method === 'GET' && path === '/reviewer/queue') {
        if (url.search) fail(400, 'query_not_supported');
        return await reviewerCall(async () => {
          const q = await reviewerQueue(db, { userId: learner, now: now() });
          // Missing evidence is unknown, never an empty inbox. Keep other collections usable.
          const held = await heldReviewerWork(db, learner).catch(() => null);
          const original = await originalReviewerWork(db, learner).catch(() => null);
          return { ...q, items: await mark(q.items), work: { held, original } };
        });
      }
      if (request.method === 'GET' && path === '/reviewer/history') {
        if (url.search) fail(400, 'query_not_supported');
        return await reviewerCall(async () => { const h = await reviewerHistory(db, { userId: learner }); return { ...h, items: await mark(h.items) }; });
      }
      // ADR-251: "Report another problem" on an assigned question goes into the existing content reports (ADR-200).
      if (request.method === 'POST' && path === '/reviewer/report') {
        const body = await jsonBody(request, 8192);
        const keys = Object.keys(body ?? {});
        if (!keys.includes('assignmentId') || !keys.includes('reportKind') || keys.some((k) => !['assignmentId', 'details', 'reportKind'].includes(k))) fail(400, 'recalled_review_invalid');
        if (!['incorrect', 'outdated', 'ambiguous', 'missing_context', 'other'].includes(body.reportKind)) fail(400, 'recalled_review_invalid');
        const details = typeof body.details === 'string' && body.details.trim() ? body.details.trim() : null;
        if (body.details !== undefined && body.details !== null && typeof body.details !== 'string') fail(400, 'recalled_review_invalid');
        if (details && details.length > 4000) fail(400, 'recalled_review_invalid');
        return await reviewerCall(async () => {
          const target = await reviewerReportTarget(db, { userId: learner, assignmentId: body.assignmentId });
          const data = await reportContentIssue(db, { learner, conceptId: target.conceptId, targetType: 'question_version', targetId: target.questionVersionId, reportKind: body.reportKind,
            details, correctionAnnotationId: null, shareCorrection: false, now: now(), includeAdminPreview: true });
          if (data?.error) fail(data.error === 'learner_content_report_already_submitted' ? 409 : 400, data.error);
          return { contractId: 'recalled-reviewer-report-v1', reportId: data.reportId ?? data.id ?? null, questionVersionId: target.questionVersionId };
        });
      }
      if (request.method === 'POST' && path === '/reviewer/agree') {
        const body = await jsonBody(request, 1024);
        if (Object.keys(body).sort().join() !== 'consentCertificate,consentName') fail(400, 'recalled_reviewer_agree_invalid');
        return await reviewerCall(() => reviewerAgree(db, { userId: learner, ...body, now: now() }));
      }
      if (request.method === 'POST' && path === '/reviewer/answer') {
        const body = await jsonBody(request, 1024);
        if (Object.keys(body).sort().join() !== 'assignmentId,confidence,optionId') fail(400, 'recalled_review_invalid');
        return await reviewerCall(() => reviewerAnswer(db, { userId: learner, ...body, now: now() }));
      }
      if (request.method === 'POST' && path === '/reviewer/verdict') {
        const body = await jsonBody(request, 4096);
        const keys = Object.keys(body);
        if (!keys.includes('assignmentId') || !keys.includes('verdict') || keys.some((k) => !['assignmentId', 'comment', 'source', 'sourceParts', 'verdict'].includes(k))) fail(400, 'recalled_review_invalid');
        return await reviewerCall(() => reviewerVerdict(db, { userId: learner, source: null, sourceParts: null, comment: null, ...body, now: now() }));
      }
      // ADR-252: can't judge, explanation rating, away until.
      if (request.method === 'POST' && path === '/reviewer/cant-judge') {
        const body = await jsonBody(request, 2048); const keys = Object.keys(body ?? {});
        if (!keys.includes('assignmentId') || keys.some((k) => !['assignmentId', 'note'].includes(k))) fail(400, 'recalled_review_invalid');
        return await reviewerCall(() => reviewerCantJudge(db, { userId: learner, note: null, ...body, now: now() }));
      }
      if (request.method === 'POST' && path === '/reviewer/rate') {
        const body = await jsonBody(request, 1024);
        const keys = Object.keys(body ?? {});
        if (!keys.includes('assignmentId') || !keys.includes('rating') || keys.some((k) => !['assignmentId', 'issues', 'note', 'rating'].includes(k))) fail(400, 'recalled_review_invalid');
        return await reviewerCall(() => reviewerRate(db, { userId: learner, issues: [], note: null, ...body, now: now() }));
      }
      if (request.method === 'POST' && path === '/reviewer/away') {
        const body = await jsonBody(request, 1024);
        if (Object.keys(body ?? {}).join() !== 'awayUntil') fail(400, 'recalled_reviewer_invalid');
        return await reviewerCall(() => reviewerAway(db, { userId: learner, awayUntil: body.awayUntil, now: now() }));
      }
      fail(404, 'route_not_found');
    }

    // ADR-201: recalled-question images, fetched by the signed-in app (no public links). A prompt image needs
    // a question the caller may see; an explanation image also needs the caller's own attempt on it.
    if (request.method === 'GET' && path === '/recalled-images') {
      const keys = [...url.searchParams.keys()].sort().join(',');
      if (keys !== 'position,questionVersionId,role') fail(400, 'recalled_image_invalid');
      const qv = identifier(url.searchParams.get('questionVersionId'));
      const role = url.searchParams.get('role');
      const position = integer(Number(url.searchParams.get('position')), 0, 19);
      if (!['prompt', 'explanation'].includes(role)) fail(400, 'recalled_image_invalid');
      if (!deps.recalledMedia) fail(503, 'recalled_images_storage_unavailable');
      const { body } = await catalog();
      const q = body.questions.find((x) => x.questionVersionId === qv && (x.status === 'published' || x.status === 'admin_preview'));
      // ADR-249: an assigned reviewer may see the prompt images of the question they are reviewing.
      if (!q || (q.status === 'admin_preview' && !(await isAdmin()) && !(role === 'prompt' && await reviewerMayViewImage(db, learner, qv)))) fail(404, 'recalled_image_not_found');
      if (role === 'explanation' && !(await one("SELECT 1 AS ok FROM study_attempts WHERE learner_id = ? AND json_extract(event, '$.questionVersionId') = ? LIMIT 1", learner, qv))) fail(404, 'recalled_image_not_found');
      const row = await one('SELECT i.object_key, i.mime_type, i.content_sha256 FROM catalog_question_recalled_images c JOIN content_recalled_question_images i ON i.asset_path = c.asset_path WHERE c.question_version_id = ? AND c.role = ? AND c.position = ?', qv, role, position);
      if (!row) fail(404, 'recalled_image_not_found');
      // ADR-208: a replaced file keeps its slot, so the browser must revalidate (ETag = content hash) instead of
      // showing the old picture from its cache.
      const etag = '"' + row.content_sha256 + '"';
      const cacheHeaders = { ...corsHeaders(origin, allowed), 'Cache-Control': 'private, no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff' };
      if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: cacheHeaders });
      let obj; try { obj = await deps.recalledMedia.get(row.object_key); } catch { obj = null; }
      if (!obj) fail(503, 'recalled_image_unavailable');
      return new Response(obj.body, { status: 200, headers: { ...cacheHeaders, 'Content-Type': row.mime_type } });
    }

    // In-review questions count only for internal testers, and only when the latest AI-test review of
    // each kind approved the current review target (study-api internalVisualQuestionReady).
    const internalVisualQuestionReady = async (question, body) => {
      if (auth.internalExamTester !== true) return false;
      for (const kind of ['medical', 'references', 'rights']) {
        let review; let target;
        try {
          review = await one('SELECT decision, policy_id, target_sha256 FROM content_ai_test_review_events WHERE question_version_id = ? AND review_kind = ? ORDER BY reviewed_at DESC LIMIT 1', question.questionVersionId, kind);
          target = await questionReviewSha256(question, body.sources, mediaReviewTarget(await loadMediaLinks(db, question.questionVersionId), kind), kind);
        } catch { return false; }
        if (!review || review.policy_id !== 'ai-test-review-v1' || review.decision !== 'approved' || review.target_sha256 !== target) return false;
      }
      return true;
    };
    const visualMatch = path.match(/^\/sessions\/([a-zA-Z0-9-]+)\/visual-detection$/);
    if (request.method === 'POST' && visualMatch) {
      if (url.search) fail(400, 'query_not_supported');
      const sessionId = identifier(visualMatch[1]);
      const input = await jsonBody(request);
      exactFields(input, ['requestId', 'position', 'optionId', 'mediaAssetVersionId', 'helpUsed'], ['interventionRef']);
      const requestId = identifier(input.requestId); const position = integer(input.position, 0, 49); const optionId = identifier(input.optionId);
      const mediaAssetVersionId = identifier(input.mediaAssetVersionId);
      if (typeof input.helpUsed !== 'boolean') fail(400, 'invalid_help_used');
      const interventionRef = input.interventionRef === undefined || input.interventionRef === null ? null : identifier(input.interventionRef);
      const [s, cat] = await Promise.all([sessionRow(sessionId, 'id, position, closed, question_version_ids, question_started_at'), catalog()]);
      if (!s) fail(404, 'session_not_found');
      if (s.closed === 1 || Number(s.position) !== position) fail(409, 'stale_session');
      const qv = doc(s.question_version_ids)[position];
      if (!qv) fail(409, 'stale_session');
      const question = (Array.isArray(cat.body?.questions) ? cat.body.questions : []).find((c) => c?.questionVersionId === qv);
      if (!question) fail(409, 'question_no_longer_available');
      const productionEligible = question.status === 'published' && typeof question.publishedAt === 'string' && question.publishedAt.length > 0;
      const internalEligible = question.status === 'in_review' && await internalVisualQuestionReady(question, cat.body);
      if (!productionEligible && !internalEligible) fail(409, 'visual_question_not_review_ready');
      if (!Array.isArray(question.options) || !question.options.some((o) => o?.optionId === optionId)) fail(400, 'invalid_option');
      const primary = question.conceptLinks?.find((link) => link?.role === 'primary');
      if (!primary?.conceptId) fail(500, 'catalog_invalid');
      const prompt = await learnerMedia(qv);
      if (!Array.isArray(prompt.media) || !prompt.media.some((m) => m?.mediaAssetVersionId === mediaAssetVersionId)) fail(400, 'visual_media_not_in_prompt');
      const at = now(); const nowMs = at.getTime(); const startedMs = new Date(s.question_started_at).getTime(); const occurredAt = new Date(nowMs).toISOString();
      const durationMs = answerDurationMs(nowMs, startedMs);
      const attemptEvent = { schemaVersion: 1, type: 'question.answered', eventId: crypto.randomUUID(), learnerId: learner, questionVersionId: qv, conceptId: primary.conceptId,
        occurredAt, correct: question.answerOptionId === optionId, durationMs };
      const sources = (cat.body.sources || []).filter((src) => question.sourceIds?.includes(src.sourceId)).map((src) => ({ sourceId: src.sourceId, title: src.title, url: src.url ?? null, version: src.version ?? null }));
      const teaching = buildCanonicalPostAnswerTeaching({ correct: attemptEvent.correct, conceptId: primary.conceptId, explanation: question.explanation, sources });
      const visualMetadata = { schemaVersion: 1, eventId: crypto.randomUUID(), taskType: 'detection', mediaAssetVersionId, occurredAt, latencyMs: durationMs, helpUsed: input.helpUsed, interventionRef };
      const proposed = { event: attemptEvent, selectedOptionId: optionId, answerOptionId: question.answerOptionId, explanation: question.explanation, sources, catalogVersion: cat.version,
        teachingDecision: teaching?.decision ?? null, teaching: teaching?.teaching ?? null, visualDetection: visualMetadata };
      let attempt; try { attempt = await recordAttempt(db, { learner, session: s.id, requestKey: requestId, position, option: optionId, event: attemptEvent, receipt: proposed, now: at }); } catch { fail(500, 'study_write_failed'); }
      if (attempt?.error) fail(attempt.error === 'session_not_found' ? 404 : 409, attempt.error);
      const receipt = attempt?.receipt ?? proposed;
      const newlyRecorded = receipt?.event?.eventId === attemptEvent.eventId;
      const stored = receipt?.visualDetection;
      if (!stored || stored.schemaVersion !== 1 || stored.taskType !== 'detection' || stored.mediaAssetVersionId !== mediaAssetVersionId || stored.helpUsed !== input.helpUsed
        || (stored.interventionRef ?? null) !== interventionRef) fail(409, 'visual_request_key_collision');
      const visualEvent = buildServerScoredVisualDetectionEvent({ visualEventId: stored.eventId, learnerId: learner, sessionId, attemptEvent: receipt.event, question,
        selectedOptionId: receipt.selectedOptionId, mediaAssetVersionId: stored.mediaAssetVersionId, occurredAt: stored.occurredAt, latencyMs: stored.latencyMs, helpUsed: stored.helpUsed,
        interventionRef: stored.interventionRef ?? null });
      let visualReceipt; try { visualReceipt = await recordVisualInteraction(db, { learner, event: visualEvent, now: now() }); } catch { fail(500, 'visual_interaction_write_failed'); }
      if (visualReceipt?.error) fail(409, visualReceipt.error);
      let rebuilt = true;
      try { await rebuildRevisionState(db, { learner, questionVersionId: qv, now: now() }); }
      catch { rebuilt = false; console.warn(JSON.stringify({ event: 'revision_projection_deferred', operation: 'visual_detection_projection', code: 'revision_projection_failed' })); }
      if (rebuilt) {
        try {
          const row = await one('SELECT * FROM study_revision_state WHERE learner_id = ? AND question_version_id = ?', learner, qv);
          if (row && row.evidence_last_event_id === receipt.event.eventId) {
            const decided = await recordScheduleDecision(db, { learner, attempt: receipt.event.eventId, policyId: row.policy_id, policyVersion: row.policy_version, role: 'authoritative',
              configVersion: `${row.policy_id}@${row.policy_version}`, proposedDueAt: row.due_at, now: now(),
              decision: { projectionVersion: row.projection_version, attempts: row.attempts, correct: row.correct, incorrect: row.incorrect, consecutiveCorrect: row.consecutive_correct, latestCorrect: row.latest_correct === 1, evidenceEventCount: row.evidence_event_count } });
            if (decided?.error) throw new Error(String(decided.error));
          }
        } catch (e) { console.warn(JSON.stringify({ event: 'visual_detection_schedule_decision_deferred', code: e instanceof Error ? e.message : 'schedule_decision_failed' })); }
      }
      if (newlyRecorded) {
        try { await recordRecommendationTransport(db, { learner, session: s.id, attempt: String(receipt.event.eventId), transportKind: transportKind(request, allowed), now: now() }); }
        catch { console.warn(JSON.stringify({ event: 'study_now_transport_evidence_deferred', code: 'study_now_transport_evidence_failed' })); }
      }
      return respond(200, { contractId: 'server-scored-visual-detection-v1', serverScored: true, taskType: 'detection', authoritativeForMastery: false, internalTestContent: !productionEligible,
        attemptReceipt: receipt, visualReceipt });
    }

    const actionMatch = path.match(/^\/sessions\/([a-zA-Z0-9-]+)\/(answer|next|cancel)$/);
    if (request.method === 'POST' && actionMatch) {
      const sessionId = actionMatch[1]; const action = actionMatch[2];
      const input = await jsonBody(request);
      const writeError = (data) => { if (data?.error) fail(data.error === 'session_not_found' ? 404 : 409, data.error); };
      if (action === 'cancel') {
        exactFields(input, []);
        let data; try { data = await cancelSession(db, { learner, session: sessionId }); } catch { fail(500, 'study_write_failed'); }
        writeError(data);
        return respond(200, await sessionState(sessionId));
      }
      if (action === 'next') {
        exactFields(input, ['position']);
        const position = integer(input.position, 0, 49);
        let data; try { data = await advanceSession(db, { learner, session: sessionId, position, started: now().toISOString() }); } catch { fail(500, 'study_write_failed'); }
        writeError(data);
        return respond(200, await sessionState(sessionId));
      }
      // Optional experimental confidence (beta). Validated up front; recorded after the attempt is saved.
      exactFields(input, ['requestId', 'position', 'optionId'], ['confidence']);
      const hasConfidence = 'confidence' in input;
      if (hasConfidence && !(typeof input.confidence === 'string' && CONFIDENCE.has(input.confidence))) fail(400, 'answer_confidence_invalid');
      const requestId = identifier(input.requestId); const optionId = identifier(input.optionId); const position = integer(input.position, 0, 49);
      const [s, cat] = await Promise.all([sessionRow(sessionId, 'id, position, closed, question_version_ids, question_started_at'), catalog()]);
      if (!s) fail(404, 'session_not_found');
      const q = await sessionQuestion(cat.body, doc(s.question_version_ids)[position]);
      if (!q) fail(409, 'question_no_longer_published');
      if (!q.options.some((o) => o.optionId === optionId)) fail(400, 'invalid_option');
      const primary = q.conceptLinks?.find((link) => link.role === 'primary');
      if (!primary?.conceptId) fail(500, 'catalog_invalid');
      const at = now(); const nowMs = at.getTime(); const startedMs = new Date(s.question_started_at).getTime();
      const event = { schemaVersion: 1, type: 'question.answered', eventId: crypto.randomUUID(), learnerId: learner, questionVersionId: q.questionVersionId, conceptId: primary.conceptId,
        occurredAt: new Date(nowMs).toISOString(), correct: q.answerOptionId === optionId, durationMs: answerDurationMs(nowMs, startedMs) };
      const sources = (cat.body.sources || []).filter((src) => q.sourceIds?.includes(src.sourceId)).map((src) => ({ sourceId: src.sourceId, title: src.title, url: src.url ?? null, version: src.version }));
      const teaching = buildCanonicalPostAnswerTeaching({ correct: event.correct, conceptId: primary.conceptId, explanation: q.explanation, sources });
      const receipt = { event, selectedOptionId: optionId, answerOptionId: q.answerOptionId, explanation: q.explanation, sources, catalogVersion: cat.version,
        teachingDecision: teaching?.decision ?? null, teaching: teaching?.teaching ?? null };
      let data; try { data = await recordAttempt(db, { learner, session: s.id, requestKey: requestId, position, option: optionId, event, receipt, now: at }); } catch { fail(500, 'study_write_failed'); }
      writeError(data);
      const stored = data?.receipt ?? receipt;
      const newlyRecorded = stored?.event?.eventId === event.eventId;
      try {
        await rebuildRevisionState(db, { learner, questionVersionId: q.questionVersionId, now: now() });
        try {
          const row = await one('SELECT * FROM study_revision_state WHERE learner_id = ? AND question_version_id = ?', learner, q.questionVersionId);
          if (row && row.evidence_last_event_id === event.eventId) {
            const decided = await recordScheduleDecision(db, { learner, attempt: event.eventId, policyId: row.policy_id, policyVersion: row.policy_version, role: 'authoritative',
              configVersion: `${row.policy_id}@${row.policy_version}`, proposedDueAt: row.due_at, now: now(),
              decision: { projectionVersion: row.projection_version, attempts: row.attempts, correct: row.correct, incorrect: row.incorrect, consecutiveCorrect: row.consecutive_correct, latestCorrect: row.latest_correct === 1, evidenceEventCount: row.evidence_event_count } })
              .catch(() => ({ error: 'schedule_decision_failed' }));
            if (decided?.error) console.warn(JSON.stringify({ event: 'schedule_decision_deferred', policyId: row.policy_id, role: 'authoritative', code: decided.error }));
          }
        } catch (e) { console.warn(JSON.stringify({ event: 'authoritative_schedule_decision_deferred', code: e instanceof Error ? e.message : 'schedule_decision_failed' })); }
      } catch { console.warn(JSON.stringify({ event: 'revision_projection_deferred', operation: 'answer_projection', code: 'revision_projection_failed' })); }
      if (newlyRecorded) {
        try { await recordRecommendationTransport(db, { learner, session: s.id, attempt: String(stored.event.eventId), transportKind: transportKind(request, allowed), now: now() }); }
        catch { console.warn(JSON.stringify({ event: 'study_now_transport_evidence_deferred', code: 'study_now_transport_evidence_failed' })); }
      }
      // AI-draft "watch out" block after a wrong answer; Admin only, display only, not stored in the receipt.
      let watch = null;
      // ADR-244: the layers load from private R2 only for an Admin; a load failure just omits the block.
      if (stored?.event?.correct === false && deps.conceptWatch && await isAdmin()) {
        try { watch = conceptWatchFor(await deps.conceptWatch(), stored.event.conceptId); }
        catch { console.warn(JSON.stringify({ event: 'concept_watch_deferred', code: 'foundation_data_unavailable' })); }
      }
      const extra = watch ? { conceptWatch: watch } : {};
      // ADR-200: recalled questions carry teaching fields, read live (not stored in the receipt) so later edits show.
      if (q.provenance?.kind === 'recalled_pyq') {
        try {
          const view = recalledTeachingView(await readRecalledTeaching(db, q.questionVersionId), { selectedOptionId: stored.selectedOptionId, answerOptionId: q.answerOptionId, options: q.options });
          if (view) extra.recalledTeaching = { ...view, explanationImages: (await readRecalledImages(db, q.questionVersionId)).explanation };
          // ADR-202: the Admin may edit an Admin-preview recalled question; the server decides when the sheet shows.
          if (view && q.status === 'admin_preview' && await isAdmin()) {
            const raw = await readRecalledTeaching(db, q.questionVersionId);
            extra.recalledEdit = { questionId: q.questionId, version: q.version, stem: q.stem, options: q.options.map((o) => ({ optionId: o.optionId, text: o.text })),
              answerOptionId: q.answerOptionId, explanation: q.explanation, keyPoint: raw.keyPoint, whyCorrect: raw.whyCorrect, distractors: raw.distractors, taskType: raw.taskType,
              questionVersionId: q.questionVersionId, check: await readRecalledCheck(db, q.questionVersionId),
              explanationSource: raw.explanationSource, explanationClearance: await readExplanationClearance(db, q.questionVersionId),
              images: await questionImagesWithFlags(db, q.questionVersionId) };
          }
        } catch { console.warn(JSON.stringify({ event: 'recalled_teaching_deferred', code: 'recalled_teaching_read_failed' })); }
      }
      if (hasConfidence) {
        // Observational only: recorded after the attempt, scoring and revision; never changes them.
        let answerConfidence;
        const f = await featureEnabled('answer_confidence_capture');
        if (!f.ok) answerConfidence = { saved: false, code: 'feature_entitlement_unavailable' };
        else if (f.value !== true) answerConfidence = { saved: false, code: 'feature_not_enabled' };
        else {
          try { const r = await recordAnswerConfidence(db, { learner, session: s.id, confidence: input.confidence, now: now() }); answerConfidence = r?.error ? { saved: false, code: String(r.error) } : { saved: true, code: null }; }
          catch { answerConfidence = { saved: false, code: 'answer_confidence_write_failed' }; }
        }
        // Step 5: confident but wrong. Display only; scoring, revision and mastery are unchanged.
        if (worthReviewing({ correct: stored?.event?.correct, confidence: input.confidence, confidenceSaved: answerConfidence.saved })) extra.worthReviewing = true;
        return respond(200, { ...stored, ...extra, answerConfidence });
      }
      return respond(200, { ...stored, ...extra });
    }

    return fail(404, 'route_not_found');
  } catch (error) {
    if (error instanceof ApiError || error instanceof AuthFailure) return respond(error.status, { error: error.code });
    console.error('study-api internal error', error instanceof Error ? error.message : String(error));
    return respond(500, { error: 'internal_error' });
  }
}
