// What a reviewer signs off on, and its fingerprint. Line-by-line ports of the
// Postgres functions current_review_target_sha256, content_media_review_target,
// current_neural_note_review_target_sha256 and current_source_fingerprint_sha256.
// Pure: callers pass plain data; JSON columns must be parsed with parsePgJson so
// numbers keep their stored text and fingerprints equal the Postgres ones.
import { pgJsonbSha256 } from './pg-jsonb.js';

export const REVIEW_KINDS = Object.freeze(['medical', 'references', 'rights']);
const collator = new Intl.Collator('en-US');
const enc = new TextEncoder();
// The database collation is ICU en-US; ties break bytewise (deterministic collation).
export function pgTextCompare(a, b) {
  const c = collator.compare(a, b);
  if (c) return c;
  const x = enc.encode(a); const y = enc.encode(b);
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

export class ReviewTargetError extends Error {}
function requireKind(kind) { if (!REVIEW_KINDS.includes(kind)) throw new ReviewTargetError('invalid_review_kind'); }
const omit = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));

export async function sourceFingerprint(source) {
  return pgJsonbSha256(omit(source, ['rights']));
}

// Sources of an item, ordered by sourceId; refuses when any listed id is missing.
function itemSources(catalogSources, sourceIds) {
  const wanted = new Set(sourceIds);
  const found = catalogSources.filter((s) => wanted.has(s.sourceId)).sort((a, b) => pgTextCompare(a.sourceId, b.sourceId));
  if (found.length !== sourceIds.length) throw new ReviewTargetError('review_target_sources_missing');
  return found;
}

// links: rows joined as in content_media_review_target:
// { link:{media_asset_version_id, role, display_order, blind_first_look(bool), annotation_version_ids[]},
//   asset:{media_asset_version_id, modality, mime_type, content_sha256, width, height, diagnosis_evidence, source(obj)},
//   visual: null | {schema_version, task_type, media_asset_version_id},
//   annotations: [{annotation_version_id, author_id, kind, geometry, label, concept_id}] }
export function mediaReviewTarget(links, kind) {
  requireKind(kind);
  const roleOrder = (r) => (r === 'prompt' ? 1 : r === 'comparison' ? 2 : 3);
  const rows = [...links].sort((a, b) => roleOrder(a.link.role) - roleOrder(b.link.role)
    || a.link.display_order - b.link.display_order
    || pgTextCompare(a.link.media_asset_version_id, b.link.media_asset_version_id));
  return rows.map(({ link, asset, visual, annotations }) => {
    const ids = new Set(link.annotation_version_ids ?? []);
    const anns = annotations.filter((an) => ids.has(an.annotation_version_id)).sort((a, b) => pgTextCompare(a.annotation_version_id, b.annotation_version_id));
    const vi = visual ? { schemaVersion: visual.schema_version, taskType: visual.task_type, mediaAssetVersionId: visual.media_asset_version_id } : null;
    const annList = (withAuthor) => anns.map((an) => (withAuthor
      ? { annotationVersionId: an.annotation_version_id, authorId: an.author_id, kind: an.kind, geometry: an.geometry, label: an.label, conceptId: an.concept_id }
      : { annotationVersionId: an.annotation_version_id, kind: an.kind, geometry: an.geometry, label: an.label, conceptId: an.concept_id }));
    const fullLink = { mediaAssetVersionId: link.media_asset_version_id, role: link.role, displayOrder: link.display_order, blindFirstLook: Boolean(link.blind_first_look), annotationVersionIds: link.annotation_version_ids, visualInteraction: vi };
    if (kind === 'medical') {
      return { link: fullLink,
        asset: { mediaAssetVersionId: asset.media_asset_version_id, modality: asset.modality, mimeType: asset.mime_type, contentSha256: asset.content_sha256, width: asset.width, height: asset.height, diagnosisEvidence: asset.diagnosis_evidence },
        annotations: annList(false) };
    }
    if (kind === 'references') {
      const src = asset.source ?? {};
      return { link: fullLink,
        asset: { mediaAssetVersionId: asset.media_asset_version_id, contentSha256: asset.content_sha256, diagnosisEvidence: asset.diagnosis_evidence,
          source: { sourceId: src.sourceId ?? null, provider: src.provider ?? null, originalIdentifier: src.originalIdentifier ?? null, url: src.url ?? null } },
        annotations: annList(false) };
    }
    return { link: { mediaAssetVersionId: link.media_asset_version_id, role: link.role, displayOrder: link.display_order, annotationVersionIds: link.annotation_version_ids, visualInteraction: vi },
      asset: { mediaAssetVersionId: asset.media_asset_version_id, contentSha256: asset.content_sha256, source: asset.source },
      annotations: annList(true) };
  });
}

