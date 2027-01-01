// ADR-200: promote stored recalled PYQs (ADR-199) into the learner catalogue as admin_preview (Admin only,
// ADR-147/151). One D1 batch per call, so a call writes everything or nothing. The whole catalogue that would
// result is validated first: readCatalog validates on every read, and a bad row would break it for everyone.
// Idempotent per question id: a question already in catalog_questions is reported and left alone.
import { validateCatalog } from '../domain/content.js';
import { readCatalogFresh } from './d1-catalog.js';
import { questionImagesWithFlags, flaggedExpr } from './d1-recalled-image-flags.js';
import { recalledCatalogEntry, catalogConceptFromIdentity, recalledPracticeHold } from '../domain/recalled-release.js';
import { applyRecalledEdit, RecalledEditError } from '../domain/recalled-edit.js';
import { normalizeExplanationSource, explanationSourceCleared, EXPLANATION_CLEARANCES, validateRecalledQuestion } from '../domain/recalled-question.js';
import { documentImages } from '../domain/recalled-images.js';
import { releaseReviewState, reviewSummaries } from './d1-recalled-review.js';

// ADR-220: a stored explanation source (NULL before migration 0018 means unknown).
const parseSource = (raw) => { try { return (raw ? normalizeExplanationSource(JSON.parse(raw)) : null) ?? { kind: 'unknown' }; } catch { return { kind: 'unknown' }; } };

export class RecalledReleaseError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new RecalledReleaseError(code); };
export const PROMOTE_LIMIT = 100;
const ID = /^UPYQ-[0-9a-f]{6,34}$/;

async function all(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results ?? []; }
const inList = (n) => Array.from({ length: n }, () => '?').join(',');
// Stored document and denormalized links must agree; no automatic repair or semantic promotion.
const DRAFT_LINKS = alias => `(SELECT json_group_array(json_array(concept_id,role,fit)) FROM
  (SELECT concept_id,role,fit FROM content_recalled_question_concepts WHERE question_id=${alias}.question_id ORDER BY concept_id))`;
const linksAgree = (doc, links) => {
  try {
    const proposed = doc.concepts.map(c=>[c.conceptId,c.role,c.fit]).sort((a,b)=>a[0].localeCompare(b[0]));
    return JSON.stringify(proposed)===JSON.stringify(JSON.parse(links));
  } catch { return false; }
};

// Admin draft practice is a read-only projection, not the stored intake bit or catalogue release.
const PRACTICE_UNKNOWN_LINKS = `(SELECT count(*) FROM content_recalled_question_concepts c WHERE c.question_id=d.question_id AND NOT EXISTS
    (SELECT 1 FROM content_concept_identity_names n WHERE n.concept_id=c.concept_id))`;
const PRACTICE_CONCEPT = `(SELECT json_extract(i.accepted_document,'$.label') FROM content_recalled_question_concepts c
    JOIN content_concept_current_identities i ON i.concept_id=c.concept_id WHERE c.question_id=d.question_id AND c.role='primary' LIMIT 1)`;
const PRACTICE_SELECT = `SELECT d.question_id, d.subject, d.document, d.practice_eligible, ${DRAFT_LINKS('d')} links,
  ${PRACTICE_UNKNOWN_LINKS} unknown_links, ${PRACTICE_CONCEPT} concept
  FROM content_recalled_question_drafts d`;

// CASE is lazy in SQLite. A stored hold can never become practice-eligible,
// so omit correlated validation lookups for those rows in list/count projections.
// Detail inspection still reads the complete original projection.
const candidateOnly = expr => `CASE WHEN d.practice_eligible=1 THEN ${expr} END`;
const PRACTICE_COUNT_SELECT = `SELECT d.question_id, d.subject, ${candidateOnly('d.document')} document, d.practice_eligible,
  ${candidateOnly(DRAFT_LINKS('d'))} links, ${candidateOnly(PRACTICE_UNKNOWN_LINKS)} unknown_links
  FROM content_recalled_question_drafts d`;
// Preserve the list's concept label even for held rows that have a primary
// relationship; skip the expensive current-identity view when none exists.
const PRACTICE_SUBJECT_SELECT = `SELECT d.question_id, d.subject, d.document, d.practice_eligible,
  ${candidateOnly(DRAFT_LINKS('d'))} links, ${candidateOnly(PRACTICE_UNKNOWN_LINKS)} unknown_links,
  CASE WHEN EXISTS (SELECT 1 FROM content_recalled_question_concepts c
    WHERE c.question_id=d.question_id AND c.role='primary') THEN ${PRACTICE_CONCEPT} END concept
  FROM content_recalled_question_drafts d`;
function draftPractice(row, uploaded) {
  try {
    const doc = JSON.parse(row.document);
    validateRecalledQuestion(doc);
    if (doc.id !== row.question_id || doc.subject !== row.subject) return 'invalid_stored_draft';
    if (row.practice_eligible !== 1) return 'not_practice_eligible';
    if (!linksAgree(doc, row.links)) return 'draft_link_mismatch';
    if (row.unknown_links !== 0) return 'draft_concept_unknown';
    const hold = recalledPracticeHold(doc);
    if (hold) return hold;
    const images = documentImages(doc);
    if (images.some(i => !uploaded.has(i.assetPath))) return 'images_pending';
    // The legacy draft-only pilot displays placeholders, not image bytes. Do not
    // score image-dependent drafts there, even when media is registered.
    if (images.length) return 'practice_media_not_rendered';
    return null;
  } catch { return 'invalid_stored_draft'; }
}

