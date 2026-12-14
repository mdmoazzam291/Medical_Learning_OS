// Owner learner administration on D1 + the sign-in directory (ADR-167): dashboard, access summary,
// access signals, learner funnel, learner search and detail, throttle, beta access and the audit
// of suspend/restore. Learner data (attempts, sessions, counters, throttles, beta access, audit)
// is read from D1; sign-in facts (email, sign-in times, bans, sessions, two-factor) come from the
// directory. The results equal owner_admin_dashboard_v1, owner_admin_access_summary_v1,
// owner_access_signals_v1, owner_learner_funnel_v1, owner_admin_learner_search_v1/_detail_v1,
// owner_admin_apply_throttle_v1, owner_admin_apply_beta_access_v1 and
// owner_admin_record_auth_action_v1 (checked by scripts/d1-learner-admin-parity-db-check.js),
// except where the dashboard describes the database itself (its size and table count are D1's).
import { readCatalog } from './d1-catalog.js';
import { pgJsonbText } from '../domain/pg-jsonb.js';
import { pgJsonTimestamp } from './d1-content-admin.js';
import { calibrationAttemptsByLearner } from './d1-calibration.js';
import { answerCalibration, pooledCalibration } from '../domain/answer-calibration.js';

export class LearnerAdminError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new LearnerAdminError(code); };
const asRpc = (value) => JSON.parse(pgJsonbText(value));
const stamp = (stored) => (stored == null ? null : pgJsonTimestamp(new Date(stored)));
const iso = (d) => d.toISOString();
const ago = (now, ms) => iso(new Date(now.getTime() - ms));
const DAY = 86400000;
async function rows(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results; }
async function first(db, sql, ...params) { return db.prepare(sql).bind(...params).first(); }
const count = async (db, sql, ...params) => (await first(db, sql, ...params)).n;
const st = (db, sql, ...params) => db.prepare(sql).bind(...params);
const pgTrim = (s) => s.replace(/^ +| +$/g, '');
const after = (stored, now) => stored != null && Date.parse(stored) > now.getTime();
// Asia/Kolkata is UTC+05:30 all year: calendar day of a UTC instant there.
const IST = '+330 minutes';
const istDay = (now) => new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
const dayNumber = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY);

async function admins(db, { singletonOnly = false } = {}) {
  return (await rows(db, `SELECT admin_user_id FROM content_admin_account${singletonOnly ? ' WHERE singleton = 1' : ''}`)).map((r) => r.admin_user_id);
}
async function requireOwner(db, actor) { if (!(await first(db, 'SELECT 1 AS ok FROM content_admin_account WHERE singleton = 1 AND admin_user_id = ?', actor))) fail('content_admin_required'); }
function reasonOk(reason) { if (pgTrim(reason ?? '').length < 10 || [...(reason ?? '')].length > 1000) fail('owner_action_reason_invalid'); }

// ---- owner_admin_access_summary_v1 ----------------------------------------------------------
export async function accessSummary(db, signin, now = new Date()) {
  const overview = await signin.overview(await admins(db, { singletonOnly: true }));
  return asRpc({ contractId: 'owner-admin-access-summary-v1',
    activeBetaLearners: await count(db, 'SELECT count(*) AS n FROM owner_learner_access_state WHERE beta_access_until > ?', iso(now)),
    suspendedLearners: overview.learners.suspended,
    auditEvents: await count(db, 'SELECT count(*) AS n FROM owner_admin_audit_events'),
    latestAuditAt: stamp((await first(db, 'SELECT max(created_at) AS t FROM owner_admin_audit_events')).t) });
}

