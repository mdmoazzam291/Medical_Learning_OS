// ADR-204: owner release of recalled questions to all learners, gated on the owner's own check. Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleDoc } from './helpers/recalled-question-sample.js';
import { contentFixture, ADMIN } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { validateBatch } from '../src/domain/nmc-concept-batch.js';
import { readCatalog } from '../src/adapters/d1-catalog.js';
import { projectLibrary } from '../src/domain/content-library.js';

test('ADR-204: release needs the owner check and confirmation; undo works for 10 minutes; learners then see it', async () => {
  const clock = { at: new Date('2026-12-11T12:00:00.000Z') };
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => clock.at, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const call = async (method, path, body) => { const r = await handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps); return { status: r.status, body: await r.json() }; };
  const concepts = [{ conceptKey: 'nmc-concept:' + '0'.padStart(16, 'a'), existingConceptId: null, document: { label: 'Release concept', aliases: [], classification: { subjects: ['anaesthesia'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' }, linkedCodes: [], reviewFlags: [] }];
  const batch = { schemaVersion: 1, batchId: 'recalled-release-flow-v1', subjectId: 'physiology', counts: { concepts: 1, newConcepts: 1, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await call('POST', '/nmc-preview/staged-batches', { batch });
  const [a] = (await call('POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: 'Owner reviewed identity and classification for this synthetic test.', attested: true })).body.receipts.map((r) => r.conceptId);
  // ADR-220: this flow is about the check and the confirmation, so its explanations are owner-written.
  const q1 = sampleDoc({ explanationSource: { kind: 'owner-written' }, questionImages: [], concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: null }] });
  const q2 = sampleDoc({ id: 'UPYQ-2222222222bbbbbbbbbb', explanationSource: { kind: 'owner-written' }, questionImages: [], concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: null }] });
  await call('POST', '/nmc-preview/recalled-questions', { source: 'pilot v1', questions: [q1, q2] });
  await call('POST', '/nmc-preview/recalled-questions/promote', {});
  const v1 = q1.id + '@1', v2 = q2.id + '@1';
  const release = (ids, confirm) => call('POST', '/nmc-preview/recalled-questions/release', { questionVersionIds: ids, confirm });

  let r = await release([v1], 'release');
  assert.deepEqual([r.status, r.body.refused], [409, [{ id: v1, reason: 'not_checked' }]], 'no release without the owner check');
  let queue = (await call('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.deepEqual([queue.ready.length, queue.notChecked.length, queue.releasedTotal], [0, 2, 0]);
  await call('POST', '/nmc-preview/recalled-questions/check', { questionVersionId: v1, checked: true });
  assert.equal((await release([v1], 'yes')).body.error, 'recalled_release_confirmation_required');
  r = await release([v1], 'release');
  assert.deepEqual(r.body.refused, [{ id: v1, reason: 'not_reviewed' }], 'ADR-251: no release without a finished review');
  const keep = (qv) => call('POST', '/nmc-preview/recalled-questions/keep-key', { questionVersionId: qv, note: 'Owner checked the key; no reviewer in this test.' });
  await keep(v1);
  r = await release([v1], 'release');
  assert.equal(r.body.status, 'recalled_released', JSON.stringify(r));
  let cat = (await readCatalog(d1)).body;
  assert.equal(cat.questions.find((x) => x.questionVersionId === v1).status, 'published');
  assert.deepEqual(projectLibrary({ catalog: cat }).questions.map((x) => [x.questionVersionId, x.audience, x.recalledLabel]), [[v1, 'all-learners', 'Recalled · INI-CET 2021']]);
  queue = (await call('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.deepEqual([queue.releasedTotal, queue.undoable.map((x) => x.questionVersionId)], [1, [v1]]);
  assert.equal((await call('POST', '/nmc-preview/recalled-questions/edit', { questionId: q1.id, baseVersion: 1, reason: 'Fix after release test', changes: { stem: 'x?' } })).body.error, 'recalled_edit_not_editable', 'released versions are not edited in place');

  clock.at = new Date('2026-12-11T12:05:00.000Z');
  assert.equal((await call('POST', '/nmc-preview/recalled-questions/undo-release', { questionVersionId: v1 })).body.status, 'recalled_release_undone');
  assert.equal((await readCatalog(d1)).body.questions.find((x) => x.questionVersionId === v1).status, 'admin_preview');
  assert.equal((await call('POST', '/nmc-preview/recalled-questions/undo-release', { questionVersionId: v1 })).body.error, 'recalled_undo_not_available');

  await call('POST', '/nmc-preview/recalled-questions/check', { questionVersionId: v2, checked: true });
  await keep(v2);
  assert.equal((await release([v1, v2], 'release')).body.error, 'recalled_release_confirmation_required', 'Release all needs the typed phrase');
  assert.equal((await release([v1, v2], 'RELEASE TO ALL LEARNERS')).body.released.length, 2);
  clock.at = new Date('2026-12-11T12:16:00.000Z');
  assert.equal((await call('POST', '/nmc-preview/recalled-questions/undo-release', { questionVersionId: v1 })).body.error, 'recalled_undo_expired');
  assert.equal((await call('GET', '/nmc-preview/recalled-questions/release-queue')).body.undoable.length, 0);
  const history=(await call('GET','/nmc-preview/recalled-questions/release-history')).body;
  assert.equal(history.contractId,'recalled-release-history-v1');
  assert.deepEqual(history.items.map(x=>x.action),['released','released','undone','released']);
  assert.equal(history.items.filter(x=>x.action==='undone').length,1);
  assert.equal(history.next,null);
  assert.equal((await call('GET','/nmc-preview/recalled-questions/release-history?after=wrong')).status,400);

  assert.throws(() => d1.raw.prepare('DELETE FROM content_recalled_question_release_events').run(), /append_only/);
});
