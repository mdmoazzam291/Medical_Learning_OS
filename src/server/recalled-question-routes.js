// ADR-199: Admin-only recalled PYQ pilot. Upload checked question documents; list by subject; read one.
// Nothing here reaches learners or the published catalogue.
import { validateRecalledQuestion, RecalledQuestionError } from '../domain/recalled-question.js';
import { promoteRecalledQuestions, RecalledReleaseError } from '../adapters/d1-recalled-release.js';

const LABEL = (col) => `(SELECT json_extract(accepted_document,'$.label') FROM content_concept_current_identities i WHERE i.concept_id = ${col})`;

export async function recalledQuestionRoutes(request, sub, url, db, actor, respond, fail, jsonBody, now = new Date()) {
  // ADR-200: promote stored questions into the learner catalogue as admin_preview (Admin only).
  if (sub === '/recalled-questions/promote') {
    if (request.method !== 'POST') return null;
    const body = await jsonBody(request, 64 * 1024);
    const keys = Object.keys(body ?? {});
    if (!body || keys.some((k) => k !== 'ids')) fail(400, 'recalled_promote_invalid');
    try {
      const r = await promoteRecalledQuestions(db, { ids: keys.length ? body.ids : null, actor, now });
      return respond(r.status === 'recalled_promote_unknown' ? 404 : 200, r);
    } catch (e) {
      if (e instanceof RecalledReleaseError) fail(e.code === 'recalled_promote_invalid' ? 400 : 409, e.code);
      if (e?.status) throw e;
      fail(503, 'recalled_promote_unavailable');
    }
  }
  if (sub !== '/recalled-questions') return null;
  if (request.method === 'POST') {
    const body = await jsonBody(request, 3 * 1024 * 1024);
    const { questions, source } = body ?? {};
    if (Object.keys(body).length !== 2 || !Array.isArray(questions) || !questions.length || questions.length > 150 || typeof source !== 'string' || !/^[a-z0-9][a-z0-9:._ -]{0,119}$/i.test(source)) fail(400, 'recalled_questions_invalid');
    let docs;
    try { docs = questions.map(validateRecalledQuestion); }
    catch (e) { if (e instanceof RecalledQuestionError) return respond(400, { error: 'recalled_questions_invalid', field: e.field }); throw e; }
    if (new Set(docs.map((d) => d.id)).size !== docs.length) fail(400, 'recalled_questions_invalid');
    const ids = [...new Set(docs.flatMap((d) => d.concepts.map((c) => c.conceptId)))];
    const known = new Set();
    try {
      for (let i = 0; i < ids.length; i += 90) {
        const part = ids.slice(i, i + 90);
        const res = await db.prepare(`SELECT DISTINCT concept_id FROM content_concept_identity_names WHERE concept_id IN (${part.map(() => '?').join(',')})`).bind(...part).all();
        for (const r of res.results ?? []) known.add(r.concept_id);
      }
    } catch { fail(503, 'recalled_questions_unavailable'); }
    const unknown = ids.filter((x) => !known.has(x));
    if (unknown.length) return respond(400, { error: 'recalled_questions_unknown_concepts', unknown: unknown.slice(0, 20), count: unknown.length });
    try {
      const put = db.prepare('INSERT OR REPLACE INTO content_recalled_question_drafts (question_id, subject, practice_eligible, document, source, staged_by) VALUES (?, ?, ?, ?, ?, ?)');
      const clear = db.prepare('DELETE FROM content_recalled_question_concepts WHERE question_id = ?');
      const link = db.prepare('INSERT INTO content_recalled_question_concepts (question_id, concept_id, role, fit) VALUES (?, ?, ?, ?)');
      for (const d of docs) {
        const { practiceEligible, ...stored } = d;
        await db.batch([put.bind(d.id, d.subject, practiceEligible ? 1 : 0, JSON.stringify(stored), source, actor), clear.bind(d.id), ...d.concepts.map((c) => link.bind(d.id, c.conceptId, c.role, c.fit))]);
      }
    } catch { fail(503, 'recalled_questions_unavailable'); }
    return respond(200, { status: 'recalled_questions_staged', questions: docs.length, eligible: docs.filter((d) => d.practiceEligible).length, source });
  }
  if (request.method !== 'GET') return null;
  const keys = [...url.searchParams.keys()];
  if (keys.length > 1 || keys.some((k) => !['subject', 'id'].includes(k))) fail(400, 'recalled_questions_invalid');
  const id = url.searchParams.get('id'), subject = url.searchParams.get('subject');
  try {
    if (id) {
      if (!/^UPYQ-[0-9a-f]{6,34}$/.test(id)) fail(400, 'recalled_questions_invalid');
      const row = await db.prepare('SELECT document, practice_eligible FROM content_recalled_question_drafts WHERE question_id = ?').bind(id).first();
      if (!row) return respond(404, { error: 'recalled_question_not_found' });
      const doc = JSON.parse(row.document);
      const labels = (await db.prepare(`SELECT rc.concept_id conceptId, ${LABEL('rc.concept_id')} label FROM content_recalled_question_concepts rc WHERE rc.question_id = ?`).bind(id).all()).results ?? [];
      const byId = new Map(labels.map((l) => [l.conceptId, l.label]));
      doc.concepts = doc.concepts.map((c) => ({ ...c, label: byId.get(c.conceptId) ?? null }));
      const primary = doc.concepts.find((c) => c.role === 'primary');
      const askedWithConcept = primary ? (await db.prepare("SELECT count(*) n FROM content_recalled_question_concepts WHERE concept_id = ? AND role = 'primary'").bind(primary.conceptId).first())?.n ?? 0 : 0;
      return respond(200, { contractId: 'recalled-question-drafts-v1', question: { ...doc, practiceEligible: row.practice_eligible === 1, askedWithConcept } });
    }
    if (subject) {
      if (subject.length > 60) fail(400, 'recalled_questions_invalid');
      const rows = (await db.prepare(`SELECT q.question_id id, json_extract(q.document,'$.label') label, q.practice_eligible eligible, ${LABEL('c.concept_id')} concept FROM content_recalled_question_drafts q LEFT JOIN content_recalled_question_concepts c ON c.question_id = q.question_id AND c.role = 'primary' WHERE q.subject = ? ORDER BY q.question_id LIMIT 800`).bind(subject).all()).results ?? [];
      return respond(200, { contractId: 'recalled-question-drafts-v1', subject, questions: rows.map((r) => ({ ...r, eligible: r.eligible === 1 })) });
    }
    const subjects = (await db.prepare('SELECT subject, count(*) total, sum(practice_eligible) eligible FROM content_recalled_question_drafts GROUP BY subject ORDER BY subject').all()).results ?? [];
    return respond(200, { contractId: 'recalled-question-drafts-v1', subjects });
  } catch (e) { if (e?.status) throw e; fail(503, 'recalled_questions_unavailable'); }
}
