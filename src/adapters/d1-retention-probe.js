// Retention-probe learner delivery on D1 (step 20, ADR-175). Ports, with the same results and errors:
//   deliveryReadiness        study_retention_probe_delivery_readiness_v1
//   probeInbox               study_retention_probe_learner_inbox_v1
//   originReadiness          study_retention_probe_origin_readiness_v1
//   openOriginSession        study_open_retention_probe_origin_session_v1
//   recordServed             study_record_retention_probe_served_v1
//   openProbeSession         study_open_retention_probe_session_v1
//   recordRendered           study_record_retention_probe_rendered_v1
//   bindResponse             study_bind_retention_probe_response_v1
//   answerProbe              study_answer_retention_probe_v1
// Checked by scripts/d1-retention-probe-parity-db-check.js. Where Postgres raises, these throw
// ProbeError with the Postgres message. Postgres runs answerProbe in one transaction; here its writes
// are the existing atomic steps (attempt, binding, revision, schedule decision, session close) in the
// same order; every refusal Postgres can reach happens before the attempt is written (see answerProbe).
// Postgres evaluates `a or b or …` left to right and stops at the first true; checks that can be NULL
// keep SQL's three-valued rule.
import { pgJsonbText, pgJsonbSha256 } from '../domain/pg-jsonb.js';
import { questionReviewSha256, mediaReviewTarget, pgTextCompare } from '../domain/review-targets.js';
import { readCatalog } from './d1-catalog.js';
import { loadMediaLinks } from './d1-reviews.js';
import { pgJsonTimestamp } from './d1-content-admin.js';
import { studyInternals as h, asJsonb, startSession, recordAttempt, advanceSession, rebuildRevisionState, recordScheduleDecision } from './d1-study.js';

const { keyText, key, asRpc, doc, iso, st, first, rows, assertion, commit, serialised: retryOnce, pgTimestamptz, pgBoolean, stampOf, jsonbEqual } = h;
export class ProbeError extends Error { constructor(code) { super(code); this.code = code; } }
const raise = (code) => { throw new ProbeError(code); };
const DAY = 86400000;
// Re-plan once after a lost race; a second loss (or any other write failure) is a refusal, as in Postgres.
const serialised = (fn) => retryOnce(fn).catch((e) => { if (e instanceof ProbeError) throw e; return raise('retention_probe_write_failed'); });
const KEY_RE = /^[a-zA-Z0-9:_@.\-]{1,160}$/;
const PROTOCOL = 'retention-probe-feasibility-v1';
const FLAGS = { automaticExecutionEnabled: false, studyNowAuthority: false, masteryInferenceAuthority: false };
function uuid(value) {
  if (value === null || value === undefined) return null;
  let t = String(value).trim();
  if (t.startsWith('{') && t.endsWith('}')) t = t.slice(1, -1);
  if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) raise('invalid input syntax for type uuid');
  const x = t.replace(/-/g, '').toLowerCase();
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
const ms = (stored) => (stored == null ? null : Date.parse(stored));
export const ne = (a, b) => (a === null || a === undefined || b === null || b === undefined ? null : a !== b); // a <> b
// Left-to-right `or` with SQL NULLs: true as soon as one term is true; thunks keep later terms unevaluated.
export async function sqlOr(...terms) {
  let sawNull = false;
  for (const t of terms) { const v = await (typeof t === 'function' ? t() : t); if (v === true) return true; if (v === null || v === undefined) sawNull = true; }
  return sawNull ? null : false;
}
const jsonTs = (stored) => pgJsonTimestamp(new Date(stored)); // timestamptz inside jsonb_build_object
const occurred = (event) => { try { return pgTimestamptz(keyText(event, 'occurredAt')); } catch { return raise('invalid input syntax for type timestamp with time zone'); } };

// current_review_target_sha256 over D1 (raises as Postgres does).
export async function reviewTargetSha(db, body, questionVersionId, kind) {
  const q = (body.questions ?? []).find((x) => x?.questionVersionId === questionVersionId);
  if (!q) raise('unknown_question_version');
  try { return await questionReviewSha256(q, body.sources, mediaReviewTarget(await loadMediaLinks(db, questionVersionId), kind), kind); }
  catch (e) { return raise(String(e?.message ?? 'review_target_failed')); }
}
const catalogQuestion = (body, qv) => (body.questions ?? []).find((x) => x?.questionVersionId === qv) ?? null;
const learnerAttempts = (db, learner) => rows(db, 'SELECT id, event, presentation FROM study_attempts WHERE learner_id = ?', learner);
const isOriginal = (a) => keyText(doc(a.presentation), 'representation') === 'original';
const latestConsent = (db, learner, protocolId, sha, upTo = null) => first(db, `SELECT * FROM study_retention_probe_consent_events WHERE learner_id = ? AND protocol_id = ? AND protocol_sha256 = ?${upTo ? ' AND recorded_at <= ?' : ''} ORDER BY recorded_at DESC, id DESC LIMIT 1`, learner, protocolId, sha, ...(upTo ? [upTo] : []));
const latestActivation = (db, protocolId, sha, upTo = null) => first(db, `SELECT * FROM study_retention_probe_activation_events WHERE protocol_id = ? AND protocol_sha256 = ?${upTo ? ' AND recorded_at <= ?' : ''} ORDER BY recorded_at DESC, id DESC LIMIT 1`, protocolId, sha, ...(upTo ? [upTo] : []));
const dueOrRepair = async (db, learner, now) => (await rows(db, 'SELECT due_at, latest_correct FROM study_revision_state WHERE learner_id = ?', learner)).some((r) => ms(r.due_at) <= now.getTime() || r.latest_correct === 0);
// The pair's questions are both published and still carry the validated medical targets.
async function pairContentStale(db, body, pair) {
  const a = catalogQuestion(body, pair.question_a_version_id); const b = catalogQuestion(body, pair.question_b_version_id);
  return sqlOr(a === null, b === null, ne(a?.status ?? null, 'published'), ne(b?.status ?? null, 'published'),
    async () => ne(await reviewTargetSha(db, body, pair.question_a_version_id, 'medical'), pair.question_a_medical_sha256),
    async () => ne(await reviewTargetSha(db, body, pair.question_b_version_id, 'medical'), pair.question_b_medical_sha256));
}

