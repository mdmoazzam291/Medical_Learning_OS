// ADR-200: promoting recalled PYQs into the learner catalogue as admin_preview. Synthetic content only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleDoc } from './helpers/recalled-question-sample.js';
import { contentFixture, ADMIN } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { validateBatch } from '../src/domain/nmc-concept-batch.js';
import { recalledCatalogEntry } from '../src/domain/recalled-release.js';
import { readCatalog } from '../src/adapters/d1-catalog.js';
import { readRecalledTeaching } from '../src/adapters/d1-recalled-release.js';
import { validateCatalog } from '../src/domain/content.js';
import { adminPreviewOnlyConceptIds, projectLibrary } from '../src/domain/content-library.js';

const NOW = new Date('2026-12-11T12:00:00.000Z');
const NOTES = 'Owner reviewed identity and classification for this synthetic test.';
const docOf = (label) => ({ label, aliases: [label + ' alias'], classification: { subjects: ['anaesthesia'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' });

test('ADR-200 entry: takes exam, year and label from the document and holds back what it cannot show', () => {
  const ok = recalledCatalogEntry(sampleDoc({ questionImages: [], recalledIn: [{ exam: 'INI-CET', years: ['2022', '2021'] }] }), { actor: ADMIN, now: NOW });
  assert.deepEqual(ok.question.provenance, { kind: 'recalled_pyq', exam: 'INI-CET', year: 2021, evidence: 'Recalled · INI-CET 2021' });
  assert.equal(ok.question.status, 'admin_preview'); assert.deepEqual(ok.question.sourceIds, []);
  assert.equal(ok.teaching.keyStatus, 'ai_check_agrees'); assert.deepEqual(ok.teaching.distractors, [{ option: 'b', whyWrong: 'Not two.' }]);
  assert.equal(recalledCatalogEntry(sampleDoc(), { actor: ADMIN, now: NOW }).skip, 'images_pending');
  assert.deepEqual(recalledCatalogEntry(sampleDoc(), { actor: ADMIN, now: NOW, uploaded: new Set(['assets/IMG-826b23d39e5683e8eac5.jpeg']) }).images, [{ role: 'prompt', position: 0, assetPath: 'assets/IMG-826b23d39e5683e8eac5.jpeg' }]);
  assert.equal(recalledCatalogEntry(sampleDoc({ questionImages: [], explanation: null }), { actor: ADMIN, now: NOW }).skip, 'explanation_missing');
  assert.equal(recalledCatalogEntry(sampleDoc({ questionImages: [], completeness: 'incomplete' }), { actor: ADMIN, now: NOW }).skip, 'not_practice_eligible');
  assert.equal(recalledCatalogEntry(sampleDoc({ questionImages: [], concepts: [] }), { actor: ADMIN, now: NOW }).skip, 'primary_concept_missing');
});

test('ADR-200/204 validator: a recalled question without sources may be Admin preview or published, never in review', () => {
  const { question } = recalledCatalogEntry(sampleDoc({ questionImages: [] }), { actor: ADMIN, now: NOW });
  const cat = (q) => ({ schemaVersion: 1, concepts: [{ conceptId: q.conceptLinks[0].conceptId, label: 'X', aliases: [], subjectTags: [] }], sources: [], questions: [q] });
  assert.doesNotThrow(() => validateCatalog(cat({ ...question, status: 'retired' })));
  assert.doesNotThrow(() => validateCatalog(cat({ ...question, status: 'published' })), 'ADR-204: published only via the owner release route');
  assert.throws(() => validateCatalog(cat({ ...question, status: 'verified', publishedAt: null })), /owner release/);
  assert.throws(() => validateCatalog(cat({ ...question, status: 'retired', provenance: { kind: 'original', exam: null, year: null, evidence: 'x' } })), /known sources/);
});

test('ADR-200 route: promote is idempotent, Admin-only in the library and keeps the catalogue readable', async () => {
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const call = (method, path, body) => handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  const err = async (res) => [res.status, (await res.json()).error];
  const concepts = ['Recall alpha', 'Recall beta'].map((label, i) => ({ conceptKey: 'nmc-concept:' + String(i).padStart(16, 'd'), existingConceptId: null, document: docOf(label), linkedCodes: [], reviewFlags: [] }));
  const batch = { schemaVersion: 1, batchId: 'recalled-release-test-v1', subjectId: 'physiology', counts: { concepts: 2, newConcepts: 2, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await call('POST', '/nmc-preview/staged-batches', { batch });
  const [a, b] = (await (await call('POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: NOTES, attested: true })).json()).receipts.map((r) => r.conceptId);
  const q1 = sampleDoc({ questionImages: [], concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: null }, { conceptId: b, role: 'secondary', fit: 'contains', testedPoint: null }] });
  const q2 = sampleDoc({ id: 'UPYQ-2222222222bbbbbbbbbb', concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: null }] }); // has an image
  const q3 = sampleDoc({ id: 'UPYQ-3333333333cccccccccc', questionImages: [], completeness: 'incomplete', concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: null }] });
  await call('POST', '/nmc-preview/recalled-questions', { source: 'pilot v1', questions: [q1, q2, q3] });
  const before = (await readCatalog(d1)).version;

  assert.deepEqual(await err(await call('POST', '/nmc-preview/recalled-questions/promote', { ids: ['nope'] })), [400, 'recalled_promote_invalid']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/recalled-questions/promote', { other: 1 })), [400, 'recalled_promote_invalid']);
  assert.deepEqual((await (await call('POST', '/nmc-preview/recalled-questions/promote', { ids: ['UPYQ-9999999999'] })).json()).unknown, ['UPYQ-9999999999']);

  const r = await (await call('POST', '/nmc-preview/recalled-questions/promote', {})).json();
  assert.deepEqual(r.promoted, [q1.id]); assert.equal(r.newConcepts, 2);
  assert.deepEqual(r.skipped, [{ id: q2.id, reason: 'images_pending' }]); // q3 is not practice-eligible, so not picked
  const again = await (await call('POST', '/nmc-preview/recalled-questions/promote', { ids: [q1.id, q3.id] })).json();
  assert.deepEqual(again.promoted, []); assert.deepEqual(again.skipped, [{ id: q1.id, reason: 'already_promoted' }, { id: q3.id, reason: 'not_practice_eligible' }]);

  const cat = await readCatalog(d1);
  assert.equal(cat.version, before + 1);
  const q = cat.body.questions.find((x) => x.questionId === q1.id);
  assert.equal(q.status, 'admin_preview'); assert.deepEqual(q.conceptLinks.map((l) => l.role), ['primary', 'secondary']);
  assert.deepEqual([...adminPreviewOnlyConceptIds(cat.body)].sort(), [a, b].sort());
  assert.equal(projectLibrary({ catalog: cat.body }).questions.length, 0);
  const admin = projectLibrary({ catalog: cat.body }, { includeAdminPreview: true });
  assert.equal(admin.questions[0].audience, 'admin-preview'); assert.deepEqual(admin.questions[0].sourceIds, []); assert.equal(admin.questions[0].recalledLabel, 'Recalled · INI-CET 2021');
  const t = await readRecalledTeaching(d1, q1.id + '@1');
  assert.equal(t.label, 'Recalled · INI-CET 2021'); assert.equal(t.keyPoint, 'Remember one.'); assert.equal('method' in t, false);
});

import { recalledTeachingView } from '../src/domain/recalled-release.js';
import { setup, clock, QV } from './helpers/study-route-fixture.js';
import { startSession } from '../src/adapters/d1-study.js';

test('ADR-200 step 3 view: the chosen wrong option comes first and nothing names how the text was made', () => {
  const t = { label: 'Recalled · INI-CET 2021', recalledIn: [{ exam: 'INI-CET', years: ['2021'] }], keyStatus: 'recalled_unverified', keyPoint: 'K', whyCorrect: 'W',
    distractors: [{ option: 'b', whyWrong: 'Not b.' }, { option: 'c', whyWrong: 'Not c.' }], taskType: 'recall' };
  const options = [{ optionId: 'a', text: 'A' }, { optionId: 'b', text: 'B' }, { optionId: 'c', text: 'C' }];
  const v = recalledTeachingView(t, { selectedOptionId: 'b', answerOptionId: 'a', options });
  assert.deepEqual(v.chosenWrong, { optionId: 'b', text: 'B', whyWrong: 'Not b.' });
  assert.deepEqual(v.otherOptions.map((o) => o.optionId), ['c']);
  assert.equal(v.keyNote, 'Recalled key; not verified.');
  assert.doesNotMatch(JSON.stringify(v), /ai|draft|method/i);
  assert.equal(recalledTeachingView(t, { selectedOptionId: 'a', answerOptionId: 'a', options }).chosenWrong, null);
  assert.equal(recalledTeachingView(null, { selectedOptionId: 'a', answerOptionId: 'a', options }), null);
});

test('ADR-200 step 3 route: answering a recalled Admin-preview question returns its teaching', async () => {
  clock.at = new Date('2026-12-11T10:00:00.000Z');
  const { d1, call } = await setup({ status: 'admin_preview', learner: ADMIN });
  const q = d1.raw.prepare('SELECT options, answer_option_id FROM catalog_questions WHERE question_version_id = ?').get(QV);
  const wrong = JSON.parse(q.options).find((o) => o.optionId !== q.answer_option_id).optionId;
  d1.raw.prepare("UPDATE catalog_questions SET provenance = ? WHERE question_version_id = ?").run(JSON.stringify({ kind: 'recalled_pyq', exam: 'INI-CET', year: 2021, evidence: 'Recalled · INI-CET 2021' }), QV);
  d1.raw.prepare("INSERT INTO catalog_question_teaching (question_version_id, label, recalled_in, key_status, key_point, why_correct, distractors, task_type, method, created_by) VALUES (?, 'Recalled · INI-CET 2021', ?, 'recalled_unverified', 'Key.', 'Why.', ?, 'recall', 'ai_draft', ?)")
    .run(QV, JSON.stringify([{ exam: 'INI-CET', years: ['2021'] }]), JSON.stringify([{ option: wrong, whyWrong: 'Not this one.' }]), ADMIN);
  const sid = crypto.randomUUID();
  await startSession(d1, { learner: ADMIN, id: sid, ids: [QV], started: clock.at.toISOString(), now: clock.at });
  const res = await call('POST', `/sessions/${sid}/answer`, { requestId: 'r-recalled', position: 0, optionId: wrong });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.recalledTeaching.label, 'Recalled · INI-CET 2021');
  assert.equal(res.body.recalledTeaching.chosenWrong.whyWrong, 'Not this one.');
  const stored = d1.raw.prepare('SELECT receipt FROM study_attempts WHERE request_key = ?').get('r-recalled');
  assert.ok(stored, 'the attempt is saved');
  assert.equal('recalledTeaching' in JSON.parse(stored.receipt), false, 'teaching is read live, not stored in the receipt');
  // ADR-202: the Admin gets the edit payload, built from the catalogue (no per-learner trace mark in the stem).
  const catStem = d1.raw.prepare('SELECT stem FROM catalog_questions WHERE question_version_id = ?').get(QV).stem;
  assert.deepEqual([res.body.recalledEdit.version, res.body.recalledEdit.stem, res.body.recalledEdit.distractors], [1, catStem, [{ option: wrong, whyWrong: 'Not this one.' }]]);
  assert.equal(JSON.stringify(res.body.recalledEdit).includes('ai_draft'), false);
  assert.deepEqual([res.body.recalledEdit.questionVersionId, res.body.recalledEdit.check.checked], [QV, false]);
  const replay = await call('POST', `/sessions/${sid}/answer`, { requestId: 'r-recalled', position: 0, optionId: wrong });
  assert.equal(replay.body.recalledTeaching.keyPoint, 'Key.');
});

import { recalledLabel } from '../src/domain/recalled-release.js';
test('ADR-200 label: only ADR-200 recalled provenance gives a Recalled label before answering', () => {
  assert.equal(recalledLabel({ kind: 'recalled_pyq', exam: 'INI-CET', year: 2021, evidence: 'Recalled · INI-CET 2021' }), 'Recalled · INI-CET 2021');
  assert.equal(recalledLabel({ kind: 'recalled_pyq', exam: 'NEET-PG', year: 2019, evidence: 'Imported source evidence' }), null);
  assert.equal(recalledLabel({ kind: 'original', exam: null, year: null, evidence: 'Recalled-looking text' }), null);
  assert.equal(recalledLabel(undefined), null);
});

import { worthReviewing } from '../src/domain/recalled-release.js';
test('step 5 rule: only a saved confident wrong answer is Worth reviewing', () => {
  assert.equal(worthReviewing({ correct: false, confidence: 'certain', confidenceSaved: true }), true);
  assert.equal(worthReviewing({ correct: false, confidence: 'fairly_sure', confidenceSaved: true }), true);
  assert.equal(worthReviewing({ correct: false, confidence: 'unsure', confidenceSaved: true }), false);
  assert.equal(worthReviewing({ correct: true, confidence: 'certain', confidenceSaved: true }), false);
  assert.equal(worthReviewing({ correct: false, confidence: 'certain', confidenceSaved: false }), false);
});

test('step 5 route: confident wrong answer returns worthReviewing; guesses do not; Admin needs no beta grant', async () => {
  clock.at = new Date('2026-12-11T10:00:00.000Z');
  const { d1, call } = await setup({ status: 'admin_preview', learner: ADMIN });
  const q = d1.raw.prepare('SELECT options, answer_option_id FROM catalog_questions WHERE question_version_id = ?').get(QV);
  const wrong = JSON.parse(q.options).find((o) => o.optionId !== q.answer_option_id).optionId;
  d1.raw.prepare("INSERT INTO owner_feature_flags (feature_key, audience, description, mapped_surface) VALUES ('answer_confidence_capture', 'beta', 'Confidence', 'study')").run();
  const answer = async (key, confidence) => {
    const sid = crypto.randomUUID();
    await startSession(d1, { learner: ADMIN, id: sid, ids: [QV], started: clock.at.toISOString(), now: clock.at });
    return (await call('POST', `/sessions/${sid}/answer`, { requestId: key, position: 0, optionId: wrong, confidence })).body;
  };
  // The Admin account counts as beta: confidence is saved with no access change.
  const sure = await answer('w1', 'certain');
  assert.equal(sure.answerConfidence.saved, true); assert.equal(sure.worthReviewing, true);
  assert.equal('worthReviewing' in (await answer('w2', 'guess')), false);
});

import { L } from './helpers/study-route-fixture.js';
test('step 6: the Admin can report an Admin-preview question; a learner cannot target it', async () => {
  clock.at = new Date('2026-12-11T10:00:00.000Z');
  for (const [user, status] of [[ADMIN, 200], [L, 409]]) {
    const { d1, call } = await setup({ status: 'admin_preview', learner: user });
    const conceptId = d1.raw.prepare("SELECT concept_id FROM catalog_question_concepts WHERE question_version_id = ? AND role = 'primary'").get(QV).concept_id;
    const body = { conceptId, targetType: 'question_version', targetId: QV, reportKind: 'ambiguous', details: 'Two options fit.', shareCorrection: false };
    const r = await call('POST', '/content-reports', body);
    assert.equal(r.status, status, `${user}: ${JSON.stringify(r.body)}`);
    if (status === 200) {
      assert.equal(r.body.canonicalAuthority, false);
      assert.equal((await call('POST', '/content-reports', body)).body.error, 'learner_content_report_already_submitted');
    } else assert.equal(r.body.error, 'content_report_target_unavailable');
  }
});
