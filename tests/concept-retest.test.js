// ADR-205: concept retest suggestion. Synthetic content only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { retestSuggestions } from '../src/domain/concept-retest.js';
import { setup, clock, QV } from './helpers/study-route-fixture.js';
import { ADMIN } from './helpers/d1-content-fixture.js';
import { startSession } from '../src/adapters/d1-study.js';

const NOW = new Date('2026-12-20T10:00:00.000Z');
const days = (n) => new Date(NOW.getTime() - n * 86400000).toISOString();
const questions = [{ questionId: 'Q1', questionVersionId: 'Q1@1', conceptId: 'C-a' }, { questionId: 'Q2', questionVersionId: 'Q2@1', conceptId: 'C-a' }, { questionId: 'Q3', questionVersionId: 'Q3@1', conceptId: 'C-b' }];
const idOf = (qv) => qv.split('@')[0];
const miss = (o) => ({ questionVersionId: 'Q1@1', conceptId: 'C-a', occurredAt: days(3), correct: false, confidence: 'certain', ...o });

test('ADR-205 rule: confident miss 2–14 days ago, not revisited, with a different question available', () => {
  const run = (misses, attempts = []) => retestSuggestions({ misses, attempts, questions, questionIdOf: idOf, now: NOW });
  assert.deepEqual(run([miss()]), [{ conceptId: 'C-a', missedAt: days(3), questionId: 'Q2', questionVersionId: 'Q2@1' }]);
  assert.deepEqual(run([miss({ confidence: 'unsure' })]), [], 'not confident');
  assert.deepEqual(run([miss({ correct: true })]), [], 'not wrong');
  assert.deepEqual(run([miss({ occurredAt: days(1) })]), [], 'too soon');
  assert.deepEqual(run([miss({ occurredAt: days(20) })]), [], 'too old');
  assert.deepEqual(run([miss()], [{ conceptId: 'C-a', occurredAt: days(1) }]), [], 'already revisited the concept');
  assert.deepEqual(run([miss({ conceptId: 'C-b', questionVersionId: 'Q3@1' })]), [], 'no different question on the concept');
  assert.equal(run([miss(), miss({ occurredAt: days(4) })]).length, 1, 'one suggestion per concept');
  assert.deepEqual(run([miss({ questionVersionId: 'Q1@2' })])[0].questionId, 'Q2', 'a newer version of the same question is not "different"');
});

test('ADR-205 route: a confident miss three days later suggests the other question on that concept', async () => {
  const T0 = new Date('2026-12-11T10:00:00.000Z');
  clock.at = T0;
  const { d1, call } = await setup({ status: 'admin_preview', learner: ADMIN });
  d1.raw.prepare("INSERT INTO owner_feature_flags (feature_key, audience, description, mapped_surface) VALUES ('answer_confidence_capture', 'beta', 'Confidence', 'study')").run();
  const base = d1.raw.prepare('SELECT * FROM catalog_questions WHERE question_version_id = ?').get(QV);
  const concept = d1.raw.prepare("SELECT concept_id FROM catalog_question_concepts WHERE question_version_id = ? AND role = 'primary'").get(QV).concept_id;
  // A second question on the same concept (recalled, Admin preview).
  const prov = JSON.stringify({ kind: 'recalled_pyq', exam: 'INI-CET', year: 2021, evidence: 'Recalled · INI-CET 2021' });
  d1.raw.prepare("INSERT INTO catalog_questions (question_version_id, position, question_id, version, supersedes, author_id, change_reason, stem, options, answer_option_id, explanation, provenance, status, published_at) VALUES ('UPYQ-aaaaaaaaaaaa@1', 99, 'UPYQ-aaaaaaaaaaaa', 1, NULL, ?, 'test', 'Other synthetic stem?', ?, ?, 'Because.', ?, 'admin_preview', '2026-12-10T00:00:00.000Z')")
    .run(ADMIN, base.options, base.answer_option_id, prov);
  d1.raw.prepare("INSERT INTO catalog_question_concepts (question_version_id, position, concept_id, role) VALUES ('UPYQ-aaaaaaaaaaaa@1', 0, ?, 'primary')").run(concept);
  const wrong = JSON.parse(base.options).find((o) => o.optionId !== base.answer_option_id).optionId;
  const sid = crypto.randomUUID();
  await startSession(d1, { learner: ADMIN, id: sid, ids: [QV], started: T0.toISOString(), now: T0 });
  const r = await call('POST', `/sessions/${sid}/answer`, { requestId: 'rt1', position: 0, optionId: wrong, confidence: 'certain' });
  assert.equal(r.body.answerConfidence.saved, true, JSON.stringify(r.body));
  assert.deepEqual((await call('GET', '/retest-suggestions')).body.suggestions, [], 'not yet: too soon');
  clock.at = new Date(T0.getTime() + 3 * 86400000);
  const s = (await call('GET', '/retest-suggestions')).body;
  assert.equal(s.contractId, 'concept-retest-suggestions-v1');
  assert.deepEqual(s.suggestions.map((x) => [x.conceptId, x.questionId]), [[concept, 'UPYQ-aaaaaaaaaaaa']]);
  assert.equal((await call('GET', '/retest-suggestions?x=1')).status, 400);
});
