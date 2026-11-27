// Sign-in checks for the content Worker (step 20, ADR-159). Mirrors the gate in
// supabase/functions/owner-api: bearer token -> Supabase user -> runtime access
// (suspension/throttle) -> Admin in the content database -> two-factor policy.
// A local ES256 signature check runs first so forged or expired tokens are
// refused without any network call. Works in Workers, Deno and Node (WebCrypto).
import { adminAssuranceDecision, strictModeFromEnv } from '../domain/admin-assurance.js';
import { isContentAdmin } from './d1-content-access.js';

export class AuthFailure extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function b64urlBytes(segment) {
  const s = segment.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function decodeJson(segment) {
  return JSON.parse(new TextDecoder().decode(b64urlBytes(segment)));
}

export function cleanSupabaseUrl(url) {
  if (typeof url !== 'string' || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) throw new Error('invalid_supabase_url');
  return url.replace(/\/$/, '');
}

// Caches the project's public signing keys (ES256 JWKS) for `ttlMs`.
export function jwksCache({ supabaseUrl, fetchImpl = fetch, ttlMs = 10 * 60 * 1000, now = () => Date.now() }) {
  const url = `${cleanSupabaseUrl(supabaseUrl)}/auth/v1/.well-known/jwks.json`;
  let cached = null; let at = 0;
  return async function keyFor(kid) {
    const fresh = cached && now() - at < ttlMs;
    if (!fresh || !cached.has(kid)) {
      const res = await fetchImpl(url, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new AuthFailure(503, 'signing_keys_unavailable');
      const body = await res.json();
      const map = new Map();
      for (const jwk of Array.isArray(body?.keys) ? body.keys : []) {
        if (jwk.kty === 'EC' && jwk.crv === 'P-256' && (jwk.alg === 'ES256' || jwk.alg == null) && typeof jwk.kid === 'string') {
          map.set(jwk.kid, await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']));
        }
      }
      cached = map; at = now();
    }
    return cached.get(kid) ?? null;
  };
}

// Verifies signature, expiry, issuer, audience and the claims the gate needs.
// Returns the claims; throws AuthFailure(401) otherwise.
export async function verifySupabaseJwt(token, { supabaseUrl, keyFor, nowSeconds = Math.floor(Date.now() / 1000) }) {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) throw new AuthFailure(401, 'unauthorized');
  let header; let claims;
  try { header = decodeJson(parts[0]); claims = decodeJson(parts[1]); } catch { throw new AuthFailure(401, 'unauthorized'); }
  if (header?.alg !== 'ES256' || typeof header.kid !== 'string') throw new AuthFailure(401, 'unauthorized');
  const key = await keyFor(header.kid);
  if (!key) throw new AuthFailure(401, 'unauthorized');
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new AuthFailure(401, 'unauthorized');
  const issuer = `${cleanSupabaseUrl(supabaseUrl)}/auth/v1`;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== issuer || !aud.includes('authenticated') || claims.role !== 'authenticated') throw new AuthFailure(401, 'unauthorized');
  if (typeof claims.exp !== 'number' || claims.exp <= nowSeconds) throw new AuthFailure(401, 'token_expired');
  if (typeof claims.nbf === 'number' && claims.nbf > nowSeconds + 30) throw new AuthFailure(401, 'unauthorized');
  if (typeof claims.sub !== 'string' || !UUID.test(claims.sub)) throw new AuthFailure(401, 'unauthorized');
  if (typeof claims.session_id !== 'string' || !UUID.test(claims.session_id)) throw new AuthFailure(401, 'session_claim_missing');
  return claims;
}

// Supabase calls the gate still needs: the live user (catches signed-out
// sessions and lists two-factor factors) and the runtime access decision.
export function supabaseIdentity({ supabaseUrl, publishableKey, secretKey, fetchImpl = fetch }) {
  const base = cleanSupabaseUrl(supabaseUrl);
  return {
    async getUser(token) {
      const res = await fetchImpl(`${base}/auth/v1/user`, { headers: { apikey: publishableKey, authorization: `Bearer ${token}` } });
      if (res.status === 401 || res.status === 403) throw new AuthFailure(401, 'unauthorized');
      if (!res.ok) throw new AuthFailure(503, 'identity_unavailable');
      return res.json();
    },
    async runtimeAccess(userId, sessionId) {
      const res = await fetchImpl(`${base}/rest/v1/rpc/learner_runtime_access_v1`, {
        method: 'POST',
        headers: { apikey: secretKey, authorization: `Bearer ${secretKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ p_user: userId, p_session: sessionId }),
      });
      if (!res.ok) return { allowed: false, reason: 'runtime_access_unavailable' };
      const data = await res.json();
      return data && typeof data === 'object' ? data : { allowed: false, reason: 'runtime_access_unavailable' };
    },
  };
}

// The full Admin gate. Same order and error codes as owner-api.
export async function authenticateContentAdmin({ authorization, db, identity, supabaseUrl, keyFor, strict, nowSeconds }) {
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) throw new AuthFailure(401, 'unauthorized');
  const token = authorization.slice(7);
  const claims = await verifySupabaseJwt(token, { supabaseUrl, keyFor, nowSeconds });
  const [user, access] = await Promise.all([identity.getUser(token), identity.runtimeAccess(claims.sub, claims.session_id)]);
  if (!user?.id || user.id !== claims.sub) throw new AuthFailure(401, 'unauthorized');
  if (access?.reason === 'account_suspended') throw new AuthFailure(403, 'account_suspended');
  if (access?.allowed !== true) throw new AuthFailure(401, String(access?.reason || 'runtime_access_denied'));
  if (!(await isContentAdmin(db, user.id))) throw new AuthFailure(403, 'content_admin_required');
  const assurance = adminAssuranceDecision({ aal: claims.aal === 'aal2' ? 'aal2' : claims.aal === 'aal1' ? 'aal1' : null, factors: user.factors, strict: strictModeFromEnv(strict) });
  if (!assurance.allowed) throw new AuthFailure(assurance.status, assurance.code);
  return { userId: user.id, aal: assurance.aal, enrollmentRecommended: Boolean(assurance.enrollmentRecommended) };
}

// The learner gate (ADR-170): the same token, user and runtime-access checks as study-api,
// without the Admin requirement. Runtime access enforces two-factor for learners who enrolled.
export async function authenticateLearner({ authorization, identity, supabaseUrl, keyFor, nowSeconds }) {
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) throw new AuthFailure(401, 'unauthorized');
  const token = authorization.slice(7);
  const claims = await verifySupabaseJwt(token, { supabaseUrl, keyFor, nowSeconds });
  const [user, access] = await Promise.all([identity.getUser(token), identity.runtimeAccess(claims.sub, claims.session_id)]);
  if (!user?.id || user.id !== claims.sub) throw new AuthFailure(401, 'unauthorized');
  if (access?.reason === 'account_suspended') throw new AuthFailure(403, 'account_suspended');
  if (access?.allowed !== true) throw new AuthFailure(401, String(access?.reason || 'runtime_access_denied'));
  return { userId: user.id, internalExamTester: user.app_metadata?.medical_learning_os_internal_tester === true, userMetadata: user.user_metadata ?? {} };
}
