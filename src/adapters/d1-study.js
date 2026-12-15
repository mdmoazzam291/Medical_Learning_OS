// Study sessions, answers, the request quota and feature entitlements on D1 (step 20, ADR-169).
// Each function returns what its Postgres function returns, including the {"error": …} objects:
//   startSession          study_start_session (+ study_open_ordinary_session_id_v1)
//   recordAttempt         study_record_attempt (+ _legacy_v1, the BEFORE INSERT presentation
//                         trigger study_bind_question_presentation_v1 and the AFTER INSERT trust
//                         stamp study_stamp_attempt_trust_v1 / question_key_trust_v1)
//   advanceSession        study_advance_session
//   cancelSession         study_cancel_session
//   requestQuota          learner_request_quota_v1
//   featureEntitlements   learner_feature_entitlements_v1 (featureAllowed = learner_feature_allowed_v1)
//   rebuildRevisionState  study_rebuild_revision_state (ADR-170)
//   recordScheduleDecision study_record_schedule_decision
//   recordRecommendationTransport study_record_recommendation_transport_event_v1
//   recordAnswerConfidence study_record_answer_confidence_v1
//   mediaPrompt           content_media_prompt;  adminStatus  content_admin_status_v1
// Checked against the repo migrations (bodies equal to production) by
// scripts/d1-study-parity-db-check.js. Where Postgres raises an error, these throw
// StudyError('study_write_failed') — the code study-api answers for any failed call.
// The per-learner advisory lock is replaced by assertions in the same D1 batch and one re-plan.
import { pgJsonbText, parsePgJson, PgNumber } from '../domain/pg-jsonb.js';
import { pgJsonTimestamp } from './d1-content-admin.js';
import { pgTextCompare } from '../domain/review-targets.js';

export class StudyError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new StudyError(code); };
const raise = () => fail('study_write_failed');
class Retry extends Error {}

// ---- shared helpers ----------------------------------------------------------------------
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof PgNumber);
const isNum = (v) => typeof v === 'number' || v instanceof PgNumber;
const txt = (v) => (v === undefined || v === null ? null : typeof v === 'string' ? v : v instanceof PgNumber ? v.text : typeof v === 'number' || typeof v === 'boolean' ? String(v) : pgJsonbText(v));
const key = (o, k) => (isObj(o) && o[k] !== undefined ? o[k] : undefined); // o->'k' (undefined = SQL NULL)
const keyText = (o, k) => txt(key(o, k)); // o->>'k'
const jv = (v) => (v === undefined ? null : v); // jsonb_build_object value: SQL NULL -> JSON null
const asRpc = (value) => JSON.parse(pgJsonbText(value));
export const asJsonb = (input) => (input === undefined ? undefined : parsePgJson(JSON.stringify(input)));
const doc = (text) => (text == null ? null : parsePgJson(text));
const iso = (d) => d.toISOString();
const st = (db, sql, ...params) => db.prepare(sql).bind(...params);
const first = (db, sql, ...params) => db.prepare(sql).bind(...params).first();
const rows = async (db, sql, ...params) => (await db.prepare(sql).bind(...params).all()).results;
const assertion = (db, code, condition, ...params) => st(db, `INSERT INTO mlos_batch_assertions (code, ok) SELECT ?, CASE WHEN ${condition} THEN 1 ELSE 0 END`, code, ...params);

// jsonb = jsonb: numbers numerically, objects by key set, arrays in order.
export function jsonbEqual(a, b) {
  if (a === undefined || b === undefined) return false;
  if (isNum(a) || isNum(b)) return isNum(a) && isNum(b) && Number(txt(a)) === Number(txt(b));
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => jsonbEqual(x, b[i]));
  const ka = Object.keys(a); const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && jsonbEqual(a[k], b[k]));
}
// jsonb || jsonb: objects merge (right wins); anything else concatenates as arrays.
function jsonbConcat(a, b) {
  if (isObj(a) && isObj(b)) return { ...a, ...b };
  return [...(Array.isArray(a) ? a : [a]), ...(Array.isArray(b) ? b : [b])];
}
// jsonb_array_elements: an object or scalar raises, as Postgres does.
function elements(v) {
  if (Array.isArray(v)) return v;
  throw new Error(isObj(v) ? 'cannot extract elements from an object' : 'cannot extract elements from a scalar');
}
// jsonb_array -> int: negative indexes count from the end.
function arrayAt(arr, i) {
  if (!Array.isArray(arr)) return undefined;
  const j = i < 0 ? arr.length + i : i;
  return j >= 0 && j < arr.length ? arr[j] : undefined;
}
// text::uuid (canonical lowercase form); a bad value raises.
function pgUuid(value) {
  if (value === null || value === undefined) return null;
  let t = String(value).trim();
  if (t.startsWith('{') && t.endsWith('}')) t = t.slice(1, -1);
  if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) raise();
  const h = t.replace(/-/g, '').toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
