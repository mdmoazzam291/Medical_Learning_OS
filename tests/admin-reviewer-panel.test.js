// Admin reviewer panel: read-only inspection must not mutate attempts/review/publication.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleDoc } from './helpers/recalled-question-sample.js';
import { contentFixture, ADMIN, OTHER } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { validateBatch } from '../src/domain/nmc-concept-batch.js';
import { reviewerPanelMarkup } from '../web/reviewer-panel.js';

test('reviewer panel hides key until reveal and renders missing content safely', () => {
  const q = { questionVersionId: 'UPYQ-abc123@1', status: 'admin_preview', stem: 'Stem?',
    options: [{ optionId: 'a', text: 'One' }, { optionId: 'b', text: 'Two' }],
    answerOptionId: 'a', explanation: null, provenance: null, images: [], related: [], teaching: null };
  const hidden = reviewerPanelMarkup(q, {});
  assert.ok(!hidden.includes('Stored key'), 'key hidden before reveal');
  assert.ok(hidden.includes('Reveal stored key'));
  const shown = reviewerPanelMarkup(q, { choice: 'b', revealed: true });
  assert.ok(shown.includes('Stored key: a'));
  assert.ok(shown.includes('No stored explanation.'));
  assert.ok(shown.includes('not recorded'), 'missing provenance labelled, not invented');
});

test('admin reviewer route returns key/explanation and mutates nothing; non-admin rejected', async () => {
  const clock = { at: new Date('2026-12-22T12:00:00.000Z') };
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const mk = (userId) => ({ db: d1, allowedOrigins: allowedOriginSet(''), now: () => clock.at,
    authenticate: async () => ({ userId, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }),
    nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) });
  const call = async (userId, method, path, body) => {
    const r = await handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`,
      { method, headers: { 'content-type': 'application/json', authorization: 'Bearer <redacted>' },
        body: body === undefined ? undefined : JSON.stringify(body) }), mk(userId));
    return { status: r.status, body: await r.json() };
  };
  const concepts = [{ conceptKey: 'nmc-concept:' + '0'.padStart(16, 'a'), existingConceptId: null,
    document: { label: 'Reviewer concept', aliases: [], classification: { subjects: ['anaesthesia'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' }, linkedCodes: [], reviewFlags: [] }];
  const batch = { schemaVersion: 1, batchId: 'admin-reviewer-panel-v1', subjectId: 'physiology', counts: { concepts: 1, newConcepts: 1, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await call(ADMIN, 'POST', '/nmc-preview/staged-batches', { batch });
  const [a] = (await call(ADMIN, 'POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: 'Owner reviewed identity and classification for this synthetic test.', attested: true })).body.receipts.map((r) => r.conceptId);
  const q1 = sampleDoc({ explanationSource: { kind: 'owner-written' }, questionImages: [], concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: null }] });
  await call(ADMIN, 'POST', '/nmc-preview/recalled-questions', { source: 'pilot v1', questions: [q1] });
  await call(ADMIN, 'POST', '/nmc-preview/recalled-questions/promote', {});
  const v1 = q1.id + '@1';
  const counts = () => ({
    attempts: d1.raw.prepare('SELECT count(*) n FROM study_attempts').get().n,
    checks: d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_check_events').get().n,
    releases: d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_release_events').get().n,
    status: d1.raw.prepare('SELECT status FROM catalog_questions WHERE question_version_id = ?').get(v1).status,
  });
  const before = counts();
  const ok = await call(ADMIN, 'GET', `/nmc-preview/recalled-questions/reviewer?questionVersionId=${encodeURIComponent(v1)}`);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.answerOptionId, 'a');
  assert.equal(ok.body.explanation, 'Synthetic explanation.');
  assert.equal(ok.body.status, 'admin_preview');
  assert.deepEqual(counts(), before, 'inspection creates no attempt/check/release/publication change');
  const denied = await call(OTHER, 'GET', `/nmc-preview/recalled-questions/reviewer?questionVersionId=${encodeURIComponent(v1)}`);
  assert.ok([401, 403].includes(denied.status), `non-admin rejected, got ${denied.status}`);
  assert.ok(!JSON.stringify(denied.body).includes('Synthetic explanation'), 'no key/explanation leak to non-admin');
  const missing = await call(ADMIN, 'GET', '/nmc-preview/recalled-questions/reviewer?questionVersionId=UPYQ-000000@1');
  assert.equal(missing.status, 404);
});