// question: the catalog JSON object; catalogSources: catalog.sources; media: mediaReviewTarget output.
export function questionReviewTarget(question, catalogSources, media, kind) {
  requireKind(kind);
  const sources = itemSources(catalogSources, question.sourceIds);
  let target;
  if (kind === 'medical') {
    const q = question;
    target = { medical: { questionId: q.questionId, questionVersionId: q.questionVersionId, version: q.version, supersedes: q.supersedes, stem: q.stem, options: q.options, answerOptionId: q.answerOptionId, explanation: q.explanation, conceptLinks: q.conceptLinks } };
  } else if (kind === 'references') {
    target = { question: omit(question, ['status', 'reviews', 'publishedAt', 'authorId', 'changeReason', 'provenance']), sources: sources.map((s) => omit(s, ['rights'])) };
  } else {
    target = { question: { questionId: question.questionId, questionVersionId: question.questionVersionId, sourceIds: question.sourceIds, provenance: question.provenance }, sources };
  }
  if (media.length > 0) target.media = media;
  return target;
}

export async function questionReviewSha256(question, catalogSources, media, kind) {
  return pgJsonbSha256(questionReviewTarget(question, catalogSources, media, kind));
}

// note: neural_canonical_note_versions row with source_ids/provenance parsed.
export function noteReviewTarget(note, catalogSources, kind) {
  requireKind(kind);
  const sources = itemSources(catalogSources, note.source_ids);
  if (kind === 'medical') {
    return { note: { noteVersionId: note.id, conceptId: note.concept_id, version: note.version, supersedesNoteVersionId: note.supersedes_id, title: note.title, bodyMarkdown: note.body_markdown, provenance: note.provenance } };
  }
  if (kind === 'references') {
    return { note: { noteVersionId: note.id, conceptId: note.concept_id, version: note.version, title: note.title, bodyMarkdown: note.body_markdown, sourceIds: note.source_ids, provenance: note.provenance },
      sources: sources.map((s) => omit(s, ['rights'])) };
  }
  return { note: { noteVersionId: note.id, conceptId: note.concept_id, version: note.version, sourceIds: note.source_ids, provenance: note.provenance }, sources };
}

export async function noteReviewSha256(note, catalogSources, kind) {
  return pgJsonbSha256(noteReviewTarget(note, catalogSources, kind));
}

// Rights gate shared by both reviews. allowed: statuses that count as resolved
// (notes do not accept owner_waived; questions do). events: source_rights_events rows.
export async function rightsUnresolved(catalogSources, sourceIds, events, allowed) {
  const wanted = new Set(sourceIds);
  for (const s of catalogSources.filter((x) => wanted.has(x.sourceId))) {
    if (!allowed.includes(s.rights?.status ?? 'unknown')) return true;
    const mine = events.filter((e) => e.source_id === s.sourceId);
    if (!mine.length) return true;
    const current = await sourceFingerprint(s);
    if (mine.some((e) => e.source_fingerprint_sha256 !== current)) return true;
  }
  return false;
}
export const QUESTION_RIGHTS_OK = Object.freeze(['owned', 'licensed', 'public_domain', 'citation_only', 'owner_waived']);
export const NOTE_RIGHTS_OK = Object.freeze(['owned', 'licensed', 'public_domain', 'citation_only']);