// text::bigint; a bad value raises.
function pgBigint(text) {
  if (text === null) return null;
  if (!/^\s*[+-]?\d+\s*$/.test(text)) raise();
  const n = BigInt(text.trim());
  if (n > 9223372036854775807n || n < -9223372036854775808n) raise();
  return n;
}
function instant(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) raise();
  return d;
}

async function commit(db, statements) {
  try { await db.batch(statements); } catch (error) {
    const m = String(error?.message ?? error);
    if (m.includes('batch_assertion_failed') || m.includes('UNIQUE constraint failed')) throw new Retry(m);
    raise();
  }
}
// Advisory-lock stand-in: plan, commit, and re-plan once from fresh state if the commit lost a race.
async function serialised(attempt) {
  for (let i = 0; i < 2; i += 1) { try { return await attempt(); } catch (e) { if (!(e instanceof Retry)) throw e; } }
  return raise();
}

const SESSION_COLUMNS = 'id, learner_id, position, question_version_ids, question_started_at, closed, created_at, question_presentations';
const OPEN_ORDINARY = `s.learner_id = ? AND s.closed = 0 AND NOT EXISTS (SELECT 1 FROM study_retention_probe_client_events e
  WHERE e.learner_id = ? AND e.session_id = s.id AND e.event_type = 'session_opened')`;
const sessionRow = (db, id, learner) => first(db, `SELECT ${SESSION_COLUMNS} FROM study_sessions WHERE id = ? AND learner_id = ?`, id, learner);
const sessionUnchanged = (db, s) => assertion(db, 'session_unchanged',
  '(SELECT position || \':\' || closed || \':\' || question_presentations FROM study_sessions WHERE id = ?) IS ?', s.id, `${s.position}:${s.closed}:${s.question_presentations}`);

// ---- study_start_session --------------------------------------------------------------------
export async function startSession(db, { learner, id, ids, started, now = new Date() }) {
  const l = pgUuid(learner); const sid = pgUuid(id); const list = asJsonb(ids); const at = iso(instant(started));
  return serialised(async () => {
    const open = await first(db, `SELECT s.id FROM study_sessions s WHERE ${OPEN_ORDINARY} ORDER BY s.created_at, s.id LIMIT 1`, l, l);
    if (open) {
      // Resuming: time the current question from now, not from when it was first shown.
      await commit(db, [st(db, 'UPDATE study_sessions SET question_started_at = ? WHERE id = ?', at, open.id)]);
      return asRpc({ id: open.id });
    }
    if (list === undefined || list === null) raise();
    await commit(db, [
      assertion(db, 'no_open_ordinary_session', `NOT EXISTS (SELECT 1 FROM study_sessions s WHERE ${OPEN_ORDINARY})`, l, l),
      st(db, 'INSERT INTO study_sessions (id, learner_id, question_version_ids, question_started_at, created_at) VALUES (?, ?, ?, ?, ?)', sid, l, pgJsonbText(list), at, iso(now)),
    ]);
    return asRpc({ id: sid });
  });
}

// ---- question_key_trust_v1 ------------------------------------------------------------------
async function keyTrust(db, questionVersionId) {
  const latest = await first(db, 'SELECT id, level FROM question_key_verification_events WHERE question_version_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1', questionVersionId);
  if (latest) return { level: latest.level, basis: 'key-verification-event', latestId: latest.id };
  const q = questionVersionId === null ? null : await first(db, 'SELECT question_id FROM catalog_questions WHERE question_version_id = ? LIMIT 1', questionVersionId);
  if (!q) return { level: 'unknown', basis: 'question-not-in-catalog', latestId: null };
  const m = await first(db, 'SELECT origins FROM content_library_question_metadata WHERE question_id = ?', q.question_id);
  const origins = m ? doc(m.origins) : undefined; // coalesce(origins,'[]'): only a missing row becomes []
  if (elements(origins === undefined ? [] : origins).some((o) => keyText(o, 'kind') === 'platform' && ['medretica-qbank-s1'].includes(keyText(o, 'platformId')))) {
    return { level: 'key-unverified', basis: 'collection:medretica-qbank-s1', latestId: null };
  }
  return { level: 'reviewed', basis: 'full-question-review', latestId: null };
}

