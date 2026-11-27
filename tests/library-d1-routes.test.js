// ADR-181: content-library-api learner routes and review-api paths on the content Worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1-sqlite.js';
import { draftCatalog, ADMIN } from './helpers/d1-content-fixture.js';
import { catalogLoadStatements, runStatements } from '../src/adapters/d1-catalog.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';

const L = '22222222-2222-4222-8222-222222222222';
async function fixture(user = L) {
  const d1 = createD1({ guards: false });
  const base = draftCatalog('published');
  const reviews = ['medical', 'references', 'rights'].map((kind) => ({ kind, reviewerId: ADMIN, reviewedAt: '2026-11-01T00:00:00.000Z', decision: 'approved', notes: 'ok' }));
  const q = { ...structuredClone(base.questions[0]), publishedAt: '2026-11-02T00:00:00.000Z', reviews };
  await runStatements(d1, catalogLoadStatements({ ...base, questions: [q] }, { version: 2, updatedAt: '2026-11-27T00:00:00.000Z' }));
  for (const r of reviews) d1.raw.prepare("INSERT INTO content_review_events (id, question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?, ?, ?, ?, 'approved', 'ok', ?, ?, 'question_version', ?)")
    .run(crypto.randomUUID(), q.questionVersionId, r.kind, ADMIN, 'a'.repeat(64), r.reviewedAt, q.questionVersionId);
  d1.applyGuards();
  d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(ADMIN);
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => new Date('2026-11-28T00:00:00.000Z'),
    authenticate: async () => { if (user !== ADMIN) { const { AuthFailure } = await import('../src/adapters/content-worker-auth.js'); if (deps.adminOnly) throw new AuthFailure(403, 'content_admin_required'); } return { userId: user, aal: 'aal2', enrollmentRecommended: false, userMetadata: {} }; } };
  const call = async (method, path, body) => {
    const res = await handleContentRequest(new Request(`https://w.example/functions/v1${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
    return { status: res.status, body: await res.json() };
  };
  return { d1, call, q, deps };
}

test('GET /library lists published questions and preparation; POST /study starts or resumes a session', async () => {
  const { call, q } = await fixture();
  const lib = await call('GET', '/content-library-api/library');
  assert.equal(lib.status, 200);
  assert.ok(Array.isArray(lib.body.questions) && lib.body.questions.some((x) => x.questionVersionId === q.questionVersionId));
  assert.ok(lib.body.preparation);
  const bad = await call('POST', '/content-library-api/study', { questionVersionIds: ['nope'] });
  assert.deepEqual([bad.status, bad.body.error], [400, 'question_selection_invalid']);
  const s1 = await call('POST', '/content-library-api/study', { questionVersionIds: [q.questionVersionId] });
  assert.equal(s1.status, 200); assert.equal(s1.body.resumedExisting, false);
  const s2 = await call('POST', '/content-library-api/study', { questionVersionIds: [q.questionVersionId] });
  assert.equal(s2.body.sessionId, s1.body.sessionId); assert.equal(s2.body.resumedExisting, true);
});

test('review-api paths reach the content routes; /me answers non-Admins with isAdmin false', async () => {
  const admin = await fixture(ADMIN);
  const me = await admin.call('GET', '/review-api/me');
  assert.equal(me.status, 200); assert.equal(me.body.isAdmin, true);
  const learner = await fixture(L); learner.deps.adminOnly = true;
  const m2 = await learner.call('GET', '/review-api/me');
  assert.deepEqual([m2.status, m2.body], [200, { isAdmin: false, reviewKinds: [] }]);
  const q2 = await learner.call('GET', '/review-api/queue');
  assert.equal(q2.status, 403);
});
