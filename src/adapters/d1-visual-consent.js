// Visual interaction evidence and retention-probe consent on D1 (step 20, ADR-174):
//   recordVisualInteraction    study_record_visual_interaction
//   retentionConsent           study_retention_probe_learner_consent_v1 (null: no protocol)
//   recordRetentionConsent     record_retention_probe_learner_consent_v1
// Same results and errors as Postgres (scripts/d1-visual-consent-parity-db-check.js). Where
// Postgres raises, these throw ConsentError/VisualError with the Postgres message. Checks that
// Postgres writes with `<>`/`not in` on values that can be NULL keep SQL's three-valued rule.
import { pgJsonbText } from '../domain/pg-jsonb.js';
import { studyInternals as h, asJsonb } from './d1-study.js';

const { isObj, txt, key, keyText, asRpc, doc, iso, st, first, jsonbEqual, pgTimestamptz, stampOf } = h;
export class StudyEvidenceError extends Error { constructor(code) { super(code); this.code = code; } }
const raise = (code) => { throw new StudyEvidenceError(code); };
const btrimLen = (s) => [...String(s).replace(/^ +| +$/g, '')].length;
function uuid(value) {
  if (value === null || value === undefined) return null;
  let t = String(value).trim();
  if (t.startsWith('{') && t.endsWith('}')) t = t.slice(1, -1);
  if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) raise('invalid input syntax for type uuid');
  const x = t.replace(/-/g, '').toLowerCase();
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
// jsonb_typeof of a value that may be missing (undefined = SQL NULL).
const typeOf = (v) => (v === undefined ? null : v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' && !isObj(v) ? 'number' : isObj(v) ? 'object' : typeof v);
const isNull = (v) => v === null; // = 'null'::jsonb
const notIn = (v, list) => (v === null ? null : !list.includes(v)); // three-valued
const anyTrue = (...xs) => xs.some((x) => x === true);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_KEYS = ['schemaVersion', 'eventName', 'eventId', 'learnerId', 'sessionId', 'attemptId', 'questionVersionId', 'conceptId', 'mediaAssetVersionId', 'taskType', 'occurredAt',
  'latencyMs', 'response', 'evaluation', 'helpUsed', 'interventionRef'];
const hasExactly = (o, keys) => isObj(o) && Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));

