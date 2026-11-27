// Publishing on D1 (ADR-162). Ports of publish_verified_content and
// publish_verified_neural_note: same checks, order and error messages. In
// Postgres both run with service_role only; there is no HTTP route for them
// here either. Each publish is one D1 batch that starts with assertions, so a
// change made between the checks and the write aborts it with nothing written.
import { readCatalog } from './d1-catalog.js';
import { loadMediaLinks } from './d1-reviews.js';
import { parsePgJson } from '../domain/pg-jsonb.js';
import { mediaReviewTarget, questionReviewSha256, noteReviewSha256, sourceFingerprint, pgTextCompare, QUESTION_RIGHTS_OK, NOTE_RIGHTS_OK } from '../domain/review-targets.js';

export class PublishError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const KINDS = ['medical', 'references', 'rights'];

async function rows(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results; }

// Postgres rights gate for publication: every listed source must have an allowed
// status, at least one rights event, and no event whose fingerprint differs.
async function rightsState(db, sources, allowed) {
  const events = sources.length
    ? await rows(db, 'SELECT source_id, source_fingerprint_sha256 FROM source_rights_events WHERE source_id IN (SELECT value FROM json_each(?))', JSON.stringify(sources.map((s) => s.sourceId)))
    : [];
  const fingerprints = {};
  let unresolved = false;
  for (const s of sources) {
    fingerprints[s.sourceId] = await sourceFingerprint(s);
    const mine = events.filter((e) => e.source_id === s.sourceId);
    if (!allowed.includes(s.rights?.status ?? 'unknown') || !mine.length || mine.some((e) => e.source_fingerprint_sha256 !== fingerprints[s.sourceId])) unresolved = true;
  }
  return { unresolved, fingerprints, eventCount: events.length };
}

function assertions(db, list) {
  return list.map(([code, condition, ...params]) => db.prepare(`INSERT INTO mlos_batch_assertions (code, ok) SELECT ?, CASE WHEN ${condition} THEN 1 ELSE 0 END`).bind(code, ...params));
}
// Rights events for these sources are exactly the ones checked (same count, same fingerprints).
function rightsAssertion(state) {
  const fp = JSON.stringify(state.fingerprints);
  return ['rights_unchanged',
    `(SELECT count(*) FROM source_rights_events e JOIN json_each(?) j ON j.key = e.source_id) = ?
     AND NOT EXISTS (SELECT 1 FROM source_rights_events e JOIN json_each(?) j ON j.key = e.source_id WHERE e.source_fingerprint_sha256 <> j.value)`,
    fp, state.eventCount, fp];
}

async function runBatch(db, statements, recheck) {
  try { await db.batch(statements); } catch (error) {
    if (!String(error?.message).includes('batch_assertion_failed')) throw error;
    await recheck(); // throws the precise PublishError if a check now fails
    throw new PublishError('publication_conflict_retry');
  }
}

async function questionChecks(db, questionVersionId) {
  const { version: catalogVersion, body } = await readCatalog(db);
  const q = body.questions.find((x) => x.questionVersionId === questionVersionId);
  if (!q) throw new PublishError('unknown_question_version');
  if (q.status !== 'verified') throw new PublishError('question_not_verified');
  const wanted = new Set(q.sourceIds);
  const sources = body.sources.filter((s) => wanted.has(s.sourceId)).sort((a, b) => pgTextCompare(a.sourceId, b.sourceId));
  if (sources.length !== q.sourceIds.length) throw new PublishError('publication_sources_missing');
  const rights = await rightsState(db, sources, QUESTION_RIGHTS_OK);
  if (rights.unresolved) throw new PublishError('publication_rights_unresolved');
  const events = await rows(db, 'SELECT review_kind, decision, target_sha256 FROM content_review_events WHERE question_version_id = ?', questionVersionId);
  const links = await loadMediaLinks(db, questionVersionId);
  const hashes = {};
  for (const k of KINDS) hashes[k] = await questionReviewSha256(q, body.sources, mediaReviewTarget(links, k), k);
  const matching = events.filter((e) => e.target_sha256 === hashes[e.review_kind]).length;
  if (events.length !== 3 || events.filter((e) => e.decision === 'approved').length !== 3 || matching !== 3) throw new PublishError('publication_review_evidence_invalid');
  if (body.questions.some((x) => x.questionId === q.questionId && x.version > q.version && x.publishedAt !== null)) throw new PublishError('newer_version_already_published');
  return { q, catalogVersion, rights };
}

