// Admin research gate on D1 (step 20, ADR-176): the review-api transfer-pair queue, retention-probe
// activation and learner-report triage. Ports, with the same results and errors:
//   contentReadiness            study_retention_probe_readiness_v1
//   protocolInfo                study_retention_probe_protocol_v1
//   pairValidationReadiness     study_transfer_pair_validation_readiness_v1
//   optInPopulation             study_retention_probe_current_opt_in_population_v1
//   authorizationReadiness      study_retention_probe_activation_authorization_readiness_v1
//   evidenceReadiness           study_retention_probe_evidence_readiness_v1
//   schedulerCandidates         study_retention_probe_scheduler_candidates_v1
//   schedulerReadiness          study_retention_probe_scheduler_readiness_v1
//   activationReadiness         study_retention_probe_activation_readiness_v1
//   feasibilityReport           study_retention_probe_feasibility_report_v1 (null without a protocol)
//   recordPairValidation        record_transfer_pair_validation_v1
//   recordActivation            record_retention_probe_activation_authorization_v1
//   triageReports               triage_learner_content_issue_reports
// Checked by scripts/d1-retention-research-parity-db-check.js. Where Postgres raises, these throw
// ResearchError with the Postgres message. `a or b …` / `a and b …` evaluate left to right and stop
// early, as Postgres does; NULLs keep SQL's three-valued rule.
import { pgJsonbSha256 } from '../domain/pg-jsonb.js';
import { pgTextCompare } from '../domain/review-targets.js';
import { readCatalog } from './d1-catalog.js';
import { pgJsonTimestamp } from './d1-content-admin.js';
import { studyInternals as h, asJsonb } from './d1-study.js';
import { reviewTargetSha as probeTargetSha, sqlOr, ne, ProbeError } from './d1-retention-probe.js';

const { keyText, key, asRpc, doc, iso, st, first, rows, commit, serialised: retryOnce, pgTimestamptz, stampOf } = h;
export class ResearchError extends Error { constructor(code) { super(code); this.code = code; } }
const raise = (code) => { throw new ResearchError(code); };
const serialised = (fn) => retryOnce(fn).catch((e) => { if (e instanceof ResearchError) throw e; return raise('write_failed'); });
const DAY = 86400000;
const PROTOCOL = 'retention-probe-feasibility-v1';
const ms = (stored) => (stored == null ? null : Date.parse(stored));
function uuid(value) {
  if (value === null || value === undefined) return null;
  let t = String(value).trim();
  if (t.startsWith('{') && t.endsWith('}')) t = t.slice(1, -1);
  if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) raise('invalid input syntax for type uuid');
  const x = t.replace(/-/g, '').toLowerCase();
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
// (text)::integer: NULL stays NULL; anything but an integer raises.
function pgInt(text) {
  if (text === null || text === undefined) return null;
  if (!/^\s*[+-]?\d+\s*$/.test(text)) raise('invalid input syntax for type integer');
  const n = Number(text.trim()); if (n > 2147483647 || n < -2147483648) raise('integer out of range');
  return n;
}
async function sqlAnd(...terms) {
  let sawNull = false;
  for (const t of terms) { const v = await (typeof t === 'function' ? t() : t); if (v === false) return false; if (v === null || v === undefined) sawNull = true; }
  return sawNull ? null : true;
}
const targetSha = async (db, body, qv, kind) => { try { return await probeTargetSha(db, body, qv, kind); } catch (e) { return raise(e instanceof ProbeError ? e.code : String(e?.message ?? e)); } };
const catalogQuestion = (body, qv) => (body.questions ?? []).find((x) => keyText(x, 'questionVersionId') === qv) ?? null;
const primaryConcept = (q) => { const links = key(q, 'conceptLinks'); const l = Array.isArray(links) ? links.find((x) => keyText(x, 'role') === 'primary') : undefined; return l === undefined ? null : keyText(l, 'conceptId'); };
const protocolRow = (db) => first(db, "SELECT * FROM study_retention_probe_protocols WHERE protocol_id = ? AND status = 'preregistered' LIMIT 1", PROTOCOL);
const latestPerLearner = (list) => {
  const latest = new Map();
  for (const e of list) { const p = latest.get(e.learner_id); if (!p || e.recorded_at > p.recorded_at || (e.recorded_at === p.recorded_at && e.id > p.id)) latest.set(e.learner_id, e); }
  return [...latest.values()];
};
// A validated pair whose questions are both published and still carry the validated medical targets.
const pairCurrent = (db, body, v) => {
  const a = catalogQuestion(body, v.question_a_version_id); const b = catalogQuestion(body, v.question_b_version_id);
  return sqlAnd(a !== null, b !== null, () => (keyText(a, 'status') === null ? null : keyText(a, 'status') === 'published'), () => (keyText(b, 'status') === null ? null : keyText(b, 'status') === 'published'),
    async () => (await targetSha(db, body, v.question_a_version_id, 'medical')) === v.question_a_medical_sha256,
    async () => (await targetSha(db, body, v.question_b_version_id, 'medical')) === v.question_b_medical_sha256);
};

