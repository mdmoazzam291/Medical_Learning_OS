// Sign-in directory (ADR-167): the only way the Cloudflare Worker reads or changes sign-in facts.
// Supabase keeps sign-in; these calls reach its read-only lookup functions
// (supabase/migrations/20261127120000_signin_lookups.sql) and its Auth admin interface.
// Any other sign-in provider can stand in by implementing the same six methods.
import { cleanSupabaseUrl } from './content-worker-auth.js';

export class SigninError extends Error { constructor(code, status = 503) { super(code); this.code = code; this.status = status; } }

const byCreated = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function supabaseSigninDirectory({ supabaseUrl, secretKey, fetchImpl = fetch }) {
  const base = cleanSupabaseUrl(supabaseUrl);
  const headers = { apikey: secretKey, authorization: `Bearer ${secretKey}`, 'content-type': 'application/json' };
  async function call(path, init) {
    let res;
    try { res = await fetchImpl(`${base}${path}`, { ...init, headers }); } catch { throw new SigninError('signin_unavailable'); }
    const text = await res.text();
    let body = null; try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) throw new SigninError(String(body?.message || body?.msg || `signin_http_${res.status}`), res.status >= 500 ? 503 : res.status);
    return body;
  }
  const rpc = (fn, args) => call(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });
  return {
    // Non-deleted users among ids, oldest first.
    async users(ids) {
      const unique = [...new Set(ids)];
      const out = [];
      for (let i = 0; i < unique.length; i += 1000) out.push(...(await rpc('signin_users_v1', { p_ids: unique.slice(i, i + 1000) })).users);
      return out.sort(byCreated);
    },
    search: (query) => rpc('signin_user_search_v1', { p_query: query }),
    overview: (excludeIds) => rpc('signin_overview_v1', { p_exclude: excludeIds }),
    sessionSignals: (days) => rpc('signin_session_signals_v1', { p_days: days }),
    // Auth admin interface (unchanged from owner-api): user pages for tracing, bans for suspend/restore.
    async listUserPage(page) { return (await call(`/auth/v1/admin/users?page=${page}&per_page=1000`, { method: 'GET' }))?.users ?? []; },
    async setBan(userId, duration) { await call(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, { method: 'PUT', body: JSON.stringify({ ban_duration: duration }) }); },
  };
}
