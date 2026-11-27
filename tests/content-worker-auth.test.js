// Step 20 (ADR-159): sign-in gate and first route of the content Worker.
// Uses a locally generated ES256 key and fake Supabase calls; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1-sqlite.js';
import { verifySupabaseJwt, authenticateContentAdmin, authenticateLearner, jwksCache, AuthFailure } from '../src/adapters/content-worker-auth.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';

const SUPABASE = 'https://example-project.supabase.co';
const ADMIN = '11111111-1111-4111-8111-111111111111';
const OTHER = '33333333-3333-4333-8333-333333333333';
const SESSION = '66666666-6666-4666-8666-666666666666';
const NOW = 1_800_000_000;

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const otherPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'ES256' };

async function sign(claims, { key = pair.privateKey, kid = 'k1', alg = 'ES256' } = {}) {
  const head = b64url(JSON.stringify({ alg, kid, typ: 'JWT' }));
  const body = b64url(JSON.stringify(claims));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}
const claims = (over = {}) => ({ iss: `${SUPABASE}/auth/v1`, aud: 'authenticated', role: 'authenticated', sub: ADMIN, session_id: SESSION, exp: NOW + 600, aal: 'aal1', ...over });

function fakeJwksFetch() {
  let calls = 0;
  const fetchImpl = async (url) => { calls += 1; assert.equal(url, `${SUPABASE}/auth/v1/.well-known/jwks.json`); return new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 }); };
  return { fetchImpl, get calls() { return calls; } };
}

function fakeIdentity({ user = { id: ADMIN, factors: [] }, access = { allowed: true } } = {}) {
  const seen = [];
  return { seen, getUser: async (t) => { seen.push(['user', t]); if (user instanceof Error) throw user; return user; }, runtimeAccess: async (u, s) => { seen.push(['access', u, s]); return access; } };
}

function adminDb() {
  const d1 = createD1();
  d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(ADMIN);
  d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason) VALUES (?, 'medical', ?, 'test')").run(ADMIN, ADMIN);
  d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason, expires_at) VALUES (?, 'rights', ?, 'test', '2020-01-01T00:00:00.000Z')").run(ADMIN, ADMIN);
  return d1;
}

test('local token check accepts a valid Supabase token and refuses forged, expired or foreign ones', async () => {
  const jwks = fakeJwksFetch();
  const keyFor = jwksCache({ supabaseUrl: SUPABASE, fetchImpl: jwks.fetchImpl });
  const opts = { supabaseUrl: SUPABASE, keyFor, nowSeconds: NOW };
  assert.equal((await verifySupabaseJwt(await sign(claims()), opts)).sub, ADMIN);
  const fail = async (token, code) => assert.rejects(verifySupabaseJwt(token, opts), (e) => e instanceof AuthFailure && e.code === code);
  await fail(await sign(claims(), { key: otherPair.privateKey }), 'unauthorized');
  await fail(await sign(claims({ exp: NOW - 1 })), 'token_expired');
  await fail(await sign(claims({ iss: 'https://evil.supabase.co/auth/v1' })), 'unauthorized');
  await fail(await sign(claims({ role: 'anon' })), 'unauthorized');
  await fail(await sign(claims({ session_id: undefined })), 'session_claim_missing');
  await fail(await sign(claims(), { alg: 'HS256' }), 'unauthorized');
  await fail(await sign(claims(), { kid: 'unknown' }), 'unauthorized');
  await fail('not.a.jwt', 'unauthorized');
  const [h, , s] = (await sign(claims())).split('.');
  await fail(`${h}.${b64url(JSON.stringify(claims({ sub: OTHER })))}.${s}`, 'unauthorized');
  assert.equal(jwks.calls, 2, 'keys are cached; an unknown kid triggers one refresh');
});