// ---- study_retention_probe_readiness_v1 ------------------------------------------------------------
export function contentReadiness(body) {
  const qs = (Array.isArray(body.questions) ? body.questions : []).map((q) => ({ id: keyText(q, 'questionId'), qv: keyText(q, 'questionVersionId'), status: keyText(q, 'status'), concept: primaryConcept(q) }));
  const group = (status) => {
    const m = new Map();
    for (const q of qs.filter((x) => x.status === status && x.concept !== null && x.id !== null && x.qv !== null)) { if (!m.has(q.concept)) m.set(q.concept, []); m.get(q.concept).push(q); }
    return m;
  };
  const items = (list) => [...list].sort((a, b) => pgTextCompare(a.id, b.id) || pgTextCompare(a.qv, b.qv)).map((q) => ({ questionId: q.id, questionVersionId: q.qv }));
  const pub = group('published'); const rev = group('in_review');
  const joined = [...pub.entries()].map(([concept, list]) => {
    const n = new Set(list.map((q) => q.id)).size; const r = rev.get(concept) ?? []; const nr = new Set(r.map((q) => q.id)).size;
    return { conceptId: concept, publishedDistinctQuestions: n, publishedAlternatePairs: Math.max(0, Math.floor((n * (n - 1)) / 2)), publishedItems: items(list), inReviewDistinctQuestions: nr,
      inReviewItems: r.length ? items(r) : [], hasPublishedAlternatePair: n >= 2, hasPendingAlternateCandidate: n >= 1 && nr >= 1 };
  }).sort((a, b) => pgTextCompare(a.conceptId, b.conceptId));
  const published = qs.filter((q) => q.status === 'published');
  const withAlt = joined.filter((j) => j.hasPublishedAlternatePair).length; const pending = joined.filter((j) => j.hasPendingAlternateCandidate).length;
  return asRpc({ contractId: 'study-retention-probe-readiness-v1', scope: 'content-structure-readiness', probeSchedulingEnabled: false, activationAuthority: false, sameItemEarlyProbeAllowed: false,
    summary: { publishedQuestionVersions: published.length, publishedDistinctQuestions: new Set(published.filter((q) => q.id !== null).map((q) => q.id)).size, publishedPrimaryConcepts: joined.length,
      conceptsWithPublishedAlternateItems: withAlt, publishedAlternateItemPairs: joined.reduce((s, j) => s + j.publishedAlternatePairs, 0), conceptsWithInReviewAlternateCandidates: pending,
      inReviewAlternateCandidatesOnPublishedConcepts: joined.filter((j) => j.publishedDistinctQuestions >= 1).reduce((s, j) => s + j.inReviewDistinctQuestions, 0) },
    readiness: { hasAnyPublishedAlternateItemPair: withAlt > 0, hasAnyPendingAlternateCandidate: pending > 0, canActivateAlternateItemProbe: false,
      blockingReasons: [...(withAlt === 0 ? ['no-published-alternate-item-pair'] : []), ...(withAlt === 0 && pending === 0 ? ['no-in-review-alternate-candidate-for-published-concepts'] : [])] },
    concepts: joined,
    nextRequiredEvidence: ['normal-medical-references-rights-review-for-any-new-probe-item', 'pair-validity-is-evaluated-separately-by-m11c', 'activation-is-evaluated-separately-by-study-retention-probe-activation-readiness-v1'],
    limitations: ['structural-readiness-is-not-research-validity', 'shared-primary-concept-does-not-by-itself-prove-item-equivalence-or-novelty', 'published-version-count-does-not-measure-learner-outcome-coverage'] });
}

// ---- study_retention_probe_protocol_v1 -------------------------------------------------------------
export async function protocolInfo(db) {
  const p = await protocolRow(db);
  return p ? asRpc({ protocolId: p.protocol_id, protocolVersion: p.protocol_version, status: p.status, protocolSha256: p.protocol_sha256, preregisteredAt: stampOf(p.preregistered_at),
    protocol: doc(p.protocol_body), activationAuthority: false, probeSchedulingEnabled: false }) : null;
}

// ---- study_transfer_pair_validation_readiness_v1 ----------------------------------------------------
export async function pairValidationReadiness(db, body) {
  const vs = await rows(db, 'SELECT * FROM study_transfer_pair_validations');
  let validated = 0; let transfer = 0; let retention = 0; let stale = 0;
  for (const v of vs) {
    const a = catalogQuestion(body, v.question_a_version_id); const b = catalogQuestion(body, v.question_b_version_id);
    const current = await sqlAnd(a !== null, b !== null, () => (keyText(a, 'questionId') === null ? null : keyText(a, 'questionId') === v.question_a_id),
      () => (keyText(b, 'questionId') === null ? null : keyText(b, 'questionId') === v.question_b_id),
      async () => (await targetSha(db, body, v.question_a_version_id, 'medical')) === v.question_a_medical_sha256,
      async () => (await targetSha(db, body, v.question_b_version_id, 'medical')) === v.question_b_medical_sha256);
    const sa = a === null ? null : keyText(a, 'status'); const sb = b === null ? null : keyText(b, 'status');
    const bothPublished = await sqlAnd(sa === null ? null : sa === 'published', sb === null ? null : sb === 'published');
    const ok = v.decision === 'validated';
    if (ok) validated += 1;
    if (ok && v.transfer_evidence_valid === 1 && current === true) transfer += 1;
    if (ok && v.transfer_evidence_valid === 1 && v.retention_probe_comparable === 1 && current === true && bothPublished === true) retention += 1;
    if (ok && current === false) stale += 1;
  }
  return asRpc({ contractId: 'study-transfer-pair-validation-readiness-v1', scope: 'pair-validity-readiness',
    summary: { totalPairValidations: vs.length, validatedPairs: validated, currentTransferEvidencePairs: transfer, currentRetentionProbeComparablePairs: retention, staleValidatedPairs: stale },
    readiness: { validatedTransferPairMetadataAvailable: transfer > 0, validatedRetentionProbePairMetadataAvailable: retention > 0 },
    authority: { probeSchedulingEnabled: false, studyNowAuthority: false, masteryInferenceAuthority: false } });
}

// ---- study_retention_probe_current_opt_in_population_v1 ---------------------------------------------
async function optedIn(db) {
  const p = await protocolRow(db);
  if (!p) return [];
  return latestPerLearner(await rows(db, 'SELECT * FROM study_retention_probe_consent_events WHERE protocol_id = ? AND protocol_sha256 = ?', p.protocol_id, p.protocol_sha256)).filter((e) => e.decision === 'opt_in');
}
export async function optInPopulation(db) {
  return asRpc({ contractId: 'study-retention-probe-current-opt-in-population-v1', activeOptedInLearners: (await optedIn(db)).length, schedulerAuthority: false, activationAuthority: false });
}

