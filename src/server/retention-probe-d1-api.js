// retention-probe-api routes on the content Worker (step 20, ADR-175): the learner inbox, start,
// browser render receipt and answer, plus the origin-question handoff (feature-gated). Same paths,
// checks, status codes and response bodies as supabase/functions/retention-probe-api; data from D1
// through src/adapters/d1-retention-probe.js.
// deps: { db, identity, keyFor, supabaseUrl, allowedOrigins:Set, now?: () => Date, authenticate?: test only }
import { authenticateLearner, AuthFailure } from '../adapters/content-worker-auth.js';
import { featureAllowed } from '../adapters/d1-study.js';
import { probeInbox, originReadiness, openOriginSession, recordServed, openProbeSession, recordRendered, answerProbe, ProbeError } from '../adapters/d1-retention-probe.js';

class ApiError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new ApiError(status, code); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const identifier = (value, code = 'invalid_identifier') => { if (typeof value !== 'string' || !/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(value)) fail(400, code); return value; };
const uuidValue = (value, code) => { if (typeof value !== 'string' || !UUID.test(value)) fail(400, code); return value; };
const sha256Value = (value, code) => { if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) fail(400, code); return value; };
const exactFields = (value, required) => { if (required.some((k) => !(k in value)) || Object.keys(value).some((k) => !required.includes(k))) fail(400, 'invalid_fields'); };
function corsHeaders(origin, allowed) {
  return { ...(origin && allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}), 'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
export function probePath(url) {
  const parts = url.pathname.split('/').filter(Boolean);
  const i = parts.lastIndexOf('retention-probe-api');
  return `/${(i >= 0 ? parts.slice(i + 1) : parts).join('/')}`;
}
async function jsonBody(request, maxBytes = 8192) {
  if (Number(request.headers.get('content-length') || 0) > maxBytes) fail(413, 'body_too_large');
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) fail(415, 'json_required');
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) fail(413, 'body_too_large');
  let value; try { value = JSON.parse(text || '{}'); } catch { fail(400, 'invalid_json'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'invalid_json');
  return value;
}
// retention-probe-api's mapRpcError: known codes keep their status; anything else is 500.
const KNOWN = {
  400: ['retention_probe_learner_required', 'retention_probe_session_identity_required', 'retention_probe_render_identity_required', 'retention_probe_answer_identity_required',
    'retention_probe_origin_learner_required', 'retention_probe_origin_session_identity_required', 'invalid_retention_probe_session_request_key', 'invalid_retention_probe_render_request_key',
    'invalid_retention_probe_answer_request_key', 'invalid_retention_probe_question_sha256', 'invalid_retention_probe_option', 'retention_probe_render_question_mismatch'],
  404: ['retention_probe_assignment_not_found', 'retention_probe_served_event_not_found'],
  409: ['retention_probe_delivery_not_ready', 'retention_probe_delivery_replay_not_ready', 'retention_probe_already_answered', 'ordinary_study_session_takes_priority', 'retention_probe_origin_not_ready',
    'retention_probe_origin_session_collision', 'retention_probe_session_not_open', 'retention_probe_browser_render_required', 'retention_probe_served_question_changed', 'retention_probe_medical_binding_changed',
    'retention_probe_session_state_invalid', 'retention_probe_attempt_write_failed', 'retention_probe_session_close_failed', 'retention_probe_session_request_collision', 'retention_probe_render_request_collision'],
};
async function call(fn) {
  try { return await fn(); } catch (e) {
    const text = e instanceof ProbeError ? e.code : '';
    for (const [status, codes] of Object.entries(KNOWN)) for (const code of codes) if (text.includes(code)) fail(Number(status), code);
    if (!(e instanceof ProbeError)) console.error('retention-probe-api operation error', e instanceof Error ? e.message : String(e));
    return fail(500, 'retention_probe_operation_failed');
  }
}