// ---- study_retention_probe_delivery_readiness_v1 ------------------------------------------------------
export async function deliveryReadiness(db, { assignment, learner, now = new Date() }) {
  const aid = uuid(assignment); const l = uuid(learner);
  const a = await first(db, 'SELECT * FROM study_retention_probe_assignments WHERE assignment_id = ? AND learner_id = ? LIMIT 1', aid, l);
  if (!a) return asRpc({ contractId: 'study-retention-probe-delivery-readiness-v1', assignmentFound: false, deliverable: false, blockingReasons: ['assignment-not-found'], learnerDeliveryEnabled: false });
  const blockers = [];
  const attempts = await learnerAttempts(db, l);
  if (!attempts.some((x) => isOriginal(x) && x.id === a.origin_attempt_id && keyText(doc(x.event), 'questionVersionId') === a.origin_question_version_id)) blockers.push('original-origin-required');
  const consent = await latestConsent(db, l, a.protocol_id, a.protocol_sha256);
  const activation = await latestActivation(db, a.protocol_id, a.protocol_sha256);
  const pair = await first(db, 'SELECT * FROM study_transfer_pair_validations WHERE id = ? AND validation_sha256 = ? LIMIT 1', a.pair_validation_id, a.pair_validation_sha256);
  const { body } = await readCatalog(db);
  if (await sqlOr(!consent, () => ne(consent.decision, 'opt_in'))) blockers.push('learner-not-currently-opted-in');
  if (await sqlOr(!activation, () => ne(activation.id, a.activation_event_id), () => ne(activation.decision, 'authorize'),
    () => (activation.authorization_valid_until === null ? null : ms(activation.authorization_valid_until) <= now.getTime()))) blockers.push('activation-authorization-not-current');
  if (await sqlOr(!pair, () => ne(pair.decision, 'validated'), () => pair.transfer_evidence_valid === 0, () => pair.retention_probe_comparable === 0, () => pairContentStale(db, body, pair))) blockers.push('pair-or-content-no-longer-current');
  if (now.getTime() < ms(a.window_open_at) || now.getTime() > ms(a.window_close_at)) blockers.push('outside-preregistered-delivery-window');
  if (attempts.some((x) => keyText(doc(x.event), 'questionVersionId') === a.target_question_version_id)) blockers.push('target-question-already-attempted');
  const originAt = ms(a.origin_attempted_at);
  if (attempts.some((x) => { const e = doc(x.event); if (x.id === a.origin_attempt_id || keyText(e, 'conceptId') !== a.concept_id) return false; const t = occurred(e)?.getTime(); return t > originAt && t <= now.getTime(); })) blockers.push('same-concept-contamination-observed');
  if (await dueOrRepair(db, l, now)) blockers.push('due-or-mistake-repair-work-takes-priority');
  if (await first(db, 'SELECT 1 AS x FROM study_sessions WHERE learner_id = ? AND closed = 0 LIMIT 1', l)) blockers.push('open-study-session-takes-priority');
  return asRpc({ contractId: 'study-retention-probe-delivery-readiness-v1', assignmentFound: true, assignmentId: a.assignment_id, targetQuestionVersionId: a.target_question_version_id,
    deliverable: blockers.length === 0, blockingReasons: blockers, learnerDeliveryEnabled: false, studyNowAuthority: false, masteryInferenceAuthority: false });
}
const deliverable = (r) => r?.deliverable === true;