// ---- study_retention_probe_activation_authorization_readiness_v1 -------------------------------------
const latestActivation = (db, p) => first(db, 'SELECT * FROM study_retention_probe_activation_events WHERE protocol_id = ? AND protocol_sha256 = ? ORDER BY recorded_at DESC, id DESC LIMIT 1', p.protocol_id, p.protocol_sha256);
const activeNow = (a, now) => Boolean(a) && a.decision === 'authorize' && a.authorization_valid_until !== null && ms(a.authorization_valid_until) > now.getTime();
export async function authorizationReadiness(db, body, now = new Date()) {
  const p = await protocolRow(db);
  const optIn = (await optedIn(db)).length;
  const eligible = [];
  for (const v of await rows(db, 'SELECT id, validated_at, decision, transfer_evidence_valid, retention_probe_comparable, question_a_version_id, question_b_version_id, question_a_medical_sha256, question_b_medical_sha256 FROM study_transfer_pair_validations')) {
    if (catalogQuestion(body, v.question_a_version_id) === null || catalogQuestion(body, v.question_b_version_id) === null) continue; // inner joins
    if (v.decision === 'validated' && v.transfer_evidence_valid === 1 && v.retention_probe_comparable === 1 && (await pairCurrent(db, body, v)) === true) eligible.push(v);
  }
  eligible.sort((a, b) => (a.validated_at < b.validated_at ? -1 : a.validated_at > b.validated_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const ids = eligible.map((v) => v.id);
  const a = p ? await latestActivation(db, p) : null;
  const active = activeNow(a, now);
  return asRpc({ contractId: 'study-retention-probe-activation-authorization-readiness-v1', protocolAvailable: Boolean(p), currentRetentionComparablePairs: ids.length, eligiblePairValidationIds: ids,
    recommendedPairValidationId: ids.length === 1 ? ids[0] : null, activeOptedInLearners: optIn,
    currentAuthorization: a ? { activationEventId: a.id, decision: a.decision, pairValidationId: a.pair_validation_id, maxTotalAssignments: a.max_total_assignments,
      maxAssignmentsPerLearnerPer7Days: a.max_assignments_per_learner_per_7_days, authorizationValidUntil: stampOf(a.authorization_valid_until), recordedAt: stampOf(a.recorded_at) } : null,
    readiness: { canAuthorize: Boolean(p) && ids.length > 0 && optIn > 0 && !active, canRevoke: active,
      blockingReasons: [...(p ? [] : ['retention-probe-protocol-not-preregistered']), ...(ids.length === 0 ? ['validated-retention-comparable-pair-required'] : []), ...(optIn === 0 ? ['at-least-one-currently-opted-in-learner-required'] : [])] },
    authority: { authorizationRecordMayBeIssued: true, probeSchedulingEnabled: false, studyNowAuthority: false, masteryInferenceAuthority: false } });
}

// ---- study_retention_probe_evidence_readiness_v1 ----------------------------------------------------
export async function evidenceReadiness(db) {
  const n = async (sql) => (await first(db, sql)).n;
  return asRpc({ contractId: 'study-retention-probe-evidence-readiness-v1',
    assignmentCount: await n('SELECT count(*) AS n FROM study_retention_probe_assignments'),
    serverServedCount: await n('SELECT count(*) AS n FROM study_retention_probe_served_events'),
    clientSessionOpenedCount: await n("SELECT count(*) AS n FROM study_retention_probe_client_events WHERE event_type = 'session_opened'"),
    browserRenderedCount: await n("SELECT count(*) AS n FROM study_retention_probe_client_events WHERE event_type = 'browser_rendered'"),
    responseBindingCount: await n('SELECT count(*) AS n FROM study_retention_probe_response_bindings'),
    servedWithoutRenderCount: await n("SELECT count(*) AS n FROM study_retention_probe_served_events s LEFT JOIN study_retention_probe_client_events r ON r.served_event_id = s.served_event_id AND r.event_type = 'browser_rendered' WHERE r.client_event_id IS NULL"),
    servedWithoutResponseCount: await n('SELECT count(*) AS n FROM study_retention_probe_served_events s LEFT JOIN study_retention_probe_response_bindings b ON b.served_event_id = s.served_event_id WHERE b.binding_id IS NULL'),
    deliveryEvidenceKernelAvailable: true, serverServedMeansLearnerSeen: false, browserRenderedMeansLearnerViewed: false, learnerRouteEnabled: true, renderAcknowledgementImplemented: true,
    automaticExecutionEnabled: false, studyNowAuthority: false, masteryInferenceAuthority: false });
}

// ---- study_retention_probe_scheduler_candidates_v1 --------------------------------------------------
export async function schedulerCandidates(db, body, now = new Date()) {
  const p = await protocolRow(db);
  if (!p) return [];
  const pb = doc(p.protocol_body);
  const horizon = key(pb, 'primaryHorizon'); const assignment = key(pb, 'assignment');
  const startDays = pgInt(keyText(horizon, 'windowStartDays')); const endDays = pgInt(keyText(horizon, 'windowEndDays'));
  const protocolMax = pgInt(keyText(assignment, 'maxTotalAssignments')); pgInt(keyText(assignment, 'maxProbeAssignmentsPerLearnerPer7Days'));
  const maxStudyDays = pgInt(keyText(assignment, 'maxStudyWindowDaysFromFirstAssignment'));
  const latest = await latestActivation(db, p);
  const auth = activeNow(latest, now) ? latest : null;
  const pairs = [];
  if (auth) {
    const v = await first(db, "SELECT * FROM study_transfer_pair_validations WHERE id = ? AND validation_sha256 = ? AND decision = 'validated' AND transfer_evidence_valid = 1 AND retention_probe_comparable = 1", auth.pair_validation_id, auth.pair_validation_sha256);
    if (v && catalogQuestion(body, v.question_a_version_id) && catalogQuestion(body, v.question_b_version_id) && (await pairCurrent(db, body, v)) === true) pairs.push(v);
  }
  if (!pairs.length) return [];
  const consents = latestPerLearner(await rows(db, 'SELECT * FROM study_retention_probe_consent_events WHERE protocol_id = ? AND protocol_sha256 = ?', p.protocol_id, p.protocol_sha256)).filter((e) => e.decision === 'opt_in');
  const consentBy = new Map(consents.map((e) => [e.learner_id, e]));
  const stats = await first(db, 'SELECT count(*) AS n, min(scheduled_at) AS first_at FROM study_retention_probe_assignments WHERE protocol_id = ? AND protocol_sha256 = ?', p.protocol_id, p.protocol_sha256);
  const authCount = (await first(db, 'SELECT count(*) AS n FROM study_retention_probe_assignments WHERE activation_event_id = ?', auth.id)).n;
  const attempts = await rows(db, 'SELECT id, learner_id, event, presentation FROM study_attempts');
  const occurredMs = (e) => { const t = keyText(e, 'occurredAt'); try { return pgTimestamptz(t, now)?.getTime() ?? null; } catch { return raise('invalid input syntax for type timestamp with time zone'); } };
  const out = [];
  const t = now.getTime();
  for (const cp of pairs) for (const a of attempts) {
    const e = doc(a.event);
    if (keyText(doc(a.presentation), 'representation') !== 'original') continue;
    const c = consentBy.get(a.learner_id); if (!c) continue;
    if (keyText(e, 'type') !== 'question.answered' || keyText(e, 'conceptId') !== cp.primary_concept_id) continue;
    const qv = keyText(e, 'questionVersionId'); if (qv !== cp.question_a_version_id && qv !== cp.question_b_version_id) continue;
    const target = qv === cp.question_a_version_id ? cp.question_b_version_id : cp.question_a_version_id;
    const at = occurredMs(e);
    const open = startDays === null || at === null ? null : at + startDays * DAY; const close = endDays === null || at === null ? null : at + endDays * DAY;
    const conds = [ms(c.recorded_at) <= at, ms(auth.recorded_at) <= at, open === null ? null : t >= open, close === null ? null : t <= close,
      protocolMax === null ? null : stats.n < protocolMax, auth.max_total_assignments === null ? null : authCount < auth.max_total_assignments,
      stats.first_at === null ? true : maxStudyDays === null ? null : t <= ms(stats.first_at) + maxStudyDays * DAY];
    if (!conds.every((x) => x === true)) continue;
    const mine = attempts.filter((x) => x.learner_id === a.learner_id);
    if (mine.some((x) => keyText(doc(x.event), 'questionVersionId') === target)) continue;
    if (mine.some((x) => { const xe = doc(x.event); if (x.id === a.id || keyText(xe, 'conceptId') !== cp.primary_concept_id) return false; const xt = occurredMs(xe); return xt > at && xt <= t; })) continue;
    if ((await rows(db, 'SELECT due_at, latest_correct FROM study_revision_state WHERE learner_id = ?', a.learner_id)).some((r) => ms(r.due_at) <= t || r.latest_correct === 0)) continue;
    if (await first(db, 'SELECT 1 AS x FROM study_sessions WHERE learner_id = ? AND closed = 0 LIMIT 1', a.learner_id)) continue;
    if (await first(db, 'SELECT 1 AS x FROM study_retention_probe_assignments WHERE learner_id = ? AND scheduled_at > ? LIMIT 1', a.learner_id, iso(new Date(t - 7 * DAY)))) continue;
    if (await first(db, 'SELECT 1 AS x FROM study_retention_probe_assignments WHERE learner_id = ? AND protocol_id = ? AND origin_attempt_id = ? AND target_question_version_id = ? LIMIT 1', a.learner_id, p.protocol_id, a.id, target)) continue;
    out.push({ learner_id: a.learner_id, protocol_id: p.protocol_id, protocol_sha256: p.protocol_sha256, activation_event_id: auth.id, pair_validation_id: cp.id, pair_validation_sha256: cp.validation_sha256,
      concept_id: cp.primary_concept_id, origin_attempt_id: a.id, origin_question_version_id: qv, target_question_version_id: target, origin_attempted_at: iso(new Date(at)),
      window_open_at: iso(new Date(open)), window_close_at: iso(new Date(close)) });
  }
  return out.sort((x, y) => ms(x.origin_attempted_at) - ms(y.origin_attempted_at) || (x.learner_id < y.learner_id ? -1 : x.learner_id > y.learner_id ? 1 : 0) || pgTextCompare(x.target_question_version_id, y.target_question_version_id));
}

// ---- study_retention_probe_scheduler_readiness_v1 ---------------------------------------------------
export async function schedulerReadiness(db, body, now = new Date()) {
  const authorization = await authorizationReadiness(db, body, now);
  const active = authorization.readiness?.canRevoke === true;
  const candidates = (await schedulerCandidates(db, body, now)).length;
  const assignments = (await first(db, 'SELECT count(*) AS n FROM study_retention_probe_assignments WHERE protocol_id = ?', PROTOCOL)).n;
  return asRpc({ contractId: 'study-retention-probe-scheduler-readiness-v1', evaluatedAt: pgJsonTimestamp(now), activeAuthorization: active, authorizationReadiness: authorization,
    eligibleCandidateCount: candidates, assignmentCount: assignments, schedulerKernelAvailable: true, manualServiceTickAvailable: true, automaticExecutionEnabled: false, learnerDeliveryEnabled: true,
    browserRenderEvidenceAvailable: true, canCreateAssignmentNow: active && candidates > 0,
    blockingReasons: [...(active ? [] : ['active-retention-probe-authorization-required']), ...(active && candidates === 0 ? ['no-eligible-probe-candidate-now'] : []), 'automatic-execution-not-enabled'],
    studyNowAuthority: false, masteryInferenceAuthority: false });
}

// ---- study_retention_probe_activation_readiness_v1 --------------------------------------------------
export async function activationReadiness(db, now = new Date()) {
  const { body } = await readCatalog(db);
  const content = contentReadiness(body); const protocol = await protocolInfo(db); const pairs = await pairValidationReadiness(db, body);
  const authorization = await authorizationReadiness(db, body, now); const scheduler = await schedulerReadiness(db, body, now); const evidence = await evidenceReadiness(db);
  const hasPair = content.readiness?.hasAnyPublishedAlternateItemPair === true; const hasProtocol = protocol !== null;
  const hasValidated = pairs.readiness?.validatedRetentionProbePairMetadataAvailable === true; const optIn = Number(authorization.activeOptedInLearners ?? 0);
  const active = authorization.readiness?.canRevoke === true; const kernel = scheduler.schedulerKernelAvailable === true; const automatic = scheduler.automaticExecutionEnabled === true;
  const deliveryKernel = evidence.deliveryEvidenceKernelAvailable === true; const route = evidence.learnerRouteEnabled === true;
  return asRpc({ contractId: 'study-retention-probe-activation-readiness-v1', contentReadiness: content, protocol, pairValidationReadiness: pairs, activationAuthorizationReadiness: authorization,
    schedulerReadiness: scheduler, evidenceReadiness: evidence,
    readiness: { hasPublishedAlternateItemPair: hasPair, protocolPreregistered: hasProtocol, validatedPairMetadataAvailable: hasValidated, learnerOptInPathAvailable: true, activeOptedInLearners: optIn,
      activationAuthorizationAvailable: active, schedulerKernelAvailable: kernel, automaticSchedulerExecutionEnabled: automatic, deliveryEvidenceKernelAvailable: deliveryKernel, learnerDeliveryRouteEnabled: route,
      canActivate: false, blockingReasons: [...(hasPair ? [] : ['no-published-alternate-item-pair']), ...(hasProtocol ? [] : ['retention-probe-protocol-not-preregistered']),
        ...(hasValidated ? [] : ['validated-alternate-pair-metadata-not-yet-available']), ...(optIn < 1 ? ['at-least-one-currently-opted-in-learner-required'] : []),
        ...(active ? [] : ['separate-activation-authorization-required']), ...(kernel ? [] : ['retention-probe-scheduler-kernel-unavailable']),
        ...(deliveryKernel ? [] : ['retention-probe-delivery-evidence-kernel-unavailable']), ...(automatic ? [] : ['automatic-scheduler-execution-not-enabled']), ...(route ? [] : ['learner-delivery-route-not-enabled'])] },
    activationAuthority: active, probeSchedulingEnabled: false, learnerDeliveryEnabled: route, studyNowAuthority: false, masteryInferenceAuthority: false });
}

// ---- study_retention_probe_feasibility_report_v1 ----------------------------------------------------
const ratio = (a, b) => (b === 0 ? null : a / b);
function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b); const pos = (s.length - 1) * 0.5; const lo = Math.floor(pos); const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
export async function feasibilityReport(db, now = new Date()) {
  const p = await protocolRow(db);
  if (!p) return null; // the query's cross join with an empty protocol row set returns no row
  const assignments = await rows(db, 'SELECT * FROM study_retention_probe_assignments WHERE protocol_id = ? AND protocol_sha256 = ?', p.protocol_id, p.protocol_sha256);
  const byAssignment = new Map(assignments.map((a) => [a.assignment_id, a]));
  const served = (await rows(db, 'SELECT * FROM study_retention_probe_served_events')).filter((s) => byAssignment.has(s.assignment_id));
  const responses = [];
  for (const b of await rows(db, 'SELECT * FROM study_retention_probe_response_bindings')) {
    if (!byAssignment.has(b.assignment_id)) continue;
    const ratings = await rows(db, 'SELECT rating FROM study_memory_judgments WHERE attempt_id = ? AND learner_id = ?', b.attempt_id, b.learner_id);
    for (const r of ratings.length ? ratings : [{ rating: null }]) responses.push({ ...b, a: byAssignment.get(b.assignment_id), memory_rating: r.rating });
  }
  const respondedServed = new Set(responses.map((r) => r.served_event_id));
  const servedAssign = new Set(served.map((s) => s.assignment_id));
  const t = now.getTime();
  const clean = responses.filter((r) => r.clean_for_primary_analysis === 1);
  const durations = responses.map((r) => r.response_duration_ms).filter((d) => d !== null);
  const rated = responses.filter((r) => r.memory_rating !== null);
  const reasonCounts = {};
  for (const r of responses) for (const reason of doc(r.contamination_reasons) ?? []) reasonCounts[reason] = (reasonCounts[reason] ?? 0) + 1;
  const counts = {
    assignment: assignments.length, served: served.length, response: responses.length, clean: clean.length, cleanCorrect: clean.filter((r) => r.correct === 1).length,
    contaminated: responses.filter((r) => r.clean_for_primary_analysis === 0).length,
    within: responses.filter((r) => ms(r.responded_at) >= ms(r.a.window_open_at) && ms(r.responded_at) <= ms(r.a.window_close_at)).length,
    servedNoResponse: served.filter((s) => !respondedServed.has(s.served_event_id)).length,
    expiredServedNoResponse: served.filter((s) => !respondedServed.has(s.served_event_id) && t > ms(byAssignment.get(s.assignment_id).window_close_at)).length,
    expiredUnserved: assignments.filter((a) => !servedAssign.has(a.assignment_id) && t > ms(a.window_close_at)).length,
  };
  const groups = new Map();
  for (const a of assignments) {
    const k = JSON.stringify([a.pair_validation_id, a.pair_validation_sha256, a.concept_id, a.origin_question_version_id, a.target_question_version_id]);
    if (!groups.has(k)) groups.set(k, { a, assignments: 0, served: 0, responses: 0, clean: 0, cleanCorrect: 0 });
    const g = groups.get(k);
    const s = served.filter((x) => x.assignment_id === a.assignment_id); const r = responses.filter((x) => x.assignment_id === a.assignment_id);
    const rowsN = Math.max(1, s.length) * Math.max(1, r.length); // left joins multiply
    g.assignments += rowsN; g.served += s.length * Math.max(1, r.length); g.responses += r.length * Math.max(1, s.length);
    g.clean += r.filter((x) => x.clean_for_primary_analysis === 1).length * Math.max(1, s.length);
    g.cleanCorrect += r.filter((x) => x.clean_for_primary_analysis === 1 && x.correct === 1).length * Math.max(1, s.length);
  }
  const pairs = [...groups.values()].sort((x, y) => pgTextCompare(x.a.concept_id, y.a.concept_id) || pgTextCompare(x.a.origin_question_version_id, y.a.origin_question_version_id) || pgTextCompare(x.a.target_question_version_id, y.a.target_question_version_id))
    .map((g) => ({ pairValidationId: g.a.pair_validation_id, pairValidationSha256: g.a.pair_validation_sha256, conceptId: g.a.concept_id, originQuestionVersionId: g.a.origin_question_version_id,
      targetQuestionVersionId: g.a.target_question_version_id, assignmentCount: g.assignments, serverServedCount: g.served, responseCount: g.responses, cleanResponseCount: g.clean, cleanCorrectCount: g.cleanCorrect,
      cleanAccuracy: g.clean === 0 ? null : g.cleanCorrect / g.clean }));
  const mean = (list) => (list.length ? list.reduce((s, x) => s + x, 0) / list.length : null);
  return asRpc({ contractId: 'study-retention-probe-feasibility-report-v1', generatedAt: pgJsonTimestamp(now),
    protocol: { protocolId: p.protocol_id, protocolVersion: p.protocol_version, protocolSha256: p.protocol_sha256, preregisteredAt: stampOf(p.preregistered_at) },
    funnel: { assignmentCount: counts.assignment, serverServedCount: counts.served, responseCount: counts.response, cleanResponseCount: counts.clean,
      assignmentToServeRate: ratio(counts.served, counts.assignment), servedToResponseRate: ratio(counts.response, counts.served), servedWithoutResponseCount: counts.servedNoResponse,
      expiredServedWithoutResponseCount: counts.expiredServedNoResponse, expiredUnservedAssignmentCount: counts.expiredUnserved },
    primaryOutcome: { definition: 'alternate_item_correct_within_6_to_8_day_window', cleanResponseCount: counts.clean, cleanCorrectCount: counts.cleanCorrect, cleanAccuracy: ratio(counts.cleanCorrect, counts.clean), descriptiveOnly: true },
    secondaryOutcomes: { responsesWithinWindowCount: counts.within, medianResponseTimeMs: median(durations), meanResponseTimeMs: mean(durations), memoryRatingCount: rated.length,
      meanMemoryRating: mean(rated.map((r) => r.memory_rating)), memoryRatingCounts: { again: rated.filter((r) => r.memory_rating === 1).length, hard: rated.filter((r) => r.memory_rating === 2).length,
        good: rated.filter((r) => r.memory_rating === 3).length, easy: rated.filter((r) => r.memory_rating === 4).length },
      contaminatedResponseCount: counts.contaminated, observedContaminationRate: ratio(counts.contaminated, counts.response), contaminationReasonCounts: reasonCounts, transportFailureRate: null,
      transportFailureMeasurementAvailable: false },
    pairs,
    limitations: ['descriptive-feasibility-only', 'no-causal-inference', 'no-hypothesis-testing', 'server-served-does-not-confirm-learner-view', 'render-acknowledgement-not-implemented',
      'transport-failure-not-identifiable-from-nonresponse', 'outside-platform-exposure-may-be-unobserved', 'no-mastery-or-forgetting-model-fitting'],
    authority: { activationAuthority: false, studyNowAuthority: false, masteryInferenceAuthority: false, causalInferenceAuthority: false, hypothesisTestingPerformed: false } });
}

// ---- record_transfer_pair_validation_v1 --------------------------------------------------------------
const notIn = (v, list) => (v === null || v === undefined ? null : !list.includes(v));
const btrim = (s) => String(s).replace(/^ +| +$/g, '');
export async function recordPairValidation(db, { questionVersion1, questionVersion2, validator, decision, surfaceNovelty, constructAlignment, reasoningAlignment, difficultyComparability, cueOverlapRisk,
  retentionProbeComparable, notes, now = new Date(), newId = () => crypto.randomUUID() }) {
  const v = uuid(validator);
  if (questionVersion1 == null || questionVersion2 == null || questionVersion1 === questionVersion2) raise('distinct_question_versions_required');
  if (notIn(decision, ['validated', 'rejected']) === true) raise('invalid_transfer_pair_decision');
  if (notIn(surfaceNovelty, ['low', 'moderate', 'high']) === true) raise('invalid_surface_novelty');
  if (notIn(constructAlignment, ['same_primary_construct', 'related_construct', 'mismatch']) === true) raise('invalid_construct_alignment');
  if (notIn(reasoningAlignment, ['comparable', 'bounded_difference', 'materially_different']) === true) raise('invalid_reasoning_alignment');
  if (notIn(difficultyComparability, ['comparable', 'bounded_difference', 'unknown', 'materially_different']) === true) raise('invalid_difficulty_comparability');
  if (notIn(cueOverlapRisk, ['low', 'moderate', 'high']) === true) raise('invalid_cue_overlap_risk');
  const len = [...btrim(notes ?? '')].length;
  if (len < 20 || len > 4000) raise('invalid_transfer_pair_notes');
  const kinds = new Set((await rows(db, "SELECT review_kind FROM content_reviewer_grants WHERE reviewer_id = ? AND review_kind IN ('medical', 'references', 'rights')", v)).map((r) => r.review_kind));
  if (kinds.size !== 3) raise('transfer_pair_validator_not_authorized');
  const { body } = await readCatalog(db);
  const q1 = catalogQuestion(body, questionVersion1); const q2 = catalogQuestion(body, questionVersion2);
  if (q1 === null || q2 === null) raise('unknown_transfer_pair_question_version');
  if (await sqlOr(ne(keyText(q1, 'status'), 'published'), ne(keyText(q2, 'status'), 'published'))) raise('transfer_pair_requires_published_questions');
  if (keyText(q1, 'questionId') !== null && keyText(q1, 'questionId') === keyText(q2, 'questionId')) raise('question_revision_is_not_transfer_item');
  if ((keyText(q1, 'authorId') !== null && keyText(q1, 'authorId') === v) || (keyText(q2, 'authorId') !== null && keyText(q2, 'authorId') === v)) raise('author_cannot_validate_transfer_pair');
  const c1 = primaryConcept(q1); const c2 = primaryConcept(q2);
  if (c1 === null || c2 === null || c1 !== c2) raise('transfer_pair_requires_same_primary_concept');
  const [a, b] = pgTextCompare(questionVersion1, questionVersion2) < 0 ? [q1, q2] : [q2, q1];
  const aV = keyText(a, 'questionVersionId'); const bV = keyText(b, 'questionVersionId');
  const aHash = await targetSha(db, body, aV, 'medical'); const bHash = await targetSha(db, body, bV, 'medical');
  let transfer = decision === 'validated' && constructAlignment === 'same_primary_construct' && ['moderate', 'high'].includes(surfaceNovelty) && ['comparable', 'bounded_difference'].includes(reasoningAlignment)
    && ['low', 'moderate'].includes(cueOverlapRisk);
  if (decision === 'validated' && !transfer) raise('validated_pair_fails_transfer_semantic_gate');
  let comparable = transfer && retentionProbeComparable === true && ['comparable', 'bounded_difference'].includes(difficultyComparability);
  if (retentionProbeComparable === true && !comparable) raise('retention_comparability_gate_failed');
  if (decision === 'rejected') { transfer = false; comparable = false; }
  const at = iso(now);
  const hash = await pgJsonbSha256(asJsonb({ contractId: 'study-transfer-pair-validation-v1', contractVersion: 1, primaryConceptId: c1,
    questionA: { questionId: keyText(a, 'questionId'), questionVersionId: aV, medicalSha256: aHash }, questionB: { questionId: keyText(b, 'questionId'), questionVersionId: bV, medicalSha256: bHash },
    decision, surfaceNovelty, constructAlignment, reasoningAlignment, difficultyComparability, cueOverlapRisk, transferEvidenceValid: transfer, retentionProbeComparable: comparable,
    validatorId: v, notes: btrim(notes), validatedAt: at }));
  const id = newId();
  try {
    await commit(db, [st(db, `INSERT INTO study_transfer_pair_validations (id, contract_version, primary_concept_id, question_a_id, question_a_version_id, question_a_medical_sha256, question_b_id, question_b_version_id,
      question_b_medical_sha256, decision, surface_novelty, construct_alignment, reasoning_alignment, difficulty_comparability, cue_overlap_risk, transfer_evidence_valid, retention_probe_comparable, validator_id, notes,
      validation_sha256, validated_at) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, c1, keyText(a, 'questionId'), aV, aHash, keyText(b, 'questionId'), bV, bHash, decision, surfaceNovelty,
    constructAlignment, reasoningAlignment, difficultyComparability, cueOverlapRisk, transfer ? 1 : 0, comparable ? 1 : 0, v, btrim(notes), hash, at)]);
  } catch (e) {
    const m = String(e?.message ?? e);
    if (m.includes('content_admin_required')) raise('content_admin_required');
    if (m.includes('UNIQUE')) raise('duplicate key value violates unique constraint "study_transfer_pair_validatio_question_a_version_id_questio_key"');
    raise('transfer_pair_validation_write_failed');
  }
  return [asRpc({ validation_id: id, validation_sha256: hash, validated_at: pgJsonTimestamp(new Date(at)), transfer_evidence_valid: transfer, retention_probe_comparable: comparable })];
}

// ---- record_retention_probe_activation_authorization_v1 ----------------------------------------------
export async function recordActivation(db, { authorizer, decision, pairValidationId, protocolSha256, maxTotalAssignments = null, maxAssignmentsPerLearnerPer7Days = null, authorizationValidUntil = null,
  rationale, attestationVersion, now = new Date(), newId = () => crypto.randomUUID() }) {
  const u = uuid(authorizer);
  if (!(await first(db, 'SELECT 1 AS x FROM content_admin_account WHERE singleton = 1 AND admin_user_id = ?', u))) raise('content_admin_required');
  if (notIn(decision, ['authorize', 'revoke']) === true) raise('invalid_retention_probe_activation_decision');
  if (ne(attestationVersion, 'retention-probe-activation-authorization-v1') === true) raise('retention_probe_activation_attestation_required');
  const len = [...btrim(rationale ?? '')].length;
  if (len < 20 || len > 4000) raise('invalid_retention_probe_activation_rationale');
  const p = await protocolRow(db);
  if (!p) raise('retention_probe_protocol_unavailable');
  if (ne(protocolSha256, p.protocol_sha256) === true) raise('retention_probe_protocol_changed');
  const pair = await first(db, 'SELECT * FROM study_transfer_pair_validations WHERE id = ? LIMIT 1', uuid(pairValidationId));
  if (!pair) raise('retention_probe_pair_validation_not_found');
  const { body } = await readCatalog(db);
  const a = catalogQuestion(body, pair.question_a_version_id); const b = catalogQuestion(body, pair.question_b_version_id);
  const optIn = (await optedIn(db)).length;
  const latest = await latestActivation(db, p);
  const until = authorizationValidUntil === null || authorizationValidUntil === undefined ? null : new Date(authorizationValidUntil);
  const t = now.getTime();
  if (decision === 'authorize') {
    if (await sqlOr(ne(pair.decision, 'validated'), pair.transfer_evidence_valid === 0, pair.retention_probe_comparable === 0, a === null, b === null, () => ne(keyText(a, 'status'), 'published'), () => ne(keyText(b, 'status'), 'published'),
      async () => ne(await targetSha(db, body, pair.question_a_version_id, 'medical'), pair.question_a_medical_sha256),
      async () => ne(await targetSha(db, body, pair.question_b_version_id, 'medical'), pair.question_b_medical_sha256))) raise('current_retention_comparable_pair_required');
    if (optIn < 1) raise('current_opted_in_learner_required');
    if (activeNow(latest, now)) raise('retention_probe_already_authorized');
    const assignment = key(doc(p.protocol_body), 'assignment');
    const protocolMax = pgInt(keyText(assignment, 'maxTotalAssignments')); const protocolPer7 = pgInt(keyText(assignment, 'maxProbeAssignmentsPerLearnerPer7Days'));
    if (await sqlOr(maxTotalAssignments === null, () => maxTotalAssignments < 1, () => (protocolMax === null ? null : maxTotalAssignments > protocolMax))) raise('retention_probe_assignment_cap_invalid');
    if (await sqlOr(maxAssignmentsPerLearnerPer7Days === null, () => maxAssignmentsPerLearnerPer7Days < 1, () => (protocolPer7 === null ? null : maxAssignmentsPerLearnerPer7Days > protocolPer7))) raise('retention_probe_per_learner_cap_invalid');
    if (until === null || until.getTime() <= t || until.getTime() > t + 56 * DAY) raise('retention_probe_authorization_window_invalid');
  } else {
    if (!latest || latest.decision !== 'authorize' || (latest.authorization_valid_until !== null && ms(latest.authorization_valid_until) <= t)) raise('no_active_retention_probe_authorization');
    if (latest.pair_validation_id !== pair.id) raise('retention_probe_authorization_pair_changed');
  }
  const auth = decision === 'authorize';
  const hash = await pgJsonbSha256(asJsonb({ contractVersion: 1, protocolId: p.protocol_id, protocolSha256: p.protocol_sha256, pairValidationId: pair.id, pairValidationSha256: pair.validation_sha256, decision,
    authorizerId: u, maxTotalAssignments: auth ? maxTotalAssignments : null, maxAssignmentsPerLearnerPer7Days: auth ? maxAssignmentsPerLearnerPer7Days : null,
    authorizationValidUntil: auth ? pgJsonTimestamp(until) : null, rationale: btrim(rationale), attestationVersion }));
  const row = { id: newId(), protocol_id: p.protocol_id, protocol_sha256: p.protocol_sha256, pair_validation_id: pair.id, pair_validation_sha256: pair.validation_sha256, decision, authorizer_id: u,
    max_total_assignments: auth ? maxTotalAssignments : null, max_assignments_per_learner_per_7_days: auth ? maxAssignmentsPerLearnerPer7Days : null, authorization_valid_until: auth ? iso(until) : null,
    rationale: btrim(rationale), attestation_version: attestationVersion, event_sha256: hash, recorded_at: iso(now) };
  try { await commit(db, [st(db, `INSERT INTO study_retention_probe_activation_events (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, ...Object.values(row))]); }
  catch { raise('retention_probe_activation_write_failed'); }
  return asRpc({ contractId: 'retention-probe-activation-authorization-receipt-v1', activationEventId: row.id, decision, protocolId: row.protocol_id, protocolSha256: row.protocol_sha256,
    pairValidationId: row.pair_validation_id, pairValidationSha256: row.pair_validation_sha256, maxTotalAssignments: row.max_total_assignments, maxAssignmentsPerLearnerPer7Days: row.max_assignments_per_learner_per_7_days,
    authorizationValidUntil: stampOf(row.authorization_valid_until), recordedAt: stampOf(row.recorded_at), eventSha256: hash, probeSchedulingEnabled: false, studyNowAuthority: false, masteryInferenceAuthority: false });
}

// ---- triage_learner_content_issue_reports ------------------------------------------------------------
const NO_ISSUE = ['canonical_content_current', 'report_not_reproducible', 'target_superseded'];
const CORRECTION = ['medical_correction_required', 'reference_update_required', 'rights_or_provenance_review_required', 'ambiguous_scope_requires_revision', 'other_correction_required'];
export async function triageReports(db, { reportIds, reviewer, reviewKind, decision, reasonCode, attestationVersion, attested, now = new Date(), newId = () => crypto.randomUUID() }) {
  const r = uuid(reviewer);
  if (r === null) raise('content_issue_triage_identity_required');
  if (notIn(reviewKind, ['medical', 'references', 'rights']) === true) raise('content_issue_triage_review_kind_invalid');
  if (notIn(decision, ['no_canonical_issue', 'correction_required']) === true) raise('content_issue_triage_decision_invalid');
  if (ne(attestationVersion, 'learner-content-issue-triage-attestation-v1') === true || attested !== true) raise('content_issue_triage_attestation_required');
  if (decision === 'no_canonical_issue' && notIn(reasonCode, NO_ISSUE) === true) raise('content_issue_triage_reason_mismatch');
  if (decision === 'correction_required' && notIn(reasonCode, CORRECTION) === true) raise('content_issue_triage_reason_mismatch');
  if (!(await first(db, 'SELECT 1 AS x FROM content_admin_account a JOIN content_reviewer_grants g ON g.reviewer_id = a.admin_user_id WHERE a.singleton = 1 AND a.admin_user_id = ? AND g.review_kind = ? AND (g.expires_at IS NULL OR g.expires_at > ?)',
    r, reviewKind, iso(now)))) raise('reviewer_not_authorized');
  const ids = (reportIds ?? []).map(uuid);
  if (ids.length < 1 || ids.length > 100) raise('content_issue_triage_batch_size_invalid');
  if (new Set(ids.filter((x) => x !== null)).size !== ids.length) raise('content_issue_triage_duplicate_report');
  return serialised(async () => {
    const reports = (await rows(db, `SELECT * FROM learner_content_issue_reports WHERE id IN (${ids.map(() => '?').join(', ')})`, ...ids));
    if (reports.length !== ids.length) raise('content_issue_triage_report_missing');
    if (reports.some((x) => x.learner_id === r)) raise('content_issue_triage_self_review_blocked');
    if (await first(db, `SELECT 1 AS x FROM learner_content_issue_triage_events WHERE report_id IN (${ids.map(() => '?').join(', ')}) LIMIT 1`, ...ids)) raise('content_issue_triage_already_recorded');
    const lead = reports.find((x) => x.id === ids[0]);
    if (reports.some((x) => x.target_type !== lead.target_type || x.target_id !== lead.target_id || x.target_sha256 !== lead.target_sha256)) raise('content_issue_triage_target_mismatch');
    const at = iso(now);
    const events = [...reports].sort((x, y) => (x.created_at < y.created_at ? -1 : x.created_at > y.created_at ? 1 : x.id < y.id ? -1 : 1))
      .map((x) => ({ triage_event_id: newId(), report_id: x.id, reviewer_id: r, review_kind: reviewKind, decision, reason_code: reasonCode, target_type: x.target_type, target_id: x.target_id, target_sha256: x.target_sha256, triaged_at: at }));
    await commit(db, events.map((e) => st(db, `INSERT INTO learner_content_issue_triage_events (${Object.keys(e).join(', ')}) VALUES (${Object.keys(e).map(() => '?').join(', ')})`, ...Object.values(e))));
    const receipts = [...events].sort((x, y) => (x.triage_event_id < y.triage_event_id ? -1 : 1))
      .map((e) => ({ triageEventId: e.triage_event_id, reportId: e.report_id, reviewKind: e.review_kind, decision: e.decision, reasonCode: e.reason_code, targetType: e.target_type, targetId: e.target_id,
        targetSha256: e.target_sha256, triagedAt: stampOf(e.triaged_at) }));
    return asRpc({ contractId: 'learner-content-issue-triage-receipt-v1', targetType: lead.target_type, targetId: lead.target_id, targetSha256: lead.target_sha256, reviewKind, decision, reasonCode,
      decisionCount: ids.length, triageEvents: receipts, canonicalMutation: false, publicationAuthority: false, learnerModelAuthority: false });
  });
}
