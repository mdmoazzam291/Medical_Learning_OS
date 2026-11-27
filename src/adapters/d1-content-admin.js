// Remaining review-api work on D1 (ADR-164): source rights, note drafts, review
// queues and the review-measurement summaries. Ports of resolve_source_rights,
// neural_create_canonical_note_draft, content_review_workflow_measurement_summary,
// content_review_workflow_batch_measurement_summary and the review-api queue reads.
import { readCatalog } from './d1-catalog.js';
import { hasActiveReviewerGrant } from './d1-content-access.js';
import { loadMediaLinksFor } from './d1-reviews.js';
import { parsePgJson, pgJsonbSha256 } from '../domain/pg-jsonb.js';
import { pgNumericDiv, pgMedian, pgRoundDouble } from '../domain/pg-numeric.js';
import { sourceFingerprint, mediaReviewTarget, questionReviewSha256, pgTextCompare } from '../domain/review-targets.js';

export class AdminContentError extends Error {}
const fail = (code) => { throw new AdminContentError(code); };
async function rows(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results; }
const btrim = (s) => String(s ?? '').replace(/^ +| +$/g, '');
const charLen = (s) => [...btrim(s)].length;
const ID = /^[a-zA-Z0-9:_@.\-]{1,160}$/;

// resolve_source_rights. Returns { rights_event_id, source_fingerprint_sha256, reviewed_at }.
export async function resolveSourceRights(db, { sourceId, reviewerId, rightsStatus, evidence, now = new Date(), newId = () => crypto.randomUUID() }) {
  if (!['owned', 'licensed', 'public_domain', 'citation_only', 'restricted', 'owner_waived'].includes(rightsStatus)) fail('invalid_rights_status');
  if (charLen(evidence) < 1 || charLen(evidence) > 4000) fail('invalid_rights_evidence');
  if (!(await hasActiveReviewerGrant(db, reviewerId, 'rights', now))) fail('reviewer_not_authorized');
  const { version, body } = await readCatalog(db);
  const source = body.sources.find((s) => s.sourceId === sourceId);
  if (!source) fail('unknown_source');
  const fp = await sourceFingerprint(source);
  const id = newId(); const at = now.toISOString();
  try {
    await db.batch([
      db.prepare("INSERT INTO mlos_batch_assertions (code, ok) SELECT 'catalog_unchanged', CASE WHEN (SELECT version FROM catalog_meta WHERE id = 1) = ? THEN 1 ELSE 0 END").bind(version),
      db.prepare('INSERT INTO source_rights_events (id, source_id, reviewer_id, rights_status, evidence, source_fingerprint_sha256, reviewed_at) VALUES (?,?,?,?,?,?,?)').bind(id, sourceId, reviewerId, rightsStatus, btrim(evidence), fp, at),
      db.prepare('UPDATE catalog_sources SET rights_status = ?, rights_evidence = ? WHERE source_id = ?').bind(rightsStatus, btrim(evidence), sourceId),
      db.prepare('UPDATE catalog_meta SET version = version + 1, updated_at = ? WHERE id = 1').bind(at),
    ]);
  } catch (error) {
    if (/UNIQUE constraint failed: source_rights_events/.test(String(error?.message))) fail('source_rights_already_resolved');
    if (String(error?.message).includes('batch_assertion_failed')) fail('rights_conflict_retry');
    throw error;
  }
  return { rights_event_id: id, source_fingerprint_sha256: fp, reviewed_at: at };
}