export async function handleRetentionProbeRequest(request, deps) {
  const origin = request.headers.get('origin');
  const allowed = deps.allowedOrigins;
  const headers = { ...corsHeaders(origin, allowed), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const respond = (status, payload) => new Response(JSON.stringify(payload), { status, headers });
  try {
    if (origin && !allowed.has(origin)) fail(403, 'origin_not_allowed');
    if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin, allowed) });
    const now = () => (deps.now ? deps.now() : new Date());
    const db = deps.db;
    const auth = deps.authenticate ? await deps.authenticate(request) : await authenticateLearner({
      authorization: request.headers.get('authorization'), identity: deps.identity, supabaseUrl: deps.supabaseUrl, keyFor: deps.keyFor, nowSeconds: Math.floor(now().getTime() / 1000) });
    const learner = auth.userId;
    const url = new URL(request.url);
    const path = probePath(url);

    if (path === '/origin' || path === '/origin/start') {
      let enabled; try { enabled = await featureAllowed(db, { user: learner, feature: 'retention_origin_handoff', now: now() }); } catch { fail(500, 'feature_entitlement_unavailable'); }
      if (enabled !== true) fail(403, 'feature_not_enabled');
    }
    if (request.method === 'GET' && path === '/inbox') {
      if (url.search) fail(400, 'query_not_supported');
      return respond(200, await call(() => probeInbox(db, { learner, now: now() })));
    }
    if (request.method === 'GET' && path === '/origin') {
      if (url.search) fail(400, 'query_not_supported');
      return respond(200, await call(() => originReadiness(db, { learner, now: now() })));
    }
    if (request.method === 'POST' && path === '/origin/start') {
      if (url.search) fail(400, 'query_not_supported');
      const input = await jsonBody(request);
      exactFields(input, ['sessionId']);
      const sessionId = uuidValue(input.sessionId, 'invalid_session_id');
      return respond(200, await call(() => openOriginSession(db, { learner, session: sessionId, now: now() })));
    }
    if (request.method === 'POST' && path === '/start') {
      if (url.search) fail(400, 'query_not_supported');
      const input = await jsonBody(request);
      exactFields(input, ['assignmentId', 'requestId']);
      const assignmentId = uuidValue(input.assignmentId, 'invalid_assignment_id');
      const requestId = identifier(input.requestId, 'invalid_request_id');
      const inbox = await call(() => probeInbox(db, { learner, now: now() }));
      if (inbox?.state === 'in_progress') {
        if (String(inbox.assignmentId || '') !== assignmentId) fail(409, 'different_retention_probe_in_progress');
        let sessionId = inbox.sessionId ? String(inbox.sessionId) : null;
        if (!sessionId) {
          const proposed = crypto.randomUUID();
          const opened = await call(() => openProbeSession(db, { learner, servedEvent: inbox.servedEventId, session: proposed, requestKey: `session:${inbox.servedEventId}`, now: now() }));
          sessionId = String(opened?.sessionId || proposed);
        }
        return respond(200, { ...inbox, sessionId, resumedExisting: true });
      }
      if (inbox?.state !== 'available' || String(inbox.assignmentId || '') !== assignmentId) fail(409, inbox?.state === 'blocked' ? 'retention_probe_blocked' : 'retention_probe_not_available');
      const served = await call(() => recordServed(db, { learner, assignment: assignmentId, requestKey: requestId, now: now() }));
      const proposed = crypto.randomUUID();
      const opened = await call(() => openProbeSession(db, { learner, servedEvent: served.servedEventId, session: proposed, requestKey: `session:${served.servedEventId}`, now: now() }));
      return respond(200, { contractId: 'retention-probe-learner-start-v1', state: 'in_progress', assignmentId: served.assignmentId, servedEventId: served.servedEventId,
        sessionId: opened?.sessionId || proposed, learnerQuestion: served.learnerQuestion, learnerQuestionSha256: served.learnerQuestionSha256, servedAt: served.servedAt,
        browserRenderedConfirmed: false, learnerViewedConfirmed: false, resumedExisting: false, automaticExecutionEnabled: false, studyNowAuthority: false, masteryInferenceAuthority: false });
    }
    if (request.method === 'POST' && path === '/render') {
      if (url.search) fail(400, 'query_not_supported');
      const input = await jsonBody(request);
      exactFields(input, ['servedEventId', 'learnerQuestionSha256']);
      const servedEventId = uuidValue(input.servedEventId, 'invalid_served_event_id');
      const hash = sha256Value(input.learnerQuestionSha256, 'invalid_question_sha256');
      return respond(200, await call(() => recordRendered(db, { learner, servedEvent: servedEventId, requestKey: `render:${servedEventId}`, learnerQuestionSha256: hash, now: now() })));
    }
    if (request.method === 'POST' && path === '/answer') {
      if (url.search) fail(400, 'query_not_supported');
      const input = await jsonBody(request);
      exactFields(input, ['servedEventId', 'requestId', 'optionId']);
      const servedEventId = uuidValue(input.servedEventId, 'invalid_served_event_id');
      const requestId = identifier(input.requestId, 'invalid_request_id');
      const optionId = identifier(input.optionId, 'invalid_option_id');
      return respond(200, await call(() => answerProbe(db, { learner, servedEvent: servedEventId, requestKey: requestId, option: optionId, now: now() })));
    }
    return fail(404, 'route_not_found');
  } catch (error) {
    if (error instanceof ApiError || error instanceof AuthFailure) return respond(error.status, { error: error.code });
    console.error('retention-probe-api internal error', error instanceof Error ? error.message : String(error));
    return respond(500, { error: 'internal_error' });
  }
}