export async function readRecalledDraftPractice(db, { id = null, subject = null } = {}) {
  const uploaded = new Set((await all(db, 'SELECT asset_path FROM content_recalled_question_images')).map(r => r.asset_path));
  if (id) {
    const row = await db.prepare(PRACTICE_SELECT + ' WHERE d.question_id=?').bind(id).first();
    return row ? { row, practiceHoldReason: draftPractice(row, uploaded) } : null;
  }
  if (subject) {
    const rows = await all(db, PRACTICE_SUBJECT_SELECT + ' WHERE d.subject=? ORDER BY d.question_id LIMIT 800', subject);
    return rows.map(row => {
      const practiceHoldReason = draftPractice(row, uploaded);
      return { id:row.question_id, label:JSON.parse(row.document)?.label ?? null, concept:row.concept,
        eligible:practiceHoldReason === null, practiceHoldReason };
    });
  }
  // Bound intermediate memory, preserve exact subject counts (not the 800-item list cap).
  const counts = new Map();
  let after = '';
  for (;;) {
    const rows = await all(db, PRACTICE_COUNT_SELECT + ' WHERE d.question_id>? ORDER BY d.question_id LIMIT 250', after);
    for (const row of rows) {
      const count = counts.get(row.subject) ?? { subject: row.subject, total: 0, eligible: 0 };
      count.total++;
      if (row.practice_eligible === 1 && draftPractice(row, uploaded) === null) count.eligible++;
      counts.set(row.subject, count);
    }
    if (rows.length < 250) break;
    after = rows[rows.length - 1].question_id;
  }
  return [...counts.values()].sort((a,b) => a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : 0);
}