// neural_create_canonical_note_draft. `authorId` is the verified Admin (exists in auth.users).
export async function createNoteDraft(db, { conceptId, title, bodyMarkdown, sourceIds, provenance, authorId, now = new Date(), newId = () => crypto.randomUUID() }) {
  if (!authorId || !conceptId || !ID.test(conceptId) || charLen(title) < 1 || charLen(title) > 300 || charLen(bodyMarkdown) < 1 || charLen(bodyMarkdown) > 100000
    || !Array.isArray(sourceIds) || sourceIds.length < 1 || !provenance || typeof provenance !== 'object' || Array.isArray(provenance)
    || !['ai_generated_original', 'human_authored_original', 'licensed_adaptation'].includes(provenance.kind)
    || charLen(provenance.evidence) < 1 || charLen(provenance.evidence) > 2000) fail('neural_note_invalid');
  const { body } = await readCatalog(db);
  if (!body.concepts.some((c) => c.conceptId === conceptId)) fail('neural_concept_unknown');
  for (const s of sourceIds) if (!body.sources.some((x) => x.sourceId === s)) fail('neural_source_unknown');
  const prior = await db.prepare('SELECT id, version FROM neural_canonical_note_versions WHERE concept_id = ? ORDER BY version DESC LIMIT 1').bind(conceptId).first();
  const version = (prior?.version ?? 0) + 1;
  const hash = await pgJsonbSha256({ conceptId, version, supersedesNoteVersionId: prior?.id ?? null, title: btrim(title), bodyMarkdown, sourceIds, provenance, authorId });
  const id = newId();
  try {
    await db.prepare("INSERT INTO neural_canonical_note_versions (id, concept_id, version, supersedes_id, title, body_markdown, source_ids, provenance, status, content_sha256, author_id, created_at) VALUES (?,?,?,?,?,?,?,?,'draft',?,?,?)")
      .bind(id, conceptId, version, prior?.id ?? null, btrim(title), bodyMarkdown, JSON.stringify(sourceIds), JSON.stringify(provenance), hash, authorId, now.toISOString()).run();
  } catch (error) {
    // Another draft took this version number first (unique concept_id, version).
    if (/UNIQUE constraint failed/.test(String(error?.message))) fail('neural_note_draft_conflict_retry');
    throw error;
  }
  return { noteVersionId: id, conceptId, version, supersedesNoteVersionId: prior?.id ?? null, status: 'draft', contentSha256: hash, provenance, authorId };
}

// review-api GET /queue: questions in review without a decision of this kind.
// signMedia(objectPath, seconds) returns a signed URL for storage://mlos-media/ references.
export async function questionReviewQueue(db, kind, { signMedia = null } = {}) {
  const { body } = await readCatalog(db);
  const reviewed = new Set((await rows(db, 'SELECT question_version_id FROM content_review_events WHERE review_kind = ? ORDER BY reviewed_at', kind)).map((r) => String(r.question_version_id)));
  const pending = body.questions.filter((q) => q.status === 'in_review' && typeof q.questionVersionId === 'string' && !reviewed.has(q.questionVersionId));
  const links = pending.length ? await loadMediaLinksFor(db, pending.map((q) => q.questionVersionId)) : new Map();
  const items = [];
  for (const q of pending) {
    items.push({ question: q, sources: body.sources.filter((s) => q.sourceIds.includes(s.sourceId)), mediaReview: await mediaReviewSurface(db, q, body, links.get(q.questionVersionId) ?? [], kind, signMedia) });
  }
  return { reviewKind: kind, items };
}

async function mediaReviewSurface(db, question, body, links, kind, signMedia) {
  const target = mediaReviewTarget(links, kind);
  if (!target.length) return null;
  const targetSha256 = await questionReviewSha256(question, body.sources, target, kind);
  const ids = [...new Set(target.map((t) => String(t.link.mediaAssetVersionId ?? '')).filter(Boolean))];
  const assets = new Map((await rows(db, 'SELECT media_asset_version_id, delivery_ref, modality, mime_type, width, height FROM content_media_assets WHERE media_asset_version_id IN (SELECT value FROM json_each(?))', JSON.stringify(ids))).map((a) => [a.media_asset_version_id, a]));
  const media = [];
  for (const t of target) {
    const asset = assets.get(t.link.mediaAssetVersionId);
    if (!asset) fail('review_media_delivery_unavailable');
    let deliveryRef = String(asset.delivery_ref ?? '');
    if (!deliveryRef.startsWith('https://')) {
      const prefix = 'storage://mlos-media/';
      if (!deliveryRef.startsWith(prefix)) fail('review_media_delivery_ref_invalid');
      const objectPath = deliveryRef.slice(prefix.length);
      if (!objectPath || objectPath.startsWith('/') || objectPath.includes('..')) fail('review_media_delivery_ref_invalid');
      if (!signMedia) fail('review_media_delivery_unavailable');
      deliveryRef = await signMedia(objectPath, 900);
      if (!deliveryRef) fail('review_media_delivery_unavailable');
    }
    media.push({ mediaAssetVersionId: t.link.mediaAssetVersionId, role: String(t.link.role ?? ''), displayOrder: Number(t.link.displayOrder ?? 0), modality: String(asset.modality ?? ''), mimeType: String(asset.mime_type ?? ''), width: asset.width === null ? null : Number(asset.width), height: asset.height === null ? null : Number(asset.height), deliveryRef });
  }
  return { contractId: 'content-media-review-surface-v1', reviewKind: kind, targetSha256, media, target };
}

