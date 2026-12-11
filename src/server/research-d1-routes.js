// review-api's research and learner-report routes on the content Worker (step 20, ADR-176):
//   GET  /transfer-pairs                  pair queue + retention research gate
//   POST /transfer-pairs/validate         record a human pair validation
//   POST /retention-probe/authorization   authorize or revoke retention probes
//   GET  /learner-reports                 open learner content reports, grouped by target
//   POST /learner-reports/triage          triage a batch of reports
// Same checks, codes and bodies as the review-api edge function. The Worker's Admin gate runs first,
// which covers review-api's requireAdmin; grants are checked per route as review-api does.
// Data from D1 through src/adapters/d1-retention-research.js.
import { readCatalog } from '../adapters/d1-catalog.js';
import { restRow } from '../adapters/d1-owner.js';
import { hasActiveReviewerGrant, REVIEW_KINDS } from '../adapters/d1-content-access.js';
import { contentReadiness, activationReadiness, feasibilityReport, recordPairValidation, recordActivation, triageReports, ResearchError } from '../adapters/d1-retention-research.js';

class RouteError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const bad = (status, code) => { throw new RouteError(status, code); };
export { RouteError as ResearchRouteError };
const UUID_V = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const uuidValue = (value, code) => { if (typeof value !== 'string' || !UUID_V.test(value)) bad(400, code); return value; };
const identifier = (value) => { if (typeof value !== 'string' || !/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(value)) bad(400, 'invalid_identifier'); return value; };
const boundedInteger = (value, min, max, code) => { if (!Number.isSafeInteger(value) || value < min || value > max) bad(400, code); return value; };
const exactFields = (value, required) => { if (required.some((k) => !(k in value)) || Object.keys(value).some((k) => !required.includes(k))) bad(400, 'invalid_fields'); };
const noQuery = (request) => { if (new URL(request.url).search) bad(400, 'query_not_supported'); };
async function jsonBody(request, maxBytes) {
  if (Number(request.headers.get('content-length') || 0) > maxBytes) bad(413, 'body_too_large');
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) bad(415, 'json_required');
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) bad(413, 'body_too_large');
  let value; try { value = JSON.parse(text || '{}'); } catch { bad(400, 'invalid_json'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) bad(400, 'invalid_json');
  return value;
}
const errorCode = (e) => { if (e instanceof ResearchError) return e.code; throw e; };