test('Admin gate follows owner-api: user, runtime access, Admin, two-factor', async () => {
  const keyFor = jwksCache({ supabaseUrl: SUPABASE, fetchImpl: fakeJwksFetch().fetchImpl });
  const db = adminDb();
  const run = async (identity, tokenClaims = claims(), strict = '') => authenticateContentAdmin({ authorization: `Bearer ${await sign(tokenClaims)}`, db, identity, supabaseUrl: SUPABASE, keyFor, strict, nowSeconds: NOW });
  const ok = await run(fakeIdentity());
  assert.equal(ok.userId, ADMIN);
  assert.equal(ok.enrollmentRecommended, true);
  const refused = async (p, status, code) => assert.rejects(p, (e) => e.status === status && e.code === code);
  await refused(authenticateContentAdmin({ authorization: 'Basic x', db, identity: fakeIdentity(), supabaseUrl: SUPABASE, keyFor, nowSeconds: NOW }), 401, 'unauthorized');
  await refused(run(fakeIdentity({ user: new AuthFailure(401, 'unauthorized') })), 401, 'unauthorized');
  await refused(run(fakeIdentity({ user: { id: OTHER, factors: [] } })), 401, 'unauthorized');
  await refused(run(fakeIdentity({ access: { allowed: false, reason: 'account_suspended' } })), 403, 'account_suspended');
  await refused(run(fakeIdentity({ access: { allowed: false, reason: 'learner_throttled' } })), 401, 'learner_throttled');
  await refused(run(fakeIdentity({ user: { id: OTHER, factors: [] } }), claims({ sub: OTHER })), 403, 'content_admin_required');
  const enrolled = { id: ADMIN, factors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }] };
  await refused(run(fakeIdentity({ user: enrolled })), 403, 'admin_mfa_required');
  assert.equal((await run(fakeIdentity({ user: enrolled }), claims({ aal: 'aal2' }))).aal, 'aal2');
  await refused(run(fakeIdentity(), claims(), 'true'), 403, 'admin_mfa_enrollment_required');
});

test('GET /me returns Admin status and only active reviewer grants', async () => {
  const deps = { db: adminDb(), identity: fakeIdentity(), keyFor: jwksCache({ supabaseUrl: SUPABASE, fetchImpl: fakeJwksFetch().fetchImpl }), supabaseUrl: SUPABASE, strict: '', allowedOrigins: allowedOriginSet('https://medretica.com'), now: () => new Date(NOW * 1000) };
  const token = await sign(claims());
  const res = await handleContentRequest(new Request('https://content.example/content-api/me', { headers: { authorization: `Bearer ${token}`, origin: 'https://medretica.com' } }), deps);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://medretica.com');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { userId: ADMIN, isAdmin: true, aal: 'aal1', enrollmentRecommended: true, reviewKinds: ['medical'] });
  const noAuth = await handleContentRequest(new Request('https://content.example/content-api/me'), deps);
  assert.equal(noAuth.status, 401);
  const badOrigin = await handleContentRequest(new Request('https://content.example/content-api/me', { headers: { authorization: `Bearer ${token}`, origin: 'https://evil.example' } }), deps);
  assert.equal(badOrigin.status, 403);
  assert.equal((await badOrigin.json()).error, 'origin_not_allowed');
  const unknown = await handleContentRequest(new Request('https://content.example/content-api/nope', { headers: { authorization: `Bearer ${token}` } }), deps);
  assert.equal(unknown.status, 404);
});

test('the Worker entry never passes the test-only authenticate hook', async () => {
  const { readFileSync } = await import('node:fs');
  const entry = readFileSync('cloudflare/content-worker.js', 'utf8');
  assert.doesNotMatch(entry, /authenticate\s*:/);
});

test('the learner gate (ADR-170): same checks as study-api, no Admin requirement', async () => {
  const keyFor = jwksCache({ supabaseUrl: SUPABASE, fetchImpl: fakeJwksFetch().fetchImpl });
  const run = async (identity, tokenClaims = claims({ sub: OTHER })) => authenticateLearner({ authorization: `Bearer ${await sign(tokenClaims)}`, identity, supabaseUrl: SUPABASE, keyFor, nowSeconds: NOW });
  const refused = async (p, status, code) => assert.rejects(p, (e) => e.status === status && e.code === code);
  const learner = { id: OTHER, factors: [] };
  assert.deepEqual(await run(fakeIdentity({ user: learner })), { userId: OTHER, internalExamTester: false, userMetadata: {} });
  assert.equal((await run(fakeIdentity({ user: { ...learner, app_metadata: { medical_learning_os_internal_tester: true } } }))).internalExamTester, true);
  await refused(authenticateLearner({ authorization: 'Basic x', identity: fakeIdentity(), supabaseUrl: SUPABASE, keyFor, nowSeconds: NOW }), 401, 'unauthorized');
  await refused(run(fakeIdentity({ user: { id: ADMIN } })), 401, 'unauthorized'); // token subject and user differ
  await refused(run(fakeIdentity({ user: learner, access: { allowed: false, reason: 'account_suspended' } })), 403, 'account_suspended');
  await refused(run(fakeIdentity({ user: learner, access: { allowed: false, reason: 'mfa_required' } })), 401, 'mfa_required');
  await refused(run(fakeIdentity({ user: learner, access: null })), 401, 'runtime_access_denied');
  await refused(run(fakeIdentity({ user: learner }), claims({ sub: OTHER, exp: NOW - 1 })), 401, 'token_expired');
});