// review-api GET /note-queue: notes in review, not authored by the reviewer, without a decision of this kind.
export async function noteReviewQueue(db, kind, reviewerId) {
  const { version, body } = await readCatalog(db);
  const notes = await rows(db, "SELECT id, concept_id, version, supersedes_id, title, body_markdown, source_ids, provenance, status, content_sha256, author_id, created_at FROM neural_canonical_note_versions WHERE status = 'in_review' ORDER BY created_at, id");
  const reviewed = new Set((await rows(db, "SELECT target_id FROM content_review_events WHERE target_type = 'neural_note_version' AND review_kind = ? ORDER BY reviewed_at", kind)).map((r) => String(r.target_id)));
  const items = notes.filter((n) => n.author_id !== reviewerId && !reviewed.has(String(n.id))).map((n) => {
    const sourceIds = parsePgJson(n.source_ids);
    return {
      note: { noteVersionId: n.id, conceptId: n.concept_id, version: n.version, supersedesNoteVersionId: n.supersedes_id, title: n.title, bodyMarkdown: n.body_markdown, sourceIds, provenance: parsePgJson(n.provenance), status: n.status, contentSha256: n.content_sha256, createdAt: n.created_at },
      sources: body.sources.filter((s) => sourceIds.includes(s.sourceId)),
    };
  });
  return { reviewKind: kind, targetType: 'neural_note_version', catalogVersion: version, items };
}

const byMode = (a, b) => pgTextCompare(a, b);
// Clients receive these summaries as JSON parsed by the browser client, so the exact Postgres
// decimal arrives as the nearest JavaScript number; Number(text) gives the same value.
const rate = (rejected, total) => (total === 0 ? null : Number(pgNumericDiv(rejected, total).text));

// content_review_workflow_measurement_summary
export async function measurementSummary(db, experimentId) {
  if (experimentId == null || !ID.test(experimentId)) fail('review_measurement_experiment_invalid');
  const scoped = await rows(db, 'SELECT m.workflow_mode, m.foreground_active_ms, m.elapsed_wall_ms, e.decision FROM content_review_workflow_measurements m JOIN content_review_events e ON e.id = m.review_id WHERE m.experiment_id = ?', experimentId);
  const groups = new Map();
  for (const r of scoped) { if (!groups.has(r.workflow_mode)) groups.set(r.workflow_mode, []); groups.get(r.workflow_mode).push(r); }
  const workflows = [...groups.keys()].sort(byMode).map((mode) => {
    const g = groups.get(mode);
    const rejected = g.filter((r) => r.decision === 'rejected').length;
    return {
      workflowMode: mode, decisions: g.length, approved: g.filter((r) => r.decision === 'approved').length, rejected,
      rejectionRate: rate(rejected, g.length),
      totalForegroundActiveMs: g.reduce((s, r) => s + r.foreground_active_ms, 0),
      medianForegroundActiveMs: pgRoundDouble(pgMedian(g.map((r) => r.foreground_active_ms))),
      totalElapsedWallMs: g.reduce((s, r) => s + r.elapsed_wall_ms, 0),
      medianElapsedWallMs: pgRoundDouble(pgMedian(g.map((r) => r.elapsed_wall_ms))),
    };
  });
  return { contractId: 'content-review-workflow-measurement-summary-v1', experimentId, decisionCount: scoped.length, workflows, causal: false, interpretation: 'descriptive operational measurement; matched clusters are not randomized' };
}

// content_review_workflow_batch_measurement_summary
export async function batchMeasurementSummary(db, experimentId) {
  const batches = await rows(db, 'SELECT workflow_mode, foreground_active_ms, elapsed_wall_ms, recorded_at, decisions FROM content_review_workflow_batch_measurements WHERE experiment_id = ?', experimentId);
  const groups = new Map();
  for (const b of batches) {
    for (const decision of JSON.parse(b.decisions)) {
      if (!groups.has(b.workflow_mode)) groups.set(b.workflow_mode, []);
      groups.get(b.workflow_mode).push({ ...b, decision });
    }
  }
  const workflows = [...groups.keys()].sort(byMode).map((mode) => {
    const g = groups.get(mode);
    const rejected = g.filter((r) => r.decision === 'rejected').length;
    return {
      workflowMode: mode, batches: new Set(g.map((r) => r.recorded_at)).size, decisions: g.length, approved: g.filter((r) => r.decision === 'approved').length, rejected,
      rejectionRate: rate(rejected, g.length),
      foregroundActiveMs: Math.max(...g.map((r) => r.foreground_active_ms)), elapsedWallMs: Math.max(...g.map((r) => r.elapsed_wall_ms)),
    };
  });
  return { contractId: 'content-review-workflow-batch-measurement-summary-v1', experimentId, workflows, causal: false, interpretation: 'descriptive two-session human-review comparison; batch submission removes repetitive form overhead but does not automate review judgment' };
}

