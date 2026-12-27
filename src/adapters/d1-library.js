// Library imports on D1 (ADR-163): stage (content_library_stage_v1), publish
// (content_library_review_publish_v2 chain) and widen (content_library_widen_audience_v1).
// The publish is planned in memory (src/domain/library-publish.js) and written as one
// D1 batch that starts with assertions, so it is all-or-nothing and refused if the
// catalog, the import or the concepts' notes changed after it was planned.
import { readCatalog } from './d1-catalog.js';
import { isContentAdmin, hasActiveReviewerGrant } from './d1-content-access.js';
import { parsePgJson, pgJsonbText, sha256Hex } from '../domain/pg-jsonb.js';
import { validateManifestPg, ManifestError } from '../domain/library-manifest-pg.js';
import { validateImport } from '../domain/content-library.js';
import { planLibraryPublish, LibraryError } from '../domain/library-publish.js';
import { pgTextCompare } from '../domain/review-targets.js';

export { LibraryError };
async function rows(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results; }
const parse = (t) => (t == null ? null : parsePgJson(t));

// content_library_stage_v1. `manifest` must come from parsePgJson (numbers kept as written).
export async function stageImport(db, manifest, submitter) {
  if (submitter != null && !(await isContentAdmin(db, submitter))) throw new LibraryError('content_admin_required');
  try { validateImport(JSON.parse(pgJsonbText(manifest))); validateManifestPg(manifest); } catch (e) {
    if (e instanceof ManifestError || e instanceof TypeError || e instanceof SyntaxError) throw new LibraryError('manifest_invalid');
    throw e;
  }
  const canonical = pgJsonbText(manifest);
  const digest = await sha256Hex(canonical);
  await db.prepare('INSERT INTO content_library_imports (import_id, manifest, digest, submitted_by) VALUES (?, ?, ?, ?) ON CONFLICT (import_id) DO NOTHING').bind(manifest.importId, canonical, digest, submitter ?? null).run();
  const row = await db.prepare('SELECT import_id, digest, status FROM content_library_imports WHERE import_id = ?').bind(manifest.importId).first();
  if (row.digest !== digest) throw new LibraryError('import_payload_conflict');
  return { contractId: 'content-library-stage-v1', importId: row.import_id, digest: row.digest, status: row.status, publicationAuthority: false };
}

async function loadState(db, importId, reviewer, now) {
  const imp = await db.prepare('SELECT import_id, manifest, digest, status, receipt FROM content_library_imports WHERE import_id = ?').bind(importId).first();
  const catalog = await readCatalog(db);
  const manifest = imp ? parsePgJson(imp.manifest) : null;
  const conceptIds = manifest?.concepts?.map((c) => c.conceptId) ?? [];
  const noteConcepts = [...new Set(manifest?.notes?.map((n) => n.conceptId) ?? [])];
  // D1 allows 100 bound values per statement; lists go in as one JSON value.
  const grants = new Set();
  if (reviewer) for (const k of ['medical', 'references', 'rights']) if (await hasActiveReviewerGrant(db, reviewer, k, now)) grants.add(k);
  const latest = await db.prepare('SELECT audience FROM content_library_audience_events WHERE import_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1').bind(importId).first();
  return {
    importRow: imp ? { ...imp, manifest, receipt: parse(imp.receipt) } : null,
    catalog,
    rightsEvents: await rows(db, 'SELECT source_id, source_fingerprint_sha256 FROM source_rights_events'),
    conceptMeta: new Map((await rows(db, 'SELECT concept_id, classification FROM content_library_concept_metadata WHERE concept_id IN (SELECT value FROM json_each(?))', JSON.stringify(conceptIds))).map((r) => [r.concept_id, parse(r.classification)])),
    questionMeta: new Map((await rows(db, 'SELECT * FROM content_library_question_metadata')).map((r) => [r.question_id, { origins: parse(r.origins), concept_links: parse(r.concept_links), concept_links_version_id: r.concept_links_version_id, classification: parse(r.classification), intelligence: parse(r.intelligence) }])),
    notes: (await rows(db, 'SELECT * FROM neural_canonical_note_versions WHERE concept_id IN (SELECT value FROM json_each(?))', JSON.stringify(noteConcepts))).map((n) => ({ ...n, source_ids: parse(n.source_ids), provenance: parse(n.provenance) })),
    reviewEvents: await rows(db, "SELECT question_version_id FROM content_review_events WHERE target_type = 'question_version'"),
    isAdmin: reviewer ? await isContentAdmin(db, reviewer) : false,
    grants,
    latestAudience: latest?.audience ?? null,
  };
}