// ---- owner_admin_dashboard_v1 -------------------------------------------------------------------
export async function dashboard(db, signin, now = new Date()) {
  const overview = await signin.overview(await admins(db, { singletonOnly: true }));
  const { version, updatedAt, body } = await readCatalog(db);
  const questions = body?.questions ?? []; const sources = body?.sources ?? [];
  const objectAgg = (pairs) => Object.fromEntries(pairs);
  const tally = (values) => { const m = new Map(); for (const v of values) m.set(v, (m.get(v) ?? 0) + 1); return [...m]; };
  const inReview = questions.filter((q) => q.status === 'in_review').map((q) => q.questionVersionId);
  const reviewed = new Set((await rows(db, "SELECT target_id, review_kind FROM content_review_events WHERE target_type = 'question_version' AND target_id IN (SELECT value FROM json_each(?))", JSON.stringify(inReview)))
    .map((r) => `${r.target_id}|${r.review_kind}`));
  const pending = []; for (const kind of ['medical', 'references', 'rights']) { const n = inReview.filter((id) => !reviewed.has(`${id}|${kind}`)).length; if (n) pending.push([kind, n]); }
  const rightsDone = new Set((await rows(db, 'SELECT source_id FROM source_rights_events')).map((r) => r.source_id));
  const grants = (await rows(db, 'SELECT g.review_kind, g.granted_at, g.expires_at FROM content_reviewer_grants g JOIN content_admin_account a ON a.singleton = 1 AND a.admin_user_id = g.reviewer_id'))
    .sort((a, b) => (a.review_kind < b.review_kind ? -1 : a.review_kind > b.review_kind ? 1 : 0))
    .map((g) => ({ reviewKind: g.review_kind, grantedAt: stamp(g.granted_at), expiresAt: stamp(g.expires_at), active: g.expires_at == null || after(g.expires_at, now) }));
  const tables = await rows(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'");
  const sizeProbe = await db.prepare('SELECT 1 AS ok').bind().all();
  const t24 = ago(now, DAY); const t7 = ago(now, 7 * DAY);
  return asRpc({
    contractId: 'owner-admin-dashboard-v1', generatedAt: pgJsonTimestamp(now),
    users: overview.users,
    learning: {
      attemptsTotal: await count(db, 'SELECT count(*) AS n FROM study_attempts'),
      attempts24h: await count(db, 'SELECT count(*) AS n FROM study_attempts WHERE recorded_at >= ?', t24),
      attempts7d: await count(db, 'SELECT count(*) AS n FROM study_attempts WHERE recorded_at >= ?', t7),
      activeLearners7d: await count(db, 'SELECT count(DISTINCT learner_id) AS n FROM study_attempts WHERE recorded_at >= ?', t7),
      sessionsTotal: await count(db, 'SELECT count(*) AS n FROM study_sessions'),
      sessions7d: await count(db, 'SELECT count(*) AS n FROM study_sessions WHERE created_at >= ?', t7),
      openSessions: await count(db, 'SELECT count(*) AS n FROM study_sessions WHERE closed = 0'),
      examRunsTotal: await count(db, 'SELECT count(*) AS n FROM exam_runs'),
      examRuns7d: await count(db, 'SELECT count(*) AS n FROM exam_runs WHERE created_at >= ?', t7),
      examCompletedTotal: await count(db, "SELECT count(*) AS n FROM exam_runs WHERE status = 'completed'"),
      latestAttemptAt: stamp((await first(db, 'SELECT max(recorded_at) AS t FROM study_attempts')).t),
    },
    content: {
      catalogVersion: version ?? null, catalogUpdatedAt: stamp(updatedAt),
      concepts: body ? body.concepts.length : null, sources: body ? sources.length : null, questions: body ? questions.length : null,
      questionStatus: objectAgg(tally(questions.map((q) => (typeof q.status === 'string' ? q.status : q.status == null ? 'unknown' : pgJsonbText(q.status))))),
      canonicalNoteStatus: objectAgg((await rows(db, 'SELECT coalesce(status, \'unknown\') AS s, count(*) AS n FROM neural_canonical_note_versions GROUP BY 1')).map((r) => [r.s, r.n])),
      reviewEvidence: await count(db, 'SELECT count(*) AS n FROM content_review_events'),
      pendingReview: objectAgg(pending),
      openLearnerReports: await count(db, 'SELECT count(*) AS n FROM learner_content_issue_reports r WHERE NOT EXISTS (SELECT 1 FROM learner_content_issue_triage_events t WHERE t.report_id = r.id)'),
      // ADR-238: one triage event closes a report (UNIQUE report_id), so this is the pipeline's Closed stage.
      closedLearnerReports: await count(db, 'SELECT count(*) AS n FROM learner_content_issue_triage_events'),
      unresolvedRights: body ? sources.filter((s) => typeof s.sourceId !== 'string' || !rightsDone.has(s.sourceId)).length : null,
    },
    reviewAuthority: { temporary: true, grants },
    ai: { telemetryAvailable: ['ai_runs', 'ai_cost_ledger'].every((t) => tables.some((r) => r.name === t)), requiredTelemetry: ['ai_runs', 'ai_cost_ledger'],
      message: 'AI usage/cost telemetry is shown only after the canonical AI run and cost ledgers exist.' },
    // Describes the D1 database (Postgres reported pg_database_size and its public table count).
    infrastructure: { database: 'healthy', databaseBytes: sizeProbe.meta?.size_after ?? null, publicTableCount: tables.length, catalogFreshnessAt: stamp(updatedAt), managementPlaneTelemetry: 'not_connected' },
  });
}

// ---- owner_access_signals_v1 ----------------------------------------------------------------------
// event->>'durationMs' ~ '^[0-9]+$' and ::bigint < 3000, on the jsonb text copied from Postgres.
const FAST = "CASE WHEN json_type(event, '$.durationMs') = 'integer' AND json_extract(event, '$.durationMs') >= 0 AND json_extract(event, '$.durationMs') < 3000 THEN 1"
  + " WHEN json_type(event, '$.durationMs') = 'text' AND json_extract(event, '$.durationMs') <> '' AND json_extract(event, '$.durationMs') NOT GLOB '*[^0-9]*' AND CAST(json_extract(event, '$.durationMs') AS INTEGER) < 3000 THEN 1 ELSE 0 END";
export async function accessSignals(db, signin, now = new Date()) {
  const since = ago(now, 7 * DAY);
  const attempts = new Map((await rows(db, `SELECT learner_id, count(*) AS attempts, sum(${FAST}) AS fast FROM study_attempts WHERE recorded_at >= ? GROUP BY learner_id`, since)).map((r) => [r.learner_id, r]));
  const dayMax = new Map((await rows(db, `SELECT learner_id, max(n) AS max_n, max(hours) AS max_hours FROM (
      SELECT learner_id, date(recorded_at, '${IST}') AS d, count(*) AS n, count(DISTINCT strftime('%H', recorded_at, '${IST}')) AS hours FROM study_attempts WHERE recorded_at >= ? GROUP BY 1, 2) GROUP BY learner_id`, since)).map((r) => [r.learner_id, r]));
  const counters = new Map((await rows(db, `SELECT learner_id,
      coalesce(max(CASE WHEN bucket = 'library' THEN allowed_count END), 0) AS library_max, coalesce(max(CASE WHEN bucket = 'question' THEN allowed_count END), 0) AS question_max,
      coalesce(sum(CASE WHEN bucket = 'library' THEN allowed_count END), 0) AS library_total, coalesce(sum(denied_count), 0) AS denied
    FROM learner_request_counters WHERE window_kind = 'day' AND window_start >= ? GROUP BY learner_id`, since)).map((r) => [r.learner_id, r]));
  const throttles = new Map((await rows(db, 'SELECT learner_id, throttled_until, limit_factor FROM learner_throttles WHERE throttled_until > ?', iso(now))).map((r) => [r.learner_id, r]));
  const sessions = new Map((await signin.sessionSignals(7)).users.map((s) => [s.userId, s]));
  const ids = [...new Set([...attempts.keys(), ...counters.keys(), ...sessions.keys(), ...throttles.keys()])];
  const excluded = new Set(await admins(db));
  const users = (ids.length ? await signin.users(ids) : []).filter((u) => !excluded.has(u.id));
  return asRpc({ contractId: 'owner-access-signals-v1', generatedAt: pgJsonTimestamp(now), windowDays: 7,
    limits: { question: { perMinute: 90, perDay: 3000 }, library: { perMinute: 60, perDay: 2000 } },
    learners: users.map((u) => {
      const a = attempts.get(u.id); const d = dayMax.get(u.id); const c = counters.get(u.id); const s = sessions.get(u.id); const t = throttles.get(u.id);
      return { learnerId: u.id, email: u.email, suspendedUntil: after(u.bannedUntil, now) ? u.bannedUntil : null,
        throttledUntil: t ? stamp(t.throttled_until) : null, throttleFactor: t ? t.limit_factor : null,
        attempts7d: a?.attempts ?? 0, fastAttempts7d: a?.fast ?? 0, maxAttemptsInDay: d?.max_n ?? 0, maxActiveHoursInDay: d?.max_hours ?? 0,
        libraryReadsMaxDay: c?.library_max ?? 0, libraryReads7d: c?.library_total ?? 0, questionRequestsMaxDay: c?.question_max ?? 0, deniedRequests7d: c?.denied ?? 0,
        liveSessions: s?.sessions ?? 0, distinctIps: s?.distinctIps ?? 0, automationUserAgents: s?.automationUserAgents ?? 0 };
    }) });
}

// ---- owner_learner_funnel_v1 ----------------------------------------------------------------------
export async function learnerFunnel(db, signin, now = new Date()) {
  const excluded = await admins(db);
  const overview = await signin.overview(excluded);
  const today = dayNumber(istDay(now));
  const dayText = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const perLearner = await rows(db, `SELECT learner_id, min(day) AS first_day, max(day) AS last_day, count(*) AS active_days,
      max(CASE WHEN day >= ?1 THEN 1 ELSE 0 END) AS active7, max(CASE WHEN day >= ?2 THEN 1 ELSE 0 END) AS active30
    FROM (SELECT learner_id, date(recorded_at, '${IST}') AS day FROM study_attempts GROUP BY 1, 2) GROUP BY learner_id`, dayText(today - 6), dayText(today - 29));
  const skip = new Set(excluded);
  const live = new Set((perLearner.length ? await signin.users(perLearner.map((r) => r.learner_id)) : []).map((u) => u.id));
  const learners = perLearner.filter((r) => live.has(r.learner_id) && !skip.has(r.learner_id));
  const L = overview.learners;
  return asRpc({ contractId: 'owner-learner-funnel-v1', generatedAt: pgJsonTimestamp(now), excludesAdminAccounts: true,
    accounts: L.accounts, emailConfirmed: L.emailConfirmed, signups7d: L.signups7d, signups30d: L.signups30d,
    studiedOnce: learners.length,
    studiedOnTwoOrMoreDays: learners.filter((r) => r.active_days >= 2).length,
    studiedAgain7DaysAfterFirst: learners.filter((r) => dayNumber(r.last_day) >= dayNumber(r.first_day) + 7).length,
    eligibleFor7DayReturn: learners.filter((r) => dayNumber(r.first_day) <= today - 7).length,
    activeLearners7d: learners.filter((r) => r.active7).length,
    activeLearners30d: learners.filter((r) => r.active30).length,
    twoFactorEnabled: L.twoFactorEnabled, weeklySignups: L.weeklySignups });
}

// ---- ADR-239: calibration across learners (no Postgres original) ---------------------------------
// ADR-223 runs for each learner; Admin accounts and erased accounts (not returned by the sign-in
// directory) are left out before pooling. Only counts leave: no learner id, email or per-learner row.
export async function learnerCalibration(db, signin, now = new Date()) {
  const byLearner = await calibrationAttemptsByLearner(db);
  const skip = new Set(await admins(db));
  const ids = [...byLearner.keys()].filter((id) => !skip.has(id));
  const live = new Set((ids.length ? await signin.users(ids) : []).map((u) => u.id));
  const summaries = ids.filter((id) => live.has(id)).map((id) => answerCalibration(byLearner.get(id)));
  return { ...pooledCalibration(summaries), generatedAt: pgJsonTimestamp(now), excludesAdminAccounts: true, excludesErasedAccounts: true };
}

// ---- owner_admin_learner_detail_v1 / _search_v1 --------------------------------------------------
function learnerView(user, state, isAdmin, now) {
  return { id: user.id, email: user.email, createdAt: user.createdAt, lastSignInAt: user.lastSignInAt, emailConfirmedAt: user.emailConfirmedAt, providers: user.providers,
    bannedUntil: user.bannedUntil, isSuspended: user.bannedUntil != null && after(user.bannedUntil, now), isAdmin,
    betaAccessUntil: stamp(state?.beta_access_until), betaActive: state?.beta_access_until != null && after(state.beta_access_until, now) };
}
async function accessState(db, ids) {
  if (!ids.length) return new Map();
  return new Map((await rows(db, 'SELECT learner_id, beta_access_until FROM owner_learner_access_state WHERE learner_id IN (SELECT value FROM json_each(?))', JSON.stringify(ids))).map((r) => [r.learner_id, r]));
}
// Returns null when the learner does not exist (owner-api answers 404).
export async function learnerDetail(db, signin, learnerId, now = new Date(), { user, state } = {}) {
  const u = user ?? (await signin.users([learnerId]))[0];
  if (!u) return null;
  const owner = new Set(await admins(db, { singletonOnly: true }));
  const s = state !== undefined ? state : (await accessState(db, [u.id])).get(u.id);
  const audit = (await rows(db, 'SELECT id, request_id, action, reason, before_state, after_state, created_at FROM owner_admin_audit_events WHERE learner_id = ? ORDER BY created_at DESC LIMIT 20', u.id))
    .map((e) => ({ id: e.id, requestId: e.request_id, action: e.action, reason: e.reason, beforeState: JSON.parse(e.before_state), afterState: JSON.parse(e.after_state), createdAt: stamp(e.created_at) }));
  return asRpc({ contractId: 'owner-admin-learner-detail-v1', learner: learnerView(u, s, owner.has(u.id), now), audit });
}
// owner-api /learners: search results, each merged with its detail's learner fields.
export async function learnerSearch(db, signin, query, now = new Date()) {
  const found = (await signin.search(query)).users;
  const owner = new Set(await admins(db, { singletonOnly: true }));
  const states = await accessState(db, found.map((u) => u.id));
  return found.map((u) => ({
    ...asRpc({ id: u.id, email: u.email, createdAt: u.createdAt, lastSignInAt: u.lastSignInAt, emailConfirmedAt: u.emailConfirmedAt, providers: u.providers, isAdmin: owner.has(u.id) }),
    ...asRpc(learnerView(u, states.get(u.id), owner.has(u.id), now)),
  }));
}

// ---- learner actions ------------------------------------------------------------------------------
const receipt = (o) => asRpc({ contractId: 'owner-admin-action-receipt-v1', ...o });
async function replay(db, requestId) {
  const e = await first(db, 'SELECT * FROM owner_admin_audit_events WHERE request_id = ?', requestId.toLowerCase());
  return e ? receipt({ idempotent: true, eventId: e.id, action: e.action, learnerId: e.learner_id, afterState: JSON.parse(e.after_state), createdAt: stamp(e.created_at) }) : null;
}
const auditInsert = (db, { id, requestId, actor, learner, action, reason, before, afterState, now }) => st(db,
  'INSERT INTO owner_admin_audit_events (id, request_id, admin_user_id, learner_id, action, reason, before_state, after_state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  id, requestId.toLowerCase(), actor, learner, action, pgTrim(reason), pgJsonbText(before), pgJsonbText(afterState), iso(now));
async function commitOrReplay(db, statements, requestId) {
  try { await db.batch(statements); return null; } catch (error) {
    if (!String(error?.message).includes('UNIQUE constraint failed')) throw error;
    const done = await replay(db, requestId); if (done) return done; throw error;
  }
}

export async function applyThrottle(db, signin, { actor, learner, action, hours, factor, reason, requestId, now = new Date(), newId = () => crypto.randomUUID() }) {
  await requireOwner(db, actor);
  if (actor === learner) fail('owner_target_protected');
  if (!['throttle', 'unthrottle'].includes(action)) fail('owner_throttle_action_invalid');
  reasonOk(reason);
  if (!(await signin.users([learner])).length) fail('owner_learner_not_found');
  const done = await replay(db, requestId); if (done) return done;
  const cur = await first(db, 'SELECT throttled_until, limit_factor FROM learner_throttles WHERE learner_id = ? AND throttled_until > ?', learner, iso(now));
  const before = cur ? { throttledUntil: stamp(cur.throttled_until), limitFactor: cur.limit_factor } : { throttledUntil: null, limitFactor: 1 };
  let write; let afterState;
  if (action === 'throttle') {
    if (hours == null || hours < 1 || hours > 2160) fail('owner_throttle_duration_invalid');
    if (factor == null || factor < 2 || factor > 100) fail('owner_throttle_factor_invalid');
    const until = iso(new Date(now.getTime() + hours * 3600000));
    write = st(db, `INSERT INTO learner_throttles (learner_id, limit_factor, throttled_until, reason, set_by, set_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (learner_id) DO UPDATE SET limit_factor = excluded.limit_factor, throttled_until = excluded.throttled_until, reason = excluded.reason, set_by = excluded.set_by, set_at = excluded.set_at`,
    learner, factor, until, pgTrim(reason), actor, iso(now));
    afterState = { throttledUntil: stamp(until), limitFactor: factor };
  } else {
    write = st(db, 'DELETE FROM learner_throttles WHERE learner_id = ?', learner);
    afterState = { throttledUntil: null, limitFactor: 1 };
  }
  const id = newId();
  const raced = await commitOrReplay(db, [write, auditInsert(db, { id, requestId, actor, learner, action, reason, before, afterState, now })], requestId);
  return raced ?? receipt({ idempotent: false, eventId: id, action, learnerId: learner, afterState, createdAt: stamp(iso(now)) });
}

export async function applyBetaAccess(db, signin, { actor, learner, action, betaUntil, reason, requestId, now = new Date(), newId = () => crypto.randomUUID() }) {
  await requireOwner(db, actor);
  if (actor === learner) fail('owner_target_protected');
  if (!['grant_beta', 'revoke_beta'].includes(action)) fail('owner_beta_action_invalid');
  reasonOk(reason);
  const done = await replay(db, requestId); if (done) return done;
  const user = (await signin.users([learner]))[0];
  if (!user) fail('owner_learner_not_found');
  const until = betaUntil == null ? null : Date.parse(betaUntil);
  if (action === 'grant_beta' && (until === null || until <= now.getTime() || until > now.getTime() + 365 * DAY)) fail('owner_beta_expiry_invalid');
  if (action === 'revoke_beta' && betaUntil != null) fail('owner_beta_expiry_invalid');
  const before = (await learnerDetail(db, signin, learner, now, { user })).learner;
  const stored = action === 'grant_beta' ? iso(new Date(until)) : null;
  const afterState = (await learnerDetail(db, signin, learner, now, { user, state: { beta_access_until: stored } })).learner;
  const id = newId();
  const raced = await commitOrReplay(db, [
    st(db, `INSERT INTO owner_learner_access_state (learner_id, beta_access_until, updated_at, updated_by) VALUES (?, ?, ?, ?)
      ON CONFLICT (learner_id) DO UPDATE SET beta_access_until = excluded.beta_access_until, updated_at = excluded.updated_at, updated_by = excluded.updated_by`, learner, stored, iso(now), actor),
    auditInsert(db, { id, requestId, actor, learner, action, reason, before, afterState, now })], requestId);
  return raced ?? receipt({ idempotent: false, eventId: id, action, learnerId: learner, afterState, createdAt: stamp(iso(now)) });
}

export async function recordAuthAction(db, signin, { actor, learner, action, reason, requestId, before, afterState, now = new Date(), newId = () => crypto.randomUUID() }) {
  await requireOwner(db, actor);
  if (actor === learner) fail('owner_target_protected');
  if (!['suspend', 'restore'].includes(action)) fail('owner_auth_action_invalid');
  reasonOk(reason);
  if (!(await signin.users([learner])).length) fail('owner_learner_not_found');
  const done = await replay(db, requestId); if (done) return done;
  const id = newId();
  const raced = await commitOrReplay(db, [auditInsert(db, { id, requestId, actor, learner, action, reason, before: before ?? {}, afterState: afterState ?? {}, now })], requestId);
  return raced ?? receipt({ idempotent: false, eventId: id, action, learnerId: learner, afterState: afterState ?? null, createdAt: stamp(iso(now)) });
}
