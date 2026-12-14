// Parity check (ADR-167): the owner learner-administration functions as they run today on
// Postgres (learner data and auth.* in one database) against the split design: learner data in
// D1, sign-in facts from the new Supabase lookups (20261127120000_signin_lookups.sql). Both run on
// the same synthetic users, sessions, two-factor factors and learner activity; outputs must match
// except values that are volatile by nature (generation time, new IDs, the database's own size).
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-learner-admin-parity-db-check.js
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { catalogLoadStatements, runStatements } from '../src/adapters/d1-catalog.js';
import { pgJsonbText, parsePgJson } from '../src/domain/pg-jsonb.js';
import { LearnerAdminError, accessSummary, dashboard, accessSignals, learnerFunnel, learnerDetail, learnerSearch, applyThrottle, applyBetaAccess, recordAuthAction } from '../src/adapters/d1-learner-admin.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = new PGlite();
const migrations = new URL('../supabase/migrations/', import.meta.url);
const files = await readdir(migrations);
const fileText = async (suffix) => readFile(new URL(files.find((x) => x.endsWith(suffix)), migrations), 'utf8');
const fn = (text, name) => { const all = [...text.matchAll(new RegExp(`create (?:or replace )?function public\\.${name}\\([\\s\\S]*?as (\\$[a-z_]*\\$)[\\s\\S]*?\\1;`, 'gi'))]; return all[all.length - 1][0]; };
const body = JSON.parse(await readFile(new URL('../data/content-draft.json', import.meta.url), 'utf8'));

