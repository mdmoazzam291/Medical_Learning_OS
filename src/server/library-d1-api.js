// Learner routes of content-library-api on the content Worker (ADR-181): GET /library and POST /study.
// Mirrors the old content-library-api function handler (GET /library, POST /study) and content_library_snapshot_v1.
// Any other content-library-api path (imports, relationships) stays Admin-only via handleContentRequest.
import { authenticateLearner, AuthFailure } from '../adapters/content-worker-auth.js';
import { readCatalog } from '../adapters/d1-catalog.js';
import { startSession, adminStatus } from '../adapters/d1-study.js';
import { sourceFingerprint } from '../domain/review-targets.js';
import { projectLibrary } from '../domain/content-library.js';
import { selectConcise } from '../domain/question-intelligence.js';
import { preparationContext } from '../domain/preparation-pathways.js';
import { pgJsonbText } from '../domain/pg-jsonb.js';
import preparationCurriculum from '../../data/preparation-curriculum.js';

class LibraryHttpError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new LibraryHttpError(status, code); };
const json = (v) => (v === null || v === undefined ? v : JSON.parse(v));

export function libraryPath(url) {
  const parts = url.pathname.split('/').filter(Boolean);
  const i = parts.lastIndexOf('content-library-api');
  return i < 0 ? null : `/${parts.slice(i + 1).join('/')}`;
}

async function all(db, sql, ...p) { return (await db.prepare(sql).bind(...p).all()).results; }

// content_library_snapshot_v1. Medical relationships: none exist yet; any that do are returned
// with every verification flag false (the review-grant checks are not ported), so none is shown as verified.
export async function librarySnapshot(db, learner) {
  const cat = await readCatalog(db);
  const sources = await Promise.all(cat.body.sources.map(async (s) => ({ ...s, fingerprintSha256: await sourceFingerprint(s) })));
  const catalog = { ...cat.body, sources };
  const notes = (await all(db, "SELECT id, concept_id, title, body_markdown, status FROM neural_canonical_note_versions WHERE status = 'published' ORDER BY id"));
  const questionMetadata = (await all(db, 'SELECT * FROM content_library_question_metadata ORDER BY question_id'))
    .map((m) => ({ ...m, origins: json(m.origins), concept_links: json(m.concept_links), classification: json(m.classification), intelligence: json(m.intelligence) }));
  const conceptMetadata = (await all(db, 'SELECT * FROM content_library_concept_metadata ORDER BY concept_id')).map((m) => ({ ...m, classification: json(m.classification) }));
  const links = await all(db, 'SELECT * FROM content_library_note_question_links ORDER BY note_version_id, question_id');
  const byVersion = new Map(catalog.questions.map((q) => [q.questionVersionId, q.questionId]));
  const attempts = await all(db, "SELECT id, event, recorded_at FROM study_attempts WHERE learner_id = ? AND json_extract(presentation, '$.representation') = 'original' ORDER BY recorded_at DESC, id DESC", learner);
  const summary = new Map();
  for (const a of attempts) {
    const e = json(a.event); const qid = byVersion.get(e?.questionVersionId); if (!qid) continue;
    const s = summary.get(qid) ?? { question_id: qid, attempts: 0, wrong: 0, latest_correct: null, seen: false };
    s.attempts++; if (e.correct === false) s.wrong++;
    if (!s.seen) { s.latest_correct = typeof e.correct === 'boolean' ? e.correct : null; s.seen = true; }
    summary.set(qid, s);
  }
  const stats = [...summary.values()].sort((a, b) => (a.question_id < b.question_id ? -1 : 1)).map(({ seen, ...s }) => s);
  const rel = await all(db, 'SELECT relationship_id, relationship_version_id, version, assertion, bindings FROM medical_relationship_versions ORDER BY relationship_id, version DESC');
  const latest = new Map(); for (const r of rel) if (!latest.has(r.relationship_id)) latest.set(r.relationship_id, r);
  const medicalRelationships = [];
  for (const r of latest.values()) {
    const a = json(r.assertion) ?? {}; const b = json(r.bindings) ?? {};
    const ev = await all(db, 'SELECT action, recorded_at FROM medical_relationship_events WHERE relationship_version_id = ?', r.relationship_version_id);
    const published = ev.find((e) => e.action === 'published'); const retired = ev.find((e) => e.action === 'retired');
    medicalRelationships.push({ relationshipId: r.relationship_id, relationshipVersionId: r.relationship_version_id, version: r.version,
      status: retired ? 'retired' : published ? 'published' : 'draft', fromConceptId: a.fromConceptId ?? null, toConceptId: a.toConceptId ?? null,
      relationType: a.relationType ?? null, claimText: a.claimText ?? null, sourceId: a.sourceId ?? null, sourceVersion: a.sourceVersion ?? null,
      sourceFingerprintSha256: b.sourceFingerprintSha256 ?? null, evidenceVersionId: a.evidenceVersionId ?? null, reviewedAt: published?.recorded_at ?? null,
      medicalReviewVerified: false, referenceReviewVerified: false, rightsVerified: false });
  }
  return { catalog, notes, questionMetadata, conceptMetadata, links, stats, medicalRelationships };
}