// ---- study_record_visual_interaction ------------------------------------------------------------
export async function recordVisualInteraction(db, { learner, event, now = new Date() }) {
  const l = uuid(learner); const ev = asJsonb(event) ?? null;
  if (l === null) raise('visual_interaction_learner_required');
  if (!hasExactly(ev, EVENT_KEYS)) raise('visual_interaction_event_invalid');
  if (anyTrue(notIn(keyText(ev, 'schemaVersion'), ['1']), notIn(keyText(ev, 'eventName'), ['media.interaction.completed'])) || keyText(ev, 'learnerId') !== l) raise('visual_interaction_identity_invalid');
  if (!UUID_RE.test(keyText(ev, 'eventId') ?? '') || !UUID_RE.test(keyText(ev, 'sessionId') ?? '')) raise('visual_interaction_uuid_invalid');
  const eventId = uuid(keyText(ev, 'eventId')); const sessionId = uuid(keyText(ev, 'sessionId'));
  const attemptId = keyText(ev, 'attemptId'); const qv = keyText(ev, 'questionVersionId'); const concept = keyText(ev, 'conceptId');
  const media = keyText(ev, 'mediaAssetVersionId'); const task = keyText(ev, 'taskType');
  if (attemptId === null || !(btrimLen(attemptId) >= 1 && btrimLen(attemptId) <= 240) || qv === null || !/^[a-zA-Z0-9:_@.\\-]{1,180}$/.test(qv)
    || concept === null || !/^[a-zA-Z0-9:_@.\\-]{1,160}$/.test(concept) || media === null || !/^[a-zA-Z0-9:_@.\\-]{1,220}$/.test(media)
    || notIn(task, ['detection', 'localization', 'description', 'interpretation', 'discrimination']) === true) raise('visual_interaction_reference_invalid');
  let occurred;
  try { occurred = pgTimestamptz(keyText(ev, 'occurredAt'), now); } catch { raise('visual_interaction_timestamp_invalid'); }
  const latency = keyText(ev, 'latencyMs');
  if (typeOf(key(ev, 'latencyMs')) !== 'number' || !/^[0-9]+$/.test(latency) || BigInt(latency) > 3600000n) raise('visual_interaction_latency_invalid');
  const ref = key(ev, 'interventionRef');
  if (typeOf(key(ev, 'helpUsed')) !== 'boolean' || (!isNull(ref) && (typeOf(ref) !== 'string' || !(btrimLen(ref) >= 1 && btrimLen(ref) <= 240)))) raise('visual_interaction_context_invalid');
  const response = key(ev, 'response'); const evaluation = key(ev, 'evaluation');
  if (!hasExactly(response, ['selectedConceptId', 'text', 'geometry']) || !hasExactly(evaluation, ['outcome', 'targetConceptId', 'localizationIoU', 'matchedAnnotationVersionId'])) raise('visual_interaction_payload_invalid');
  if (notIn(keyText(evaluation, 'outcome'), ['correct', 'incorrect', 'partial', 'unanswered']) === true || keyText(evaluation, 'targetConceptId') !== concept) raise('visual_interaction_evaluation_invalid');
  const iou = key(evaluation, 'localizationIoU');
  if (task === 'localization') {
    if (isNull(response.geometry) || typeOf(response.geometry) !== 'object') raise('visual_localization_geometry_required');
  } else if (!isNull(iou)) raise('visual_localization_iou_task_mismatch');
  if (!isNull(iou)) {
    if (typeOf(iou) !== 'number') raise('visual_localization_iou_invalid');
    const n = Number(txt(iou));
    if (n < 0 || n > 1) raise('visual_localization_iou_invalid');
    if (isNull(evaluation.matchedAnnotationVersionId)) raise('visual_localization_annotation_required');
  }
  if (!isNull(evaluation.matchedAnnotationVersionId)) {
    const ann = keyText(evaluation, 'matchedAnnotationVersionId');
    if (!(await first(db, 'SELECT 1 AS x FROM content_media_annotations WHERE annotation_version_id = ? AND media_asset_version_id = ? AND concept_id = ?', ann, media, concept))) raise('visual_interaction_annotation_mismatch');
  }
  const session = await first(db, 'SELECT question_version_ids FROM study_sessions WHERE id = ? AND learner_id = ?', sessionId, l);
  if (!session || !(doc(session.question_version_ids) ?? []).some((x) => x === qv)) return asRpc({ error: 'visual_session_question_mismatch' });
  if (!(await first(db, "SELECT 1 AS x FROM content_question_media_links WHERE question_version_id = ? AND media_asset_version_id = ? AND role = 'prompt'", qv, media))) return asRpc({ error: 'visual_question_media_mismatch' });
  const receipt = (r) => asRpc({ contractId: 'study-visual-interaction-receipt-v1', eventId: r.id, questionVersionId: r.question_version_id, conceptId: r.concept_id,
    mediaAssetVersionId: r.media_asset_version_id, taskType: r.task_type, recordedAt: stampOf(r.recorded_at) });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const existing = await first(db, 'SELECT * FROM study_visual_interaction_events WHERE id = ?', eventId);
    if (existing) {
      if (existing.learner_id !== l || !jsonbEqual(doc(existing.event), ev)) return asRpc({ error: 'conflicting_visual_interaction_retry' });
      return receipt(existing);
    }
    const r = { id: eventId, learner_id: l, session_id: sessionId, interaction_attempt_id: attemptId, question_version_id: qv, concept_id: concept, media_asset_version_id: media,
      task_type: task, occurred_at: occurred === null ? null : iso(occurred), event: pgJsonbText(ev), recorded_at: iso(now) };
    try { await st(db, `INSERT INTO study_visual_interaction_events (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map(() => '?').join(', ')})`, ...Object.values(r)).run(); return receipt(r); }
    catch (e) { if (!String(e?.message).includes('UNIQUE constraint failed')) raise('write_failed'); } // lost the race: re-read
  }
  return raise('write_failed');
}