// ---- study_retention_probe_learner_inbox_v1 ------------------------------------------------------------
const clientEvent = (db, learner, served, type) => first(db, 'SELECT * FROM study_retention_probe_client_events WHERE learner_id = ? AND served_event_id = ? AND event_type = ? LIMIT 1', learner, served, type);
export async function probeInbox(db, { learner, now = new Date() }) {
  const l = uuid(learner);
  if (l === null) raise('retention_probe_learner_required');
  const served = await first(db, `SELECT * FROM study_retention_probe_served_events e WHERE e.learner_id = ? AND NOT EXISTS (SELECT 1 FROM study_retention_probe_response_bindings b
    WHERE b.learner_id = ? AND b.served_event_id = e.served_event_id) ORDER BY e.served_at, e.served_event_id LIMIT 1`, l, l);
  if (served) {
    const session = await clientEvent(db, l, served.served_event_id, 'session_opened');
    const render = await clientEvent(db, l, served.served_event_id, 'browser_rendered');
    return asRpc({ contractId: 'retention-probe-learner-inbox-v1', state: 'in_progress', assignmentId: served.assignment_id, servedEventId: served.served_event_id, sessionId: session?.session_id ?? null,
      learnerQuestion: doc(served.learner_question), learnerQuestionSha256: served.learner_question_sha256, servedAt: stampOf(served.served_at), browserRenderedConfirmed: Boolean(render),
      learnerViewedConfirmed: false, ...FLAGS });
  }
  const a = await first(db, `SELECT * FROM study_retention_probe_assignments a WHERE a.learner_id = ? AND NOT EXISTS (SELECT 1 FROM study_retention_probe_served_events e
    WHERE e.learner_id = ? AND e.assignment_id = a.assignment_id) ORDER BY a.scheduled_at, a.assignment_id LIMIT 1`, l, l);
  if (!a) return asRpc({ contractId: 'retention-probe-learner-inbox-v1', state: 'none', ...FLAGS });
  const r = await deliveryReadiness(db, { assignment: a.assignment_id, learner: l, now });
  if (!deliverable(r)) return asRpc({ contractId: 'retention-probe-learner-inbox-v1', state: 'blocked', assignmentId: a.assignment_id, windowCloseAt: stampOf(a.window_close_at), blockingReasons: r.blockingReasons ?? [], ...FLAGS });
  return asRpc({ contractId: 'retention-probe-learner-inbox-v1', state: 'available', assignmentId: a.assignment_id, windowCloseAt: stampOf(a.window_close_at), ...FLAGS });
}

// ---- study_retention_probe_origin_readiness_v1 ---------------------------------------------------------
const ORIGIN = 'study-retention-probe-origin-readiness-v1';
const originBlocked = (reason) => asRpc({ contractId: ORIGIN, state: 'blocked', blockingReasons: [reason], originAttemptRecorded: false, ...FLAGS });
export async function originReadiness(db, { learner, now = new Date() }) {
  const l = uuid(learner);
  if (l === null) raise('retention_probe_origin_learner_required');
  const p = await first(db, "SELECT * FROM study_retention_probe_protocols WHERE protocol_id = ? AND status = 'preregistered' LIMIT 1", PROTOCOL);
  if (!p) return originBlocked('protocol-unavailable');
  const activation = await latestActivation(db, p.protocol_id, p.protocol_sha256);
  if (await sqlOr(!activation, () => ne(activation.decision, 'authorize'), () => (activation.authorization_valid_until === null ? null : ms(activation.authorization_valid_until) <= now.getTime()))) return originBlocked('active-authorization-required');
  const consent = await latestConsent(db, l, p.protocol_id, p.protocol_sha256);
  if (await sqlOr(!consent, () => ne(consent.decision, 'opt_in'))) return originBlocked('learner-not-currently-opted-in');
  const pair = await first(db, 'SELECT * FROM study_transfer_pair_validations WHERE id = ? AND validation_sha256 = ? LIMIT 1', activation.pair_validation_id, activation.pair_validation_sha256);
  if (await sqlOr(!pair, () => ne(pair.decision, 'validated'), () => pair.transfer_evidence_valid === 0, () => pair.retention_probe_comparable === 0)) return originBlocked('validated-current-pair-required');
  const { body } = await readCatalog(db);
  if (await pairContentStale(db, body, pair)) return originBlocked('pair-or-content-no-longer-current');
  const attempts = await learnerAttempts(db, l);
  const answered = (x) => keyText(doc(x.event), 'type') === 'question.answered';
  const count = (qv) => attempts.filter((x) => answered(x) && keyText(doc(x.event), 'questionVersionId') === qv).length;
  const na = count(pair.question_a_version_id); const nb = count(pair.question_b_version_id);
  let origin;
  if (na > 0 && nb === 0) origin = pair.question_a_version_id;
  else if (nb > 0 && na === 0) origin = pair.question_b_version_id;
  else if (na === 0 && nb === 0) return originBlocked('prior-origin-attempt-required');
  else return originBlocked('alternate-target-already-seen');
  const since = Math.max(ms(activation.recorded_at), ms(consent.recorded_at));
  const candidates = attempts.filter((x) => isOriginal(x) && answered(x) && keyText(doc(x.event), 'questionVersionId') === origin)
    .map((x) => ({ id: x.id, at: occurred(doc(x.event)) })).filter((x) => x.at !== null && x.at.getTime() >= since)
    .sort((x, y) => y.at.getTime() - x.at.getTime() || (x.id < y.id ? 1 : x.id > y.id ? -1 : 0));
  let pick = candidates[0] ?? null;
  if (pick && attempts.some((x) => { const e = doc(x.event); if (x.id === pick.id || !answered(x) || keyText(e, 'conceptId') !== pair.primary_concept_id) return false; const t = occurred(e)?.getTime(); return t > pick.at.getTime() && t <= now.getTime(); })) pick = null;
  if (pick) {
    const open = pick.at.getTime() + 6 * DAY; const close = pick.at.getTime() + 8 * DAY;
    if (now.getTime() <= close) return asRpc({ contractId: ORIGIN, state: 'waiting', originAttemptRecorded: true, originAttemptedAt: pgJsonTimestamp(pick.at), windowOpenAt: pgJsonTimestamp(new Date(open)),
      windowCloseAt: pgJsonTimestamp(new Date(close)), targetStillUnseen: true, ...FLAGS });
  }
  const blockers = [];
  if (await dueOrRepair(db, l, now)) blockers.push('due-or-mistake-repair-work-takes-priority');
  if (await first(db, 'SELECT 1 AS x FROM study_sessions WHERE learner_id = ? AND closed = 0 LIMIT 1', l)) blockers.push('open-study-session-takes-priority');
  if (blockers.length) return asRpc({ contractId: ORIGIN, state: 'blocked', blockingReasons: blockers, originQuestionVersionId: origin, originAttemptRecorded: false, targetStillUnseen: true, ...FLAGS });
  return asRpc({ contractId: ORIGIN, state: 'origin_available', blockingReasons: [], originQuestionVersionId: origin, originAttemptRecorded: false, targetStillUnseen: true, learnerMustStart: true,
    ordinaryCanonicalAnswerRequired: true, ...FLAGS });
}