// study_bind_question_presentation_v1: the presentation and the receipt as stored.
async function bindPresentation(db, session, event, receipt) {
  const qv = keyText(event, 'questionVersionId');
  const presentations = doc(session.question_presentations);
  const chosen = qv === null ? undefined : key(presentations, qv);
  const q = qv === null ? null : await first(db, 'SELECT question_id, question_version_id FROM catalog_questions WHERE question_version_id = ?', qv);
  let presentation = chosen !== undefined ? chosen
    : { representation: 'original', sourceQuestionId: q ? q.question_id : null, sourceQuestionVersionId: qv };
  let intelligence = null;
  if (q) {
    const m = await first(db, 'SELECT intelligence FROM content_library_question_metadata WHERE question_id = ? AND intelligence IS NOT NULL', q.question_id);
    const parsed = m ? doc(m.intelligence) : null;
    if (parsed !== null && keyText(parsed, 'sourceQuestionVersionId') === q.question_version_id) intelligence = parsed;
  }
  if (intelligence !== null) {
    presentation = jsonbConcat(presentation, { primaryTask: keyText(intelligence, 'primaryTask'), qualifiers: jv(key(intelligence, 'qualifiers')), reasoningOperations: jv(key(intelligence, 'reasoningOperations')) });
  }
  const derivatives = intelligence === null || key(intelligence, 'derivatives') === undefined ? [] : elements(key(intelligence, 'derivatives'));
  const cues = derivatives.filter((d) => keyText(d, 'representation') === 'revision-cue')
    .map((d) => ({ variantId: keyText(d, 'variantId'), version: jv(key(d, 'version')), stem: keyText(d, 'stem') }));
  return { presentation, receipt: jsonbConcat(receipt, { presentation, revisionCues: cues }) };
}