// ---- retention-probe consent ---------------------------------------------------------------------
const PROTOCOL = 'retention-probe-feasibility-v1';
const protocolRow = (db) => first(db, "SELECT * FROM study_retention_probe_protocols WHERE protocol_id = ? AND status = 'preregistered' LIMIT 1", PROTOCOL);
const latestDecision = (db, learner, p) => first(db, 'SELECT * FROM study_retention_probe_consent_events WHERE learner_id = ? AND protocol_id = ? AND protocol_sha256 = ? ORDER BY recorded_at DESC, id DESC LIMIT 1', learner, p.protocol_id, p.protocol_sha256);
const bodyKey = (body, a, b) => { const v = key(key(body, a), b); return v === undefined ? null : v; };
export async function retentionConsent(db, { learner }) {
  const l = uuid(learner);
  const p = await protocolRow(db);
  if (!p) return null;
  const body = doc(p.protocol_body); const latest = await latestDecision(db, l, p);
  return asRpc({ contractId: 'retention-probe-learner-consent-v1',
    protocol: { protocolId: p.protocol_id, protocolVersion: p.protocol_version, protocolSha256: p.protocol_sha256, preregisteredAt: stampOf(p.preregistered_at),
      targetDays: bodyKey(body, 'primaryHorizon', 'targetDays'), windowStartDays: bodyKey(body, 'primaryHorizon', 'windowStartDays'), windowEndDays: bodyKey(body, 'primaryHorizon', 'windowEndDays'),
      maxProbeAssignmentsPerLearnerPer7Days: bodyKey(body, 'assignment', 'maxProbeAssignmentsPerLearnerPer7Days'), maxTotalAssignments: bodyKey(body, 'assignment', 'maxTotalAssignments'),
      mayDisplaceDueOrMistakeRepairWork: bodyKey(body, 'assignment', 'mayDisplaceDueOrMistakeRepairWork') },
    decision: latest ? latest.decision : 'not_decided', optedIn: latest ? latest.decision === 'opt_in' : false, lastDecisionAt: latest ? stampOf(latest.recorded_at) : null,
    consentEventId: latest ? latest.id : null, activationAuthority: false, probeSchedulingEnabled: false, masteryInferenceAuthority: false });
}
export async function recordRetentionConsent(db, { learner, decision, protocolSha256, attestationVersion, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner);
  if (notIn(decision, ['opt_in', 'withdraw']) === true) raise('invalid_retention_probe_consent_decision');
  if (attestationVersion !== null && attestationVersion !== undefined && attestationVersion !== 'retention-probe-learner-consent-v1') raise('invalid_retention_probe_consent_attestation');
  const p = await protocolRow(db);
  if (!p) raise('retention_probe_protocol_unavailable');
  if (protocolSha256 !== null && protocolSha256 !== undefined && protocolSha256 !== p.protocol_sha256) raise('retention_probe_protocol_changed');
  const latest = await latestDecision(db, l, p);
  let row = latest;
  if (!(latest && latest.decision === decision)) {
    row = { id: newId(), learner_id: l, protocol_id: p.protocol_id, protocol_sha256: p.protocol_sha256, decision, attestation_version: attestationVersion, recorded_at: iso(now) };
    try { await st(db, `INSERT INTO study_retention_probe_consent_events (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, ...Object.values(row)).run(); }
    catch { raise('write_failed'); }
  }
  return asRpc({ contractId: 'retention-probe-learner-consent-receipt-v1', consentEventId: row.id, protocolId: p.protocol_id, protocolVersion: p.protocol_version, protocolSha256: p.protocol_sha256,
    decision: row.decision, optedIn: row.decision === 'opt_in', recordedAt: stampOf(row.recorded_at), activationAuthority: false, probeSchedulingEnabled: false, masteryInferenceAuthority: false });
}