const assert = (db, code, condition, ...params) => db.prepare(`INSERT INTO mlos_batch_assertions (code, ok) SELECT ?, CASE WHEN ${condition} THEN 1 ELSE 0 END`).bind(code, ...params);

export async function publishImport(db, input, { now = new Date(), newId = () => crypto.randomUUID() } = {}) {
  const state = await loadState(db, input.importId, input.reviewer, now);
  const plan = await planLibraryPublish(state, input, { now, newId });
  if (plan.alreadyPublished) return plan.receipt;
  const { out } = plan;
  const at = now.toISOString();
  const noteState = {};
  for (const n of state.notes) {
    const cur = noteState[n.concept_id] ?? [0, ''];
    noteState[n.concept_id] = [Math.max(cur[0], n.version), n.status === 'published' ? n.id : cur[1]];
  }
  for (const c of new Set(state.importRow.manifest.notes.map((n) => n.conceptId))) noteState[c] ??= [0, ''];
  const st = [
    assert(db, 'catalog_unchanged', '(SELECT version FROM catalog_meta WHERE id = 1) = ?', state.catalog.version),
    assert(db, 'import_unchanged', "EXISTS (SELECT 1 FROM content_library_imports WHERE import_id = ? AND digest = ? AND status <> 'published')", input.importId, state.importRow.digest),
    assert(db, 'notes_unchanged', `NOT EXISTS (SELECT 1 FROM json_each(?) j WHERE
        coalesce((SELECT max(version) FROM neural_canonical_note_versions WHERE concept_id = j.key), 0) <> json_extract(j.value, '$[0]')
        OR coalesce((SELECT id FROM neural_canonical_note_versions WHERE concept_id = j.key AND status = 'published'), '') <> json_extract(j.value, '$[1]'))`, JSON.stringify(noteState)),
  ];
  const maxPos = async (table) => ((await db.prepare(`SELECT coalesce(max(position), -1) AS p FROM ${table}`).bind().first()).p);
  let cpos = await maxPos('catalog_concepts'); let spos = await maxPos('catalog_sources'); let qpos = await maxPos('catalog_questions');
  for (const c of out.conceptsAdded) st.push(db.prepare('INSERT INTO catalog_concepts (concept_id, position, label, aliases, subject_tags) VALUES (?,?,?,?,?)').bind(c.conceptId, ++cpos, c.label, JSON.stringify(c.aliases), JSON.stringify(c.subjectTags)));
  for (const id of plan.touchedConcepts) st.push(db.prepare('INSERT INTO content_library_concept_metadata (concept_id, classification) VALUES (?, ?) ON CONFLICT (concept_id) DO UPDATE SET classification = excluded.classification').bind(id, pgJsonbText(plan.conceptMeta.get(id))));
  for (const s of out.sourcesAdded) st.push(db.prepare('INSERT INTO catalog_sources (source_id, position, title, url, version, rights_status, rights_evidence) VALUES (?,?,?,?,?,?,?)').bind(s.sourceId, ++spos, s.title, s.url, s.version, s.rights.status, s.rights.evidence));
  for (const [sid, r] of out.sourceRights) st.push(db.prepare('UPDATE catalog_sources SET rights_status = ?, rights_evidence = ? WHERE source_id = ?').bind(r.status, r.evidence, sid));
  for (const e of out.rightsEventsAdded) st.push(db.prepare('INSERT INTO source_rights_events (id, source_id, reviewer_id, rights_status, evidence, source_fingerprint_sha256, reviewed_at) VALUES (?,?,?,?,?,?,?)').bind(e.id, e.source_id, e.reviewer_id, e.rights_status, e.evidence, e.source_fingerprint_sha256, e.reviewed_at));
  for (const q of out.questionsAdded) {
    st.push(db.prepare("INSERT INTO catalog_questions (question_version_id, position, question_id, version, supersedes, author_id, change_reason, stem, options, answer_option_id, explanation, provenance, status, published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'in_review',NULL)")
      .bind(q.questionVersionId, ++qpos, q.questionId, q.version, q.supersedes, q.authorId, q.changeReason, q.stem, pgJsonbText(q.options), q.answerOptionId, q.explanation, pgJsonbText(q.provenance)));
    q.conceptLinks.forEach((l, k) => st.push(db.prepare('INSERT INTO catalog_question_concepts (question_version_id, position, concept_id, role) VALUES (?,?,?,?)').bind(q.questionVersionId, k, l.conceptId, l.role)));
    q.sourceIds.forEach((sid, k) => st.push(db.prepare('INSERT INTO catalog_question_sources (question_version_id, position, source_id) VALUES (?,?,?)').bind(q.questionVersionId, k, sid)));
  }
  for (const e of out.reviewEventsAdded.filter((x) => x.target_type === 'question_version')) st.push(reviewInsert(db, e));
  for (const q of out.questionsAdded) {
    const fin = plan.finalQuestions.get(q.questionVersionId);
    st.push(db.prepare('UPDATE catalog_questions SET status = ?, published_at = ? WHERE question_version_id = ?').bind(fin.status, fin.publishedAt, q.questionVersionId));
  }
  for (const qid of new Set(plan.touchedQuestions)) {
    const mm = plan.questionMeta.get(qid);
    st.push(db.prepare(`INSERT INTO content_library_question_metadata (question_id, origins, concept_links, concept_links_version_id, classification, intelligence) VALUES (?,?,?,?,?,?)
      ON CONFLICT (question_id) DO UPDATE SET origins = excluded.origins, concept_links = excluded.concept_links, concept_links_version_id = excluded.concept_links_version_id, classification = excluded.classification, intelligence = excluded.intelligence`)
      .bind(qid, pgJsonbText(mm.origins), pgJsonbText(mm.concept_links), mm.concept_links_version_id, pgJsonbText(mm.classification), mm.intelligence == null ? null : pgJsonbText(mm.intelligence)));
  }
  for (const n of out.notesAdded) {
    st.push(db.prepare("INSERT INTO neural_canonical_note_versions (id, concept_id, version, supersedes_id, title, body_markdown, source_ids, status, content_sha256, created_at, published_at, author_id, provenance) VALUES (?,?,?,?,?,?,?,'in_review',?,?,NULL,?,?)")
      .bind(n.id, n.concept_id, n.version, n.supersedes_id, n.title, n.body_markdown, pgJsonbText(n.source_ids), n.content_sha256, n.created_at, n.author_id, pgJsonbText(n.provenance)));
  }
  for (const e of out.reviewEventsAdded.filter((x) => x.target_type === 'neural_note_version')) st.push(reviewInsert(db, e));
  for (const id of out.noteRetired) st.push(db.prepare("UPDATE neural_canonical_note_versions SET status = 'retired' WHERE id = ?").bind(id));
  for (const n of out.notesAdded) st.push(db.prepare("UPDATE neural_canonical_note_versions SET status = 'published', published_at = ? WHERE id = ?").bind(n.published_at, n.id));
  for (const l of out.noteLinks) st.push(db.prepare('INSERT INTO content_library_note_question_links (note_version_id, question_id, relation, section) VALUES (?,?,?,?) ON CONFLICT DO NOTHING').bind(l.note_version_id, l.question_id, l.relation, l.section));
  for (const a of out.audienceEvents) st.push(db.prepare('INSERT INTO content_library_audience_events (id, import_id, question_version_id, audience, actor_id, recorded_at) VALUES (?,?,?,?,?,?)').bind(a.id, a.import_id, a.question_version_id, a.audience, a.actor_id, a.recorded_at));
  st.push(db.prepare("UPDATE content_library_imports SET status = 'published', receipt = ? WHERE import_id = ?").bind(pgJsonbText(plan.storedReceipt), input.importId));
  st.push(db.prepare('UPDATE catalog_meta SET version = ?, updated_at = ? WHERE id = 1').bind(plan.finalCatalogVersion, at));
  try { await db.batch(st); } catch (error) {
    if (String(error?.message).includes('batch_assertion_failed')) throw new LibraryError('publication_conflict_retry');
    if (/UNIQUE constraint failed/.test(String(error?.message))) throw new LibraryError('import_publication_failed');
    throw error;
  }
  return plan.receipt;
}