// review-api GET /admin-search: the same in-memory filter over the catalog body
// (JavaScript lowercase and substring, at most 25 of each kind, catalog order).
export async function adminSearch(db, query, type) {
  const { body, version } = await readCatalog(db);
  const needle = query.toLowerCase();
  const contains = (value) => String(value ?? '').toLowerCase().includes(needle);
  const arr = (v) => (Array.isArray(v) ? v : []);
  const limit = (items) => items.slice(0, 25);
  const concepts = (type === 'all' || type === 'concept')
    ? limit(arr(body?.concepts).filter((i) => contains(i?.conceptId) || contains(i?.label) || arr(i?.aliases).some(contains) || arr(i?.subjectTags).some(contains))
      .map((i) => ({ conceptId: i?.conceptId ?? null, label: i?.label ?? null, aliases: arr(i?.aliases), subjectTags: arr(i?.subjectTags) })))
    : [];
  const sources = (type === 'all' || type === 'source')
    ? limit(arr(body?.sources).filter((i) => contains(i?.sourceId) || contains(i?.title) || contains(i?.version))
      .map((i) => ({ sourceId: i?.sourceId ?? null, title: i?.title ?? null, version: i?.version ?? null, rightsStatus: i?.rights?.status ?? 'unknown' })))
    : [];
  const questions = (type === 'all' || type === 'question')
    ? limit(arr(body?.questions).filter((i) => contains(i?.questionId) || contains(i?.questionVersionId) || contains(i?.stem) || arr(i?.conceptLinks).some((l) => contains(l?.conceptId)))
      .map((i) => ({ questionId: i?.questionId ?? null, questionVersionId: i?.questionVersionId ?? null, stem: i?.stem ?? null, status: i?.status ?? null, sourceIds: arr(i?.sourceIds), conceptLinks: arr(i?.conceptLinks) })))
    : [];
  return { contractId: 'content-admin-search-v1', catalogVersion: version, query, type, concepts, sources, questions };
}

// Postgres timestamptz inside jsonb (session time zone UTC): microseconds with
// trailing zeros removed and "+00:00" (measured on production 2026-11-27).
export function pgJsonTimestamp(date) {
  const iso = date.toISOString();
  const frac = iso.slice(20, 23).replace(/0+$/, '');
  return `${iso.slice(0, 19)}${frac ? `.${frac}` : ''}+00:00`;
}

// content_intake_pipeline_status (body checked identical to production by md5).
// Keys are returned in jsonb order, as the RPC result reaches the client.
export async function pipelineStatus(db, now = new Date()) {
  const c = await db.prepare(`SELECT
      (SELECT count(*) FROM content_intake_batches WHERE status = 'staged') AS staged_batches,
      (SELECT coalesce(sum(question_count), 0) FROM content_intake_batches WHERE status = 'staged') AS staged_questions,
      (SELECT count(*) FROM content_intake_batches WHERE status = 'promoted') AS promoted_batches,
      (SELECT count(*) FROM content_intake_batches WHERE status = 'abandoned') AS abandoned_batches,
      (SELECT count(*) FROM catalog_questions WHERE status = 'in_review') AS in_review,
      (SELECT count(*) FROM catalog_questions WHERE status = 'verified') AS verified,
      (SELECT count(*) FROM catalog_questions WHERE status = 'published') AS published,
      (SELECT count(DISTINCT question_id) FROM catalog_questions WHERE status = 'published') AS published_stable,
      ${['medical', 'references', 'rights'].map((k) => `(SELECT count(*) FROM catalog_questions q WHERE q.status = 'in_review' AND NOT EXISTS (SELECT 1 FROM content_review_events e WHERE e.question_version_id = q.question_version_id AND e.review_kind = '${k}')) AS out_${k}`).join(',\n      ')}`).first();
  const n = (v) => Number(v);
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)));
  return sorted({
    contractId: 'content-intake-status-v1',
    generatedAt: pgJsonTimestamp(now),
    intake: sorted({ stagedBatches: n(c.staged_batches), stagedQuestions: n(c.staged_questions), promotedBatches: n(c.promoted_batches), abandonedBatches: n(c.abandoned_batches) }),
    catalog: sorted({ inReviewQuestions: n(c.in_review), verifiedQuestions: n(c.verified), publishedQuestionVersions: n(c.published), publishedStableQuestions: n(c.published_stable) }),
    reviewOutstanding: sorted({ medical: n(c.out_medical), references: n(c.out_references), rights: n(c.out_rights) }),
    semanticDuplicateDetection: false,
    publicationAuthority: false,
  });
}
