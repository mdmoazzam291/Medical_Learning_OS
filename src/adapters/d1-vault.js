// NeuralVault learner writes on D1 (step 20, ADR-172): personal notes, personal corrections and
// content issue reports. Same results and errors as Postgres:
//   catalogConcept             neural_catalog_concept
//   correctionTarget           neural_correction_target_snapshot
//   createAnnotation           neural_create_annotation
//   createPersonalCorrection   neural_create_personal_correction
//   reportContentIssue         neural_report_content_issue
//   updateAnnotation           neural_update_annotation
//   deleteAnnotation           neural_delete_annotation
// Where Postgres raises, these throw VaultError with the Postgres message (study-api maps some
// messages to their own codes). Checked by scripts/d1-vault-parity-db-check.js.
import { pgJsonbSha256 } from '../domain/pg-jsonb.js';
import { readCatalog, readCatalogConcepts } from './d1-catalog.js';
import { studyInternals as h } from './d1-study.js';

const { asRpc, iso, st, first } = h;
export class VaultError extends Error { constructor(code) { super(code); this.code = code; } }
const raise = (code) => { throw new VaultError(code); };
const ID = /^[a-zA-Z0-9:_@.\-]{1,160}$/; const TARGET_ID = /^[a-zA-Z0-9:_@.\-]{1,180}$/;
const btrimLength = (s) => [...String(s ?? '').replace(/^ +| +$/g, '')].length; // length(btrim(coalesce(x,'')))
function uuid(value) { // text::uuid
  if (value === null || value === undefined) return null;
  let t = String(value).trim();
  if (t.startsWith('{') && t.endsWith('}')) t = t.slice(1, -1);
  if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) raise('invalid input syntax for type uuid');
  const x = t.replace(/-/g, '').toLowerCase();
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
// Runs the batch; a UNIQUE failure is returned (the caller decides), other failures raise.
async function write(db, statements) {
  try { await db.batch(statements); return null; } catch (error) {
    const m = String(error?.message ?? error);
    if (m.includes('UNIQUE constraint failed')) return 'unique_violation';
    return raise('write_failed');
  }
}

// ---- neural_catalog_concept --------------------------------------------------------------------
export async function catalogConcept(db, conceptId) {
  if (conceptId == null) return null;
  const found = (await readCatalogConcepts(db)).find((c) => c.conceptId === conceptId);
  return found ? asRpc(found) : null;
}

// ---- neural_correction_target_snapshot -----------------------------------------------------------
// includeAdminPreview (ADR-200): set only by the server after its own Admin check, so the Admin can report
// Admin-preview questions. Learners keep the published-only rule.
export async function correctionTarget(db, { conceptId, targetType, targetId, includeAdminPreview = false }) {
  if (conceptId == null || !ID.test(conceptId) || !['canonical_note', 'question_version'].includes(targetType) || targetId == null || !TARGET_ID.test(targetId)) raise('neural_correction_target_invalid');
  if (targetType === 'canonical_note') {
    const note = await first(db, "SELECT id, concept_id, content_sha256, title FROM neural_canonical_note_versions WHERE id = ? AND concept_id = ? AND status = 'published' LIMIT 1", targetId, conceptId);
    if (!note) raise('neural_correction_target_unavailable');
    return asRpc({ targetType: 'canonical_note', targetId: note.id, conceptId: note.concept_id, targetSha256: note.content_sha256, label: note.title });
  }
  const { body } = await readCatalog(db);
  const q = body.questions.find((x) => x.questionVersionId === targetId && (x.status === 'published' || (includeAdminPreview === true && x.status === 'admin_preview'))
    && (x.conceptLinks ?? []).some((link) => link.role === 'primary' && link.conceptId === conceptId));
  if (!q) raise('neural_correction_target_unavailable');
  // sha256 of the catalog question's jsonb text, as Postgres hashes v_question::text.
  return asRpc({ targetType: 'question_version', targetId, conceptId, targetSha256: await pgJsonbSha256(q), label: q.stem });
}

// ---- neural_create_annotation --------------------------------------------------------------------
export async function createAnnotation(db, { learner, conceptId, bodyMarkdown, anchorNoteVersionId = null, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner); const anchor = uuid(anchorNoteVersionId);
  if (l === null || conceptId == null || !(btrimLength(bodyMarkdown) >= 1 && btrimLength(bodyMarkdown) <= 20000)) raise('neural_annotation_invalid');
  if ((await catalogConcept(db, conceptId)) === null) raise('neural_concept_unknown');
  if (anchor !== null) {
    const note = await first(db, 'SELECT concept_id, status FROM neural_canonical_note_versions WHERE id = ?', anchor);
    if (!note || note.concept_id !== conceptId || note.status !== 'published') raise('neural_anchor_invalid');
  }
  const id = newId(); const at = iso(now);
  await write(db, [st(db, 'INSERT INTO neural_personal_annotations (id, learner_id, concept_id, body_markdown, anchor_note_version_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', id, l, conceptId, bodyMarkdown, anchor, at, at)]);
  return asRpc({ annotationId: id, conceptId, bodyMarkdown, anchorNoteVersionId: anchor, revision: 1 });
}

