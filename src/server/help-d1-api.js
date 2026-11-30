// Public help assistant on the content Worker (ADR-191): POST /help-api/ask {question}.
// No sign-in needed (people ask how to sign in). Rate limited per requester (salted IP hash, per
// hour) and globally per day, so the free model allowance cannot be exhausted. Questions are never
// stored or logged. deps: { db, faq, allowedOrigins:Set, generate?, salt, now?, perHour?, perDay? }
import { answerHelp, validateQuestion } from '../domain/help-assistant.js';

function cors(origin, allowed) {
  return { ...(origin && allowed.has(origin) ? { 'Access-Control-Allow-Origin': origin } : {}), 'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
async function sha256Hex(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// Increments the bucket; returns the new count. Expired buckets restart at 1.
async function bump(db, bucket, expiresAt, nowIso) {
  const row = await db.prepare(`INSERT INTO mlos_help_ask_counters (bucket, n, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(bucket) DO UPDATE SET n = CASE WHEN mlos_help_ask_counters.expires_at <= ? THEN 1 ELSE mlos_help_ask_counters.n + 1 END,
      expires_at = CASE WHEN mlos_help_ask_counters.expires_at <= ? THEN excluded.expires_at ELSE mlos_help_ask_counters.expires_at END
    RETURNING n`).bind(bucket, expiresAt, nowIso, nowIso).first();
  return Number(row?.n ?? 1);
}

export async function handleHelpRequest(request, deps) {
  const origin = request.headers.get('origin');
  const headers = cors(origin, deps.allowedOrigins);
  const respond = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  const url = new URL(request.url);
  if (!url.pathname.endsWith('/help-api/ask')) return respond(404, { error: 'not_found' });
  if (request.method !== 'POST') return respond(405, { error: 'method_not_allowed' });
  if (!origin || !deps.allowedOrigins.has(origin)) return respond(403, { error: 'origin_not_allowed' });
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return respond(415, { error: 'json_required' });
  const text = await request.text();
  if (text.length > 2048) return respond(413, { error: 'body_too_large' });
  let body; try { body = JSON.parse(text); } catch { return respond(400, { error: 'invalid_json' }); }
  const question = validateQuestion(body?.question);
  if (!question || Object.keys(body).length !== 1) return respond(400, { error: 'invalid_question' });

  const now = (deps.now ?? (() => new Date()))();
  const nowIso = now.toISOString();
  const hour = nowIso.slice(0, 13), day = nowIso.slice(0, 10);
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const who = await sha256Hex(`${deps.salt || 'mlos-help'}|${day}|${ip}`);
  const hourEnd = new Date(Date.parse(hour + ':00:00.000Z') + 3600000).toISOString();
  const dayEnd = new Date(Date.parse(day + 'T00:00:00.000Z') + 86400000).toISOString();
  if (await bump(deps.db, `ip:${who}:${hour}`, hourEnd, nowIso) > (deps.perHour ?? 20)) return respond(429, { error: 'rate_limited' });
  // Over the daily total the FAQ still answers; only the model is skipped.
  const modelAllowed = (await bump(deps.db, `day:${day}`, dayEnd, nowIso)) <= (deps.perDay ?? 500);
  if (Math.random() < 0.02) await deps.db.prepare('DELETE FROM mlos_help_ask_counters WHERE expires_at <= ?').bind(nowIso).run();
  // Free-tier saving: a model-worded answer is cached at the edge for a day, keyed by a hash of the
  // normalised question (the question itself is not kept). Repeats cost no model allowance.
  const cache = deps.cache ?? null;
  const key = cache ? new Request('https://help-cache.medretica.invalid/' + await sha256Hex('v1|' + question.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())) : null;
  if (key) {
    const hit = await cache.match(key).catch(() => null);
    if (hit) { const cached = await hit.json().catch(() => null); if (cached?.mode === 'ai') return respond(200, { ...cached, modelStatus: 'cached' }); }
  }
  const result = await answerHelp(question, deps.faq, { generate: modelAllowed ? deps.generate : null, modelUnavailable: modelAllowed ? null : 'daily_cap' });
  if (key && result.mode === 'ai') {
    await cache.put(key, new Response(JSON.stringify(result), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' } })).catch(() => {});
  }
  return respond(200, result);
}