// publish_verified_content. Returns { question_version_id, published_at, catalog_version }.
export async function publishVerifiedContent(db, questionVersionId, { now = new Date() } = {}) {
  const { q, catalogVersion, rights } = await questionChecks(db, questionVersionId);
  const publishedAt = now.toISOString();
  await runBatch(db, [
    // Any catalog change (status, reviews, sources, other versions) moves the version, so this one
    // assertion covers everything questionChecks read from the catalog and review events.
    ...assertions(db, [['catalog_unchanged', '(SELECT version FROM catalog_meta WHERE id = 1) = ?', catalogVersion], rightsAssertion(rights)]),
    db.prepare("UPDATE catalog_questions SET status = 'retired' WHERE question_id = ? AND status = 'published' AND question_version_id <> ?").bind(q.questionId, questionVersionId),
    db.prepare("UPDATE catalog_questions SET status = 'published', published_at = ? WHERE question_version_id = ?").bind(publishedAt, questionVersionId),
    db.prepare('UPDATE catalog_meta SET version = version + 1, updated_at = ? WHERE id = 1').bind(publishedAt),
  ], () => questionChecks(db, questionVersionId));
  return { question_version_id: questionVersionId, published_at: publishedAt, catalog_version: catalogVersion + 1 };
}

async function noteChecks(db, noteVersionId) {
  const row = await db.prepare('SELECT * FROM neural_canonical_note_versions WHERE id = ?').bind(noteVersionId).first();
  if (!row) throw new PublishError('neural_note_unknown');
  if (row.status !== 'verified') throw new PublishError('neural_note_not_verified');
  const newer = await db.prepare("SELECT 1 AS x FROM neural_canonical_note_versions WHERE concept_id = ? AND version > ? AND status = 'published'").bind(row.concept_id, row.version).first();
  if (newer) throw new PublishError('newer_note_version_already_published');
  const note = { ...row, source_ids: parsePgJson(row.source_ids), provenance: parsePgJson(row.provenance) };
  const { version: catalogVersion, body } = await readCatalog(db);
  const wanted = new Set(note.source_ids);
  const rights = await rightsState(db, body.sources.filter((s) => wanted.has(s.sourceId)), NOTE_RIGHTS_OK);
  if (rights.unresolved) throw new PublishError('publication_rights_unresolved');
  const hashes = {};
  for (const k of KINDS) {
    const e = await db.prepare("SELECT decision, target_sha256 FROM content_review_events WHERE target_type = 'neural_note_version' AND target_id = ? AND review_kind = ?").bind(noteVersionId, k).first();
    let current;
    try { current = await noteReviewSha256(note, body.sources, k); } catch (err) { throw new PublishError(err.message); }
    if (!e || e.decision !== 'approved' || e.target_sha256 !== current) throw new PublishError('publication_review_evidence_invalid');
    hashes[k] = current;
  }
  return { row, catalogVersion, rights, hashes };
}

// publish_verified_neural_note. Returns the same object Postgres returned.
export async function publishVerifiedNeuralNote(db, noteVersionId, { now = new Date() } = {}) {
  const { row, catalogVersion, rights, hashes } = await noteChecks(db, noteVersionId);
  const publishedAt = now.toISOString();
  await runBatch(db, [
    ...assertions(db, [
      ['note_still_verified', "(SELECT status FROM neural_canonical_note_versions WHERE id = ?) = 'verified'", noteVersionId],
      ['no_newer_published', "NOT EXISTS (SELECT 1 FROM neural_canonical_note_versions WHERE concept_id = ? AND version > ? AND status = 'published')", row.concept_id, row.version],
      ['reviews_unchanged', `(SELECT count(*) FROM content_review_events WHERE target_type = 'neural_note_version' AND target_id = ? AND decision = 'approved'
         AND ((review_kind = 'medical' AND target_sha256 = ?) OR (review_kind = 'references' AND target_sha256 = ?) OR (review_kind = 'rights' AND target_sha256 = ?))) = 3`,
      noteVersionId, hashes.medical, hashes.references, hashes.rights],
      ['catalog_unchanged', '(SELECT version FROM catalog_meta WHERE id = 1) = ?', catalogVersion],
      rightsAssertion(rights),
    ]),
    db.prepare("UPDATE neural_canonical_note_versions SET status = 'retired' WHERE concept_id = ? AND status = 'published' AND id <> ?").bind(row.concept_id, noteVersionId),
    db.prepare("UPDATE neural_canonical_note_versions SET status = 'published', published_at = ? WHERE id = ?").bind(publishedAt, noteVersionId),
  ], () => noteChecks(db, noteVersionId));
  return { noteVersionId, conceptId: row.concept_id, version: row.version, status: 'published', publishedAt, contentSha256: row.content_sha256 };
}