// ---- Postgres: auth.* stand-in, learner tables, the original functions and the new lookups ----
await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
 create table auth.users(id uuid primary key, email text, created_at timestamptz, last_sign_in_at timestamptz, email_confirmed_at timestamptz, raw_app_meta_data jsonb, banned_until timestamptz, deleted_at timestamptz);
 create table auth.sessions(id uuid primary key, user_id uuid, aal text, created_at timestamptz, updated_at timestamptz, ip inet, user_agent text);
 create table auth.mfa_factors(id uuid primary key default gen_random_uuid(), user_id uuid, status text);
 create table content_admin_account(singleton boolean not null default true, admin_user_id uuid);
 create table owner_learner_access_state(learner_id uuid primary key, beta_access_until timestamptz, updated_at timestamptz, updated_by uuid);
 create table owner_admin_audit_events(id uuid primary key default gen_random_uuid(), request_id uuid unique, admin_user_id uuid, learner_id uuid, action text, reason text, before_state jsonb, after_state jsonb, created_at timestamptz not null default now());
 create table learner_throttles(learner_id uuid primary key, limit_factor int, throttled_until timestamptz, reason text, set_by uuid, set_at timestamptz);
 create table learner_request_counters(learner_id uuid, bucket text, window_kind text, window_start timestamptz, allowed_count int, denied_count int);
 create table study_attempts(id uuid primary key default gen_random_uuid(), learner_id uuid, recorded_at timestamptz, event jsonb);
 create table study_sessions(id uuid primary key default gen_random_uuid(), created_at timestamptz, closed boolean);
 create table exam_runs(id uuid primary key default gen_random_uuid(), created_at timestamptz, status text);
 create table study_catalog(id int primary key, version bigint, body jsonb, updated_at timestamptz);
 create table neural_canonical_note_versions(id uuid primary key default gen_random_uuid(), status text);
 create table content_reviewer_grants(reviewer_id uuid, review_kind text, granted_at timestamptz, expires_at timestamptz);
 create table learner_content_issue_reports(id uuid primary key);
 create table learner_content_issue_triage_events(report_id uuid);
 create table source_rights_events(source_id text);
 create table content_review_events(target_type text, target_id text, review_kind text);`);
for (const [suffix, names] of [['_owner_admin_console_v1.sql', ['owner_admin_dashboard_v1', 'owner_admin_learner_search_v1']], ['_owner_operations_v2.sql', ['owner_admin_learner_detail_v1', 'owner_admin_apply_beta_access_v1', 'owner_admin_record_auth_action_v1']],
  ['_owner_operations_v2_followup.sql', ['owner_admin_access_summary_v1']], ['_learner_access_protection.sql', ['owner_access_signals_v1', 'owner_admin_apply_throttle_v1']], ['_two_factor_runtime_gate_and_learner_funnel.sql', ['owner_learner_funnel_v1']]]) {
  const text = await fileText(suffix);
  for (const name of names) await pg.exec(fn(text, name));
}
await pg.exec(await fileText('_signin_lookups.sql'));

// ---- D1 ----
const snapshot = JSON.parse(await readFile(new URL('../ops/d1-content/postgres-schema-snapshot.json', import.meta.url), 'utf8'));
const d1 = createD1({ guards: false });
await runStatements(d1, catalogLoadStatements(body, { version: 7, updatedAt: '2026-11-20T00:00:00.120Z' }));
d1.applyGuards();
function seed(table, values) {
  const cols = snapshot.tables.find((t) => t.t === table).cols;
  const fill = (c) => (/^(integer|bigint|smallint)$/.test(c.ty) ? 1 : c.ty === 'boolean' ? 1 : /jsonb|\[\]/.test(c.ty) ? '{}' : c.ty === 'timestamp with time zone' ? '2026-01-01T00:00:00.000Z' : c.ty === 'uuid' ? crypto.randomUUID() : `x-${crypto.randomUUID()}`);
  const use = cols.filter((c) => c.n in values || (c.nn && c.d == null));
  d1.raw.exec('PRAGMA ignore_check_constraints = ON; PRAGMA foreign_keys = OFF;');
  try { d1.raw.prepare(`INSERT INTO ${table} (${use.map((c) => c.n).join(', ')}) VALUES (${use.map(() => '?').join(', ')})`).run(...use.map((c) => (c.n in values ? values[c.n] : fill(c)))); }
  finally { d1.raw.exec('PRAGMA ignore_check_constraints = OFF;'); }
}
const toD1 = (v) => (v === true ? 1 : v === false ? 0 : v !== null && typeof v === 'object' ? pgJsonbText(parsePgJson(JSON.stringify(v))) : v);
async function both(table, values, { pgOnly = false } = {}) {
  const keys = Object.keys(values);
  await pg.query(`insert into ${table}(${keys.join(',')}) values(${keys.map((_, i) => `$${i + 1}`).join(',')})`, keys.map((k) => values[k]));
  if (!pgOnly) seed(table, Object.fromEntries(keys.map((k) => [k, toD1(values[k])])));
}
await pg.query('insert into study_catalog values(1, 7, $1, $2)', [body, '2026-11-20T00:00:00.120Z']);

// ---- data (relative to now, away from day and window edges) ----
const NOW = Date.now(); const H = 3600000; const D = 24 * H;
const at = (ms) => new Date(NOW + ms).toISOString();
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [A, L1, L2, L3, L4, L5] = [1, 2, 3, 4, 5, 6].map(id);
const user = (u, o) => pg.query('insert into auth.users values($1,$2,$3,$4,$5,$6,$7,$8)', [u, o.email, o.created, o.last ?? null, o.confirmed ?? null, o.meta ?? { providers: ['email'] }, o.banned ?? null, o.deleted ?? null]);
await user(A, { email: 'owner@example.org', created: at(-90 * D), last: at(-1 * H), confirmed: at(-90 * D) });
await user(L1, { email: 'learner.one@example.org', created: at(-20 * D), last: at(-2 * H), confirmed: at(-20 * D), meta: { providers: ['email', 'google'] } });
await user(L2, { email: 'learner.two@example.org', created: at(-5 * D), last: at(-3 * D), banned: at(48 * H) });
await user(L3, { email: 'gone@example.org', created: at(-15 * D), deleted: at(-1 * D) });
await user(L4, { email: 'learner.four@example.org', created: at(-40 * D), last: at(-20 * D), confirmed: at(-40 * D), meta: {} });
await user(L5, { email: 'LEARNER.five@Example.org', created: at(-3 * D), confirmed: at(-3 * D), banned: at(-2 * D) });
for (const [u, status] of [[A, 'verified'], [L1, 'verified'], [L2, 'unverified'], [L3, 'verified']]) await pg.query('insert into auth.mfa_factors(user_id,status) values($1,$2)', [u, status]);
let sid = 100;
for (const [u, upd, ip, ua] of [[L1, at(-1 * H), '10.0.0.1', 'Mozilla/5.0 Safari'], [L1, at(-2 * D), '10.0.0.2', 'python-requests/2.31'], [L1, at(-3 * D), '10.0.0.1', 'my-bot/1.0'],
  [L2, at(-10 * D), '10.0.0.9', 'curl/8'], [L3, at(-1 * D), '10.0.0.7', 'Mozilla'], [A, at(-1 * H), '10.0.0.5', 'Mozilla'], [L5, at(-4 * D), '2001:db8::1', 'Robot/1 spider']]) {
  await pg.query('insert into auth.sessions values($1,$2,$3,$4,$5,$6,$7)', [id(sid += 1), u, 'aal1', upd, upd, ip, ua]);
}
await both('content_admin_account', { singleton: true, admin_user_id: A });
for (const [u, t, dur] of [[L1, -2 * H, 2500], [L1, -3 * H, '1200'], [L1, -5 * H, 5000], [L1, -26 * H, 2500.5], [L1, -27 * H, '0042'], [L1, -50 * H, -5],
  [L4, -12 * D, 9000], [L4, -3 * D - 6 * H, 100], [L3, -2 * D, 100], [A, -1 * H, 100], [L2, -6 * D, 'fast']]) {
  await both('study_attempts', { id: crypto.randomUUID(), learner_id: u, recorded_at: at(t), event: { durationMs: dur, kind: 'answer' } });
}
for (const [u, bucket, start, allowed, denied] of [[L1, 'library', -2 * D, 30, 2], [L1, 'question', -2 * D, 40, 0], [L1, 'library', -1 * D, 25, 1], [L5, 'question', -3 * D, 12, 5], [L4, 'library', -10 * D, 99, 9]]) {
  await both('learner_request_counters', { learner_id: u, bucket, window_kind: 'day', window_start: at(start), allowed_count: allowed, denied_count: denied });
}
await both('learner_throttles', { learner_id: L2, limit_factor: 4, throttled_until: at(30 * H), reason: 'Synthetic throttle', set_by: A, set_at: at(-1 * H) });
await both('owner_learner_access_state', { learner_id: L1, beta_access_until: at(10 * D), updated_at: at(-1 * D), updated_by: A });
await both('owner_learner_access_state', { learner_id: L4, beta_access_until: at(-1 * D), updated_at: at(-5 * D), updated_by: A });
await both('owner_admin_audit_events', { id: id(900), request_id: id(901), admin_user_id: A, learner_id: L1, action: 'grant_beta', reason: 'Synthetic history', before_state: { betaActive: false }, after_state: { betaActive: true }, created_at: at(-1 * D) });
for (const [t, closed] of [[-2 * D, false], [-9 * D, true], [-1 * H, true]]) await both('study_sessions', { id: crypto.randomUUID(), created_at: at(t), closed });
for (const [t, s] of [[-2 * D, 'completed'], [-20 * D, 'abandoned']]) await both('exam_runs', { id: crypto.randomUUID(), created_at: at(t), status: s });
for (const s of ['published', 'draft', 'published']) await both('neural_canonical_note_versions', { id: crypto.randomUUID(), status: s });
await both('content_reviewer_grants', { reviewer_id: A, review_kind: 'references', granted_at: at(-3 * D), expires_at: at(-1 * D) });
await both('content_reviewer_grants', { reviewer_id: A, review_kind: 'medical', granted_at: at(-3 * D), expires_at: null });
const report = crypto.randomUUID(); const report2 = crypto.randomUUID();
await both('learner_content_issue_reports', { id: report }); await both('learner_content_issue_reports', { id: report2 });
await both('learner_content_issue_triage_events', { report_id: report });
await both('source_rights_events', { source_id: body.sources[0].sourceId });

// ---- the sign-in directory, backed by the new lookups in the same Postgres ----
const rpc = async (sql, args) => { await pg.exec('set role service_role'); try { return (await pg.query(sql, args)).rows[0].r; } finally { await pg.exec('reset role'); } };
const signin = {
  users: async (ids) => (await rpc('select public.signin_users_v1($1) r', [ids])).users,
  search: (q) => rpc('select public.signin_user_search_v1($1) r', [q]),
  overview: (ex) => rpc('select public.signin_overview_v1($1) r', [ex]),
  sessionSignals: (days) => rpc('select public.signin_session_signals_v1($1) r', [days]),
};
await pg.exec('grant usage on schema public, auth to service_role; grant select on all tables in schema auth to service_role; grant all on all tables in schema public to service_role;');

// ---- compare ----
const VOLATILE = new Set(['generatedAt', 'eventId', 'createdAt', 'databaseBytes', 'publicTableCount']);
const norm = (v) => JSON.parse(JSON.stringify(v, (k, x) => (VOLATILE.has(k) ? undefined : x)));
let checks = 0;
async function same(label, pgCall, d1Call) {
  let pgOut; let pgErr; let d1Out; let d1Err;
  try { pgOut = await pgCall(); } catch (e) { pgErr = e.message; }
  try { d1Out = await d1Call(); } catch (e) { if (!(e instanceof LearnerAdminError)) throw e; d1Err = e.code; }
  assert.equal(d1Err, pgErr, `${label}: error`);
  if (!pgErr) assert.equal(JSON.stringify(norm(d1Out)), JSON.stringify(norm(pgOut)), `${label}: result (values and key order)`);
  checks += 1;
  return pgOut;
}
const now = () => new Date();
await same('access summary', () => rpc('select public.owner_admin_access_summary_v1() r'), () => accessSummary(d1, signin, now()));
// ADR-238 adds one D1-only key (content.closedLearnerReports: one triage event closes a report). The retired
// Supabase function will not change, so the key is checked on its own here and the rest stays exactly equal.
const dash = await same('dashboard', () => rpc('select public.owner_admin_dashboard_v1() r'), async () => {
  const out = await dashboard(d1, signin, now());
  assert.equal(out.content.closedLearnerReports, 1, 'dashboard: closedLearnerReports counts the one fixture triage event');
  const { closedLearnerReports, ...content } = out.content;
  return { ...out, content };
});
await same('access signals', () => rpc('select public.owner_access_signals_v1() r'), () => accessSignals(d1, signin, now()));
await same('learner funnel', () => rpc('select public.owner_learner_funnel_v1() r'), () => learnerFunnel(d1, signin, now()));
for (const u of [L1, L2, L4, A]) await same(`detail ${u.slice(-1)}`, () => rpc('select public.owner_admin_learner_detail_v1($1) r', [u]), () => learnerDetail(d1, signin, u, now()));
assert.equal(await rpc('select public.owner_admin_learner_detail_v1($1) r', [L3]), null); assert.equal(await learnerDetail(d1, signin, L3, now()), null); checks += 1;
// owner-api /learners merges each search hit with its detail's learner fields.
async function pgSearch(q) {
  const hits = (await rpc('select public.owner_admin_learner_search_v1($1) r', [q])).learners;
  const out = [];
  for (const h of hits) { const d = await rpc('select public.owner_admin_learner_detail_v1($1) r', [h.id]); out.push(d ? { ...h, ...d.learner } : h); }
  return out;
}
for (const q of ['example.org', 'LEARNER', L4, '  learner.two  ', 'nobody-here']) await same(`search ${q.trim()}`, () => pgSearch(q.trim()), () => learnerSearch(d1, signin, q.trim(), now()));
await same('search too short', () => rpc('select public.owner_admin_learner_search_v1($1) r', ['x']), async () => { try { return await signin.search('x'); } catch (e) { throw new LearnerAdminError(e.message); } });

// Actions: same inputs to the original function and the D1 port.
const reqA = crypto.randomUUID();
const throttleArgs = (o) => [A, o.learner, o.action, o.hours ?? null, o.factor ?? null, o.reason, o.requestId];
const throttle = (label, o) => same(label, () => rpc('select public.owner_admin_apply_throttle_v1($1,$2,$3,$4,$5,$6,$7) r', throttleArgs(o)),
  () => applyThrottle(d1, signin, { actor: A, ...o, hours: o.hours ?? null, factor: o.factor ?? null, now: now() }));
const strip = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'throttledUntil' && x ? 'set' : x)));
const sameT = async (label, o) => { const pgOut = await rpc('select public.owner_admin_apply_throttle_v1($1,$2,$3,$4,$5,$6,$7) r', throttleArgs(o)).catch((e) => ({ err: e.message }));
  const d1Out = await applyThrottle(d1, signin, { actor: A, ...o, hours: o.hours ?? null, factor: o.factor ?? null, now: now() }).catch((e) => ({ err: e.code }));
  assert.equal(JSON.stringify(strip(norm(d1Out))), JSON.stringify(strip(norm(pgOut))), label); checks += 1; };
await sameT('throttle', { learner: L1, action: 'throttle', hours: 6, factor: 5, reason: '  Synthetic heavy use  ', requestId: reqA });
await sameT('throttle replay', { learner: L1, action: 'throttle', hours: 6, factor: 5, reason: '  Synthetic heavy use  ', requestId: reqA });
await sameT('throttle again (before shows the active throttle)', { learner: L1, action: 'throttle', hours: 2, factor: 3, reason: 'Synthetic tighter limit', requestId: crypto.randomUUID() });
await sameT('unthrottle', { learner: L1, action: 'unthrottle', reason: 'Synthetic limit lifted', requestId: crypto.randomUUID() });
await throttle('throttle bad hours', { learner: L4, action: 'throttle', hours: 0, factor: 5, reason: 'Synthetic heavy use', requestId: crypto.randomUUID() });
await throttle('throttle deleted learner', { learner: L3, action: 'throttle', hours: 1, factor: 5, reason: 'Synthetic heavy use', requestId: crypto.randomUUID() });
await throttle('throttle self', { learner: A, action: 'throttle', hours: 1, factor: 5, reason: 'Synthetic heavy use', requestId: crypto.randomUUID() });
await throttle('throttle short reason', { learner: L4, action: 'throttle', hours: 1, factor: 5, reason: ' short ', requestId: crypto.randomUUID() });
const beta = (label, o) => same(label, () => rpc('select public.owner_admin_apply_beta_access_v1($1,$2,$3,$4,$5,$6) r', [A, o.learner, o.action, o.betaUntil ?? null, o.reason, o.requestId]),
  () => applyBetaAccess(d1, signin, { actor: A, ...o, betaUntil: o.betaUntil ?? null, now: now() }));
const reqB = crypto.randomUUID();
await beta('grant beta', { learner: L4, action: 'grant_beta', betaUntil: at(30 * D), reason: 'Synthetic beta invite', requestId: reqB });
await beta('grant beta replay', { learner: L4, action: 'grant_beta', betaUntil: at(30 * D), reason: 'Synthetic beta invite', requestId: reqB });
await beta('beta too far', { learner: L4, action: 'grant_beta', betaUntil: at(400 * D), reason: 'Synthetic beta invite', requestId: crypto.randomUUID() });
await beta('revoke beta', { learner: L1, action: 'revoke_beta', reason: 'Synthetic beta ended', requestId: crypto.randomUUID() });
await beta('revoke with date', { learner: L1, action: 'revoke_beta', betaUntil: at(1 * D), reason: 'Synthetic beta ended', requestId: crypto.randomUUID() });
await beta('beta deleted learner', { learner: L3, action: 'grant_beta', betaUntil: at(1 * D), reason: 'Synthetic beta invite', requestId: crypto.randomUUID() });
const record = (label, o) => same(label, () => rpc('select public.owner_admin_record_auth_action_v1($1,$2,$3,$4,$5,$6,$7) r', [A, o.learner, o.action, o.reason, o.requestId, o.before, o.after]),
  () => recordAuthAction(d1, signin, { actor: A, ...o, afterState: o.after, now: now() }));
const reqC = crypto.randomUUID();
await record('record suspend', { learner: L4, action: 'suspend', reason: 'Synthetic suspension', requestId: reqC, before: { isSuspended: false }, after: { isSuspended: true } });
await record('record replay', { learner: L4, action: 'suspend', reason: 'Synthetic suspension', requestId: reqC, before: { isSuspended: false }, after: { isSuspended: true } });
await record('record bad action', { learner: L4, action: 'delete', reason: 'Synthetic suspension', requestId: crypto.randomUUID(), before: {}, after: {} });
// After the actions, details, signals and the summary still agree.
// New audit rows carry each side's own random IDs, and throttle ends are now() + hours on each side.
const settled = (v) => JSON.parse(JSON.stringify(norm(v), (k, x) => (k === 'throttledUntil' && x ? 'set' : k === 'id' && typeof x === 'string' && !x.startsWith('00000000-') ? 'new' : x)));
for (const u of [L1, L4]) {
  const pgOut = await rpc('select public.owner_admin_learner_detail_v1($1) r', [u]); const d1Out = await learnerDetail(d1, signin, u, now());
  assert.equal(JSON.stringify(settled(d1Out)), JSON.stringify(settled(pgOut)), `detail after actions ${u.slice(-1)}`); checks += 1;
}
{ // latestAuditAt is now the time of a row each side wrote itself.
  const pgOut = await rpc('select public.owner_admin_access_summary_v1() r'); const d1Out = await accessSummary(d1, signin, now());
  const fix = (v) => ({ ...settled(v), latestAuditAt: v.latestAuditAt ? 'set' : null });
  assert.equal(JSON.stringify(fix(d1Out)), JSON.stringify(fix(pgOut)), 'access summary after actions'); checks += 1;
}
assert.ok(dash.users.recent.length >= 5 && dash.learning.attemptsTotal === 11, 'dashboard saw the synthetic data');
console.log(`D1 learner-admin parity passed: ${checks} comparisons of the original Postgres functions with D1 + sign-in lookups (values and key order).`);
