// Access checks for the D1 content database. D1 has no row-level security, so
// every Worker route calls one of these before reading or writing content.
// `db` is a Cloudflare D1 binding (or a test double with the same shape).
// `userId` must come from a Supabase token the Worker has already verified;
// never from the request body.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const REVIEW_KINDS = Object.freeze(['medical', 'references', 'rights']);

export class AccessDenied extends Error {
  constructor(code) { super(code); this.code = code; this.status = code === 'authentication_required' ? 401 : 403; }
}

function requireUser(userId) {
  if (typeof userId !== 'string' || !UUID.test(userId)) throw new AccessDenied('authentication_required');
}

// Mirrors: exists(select 1 from content_admin_account where singleton=true and admin_user_id=p_actor)
export async function isContentAdmin(db, userId) {
  requireUser(userId);
  const row = await db.prepare('SELECT 1 AS ok FROM content_admin_account WHERE singleton = 1 AND admin_user_id = ?').bind(userId).first();
  return Boolean(row);
}

// Mirrors public.has_active_reviewer_grant: the reviewer must be the content Admin
// AND hold an unexpired grant for the kind (expires_at is null or > now()).
export async function hasActiveReviewerGrant(db, userId, reviewKind, now = new Date()) {
  requireUser(userId);
  if (!REVIEW_KINDS.includes(reviewKind)) throw new AccessDenied('review_kind_invalid');
  const row = await db.prepare('SELECT 1 AS ok FROM content_admin_account a JOIN content_reviewer_grants g ON g.reviewer_id = a.admin_user_id WHERE a.singleton = 1 AND a.admin_user_id = ? AND g.review_kind = ? AND (g.expires_at IS NULL OR g.expires_at > ?)')
    .bind(userId, reviewKind, now.toISOString()).first();
  return Boolean(row);
}

export async function requireContentAdmin(db, userId) {
  if (!(await isContentAdmin(db, userId))) throw new AccessDenied('content_admin_required');
}

export async function requireReviewer(db, userId, reviewKind, now) {
  if (!(await hasActiveReviewerGrant(db, userId, reviewKind, now))) throw new AccessDenied('reviewer_grant_required');
}