const hasAdminPreview = (s) => s.catalog.questions.some((q) => q?.status === 'admin_preview');

export async function handleLibraryLearnerRequest(request, path, deps, respond) {
  try {
    const now = deps.now ? deps.now() : new Date();
    const auth = deps.authenticate ? await deps.authenticate(request) : await authenticateLearner({
      authorization: request.headers.get('authorization'), identity: deps.identity, supabaseUrl: deps.supabaseUrl, keyFor: deps.keyFor, nowSeconds: Math.floor(now.getTime() / 1000) });
    const learner = auth.userId;
    if (new URL(request.url).search) fail(400, 'query_not_supported');
    const isAdmin = async () => { try { return (await adminStatus(deps.db, { user: learner, now })).isAdmin === true; } catch { return false; } };
    let snapshot; try { snapshot = await librarySnapshot(deps.db, learner); } catch { fail(500, 'library_read_unavailable'); }
    const includeAdminPreview = hasAdminPreview(snapshot) && await isAdmin();
    if (request.method === 'GET' && path === '/library') {
      const projected = projectLibrary(snapshot, { includeAdminPreview });
      // ADR-208: image counts for recalled questions, so Library can show them (bytes still come from study-api).
      try {
        const rows = (await deps.db.prepare('SELECT question_version_id qv, role, count(*) n FROM catalog_question_recalled_images GROUP BY question_version_id, role').all()).results ?? [];
        const counts = new Map();
        for (const r of rows) { const c = counts.get(r.qv) || { prompt: 0, explanation: 0 }; c[r.role] = Number(r.n); counts.set(r.qv, c); }
        projected.questions = projected.questions.map((q) => (counts.has(q.questionVersionId) ? { ...q, recalledImages: counts.get(q.questionVersionId) } : q));
      } catch { /* images are optional in Library */ }
      return respond(200, { ...projected, preparation: preparationContext(preparationCurriculum, auth.userMetadata?.mlos_preparation_profile) });
    }
    if (request.method === 'POST' && path === '/study') {
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) fail(415, 'json_required');
      const raw = await request.text(); if (raw.length > 32768) fail(413, 'body_too_large');
      let input; try { input = JSON.parse(raw); } catch { fail(400, 'invalid_json'); }
      const keys = ['questionVersionIds', ...(input && Object.hasOwn(input, 'variants') ? ['variants'] : [])];
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).sort().join('|') !== keys.sort().join('|')) fail(400, 'invalid_fields');
      const ids = input.questionVersionIds;
      if (!Array.isArray(ids) || !ids.length || ids.length > 50 || new Set(ids).size !== ids.length || ids.some((x) => typeof x !== 'string')) fail(400, 'question_selection_invalid');
      const available = new Set(snapshot.catalog.questions.filter((q) => q.status === 'published' || (includeAdminPreview && q.status === 'admin_preview')).map((q) => q.questionVersionId));
      if (ids.some((id) => !available.has(id))) fail(400, 'question_selection_invalid');
      const variants = input.variants; const presentations = {};
      if (variants !== undefined) {
        if (!variants || typeof variants !== 'object' || Array.isArray(variants) || Object.keys(variants).some((k) => !ids.includes(k))) fail(400, 'question_selection_invalid');
        for (const [version, variantId] of Object.entries(variants)) {
          const q = snapshot.catalog.questions.find((x) => x.questionVersionId === version);
          const m = snapshot.questionMetadata.find((x) => x.question_id === q.questionId)?.intelligence;
          let d; try { d = selectConcise(q, m, variantId); } catch { fail(400, 'variant_unavailable'); }
          const derivative = (m?.derivatives ?? []).find((x) => x.variantId === variantId && x.representation === 'concise-practice') ?? d;
          presentations[version] = { representation: 'concise-practice', variantId: derivative.variantId, variantVersion: derivative.version, sourceQuestionId: q.questionId,
            sourceQuestionVersionId: version, stem: derivative.stem, options: derivative.options, primaryTask: m.primaryTask, qualifiers: m.qualifiers };
        }
      }
      const proposedId = crypto.randomUUID();
      let result; try { result = await startSession(deps.db, { learner, id: proposedId, ids, started: now.toISOString(), now }); } catch { fail(409, 'study_session_unavailable'); }
      if (!result?.id) fail(409, 'study_session_unavailable');
      if (variants !== undefined && result.id === proposedId) {
        await deps.db.prepare('UPDATE study_sessions SET question_presentations = ? WHERE id = ? AND learner_id = ?').bind(pgJsonbText(presentations), proposedId, learner).run();
      }
      return respond(200, { sessionId: result.id, resumedExisting: result.id !== proposedId });
    }
    fail(404, 'not_found');
  } catch (error) {
    if (error instanceof AuthFailure || error instanceof LibraryHttpError) return respond(error.status, { error: error.code === 'mfa_required' ? 'mfa_required' : error.code });
    return respond(500, { error: 'library_read_unavailable' });
  }
}
