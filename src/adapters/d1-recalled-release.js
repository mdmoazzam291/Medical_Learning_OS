// ADR-200: promote stored recalled PYQs (ADR-199) into the learner catalogue as admin_preview (Admin only,
// ADR-147/151). One D1 batch per call, so a call writes everything or nothing. The whole catalogue that would
// result is validated first: readCatalog validates on every read, and a bad row would break it for everyone.
// Idempotent per question id: a question already in catalog_questions is reported and left alone.
import { validateCatalog } from '../domain/content.js';
import { readCatalogFresh } from './d1-catalog.js';
import { recalledCatalogEntry, catalogConceptFromIdentity } from '../domain/recalled-release.js';

export class RecalledReleaseError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new RecalledReleaseError(code); };
export const PROMOTE_LIMIT = 100;
const ID = /^UPYQ-[0-9a-f]{6,34}$/;

async function all(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results ?? []; }
const inList = (n) => Array.from({ length: n }, () => '?').join(',');

export async function promoteRecalledQuestions(db, { ids = null, actor, now }) {
  if (ids !== null && (!Array.isArray(ids) || !ids.length || ids.length > PROMOTE_LIMIT || ids.some((x) => typeof x !== 'string' || !ID.test(x)) || new Set(ids).size !== ids.length)) fail('recalled_promote_invalid');
  const drafts = ids
    ? await all(db, `SELECT question_id, document FROM content_recalled_question_drafts WHERE question_id IN (${inList(ids.length)}) ORDER BY question_id`, ...ids)
    : await all(db, `SELECT d.question_id, d.document FROM content_recalled_question_drafts d WHERE d.practice_eligible = 1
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
    const r = recalledCatalogEntry(JSON.parse(d.document), { actor, now, uploaded });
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
    st.push(db.prepare('INSERT INTO catalog_questions (question_version_id, position, question_id, version, supersedes, author_id, change_reason, stem, options, answer_option_id, explanation, provenance, status, published_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(q.questionVersionId, questionPos + i, q.questionId, q.version, q.supersedes, q.authorId, q.changeReason, q.stem, JSON.stringify(q.options), q.answerOptionId, q.explanation, JSON.stringify(q.provenance), q.status, q.publishedAt));
    q.conceptLinks.forEach((l, k) => st.push(db.prepare('INSERT INTO catalog_question_concepts (question_version_id, position, concept_id, role) VALUES (?,?,?,?)').bind(q.questionVersionId, k, l.conceptId, l.role)));
    st.push(db.prepare('INSERT INTO catalog_question_teaching (question_version_id, label, recalled_in, key_status, key_point, why_correct, distractors, task_type, method, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .bind(q.questionVersionId, t.label, JSON.stringify(t.recalledIn), t.keyStatus, t.keyPoint, t.whyCorrect, JSON.stringify(t.distractors), t.taskType, t.method, actor, now.toISOString()));
    images.forEach((im) => st.push(db.prepare('INSERT INTO catalog_question_recalled_images (question_version_id, role, position, asset_path) VALUES (?,?,?,?)').bind(q.questionVersionId, im.role, im.position, im.assetPath)));
  });
  st.push(db.prepare('UPDATE catalog_meta SET version = version + 1, updated_at = ? WHERE id = 1').bind(now.toISOString()));
  await db.batch(st);
  return { status: 'recalled_promoted', promoted: entries.map((e) => e.question.questionId), newConcepts: newConcepts.length, skipped };
}

// Teaching fields for one question version (served after an answer, design step 3).
export async function readRecalledTeaching(db, questionVersionId) {
  const r = await db.prepare('SELECT label, recalled_in, key_status, key_point, why_correct, distractors, task_type FROM catalog_question_teaching WHERE question_version_id = ?').bind(questionVersionId).first();
  if (!r) return null;
  return { label: r.label, recalledIn: JSON.parse(r.recalled_in), keyStatus: r.key_status, keyPoint: r.key_point, whyCorrect: r.why_correct, distractors: JSON.parse(r.distractors), taskType: r.task_type };
}

// ADR-201: images a question version shows, by role, in order.
export async function readRecalledImages(db, questionVersionId) {
  const rows = await all(db, 'SELECT role, position FROM catalog_question_recalled_images WHERE question_version_id = ? ORDER BY role, position', questionVersionId);
  return { prompt: rows.filter((r) => r.role === 'prompt').length, explanation: rows.filter((r) => r.role === 'explanation').length };
}