// ---- study_record_attempt -------------------------------------------------------------------
export async function recordAttempt(db, { learner, session, requestKey, position, option, event, receipt, now = new Date() }) {
  const l = pgUuid(learner); const sid = pgUuid(session);
  const ev = asJsonb(event) ?? null; const rc = asJsonb(receipt) ?? null;
  const reqKey = requestKey == null ? null : String(requestKey); const opt = option == null ? null : String(option);
  return serialised(async () => {
    const s = await sessionRow(db, sid, l);
    if (!s) return asRpc({ error: 'session_not_found' });
    const retry = await first(db, 'SELECT session_id, position, option_id, receipt FROM study_attempts WHERE learner_id = ? AND request_key = ?', l, reqKey);
    if (retry) {
      if (retry.session_id !== sid || retry.position !== position || retry.option_id !== opt) return asRpc({ error: 'conflicting_retry' });
      return asRpc({ receipt: doc(retry.receipt) });
    }
    if (s.closed === 1 || s.position !== position) return asRpc({ error: 'stale_session' });
    if (await first(db, 'SELECT 1 AS x FROM study_attempts WHERE session_id = ? AND position = ?', sid, position)) return asRpc({ error: 'answer_already_recorded' });
    const meta = await first(db, 'SELECT version FROM catalog_meta WHERE id = 1');
    const version = meta ? BigInt(meta.version) : null;
    const wanted = pgBigint(keyText(rc, 'catalogVersion'));
    if (version !== wanted) return asRpc({ error: 'catalog_changed' }); // is distinct from
    // `is distinct from` comparisons: two SQL NULLs are equal.
    const slotQuestion = txt(arrayAt(doc(s.question_version_ids), position));
    if (keyText(ev, 'learnerId') !== l
      || keyText(ev, 'questionVersionId') !== slotQuestion
      || keyText(ev, 'type') !== 'question.answered'
      || keyText(ev, 'schemaVersion') !== '1'
      || !(key(rc, 'event') === undefined ? ev === null : ev !== null && jsonbEqual(key(rc, 'event'), ev))
      || keyText(rc, 'selectedOptionId') !== opt) {
      return asRpc({ error: 'invalid_server_event' });
    }
    const attemptId = pgUuid(keyText(ev, 'eventId'));
    if (attemptId === null) raise();
    let bound; // a failure inside the BEFORE INSERT trigger fails the insert
    try { bound = await bindPresentation(db, s, ev, rc); } catch { raise(); }
    // The trust stamp never blocks the answer (study_stamp_attempt_trust_v1).
    let trust;
    try { trust = await keyTrust(db, keyText(ev, 'questionVersionId')); } catch (e) { trust = { level: 'unknown', basis: `error:${[...String(e?.message ?? e)].slice(0, 200).join('')}`, latestId: null }; }
    const at = iso(now);
    await commit(db, [
      sessionUnchanged(db, s),
      assertion(db, 'catalog_unchanged', '(SELECT version FROM catalog_meta WHERE id = 1) = ?', meta.version),
      assertion(db, 'key_trust_unchanged', `(SELECT id FROM question_key_verification_events WHERE question_version_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 1) IS ?`, keyText(ev, 'questionVersionId'), trust.latestId),
      st(db, 'INSERT INTO study_attempts (id, learner_id, request_key, session_id, position, option_id, event, receipt, recorded_at, presentation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        attemptId, l, reqKey, sid, position, opt, pgJsonbText(ev), pgJsonbText(bound.receipt), at, pgJsonbText(bound.presentation)),
      st(db, 'INSERT INTO study_attempt_trust (attempt_id, learner_id, question_version_id, trust_level, basis, stamped_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (attempt_id) DO NOTHING',
        attemptId, l, keyText(ev, 'questionVersionId'), trust.level ?? 'unknown', trust.basis ?? 'missing', at),
    ]);
    return asRpc({ receipt: bound.receipt });
  });
}

// ---- study_advance_session ------------------------------------------------------------------
export async function advanceSession(db, { learner, session, position, started }) {
  const l = pgUuid(learner); const sid = pgUuid(session); const at = iso(instant(started));
  return serialised(async () => {
    const s = await sessionRow(db, sid, l);
    if (!s) return asRpc({ error: 'session_not_found' });
    if (s.position === position + 1) return asRpc({ id: sid });
    if (s.closed === 1 || s.position !== position) return asRpc({ error: 'stale_session' });
    if (!(await first(db, 'SELECT 1 AS x FROM study_attempts WHERE session_id = ? AND position = ?', sid, position))) return asRpc({ error: 'answer_required' });
    const next = s.position + 1;
    await commit(db, [
      sessionUnchanged(db, s),
      st(db, 'UPDATE study_sessions SET position = ?, closed = CASE WHEN ? = json_array_length(question_version_ids) THEN 1 ELSE 0 END, question_started_at = ? WHERE id = ?', next, next, at, sid),
    ]);
    return asRpc({ id: sid });
  });
}

// ---- study_cancel_session -------------------------------------------------------------------
export async function cancelSession(db, { learner, session }) {
  const l = pgUuid(learner); const sid = pgUuid(session);
  let r;
  try { r = await st(db, 'UPDATE study_sessions SET closed = 1 WHERE id = ? AND learner_id = ?', sid, l).run(); } catch { raise(); }
  if (!r.meta.changes) return asRpc({ error: 'session_not_found' });
  return asRpc({ id: sid });
}

// ---- learner_request_quota_v1 ---------------------------------------------------------------
const MINUTE = 60000; const DAY = 86400000; const IST_MS = 330 * MINUTE;
// Rounds half away from zero, as numeric::integer does (values here are positive).
const pgRound = (x) => Math.sign(x) * Math.round(Math.abs(x));
export async function requestQuota(db, { user, bucket, now = new Date(), random = Math.random }) {
  const u = pgUuid(user);
  if (bucket !== 'question' && bucket !== 'library') raise(); // quota_bucket_invalid
  const t = now.getTime();
  const minute = iso(new Date(Math.floor(t / MINUTE) * MINUTE));
  const dayStartMs = Math.floor((t + IST_MS) / DAY) * DAY - IST_MS;
  const day = iso(new Date(dayStartMs));
  const throttle = await first(db, 'SELECT limit_factor FROM learner_throttles WHERE learner_id = ? AND throttled_until > ?', u, iso(now));
  const factor = throttle ? throttle.limit_factor : 1;
  const limitMinute = Math.max(1, Math.trunc((bucket === 'question' ? 90 : 60) / factor));
  const limitDay = Math.max(1, Math.trunc((bucket === 'question' ? 3000 : 2000) / factor));
  const admin = Boolean(await first(db, 'SELECT 1 AS x FROM content_admin_account WHERE admin_user_id = ?', u));
  const used = async (kind, start) => (await first(db, 'SELECT allowed_count FROM learner_request_counters WHERE learner_id = ? AND bucket = ? AND window_kind = ? AND window_start = ?', u, bucket, kind, start))?.allowed_count ?? 0;
  const usedMinute = await used('minute', minute); const usedDay = await used('day', day);
  const upsert = (kind, start, column) => st(db, `INSERT INTO learner_request_counters (learner_id, bucket, window_kind, window_start, ${column}) VALUES (?, ?, ?, ?, 1)
    ON CONFLICT (learner_id, bucket, window_kind, window_start) DO UPDATE SET ${column} = learner_request_counters.${column} + 1`, u, bucket, kind, start);
  if (!admin && (usedMinute >= limitMinute || usedDay >= limitDay)) {
    await commit(db, [upsert('day', day, 'denied_count')]);
    const retry = usedDay >= limitDay ? Math.max(60, pgRound((dayStartMs + DAY - t) / 1000)) : Math.max(1, 60 - pgRound((t % MINUTE) / 1000));
    return asRpc({ allowed: false, bucket, throttled: factor > 1, retryAfterSeconds: retry });
  }
  const statements = [upsert('minute', minute, 'allowed_count'), upsert('day', day, 'allowed_count')];
  if (random() < 0.02) statements.push(st(db, "DELETE FROM learner_request_counters WHERE learner_id = ? AND window_kind = 'minute' AND window_start < ?", u, iso(new Date(t - DAY))));
  await commit(db, statements);
  return asRpc({ allowed: true, bucket, throttled: factor > 1 });
}

// ---- learner_feature_entitlements_v1 / learner_feature_allowed_v1 ---------------------------
export async function featureEntitlements(db, { user, now = new Date() }) {
  const u = pgUuid(user);
  const betaActive = Boolean(await first(db, 'SELECT 1 AS x FROM owner_learner_access_state WHERE learner_id = ? AND beta_access_until > ?', u, iso(now)));
  const ownerPreview = Boolean(await first(db, 'SELECT 1 AS x FROM content_admin_account WHERE singleton = 1 AND admin_user_id = ?', u));
  const features = {};
  for (const f of await rows(db, 'SELECT feature_key, audience, description, mapped_surface FROM owner_feature_flags')) {
    features[f.feature_key] = { enabled: f.audience === 'all' || (f.audience === 'beta' && (betaActive || ownerPreview)), audience: f.audience, description: f.description, mappedSurface: f.mapped_surface };
  }
  return asRpc({ contractId: 'learner-feature-entitlements-v1', betaActive, ownerPreview, features });
}
export async function featureAllowed(db, { user, feature, now = new Date() }) {
  const e = await featureEntitlements(db, { user, now });
  return feature != null && Object.hasOwn(e.features, feature) ? e.features[feature].enabled === true : false;
}

// ---- casts used by the evidence functions ---------------------------------------------------
const ID_PATTERN = /^[a-zA-Z0-9:_@.\-]{1,160}$/;
const stampOf = (stored) => (stored == null ? null : pgJsonTimestamp(new Date(stored)));
// text::timestamptz for the ISO-style forms the server writes (session time zone UTC); other
// forms raise here. Kept to millisecond precision (JavaScript dates).
// Also the special words now, today, yesterday, tomorrow and epoch (UTC days); 'infinity' has no
// JavaScript date and raises here, where Postgres would accept it.
function pgTimestamptz(text, now = new Date()) {
  if (text === null) return null;
  const word = text.trim().toLowerCase();
  const midnight = Math.floor(now.getTime() / DAY) * DAY;
  const special = { now: now.getTime(), today: midnight, yesterday: midnight - DAY, tomorrow: midnight + DAY, epoch: 0 };
  if (Object.hasOwn(special, word)) return new Date(special[word]);
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?\s*$/i.exec(text);
  if (!m) raise();
  const zone = m[8] ? (m[8].toUpperCase() === 'Z' ? 'Z' : m[8].length === 3 ? `${m[8]}:00` : m[8].includes(':') ? m[8] : `${m[8].slice(0, 3)}:${m[8].slice(3)}`) : 'Z';
  const frac = m[7] ? m[7].slice(0, 4).padEnd(4, '0') : '.000';
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4] ?? '00'}:${m[5] ?? '00'}:${m[6] ?? '00'}${frac}${zone}`);
  if (Number.isNaN(d.getTime())) raise();
  return d;
}
// text::boolean (Postgres accepts these spellings and unique prefixes, any case, trimmed).
function pgBoolean(text) {
  if (text === null) return null;
  const t = text.trim().toLowerCase();
  if (t === '1' || t === 'on' || (t && 'true'.startsWith(t)) || (t && 'yes'.startsWith(t))) return true;
  if (t === '0' || t === 'off' || t === 'of' || (t && 'false'.startsWith(t)) || (t && 'no'.startsWith(t))) return false;
  return raise();
}
const original = (row) => keyText(doc(row.presentation), 'representation') === 'original';

// ---- study_rebuild_revision_state -----------------------------------------------------------
const INTERVAL = { incorrect: 10 * MINUTE, one: DAY, two: 3 * DAY, three: 7 * DAY, four: 14 * DAY, more: 30 * DAY };
export async function rebuildRevisionState(db, { learner, questionVersionId = null, now = new Date() }) {
  const l = pgUuid(learner);
  if (l === null) raise(); // learner_required
  if (questionVersionId !== null && !ID_PATTERN.test(questionVersionId)) raise(); // invalid_question_version_id
  return serialised(async () => {
    const all = (await rows(db, 'SELECT id, event, presentation FROM study_attempts WHERE learner_id = ?', l)).filter(original)
      .map((r) => ({ id: r.id, event: doc(r.event) }))
      .filter((r) => questionVersionId === null || keyText(r.event, 'questionVersionId') === questionVersionId);
    const groups = new Map();
    for (const r of all) { const k = keyText(r.event, 'questionVersionId'); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    for (const list of groups.values()) {
      if (new Set(list.map((r) => keyText(r.event, 'conceptId')).filter((c) => c !== null)).size !== 1) raise(); // revision_evidence_concept_conflict
    }
    const at = iso(now); const inserts = [];
    for (const [qv, list] of groups) {
      if (qv === null) raise(); // question_version_id is not null
      const evidence = list.map((r) => ({ id: r.id, concept: keyText(r.event, 'conceptId'), occurred: pgTimestamptz(keyText(r.event, 'occurredAt'), now),
        correct: pgBoolean(keyText(r.event, 'correct')), duration: pgBigint(keyText(r.event, 'durationMs')) }));
      if (evidence.some((e) => e.occurred === null)) raise(); // ordering and the time columns need a time
      evidence.sort((a, b) => b.occurred - a.occurred || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)); // occurred desc, id desc
      const latest = evidence[0];
      const correct = evidence.filter((e) => e.correct === true).length; const incorrect = evidence.filter((e) => e.correct === false).length;
      const firstIncorrect = evidence.findIndex((e) => e.correct === false);
      const consecutive = latest.correct === false ? 0 : firstIncorrect < 0 ? evidence.length : firstIncorrect;
      const step = latest.correct === false ? INTERVAL.incorrect : consecutive <= 1 ? INTERVAL.one : consecutive === 2 ? INTERVAL.two : consecutive === 3 ? INTERVAL.three : consecutive === 4 ? INTERVAL.four : INTERVAL.more;
      const times = evidence.map((e) => e.occurred.getTime());
      if (latest.correct === null || latest.duration === null || correct + incorrect !== evidence.length || latest.duration < 0n || latest.duration > 9007199254740991n) raise();
      inserts.push(st(db, `INSERT INTO study_revision_state (learner_id, question_version_id, concept_id, attempts, correct, incorrect, consecutive_correct, latest_correct,
        first_attempt_at, last_attempt_at, last_duration_ms, policy_id, policy_version, due_at, projection_version, evidence_event_count, evidence_last_event_id, projected_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'bootstrap-binary-v1', 1, ?, 1, ?, ?, ?)`,
      l, qv, evidence.map((e) => e.concept).filter((c) => c !== null).sort(pgTextCompare)[0] ?? null, evidence.length, correct, incorrect, consecutive, latest.correct ? 1 : 0,
      iso(new Date(Math.min(...times))), iso(new Date(Math.max(...times))), Number(latest.duration), iso(new Date(Math.max(...times) + step)), evidence.length, latest.id, at));
    }
    const scope = questionVersionId === null ? '' : ' AND question_version_id = ?';
    await commit(db, [
      assertion(db, 'attempts_unchanged', '(SELECT count(*) FROM study_attempts WHERE learner_id = ?) = ?', l, (await first(db, 'SELECT count(*) AS n FROM study_attempts WHERE learner_id = ?', l)).n),
      st(db, `DELETE FROM study_revision_state WHERE learner_id = ?${scope}`, ...(questionVersionId === null ? [l] : [l, questionVersionId])),
      ...inserts,
    ]);
    return asRpc({ learnerId: l, questionVersionId, projected: inserts.length, policyId: 'bootstrap-binary-v1', policyVersion: 1, projectionVersion: 1 });
  });
}

// ---- study_record_schedule_decision ---------------------------------------------------------
const decisionReceipt = (r) => asRpc({ id: r.id, attemptId: r.attempt_id, questionVersionId: r.question_version_id, policyId: r.policy_id, policyVersion: r.policy_version,
  role: r.role, configVersion: r.config_version, evidenceCutoffAt: stampOf(r.evidence_cutoff_at), proposedDueAt: stampOf(r.proposed_due_at), createdAt: stampOf(r.created_at) });
export async function recordScheduleDecision(db, { learner, attempt, policyId, policyVersion, role, configVersion, proposedDueAt, decision, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = pgUuid(learner); const a = pgUuid(attempt);
  const due = proposedDueAt == null ? null : instant(proposedDueAt); const dec = asJsonb(decision) ?? null;
  if (l === null || a === null) raise();
  if (policyId == null || !/^[a-zA-Z0-9:_@.\-]{1,120}$/.test(policyId) || configVersion == null || !ID_PATTERN.test(configVersion) || policyVersion == null || policyVersion <= 0) raise();
  if (role !== 'authoritative' && role !== 'shadow') raise();
  if (due === null || dec === null || !isObj(dec)) raise();
  return serialised(async () => {
    const row = await first(db, 'SELECT event FROM study_original_attempt_evidence_v1 WHERE id = ? AND learner_id = ?', a, l);
    if (!row) return asRpc({ error: 'attempt_not_found' });
    const event = doc(row.event);
    const qv = keyText(event, 'questionVersionId'); const cutoff = pgTimestamptz(keyText(event, 'occurredAt'), now);
    const existing = await first(db, 'SELECT * FROM study_schedule_decision_events WHERE attempt_id = ? AND policy_id = ? AND policy_version = ? AND config_version = ?', a, policyId, policyVersion, configVersion);
    if (existing) {
      const differs = (x, y) => x !== null && y !== null && x !== y; // `<>` with a NULL side is not true
      if (existing.learner_id !== l || differs(existing.question_version_id, qv) || existing.role !== role
        || Date.parse(existing.proposed_due_at) !== due.getTime() || !jsonbEqual(doc(existing.decision), dec)) return asRpc({ error: 'conflicting_schedule_decision' });
      return decisionReceipt(existing);
    }
    if (qv === null || cutoff === null) raise();
    const r = { id: newId(), learner_id: l, attempt_id: a, question_version_id: qv, policy_id: policyId, policy_version: policyVersion, role, config_version: configVersion,
      evidence_cutoff_at: iso(cutoff), proposed_due_at: iso(due), decision: pgJsonbText(dec), created_at: iso(now) };
    await commit(db, [st(db, `INSERT INTO study_schedule_decision_events (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map(() => '?').join(', ')})`, ...Object.values(r))]);
    return decisionReceipt(r);
  });
}

// ---- study_record_recommendation_transport_event_v1 -----------------------------------------
const TRANSPORT_KINDS = ['hosted-browser-cors', 'local-browser-cors', 'authenticated-api'];
export async function recordRecommendationTransport(db, { learner, session, attempt, transportKind, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = pgUuid(learner); const sid = pgUuid(session); const a = pgUuid(attempt);
  if (l === null || sid === null || a === null) raise();
  if (!TRANSPORT_KINDS.includes(transportKind)) raise();
  return serialised(async () => {
    const rec = await first(db, 'SELECT id, plan FROM study_recommendation_events WHERE learner_id = ? AND session_id = ? LIMIT 1', l, sid);
    if (!rec) return asRpc({ contractId: 'study-now-transport-receipt-v1', recorded: false, reason: 'not-study-now-session' });
    const att = await first(db, 'SELECT id, event FROM study_attempts WHERE id = ? AND learner_id = ? AND session_id = ? LIMIT 1', a, l, sid);
    if (!att) raise(); // study_now_transport_attempt_not_found
    const selected = key(doc(rec.plan), 'selected');
    const qv = keyText(doc(att.event), 'questionVersionId');
    if (selected === undefined || !elements(selected).some((item) => { const v = keyText(item, 'questionVersionId'); return v !== null && v === qv; })) raise(); // not recommended
    const existing = await first(db, 'SELECT * FROM study_recommendation_transport_events WHERE attempt_id = ? LIMIT 1', a);
    let r = existing;
    if (existing) {
      if (existing.learner_id !== l || existing.session_id !== sid || existing.transport_kind !== transportKind) raise(); // event conflict
    } else {
      r = { id: newId(), learner_id: l, recommendation_id: rec.id, session_id: sid, attempt_id: a, event_kind: 'answer', transport_kind: transportKind, recorded_at: iso(now) };
      await commit(db, [st(db, `INSERT INTO study_recommendation_transport_events (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map(() => '?').join(', ')})`, ...Object.values(r))]);
    }
    return asRpc({ contractId: 'study-now-transport-receipt-v1', recorded: true, transportEventId: r.id, recommendationId: r.recommendation_id, sessionId: r.session_id,
      attemptId: r.attempt_id, eventKind: r.event_kind, transportKind: r.transport_kind, recordedAt: stampOf(r.recorded_at) });
  });
}

// ---- study_record_answer_confidence_v1 ------------------------------------------------------
const CONFIDENCE = ['guess', 'unsure', 'fairly_sure', 'certain'];
const confidenceReceipt = (r) => asRpc({ schemaVersion: 1, type: 'confidence.recorded', id: r.id, attemptId: r.attempt_id, questionVersionId: r.question_version_id, confidence: r.confidence,
  scaleId: r.scale_id, promptId: r.prompt_id, recordedAt: stampOf(r.recorded_at), inferenceAuthority: false, scoringAuthority: false, recommendationAuthority: false });
export async function recordAnswerConfidence(db, { learner, session, confidence, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = pgUuid(learner); const sid = pgUuid(session);
  if (l === null || sid === null) raise();
  if (!CONFIDENCE.includes(confidence)) raise();
  return serialised(async () => {
    const s = await sessionRow(db, sid, l);
    if (!s) return asRpc({ error: 'session_not_found' });
    const att = await first(db, 'SELECT id, event FROM study_attempts WHERE learner_id = ? AND session_id = ? AND position = ? ORDER BY recorded_at DESC, id DESC LIMIT 1', l, sid, s.position);
    if (!att) return asRpc({ error: 'accepted_attempt_not_found' });
    const existing = await first(db, 'SELECT * FROM study_answer_confidence_events WHERE attempt_id = ?', att.id);
    if (existing) {
      if (existing.learner_id !== l || existing.confidence !== confidence) return asRpc({ error: 'conflicting_answer_confidence' });
      return confidenceReceipt(existing);
    }
    const qv = keyText(doc(att.event), 'questionVersionId');
    if (qv === null) raise();
    const r = { id: newId(), learner_id: l, attempt_id: att.id, question_version_id: qv, confidence, scale_id: 'answer-confidence-4-v1', prompt_id: 'pre-answer-confidence-v1', recorded_at: iso(now) };
    await commit(db, [st(db, `INSERT INTO study_answer_confidence_events (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map(() => '?').join(', ')})`, ...Object.values(r))]);
    return confidenceReceipt(r);
  });
}

// ---- content_media_prompt and content_admin_status_v1 ---------------------------------------
export async function mediaPrompt(db, questionVersionId) {
  const media = (await rows(db, `SELECT a.media_asset_version_id, a.modality, a.mime_type, a.width, a.height, a.delivery_ref, l.blind_first_look, l.display_order
    FROM content_question_media_links l JOIN content_media_assets a ON a.media_asset_version_id = l.media_asset_version_id
    WHERE l.question_version_id = ? AND l.role = 'prompt'`, questionVersionId))
    .sort((x, y) => x.display_order - y.display_order || pgTextCompare(x.media_asset_version_id, y.media_asset_version_id))
    .map((r) => ({ mediaAssetVersionId: r.media_asset_version_id, modality: r.modality, mimeType: r.mime_type, width: r.width, height: r.height, deliveryRef: r.delivery_ref, blindFirstLook: r.blind_first_look === 1 }));
  const v = await first(db, 'SELECT schema_version, task_type, media_asset_version_id FROM content_visual_interaction_profiles WHERE question_version_id = ? LIMIT 1', questionVersionId);
  return asRpc({ contractId: 'content-media-prompt-v1', questionVersionId, media,
    visualInteraction: v ? { schemaVersion: v.schema_version, taskType: v.task_type, mediaAssetVersionId: v.media_asset_version_id } : null });
}
export async function adminStatus(db, { user, now = new Date() }) {
  const u = pgUuid(user);
  const isAdmin = Boolean(await first(db, 'SELECT 1 AS x FROM content_admin_account WHERE singleton = 1 AND admin_user_id = ?', u));
  const kinds = (await rows(db, `SELECT g.review_kind FROM content_reviewer_grants g JOIN content_admin_account a ON a.singleton = 1 AND a.admin_user_id = g.reviewer_id
    WHERE g.reviewer_id = ? AND (g.expires_at IS NULL OR g.expires_at > ?)`, u, iso(now))).map((r) => r.review_kind).sort(pgTextCompare);
  return asRpc({ contractId: 'content-admin-status-v1', isAdmin, reviewKinds: kinds });
}

// Shared with d1-study-evidence.js (same casts and batch rules).
export const studyInternals = { isObj, txt, key, keyText, jv, asRpc, doc, iso, st, first, rows, assertion, commit, serialised, raise, pgUuid, pgBigint, pgBoolean, pgTimestamptz, instant, stampOf, elements, jsonbEqual, ID_PATTERN, OPEN_ORDINARY, sessionRow };
