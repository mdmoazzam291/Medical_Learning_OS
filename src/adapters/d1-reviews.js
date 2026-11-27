// Recording reviews on D1 (ADR-161, restructured in ADR-164). Ports of
// record_content_review and record_neural_note_review, and of the functions that
// call them many times in one transaction (record_full_question_review_bundle,
// record_structured_review_batch, record_content_review_batch_with_measurement).
// Reads happen once per request (D1 allows 50 queries per request on the free plan),
// each review is planned in memory in the Postgres order with the same messages and
// fingerprints, and the whole request is written as one D1 batch.
import { hasActiveReviewerGrant } from './d1-content-access.js';
import { readCatalog } from './d1-catalog.js';
import { parsePgJson } from '../domain/pg-jsonb.js';
import { REVIEW_KINDS, mediaReviewTarget, questionReviewSha256, noteReviewSha256, rightsUnresolved, pgTextCompare, QUESTION_RIGHTS_OK, NOTE_RIGHTS_OK } from '../domain/review-targets.js';

export class ReviewError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = (code) => { throw new ReviewError(code); };
async function rows(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results; }
const btrim = (s) => String(s ?? '').replace(/^ +| +$/g, '');
const charLen = (s) => [...btrim(s)].length;

function validate(kind, decision, notes) {
  if (!REVIEW_KINDS.includes(kind)) fail('invalid_review_kind');
  if (!['approved', 'rejected'].includes(decision)) fail('invalid_review_decision');
  if (charLen(notes) < 1 || charLen(notes) > 4000) fail('invalid_review_notes');
  return btrim(notes); // Postgres btrim: spaces only
}

// Media rows for several questions in two queries.
export async function loadMediaLinksFor(db, questionVersionIds) {
  const links = await rows(db, `SELECT l.question_version_id, l.media_asset_version_id, l.role, l.display_order, l.blind_first_look, l.annotation_version_ids,
      a.modality, a.mime_type, a.content_sha256, a.width, a.height, a.diagnosis_evidence, a.source,
      v.question_version_id AS v_qv, v.schema_version AS v_schema_version, v.task_type AS v_task_type, v.media_asset_version_id AS v_media
    FROM content_question_media_links l
    JOIN content_media_assets a ON a.media_asset_version_id = l.media_asset_version_id
    LEFT JOIN content_visual_interaction_profiles v ON v.question_version_id = l.question_version_id AND v.media_asset_version_id = l.media_asset_version_id
    WHERE l.question_version_id IN (SELECT value FROM json_each(?))`, JSON.stringify(questionVersionIds));
  const annIds = [...new Set(links.flatMap((l) => JSON.parse(l.annotation_version_ids)))];
  const anns = annIds.length ? await rows(db, 'SELECT annotation_version_id, author_id, kind, geometry, label, concept_id FROM content_media_annotations WHERE annotation_version_id IN (SELECT value FROM json_each(?))', JSON.stringify(annIds)) : [];
  const annotations = anns.map((a) => ({ ...a, geometry: parsePgJson(a.geometry) }));
  const out = new Map(questionVersionIds.map((id) => [id, []]));
  for (const l of links) {
    out.get(l.question_version_id)?.push({
      link: { media_asset_version_id: l.media_asset_version_id, role: l.role, display_order: l.display_order, blind_first_look: l.blind_first_look === 1, annotation_version_ids: JSON.parse(l.annotation_version_ids) },
      asset: { media_asset_version_id: l.media_asset_version_id, modality: l.modality, mime_type: l.mime_type, content_sha256: l.content_sha256, width: l.width, height: l.height, diagnosis_evidence: l.diagnosis_evidence, source: parsePgJson(l.source) },
      visual: l.v_qv == null ? null : { schema_version: l.v_schema_version, task_type: l.v_task_type, media_asset_version_id: l.v_media },
      annotations,
    });
  }
  return out;
}
export async function loadMediaLinks(db, questionVersionId) {
  return (await loadMediaLinksFor(db, [questionVersionId])).get(questionVersionId);
}