// review-api's candidate pairs and next action over the activation readiness.
function transferPairQueue(body, readiness, activation, feasibility, validations) {
  const questions = Array.isArray(body?.questions) ? body.questions : [];
  const sources = Array.isArray(body?.sources) ? body.sources : [];
  const sourceById = new Map(sources.map((s) => [String(s?.sourceId ?? ''), s]));
  const byVersion = new Map(questions.map((q) => [String(q?.questionVersionId ?? ''), q]));
  const reviewPacket = (q) => {
    const sourceIds = Array.isArray(q?.sourceIds) ? q.sourceIds.map((v) => String(v)) : [];
    return { sourceIds, sources: sourceIds.map((sourceId) => { const s = sourceById.get(sourceId);
      return { sourceId, title: String(s?.title ?? ''), version: String(s?.version ?? ''), url: String(s?.url ?? ''), rightsStatus: String(s?.rights?.status ?? '') }; }),
    provenance: q?.provenance ?? null, changeReason: String(q?.changeReason ?? ''), publishedAt: String(q?.publishedAt ?? ''),
    reviewSummary: Array.isArray(q?.reviews) ? q.reviews.map((r) => ({ kind: String(r?.kind ?? ''), decision: String(r?.decision ?? '') })) : [] };
  };
  const validationByPair = new Map();
  for (const row of validations) validationByPair.set([String(row.question_a_version_id), String(row.question_b_version_id)].sort().join('|'), row);
  const side = (q) => ({ questionId: String(q.questionId ?? ''), questionVersionId: String(q.questionVersionId ?? ''), stem: String(q.stem ?? ''), options: Array.isArray(q.options) ? q.options : [],
    answerOptionId: String(q.answerOptionId ?? ''), explanation: String(q.explanation ?? ''), reviewPacket: reviewPacket(q) });
  const candidates = [];
  for (const concept of Array.isArray(readiness?.concepts) ? readiness.concepts : []) {
    const published = Array.isArray(concept?.publishedItems) ? concept.publishedItems : [];
    for (let i = 0; i < published.length; i += 1) for (let j = i + 1; j < published.length; j += 1) {
      const aV = String(published[i]?.questionVersionId ?? ''); const bV = String(published[j]?.questionVersionId ?? '');
      if (!aV || !bV) continue;
      const ids = [aV, bV].sort(); const a = byVersion.get(ids[0]); const b = byVersion.get(ids[1]);
      if (!a || !b || a?.questionId === b?.questionId) continue;
      candidates.push({ primaryConceptId: String(concept?.conceptId ?? ''), questionA: side(a), questionB: side(b), validation: validationByPair.get(ids.join('|')) ?? null });
    }
  }
  const pending = candidates.filter((p) => !p.validation).length;
  const state = activation?.readiness ?? {};
  const validatedAvailable = state?.validatedPairMetadataAvailable === true;
  const auth = activation?.activationAuthorizationReadiness ?? {}; const authState = auth?.readiness ?? {}; const scheduler = activation?.schedulerReadiness ?? {};
  const optIn = Number(auth?.activeOptedInLearners ?? 0);
  const nextAction = authState?.canRevoke === true
    ? { kind: 'retention-probe-scheduler-kernel-ready', priority: 'blocked', pendingCount: Number(scheduler?.eligibleCandidateCount ?? 0), automaticExecutionEnabled: scheduler?.automaticExecutionEnabled === true,
      learnerDeliveryEnabled: scheduler?.learnerDeliveryEnabled === true }
    : !validatedAvailable && pending > 0 ? { kind: 'human-transfer-pair-validation', priority: 'blocking', pendingCount: pending }
      : optIn < 1 ? { kind: 'awaiting-current-learner-opt-in', priority: 'blocking', pendingCount: 1 }
        : authState?.canAuthorize === true ? { kind: 'retention-probe-activation-authorization', priority: 'blocking', pendingCount: 1 }
          : { kind: 'none', priority: 'none', pendingCount: 0 };
  return { contractId: 'admin-transfer-pair-queue-v2', pairs: candidates,
    researchGate: { contractId: 'admin-retention-research-gate-v1', pendingHumanPairReviews: pending, activationReadiness: activation, schedulerReadiness: scheduler, feasibilityReport: feasibility, nextAction,
      activationControlAvailable: authState?.canAuthorize === true || authState?.canRevoke === true, activationAuthority: activation?.activationAuthority === true, probeSchedulingEnabled: false },
    activationAuthority: false, probeSchedulingEnabled: false };
}

const NO_ISSUE = new Set(['canonical_content_current', 'report_not_reproducible', 'target_superseded']);
const CORRECTION = new Set(['medical_correction_required', 'reference_update_required', 'rights_or_provenance_review_required', 'ambiguous_scope_requires_revision', 'other_correction_required']);

