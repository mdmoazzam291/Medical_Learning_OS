// HTTP routes of the content Worker (step 20, ADR-159). Provider bindings are
// passed in (`deps`), so this runs unchanged in a Worker or in tests.
// Every route goes through the Admin gate first, except the learner library routes (ADR-181)
// and the single anonymous visitor-practice route, which reads published questions only.
import { authenticateContentAdmin, AuthFailure } from '../adapters/content-worker-auth.js';
import { REVIEW_KINDS } from '../adapters/d1-content-access.js';
import { recordContentReview, recordNeuralNoteReview, recordFullQuestionReviewBundle, recordStructuredReviewBatch, recordReferencesBatchWithMeasurement, recordReviewMeasurement, ReviewError, REVIEW_HTTP, STRUCTURED_REASONS } from '../adapters/d1-reviews.js';
import { resolveSourceRights, createNoteDraft, questionReviewQueue, noteReviewQueue, measurementSummary, batchMeasurementSummary, adminSearch, pipelineStatus, AdminContentError } from '../adapters/d1-content-admin.js';
import { hasActiveReviewerGrant } from '../adapters/d1-content-access.js';
import { stageImport, publishImport, widenAudience, LibraryError } from '../adapters/d1-library.js';
import { readCatalog } from '../adapters/d1-catalog.js';
import { parsePgJson } from '../domain/pg-jsonb.js';
import { questionSignature } from '../domain/content-library.js';
import { ownerRoutes, ownerPath, OwnerError } from './owner-d1-routes.js';
import { researchRoutes, ResearchRouteError } from './research-d1-routes.js';
import { libraryPath, handleLibraryLearnerRequest } from './library-d1-api.js';

// Same list as content-library-api: these publish errors are 409, others 500.
const LIBRARY_KNOWN = new Set(['import_payload_conflict', 'stale_import_digest', 'answer_conflict', 'question_identity_conflict', 'concept_identity_conflict', 'source_identity_conflict', 'duplicate_target_not_published', 'duplicate_concept_conflict', 'publication_rights_unresolved', 'rights_not_resolved', 'publication_review_evidence_invalid', 'source_unknown', 'concept_unknown', 'linked_question_unknown', 'rights_source_invalid', 'note_link_invalid', 'source_evidence_required', 'rights_decision_conflict', 'stale_source_version', 'intelligence_version_conflict', 'compression_gate_failed', 'publication_conflict_retry']);

