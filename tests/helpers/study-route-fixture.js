// Shared fixture for the study-api route tests (ADR-170/171): one published question with its three
// approved reviews, the Admin account, a rights event, and a request helper with a fixed clock.
import { createD1 } from './d1-sqlite.js';
import { draftCatalog, insertRightsEvent, ADMIN } from './d1-content-fixture.js';
import { catalogLoadStatements, runStatements } from '../../src/adapters/d1-catalog.js';
import { handleStudyRequest, studyOriginSet } from '../../src/server/study-d1-api.js';

export { ADMIN };
export const L = '22222222-2222-4222-8222-222222222222';
export const QV = 'demo:concept-identity@1';
export const clock = { at: new Date('2026-11-27T10:00:00.000Z') };
export async function setup({ status = 'published', learner = L, extra = {} } = {}) {
  const d1 = createD1({ guards: false });
  const body = draftCatalog(status);
  if (status !== 'in_review') body.questions[0].publishedAt = '2026-11-26T00:00:00.000Z';
  body.questions[0].reviews = ['medical', 'references', 'rights'].map((kind) => ({ kind, reviewerId: ADMIN, reviewedAt: '2026-11-25T00:00:00.000Z', decision: 'approved', notes: 'ok' }));
  await runStatements(d1, catalogLoadStatements(body, { version: 10, updatedAt: '2026-11-27T00:00:00.000Z' }));
  for (const kind of ['medical', 'references', 'rights']) {
    d1.raw.prepare("INSERT INTO content_review_events (id, question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?, ?, ?, ?, 'approved', 'ok', ?, '2026-11-25T00:00:00.000Z', 'question_version', ?)")
      .run(crypto.randomUUID(), QV, kind, ADMIN, 'a'.repeat(64), QV);
  }
  d1.applyGuards();
  d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(ADMIN);
  await insertRightsEvent(d1, body.sources[0]);
  const deps = { db: d1, allowedOrigins: studyOriginSet('https://medretica.com'), now: () => clock.at, random: () => 1, watermarkSalt: 'test-salt', authenticate: async () => ({ userId: learner }), ...extra };
  const call = async (method, path, payload, headers = {}) => {
    const res = await handleStudyRequest(new Request(`https://w.example/functions/v1/study-api${path}`, { method,
      headers: { 'content-type': 'application/json', authorization: 'Bearer t', ...headers }, body: payload === undefined ? undefined : JSON.stringify(payload) }), deps);
    return { status: res.status, body: await res.json(), headers: res.headers };
  };
  return { d1, call, deps };
}

