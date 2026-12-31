// Visitor Practice 5 public endpoint: published questions only, no auth,
// bounded candidate read, sanitised fields, cache + rate limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1-sqlite.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';

const URL_BASE = 'https://content.example/functions/v1/content-api/public/visitor-practice';
let position = 0;

function seedDb() {
  position = 0;
  const d1 = createD1({ guards: false });
  d1.raw.prepare("INSERT INTO catalog_concepts (concept_id, position, label, aliases, subject_tags) VALUES ('c1', 0, 'Cardiac cycle', '[]', '[\"Physiology\"]')").run();
  return d1;
}

function addQuestion(d1, id, status, over = {}) {
  position += 1;
  const publishedAt = ['published', 'admin_preview', 'retired'].includes(status) ? (over.publishedAt ?? '2026-12-01T00:00:00.000Z') : null;
  d1.raw.prepare(`INSERT INTO catalog_questions
    (question_version_id, position, question_id, version, supersedes, author_id, change_reason,
     stem, options, answer_option_id, explanation, provenance, status, published_at)
    VALUES (?, ?, ?, 1, NULL, 'author-1', 'fixture', ?, ?, ?, ?, ?, ?, ?)`)
    .run(`${id}@1`, position, id, over.stem ?? `Stem ${id}`,
      JSON.stringify(over.options ?? [{ optionId: 'a', text: 'Alpha' }, { optionId: 'b', text: 'Beta' }]),
      over.answerOptionId ?? 'a', over.explanation ?? `Explanation ${id}`,
      JSON.stringify(over.provenance ?? { kind: 'recalled_pyq', exam: 'NEET-PG', year: 2024, evidence: 'private evidence' }),
      status, publishedAt);
  d1.raw.prepare("INSERT INTO catalog_question_concepts (question_version_id, position, concept_id, role) VALUES (?, 0, 'c1', 'primary')")
    .run(`${id}@1`);
}

function addApprovedReviews(d1, id, kinds) {
  for (const kind of kinds) {
    d1.raw.prepare(`INSERT INTO content_review_events
      (question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, target_type, target_id)
      VALUES (?, ?, 'reviewer-1', 'approved', 'ok', ?, 'question_version', ?)`)
      .run(`${id}@1`, kind, 'a'.repeat(64), `${id}@1`);
  }
}

function deps(d1, over = {}) {
  return {
    db: d1,
    allowedOrigins: allowedOriginSet('https://medretica.com'),
    now: () => new Date('2027-01-01T00:00:00.000Z'),
    random: () => 0.999999, // identity shuffle: ranked order is preserved
    ...over,
  };
}
const get = (d1, ip, headers = {}) => handleContentRequest(
  new Request(URL_BASE, { headers: { 'cf-connecting-ip': ip, ...headers } }), deps(d1));

test('visitor practice is unauthenticated and returns published questions only, max five, sanitised', async () => {
  const d1 = seedDb();
  for (let i = 1; i <= 7; i += 1) addQuestion(d1, `pub-${i}`, 'published');
  addQuestion(d1, 'admin-only', 'admin_preview');
  addQuestion(d1, 'draft-one', 'draft');
  addQuestion(d1, 'in-review-one', 'in_review');
  addQuestion(d1, 'verified-one', 'verified');
  addQuestion(d1, 'retired-one', 'retired');
  addQuestion(d1, 'bad-key', 'published', { answerOptionId: 'missing' });
  addQuestion(d1, 'bad-options', 'published', { options: [{ optionId: 'a', text: 'One' }, { optionId: 'a', text: 'Duplicate id' }] });

  const res = await get(d1, '10.0.0.1', { origin: 'https://medretica.com' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://medretica.com');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=60, stale-while-revalidate=300');
  assert.equal(res.headers.get('vary'), 'Origin');
  const body = await res.json();
  assert.equal(body.count, 5);
  assert.equal(body.questions.length, 5);
  const ids = body.questions.map((q) => q.questionId);
  assert.ok(ids.every((id) => id.startsWith('pub-')), `only published ids, got ${ids}`);
  for (const q of body.questions) {
    assert.deepEqual(Object.keys(q).sort(),
      ['answerOptionId', 'concept', 'explanation', 'options', 'provenance', 'questionId', 'stem', 'subject', 'subjectTags']);
    assert.deepEqual(Object.keys(q.provenance).sort(), ['exam', 'kind', 'year']);
    assert.equal(q.provenance.kind, 'recalled_pyq');
    assert.equal(q.provenance.exam, 'NEET-PG');
    assert.equal(q.provenance.year, 2024);
    assert.equal(q.concept, 'Cardiac cycle');
    assert.equal(q.subject, 'Physiology');
    assert.ok(q.options.some((o) => o.optionId === q.answerOptionId), 'key is one of the returned options');
    assert.ok(!JSON.stringify(q).includes('private evidence'), 'provenance evidence never leaks');
    assert.ok(!JSON.stringify(q).includes('author-1'), 'author never leaks');
  }
});

test('visitor practice ranks by approved review count, then recency, within bounded candidates', async () => {
  const d1 = seedDb();
  addQuestion(d1, 'newer-unreviewed', 'published', { publishedAt: '2026-12-20T00:00:00.000Z' });
  addQuestion(d1, 'older-reviewed', 'published', { publishedAt: '2026-11-01T00:00:00.000Z' });
  addApprovedReviews(d1, 'older-reviewed', ['medical', 'references', 'rights']);
  addQuestion(d1, 'middle-one-review', 'published', { publishedAt: '2026-12-10T00:00:00.000Z' });
  addApprovedReviews(d1, 'middle-one-review', ['medical']);

  const body = await (await get(d1, '10.0.0.2')).json();
  assert.deepEqual(body.questions.map((q) => q.questionId),
    ['older-reviewed', 'middle-one-review', 'newer-unreviewed']);
});

test('visitor practice returns an honest empty set when nothing is published', async () => {
  const d1 = seedDb();
  addQuestion(d1, 'admin-only', 'admin_preview');
  addQuestion(d1, 'draft-one', 'draft');
  const res = await get(d1, '10.0.0.3');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { questions: [], count: 0 });
});

test('visitor practice rejects non-GET and disallowed origins, and rate-limits per IP', async () => {
  const d1 = seedDb();
  addQuestion(d1, 'pub-1', 'published');
  const post = await handleContentRequest(new Request(URL_BASE, { method: 'POST', headers: { 'cf-connecting-ip': '10.0.0.4' } }), deps(d1));
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET');

  const badOrigin = await get(d1, '10.0.0.5', { origin: 'https://evil.example' });
  assert.equal(badOrigin.status, 403);

  let last;
  for (let i = 0; i < 61; i += 1) last = await get(d1, '10.0.0.6');
  assert.equal(last.status, 429);
  assert.equal((await last.json()).error, 'rate_limited');
  // A different visitor is unaffected.
  assert.equal((await get(d1, '10.0.0.7')).status, 200);
});