// ---- study_open_retention_probe_origin_session_v1 ------------------------------------------------------
export async function openOriginSession(db, { learner, session, now = new Date() }) {
  const l = uuid(learner); const sid = uuid(session);
  if (l === null || sid === null) raise('retention_probe_origin_session_identity_required');
  const r = await originReadiness(db, { learner: l, now });
  const origin = r.originQuestionVersionId ?? null;
  const receipt = (id, replay) => asRpc({ contractId: 'retention-probe-origin-session-receipt-v1', sessionId: id, state: 'origin_started', originQuestionVersionId: origin, originAttemptRecorded: false,
    idempotentReplay: replay, ordinaryStudySession: true, ...FLAGS });
  const existing = await first(db, 'SELECT * FROM study_sessions WHERE id = ? AND learner_id = ? LIMIT 1', sid, l);
  if (existing) {
    if (origin !== null && jsonbEqual(doc(existing.question_version_ids), [origin]) && existing.closed === 0) return receipt(existing.id, true);
    raise('retention_probe_origin_session_collision');
  }
  if ((r.state ?? '') !== 'origin_available' || origin === null) raise('retention_probe_origin_not_ready');
  let started;
  try { started = await startSession(db, { learner: l, id: sid, ids: [origin], started: now, now }); } catch { raise('study_start_session_failed'); }
  if (started.id !== sid) raise('ordinary_study_session_takes_priority');
  return receipt(sid, false);
}

// ---- study_record_retention_probe_served_v1 ------------------------------------------------------------
const servedReceipt = (e, replay) => asRpc({ contractId: 'retention-probe-server-served-receipt-v1', servedEventId: e.served_event_id, assignmentId: e.assignment_id,
  targetQuestionVersionId: e.target_question_version_id, targetMedicalSha256: e.target_medical_sha256, catalogVersion: e.catalog_version, learnerQuestion: doc(e.learner_question),
  learnerQuestionSha256: e.learner_question_sha256, servedAt: stampOf(e.served_at), servedSha256: e.served_sha256, serverServed: true, learnerRenderedConfirmed: false, learnerViewedConfirmed: false,
  idempotentReplay: replay });