export async function promoteRecalledQuestions(db, { ids = null, actor, now }) {
  if (ids !== null && (!Array.isArray(ids) || !ids.length || ids.length > PROMOTE_LIMIT || ids.some((x) => typeof x !== 'string' || !ID.test(x)) || new Set(ids).size !== ids.length)) fail('recalled_promote_invalid');
  const drafts = ids
    ? await all(db, `SELECT d.question_id, d.document, d.practice_eligible, ${DRAFT_LINKS('d')} links FROM content_recalled_question_drafts d WHERE d.question_id IN (${inList(ids.length)}) ORDER BY question_id`, ...ids)
    : await all(db, `SELECT d.question_id, d.document, d.practice_eligible, ${DRAFT_LINKS('d')} links FROM content_recalled_question_drafts d WHERE d.practice_eligible = 1
        AND NOT EXISTS (SELECT 1 FROM catalog_questions q WHERE q.question_id = d.question_id) ORDER BY d.question_id LIMIT ${PROMOTE_LIMIT}`);
  if (ids && drafts.length !== ids.length) {
    const found = new Set(drafts.map((d) => d.question_id));
    return { status: 'recalled_promote_unknown', unknown: ids.filter((x) => !found.has(x)) };
  }
  const uploaded = new Set((await all(db, 'SELECT asset_path FROM content_recalled_question_images')).map((r) => r.asset_path));
  const existing = new Set(drafts.length ? (await all(db, `SELECT DISTINCT question_id FROM catalog_questions WHERE question_id IN (${inList(drafts.length)})`, ...drafts.map((d) => d.question_id))).map((r) => r.question_id) : []);
  const skipped = [], entries = [];
  for (const d of drafts) {
    if (existing.has(d.question_id)) { skipped.push({ id: d.question_id, reason: 'already_promoted' }); continue; }
    if (d.practice_eligible !== 1) { skipped.push({ id: d.question_id, reason: 'not_practice_eligible' }); continue; }
    let doc;
    try { doc = JSON.parse(d.document); validateRecalledQuestion(doc); } catch { skipped.push({id:d.question_id,reason:'invalid_stored_draft'}); continue; }
    if (!linksAgree(doc,d.links)) { skipped.push({id:d.question_id,reason:'draft_link_mismatch'}); continue; }
    const r = recalledCatalogEntry(doc, { actor, now, uploaded });
    if (r.skip) skipped.push({ id: d.question_id, reason: r.skip }); else entries.push(r);
  }
  if (!entries.length) return { status: 'recalled_promoted', promoted: [], newConcepts: 0, skipped };

  const current = await readCatalogFresh(db);
  const inCatalog = new Set(current.body.concepts.map((c) => c.conceptId));
  const needed = [...new Set(entries.flatMap((e) => e.question.conceptLinks.map((l) => l.conceptId)))].filter((c) => !inCatalog.has(c));
  const newConcepts = [];
  if (needed.length) {
    const found = new Map((await all(db, `SELECT concept_id, accepted_document FROM content_concept_current_identities WHERE concept_id IN (${inList(needed.length)})`, ...needed)).map((r) => [r.concept_id, r.accepted_document]));
    for (const id of needed) {
      const row = found.has(id) ? catalogConceptFromIdentity(id, JSON.parse(found.get(id))) : null;
      if (!row) fail('recalled_promote_concept_missing');
      newConcepts.push(row);
    }
  }
  const body = { ...current.body, concepts: [...current.body.concepts, ...newConcepts], questions: [...current.body.questions, ...entries.map((e) => e.question)] };
  try { validateCatalog({ ...body, questions: body.questions.map((q) => (q.status === 'admin_preview' ? { ...q, status: 'retired' } : q)) }); }
  catch { fail('recalled_promote_catalog_invalid'); }

  const st = [];
  const conceptPos = current.body.concepts.length ? (await db.prepare('SELECT coalesce(max(position), -1) + 1 AS p FROM catalog_concepts').first()).p : 0;
  const questionPos = (await db.prepare('SELECT coalesce(max(position), -1) + 1 AS p FROM catalog_questions').first()).p;
  newConcepts.forEach((c, i) => st.push(db.prepare('INSERT INTO catalog_concepts (concept_id, position, label, aliases, subject_tags) VALUES (?,?,?,?,?)')
    .bind(c.conceptId, conceptPos + i, c.label, JSON.stringify(c.aliases), JSON.stringify(c.subjectTags))));
  entries.forEach(({ question: q, teaching: t, images }, i) => {
    const draft = drafts.find((d) => d.question_id === q.questionId);
    // Existing ADR-162 atomic assertion: a concurrent hold or substitution aborts the entire promotion.
    st.push(db.prepare(`INSERT INTO mlos_batch_assertions (code, ok) SELECT 'recalled_promotion_stale', EXISTS (SELECT 1 FROM content_recalled_question_drafts d WHERE question_id=? AND practice_eligible=1 AND document=? AND ${DRAFT_LINKS('d')}=?) AND NOT EXISTS (SELECT 1 FROM catalog_questions WHERE question_id=?)`).bind(q.questionId, draft.document, draft.links, q.questionId));
    st.push(db.prepare('INSERT INTO catalog_questions (question_version_id, position, question_id, version, supersedes, author_id, change_reason, stem, options, answer_option_id, explanation, provenance, status, published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(q.questionVersionId, questionPos + i, q.questionId, q.version, q.supersedes, q.authorId, q.changeReason, q.stem, JSON.stringify(q.options), q.answerOptionId, q.explanation, JSON.stringify(q.provenance), q.status, q.publishedAt));
    q.conceptLinks.forEach((l, k) => st.push(db.prepare('INSERT INTO catalog_question_concepts (question_version_id, position, concept_id, role) VALUES (?,?,?,?)').bind(q.questionVersionId, k, l.conceptId, l.role)));
    st.push(db.prepare('INSERT INTO catalog_question_teaching (question_version_id, label, recalled_in, key_status, key_point, why_correct, distractors, task_type, method, explanation_source, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(q.questionVersionId, t.label, JSON.stringify(t.recalledIn), t.keyStatus, t.keyPoint, t.whyCorrect, JSON.stringify(t.distractors), t.taskType, t.method, JSON.stringify(t.explanationSource), actor, now.toISOString()));
    images.forEach((im) => st.push(db.prepare('INSERT INTO catalog_question_recalled_images (question_version_id, role, position, asset_path) VALUES (?,?,?,?)').bind(q.questionVersionId, im.role, im.position, im.assetPath)));
  });
  st.push(db.prepare('UPDATE catalog_meta SET version = version + 1, updated_at = ? WHERE id = 1').bind(now.toISOString()));
  await db.batch(st);
  return { status: 'recalled_promoted', promoted: entries.map((e) => e.question.questionId), newConcepts: newConcepts.length, skipped };
}

// Teaching fields for one question version (served after an answer, design step 3).
export async function readRecalledTeaching(db, questionVersionId) {
  const r = await db.prepare('SELECT label, recalled_in, key_status, key_point, why_correct, distractors, task_type, explanation_source FROM catalog_question_teaching WHERE question_version_id = ?').bind(questionVersionId).first();
  if (!r) return null;
  // explanationSource is for the Admin edit sheet only; recalledTeachingView never passes it to learners.
  return { label: r.label, recalledIn: JSON.parse(r.recalled_in), keyStatus: r.key_status, keyPoint: r.key_point, whyCorrect: r.why_correct, distractors: JSON.parse(r.distractors), taskType: r.task_type,
    explanationSource: parseSource(r.explanation_source) };
}

// ADR-201: images a question version shows, by role, in order.
export async function readRecalledImages(db, questionVersionId) {
  const rows = await all(db, 'SELECT role, position FROM catalog_question_recalled_images WHERE question_version_id = ? ORDER BY role, position', questionVersionId);
  return { prompt: rows.filter((r) => r.role === 'prompt').length, explanation: rows.filter((r) => r.role === 'explanation').length };
}

// PR B step 1 (ADR-202): save the owner's edit of an Admin-preview recalled question as the next version.
// The previous version is retired (attempts stay tied to it); teaching and images are copied forward; the whole
// resulting catalogue is validated before one atomic batch. `baseVersion` must be the current version.
export async function editRecalledQuestion(db, { questionId, baseVersion, changes, reason, actor, now, creditVisibility=null }) {
  if(creditVisibility!==null && (!creditVisibility || typeof creditVisibility.showReviewerName!=='boolean'||typeof creditVisibility.requestId!=='string'||! /^[0-9a-zA-Z:_@.\-]{1,160}$/.test(creditVisibility.requestId)||! /^[0-9a-f]{64}$/.test(creditVisibility.requestDigest)))fail('recalled_edit_invalid');
  if (typeof questionId !== 'string' || !ID.test(questionId) || !Number.isInteger(baseVersion) || baseVersion < 1) fail('recalled_edit_invalid');
  const current = await readCatalogFresh(db);
  const versions = current.body.questions.filter((q) => q.questionId === questionId);
  if (!versions.length) fail('recalled_edit_not_found');
  const latest = versions.reduce((a, b) => (b.version > a.version ? b : a));
  if (latest.version !== baseVersion) fail('recalled_edit_stale');
  if (latest.status !== 'admin_preview' || latest.provenance?.kind !== 'recalled_pyq' || latest.sourceIds.length) fail('recalled_edit_not_editable');
  const row = await db.prepare('SELECT * FROM catalog_question_teaching WHERE question_version_id = ?').bind(latest.questionVersionId).first();
  if (!row) fail('recalled_edit_not_editable');
  const teaching = { label: row.label, recalledIn: JSON.parse(row.recalled_in), keyStatus: row.key_status, keyPoint: row.key_point, whyCorrect: row.why_correct,
    distractors: JSON.parse(row.distractors), taskType: row.task_type, method: row.method, explanationSource: parseSource(row.explanation_source) };
  const imgRows = await all(db, 'SELECT role, asset_path FROM catalog_question_recalled_images WHERE question_version_id = ? ORDER BY role, position', latest.questionVersionId);
  const currentImages = { prompt: imgRows.filter((r) => r.role === 'prompt').map((r) => r.asset_path), explanation: imgRows.filter((r) => r.role === 'explanation').map((r) => r.asset_path) };
  let next;
  try { next = applyRecalledEdit(latest, teaching, changes, { actor, reason, now, currentImages }); }
  catch (e) { if (e instanceof RecalledEditError) fail(e.code); throw e; }
  const { question: q, teaching: t, images, changed } = next;
  // ADR-207: every image in the new version must be a stored file that is not flagged "needs replacing".
  if (changed.includes('images')) {
    for (const p of new Set([...images.prompt, ...images.explanation])) {
      const r = await db.prepare(`SELECT 1 ok, ${flaggedExpr('img.asset_path')} a FROM content_recalled_question_images img WHERE img.asset_path = ?`).bind(p).first();
      if (!r) fail('recalled_edit_image_missing');
      if (r.a === 'flagged') fail('recalled_edit_image_flagged');
    }
  }
  const body = { ...current.body, questions: [...current.body.questions.map((x) => (x.questionVersionId === latest.questionVersionId ? { ...x, status: 'retired' } : x)), q] };
  try { validateCatalog({ ...body, questions: body.questions.map((x) => (x.status === 'admin_preview' ? { ...x, status: 'retired' } : x)) }); }
  catch { fail('recalled_promote_catalog_invalid'); }
  const pos = (await db.prepare('SELECT coalesce(max(position), -1) + 1 AS p FROM catalog_questions').first()).p;
  const at = now.toISOString();
  await db.batch([
    db.prepare("UPDATE catalog_questions SET status = 'retired' WHERE question_version_id = ? AND status = 'admin_preview'").bind(latest.questionVersionId),
    db.prepare('INSERT INTO catalog_questions (question_version_id, position, question_id, version, supersedes, author_id, change_reason, stem, options, answer_option_id, explanation, provenance, status, published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(q.questionVersionId, pos, q.questionId, q.version, q.supersedes, q.authorId, q.changeReason, q.stem, JSON.stringify(q.options), q.answerOptionId, q.explanation, JSON.stringify(q.provenance), q.status, q.publishedAt),
    ...q.conceptLinks.map((l, k) => db.prepare('INSERT INTO catalog_question_concepts (question_version_id, position, concept_id, role) VALUES (?,?,?,?)').bind(q.questionVersionId, k, l.conceptId, l.role)),
    db.prepare('INSERT INTO catalog_question_teaching (question_version_id, label, recalled_in, key_status, key_point, why_correct, distractors, task_type, method, explanation_source, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(q.questionVersionId, t.label, JSON.stringify(t.recalledIn), t.keyStatus, t.keyPoint, t.whyCorrect, JSON.stringify(t.distractors), t.taskType, t.method, JSON.stringify(t.explanationSource), actor, at),
    ...['prompt', 'explanation'].flatMap((role) => images[role].map((p, k) => db.prepare('INSERT INTO catalog_question_recalled_images (question_version_id, role, position, asset_path) VALUES (?,?,?,?)').bind(q.questionVersionId, role, k, p))),
    ...(creditVisibility?[db.prepare("INSERT INTO content_question_credit_visibility_events(lane,question_id,version_ref,show_name,actor,request_id,request_digest,recorded_at) VALUES('preview',?,?,?,?,?,?,?)").bind(q.questionId,q.questionVersionId,creditVisibility.showReviewerName?1:0,actor,creditVisibility.requestId,creditVisibility.requestDigest,at)]:[]),
    db.prepare('UPDATE catalog_meta SET version = version + 1, updated_at = ? WHERE id = 1').bind(at),
  ]);
  return { status: 'recalled_edited', questionId, questionVersionId: q.questionVersionId, version: q.version, supersedes: q.supersedes, changed };
}

// Every version of one recalled question, newest first: who changed it, why, and its status.
export async function recalledHistory(db, questionId) {
  if (typeof questionId !== 'string' || !ID.test(questionId)) fail('recalled_edit_invalid');
  const rows = await all(db, 'SELECT question_version_id, version, author_id, change_reason, status, published_at FROM catalog_questions WHERE question_id = ? ORDER BY version DESC', questionId);
  return { contractId: 'recalled-question-history-v1', questionId, versions: rows.map((r) => ({ questionVersionId: r.question_version_id, version: r.version, authorId: r.author_id, reason: r.change_reason, status: r.status, at: r.published_at })) };
}

// ADR-203: owner's "I've checked this" mark. The version must be the current Admin-preview recalled version.
export async function readRecalledCheck(db, questionVersionId) {
  const r = await db.prepare('SELECT action, actor_id, recorded_at FROM content_recalled_question_check_events WHERE question_version_id = ? ORDER BY id DESC LIMIT 1').bind(questionVersionId).first();
  return r?.action === 'checked' ? { checked: true, by: r.actor_id, at: r.recorded_at } : { checked: false, by: null, at: null };
}
export async function setRecalledCheck(db, { questionVersionId, checked, actor, now }) {
  if (typeof questionVersionId !== 'string' || !/^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/.test(questionVersionId) || typeof checked !== 'boolean') fail('recalled_check_invalid');
  const q = await db.prepare('SELECT question_id, status, provenance FROM catalog_questions WHERE question_version_id = ?').bind(questionVersionId).first();
  if (!q) fail('recalled_check_not_found');
  const latest = await db.prepare('SELECT max(version) v FROM catalog_questions WHERE question_id = ?').bind(q.question_id).first();
  if (q.status !== 'admin_preview' || JSON.parse(q.provenance).kind !== 'recalled_pyq' || `${q.question_id}@${latest.v}` !== questionVersionId) fail('recalled_check_stale');
  const current = await readRecalledCheck(db, questionVersionId);
  if (current.checked !== checked) {
    await db.prepare('INSERT INTO content_recalled_question_check_events (question_version_id, action, actor_id, recorded_at) VALUES (?,?,?,?)')
      .bind(questionVersionId, checked ? 'checked' : 'unchecked', actor, now.toISOString()).run();
  }
  return { contractId: 'recalled-question-check-v1', questionVersionId, ...(await readRecalledCheck(db, questionVersionId)) };
}

// ADR-220: the owner's per-version clearance of a third-party or unknown explanation ("explanation rewritten" or
// "permission recorded"). Append-only events; the latest wins. Like the check mark, it belongs to one version.
export async function readExplanationClearance(db, questionVersionId) {
  const r = await db.prepare('SELECT action, note, actor_id, recorded_at FROM content_recalled_explanation_clearance_events WHERE question_version_id = ? ORDER BY id DESC LIMIT 1').bind(questionVersionId).first();
  return r && EXPLANATION_CLEARANCES.includes(r.action) ? { clearance: r.action, note: r.note, by: r.actor_id, at: r.recorded_at } : { clearance: null, note: null, by: null, at: null };
}
export async function explanationSourceState(db, questionVersionId) {
  const t = await db.prepare('SELECT explanation_source FROM catalog_question_teaching WHERE question_version_id = ?').bind(questionVersionId).first();
  const source = parseSource(t?.explanation_source);
  const c = await readExplanationClearance(db, questionVersionId);
  return { source, ...c, cleared: explanationSourceCleared(source, c.clearance) };
}
export async function setExplanationClearance(db, { questionVersionId, clearance, note = null, actor, now }) {
  if (typeof questionVersionId !== 'string' || !/^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/.test(questionVersionId) || !(clearance === null || EXPLANATION_CLEARANCES.includes(clearance))
    || (note !== null && (typeof note !== 'string' || !note.trim() || note.length > 300 || /[\r\n]/.test(note)))) fail('recalled_explanation_clearance_invalid');
  const q = await db.prepare('SELECT question_id, status, provenance FROM catalog_questions WHERE question_version_id = ?').bind(questionVersionId).first();
  if (!q) fail('recalled_explanation_clearance_not_found');
  const latest = await db.prepare('SELECT max(version) v FROM catalog_questions WHERE question_id = ?').bind(q.question_id).first();
  if (q.status !== 'admin_preview' || JSON.parse(q.provenance).kind !== 'recalled_pyq' || `${q.question_id}@${latest.v}` !== questionVersionId) fail('recalled_explanation_clearance_stale');
  const current = await readExplanationClearance(db, questionVersionId);
  if (current.clearance !== clearance || (clearance && (note ? note.trim() : null) !== current.note)) {
    if (clearance || current.clearance) {
      await db.prepare('INSERT INTO content_recalled_explanation_clearance_events (question_version_id, action, note, actor_id, recorded_at) VALUES (?,?,?,?,?)')
        .bind(questionVersionId, clearance ?? 'withdrawn', clearance && note ? note.trim() : null, actor, now.toISOString()).run();
    }
  }
  return { contractId: 'recalled-explanation-clearance-v1', questionVersionId, ...(await explanationSourceState(db, questionVersionId)) };
}

// ADR-204: release to all learners. Every version must be the current Admin-preview recalled version, checked by
// the owner (latest check event), from a practice-eligible upload. All-or-nothing: any refusal writes nothing.
export const RELEASE_ALL_CONFIRMATION = 'RELEASE TO ALL LEARNERS';
export const UNDO_WINDOW_MS = 10 * 60 * 1000;
const QV_ID = /^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/;
async function releaseState(db, qv) {
  const r = await db.prepare('SELECT action, recorded_at FROM content_recalled_question_release_events WHERE question_version_id = ? ORDER BY id DESC LIMIT 1').bind(qv).first();
  return r ?? null;
}
// Pin version-specific authority before preflight; recheck it in the same atomic batch as release.
// Existing immutable event tables and per-assignment receipts; no new schema.
const RELEASE_AUTHORITY = `SELECT json_array(
    q.status, q.version, q.provenance, q.stem, q.options, q.answer_option_id, q.explanation,
    t.key_point, t.why_correct, t.distractors, t.task_type, t.method,
    (SELECT max(version) FROM catalog_questions WHERE question_id=q.question_id),
    (SELECT count(*) FROM catalog_question_sources WHERE question_version_id=q.question_version_id),
    d.practice_eligible, d.document, ${DRAFT_LINKS('d')}, t.explanation_source,
    (SELECT max(id) FROM content_recalled_explanation_clearance_events WHERE question_version_id=q.question_version_id),
    (SELECT max(id) FROM content_recalled_question_check_events WHERE question_version_id=q.question_version_id),
    (SELECT count(*) FROM recalled_review_assignments WHERE question_version_id=q.question_version_id),
    (SELECT count(*) FROM recalled_review_assignment_events e JOIN recalled_review_assignments a ON a.id=e.assignment_id WHERE a.question_version_id=q.question_version_id),
    (SELECT count(*) FROM recalled_review_answers e JOIN recalled_review_assignments a ON a.id=e.assignment_id WHERE a.question_version_id=q.question_version_id),
    (SELECT count(*) FROM recalled_review_verdicts e JOIN recalled_review_assignments a ON a.id=e.assignment_id WHERE a.question_version_id=q.question_version_id),
    (SELECT max(id) FROM recalled_review_resolutions WHERE question_version_id=q.question_version_id),
    (SELECT json_group_array(json_array(role,position,asset_path)) FROM (SELECT role,position,asset_path FROM catalog_question_recalled_images WHERE question_version_id=q.question_version_id ORDER BY role,position)),
    (SELECT count(*) FROM catalog_question_recalled_images ri WHERE ri.question_version_id=q.question_version_id AND ${flaggedExpr('ri.asset_path')}='flagged'),
    (SELECT json_group_array(concept_id) FROM (SELECT concept_id FROM catalog_question_concepts WHERE question_version_id=q.question_version_id AND role='primary' ORDER BY concept_id))
  ) pin
  FROM catalog_questions q LEFT JOIN content_recalled_question_drafts d ON d.question_id=q.question_id
  LEFT JOIN catalog_question_teaching t ON t.question_version_id=q.question_version_id WHERE q.question_version_id=?`;
function supportedDraft(doc, primaryIds, links) {
  try {
    const d = JSON.parse(doc);
    validateRecalledQuestion(d);
    if (!linksAgree(d,links)) return false;
    const primary = d.concepts.filter(c=>c.role==='primary');
    return recalledPracticeHold(d) === null
      && primaryIds.length===1 && primaryIds[0]===primary[0].conceptId;
  } catch { return false; }
}
export async function releaseRecalledQuestions(db, { questionVersionIds, confirm, actor, now }) {
  if (!Array.isArray(questionVersionIds) || !questionVersionIds.length || questionVersionIds.length > PROMOTE_LIMIT
    || questionVersionIds.some((x) => typeof x !== 'string' || !QV_ID.test(x)) || new Set(questionVersionIds).size !== questionVersionIds.length) fail('recalled_release_invalid');
  if (confirm !== (questionVersionIds.length === 1 ? 'release' : RELEASE_ALL_CONFIRMATION)) fail('recalled_release_confirmation_required');
  const refused = [], pins = new Map();
  for (const qv of questionVersionIds) {
    const pin = (await db.prepare(RELEASE_AUTHORITY).bind(qv).first())?.pin;
    if (pin) pins.set(qv,pin);
    const q = await db.prepare('SELECT question_id, version, status, provenance FROM catalog_questions WHERE question_version_id = ?').bind(qv).first();
    if (!q || !pin) { refused.push({ id: qv, reason: 'not_found' }); continue; }
    const latest = (await db.prepare('SELECT max(version) v FROM catalog_questions WHERE question_id = ?').bind(q.question_id).first()).v;
    const sources = (await db.prepare('SELECT count(*) n FROM catalog_question_sources WHERE question_version_id = ?').bind(qv).first()).n;
    if (q.version !== latest || q.status !== 'admin_preview' || JSON.parse(q.provenance).kind !== 'recalled_pyq' || sources) { refused.push({ id: qv, reason: 'not_current_preview' }); continue; }
    if (!(await readRecalledCheck(db, qv)).checked) { refused.push({ id: qv, reason: 'not_checked' }); continue; }
    const images = await questionImagesWithFlags(db, qv);
    if (images.some((i) => i.needsReplacing)) { refused.push({ id: qv, reason: 'image_needs_replacing' }); continue; }
    if (images.length) { refused.push({ id: qv, reason: 'image_version_authority_held' }); continue; }
    // ADR-249: a reviewer's "key is wrong" or "unsure" blocks release until the owner keeps the key or edits the question.
    // ADR-251: release also needs a finished review (or the owner's signed "keep key" override).
    const review = await releaseReviewState(db, qv, now);
    if (review.blocked) { refused.push({ id: qv, reason: 'review_flag_unresolved' }); continue; }
    if (!review.reviewed) { refused.push({ id: qv, reason: 'not_reviewed' }); continue; }
    const d = await db.prepare(`SELECT practice_eligible, document, ${DRAFT_LINKS('d')} links FROM content_recalled_question_drafts d WHERE question_id = ?`).bind(q.question_id).first();
    if (d?.practice_eligible !== 1) { refused.push({ id: qv, reason: 'not_practice_eligible' }); continue; }
    const primaryIds = (await all(db, "SELECT concept_id FROM catalog_question_concepts WHERE question_version_id=? AND role='primary'", qv)).map(x=>x.concept_id);
    if (!supportedDraft(d.document, primaryIds,d.links)) { refused.push({ id: qv, reason: 'unsupported_draft_relationship' }); continue; }
    if (!(await explanationSourceState(db, qv)).cleared) refused.push({ id: qv, reason: 'explanation_source_not_cleared' });
  }
  if (refused.length) return { status: 'recalled_release_refused', error: 'recalled_release_refused', refused };
  const at = now.toISOString();
  const current = await readCatalogFresh(db);
  const ids = new Set(questionVersionIds);
  const body = { ...current.body, questions: current.body.questions.map((x) => (ids.has(x.questionVersionId) ? { ...x, status: 'published', publishedAt: at } : x)) };
  try { validateCatalog({ ...body, questions: body.questions.map((x) => (x.status === 'admin_preview' ? { ...x, status: 'retired' } : x)) }); }
  catch { fail('recalled_promote_catalog_invalid'); }
  await db.batch([
    ...questionVersionIds.flatMap((qv) => [
      db.prepare(`INSERT INTO mlos_batch_assertions (code, ok) SELECT 'recalled_release_stale', ((${RELEASE_AUTHORITY}) IS ?)`).bind(qv, pins.get(qv)),
      db.prepare("UPDATE catalog_questions SET status = 'published', published_at = ? WHERE question_version_id = ? AND status = 'admin_preview'").bind(at, qv),
      db.prepare("INSERT INTO content_recalled_question_release_events (question_version_id, action, actor_id, recorded_at) VALUES (?, 'released', ?, ?)").bind(qv, actor, at)]),
    db.prepare('UPDATE catalog_meta SET version = version + 1, updated_at = ? WHERE id = 1').bind(at),
  ]);
  return { status: 'recalled_released', released: questionVersionIds, undoUntil: new Date(now.getTime() + UNDO_WINDOW_MS).toISOString() };
}

// Undo within 10 minutes: back to Admin preview. Attempts learners made meanwhile stay tied to this version.
export async function undoRecalledRelease(db, { questionVersionId, actor, now }) {
  if (typeof questionVersionId !== 'string' || !QV_ID.test(questionVersionId)) fail('recalled_release_invalid');
  const last = await releaseState(db, questionVersionId);
  const q = await db.prepare('SELECT status FROM catalog_questions WHERE question_version_id = ?').bind(questionVersionId).first();
  if (!last || last.action !== 'released' || q?.status !== 'published') fail('recalled_undo_not_available');
  if (now.getTime() - Date.parse(last.recorded_at) > UNDO_WINDOW_MS) fail('recalled_undo_expired');
  const at = now.toISOString();
  await db.batch([
    db.prepare("UPDATE catalog_questions SET status = 'admin_preview' WHERE question_version_id = ? AND status = 'published'").bind(questionVersionId),
    db.prepare("INSERT INTO content_recalled_question_release_events (question_version_id, action, actor_id, recorded_at) VALUES (?, 'undone', ?, ?)").bind(questionVersionId, actor, at),
    db.prepare('UPDATE catalog_meta SET version = version + 1, updated_at = ? WHERE id = 1').bind(at),
  ]);
  return { status: 'recalled_release_undone', questionVersionId };
}

// The release tray: current Admin-preview recalled versions (checked or not) and releases still undoable.
export async function recalledReleaseQueue(db, { now }) {
  const rows = await all(db, `SELECT q.question_version_id qv, q.question_id id, q.version, substr(q.stem, 1, 140) stem, t.label, d.practice_eligible, d.document, ${DRAFT_LINKS('d')} links, t.explanation_source,
      (SELECT action FROM content_recalled_explanation_clearance_events e WHERE e.question_version_id=q.question_version_id ORDER BY id DESC LIMIT 1) clearance,
      (SELECT json_group_array(concept_id) FROM (SELECT concept_id FROM catalog_question_concepts WHERE question_version_id=q.question_version_id AND role='primary' ORDER BY concept_id)) primary_ids,
      (SELECT action FROM content_recalled_question_check_events c WHERE c.question_version_id = q.question_version_id ORDER BY c.id DESC LIMIT 1) chk,
      EXISTS (SELECT 1 FROM catalog_question_recalled_images ri WHERE ri.question_version_id = q.question_version_id) has_images,
      EXISTS (SELECT 1 FROM catalog_question_recalled_images ri WHERE ri.question_version_id = q.question_version_id AND ${flaggedExpr('ri.asset_path')} = 'flagged') img
    FROM catalog_questions q JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id
    LEFT JOIN content_recalled_question_drafts d ON d.question_id=q.question_id
    WHERE q.status = 'admin_preview' AND json_extract(q.provenance, '$.kind') = 'recalled_pyq' ORDER BY q.question_id LIMIT 500`);
  const since = new Date(now.getTime() - UNDO_WINDOW_MS).toISOString();
  const recent = await all(db, `SELECT e.question_version_id qv, e.recorded_at at, substr(q.stem, 1, 140) stem FROM content_recalled_question_release_events e
    JOIN catalog_questions q ON q.question_version_id = e.question_version_id
    WHERE e.action = 'released' AND e.recorded_at >= ? AND q.status = 'published'
      AND e.id = (SELECT max(id) FROM content_recalled_question_release_events x WHERE x.question_version_id = e.question_version_id) ORDER BY e.id DESC`, since);
  const released = (await db.prepare("SELECT count(*) n FROM catalog_questions WHERE status = 'published' AND json_extract(provenance, '$.kind') = 'recalled_pyq'").first()).n;
  // ADR-249: each reviewer's result per version; "Needs you" = a flag, a disagreement or a mismatch without a verdict yet.
  const reviews = await reviewSummaries(db, rows.map((r) => r.qv), now);
  const pick = (r) => ({ questionVersionId: r.qv, label: r.label, stem: r.stem, review: reviews[r.qv] });
  // R2 candidate: restore version-specific explanation clearance per current owner instruction.
  const privateHold = r => r.practice_eligible !== 1 || !supportedDraft(r.document, JSON.parse(r.primary_ids),r.links) || !explanationSourceCleared(parseSource(r.explanation_source),r.clearance);
  return { contractId: 'recalled-release-queue-v1', releasedTotal: released,
    ready: rows.filter((r) => !privateHold(r) && r.chk === 'checked' && !r.has_images && !r.img && !reviews[r.qv].blocked && reviews[r.qv].reviewed).map(pick),
    sourceOrDraftHeld: rows.filter(privateHold).map(pick),
    needsYou: rows.filter((r) => reviews[r.qv].needsYou).map(pick),
    // ADR-251: not reviewed yet and nothing for the owner to decide; the owner may still keep the key with a note.
    notReviewed: rows.filter((r) => !reviews[r.qv].reviewed && !reviews[r.qv].needsYou && !r.img).map(pick),
    notChecked: rows.filter((r) => r.chk !== 'checked' && !r.img).map(pick),
    imageNeedsReplacing: rows.filter((r) => r.img).map(pick),
    imageVersionHeld: rows.filter((r) => r.has_images && !r.img).map(pick),
    undoable: recent.map((r) => ({ questionVersionId: r.qv, stem: r.stem, undoUntil: new Date(Date.parse(r.at) + UNDO_WINDOW_MS).toISOString() })) };
}

// Admin reviewer panel: read-only inspection of one question version. SELECTs only — opening or
// revealing a record here creates no attempt, progress, review or publication change.
export async function readReviewerQuestion(db, { questionVersionId, now = new Date() }) {
  if (typeof questionVersionId !== 'string' || !QV_ID.test(questionVersionId)) fail('recalled_reviewer_invalid');
  const q = await db.prepare(`SELECT question_version_id, question_id, version, supersedes, stem, options,
      answer_option_id, explanation, provenance, status, published_at FROM catalog_questions
    WHERE question_version_id = ?`).bind(questionVersionId).first();
  if (!q) fail('recalled_reviewer_not_found');
  const teaching = await readRecalledTeaching(db, questionVersionId);
  const images = await all(db, `SELECT role, position, asset_path FROM catalog_question_recalled_images
    WHERE question_version_id = ? ORDER BY role, position`, questionVersionId);
  const concepts = await all(db, `SELECT concept_id, role FROM catalog_question_concepts
    WHERE question_version_id = ? ORDER BY position`, questionVersionId);
  const check = await readRecalledCheck(db, questionVersionId).catch(() => null);
  const reviews = await reviewSummaries(db, [questionVersionId], now).catch(() => ({}));
  const related = await all(db, `SELECT question_version_id, question_id, version, status, substr(stem, 1, 140) stem
    FROM catalog_questions WHERE question_version_id != ?
      AND (question_id = ? OR lower(trim(stem)) = lower(trim(?))) ORDER BY question_id, version LIMIT 20`,
    questionVersionId, q.question_id, q.stem);
  const parse = (v, fallback) => { try { return v ? JSON.parse(v) : fallback; } catch { return fallback; } };
  return { contractId: 'admin-reviewer-question-v1',
    questionVersionId: q.question_version_id, questionId: q.question_id, version: q.version,
    supersedes: q.supersedes, stem: q.stem, options: parse(q.options, []),
    answerOptionId: q.answer_option_id, explanation: q.explanation ?? null,
    provenance: parse(q.provenance, null), status: q.status, publishedAt: q.published_at ?? null,
    teaching, images: images.map((i) => ({ role: i.role, position: i.position, assetPath: i.asset_path })),
    concepts: concepts.map((c) => ({ conceptId: c.concept_id, role: c.role })),
    ownerCheck: check, review: reviews[questionVersionId] ?? null,
    // Related = same-identity versions or exact-stem matches only; no semantic duplicate claim.
    related: related.map((r) => ({ questionVersionId: r.question_version_id, questionId: r.question_id,
      version: r.version, status: r.status, stem: r.stem,
      matchType: r.question_id === q.question_id ? 'same_identity' : 'exact_stem' })) };
}


// Read-only event history. Current catalogue status is independent of historical action.
export async function recalledReleaseHistory(db,after=null){
 if(after!==null&&(!Number.isSafeInteger(after)||after<1))fail('recalled_release_invalid');
 const rows=await all(db,`SELECT e.id,e.question_version_id questionVersionId,e.action,e.recorded_at at,q.status currentStatus
 FROM content_recalled_question_release_events e JOIN catalog_questions q ON q.question_version_id=e.question_version_id
 WHERE (? IS NULL OR e.id<?) ORDER BY e.id DESC LIMIT 41`,after,after);
 return {contractId:'recalled-release-history-v1',items:rows.slice(0,40),next:rows.length>40?rows[39].id:null};
}