export async function researchRoutes(request, path, deps, auth, now, respond) {
  const db = deps.db;
  const reviewerId = auth.userId;
  const grants = async () => (await Promise.all(REVIEW_KINDS.map((k) => hasActiveReviewerGrant(db, reviewerId, k, now)))).some(Boolean);
  const catalog = async () => { try { return await readCatalog(db); } catch { return bad(500, 'review_catalog_unavailable'); } };

  if (request.method === 'GET' && path === '/transfer-pairs') {
    noQuery(request);
    const { body } = await catalog();
    const readiness = contentReadiness(body);
    let activation; try { activation = await activationReadiness(db, now); } catch { bad(500, 'retention_probe_activation_readiness_unavailable'); }
    let feasibility; try { feasibility = await feasibilityReport(db, now); } catch { bad(500, 'retention_probe_feasibility_report_unavailable'); }
    const validations = (await db.prepare(`SELECT id, primary_concept_id, question_a_version_id, question_b_version_id, decision, surface_novelty, construct_alignment, reasoning_alignment, difficulty_comparability,
      cue_overlap_risk, transfer_evidence_valid, retention_probe_comparable, validation_sha256, validated_at FROM study_transfer_pair_validations ORDER BY validated_at`).all()).results
      .map((r) => restRow(r, { ts: ['validated_at'], bool: ['transfer_evidence_valid', 'retention_probe_comparable'] }));
    return respond(200, transferPairQueue(body, readiness, activation, feasibility, validations));
  }

  if (request.method === 'POST' && path === '/transfer-pairs/validate') {
    const input = await jsonBody(request, 12288);
    exactFields(input, ['questionVersionA', 'questionVersionB', 'decision', 'surfaceNovelty', 'constructAlignment', 'reasoningAlignment', 'difficultyComparability', 'cueOverlapRisk', 'retentionProbeComparable', 'notes', 'attestationVersion', 'attested']);
    const a = identifier(input.questionVersionA); const b = identifier(input.questionVersionB);
    const decision = String(input.decision ?? ''); const surfaceNovelty = String(input.surfaceNovelty ?? ''); const constructAlignment = String(input.constructAlignment ?? '');
    const reasoningAlignment = String(input.reasoningAlignment ?? ''); const difficultyComparability = String(input.difficultyComparability ?? ''); const cueOverlapRisk = String(input.cueOverlapRisk ?? '');
    const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
    if (a === b) bad(400, 'distinct_question_versions_required');
    if (!['validated', 'rejected'].includes(decision)) bad(400, 'invalid_transfer_pair_decision');
    if (!['low', 'moderate', 'high'].includes(surfaceNovelty)) bad(400, 'invalid_surface_novelty');
    if (!['same_primary_construct', 'related_construct', 'mismatch'].includes(constructAlignment)) bad(400, 'invalid_construct_alignment');
    if (!['comparable', 'bounded_difference', 'materially_different'].includes(reasoningAlignment)) bad(400, 'invalid_reasoning_alignment');
    if (!['comparable', 'bounded_difference', 'unknown', 'materially_different'].includes(difficultyComparability)) bad(400, 'invalid_difficulty_comparability');
    if (!['low', 'moderate', 'high'].includes(cueOverlapRisk)) bad(400, 'invalid_cue_overlap_risk');
    if (typeof input.retentionProbeComparable !== 'boolean') bad(400, 'invalid_retention_probe_comparable');
    if (notes.length < 20 || notes.length > 4000) bad(400, 'invalid_transfer_pair_notes');
    if (String(input.attestationVersion ?? '') !== 'transfer-pair-human-validation-v1' || input.attested !== true) bad(400, 'transfer_pair_attestation_required');
    let data;
    try {
      data = await recordPairValidation(db, { questionVersion1: a, questionVersion2: b, validator: reviewerId, decision, surfaceNovelty, constructAlignment, reasoningAlignment, difficultyComparability, cueOverlapRisk,
        retentionProbeComparable: input.retentionProbeComparable, notes, now });
    } catch (e) {
      const m = errorCode(e);
      if (m.includes('content_admin_required') || m.includes('transfer_pair_validator_not_authorized')) bad(403, 'content_admin_required');
      if (m.includes('duplicate key value violates unique constraint')) bad(409, 'transfer_pair_already_validated');
      if (m.includes('unknown_transfer_pair_question_version')) bad(404, 'transfer_pair_question_not_found');
      if (m.includes('transfer_pair_requires_published_questions')) bad(409, 'transfer_pair_not_published');
      if (m.includes('validated_pair_fails_transfer_semantic_gate') || m.includes('retention_comparability_gate_failed')) bad(409, 'transfer_pair_validation_gate_failed');
      bad(400, 'transfer_pair_validation_failed');
    }
    return respond(200, { contractId: 'admin-transfer-pair-validation-receipt-v1', receipt: Array.isArray(data) ? data[0] : data, activationAuthority: false, probeSchedulingEnabled: false });
  }

  if (request.method === 'POST' && path === '/retention-probe/authorization') {
    noQuery(request);
    const input = await jsonBody(request, 12288);
    exactFields(input, ['decision', 'pairValidationId', 'protocolSha256', 'maxTotalAssignments', 'maxAssignmentsPerLearnerPer7Days', 'authorizationValidUntil', 'rationale', 'attestationVersion', 'attested']);
    const decision = String(input.decision ?? '');
    if (!['authorize', 'revoke'].includes(decision)) bad(400, 'invalid_retention_probe_activation_decision');
    const pairValidationId = uuidValue(input.pairValidationId, 'invalid_pair_validation_id');
    const protocolSha256 = String(input.protocolSha256 ?? '');
    if (!/^[0-9a-f]{64}$/.test(protocolSha256)) bad(400, 'invalid_protocol_sha256');
    const rationale = typeof input.rationale === 'string' ? input.rationale.trim() : '';
    if (rationale.length < 20 || rationale.length > 4000) bad(400, 'invalid_retention_probe_activation_rationale');
    if (input.attestationVersion !== 'retention-probe-activation-authorization-v1' || input.attested !== true) bad(400, 'retention_probe_activation_attestation_required');
    let maxTotal = null; let maxPer = null; let until = null;
    if (decision === 'authorize') {
      maxTotal = boundedInteger(input.maxTotalAssignments, 1, 20, 'retention_probe_assignment_cap_invalid');
      maxPer = boundedInteger(input.maxAssignmentsPerLearnerPer7Days, 1, 1, 'retention_probe_per_learner_cap_invalid');
      if (typeof input.authorizationValidUntil !== 'string' || !Number.isFinite(Date.parse(input.authorizationValidUntil))) bad(400, 'retention_probe_authorization_window_invalid');
      until = new Date(input.authorizationValidUntil).toISOString();
    } else if (input.maxTotalAssignments !== null || input.maxAssignmentsPerLearnerPer7Days !== null || input.authorizationValidUntil !== null) bad(400, 'retention_probe_revoke_scope_invalid');
    try {
      return respond(200, await recordActivation(db, { authorizer: reviewerId, decision, pairValidationId, protocolSha256, maxTotalAssignments: maxTotal, maxAssignmentsPerLearnerPer7Days: maxPer,
        authorizationValidUntil: until, rationale, attestationVersion: String(input.attestationVersion), now }));
    } catch (e) {
      const m = errorCode(e);
      if (m.includes('content_admin_required')) bad(403, 'content_admin_required');
      for (const c of ['current_retention_comparable_pair_required', 'current_opted_in_learner_required', 'retention_probe_already_authorized', 'no_active_retention_probe_authorization', 'retention_probe_protocol_changed',
        'retention_probe_authorization_pair_changed']) if (m.includes(c)) bad(409, c);
      if (m.includes('retention_probe_') || m.includes('invalid_retention_probe_')) bad(400, m.match(/(?:invalid_)?retention_probe[a-z_]*/)?.[0] || 'retention_probe_activation_failed');
      return bad(500, 'retention_probe_activation_write_failed');
    }
  }

  if (request.method === 'GET' && path === '/learner-reports') {
    noQuery(request);
    if (!(await grants())) bad(403, 'reviewer_not_authorized');
    const reports = (await db.prepare('SELECT id, learner_id, concept_id, target_type, target_id, target_sha256, report_kind, details, suggested_correction, created_at, contract_id FROM learner_content_issue_reports ORDER BY created_at, id').all()).results
      .map((r) => restRow(r, { ts: ['created_at'] }));
    const triaged = new Set((await db.prepare('SELECT report_id FROM learner_content_issue_triage_events').all()).results.map((r) => String(r.report_id)));
    const cat = await catalog();
    const open = reports.filter((r) => !triaged.has(String(r.id)) && String(r.learner_id) !== reviewerId);
    const noteIds = [...new Set(open.filter((r) => r.target_type === 'canonical_note').map((r) => String(r.target_id)))];
    const notes = noteIds.length ? (await db.prepare(`SELECT id, concept_id, version, title, body_markdown, source_ids, content_sha256, status, published_at FROM neural_canonical_note_versions WHERE id IN (${noteIds.map(() => '?').join(', ')})`).bind(...noteIds).all()).results
      .map((r) => restRow(r, { ts: ['published_at'], json: ['source_ids'] })) : [];
    const questions = Array.isArray(cat.body?.questions) ? cat.body.questions : []; const sources = Array.isArray(cat.body?.sources) ? cat.body.sources : [];
    const notesById = new Map(notes.map((n) => [String(n.id), n]));
    const groups = new Map();
    for (const row of open) {
      const k = [row.target_type, row.target_id, row.target_sha256].join('|');
      let group = groups.get(k);
      if (!group) {
        let targetState = 'unavailable'; let target = null; let targetSources = [];
        if (row.target_type === 'question_version') {
          const question = questions.find((x) => x?.questionVersionId === row.target_id) ?? null;
          if (question) { targetState = ['published', 'admin_preview'].includes(question.status) ? 'current' : 'superseded'; targetSources = sources.filter((s) => Array.isArray(question.sourceIds) && question.sourceIds.includes(s?.sourceId)); }
          target = { question };
        } else {
          const note = notesById.get(String(row.target_id)) ?? null;
          if (note) { targetState = note.status === 'published' ? 'current' : 'superseded'; targetSources = sources.filter((s) => Array.isArray(note.source_ids) && note.source_ids.includes(s?.sourceId)); }
          target = note ? { note: { noteVersionId: note.id, conceptId: note.concept_id, version: note.version, title: note.title, bodyMarkdown: note.body_markdown, sourceIds: note.source_ids,
            contentSha256: note.content_sha256, status: note.status, publishedAt: note.published_at } } : { note: null };
        }
        group = { targetType: row.target_type, targetId: row.target_id, targetSha256: row.target_sha256, conceptId: row.concept_id, targetState, target, sources: targetSources, reports: [] };
        groups.set(k, group);
      }
      group.reports.push({ reportId: row.id, reportKind: row.report_kind, details: row.details, suggestedCorrection: row.suggested_correction, createdAt: row.created_at });
    }
    const grouped = [...groups.values()].map((g) => ({ ...g, reportCount: g.reports.length, oldestReportAt: g.reports[0]?.createdAt ?? null }))
      .sort((a, b) => b.reportCount - a.reportCount || String(a.oldestReportAt || '').localeCompare(String(b.oldestReportAt || '')) || String(a.targetId).localeCompare(String(b.targetId)));
    return respond(200, { contractId: 'learner-content-issue-triage-queue-v1', catalogVersion: cat.version, reportCount: grouped.reduce((s, g) => s + g.reportCount, 0), groupCount: grouped.length, groups: grouped,
      learnerIdentityExposed: false, canonicalMutationAuthority: false });
  }

  if (request.method === 'POST' && path === '/learner-reports/triage') {
    noQuery(request);
    const input = await jsonBody(request, 32768);
    exactFields(input, ['reportIds', 'reviewKind', 'decision', 'reasonCode', 'attestationVersion', 'attested']);
    if (!Array.isArray(input.reportIds) || input.reportIds.length < 1 || input.reportIds.length > 100) bad(400, 'content_issue_triage_batch_size_invalid');
    const reportIds = input.reportIds.map((v) => uuidValue(v, 'content_issue_triage_report_invalid'));
    if (new Set(reportIds).size !== reportIds.length) bad(400, 'content_issue_triage_duplicate_report');
    if (!REVIEW_KINDS.includes(String(input.reviewKind))) bad(400, 'invalid_review_kind');
    const kind = String(input.reviewKind);
    const decision = String(input.decision || '');
    if (!['no_canonical_issue', 'correction_required'].includes(decision)) bad(400, 'content_issue_triage_decision_invalid');
    const reasonCode = String(input.reasonCode || '');
    if (decision === 'no_canonical_issue' && !NO_ISSUE.has(reasonCode)) bad(400, 'content_issue_triage_reason_mismatch');
    if (decision === 'correction_required' && !CORRECTION.has(reasonCode)) bad(400, 'content_issue_triage_reason_mismatch');
    if (input.attestationVersion !== 'learner-content-issue-triage-attestation-v1' || input.attested !== true) bad(400, 'content_issue_triage_attestation_required');
    if (!(await hasActiveReviewerGrant(db, reviewerId, kind, now))) bad(403, 'reviewer_not_authorized');
    let data;
    try { data = await triageReports(db, { reportIds, reviewer: reviewerId, reviewKind: kind, decision, reasonCode, attestationVersion: String(input.attestationVersion), attested: true, now }); }
    catch (e) {
      const m = errorCode(e);
      if (m.includes('reviewer_not_authorized') || m.includes('content_issue_triage_self_review_blocked')) bad(403, m.includes('self_review') ? 'content_issue_triage_self_review_blocked' : 'reviewer_not_authorized');
      if (m.includes('content_issue_triage_already_recorded')) bad(409, 'content_issue_triage_already_recorded');
      const c = m.match(/content_issue_triage_[a-z_]+/)?.[0];
      if (c) bad(400, c);
      bad(500, 'content_issue_triage_write_failed');
    }
    if (data?.contractId !== 'learner-content-issue-triage-receipt-v1' || data?.decisionCount !== reportIds.length || data?.canonicalMutation !== false || data?.publicationAuthority !== false
      || data?.learnerModelAuthority !== false || !Array.isArray(data?.triageEvents) || data.triageEvents.length !== reportIds.length) bad(500, 'content_issue_triage_write_failed');
    return respond(200, data);
  }
  return null;
}
