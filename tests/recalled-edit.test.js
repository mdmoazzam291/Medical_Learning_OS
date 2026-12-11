// ADR-202: owner edits of Admin-preview recalled questions become new versions. Synthetic content only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleDoc } from './helpers/recalled-question-sample.js';
import { contentFixture, ADMIN } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { validateBatch } from '../src/domain/nmc-concept-batch.js';
import { applyRecalledEdit, RecalledEditError } from '../src/domain/recalled-edit.js';
import { recalledCatalogEntry } from '../src/domain/recalled-release.js';
import { readCatalog } from '../src/adapters/d1-catalog.js';
import { projectLibrary } from '../src/domain/content-library.js';

const NOW = new Date('2026-12-11T12:00:00.000Z');
const REASON = 'Key was wrong per standard text';
const refused = (fn, code) => assert.throws(fn, (e) => e instanceof RecalledEditError && e.code === code, code);

test('ADR-202 rule: new version, retired-key note dropped, key change resets key status, bad edits refused', () => {
  const { question, teaching } = recalledCatalogEntry(sampleDoc({ questionImages: [] }), { actor: ADMIN, now: NOW });
  const r = applyRecalledEdit(question, teaching, { answerOptionId: 'b', keyPoint: 'Now two.' }, { actor: ADMIN, reason: REASON, now: NOW });
  assert.equal(r.question.questionVersionId, question.questionId + '@2'); assert.equal(r.question.supersedes, question.questionVersionId);
  assert.equal(r.question.changeReason, REASON); assert.equal(r.question.status, 'admin_preview');
  assert.deepEqual(r.teaching.distractors, [], 'the "why wrong" note on b goes once b is the key');
  assert.equal(r.teaching.keyStatus, 'recalled_unverified'); assert.deepEqual(r.changed, ['answerOptionId', 'keyPoint', 'distractors']);
  refused(() => applyRecalledEdit(question, teaching, { stem: question.stem }, { actor: ADMIN, reason: REASON, now: NOW }), 'recalled_edit_no_change');
  refused(() => applyRecalledEdit(question, teaching, { answerOptionId: 'z' }, { actor: ADMIN, reason: REASON, now: NOW }), 'recalled_edit_key_invalid');
  refused(() => applyRecalledEdit(question, teaching, { options: [{ optionId: 'b', text: 'x' }, { optionId: 'a', text: 'y' }] }, { actor: ADMIN, reason: REASON, now: NOW }), 'recalled_edit_options_invalid');
  refused(() => applyRecalledEdit(question, teaching, { conceptLinks: [] }, { actor: ADMIN, reason: REASON, now: NOW }), 'recalled_edit_invalid');
  refused(() => applyRecalledEdit(question, teaching, { stem: 'New stem?' }, { actor: ADMIN, reason: 'short', now: NOW }), 'recalled_edit_reason_invalid');
  refused(() => applyRecalledEdit(question, teaching, { stem: 'New stem?' }, { actor: ADMIN, reason: 'two\nlines reason', now: NOW }), 'recalled_edit_reason_invalid');
});

test('ADR-202 routes: edit saves version 2, retires version 1, keeps images and history; stale base refused', async () => {
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const call = (method, path, body) => handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  const concepts = [{ conceptKey: 'nmc-concept:' + '0'.padStart(16, 'f'), existingConceptId: null, document: { label: 'Edit concept', aliases: [], classification: { subjects: ['anaesthesia'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' }, linkedCodes: [], reviewFlags: [] }];
  const batch = { schemaVersion: 1, batchId: 'recalled-edit-test-v1', subjectId: 'physiology', counts: { concepts: 1, newConcepts: 1, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await call('POST', '/nmc-preview/staged-batches', { batch });
  const [a] = (await (await call('POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: 'Owner reviewed identity and classification for this synthetic test.', attested: true })).json()).receipts.map((r) => r.conceptId);
  const q = sampleDoc({ questionImages: [], concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: null }] });
  await call('POST', '/nmc-preview/recalled-questions', { source: 'pilot v1', questions: [q] });
  await call('POST', '/nmc-preview/recalled-questions/promote', {});

  const edit = (body) => call('POST', '/nmc-preview/recalled-questions/edit', body);
  const ok = await (await edit({ questionId: q.id, baseVersion: 1, reason: REASON, changes: { stem: 'Corrected synthetic stem?' } })).json();
  assert.deepEqual([ok.status, ok.version, ok.changed], ['recalled_edited', 2, ['stem']]);
  const stale = await edit({ questionId: q.id, baseVersion: 1, reason: REASON, changes: { stem: 'Again?' } });
  assert.deepEqual([stale.status, (await stale.json()).error], [409, 'recalled_edit_stale']);
  assert.equal((await edit({ questionId: q.id, baseVersion: 2, reason: REASON, changes: { stem: 'Corrected synthetic stem?' } })).status, 400, 'no change');
  assert.equal((await edit({ questionId: 'UPYQ-9999999999', baseVersion: 1, reason: REASON, changes: { stem: 'x?' } })).status, 404);

  const cat = (await readCatalog(d1)).body;
  assert.deepEqual(cat.questions.filter((x) => x.questionId === q.id).map((x) => [x.version, x.status]), [[1, 'retired'], [2, 'admin_preview']]);
  const lib = projectLibrary({ catalog: cat }, { includeAdminPreview: true });
  assert.deepEqual(lib.questions.map((x) => [x.questionVersionId, x.stem]), [[q.id + '@2', 'Corrected synthetic stem?']]);
  assert.equal(d1.raw.prepare('SELECT key_point FROM catalog_question_teaching WHERE question_version_id = ?').get(q.id + '@2').key_point, 'Remember one.');
  // ADR-203: the owner's check mark is per version and append-only.
  const check = (qv, checked) => call('POST', '/nmc-preview/recalled-questions/check', { questionVersionId: qv, checked });
  assert.deepEqual((await (await check(q.id + '@1', true)).json()).error, 'recalled_check_stale', 'a retired version cannot be checked');
  const on = await (await check(q.id + '@2', true)).json();
  assert.deepEqual([on.checked, on.by], [true, ADMIN]);
  assert.equal((await (await check(q.id + '@2', true)).json()).checked, true, 'checking twice records nothing new');
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_check_events').get().n, 1);
  assert.equal((await (await check(q.id + '@2', false)).json()).checked, false);
  assert.throws(() => d1.raw.prepare('DELETE FROM content_recalled_question_check_events').run(), /append_only/);
  assert.equal((await check('UPYQ-9999999999@1', true)).status, 404);
  assert.equal((await call('POST', '/nmc-preview/recalled-questions/check', { questionVersionId: q.id + '@2' })).status, 400);
  await check(q.id + '@2', true);
  await call('POST', '/nmc-preview/recalled-questions/edit', { questionId: q.id, baseVersion: 2, reason: REASON, changes: { stem: 'Third synthetic stem?' } });
  const { readRecalledCheck } = await import('../src/adapters/d1-recalled-release.js');
  assert.equal((await readRecalledCheck(d1, q.id + '@3')).checked, false, 'a new version starts unchecked');
  const h = await (await call('GET', '/nmc-preview/recalled-questions/history?id=' + q.id)).json();
  assert.deepEqual(h.versions.map((v) => [v.version, v.status, v.reason, v.authorId]), [[3, 'admin_preview', REASON, ADMIN], [2, 'retired', REASON, ADMIN], [1, 'retired', 'Recalled PYQ promoted to Admin preview (ADR-200)', ADMIN]]);
});