function reviewInsert(db, e) {
  return db.prepare('INSERT INTO content_review_events (id, question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(e.id, e.question_version_id, e.review_kind, e.reviewer_id, e.decision, e.notes, e.target_sha256, e.reviewed_at, e.target_type, e.target_id);
}

// content_library_widen_audience_v1
export async function widenAudience(db, importId, actor, { now = new Date(), newId = () => crypto.randomUUID() } = {}) {
  if (!actor || !(await isContentAdmin(db, actor))) throw new LibraryError('content_admin_required');
  const imp = await db.prepare("SELECT 1 AS x FROM content_library_imports WHERE import_id = ? AND status = 'published'").bind(importId).first();
  if (!imp) throw new LibraryError('import_not_found');
  const previews = await rows(db, `SELECT q.question_version_id, q.question_id, q.provenance,
    EXISTS(SELECT 1 FROM catalog_question_sources s WHERE s.question_version_id=q.question_version_id) has_sources
    FROM catalog_questions q WHERE q.author_id = ? AND q.status = 'admin_preview'`, `import-source:${importId}`);
  if (previews.some(r => /^UPYQ-/i.test(r.question_id) || (JSON.parse(r.provenance).kind === 'recalled_pyq' && !r.has_sources))) throw new LibraryError('question_identity_conflict');
  const ids = previews.map((r) => r.question_version_id).sort(pgTextCompare);
  const at = now.toISOString();
  const { version } = await db.prepare('SELECT version FROM catalog_meta WHERE id = 1').bind().first();
  const st = [assert(db, 'catalog_unchanged', '(SELECT version FROM catalog_meta WHERE id = 1) = ?', version),
    assert(db, 'generic_widen_authority', `NOT EXISTS (SELECT 1 FROM json_each(?) j
      LEFT JOIN catalog_questions q ON q.question_version_id=j.value
      WHERE q.question_version_id IS NULL OR q.status <> 'admin_preview' OR q.author_id <> ?
        OR lower(q.question_id) LIKE 'upyq-%' OR (json_extract(q.provenance,'$.kind')='recalled_pyq'
          AND NOT EXISTS(SELECT 1 FROM catalog_question_sources s WHERE s.question_version_id=q.question_version_id)))`, JSON.stringify(ids), `import-source:${importId}`)];
  if (ids.length) {
    st.push(db.prepare("UPDATE catalog_questions SET status = 'published' WHERE status = 'admin_preview' AND question_version_id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)));
    st.push(db.prepare('UPDATE catalog_meta SET version = version + 1, updated_at = ? WHERE id = 1').bind(at));
  }
  for (const id of ids) st.push(db.prepare("INSERT INTO content_library_audience_events (id, import_id, question_version_id, audience, actor_id, recorded_at) VALUES (?, ?, ?, 'all-learners', ?, ?)").bind(newId(), importId, id, actor, at));
  try { await db.batch(st); } catch (error) {
    if (String(error?.message).includes('batch_assertion_failed')) throw new LibraryError('audience_change_conflict_retry');
    throw error;
  }
  return { importId, audience: 'all-learners', widenedQuestionCount: ids.length };
}
