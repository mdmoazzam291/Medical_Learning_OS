// Published question list on D1 (ADR-160): one row per concept, source and
// question version instead of Postgres study_catalog's single JSON row.
// readCatalog rebuilds the exact old JSON shape and passes it through the
// existing validateCatalog, so every reader keeps the same contract.
// `db` is a D1 binding or the node:sqlite stand-in used in tests.
import { validateCatalog } from '../domain/content.js';

const REVIEW_ORDER = { medical: 1, references: 2, rights: 3 };

// Statements that load a whole catalog body (used by the copy from Postgres).
// Reviews are not written here: they come from content_review_events, which
// is copied as its own table. checkCatalogReviews proves the two agree.
export function catalogLoadStatements(body, { version, updatedAt }) {
  validateCatalog({ ...body, questions: body.questions.map((q) => (q.status === 'admin_preview' ? { ...q, status: 'retired' } : q)) });
  const catalog = structuredClone(body);
  const st = [];
  catalog.concepts.forEach((c, i) => st.push({ sql: 'INSERT INTO catalog_concepts (concept_id, position, label, aliases, subject_tags) VALUES (?,?,?,?,?)', params: [c.conceptId, i, c.label, JSON.stringify(c.aliases), JSON.stringify(c.subjectTags)] }));
  catalog.sources.forEach((s, i) => st.push({ sql: 'INSERT INTO catalog_sources (source_id, position, title, url, version, rights_status, rights_evidence) VALUES (?,?,?,?,?,?,?)', params: [s.sourceId, i, s.title, s.url, s.version, s.rights.status, s.rights.evidence] }));
  // Earlier versions first so the supersedes reference always exists.
  const ordered = catalog.questions.map((q, i) => ({ q, i })).sort((a, b) => a.q.version - b.q.version || a.i - b.i);
  for (const { q, i } of ordered) {
    st.push({ sql: 'INSERT INTO catalog_questions (question_version_id, position, question_id, version, supersedes, author_id, change_reason, stem, options, answer_option_id, explanation, provenance, status, published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      params: [q.questionVersionId, i, q.questionId, q.version, q.supersedes, q.authorId, q.changeReason, q.stem, JSON.stringify(q.options), q.answerOptionId, q.explanation, JSON.stringify(q.provenance), q.status, q.publishedAt] });
    q.conceptLinks.forEach((l, k) => st.push({ sql: 'INSERT INTO catalog_question_concepts (question_version_id, position, concept_id, role) VALUES (?,?,?,?)', params: [q.questionVersionId, k, l.conceptId, l.role] }));
    q.sourceIds.forEach((sid, k) => st.push({ sql: 'INSERT INTO catalog_question_sources (question_version_id, position, source_id) VALUES (?,?,?)', params: [q.questionVersionId, k, sid] }));
  }
  st.push({ sql: 'UPDATE catalog_meta SET version = ?, updated_at = ? WHERE id = 1', params: [version, updatedAt] });
  return st;
}

export async function runStatements(db, statements) {
  return db.batch(statements.map((s) => db.prepare(s.sql).bind(...s.params)));
}

async function all(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results; }

// body->'concepts' of the published list, in its original order.
export async function readCatalogConcepts(db) {
  return (await all(db, 'SELECT * FROM catalog_concepts ORDER BY position')).map((c) => ({ conceptId: c.concept_id, label: c.label, aliases: JSON.parse(c.aliases), subjectTags: JSON.parse(c.subject_tags) }));
}

// ADR-185: readCatalog() is called on most requests and reads every catalog and review row. The
// Worker keeps the rebuilt catalog in memory per database binding and re-reads it only when
// mlos_catalog_generation changes (triggers bump it on any write to the tables read here), so a
// request costs one row read. Without the counter table (before 0006 is applied) it reads every time.
const CACHE = new WeakMap();
export async function readCatalog(db) {
  let gen = null;
  try { gen = (await db.prepare('SELECT gen FROM mlos_catalog_generation WHERE id = 1').bind().first())?.gen ?? null; } catch { gen = null; }
  if (gen === null) return readCatalogFresh(db);
  const hit = CACHE.get(db);
  if (hit && hit.gen === gen) return structuredClone(hit.value);
  const value = await readCatalogFresh(db);
  const after = (await db.prepare('SELECT gen FROM mlos_catalog_generation WHERE id = 1').bind().first())?.gen ?? null;
  if (after === gen) CACHE.set(db, { gen, value: structuredClone(value) }); // a write landed mid-read: do not cache
  return value;
}

// Rebuilds { schemaVersion, concepts, sources, questions } in the original order.
export async function readCatalogFresh(db) {
  const meta = await db.prepare('SELECT schema_version, version, updated_at FROM catalog_meta WHERE id = 1').bind().first();
  const concepts = await readCatalogConcepts(db);
  const sources = (await all(db, 'SELECT * FROM catalog_sources ORDER BY position')).map((s) => ({ sourceId: s.source_id, title: s.title, url: s.url, version: s.version, rights: { status: s.rights_status, evidence: s.rights_evidence } }));
  const links = new Map(); const srcs = new Map(); const reviews = new Map();
  for (const l of await all(db, 'SELECT question_version_id, concept_id, role FROM catalog_question_concepts ORDER BY question_version_id, position')) {
    if (!links.has(l.question_version_id)) links.set(l.question_version_id, []);
    links.get(l.question_version_id).push({ conceptId: l.concept_id, role: l.role });
  }
  for (const s of await all(db, 'SELECT question_version_id, source_id FROM catalog_question_sources ORDER BY question_version_id, position')) {
    if (!srcs.has(s.question_version_id)) srcs.set(s.question_version_id, []);
    srcs.get(s.question_version_id).push(s.source_id);
  }
  for (const r of await all(db, "SELECT question_version_id, review_kind, reviewer_id, reviewed_at, decision, notes FROM content_review_events WHERE target_type = 'question_version'")) {
    if (!reviews.has(r.question_version_id)) reviews.set(r.question_version_id, []);
    reviews.get(r.question_version_id).push({ kind: r.review_kind, reviewerId: r.reviewer_id, reviewedAt: r.reviewed_at, decision: r.decision, notes: r.notes });
  }
  const questions = (await all(db, 'SELECT * FROM catalog_questions ORDER BY position')).map((q) => ({
    questionId: q.question_id, questionVersionId: q.question_version_id, version: q.version, supersedes: q.supersedes,
    authorId: q.author_id, changeReason: q.change_reason, stem: q.stem, options: JSON.parse(q.options),
    answerOptionId: q.answer_option_id, explanation: q.explanation, conceptLinks: links.get(q.question_version_id) ?? [],
    sourceIds: srcs.get(q.question_version_id) ?? [], provenance: JSON.parse(q.provenance), status: q.status,
    reviews: (reviews.get(q.question_version_id) ?? []).sort((a, b) => (REVIEW_ORDER[a.kind] ?? 9) - (REVIEW_ORDER[b.kind] ?? 9)),
    publishedAt: q.published_at,
  }));
  const body = { schemaVersion: meta.schema_version, concepts, sources, questions };
  // validateCatalog predates ADR-147's admin_preview status. An admin_preview question is a
  // published version held back from learners, so it is checked with the same rules as a
  // retired one (reviews approved, publication time set, rights resolved) and returned as is.
  validateCatalog({ ...body, questions: questions.map((q) => (q.status === 'admin_preview' ? { ...q, status: 'retired' } : q)) });
  return { version: meta.version, updatedAt: meta.updated_at, body: structuredClone(body) };
}

// Copy check: the reviews embedded in the old JSON must equal content_review_events.
// Returns the question versions whose reviews differ (empty = consistent).
export function catalogReviewMismatches(oldBody, rebuiltBody) {
  const key = (q) => JSON.stringify([...q.reviews].sort((a, b) => (REVIEW_ORDER[a.kind] ?? 9) - (REVIEW_ORDER[b.kind] ?? 9)));
  const rebuilt = new Map(rebuiltBody.questions.map((q) => [q.questionVersionId, key(q)]));
  return oldBody.questions.filter((q) => rebuilt.get(q.questionVersionId) !== key(q)).map((q) => q.questionVersionId);
}