// Everything the reviews of one request read, in a handful of queries.
export async function loadReviewContext(db, { reviewer, questionVersionIds = [], noteIds = [], now = new Date() }) {
  const grants = new Set();
  for (const k of REVIEW_KINDS) if (await hasActiveReviewerGrant(db, reviewer, k, now)) grants.add(k);
  const catalog = await readCatalog(db);
  const qEvents = questionVersionIds.length ? await rows(db, "SELECT question_version_id, review_kind, decision FROM content_review_events WHERE target_type = 'question_version' AND question_version_id IN (SELECT value FROM json_each(?))", JSON.stringify(questionVersionIds)) : [];
  const nEvents = noteIds.length ? await rows(db, "SELECT target_id, review_kind, decision FROM content_review_events WHERE target_type = 'neural_note_version' AND target_id IN (SELECT value FROM json_each(?))", JSON.stringify(noteIds)) : [];
  const notes = noteIds.length ? (await rows(db, 'SELECT * FROM neural_canonical_note_versions WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(noteIds))).map((n) => ({ ...n, source_ids: parsePgJson(n.source_ids), provenance: parsePgJson(n.provenance) })) : [];
  return {
    reviewer, grants, at: now.toISOString(), catalogVersion: catalog.version, body: catalog.body,
    rightsEvents: await rows(db, 'SELECT source_id, source_fingerprint_sha256 FROM source_rights_events'),
    media: questionVersionIds.length ? await loadMediaLinksFor(db, questionVersionIds) : new Map(),
    qEvents, nEvents, noteIds, noteEventsLoaded: nEvents.length, notes: new Map(notes.map((n) => [n.id, n])),
    statements: [], catalogBumps: 0,
  };
}

// One record_content_review against the in-memory context. Returns its receipt.
export async function planQuestionReview(ctx, { questionVersionId, reviewKind, decision, notes, newId }) {
  const trimmed = validate(reviewKind, decision, notes);
  if (!ctx.grants.has(reviewKind)) fail('reviewer_not_authorized');
  const question = ctx.body.questions.find((q) => q.questionVersionId === questionVersionId);
  if (!question) fail('unknown_question_version');
  if (question.status !== 'in_review') fail('question_not_in_review');
  if (question.authorId === ctx.reviewer) fail('author_cannot_self_review');
  if (ctx.qEvents.some((e) => e.question_version_id === questionVersionId && e.decision === 'rejected')) fail('question_review_rejected');
  if (reviewKind === 'rights' && decision === 'approved' && await rightsUnresolved(ctx.body.sources, question.sourceIds, ctx.rightsEvents, QUESTION_RIGHTS_OK)) fail('rights_not_resolved');
  const media = mediaReviewTarget(ctx.media.get(questionVersionId) ?? [], reviewKind);
  let hash;
  try { hash = await questionReviewSha256(question, ctx.body.sources, media, reviewKind); } catch (e) { fail(e.message); }
  // The unique (question_version_id, review_kind) key raised this inside the insert in Postgres.
  if (ctx.qEvents.some((e) => e.question_version_id === questionVersionId && e.review_kind === reviewKind)) fail('review_already_recorded');
  const id = newId();
  ctx.qEvents.push({ question_version_id: questionVersionId, review_kind: reviewKind, decision });
  question.reviews.push({ kind: reviewKind, reviewerId: ctx.reviewer, reviewedAt: ctx.at, decision, notes: trimmed });
  const mine = ctx.qEvents.filter((e) => e.question_version_id === questionVersionId);
  question.status = mine.length === 3 && mine.every((e) => e.decision === 'approved') ? 'verified' : 'in_review';
  ctx.statements.push(
    { sql: "INSERT INTO content_review_events (id, question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?,?,?,?,?,?,?,?,'question_version',?)", params: [id, questionVersionId, reviewKind, ctx.reviewer, decision, trimmed, hash, ctx.at, questionVersionId] },
    { sql: 'UPDATE catalog_questions SET status = ? WHERE question_version_id = ?', params: [question.status, questionVersionId] },
  );
  ctx.catalogBumps += 1;
  return { review_id: id, target_sha256: hash, reviewed_at: ctx.at };
}

// One record_neural_note_review against the in-memory context.
export async function planNoteReview(ctx, { noteVersionId, reviewKind, decision, notes, newId }) {
  const trimmed = validate(reviewKind, decision, notes);
  if (!ctx.grants.has(reviewKind)) fail('reviewer_not_authorized');
  const note = ctx.notes.get(noteVersionId);
  if (!note) fail('neural_note_unknown');
  if (note.status !== 'in_review') fail('neural_note_not_in_review');
  if (note.author_id === ctx.reviewer) fail('author_cannot_self_review');
  if (ctx.nEvents.some((e) => e.target_id === noteVersionId && e.decision === 'rejected')) fail('neural_note_review_rejected');
  if (reviewKind === 'rights' && decision === 'approved' && await rightsUnresolved(ctx.body.sources, note.source_ids, ctx.rightsEvents, NOTE_RIGHTS_OK)) fail('rights_not_resolved');
  let hash;
  try { hash = await noteReviewSha256(note, ctx.body.sources, reviewKind); } catch (e) { fail(e.message); }
  if (ctx.nEvents.some((e) => e.target_id === noteVersionId && e.review_kind === reviewKind)) fail('review_already_recorded');
  const id = newId();
  ctx.nEvents.push({ target_id: noteVersionId, review_kind: reviewKind, decision });
  const mine = ctx.nEvents.filter((e) => e.target_id === noteVersionId);
  note.status = decision === 'rejected' ? 'rejected' : (mine.length === 3 && mine.every((e) => e.decision === 'approved') ? 'verified' : 'in_review');
  ctx.statements.push(
    { sql: "INSERT INTO content_review_events (id, question_version_id, target_type, target_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at) VALUES (?, NULL, 'neural_note_version', ?, ?, ?, ?, ?, ?, ?)", params: [id, noteVersionId, reviewKind, ctx.reviewer, decision, trimmed, hash, ctx.at] },
    { sql: 'UPDATE neural_canonical_note_versions SET status = ? WHERE id = ?', params: [note.status, noteVersionId] },
  );
  return { review_id: id, target_sha256: hash, reviewed_at: ctx.at, note_status: note.status };
}

function sqliteMessage(error) {
  const m = String(error?.message ?? '');
  if (/UNIQUE constraint failed: content_review_events/.test(m)) return 'review_already_recorded';
  const known = ['unknown_question_version', 'question_not_in_review', 'neural_note_not_in_review', 'media_rights_not_resolved', 'review_target_identity_mismatch'];
  return known.find((k) => m.includes(k)) ?? null;
}

// Writes everything planned in ctx as one batch. Question reviews move the catalog
// version and Postgres serialised them on the catalog row, so the batch asserts the
// version it read; note reviews assert their review records are the ones it read.
export async function commitReviews(db, ctx, extra = []) {
  const st = [db.prepare("INSERT INTO mlos_batch_assertions (code, ok) SELECT 'catalog_unchanged', CASE WHEN (SELECT version FROM catalog_meta WHERE id = 1) = ? THEN 1 ELSE 0 END").bind(ctx.catalogVersion)];
  if (ctx.noteIds.length) st.push(db.prepare("INSERT INTO mlos_batch_assertions (code, ok) SELECT 'note_reviews_unchanged', CASE WHEN (SELECT count(*) FROM content_review_events WHERE target_type = 'neural_note_version' AND target_id IN (SELECT value FROM json_each(?))) = ? THEN 1 ELSE 0 END").bind(JSON.stringify(ctx.noteIds), ctx.noteEventsLoaded));
  for (const s of [...ctx.statements, ...extra]) st.push(db.prepare(s.sql).bind(...s.params));
  if (ctx.catalogBumps) st.push(db.prepare('UPDATE catalog_meta SET version = version + ?, updated_at = ? WHERE id = 1').bind(ctx.catalogBumps, ctx.at));
  try { await db.batch(st); } catch (error) {
    if (String(error?.message).includes('batch_assertion_failed')) fail('review_conflict_retry');
    const code = sqliteMessage(error);
    if (code) fail(code);
    throw error;
  }
}

const ids = () => crypto.randomUUID();

// record_content_review. Returns { review_id, target_sha256, reviewed_at }.
export async function recordContentReview(db, { questionVersionId, reviewKind, reviewerId, decision, notes, now = new Date(), newId = ids }) {
  validate(reviewKind, decision, notes);
  const ctx = await loadReviewContext(db, { reviewer: reviewerId, questionVersionIds: [questionVersionId], now });
  const receipt = await planQuestionReview(ctx, { questionVersionId, reviewKind, decision, notes, newId });
  await commitReviews(db, ctx);
  return receipt;
}

// record_neural_note_review. Returns { review_id, target_sha256, reviewed_at, note_status }.
export async function recordNeuralNoteReview(db, { noteVersionId, reviewKind, reviewerId, decision, notes, now = new Date(), newId = ids }) {
  validate(reviewKind, decision, notes);
  const ctx = await loadReviewContext(db, { reviewer: reviewerId, noteIds: [noteVersionId], now });
  const receipt = await planNoteReview(ctx, { noteVersionId, reviewKind, decision, notes, newId });
  await commitReviews(db, ctx);
  return receipt;
}

// record_full_question_review_bundle
export async function recordFullQuestionReviewBundle(db, { questionVersionId, reviewerId, medicalNotes, referencesNotes, rightsNotes, attestationVersion, attested, now = new Date(), newId = ids }) {
  if (!reviewerId) fail('full_review_identity_required');
  if (attestationVersion !== 'full-question-review-attestation-v1' || attested !== true) fail('full_review_attestation_required');
  for (const n of [medicalNotes, referencesNotes, rightsNotes]) if (charLen(n) < 1 || charLen(n) > 4000) fail('invalid_review_notes');
  const ctx = await loadReviewContext(db, { reviewer: reviewerId, questionVersionIds: [questionVersionId], now });
  if (!REVIEW_KINDS.every((k) => ctx.grants.has(k))) fail('reviewer_not_authorized');
  const q = ctx.body.questions.find((x) => x.questionVersionId === questionVersionId);
  if (!q) fail('unknown_question_version');
  if (q.status !== 'in_review') fail('question_not_in_review');
  if (ctx.qEvents.some((e) => e.question_version_id === questionVersionId)) fail('full_review_requires_unreviewed_version');
  const reviews = [];
  for (const [kind, notes] of [['medical', medicalNotes], ['references', referencesNotes], ['rights', rightsNotes]]) {
    const r = await planQuestionReview(ctx, { questionVersionId, reviewKind: kind, decision: 'approved', notes, newId });
    reviews.push({ reviewId: r.review_id, reviewKind: kind, targetSha256: r.target_sha256, reviewedAt: r.reviewed_at });
  }
  await commitReviews(db, ctx);
  return { contractId: 'full-question-review-bundle-receipt-v1', questionVersionId, decision: 'approved', reviews, reviewCount: 3, publicationAuthority: false };
}

export const STRUCTURED_REASONS = Object.freeze(['human_reviewed_no_issue', 'needs_medical_correction', 'reference_support_insufficient', 'rights_or_provenance_problem', 'duplicate_or_scope_problem', 'other_review_problem']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// record_structured_review_batch
export async function recordStructuredReviewBatch(db, { targetType, targetIds, reviewKind, reviewerId, decision, reasonCode, attestationVersion, attested, now = new Date(), newId = ids }) {
  if (!['question_version', 'neural_note_version'].includes(targetType)) fail('structured_review_target_type_invalid');
  if (!REVIEW_KINDS.includes(reviewKind)) fail('invalid_review_kind');
  if (!['approved', 'rejected'].includes(decision)) fail('invalid_review_decision');
  if (!reviewerId) fail('structured_review_identity_required');
  if (attestationVersion !== 'structured-human-review-v1' || attested !== true) fail('structured_review_attestation_required');
  if (!STRUCTURED_REASONS.includes(reasonCode)) fail('structured_review_reason_invalid');
  if ((decision === 'approved') !== (reasonCode === 'human_reviewed_no_issue')) fail('structured_review_reason_decision_mismatch');
  if (!(await hasActiveReviewerGrant(db, reviewerId, reviewKind, now))) fail('reviewer_not_authorized');
  const list = Array.isArray(targetIds) ? targetIds : [];
  if (list.length < 1 || list.length > 500) fail('structured_review_batch_size_invalid');
  if (new Set(list).size !== list.length) fail('structured_review_duplicate_target');
  const note = decision === 'approved'
    ? `Structured human review: reviewer inspected the exact target for the selected gate and found no blocking issue. No free-text note was required. Reason code: ${reasonCode}.`
    : `Structured human review: reviewer rejected the exact target for the selected gate. No free-text note was required. Reason code: ${reasonCode}.`;
  const isQ = targetType === 'question_version';
  const ctx = await loadReviewContext(db, { reviewer: reviewerId, questionVersionIds: isQ ? list : [], noteIds: isQ ? [] : list.filter((x) => typeof x === 'string' && UUID.test(x)), now });
  const reviews = [];
  for (const id of list) {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9:_@.\-]{1,180}$/.test(id)) fail('structured_review_target_invalid');
    if (isQ) {
      const r = await planQuestionReview(ctx, { questionVersionId: id, reviewKind, decision, notes: note, newId });
      reviews.push({ targetType: 'question_version', targetId: id, reviewId: r.review_id, reviewKind, decision, reasonCode, targetSha256: r.target_sha256, reviewedAt: r.reviewed_at });
    } else {
      if (!UUID.test(id)) fail('invalid_input_syntax_for_type_uuid'); // the ::uuid cast fails in Postgres
      const r = await planNoteReview(ctx, { noteVersionId: id, reviewKind, decision, notes: note, newId });
      reviews.push({ targetType: 'neural_note_version', targetId: id, reviewId: r.review_id, reviewKind, decision, reasonCode, targetSha256: r.target_sha256, reviewedAt: r.reviewed_at, targetStatus: r.note_status });
    }
  }
  await commitReviews(db, ctx);
  return { contractId: 'structured-review-batch-receipt-v1', targetType, reviewKind, decision, reasonCode, decisionCount: list.length, reviews, publicationAuthority: false };
}

const timingInvalid = (fg, wall, queue) => !Number.isSafeInteger(fg) || fg < 0 || fg > 14400000 || !Number.isSafeInteger(wall) || wall < fg || wall > 21600000 || !Number.isSafeInteger(queue) || queue < 1 || queue > 5000;

// record_content_review_batch_with_measurement (references experiment m02c).
export async function recordReferencesBatchWithMeasurement(db, { questionVersionIds, decisions, notes, reviewerId, experimentId, workflowMode, clientSessionId, foregroundActiveMs, elapsedWallMs, queueSize, attestationVersion, attested, now = new Date(), newId = ids }) {
  if (!reviewerId || !clientSessionId) fail('review_batch_identity_required');
  if (experimentId !== 'm02c-references-workflow-v2') fail('review_batch_experiment_invalid');
  const source = workflowMode === 'claim_first' ? 'cdc:co:clinical-guidance:2024-07-08' : workflowMode === 'standard' ? 'asa:preop-fasting:2017' : fail('review_batch_workflow_invalid');
  if (attestationVersion !== 'references-batch-attestation-v1' || attested !== true) fail('review_batch_attestation_required');
  if (questionVersionIds?.length !== 7 || decisions?.length !== 7 || notes?.length !== 7) fail('review_batch_size_invalid');
  if (new Set(questionVersionIds).size !== 7) fail('review_batch_duplicate_target');
  if (decisions.some((d) => !['approved', 'rejected'].includes(d))) fail('invalid_review_decision');
  if (notes.some((n) => charLen(n) < 1 || charLen(n) > 4000)) fail('invalid_review_notes');
  if (timingInvalid(foregroundActiveMs, elapsedWallMs, queueSize)) fail('review_batch_timing_invalid');
  if (!(await hasActiveReviewerGrant(db, reviewerId, 'references', now))) fail('reviewer_not_authorized');
  const ctx = await loadReviewContext(db, { reviewer: reviewerId, questionVersionIds, now });
  const reviewed = new Set((await rows(db, "SELECT question_version_id FROM content_review_events WHERE review_kind = 'references' AND question_version_id IS NOT NULL")).map((r) => r.question_version_id));
  // Postgres sorts both arrays with the database collation before comparing them.
  const expected = ctx.body.questions.filter((q) => q.status === 'in_review' && q.sourceIds.includes(source) && !reviewed.has(q.questionVersionId)).map((q) => q.questionVersionId).sort(pgTextCompare);
  if (expected.length !== 7 || expected.join('\u0000') !== [...questionVersionIds].sort(pgTextCompare).join('\u0000')) fail('review_batch_targets_changed');
  const reviews = []; const reviewIds = [];
  for (let i = 0; i < 7; i += 1) {
    const r = await planQuestionReview(ctx, { questionVersionId: questionVersionIds[i], reviewKind: 'references', decision: decisions[i], notes: notes[i], newId });
    reviewIds.push(r.review_id);
    reviews.push({ reviewId: r.review_id, questionVersionId: questionVersionIds[i], decision: decisions[i], targetSha256: r.target_sha256, reviewedAt: r.reviewed_at });
  }
  const batchId = newId();
  await commitReviews(db, ctx, [{
    sql: "INSERT INTO content_review_workflow_batch_measurements (id, reviewer_id, review_kind, experiment_id, workflow_mode, source_id, client_session_id, review_ids, question_version_ids, decisions, foreground_active_ms, elapsed_wall_ms, queue_size, attestation_version) VALUES (?, ?, 'references', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    params: [batchId, reviewerId, experimentId, workflowMode, source, clientSessionId, JSON.stringify(reviewIds), JSON.stringify(questionVersionIds), JSON.stringify(decisions), foregroundActiveMs, elapsedWallMs, queueSize, attestationVersion],
  }]);
  return { contractId: 'content-review-batch-receipt-v1', batchMeasurementId: batchId, experimentId, workflowMode, sourceId: source, decisionCount: 7, reviews, causal: false };
}

// record_content_review_workflow_measurement (idempotent per review).
export async function recordReviewMeasurement(db, { reviewId, reviewerId, workflowMode, experimentId = null, clientSessionId, foregroundActiveMs, elapsedWallMs, queueSize, now = new Date(), newId = ids }) {
  if (!reviewId || !reviewerId || !clientSessionId) fail('review_measurement_identity_required');
  if (!['standard', 'claim_first', 'source_first'].includes(workflowMode)) fail('review_measurement_mode_invalid');
  if (experimentId != null && !/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(experimentId)) fail('review_measurement_experiment_invalid');
  if (timingInvalid(foregroundActiveMs, elapsedWallMs, queueSize)) fail('review_measurement_timing_invalid');
  const review = await db.prepare('SELECT * FROM content_review_events WHERE id = ?').bind(reviewId).first();
  if (!review || review.question_version_id == null) fail('review_measurement_review_unknown');
  if (review.reviewer_id !== reviewerId) fail('reviewer_not_authorized');
  if (workflowMode === 'claim_first' && review.review_kind !== 'references') fail('review_measurement_mode_kind_mismatch');
  if (workflowMode === 'source_first' && review.review_kind !== 'rights') fail('review_measurement_mode_kind_mismatch');
  const srcs = (await rows(db, 'SELECT source_id FROM catalog_question_sources WHERE question_version_id = ?', review.question_version_id)).map((r) => r.source_id).sort(pgTextCompare);
  await db.prepare(`INSERT INTO content_review_workflow_measurements (id, review_id, reviewer_id, question_version_id, review_kind, review_target_sha256, workflow_mode, experiment_id, client_session_id, foreground_active_ms, elapsed_wall_ms, queue_size, source_ids, recorded_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (review_id) DO NOTHING`)
    .bind(newId(), review.id, review.reviewer_id, review.question_version_id, review.review_kind, review.target_sha256, workflowMode, experimentId, clientSessionId, foregroundActiveMs, elapsedWallMs, queueSize, JSON.stringify(srcs), now.toISOString()).run();
  const row = await db.prepare('SELECT * FROM content_review_workflow_measurements WHERE review_id = ?').bind(reviewId).first();
  if (row.reviewer_id !== reviewerId || row.workflow_mode !== workflowMode || (row.experiment_id ?? null) !== (experimentId ?? null) || row.client_session_id !== clientSessionId
    || row.foreground_active_ms !== foregroundActiveMs || row.elapsed_wall_ms !== elapsedWallMs || row.queue_size !== queueSize) fail('conflicting_review_measurement_retry');
  return { contractId: row.contract_id, measurementId: row.id, reviewId: row.review_id, questionVersionId: row.question_version_id, reviewKind: row.review_kind, workflowMode: row.workflow_mode, experimentId: row.experiment_id, foregroundActiveMs: row.foreground_active_ms, elapsedWallMs: row.elapsed_wall_ms, queueSize: row.queue_size, recordedAt: row.recorded_at, causal: false };
}

// HTTP codes used by review-api for the same errors.
export const REVIEW_HTTP = Object.freeze({
  review_already_recorded: 409, reviewer_not_authorized: 403, author_cannot_self_review: 403,
  unknown_question_version: [404, 'question_not_found'], neural_note_unknown: [404, 'neural_note_not_found'],
  question_not_in_review: 409, neural_note_not_in_review: 409, question_review_rejected: 409, neural_note_review_rejected: 409,
  review_target_sources_missing: [409, 'review_target_invalid'], rights_not_resolved: 409, media_rights_not_resolved: [409, 'rights_not_resolved'],
  invalid_review_kind: 400, invalid_review_decision: 400, invalid_review_notes: 400, review_target_identity_mismatch: 409,
  review_conflict_retry: 409,
});