// ---- neural_create_personal_correction -----------------------------------------------------------
export async function createPersonalCorrection(db, { learner, conceptId, targetType, targetId, bodyMarkdown, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner);
  if (l === null || !(btrimLength(bodyMarkdown) >= 1 && btrimLength(bodyMarkdown) <= 20000)) raise('neural_correction_invalid');
  const target = await correctionTarget(db, { conceptId, targetType, targetId });
  const anchor = targetType === 'canonical_note' ? uuid(targetId) : null;
  const id = newId(); const at = iso(now);
  const failed = await write(db, [st(db, `INSERT INTO neural_personal_annotations (id, learner_id, concept_id, body_markdown, anchor_note_version_id, annotation_kind,
    correction_target_type, correction_target_id, correction_target_sha256, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'correction', ?, ?, ?, ?, ?)`,
  id, l, conceptId, bodyMarkdown, anchor, targetType, targetId, target.targetSha256, at, at)]);
  if (failed) return asRpc({ error: 'neural_correction_already_exists' });
  return asRpc({ annotationId: id, annotationKind: 'correction', conceptId, bodyMarkdown, targetType, targetId, targetSha256: target.targetSha256, anchorNoteVersionId: anchor, revision: 1, canonicalAuthority: false });
}

// ---- neural_report_content_issue -------------------------------------------------------------------
const REPORT_KINDS = ['incorrect', 'outdated', 'ambiguous', 'missing_context', 'other'];
export async function reportContentIssue(db, { learner, conceptId, targetType, targetId, reportKind, details = null, correctionAnnotationId = null, shareCorrection, now = new Date(), newId = () => crypto.randomUUID(), includeAdminPreview = false }) {
  const l = uuid(learner); const correctionId = uuid(correctionAnnotationId);
  if (l === null || !REPORT_KINDS.includes(reportKind) || (details !== null && !(btrimLength(details) >= 1 && btrimLength(details) <= 4000))) raise('learner_content_report_invalid');
  const target = await correctionTarget(db, { conceptId, targetType, targetId, includeAdminPreview });
  let suggestion = null;
  if (shareCorrection) {
    if (correctionId === null) raise('learner_content_report_correction_required');
    const c = await first(db, `SELECT body_markdown FROM neural_personal_annotations WHERE id = ? AND learner_id = ? AND annotation_kind = 'correction'
      AND concept_id = ? AND correction_target_type = ? AND correction_target_id = ? LIMIT 1`, correctionId, l, conceptId, targetType, targetId);
    if (!c) raise('learner_content_report_correction_invalid');
    suggestion = c.body_markdown;
  } else if (correctionId !== null) raise('learner_content_report_share_mismatch');
  const trimmed = details === null ? null : details.replace(/^ +| +$/g, '');
  const id = newId();
  const failed = await write(db, [st(db, `INSERT INTO learner_content_issue_reports (id, learner_id, concept_id, target_type, target_id, target_sha256, report_kind, details, suggested_correction, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, l, conceptId, targetType, targetId, target.targetSha256, reportKind, trimmed === '' ? null : trimmed, suggestion, iso(now))]);
  if (failed) return asRpc({ error: 'learner_content_report_already_submitted' });
  return asRpc({ reportId: id, contractId: 'learner-content-issue-report-v1', conceptId, targetType, targetId, targetSha256: target.targetSha256, reportKind, sharedCorrection: shareCorrection,
    canonicalAuthority: false, learnerModelAuthority: false });
}

// ---- neural_update_annotation / neural_delete_annotation -------------------------------------------
export async function updateAnnotation(db, { learner, annotationId, expectedRevision, bodyMarkdown, now = new Date() }) {
  const l = uuid(learner); const id = uuid(annotationId);
  if (l === null || id === null || expectedRevision == null || expectedRevision < 1 || !(btrimLength(bodyMarkdown) >= 1 && btrimLength(bodyMarkdown) <= 20000)) raise('neural_annotation_invalid');
  { // one statement, as in Postgres: the revision check and the update are atomic
    let r; try { r = await st(db, 'UPDATE neural_personal_annotations SET body_markdown = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND learner_id = ? AND revision = ?', bodyMarkdown, iso(now), id, l, expectedRevision).run(); } catch { raise('write_failed'); }
    if (!r.meta.changes) {
      if (await first(db, 'SELECT 1 AS x FROM neural_personal_annotations WHERE id = ? AND learner_id = ?', id, l)) return asRpc({ error: 'neural_annotation_revision_conflict' });
      return asRpc({ error: 'neural_annotation_not_found' });
    }
    const row = await first(db, 'SELECT id, concept_id, body_markdown, anchor_note_version_id, revision FROM neural_personal_annotations WHERE id = ?', id);
    return asRpc({ annotationId: row.id, conceptId: row.concept_id, bodyMarkdown: row.body_markdown, anchorNoteVersionId: row.anchor_note_version_id, revision: row.revision });
  }
}
export async function deleteAnnotation(db, { learner, annotationId }) {
  const l = uuid(learner); const id = uuid(annotationId);
  let r; try { r = await st(db, 'DELETE FROM neural_personal_annotations WHERE id = ? AND learner_id = ?', id, l).run(); } catch { raise('write_failed'); }
  if (!r.meta.changes) return asRpc({ error: 'neural_annotation_not_found' });
  return asRpc({ annotationId: id, deleted: true });
}
