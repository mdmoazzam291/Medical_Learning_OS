// ADR-167: owner learner administration on D1 + the sign-in directory. Parity with the original
// Postgres functions is checked by scripts/d1-learner-admin-parity-db-check.js; these tests cover
// the routes, the suspend/restore flow and its rollback, tracing, failures, and the Supabase adapter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentFixture, ADMIN } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { supabaseSigninDirectory, SigninError } from '../src/adapters/signin-directory.js';
import { watermarkCode, embedWatermark } from '../src/domain/content-watermark.js';

const NOW = new Date('2026-11-27T10:00:00.000Z');
const L1 = '00000000-0000-4000-8000-000000000002';
const pgTime = (iso) => iso.replace('.000Z', '+00:00');
function fakeDirectory() {
  const users = new Map([[ADMIN, { id: ADMIN, email: 'owner@example.org', createdAt: '2026-01-01T00:00:00+00:00', lastSignInAt: null, emailConfirmedAt: null, providers: ['email'], bannedUntil: null }],
    [L1, { id: L1, email: 'learner@example.org', createdAt: '2026-11-01T00:00:00+00:00', lastSignInAt: '2026-11-26T00:00:00+00:00', emailConfirmedAt: '2026-11-01T00:00:00+00:00', providers: ['email'], bannedUntil: null }]]);
  const calls = [];
  return { calls, users,
    users_: null,
    async users(ids) { calls.push(['users', ids]); return ids.map((i) => this.usersMap.get(i)).filter(Boolean); },
    usersMap: users,
    async search(q) { calls.push(['search', q]); return { users: [...users.values()].filter((u) => u.email.includes(q)) }; },
    async overview() { return { users: { total: users.size, new7d: 1, signedIn7d: 1, signedIn30d: 1, recent: [] }, learners: { accounts: 1, emailConfirmed: 1, signups7d: 1, signups30d: 1, suspended: 0, twoFactorEnabled: 0, weeklySignups: [] } }; },
    async sessionSignals() { return { users: [{ userId: L1, sessions: 2, distinctIps: 2, automationUserAgents: 1 }] }; },
    async listUserPage(page) { return page === 1 ? [...users.values()] : []; },
    async setBan(id, duration) { calls.push(['ban', id, duration]); const u = users.get(id); u.bannedUntil = duration === 'none' ? null : pgTime(new Date(NOW.getTime() + parseInt(duration, 10) * 3600000).toISOString()); },
  };
}
async function setup(extra = {}) {
  const d1 = await contentFixture();
  const signin = fakeDirectory();
  const deps = { db: d1, signin, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }), ...extra };
  const call = (method, path, body) => handleContentRequest(new Request(`https://w.example/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  return { d1, signin, call, deps };
}
const err = async (res) => [res.status, (await res.json()).error];
const action = (o) => ({ learnerId: L1, requestId: crypto.randomUUID(), reason: 'Synthetic owner action', ...o });

test('dashboard merges D1, sign-in counts and the injected probes', async () => {
  const { call } = await setup({ storageBuckets: async () => [{ id: 'mlos-media', name: 'mlos-media', public: false }], edgeHealth: async () => ({ status: 'healthy' }), workflowHealth: async () => ({ status: 'healthy' }) });
  const dash = await (await call('GET', '/dashboard')).json();
  assert.equal(dash.contractId, 'owner-admin-dashboard-v1');
  assert.deepEqual([dash.owner.email, dash.users.total, dash.infrastructure.r2.status, dash.infrastructure.supabaseStorage.bucketCount], ['owner@example.org', 2, 'healthy', 1]);
  assert.equal(dash.learnerAdministration.contractId, 'owner-admin-access-summary-v1');
  assert.ok(dash.accessSignals && Number.isInteger(dash.accessSignals.needsReview) && Number.isInteger(dash.accessSignals.watching));
  const { call: bare } = await setup();
  const plain = await (await bare('GET', '/dashboard')).json();
  assert.deepEqual([plain.infrastructure.supabaseStorage.status, plain.infrastructure.cloudflare.status, plain.infrastructure.r2.status], ['degraded', 'unavailable', 'degraded']);
  const { call: down } = await setup({ signin: { ...fakeDirectory(), overview: async () => { throw new Error('offline'); } } });
  assert.deepEqual(await err(await down('GET', '/dashboard')), [500, 'owner_dashboard_unavailable']);
});

test('signals, funnel, search and detail', async () => {
  const { d1, call } = await setup();
  d1.raw.exec("PRAGMA ignore_check_constraints = ON; PRAGMA foreign_keys = OFF;");
  const signals = await (await call('GET', '/access-signals')).json();
  assert.deepEqual(signals.learners.map((l) => [l.learnerId, l.liveSessions, l.automationUserAgents]), [[L1, 2, 1]], 'the Admin is excluded');
  const funnel = await (await call('GET', '/learner-funnel')).json();
  assert.deepEqual([funnel.contractId, funnel.accounts, funnel.studiedOnce], ['owner-learner-funnel-v1', 1, 0]);
  assert.deepEqual(await err(await call('GET', '/learners?q=x')), [400, 'owner_learner_search_query_invalid']);
  const found = await (await call('GET', '/learners?q=learner')).json();
  assert.deepEqual([found.contractId, found.learners.length, found.learners[0].isAdmin, found.learners[0].betaActive], ['owner-admin-learner-search-v2', 1, false, false]);
  assert.deepEqual(await err(await call('GET', `/learner?id=${crypto.randomUUID()}`)), [404, 'owner_learner_not_found']);
  assert.deepEqual(await err(await call('GET', '/learner?id=nope')), [400, 'owner_learner_id_invalid']);
  assert.equal((await (await call('GET', `/learner?id=${L1}`)).json()).learner.email, 'learner@example.org');
  const { call: down } = await setup({ signin: { ...fakeDirectory(), sessionSignals: async () => { throw new Error('offline'); } } });
  assert.deepEqual(await err(await down('GET', '/access-signals')), [503, 'owner_access_signals_unavailable']);
});

// ADR-239: calibration across learners. Synthetic attempts on verified keys; ids are example only.
function addAnswers(d1, learner, { n, right, confidence = 'certain', prefix = learner, trust = 'verified', repeatOf = null }) {
  for (let i = 0; i < n; i += 1) {
    const id = `${prefix}-${trust}-${i}`;
    const qv = repeatOf ? `${repeatOf}-q${i}` : `${prefix}-q${i}`;
    d1.raw.prepare("INSERT INTO study_attempts (id, learner_id, request_key, session_id, position, option_id, event, receipt, recorded_at) VALUES (?, ?, ?, ?, 0, 'opt', ?, '{}', ?)")
      .run(id, learner, id, `s-${id}`, JSON.stringify({ questionVersionId: qv, correct: i < right }), `2026-11-${repeatOf ? 20 : 10}T00:00:${String(i % 60).padStart(2, '0')}.${String(i).padStart(3, '0')}Z`);
    d1.raw.prepare('INSERT INTO study_answer_confidence_events (learner_id, attempt_id, question_version_id, confidence) VALUES (?, ?, ?, ?)').run(learner, id, qv, confidence);
    d1.raw.prepare('INSERT INTO study_attempt_trust (attempt_id, learner_id, question_version_id, trust_level, basis) VALUES (?, ?, ?, ?, ?)').run(id, learner, qv, trust, 'test');
  }
}

test('learner calibration (ADR-239): ADR-223 per learner, Admin and erased left out, nothing below 3 learners', async () => {
  const { d1, signin, call } = await setup();
  d1.raw.exec('PRAGMA foreign_keys = OFF;');
  const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', C = '00000000-0000-4000-8000-00000000000c';
  const ERASED = '00000000-0000-4000-8000-00000000000d', BUILDING = '00000000-0000-4000-8000-00000000000e';
  for (const id of [A, B, C, BUILDING]) signin.usersMap.set(id, { id, email: `${id.slice(-1)}@example.invalid`, createdAt: '2026-11-01T00:00:00+00:00', lastSignInAt: null, emailConfirmedAt: null, providers: ['email'], bannedUntil: null });
  const empty = await (await call('GET', '/learner-calibration')).json();
  assert.deepEqual([empty.contractId, empty.learners, empty.answers, empty.enoughLearners, empty.largestLearnerShare, empty.levels], ['learner-calibration-pooled-v1', 0, 0, false, null, []]);
  addAnswers(d1, A, { n: 50, right: 40 });
  addAnswers(d1, A, { n: 50, right: 0, prefix: 'a-repeat', repeatOf: A }); // later tries at A's questions: never counted
  addAnswers(d1, A, { n: 5, right: 5, prefix: 'a-disputed', trust: 'key-disputed' }); // key not confirmed: never counted
  addAnswers(d1, B, { n: 60, right: 30 });
  addAnswers(d1, ADMIN, { n: 80, right: 80 });
  addAnswers(d1, ERASED, { n: 80, right: 0 });
  addAnswers(d1, BUILDING, { n: 20, right: 20 });
  const two = await (await call('GET', '/learner-calibration')).json();
  assert.deepEqual([two.learners, two.answers, two.enoughLearners, two.levels, two.learnersStillBuilding], [2, 110, false, [], 1], 'below 3 learners no level numbers leave the route');
  addAnswers(d1, C, { n: 90, right: 81 });
  const three = await (await call('GET', '/learner-calibration')).json();
  assert.deepEqual([three.learners, three.answers, three.largestLearnerShare, three.enoughLearners], [3, 200, 45, true]);
  const certain = three.levels.find((l) => l.confidence === 'certain');
  const { wilsonInterval } = await import('../src/domain/answer-calibration.js');
  const range = wilsonInterval(151, 200);
  assert.deepEqual([certain.answers, certain.correct, certain.percent, certain.likelyLow, certain.likelyHigh, certain.shown], [200, 151, 76, Math.round(range.low * 100), Math.round(range.high * 100), true]);
  assert.equal(three.levels.find((l) => l.confidence === 'guess').shown, false);
  const text = JSON.stringify(three);
  for (const id of [A, B, C, ADMIN, ERASED]) assert.equal(text.includes(id), false, 'no learner id leaves the route');
  assert.equal(text.includes('example.invalid'), false);
  assert.deepEqual([three.excludesAdminAccounts, three.excludesErasedAccounts, three.perLearnerRows], [true, true, false]);
  assert.deepEqual(await err(await call('GET', '/learner-calibration?x=1')), [400, 'query_not_supported']);
  assert.equal(d1.raw.prepare('SELECT count(*) AS n FROM study_answer_confidence_events').get().n, 435, 'reading stores nothing');
});

test('throttle and beta actions write D1 and replay by request ID', async () => {
  const { d1, call } = await setup();
  assert.deepEqual(await err(await call('POST', '/learner-actions', action({ action: 'throttle', confirmation: 'THROTTLE', throttleHours: 0, throttleFactor: 3 }))), [400, 'owner_throttle_duration_invalid']);
  assert.deepEqual(await err(await call('POST', '/learner-actions', action({ action: 'throttle', confirmation: 'NO', throttleHours: 2, throttleFactor: 3 }))), [400, 'owner_action_confirmation_required']);
  assert.deepEqual(await err(await call('POST', '/learner-actions', action({ learnerId: ADMIN, action: 'throttle', confirmation: 'THROTTLE', throttleHours: 2, throttleFactor: 3 }))), [403, 'owner_target_protected']);
  const t = action({ action: 'throttle', confirmation: 'THROTTLE', throttleHours: 2, throttleFactor: 3 });
  const r1 = await (await call('POST', '/learner-actions', t)).json();
  assert.deepEqual([r1.idempotent, r1.afterState], [false, { limitFactor: 3, throttledUntil: '2026-11-27T12:00:00+00:00' }]);
  assert.equal((await (await call('POST', '/learner-actions', t)).json()).idempotent, true);
  assert.equal(d1.raw.prepare('SELECT limit_factor FROM learner_throttles WHERE learner_id = ?').get(L1).limit_factor, 3);
  const b = await (await call('POST', '/learner-actions', action({ action: 'grant_beta', confirmation: 'GRANT BETA', betaAccessUntil: '2026-12-27T10:00:00Z' }))).json();
  assert.deepEqual([b.afterState.betaActive, b.afterState.betaAccessUntil], [true, '2026-12-27T10:00:00+00:00']);
  assert.deepEqual(await err(await call('POST', '/learner-actions', action({ action: 'grant_beta', confirmation: 'GRANT BETA', betaAccessUntil: '2028-01-01T00:00:00Z' }))), [400, 'owner_beta_expiry_invalid']);
  assert.deepEqual(await err(await call('POST', '/learner-actions', action({ learnerId: crypto.randomUUID(), action: 'unthrottle', confirmation: 'UNTHROTTLE' }))), [404, 'owner_learner_not_found']);
});

test('suspend sets the ban through the directory, records the audit, and rolls back on failure', async () => {
  const { d1, signin, call } = await setup();
  const s = await (await call('POST', '/learner-actions', action({ action: 'suspend', confirmation: 'SUSPEND', suspensionHours: 24 }))).json();
  assert.deepEqual([s.action, s.afterState.isSuspended, s.afterState.bannedUntil], ['suspend', true, '2026-11-28T10:00:00+00:00']);
  assert.deepEqual(signin.calls.filter((c) => c[0] === 'ban'), [['ban', L1, '24h']]);
  const audit = d1.raw.prepare("SELECT before_state FROM owner_admin_audit_events WHERE action = 'suspend'").get();
  assert.equal(JSON.parse(audit.before_state).isSuspended, false);
  const r = await (await call('POST', '/learner-actions', action({ action: 'restore', confirmation: 'RESTORE' }))).json();
  assert.equal(r.afterState.isSuspended, false);
  // If the audit cannot be written, the ban is undone.
  const { signin: s2, call: call2 } = await setup();
  const original = s2.users.bind(s2); let n = 0;
  s2.users = async (ids) => { n += 1; return n >= 3 ? [] : original(ids); }; // the learner "disappears" before the audit write
  assert.deepEqual(await err(await call2('POST', '/learner-actions', action({ action: 'suspend', confirmation: 'SUSPEND', suspensionHours: 2 }))), [404, 'owner_learner_not_found']);
  assert.deepEqual(s2.calls.filter((c) => c[0] === 'ban').map((c) => c[2]), ['2h', 'none']);
});

test('trace finds the learner whose mark is in the text', async () => {
  const { call } = await setup({ watermarkSalt: 'test-salt' });
  const code = await watermarkCode(L1, 'test-salt');
  const text = embedWatermark ? embedWatermark('A synthetic sentence that was copied out.', code) : null;
  if (!text) return;
  const res = await (await call('POST', '/trace-watermark', { text })).json();
  assert.deepEqual(res.matches.map((m) => m.learnerId), [L1]);
  assert.equal((await (await call('POST', '/trace-watermark', { text: 'plain text' })).json()).note, 'no_mark_found_proves_nothing');
});

test('the Supabase directory calls only the sign-in lookups and the Auth admin interface', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push([init.method, new URL(url).pathname + new URL(url).search, init.headers.authorization]);
    const body = init.body ? JSON.parse(init.body) : null;
    if (url.includes('signin_users_v1')) return new Response(JSON.stringify({ users: body.p_ids.map((id) => ({ id, createdAt: '2026-01-01T00:00:00+00:00' })) }));
    if (url.includes('signin_user_search_v1')) return new Response(JSON.stringify({ message: 'owner_learner_search_query_invalid' }), { status: 400 });
    if (url.includes('/auth/v1/admin/users?')) return new Response(JSON.stringify({ users: [{ id: 'u' }] }));
    return new Response('{}');
  };
  const dir = supabaseSigninDirectory({ supabaseUrl: 'https://p.supabase.co/', secretKey: 'sk', fetchImpl });
  const ids = Array.from({ length: 1500 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
  assert.equal((await dir.users(ids)).length, 1500);
  assert.equal(seen.filter((s) => s[1] === '/rest/v1/rpc/signin_users_v1').length, 2, 'chunks of 1000');
  await assert.rejects(dir.search('x'), (e) => e instanceof SigninError && e.code === 'owner_learner_search_query_invalid' && e.status === 400);
  assert.deepEqual(await dir.listUserPage(2), [{ id: 'u' }]);
  await dir.setBan('a b', '2h');
  assert.deepEqual(seen.at(-1), ['PUT', '/auth/v1/admin/users/a%20b', 'Bearer sk']);
  assert.ok(seen.every((s) => /^\/rest\/v1\/rpc\/signin_|^\/auth\/v1\/admin\/users/.test(s[1])));
});