async function rawJson(request, limit) {
  const type = request.headers.get('content-type') || '';
  if (!type.toLowerCase().startsWith('application/json')) bad(415, 'json_required');
  const text = await request.text();
  if (text.length > limit) bad(413, 'body_too_large');
  let value; try { value = parsePgJson(text); } catch { bad(400, 'invalid_json'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) bad(400, 'invalid_json');
  return value;
}

class BadRequest extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const bad = (status, code) => { throw new BadRequest(status, code); };

async function jsonBody(request) {
  const type = request.headers.get('content-type') || '';
  if (!type.toLowerCase().startsWith('application/json')) bad(415, 'json_required');
  const text = await request.text();
  if (text.length > 64 * 1024) bad(413, 'body_too_large');
  let value; try { value = JSON.parse(text); } catch { bad(400, 'invalid_json'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) bad(400, 'invalid_json');
  return value;
}
function exactFields(value, required) {
  if (required.some((k) => !(k in value)) || Object.keys(value).some((k) => !required.includes(k))) bad(400, 'invalid_fields');
}
function identifier(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(value)) bad(400, 'invalid_identifier');
  return value;
}
// Same request checks as review-api before the database is touched.
function reviewInput(input, idField) {
  exactFields(input, [idField, 'reviewKind', 'decision', 'notes']);
  const id = identifier(input[idField]);
  const kind = String(input.reviewKind);
  if (!REVIEW_KINDS.includes(kind)) bad(400, 'invalid_review_kind');
  if (!['approved', 'rejected'].includes(String(input.decision))) bad(400, 'invalid_review_decision');
  if (typeof input.notes !== 'string' || input.notes.trim().length < 1 || input.notes.trim().length > 4000) bad(400, 'invalid_review_notes');
  return { id, kind, decision: String(input.decision), notes: input.notes.trim() };
}
function reviewFailure(error) {
  const mapped = REVIEW_HTTP[error.code];
  if (!mapped) return [500, 'review_write_failed'];
  return Array.isArray(mapped) ? mapped : [mapped, error.code];
}

export function allowedOriginSet(value) {
  return new Set(['http://127.0.0.1:3000', 'http://localhost:3000', ...String(value ?? '').split(',').map((s) => s.trim()).filter(Boolean)]);
}

function headers(origin, allowed) {
  return {
    ...(origin && allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}

export function routePath(url) {
  const parts = url.pathname.split('/').filter(Boolean);
  // The browser calls /functions/v1/<review-api|content-library-api|content-api>/… (ADR-181).
  const i = Math.max(parts.lastIndexOf('content-api'), parts.lastIndexOf('review-api'), parts.lastIndexOf('content-library-api'));
  return `/${(i >= 0 ? parts.slice(i + 1) : parts).join('/')}`;
}

/* ---------- Visitor practice: the one anonymous route ----------
   Published questions only (status = 'published', served by the
   catalog_questions_status index). Held drafts, Admin-preview, draft,
   in-review, verified and retired rows can never reach this response, and
   the candidate read is bounded at 50 published rows. Only the fields a
   visitor needs to answer are returned: no author, evidence, review notes,
   source rights or internal identifiers beyond the question id. */
const VISITOR_CANDIDATES = 50;
const VISITOR_QUESTIONS = 5;
const VISITOR_RATE_LIMIT = 60;
const VISITOR_RATE_WINDOW_MS = 60_000;
const visitorHits = new Map(); // ip -> { windowStart, count } (per isolate)

function visitorRateLimited(request, nowMs) {
  const ip = request.headers.get('cf-connecting-ip')
    || String(request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
    || 'unknown';
  if (visitorHits.size > 10_000) {
    for (const [key, hit] of visitorHits) if (nowMs - hit.windowStart >= VISITOR_RATE_WINDOW_MS) visitorHits.delete(key);
  }
  const hit = visitorHits.get(ip);
  if (!hit || nowMs - hit.windowStart >= VISITOR_RATE_WINDOW_MS) {
    visitorHits.set(ip, { windowStart: nowMs, count: 1 });
    return false;
  }
  hit.count += 1;
  return hit.count > VISITOR_RATE_LIMIT;
}

function visitorQuestion(row) {
  let options; let provenance; let subjectTags;
  try {
    options = JSON.parse(row.options);
    provenance = JSON.parse(row.provenance);
    subjectTags = JSON.parse(row.subject_tags || '[]');
  } catch { return null; }
  if (typeof row.stem !== 'string' || !row.stem.trim()) return null;
  if (typeof row.explanation !== 'string' || !row.explanation.trim()) return null;
  if (!Array.isArray(options) || options.length < 2 || options.length > 8) return null;
  const seen = new Set();
  const cleanOptions = [];
  for (const option of options) {
    if (!option || typeof option.optionId !== 'string' || !option.optionId.trim()
      || typeof option.text !== 'string' || !option.text.trim() || seen.has(option.optionId)) return null;
    seen.add(option.optionId);
    cleanOptions.push({ optionId: option.optionId, text: option.text });
  }
  if (!seen.has(row.answer_option_id)) return null;
  const kind = ['original', 'ai_generated', 'recalled_pyq', 'licensed_pyq'].includes(provenance?.kind) ? provenance.kind : null;
  if (!kind) return null;
  const exam = typeof provenance.exam === 'string' && provenance.exam.trim() ? provenance.exam.trim().slice(0, 80) : null;
  const year = Number.isSafeInteger(provenance.year) && provenance.year >= 1900 && provenance.year <= 2100 ? provenance.year : null;
  const tags = Array.isArray(subjectTags) ? subjectTags.filter((t) => typeof t === 'string' && t.trim()).slice(0, 6) : [];
  return {
    questionId: row.question_id,
    stem: row.stem,
    options: cleanOptions,
    answerOptionId: row.answer_option_id,
    explanation: row.explanation,
    concept: typeof row.concept_label === 'string' && row.concept_label.trim() ? row.concept_label : null,
    subject: tags[0] ?? null,
    subjectTags: tags,
    provenance: { kind, exam, year },
  };
}

async function visitorPractice(request, deps, origin) {
  const publicHeaders = {
    ...headers(origin, deps.allowedOrigins),
    'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
  };
  const respondPublic = (status, payload, extra = {}) => new Response(JSON.stringify(payload), {
    status, headers: { ...publicHeaders, ...extra },
  });
  if (request.method !== 'GET') return respondPublic(405, { error: 'method_not_allowed' }, { Allow: 'GET', 'Cache-Control': 'no-store' });
  const now = deps.now ? deps.now() : new Date();
  if (visitorRateLimited(request, now.getTime())) {
    return respondPublic(429, { error: 'rate_limited' }, { 'Retry-After': '60', 'Cache-Control': 'no-store' });
  }
  const { results } = await deps.db.prepare(`
    SELECT q.question_id, q.stem, q.options, q.answer_option_id, q.explanation, q.provenance,
      c.label AS concept_label, c.subject_tags,
      (SELECT count(*) FROM content_review_events e
        WHERE e.question_version_id = q.question_version_id AND e.decision = 'approved') AS approved_reviews
    FROM catalog_questions q
    LEFT JOIN catalog_question_concepts qc
      ON qc.question_version_id = q.question_version_id AND qc.role = 'primary'
    LEFT JOIN catalog_concepts c ON c.concept_id = qc.concept_id
    WHERE q.status = 'published'
    ORDER BY approved_reviews DESC, q.published_at DESC, q.question_id ASC
    LIMIT ${VISITOR_CANDIDATES}`).bind().all();
  const candidates = results.map(visitorQuestion).filter(Boolean);
  const random = deps.random ?? Math.random;
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const questions = candidates.slice(0, VISITOR_QUESTIONS);
  return respondPublic(200, { questions, count: questions.length });
}

// deps: { db, identity, keyFor, supabaseUrl, strict, allowedOrigins:Set, now?: () => Date }
export async function handleContentRequest(request, deps) {
  const origin = request.headers.get('origin');
  const respond = (status, payload) => new Response(JSON.stringify(payload), { status, headers: headers(origin, deps.allowedOrigins) });
  try {
    if (origin && !deps.allowedOrigins.has(origin)) return respond(403, { error: 'origin_not_allowed' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(origin, deps.allowedOrigins) });
    // Anonymous visitor practice (Explore page): before the Admin gate, published only.
    if (routePath(new URL(request.url)) === '/public/visitor-practice') return await visitorPractice(request, deps, origin);
    // Learner library routes (ADR-181) use the learner gate, not the Admin gate.
    const lib = libraryPath(new URL(request.url));
    if (lib === '/library' || lib === '/study') return await handleLibraryLearnerRequest(request, lib, deps, respond);
    const now = deps.now ? deps.now() : new Date();
    // deps.authenticate exists only for route tests; the Worker entry never sets it.
    const auth = deps.authenticate ? await deps.authenticate(request) : await authenticateContentAdmin({
      authorization: request.headers.get('authorization'), db: deps.db, identity: deps.identity,
      supabaseUrl: deps.supabaseUrl, keyFor: deps.keyFor, strict: deps.strict, nowSeconds: Math.floor(now.getTime() / 1000),
    });
    const owner = ownerPath(new URL(request.url));
    if (owner !== null) return (await ownerRoutes(request, owner, deps, auth, now, respond)) ?? respond(404, { error: 'not_found' });
    const path = routePath(new URL(request.url));

    if (request.method === 'GET' && path === '/me') {
      const { results } = await deps.db.prepare('SELECT review_kind, expires_at FROM content_reviewer_grants WHERE reviewer_id = ? AND (expires_at IS NULL OR expires_at > ?) ORDER BY review_kind')
        .bind(auth.userId, now.toISOString()).all();
      return respond(200, {
        userId: auth.userId, isAdmin: true, aal: auth.aal, enrollmentRecommended: auth.enrollmentRecommended,
        reviewKinds: results.map((r) => r.review_kind).filter((k) => REVIEW_KINDS.includes(k)),
      });
    }
    if (request.method === 'POST' && path === '/reviews') {
      if (new URL(request.url).search) bad(400, 'query_not_supported');
      const r = reviewInput(await jsonBody(request), 'questionVersionId');
      const receipt = await recordContentReview(deps.db, { questionVersionId: r.id, reviewKind: r.kind, reviewerId: auth.userId, decision: r.decision, notes: r.notes, now });
      return respond(200, { reviewId: receipt.review_id, questionVersionId: r.id, reviewKind: r.kind, decision: r.decision, targetSha256: receipt.target_sha256, reviewedAt: receipt.reviewed_at });
    }

    if (request.method === 'POST' && path === '/note-reviews') {
      if (new URL(request.url).search) bad(400, 'query_not_supported');
      const r = reviewInput(await jsonBody(request), 'noteVersionId');
      const receipt = await recordNeuralNoteReview(deps.db, { noteVersionId: r.id, reviewKind: r.kind, reviewerId: auth.userId, decision: r.decision, notes: r.notes, now });
      return respond(200, { reviewId: receipt.review_id, noteVersionId: r.id, targetType: 'neural_note_version', reviewKind: r.kind, decision: r.decision, targetSha256: receipt.target_sha256, reviewedAt: receipt.reviewed_at, noteStatus: receipt.note_status });
    }

    if (path === '/imports' || path.startsWith('/imports/')) return await importRoutes(request, path, deps, auth, now, respond);
    const review = await reviewRoutes(request, path, deps, auth, now, respond);
    if (review) return review;

    return respond(404, { error: 'not_found' });
  } catch (error) {
    // review-api /me answered every signed-in learner with isAdmin:false; keep that for non-Admins.
    if (error instanceof AuthFailure && error.code === 'content_admin_required' && request.method === 'GET' && routePath(new URL(request.url)) === '/me') return respond(200, { isAdmin: false, reviewKinds: [] });
    if (error instanceof AuthFailure || error instanceof BadRequest) return respond(error.status, { error: error.code });
    if (error instanceof OwnerError) return respond(error.status, { error: error.code });
    if (error instanceof ReviewError) { const [status, code] = reviewFailure(error); return respond(status, { error: code }); }
    return respond(500, { error: 'content_api_error' });
  }
}

// Mirrors content-library-api /imports routes (stage, list, detail, widen, publish).
async function importRoutes(request, path, deps, auth, now, respond) {
  const db = deps.db;
  if (request.method === 'GET' && path === '/imports') {
    const { results } = await db.prepare('SELECT import_id, digest, status, created_at FROM content_library_imports ORDER BY created_at DESC LIMIT 100').bind().all();
    return respond(200, { contractId: 'content-library-inbox-v1', imports: results });
  }
  if (request.method === 'POST' && path === '/imports') {
    const input = await rawJson(request, 2 * 1024 * 1024);
    exactFields(input, ['manifest']);
    try { return respond(200, await stageImport(db, input.manifest, auth.userId)); } catch (e) {
      if (e instanceof LibraryError) return respond(e.message === 'import_payload_conflict' ? 409 : 400, { error: e.message === 'import_payload_conflict' ? 'import_payload_conflict' : 'manifest_invalid' });
      throw e;
    }
  }
  const detail = /^\/imports\/([a-zA-Z0-9:_@.\-]{1,160})(\/publish|\/widen)?$/.exec(path);
  if (!detail) bad(404, 'not_found');
  const importId = detail[1];
  if (request.method === 'GET' && !detail[2]) {
    const row = await db.prepare('SELECT import_id, manifest, digest, status, receipt FROM content_library_imports WHERE import_id = ?').bind(importId).first();
    if (!row) bad(404, 'import_not_found');
    const manifest = JSON.parse(row.manifest);
    const { body } = await readCatalog(db);
    const sourceIds = new Set([...manifest.questions, ...manifest.notes].flatMap((x) => x.sourceIds));
    const sources = [...body.sources, ...manifest.sources.map((x) => ({ ...x, rights: { status: 'unknown', evidence: x.evidence } }))].filter((x, i, all) => sourceIds.has(x.sourceId) && all.findIndex((y) => y.sourceId === x.sourceId) === i);
    const duplicateTargets = manifest.questions.flatMap((candidate) => body.questions.filter((q) => questionSignature(q) === questionSignature(candidate)).map((q) => ({ candidateId: candidate.questionId, canonicalQuestion: q })));
    return respond(200, { import_id: row.import_id, manifest, digest: row.digest, status: row.status, receipt: row.receipt == null ? null : JSON.parse(row.receipt), sources, duplicateTargets });
  }
  if (request.method === 'POST' && detail[2] === '/widen') {
    const input = await jsonBody(request);
    exactFields(input, ['confirm']);
    if (input.confirm !== 'all-learners') bad(400, 'widen_confirmation_required');
    try { return respond(200, await widenAudience(db, importId, auth.userId, { now })); } catch (e) {
      if (e instanceof LibraryError) {
        if (e.message === 'content_admin_required') return respond(403, { error: 'content_admin_required' });
        if (e.message === 'import_not_found') return respond(404, { error: 'import_not_found' });
        return respond(500, { error: 'audience_change_failed' });
      }
      throw e;
    }
  }
  if (request.method === 'POST' && detail[2] === '/publish') {
    const input = await rawJson(request, 65536);
    exactFields(input, ['digest', 'rightsDecisions', 'reviewNotes', 'attested', ...(Object.hasOwn(input, 'audience') ? ['audience'] : [])]);
    // ADR-147: default is the narrowest audience, so an older client can never publish to every learner by omission.
    const audience = input.audience ?? 'admin-preview';
    if (!['admin-preview', 'all-learners'].includes(audience)) bad(400, 'audience_invalid');
    if (typeof input.digest !== 'string' || !/^[a-f0-9]{64}$/.test(input.digest) || input.attested !== true || typeof input.reviewNotes !== 'string' || !input.reviewNotes.trim() || input.reviewNotes.length > 4000 || !Array.isArray(input.rightsDecisions)) bad(400, 'review_attestation_required');
    for (const d of input.rightsDecisions) {
      exactFields(d ?? {}, ['sourceId', 'rightsStatus', 'evidence']);
      if (!['owned', 'licensed', 'public_domain', 'citation_only', 'owner_waived'].includes(d.rightsStatus) || typeof d.evidence !== 'string' || !d.evidence.trim() || d.evidence.length > 4000) bad(400, 'rights_decisions_invalid');
    }
    try {
      return respond(200, await publishImport(db, { importId, reviewer: auth.userId, expectedDigest: input.digest, rightsDecisions: input.rightsDecisions, reviewNotes: input.reviewNotes, attested: true, audience }, { now }));
    } catch (e) {
      if (e instanceof LibraryError) {
        if (/content_admin_required|reviewer_not_authorized/.test(e.message)) return respond(403, { error: 'reviewer_not_authorized' });
        return LIBRARY_KNOWN.has(e.message) ? respond(409, { error: e.message }) : respond(500, { error: 'import_publication_failed' });
      }
      throw e;
    }
  }
  return bad(404, 'not_found');
}

// review-api helpers: same checks and codes.
const UUID_V = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function uuidValue(value, code) { if (typeof value !== 'string' || !UUID_V.test(value)) bad(400, code); return value; }
function boundedInteger(value, min, max, code) { if (!Number.isSafeInteger(value) || value < min || value > max) bad(400, code); return value; }
function reviewKind(value) { if (!REVIEW_KINDS.includes(String(value))) bad(400, 'invalid_review_kind'); return String(value); }
function rightsStatus(value) { if (!['owned', 'licensed', 'public_domain', 'citation_only', 'restricted'].includes(value)) bad(400, 'invalid_rights_status'); return value; }
const noQuery = (request) => { if (new URL(request.url).search) bad(400, 'query_not_supported'); };
const onlyParams = (request, allowed) => { const u = new URL(request.url); if ([...u.searchParams.keys()].some((k) => !allowed.includes(k))) bad(400, 'query_not_supported'); return u.searchParams; };

async function reviewRoutes(request, path, deps, auth, now, respond) {
  const db = deps.db;
  const requireGrant = async (kind) => { if (!(await hasActiveReviewerGrant(db, auth.userId, kind, now))) bad(403, 'reviewer_not_authorized'); };
  const code = (e) => (e instanceof ReviewError ? e.code : e instanceof AdminContentError ? e.message : null);

  if (request.method === 'GET' && path === '/admin-search') {
    const params = onlyParams(request, ['q', 'type']);
    const query = String(params.get('q') || '').trim();
    const type = String(params.get('type') || 'all');
    if (query.length < 2 || query.length > 120) bad(400, 'admin_search_query_invalid');
    if (!['all', 'concept', 'source', 'question'].includes(type)) bad(400, 'admin_search_type_invalid');
    return respond(200, await adminSearch(db, query, type));
  }
  if (request.method === 'GET' && path === '/pipeline-status') {
    noQuery(request);
    // review-api: any active grant of the content Admin (no specific kind).
    const anyGrant = await Promise.all(REVIEW_KINDS.map((k) => hasActiveReviewerGrant(db, auth.userId, k, now)));
    if (!anyGrant.some(Boolean)) bad(403, 'reviewer_not_authorized');
    return respond(200, await pipelineStatus(db, now));
  }
  if (request.method === 'GET' && path === '/queue') {
    const kind = reviewKind(onlyParams(request, ['kind']).get('kind'));
    await requireGrant(kind);
    try { return respond(200, await questionReviewQueue(db, kind, { signMedia: deps.signMedia })); } catch (e) {
      if (e instanceof AdminContentError) return respond(500, { error: e.message });
      throw e;
    }
  }
  if (request.method === 'GET' && path === '/note-queue') {
    const kind = reviewKind(onlyParams(request, ['kind']).get('kind'));
    await requireGrant(kind);
    return respond(200, await noteReviewQueue(db, kind, auth.userId));
  }
  if (request.method === 'POST' && path === '/note-drafts') {
    noQuery(request);
    const input = await jsonBody(request);
    exactFields(input, ['conceptId', 'title', 'bodyMarkdown', 'sourceIds', 'provenance']);
    const conceptId = identifier(input.conceptId);
    if (typeof input.title !== 'string' || input.title.trim().length < 1 || input.title.trim().length > 300) bad(400, 'neural_note_title_invalid');
    if (typeof input.bodyMarkdown !== 'string' || input.bodyMarkdown.trim().length < 1 || input.bodyMarkdown.length > 100000) bad(400, 'neural_note_body_invalid');
    if (!Array.isArray(input.sourceIds) || input.sourceIds.length < 1 || input.sourceIds.length > 100) bad(400, 'neural_note_sources_invalid');
    const sourceIds = input.sourceIds.map(identifier);
    if (new Set(sourceIds).size !== sourceIds.length) bad(400, 'neural_note_sources_duplicate');
    const prov = input.provenance;
    if (!prov || typeof prov !== 'object' || Array.isArray(prov)) bad(400, 'invalid_json');
    exactFields(prov, ['kind', 'evidence']);
    if (!['ai_generated_original', 'human_authored_original', 'licensed_adaptation'].includes(String(prov.kind)) || typeof prov.evidence !== 'string' || prov.evidence.trim().length < 1 || prov.evidence.trim().length > 2000) bad(400, 'neural_note_provenance_invalid');
    try {
      const data = await createNoteDraft(db, { conceptId, title: input.title.trim(), bodyMarkdown: input.bodyMarkdown, sourceIds, provenance: { kind: String(prov.kind), evidence: prov.evidence.trim() }, authorId: auth.userId, now });
      return respond(200, { contractId: 'content-admin-note-draft-receipt-v1', ...data, learnerVisible: false, publicationAuthority: false, reviewAuthority: false, independentReviewRequired: true });
    } catch (e) {
      const c = code(e);
      if (c === 'neural_concept_unknown') return respond(404, { error: 'neural_concept_not_found' });
      if (c === 'neural_source_unknown') return respond(404, { error: 'neural_source_not_found' });
      if (c === 'neural_note_invalid') return respond(400, { error: 'neural_note_invalid' });
      if (c) return respond(c === 'neural_note_draft_conflict_retry' ? 409 : 500, { error: c === 'neural_note_draft_conflict_retry' ? c : 'neural_note_draft_write_failed' });
      throw e;
    }
  }
  if (request.method === 'POST' && path === '/source-rights') {
    noQuery(request);
    const input = await jsonBody(request);
    exactFields(input, ['sourceId', 'rightsStatus', 'evidence']);
    const sourceId = identifier(input.sourceId);
    const status = rightsStatus(input.rightsStatus);
    if (typeof input.evidence !== 'string' || input.evidence.trim().length < 1 || input.evidence.trim().length > 4000) bad(400, 'invalid_rights_evidence');
    await requireGrant('rights');
    try {
      const r = await resolveSourceRights(db, { sourceId, reviewerId: auth.userId, rightsStatus: status, evidence: input.evidence.trim(), now });
      return respond(200, { rightsEventId: r.rights_event_id, sourceId, rightsStatus: status, sourceFingerprintSha256: r.source_fingerprint_sha256, reviewedAt: r.reviewed_at });
    } catch (e) {
      const c = code(e);
      const map = { source_rights_already_resolved: 409, reviewer_not_authorized: 403, unknown_source: [404, 'source_not_found'], invalid_rights_status: 400, invalid_rights_evidence: 400, rights_conflict_retry: 409 };
      if (c) { const m = map[c]; return Array.isArray(m) ? respond(m[0], { error: m[1] }) : respond(m ?? 500, { error: m ? c : 'rights_write_failed' }); }
      throw e;
    }
  }
  if (request.method === 'POST' && path === '/full-question-review') {
    noQuery(request);
    const input = await jsonBody(request);
    exactFields(input, ['questionVersionId', 'medicalNotes', 'referencesNotes', 'rightsNotes', 'attestationVersion', 'attested']);
    const qv = identifier(input.questionVersionId);
    for (const k of REVIEW_KINDS) await requireGrant(k);
    for (const f of ['medicalNotes', 'referencesNotes', 'rightsNotes']) if (typeof input[f] !== 'string' || input[f].trim().length < 1 || input[f].trim().length > 4000) bad(400, 'invalid_review_notes');
    if (input.attestationVersion !== 'full-question-review-attestation-v1' || input.attested !== true) bad(400, 'full_review_attestation_required');
    try {
      return respond(200, await recordFullQuestionReviewBundle(db, { questionVersionId: qv, reviewerId: auth.userId, medicalNotes: input.medicalNotes.trim(), referencesNotes: input.referencesNotes.trim(), rightsNotes: input.rightsNotes.trim(), attestationVersion: input.attestationVersion, attested: true, now }));
    } catch (e) {
      const c = code(e);
      if (!c) throw e;
      if (c === 'reviewer_not_authorized') return respond(403, { error: c });
      if (c === 'unknown_question_version') return respond(404, { error: 'question_not_found' });
      if (['question_not_in_review', 'full_review_requires_unreviewed_version', 'rights_not_resolved', 'review_already_recorded', 'review_conflict_retry'].includes(c)) return respond(409, { error: c === 'review_conflict_retry' ? c : 'full_review_not_available' });
      if (/^(full_review|invalid_review_notes)/.test(c)) return respond(400, { error: c });
      return respond(500, { error: 'review_write_failed' });
    }
  }
  if (request.method === 'POST' && path === '/structured-review-batch') {
    noQuery(request);
    const input = await jsonBody(request);
    exactFields(input, ['targetType', 'targetIds', 'reviewKind', 'decision', 'reasonCode', 'attestationVersion', 'attested']);
    const targetType = String(input.targetType || '');
    if (!['question_version', 'neural_note_version'].includes(targetType)) bad(400, 'structured_review_target_type_invalid');
    if (!Array.isArray(input.targetIds) || input.targetIds.length < 1 || input.targetIds.length > 500) bad(400, 'structured_review_batch_size_invalid');
    const targetIds = input.targetIds.map((v) => (targetType === 'neural_note_version' ? uuidValue(String(v || ''), 'structured_review_target_invalid') : identifier(String(v || ''))));
    const kind = reviewKind(input.reviewKind);
    const decision = String(input.decision || '');
    if (!['approved', 'rejected'].includes(decision)) bad(400, 'invalid_review_decision');
    const reasonCode = String(input.reasonCode || '');
    if (!STRUCTURED_REASONS.includes(reasonCode)) bad(400, 'structured_review_reason_invalid');
    if ((decision === 'approved') !== (reasonCode === 'human_reviewed_no_issue')) bad(400, 'structured_review_reason_decision_mismatch');
    if (input.attestationVersion !== 'structured-human-review-v1' || input.attested !== true) bad(400, 'structured_review_attestation_required');
    await requireGrant(kind);
    try {
      return respond(200, await recordStructuredReviewBatch(db, { targetType, targetIds, reviewKind: kind, reviewerId: auth.userId, decision, reasonCode, attestationVersion: input.attestationVersion, attested: true, now }));
    } catch (e) {
      const c = code(e);
      if (!c) throw e;
      if (c === 'reviewer_not_authorized') return respond(403, { error: c });
      if (c === 'rights_not_resolved') return respond(409, { error: c });
      if (['question_not_in_review', 'neural_note_not_in_review', 'question_review_rejected', 'neural_note_review_rejected', 'review_already_recorded', 'review_conflict_retry'].includes(c)) return respond(409, { error: c === 'review_conflict_retry' ? c : 'structured_review_target_unavailable' });
      const m = c.match(/(?:structured_review|invalid_review|unknown_question|neural_note)[a-z_]*/)?.[0];
      return m ? respond(400, { error: m }) : respond(500, { error: 'structured_review_write_failed' });
    }
  }
  if (request.method === 'GET' && path === '/review-measurements/summary') {
    const experimentId = identifier(onlyParams(request, ['experimentId']).get('experimentId'));
    const any = (await Promise.all(REVIEW_KINDS.map((k) => hasActiveReviewerGrant(db, auth.userId, k, now)))).some(Boolean);
    if (!any) bad(403, 'reviewer_not_authorized');
    return respond(200, await measurementSummary(db, experimentId));
  }
  if (request.method === 'POST' && path === '/review-measurements') {
    noQuery(request);
    const input = await jsonBody(request);
    exactFields(input, ['reviewId', 'workflowMode', 'experimentId', 'clientSessionId', 'foregroundActiveMs', 'elapsedWallMs', 'queueSize']);
    const reviewId = uuidValue(input.reviewId, 'invalid_review_id');
    const clientSessionId = uuidValue(input.clientSessionId, 'invalid_client_session_id');
    const workflowMode = String(input.workflowMode || '');
    if (!['standard', 'claim_first', 'source_first'].includes(workflowMode)) bad(400, 'review_measurement_mode_invalid');
    const experimentId = identifier(input.experimentId);
    const fg = boundedInteger(input.foregroundActiveMs, 0, 14400000, 'review_measurement_timing_invalid');
    const wall = boundedInteger(input.elapsedWallMs, fg, 21600000, 'review_measurement_timing_invalid');
    const queueSize = boundedInteger(input.queueSize, 1, 5000, 'review_measurement_queue_size_invalid');
    try {
      return respond(200, await recordReviewMeasurement(db, { reviewId, reviewerId: auth.userId, workflowMode, experimentId, clientSessionId, foregroundActiveMs: fg, elapsedWallMs: wall, queueSize, now }));
    } catch (e) {
      const c = code(e);
      if (!c) throw e;
      if (c === 'reviewer_not_authorized') return respond(403, { error: c });
      if (c === 'review_measurement_review_unknown') return respond(404, { error: c });
      if (c === 'conflicting_review_measurement_retry') return respond(409, { error: c });
      return respond(c.startsWith('review_measurement') ? 400 : 500, { error: c.startsWith('review_measurement') ? c : 'review_measurement_write_failed' });
    }
  }
  if (request.method === 'GET' && path === '/reference-review-batch/summary') {
    const experimentId = identifier(onlyParams(request, ['experimentId']).get('experimentId'));
    await requireGrant('references');
    return respond(200, await batchMeasurementSummary(db, experimentId));
  }
  if (request.method === 'POST' && path === '/reference-review-batch') {
    noQuery(request);
    const input = await jsonBody(request);
    exactFields(input, ['questionVersionIds', 'decisions', 'notes', 'experimentId', 'workflowMode', 'clientSessionId', 'foregroundActiveMs', 'elapsedWallMs', 'queueSize', 'attestationVersion', 'attested']);
    await requireGrant('references');
    if (!Array.isArray(input.questionVersionIds) || input.questionVersionIds.length !== 7 || !Array.isArray(input.decisions) || input.decisions.length !== 7 || !Array.isArray(input.notes) || input.notes.length !== 7) bad(400, 'review_batch_size_invalid');
    const questionVersionIds = input.questionVersionIds.map(identifier);
    const decisions = input.decisions.map((v) => { const d = String(v || ''); if (!['approved', 'rejected'].includes(d)) bad(400, 'invalid_review_decision'); return d; });
    const notes = input.notes.map((v) => { if (typeof v !== 'string' || v.trim().length < 1 || v.trim().length > 4000) bad(400, 'invalid_review_notes'); return v.trim(); });
    const experimentId = identifier(input.experimentId);
    const workflowMode = String(input.workflowMode || '');
    if (!['claim_first', 'standard'].includes(workflowMode)) bad(400, 'review_batch_workflow_invalid');
    const clientSessionId = uuidValue(input.clientSessionId, 'invalid_client_session_id');
    const fg = boundedInteger(input.foregroundActiveMs, 0, 14400000, 'review_batch_timing_invalid');
    const wall = boundedInteger(input.elapsedWallMs, fg, 21600000, 'review_batch_timing_invalid');
    const queueSize = boundedInteger(input.queueSize, 1, 5000, 'review_batch_timing_invalid');
    if (input.attestationVersion !== 'references-batch-attestation-v1' || input.attested !== true) bad(400, 'review_batch_attestation_required');
    try {
      return respond(200, await recordReferencesBatchWithMeasurement(db, { questionVersionIds, decisions, notes, reviewerId: auth.userId, experimentId, workflowMode, clientSessionId, foregroundActiveMs: fg, elapsedWallMs: wall, queueSize, attestationVersion: input.attestationVersion, attested: true, now }));
    } catch (e) {
      const c = code(e);
      if (!c) throw e;
      if (c === 'reviewer_not_authorized') return respond(403, { error: c });
      if (c === 'review_batch_targets_changed' || c === 'review_already_recorded') return respond(409, { error: 'review_batch_targets_changed' });
      if (c === 'question_not_in_review' || c === 'question_review_rejected') return respond(409, { error: 'review_batch_target_unavailable' });
      if (c === 'review_conflict_retry') return respond(409, { error: c });
      const m = c.match(/(?:review_batch|invalid_review|unknown_question)[a-z_]*/)?.[0];
      return m ? respond(400, { error: m }) : respond(500, { error: 'review_batch_write_failed' });
    }
  }
  // ADR-176: transfer pairs, retention-probe authorization and learner-report triage.
  try { return await researchRoutes(request, path, deps, auth, now, respond); } catch (e) {
    if (e instanceof ResearchRouteError) return respond(e.status, { error: e.code });
    throw e;
  }
}