// The learner-facing question (no key, no explanation) and its fingerprint, as Postgres builds them.
export function learnerQuestionOf(question, conceptId) {
  return { questionVersionId: keyText(question, 'questionVersionId'), questionId: keyText(question, 'questionId'), version: key(question, 'version') ?? null, conceptId,
    stem: keyText(question, 'stem'), options: key(question, 'options') ?? null };
}
// Fingerprint bodies: the same jsonb the Postgres functions hash. Times are the jsonb text of the timestamp.
export const probeBodies = {
  served: (x) => ({ contractVersion: 1, learnerId: x.learnerId, assignmentId: x.assignmentId, protocolId: x.protocolId, protocolSha256: x.protocolSha256, activationEventId: x.activationEventId,
    pairValidationId: x.pairValidationId, targetQuestionVersionId: x.targetQuestionVersionId, targetMedicalSha256: x.targetMedicalSha256, catalogVersion: x.catalogVersion,
    learnerQuestionSha256: x.learnerQuestionSha256, requestKey: x.requestKey, servedAt: x.servedAt, semanticClaim: 'server-served-not-confirmed-seen' }),
  opened: (x) => ({ contractVersion: 1, learnerId: x.learnerId, servedEventId: x.servedEventId, assignmentId: x.assignmentId, sessionId: x.sessionId, learnerQuestionSha256: x.learnerQuestionSha256,
    requestKey: x.requestKey, openedAt: x.at, semanticClaim: 'probe-session-opened' }),
  rendered: (x) => ({ contractVersion: 1, learnerId: x.learnerId, servedEventId: x.servedEventId, assignmentId: x.assignmentId, sessionId: x.sessionId, learnerQuestionSha256: x.learnerQuestionSha256,
    requestKey: x.requestKey, renderedAt: x.at, semanticClaim: 'browser-rendered-not-confirmed-viewed' }),
  binding: (x) => ({ contractVersion: 1, learnerId: x.learnerId, servedEventId: x.servedEventId, assignmentId: x.assignmentId, attemptId: x.attemptId, targetQuestionVersionId: x.targetQuestionVersionId,
    respondedAt: x.respondedAt, correct: x.correct, responseDurationMs: x.responseDurationMs, cleanForPrimaryAnalysis: x.clean, contaminationReasons: x.contamination }),
};
const sha = (value) => pgJsonbSha256(asJsonb(value));
const insert = (db, table, row) => st(db, `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, ...Object.values(row));

export async function recordServed(db, { learner, assignment, requestKey, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner); const aid = uuid(assignment);
  if (l === null || aid === null) raise('retention_probe_delivery_identity_required');
  if (requestKey === null || requestKey === undefined || !KEY_RE.test(requestKey)) raise('invalid_retention_probe_delivery_request_key');
  return serialised(async () => {
    const existing = await first(db, 'SELECT * FROM study_retention_probe_served_events WHERE learner_id = ? AND request_key = ? LIMIT 1', l, requestKey);
    if (existing) {
      if (existing.assignment_id !== aid) raise('retention_probe_delivery_request_key_collision');
      if (!deliverable(await deliveryReadiness(db, { assignment: aid, learner: l, now }))) raise('retention_probe_delivery_replay_not_ready');
      return servedReceipt(existing, true);
    }
    const a = await first(db, 'SELECT * FROM study_retention_probe_assignments WHERE assignment_id = ? AND learner_id = ? LIMIT 1', aid, l);
    if (!a) raise('retention_probe_assignment_not_found');
    if (!deliverable(await deliveryReadiness(db, { assignment: aid, learner: l, now }))) raise('retention_probe_delivery_not_ready');
    const pair = await first(db, 'SELECT * FROM study_transfer_pair_validations WHERE id = ? LIMIT 1', a.pair_validation_id);
    const meta = await first(db, 'SELECT version FROM catalog_meta WHERE id = 1');
    if (!pair || !meta) raise('retention_probe_delivery_binding_unavailable');
    const { body } = await readCatalog(db);
    const q = catalogQuestion(body, a.target_question_version_id);
    if (q === null || ne(q.status ?? null, 'published') === true) raise('retention_probe_target_question_unavailable');
    const medical = a.target_question_version_id === pair.question_a_version_id ? pair.question_a_medical_sha256
      : a.target_question_version_id === pair.question_b_version_id ? pair.question_b_medical_sha256 : null;
    if (medical === null) raise('retention_probe_target_pair_binding_broken');
    const lq = learnerQuestionOf(q, a.concept_id); const lqSha = await sha(lq);
    const at = iso(now);
    const servedSha = await sha(probeBodies.served({ learnerId: l, assignmentId: a.assignment_id, protocolId: a.protocol_id, protocolSha256: a.protocol_sha256, activationEventId: a.activation_event_id,
      pairValidationId: a.pair_validation_id, targetQuestionVersionId: a.target_question_version_id, targetMedicalSha256: medical, catalogVersion: meta.version, learnerQuestionSha256: lqSha,
      requestKey, servedAt: jsonTs(at) }));
    const row = { served_event_id: newId(), learner_id: l, assignment_id: a.assignment_id, protocol_id: a.protocol_id, protocol_sha256: a.protocol_sha256, activation_event_id: a.activation_event_id,
      pair_validation_id: a.pair_validation_id, target_question_version_id: a.target_question_version_id, target_medical_sha256: medical, catalog_version: meta.version,
      learner_question: pgJsonbText(asJsonb(lq)), learner_question_sha256: lqSha, request_key: requestKey, served_at: at, served_sha256: servedSha, recorded_at: at };
    await commit(db, [insert(db, 'study_retention_probe_served_events', row)]);
    return servedReceipt(row, false);
  });
}

// ---- study_open_retention_probe_session_v1 -------------------------------------------------------------
const openedReceipt = (e, replay) => asRpc({ contractId: 'retention-probe-session-open-receipt-v1', clientEventId: e.client_event_id, servedEventId: e.served_event_id, assignmentId: e.assignment_id,
  sessionId: e.session_id, openedAt: stampOf(e.occurred_at), eventSha256: e.event_sha256, idempotentReplay: replay });
const ORDINARY_OPEN = `SELECT 1 AS x FROM study_sessions s WHERE s.learner_id = ? AND s.closed = 0 AND NOT EXISTS (SELECT 1 FROM study_retention_probe_client_events e
  WHERE e.learner_id = ? AND e.session_id = s.id AND e.event_type = 'session_opened') LIMIT 1`;
export async function openProbeSession(db, { learner, servedEvent, session, requestKey, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner); const se = uuid(servedEvent); const sid = uuid(session);
  if (l === null || se === null || sid === null) raise('retention_probe_session_identity_required');
  if (requestKey === null || requestKey === undefined || !KEY_RE.test(requestKey)) raise('invalid_retention_probe_session_request_key');
  return serialised(async () => {
    const existing = await first(db, "SELECT * FROM study_retention_probe_client_events WHERE learner_id = ? AND (served_event_id = ? OR request_key = ?) AND event_type = 'session_opened' LIMIT 1", l, se, requestKey);
    if (existing) {
      if (existing.served_event_id !== se) raise('retention_probe_session_request_collision');
      return openedReceipt(existing, true);
    }
    const served = await first(db, 'SELECT * FROM study_retention_probe_served_events WHERE served_event_id = ? AND learner_id = ? LIMIT 1', se, l);
    if (!served) raise('retention_probe_served_event_not_found');
    if (await first(db, 'SELECT 1 AS x FROM study_retention_probe_response_bindings WHERE learner_id = ? AND served_event_id = ?', l, se)) raise('retention_probe_already_answered');
    if (await first(db, ORDINARY_OPEN, l, l)) raise('ordinary_study_session_takes_priority');
    if (await first(db, 'SELECT 1 AS x FROM study_sessions WHERE id = ?', sid)) raise('duplicate key value violates unique constraint "study_sessions_pkey"');
    const at = iso(now);
    const hash = await sha(probeBodies.opened({ learnerId: l, servedEventId: served.served_event_id, assignmentId: served.assignment_id, sessionId: sid, learnerQuestionSha256: served.learner_question_sha256,
      requestKey, at: jsonTs(at) }));
    const ev = { client_event_id: newId(), learner_id: l, served_event_id: served.served_event_id, assignment_id: served.assignment_id, session_id: sid, event_type: 'session_opened',
      learner_question_sha256: served.learner_question_sha256, request_key: requestKey, occurred_at: at, event_sha256: hash, recorded_at: at };
    await commit(db, [
      assertion(db, 'no_open_ordinary_session', `NOT EXISTS (${ORDINARY_OPEN})`, l, l),
      st(db, 'INSERT INTO study_sessions (id, learner_id, question_version_ids, question_started_at, created_at) VALUES (?, ?, ?, ?, ?)', sid, l, pgJsonbText([served.target_question_version_id]), at, at),
      insert(db, 'study_retention_probe_client_events', ev),
    ]);
    return openedReceipt(ev, false);
  });
}

// ---- study_record_retention_probe_rendered_v1 ----------------------------------------------------------
const renderedReceipt = (e, replay) => asRpc({ contractId: 'retention-probe-browser-render-receipt-v1', clientEventId: e.client_event_id, servedEventId: e.served_event_id, assignmentId: e.assignment_id,
  sessionId: e.session_id, learnerQuestionSha256: e.learner_question_sha256, renderedAt: stampOf(e.occurred_at), eventSha256: e.event_sha256, browserRenderedConfirmed: true, learnerViewedConfirmed: false,
  idempotentReplay: replay });
export async function recordRendered(db, { learner, servedEvent, requestKey, learnerQuestionSha256, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner); const se = uuid(servedEvent); const qsha = learnerQuestionSha256;
  if (l === null || se === null) raise('retention_probe_render_identity_required');
  if (requestKey === null || requestKey === undefined || !KEY_RE.test(requestKey)) raise('invalid_retention_probe_render_request_key');
  if (qsha === null || qsha === undefined || !/^[0-9a-f]{64}$/.test(qsha)) raise('invalid_retention_probe_question_sha256');
  return serialised(async () => {
    const existing = await first(db, "SELECT * FROM study_retention_probe_client_events WHERE learner_id = ? AND (served_event_id = ? OR request_key = ?) AND event_type = 'browser_rendered' LIMIT 1", l, se, requestKey);
    if (existing) {
      if (existing.served_event_id !== se || existing.learner_question_sha256 !== qsha) raise('retention_probe_render_request_collision');
      return renderedReceipt(existing, true);
    }
    const served = await first(db, 'SELECT * FROM study_retention_probe_served_events WHERE served_event_id = ? AND learner_id = ? LIMIT 1', se, l);
    if (!served) raise('retention_probe_served_event_not_found');
    if (served.learner_question_sha256 !== qsha) raise('retention_probe_render_question_mismatch');
    const opened = await clientEvent(db, l, se, 'session_opened');
    if (!opened) raise('retention_probe_session_not_open');
    const at = iso(now);
    const hash = await sha(probeBodies.rendered({ learnerId: l, servedEventId: served.served_event_id, assignmentId: served.assignment_id, sessionId: opened.session_id,
      learnerQuestionSha256: served.learner_question_sha256, requestKey, at: jsonTs(at) }));
    const ev = { client_event_id: newId(), learner_id: l, served_event_id: served.served_event_id, assignment_id: served.assignment_id, session_id: opened.session_id, event_type: 'browser_rendered',
      learner_question_sha256: served.learner_question_sha256, request_key: requestKey, occurred_at: at, event_sha256: hash, recorded_at: at };
    await commit(db, [insert(db, 'study_retention_probe_client_events', ev)]);
    return renderedReceipt(ev, false);
  });
}

// ---- study_bind_retention_probe_response_v1 ------------------------------------------------------------
const bindingReceipt = (b, replay) => asRpc({ contractId: 'retention-probe-response-binding-receipt-v1', bindingId: b.binding_id, servedEventId: b.served_event_id, assignmentId: b.assignment_id,
  attemptId: b.attempt_id, targetQuestionVersionId: b.target_question_version_id, respondedAt: stampOf(b.responded_at), correct: b.correct === null ? null : b.correct === 1,
  responseDurationMs: b.response_duration_ms, cleanForPrimaryAnalysis: b.clean_for_primary_analysis === 1, contaminationReasons: doc(b.contamination_reasons), bindingSha256: b.binding_sha256,
  idempotentReplay: replay });
// Plans the binding (all checks, no write). Returns { replay } or { row }.
async function planBinding(db, { l, se, attemptId, attemptEvent }) {
  const existing = await first(db, 'SELECT * FROM study_retention_probe_response_bindings WHERE learner_id = ? AND (served_event_id = ? OR attempt_id = ?) LIMIT 1', l, se, attemptId);
  if (existing) {
    if (existing.served_event_id !== se || existing.attempt_id !== attemptId) raise('retention_probe_response_binding_collision');
    return { replay: existing };
  }
  const served = await first(db, 'SELECT * FROM study_retention_probe_served_events WHERE served_event_id = ? AND learner_id = ? LIMIT 1', se, l);
  if (!served) raise('retention_probe_served_event_not_found');
  const a = await first(db, 'SELECT * FROM study_retention_probe_assignments WHERE assignment_id = ? AND learner_id = ? LIMIT 1', served.assignment_id, l);
  if (!a) raise('retention_probe_assignment_binding_broken');
  let ev = attemptEvent;
  if (ev === undefined) {
    const att = await first(db, 'SELECT id, event FROM study_attempts WHERE id = ? AND learner_id = ? LIMIT 1', attemptId, l);
    if (!att) raise('retention_probe_response_attempt_not_found');
    ev = doc(att.event);
  }
  if (keyText(ev, 'questionVersionId') !== served.target_question_version_id) raise('retention_probe_response_target_mismatch');
  if (keyText(ev, 'type') !== 'question.answered' || keyText(ev, 'schemaVersion') !== '1') raise('retention_probe_response_event_invalid');
  const responded = occurred(ev);
  if (responded !== null && responded.getTime() < ms(served.served_at)) raise('retention_probe_response_precedes_server_delivery');
  const contamination = [];
  if (responded !== null && responded.getTime() > ms(a.window_close_at)) contamination.push('response-after-preregistered-window');
  const upTo = responded === null ? null : iso(responded);
  const consent = upTo === null ? null : await latestConsent(db, l, a.protocol_id, a.protocol_sha256, upTo);
  if (await sqlOr(!consent, () => ne(consent.decision, 'opt_in'))) contamination.push('consent-not-active-at-response');
  const activation = upTo === null ? null : await latestActivation(db, a.protocol_id, a.protocol_sha256, upTo);
  if (await sqlOr(!activation, () => ne(activation.id, a.activation_event_id), () => ne(activation.decision, 'authorize'),
    () => (activation.authorization_valid_until === null ? null : ms(activation.authorization_valid_until) < responded.getTime()))) contamination.push('authorization-not-active-at-response');
  const servedAt = ms(served.served_at);
  if (responded !== null && (await learnerAttempts(db, l)).some((x) => { const e = doc(x.event); if (x.id === a.origin_attempt_id || x.id === attemptId || keyText(e, 'conceptId') !== a.concept_id) return false;
    const t = occurred(e)?.getTime(); return t > servedAt && t < responded.getTime(); })) contamination.push('same-concept-attempt-between-serve-and-response');
  const clean = contamination.length === 0;
  let correct = null; try { correct = pgBoolean(keyText(ev, 'correct')); } catch { raise('invalid input syntax for type boolean'); }
  const dText = keyText(ev, 'durationMs');
  const duration = dText !== null && /^[0-9]+$/.test(dText) ? Number(dText) : null;
  if (responded === null || correct === null) raise('null value violates not-null constraint');
  return { served, a, row: { learner_id: l, served_event_id: served.served_event_id, assignment_id: a.assignment_id, attempt_id: attemptId, target_question_version_id: served.target_question_version_id,
    responded_at: iso(responded), correct: correct ? 1 : 0, response_duration_ms: duration, clean_for_primary_analysis: clean ? 1 : 0, contamination_reasons: pgJsonbText(contamination) },
  body: probeBodies.binding({ learnerId: l, servedEventId: served.served_event_id, assignmentId: a.assignment_id, attemptId, targetQuestionVersionId: served.target_question_version_id,
    respondedAt: pgJsonTimestamp(responded), correct, responseDurationMs: duration, clean, contamination }) };
}
async function writeBinding(db, plan, { now, newId }) {
  const row = { binding_id: newId(), ...plan.row, binding_sha256: await sha(plan.body), bound_at: iso(now) };
  await commit(db, [insert(db, 'study_retention_probe_response_bindings', row)]);
  return row;
}
export async function bindResponse(db, { learner, servedEvent, attempt, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner); const se = uuid(servedEvent); const at = uuid(attempt);
  if (l === null || se === null || at === null) raise('retention_probe_response_identity_required');
  return serialised(async () => {
    const plan = await planBinding(db, { l, se, attemptId: at });
    if (plan.replay) return bindingReceipt(plan.replay, true);
    return bindingReceipt(await writeBinding(db, plan, { now, newId }), false);
  });
}

// ---- study_answer_retention_probe_v1 -------------------------------------------------------------------
export async function answerProbe(db, { learner, servedEvent, requestKey, option, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner); const se = uuid(servedEvent);
  if (l === null || se === null) raise('retention_probe_answer_identity_required');
  if (requestKey === null || requestKey === undefined || !KEY_RE.test(requestKey)) raise('invalid_retention_probe_answer_request_key');
  if (option === null || option === undefined || !KEY_RE.test(option)) raise('invalid_retention_probe_option');
  const served = await first(db, 'SELECT * FROM study_retention_probe_served_events WHERE served_event_id = ? AND learner_id = ? LIMIT 1', se, l);
  if (!served) raise('retention_probe_served_event_not_found');
  const opened = await clientEvent(db, l, se, 'session_opened');
  if (!opened) raise('retention_probe_session_not_open');
  if (!(await clientEvent(db, l, se, 'browser_rendered'))) raise('retention_probe_browser_render_required');
  const session = await first(db, 'SELECT * FROM study_sessions WHERE id = ? AND learner_id = ?', opened.session_id, l);
  if (!session) raise('retention_probe_session_binding_broken');
  const meta = await first(db, 'SELECT version FROM catalog_meta WHERE id = 1');
  if (!meta) raise('retention_probe_catalog_unavailable');
  const { body } = await readCatalog(db);
  const q = catalogQuestion(body, served.target_question_version_id);
  if (q === null || ne(q.status ?? null, 'published') === true) raise('retention_probe_target_question_unavailable');
  const lqServed = doc(served.learner_question);
  const conceptId = keyText(lqServed, 'conceptId');
  if (await sha(learnerQuestionOf(q, conceptId)) !== served.learner_question_sha256) raise('retention_probe_served_question_changed');
  if (await reviewTargetSha(db, body, served.target_question_version_id, 'medical') !== served.target_medical_sha256) raise('retention_probe_medical_binding_changed');
  if (!(Array.isArray(q.options) ? q.options : []).some((o) => keyText(o, 'optionId') === option)) raise('invalid_retention_probe_option');
  if (await sqlOr(!jsonbEqual(doc(session.question_version_ids), [served.target_question_version_id]), session.position !== 0) && session.closed !== 1) raise('retention_probe_session_state_invalid');
  const durationMs = Math.max(0, Math.min(3600000, Math.floor(now.getTime() - ms(session.question_started_at))));
  const answer = keyText(q, 'answerOptionId');
  const event = { schemaVersion: 1, type: 'question.answered', eventId: newId(), learnerId: l, questionVersionId: served.target_question_version_id, conceptId,
    occurredAt: pgJsonTimestamp(now), correct: answer === null ? null : answer === option, durationMs };
  const wanted = Array.isArray(q.sourceIds) ? q.sourceIds.map(String) : [];
  const sources = (Array.isArray(body.sources) ? body.sources : []).filter((s) => wanted.includes(keyText(s, 'sourceId')))
    .map((s) => ({ sourceId: keyText(s, 'sourceId'), title: keyText(s, 'title'), url: key(s, 'url') ?? null, version: key(s, 'version') ?? null }))
    .sort((x, y) => pgTextCompare(x.sourceId, y.sourceId));
  const receipt = { event, selectedOptionId: option, answerOptionId: answer, explanation: keyText(q, 'explanation'), sources, catalogVersion: meta.version, teachingDecision: null, teaching: null };
  // Same order as Postgres. recordAttempt refuses without writing; once it has written a new attempt,
  // the binding cannot refuse (the slot was free, so the served question is unbound and the session's
  // question is the target), so a refusal never leaves a partial answer.
  let attempt;
  try { attempt = await recordAttempt(db, { learner: l, session: session.id, requestKey, position: 0, option, event, receipt, now }); } catch { raise('retention_probe_attempt_write_failed'); }
  if (attempt && Object.hasOwn(attempt, 'error')) raise('retention_probe_attempt_write_failed');
  const stored = attempt.receipt;
  const attemptId = uuid(keyText(key(stored, 'event'), 'eventId'));
  const binding = await serialised(async () => {
    const plan = await planBinding(db, { l, se, attemptId });
    return plan.replay ? bindingReceipt(plan.replay, true) : bindingReceipt(await writeBinding(db, plan, { now, newId }), false);
  });
  await rebuildRevisionState(db, { learner: l, questionVersionId: served.target_question_version_id, now });
  const rev = await first(db, 'SELECT * FROM study_revision_state WHERE learner_id = ? AND question_version_id = ? LIMIT 1', l, served.target_question_version_id);
  let scheduleRecorded = false;
  if (rev && rev.evidence_last_event_id === attemptId) {
    const decided = await recordScheduleDecision(db, { learner: l, attempt: attemptId, policyId: rev.policy_id, policyVersion: rev.policy_version, role: 'authoritative',
      configVersion: `${rev.policy_id}@${rev.policy_version}`, proposedDueAt: rev.due_at, now, newId,
      decision: { projectionVersion: rev.projection_version, attempts: rev.attempts, correct: rev.correct, incorrect: rev.incorrect, consecutiveCorrect: rev.consecutive_correct,
        latestCorrect: rev.latest_correct === null ? null : rev.latest_correct === 1, evidenceEventCount: rev.evidence_event_count, origin: 'retention-probe-response' } });
    scheduleRecorded = decided !== null && decided !== undefined && !Object.hasOwn(decided, 'error');
  }
  const advanced = await advanceSession(db, { learner: l, session: session.id, position: 0, started: now });
  if (advanced && Object.hasOwn(advanced, 'error')) raise('retention_probe_session_close_failed');
  return asRpc({ contractId: 'retention-probe-answer-receipt-v1', servedEventId: se, sessionId: session.id, attemptReceipt: stored, responseBinding: binding, sessionClosed: true,
    authoritativeScheduleRecorded: scheduleRecorded, browserRenderedConfirmed: true, learnerViewedConfirmed: false, studyNowAuthority: false, masteryInferenceAuthority: false, causalInferenceAuthority: false });
}
