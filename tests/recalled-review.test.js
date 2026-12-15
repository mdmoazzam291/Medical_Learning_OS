// ADR-249: Founding Reviewers check recalled questions blind inside Medretica; the owner releases. Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleDoc } from './helpers/recalled-question-sample.js';
import { contentFixture, ADMIN } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { handleStudyRequest, studyOriginSet } from '../src/server/study-d1-api.js';
import { validateBatch } from '../src/domain/nmc-concept-batch.js';

const R1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const R2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const L = 'bbbbbbbb-0000-4000-8000-000000000003';

async function setup() {
  const clock = { at: new Date('2026-12-15T12:00:00.000Z') };
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => clock.at, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const owner = async (method, path, body) => { const r = await handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps); return { status: r.status, body: await r.json() }; };
  const as = (user) => async (method, path, body) => {
    const r = await handleStudyRequest(new Request(`https://w.example/functions/v1/study-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }),
      { db: d1, allowedOrigins: studyOriginSet(''), now: () => clock.at, authenticate: async () => ({ userId: user }) });
    return { status: r.status, body: await r.json() };
  };
  const concepts = [{ conceptKey: 'nmc-concept:' + '0'.padStart(16, 'b'), existingConceptId: null, document: { label: 'Review concept', aliases: [], classification: { subjects: ['anaesthesia'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' }, linkedCodes: [], reviewFlags: [] }];
  const batch = { schemaVersion: 1, batchId: 'recalled-review-v1', subjectId: 'physiology', counts: { concepts: 1, newConcepts: 1, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await owner('POST', '/nmc-preview/staged-batches', { batch });
  const [c] = (await owner('POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: 'Owner reviewed identity and classification for this synthetic test.', attested: true })).body.receipts.map((r) => r.conceptId);
  const doc = (id, guideline) => sampleDoc({ id, explanationSource: { kind: 'owner-written' }, questionImages: [], concepts: [{ conceptId: c, role: 'primary', fit: 'exact', testedPoint: null }],
    enrichment: { ...sampleDoc().enrichment, guidelineDependent: guideline } });
  const qs = [doc('UPYQ-1111111111aaaaaaaaaa', false), doc('UPYQ-2222222222bbbbbbbbbb', false), doc('UPYQ-3333333333cccccccccc', true)];
  await owner('POST', '/nmc-preview/recalled-questions', { source: 'review v1', questions: qs });
  await owner('POST', '/nmc-preview/recalled-questions/promote', {});
  return { d1, clock, owner, as, v: qs.map((q) => q.id + '@1') };
}

test('ADR-249: blind review by two reviewers, flags block release until the owner keeps the key', async () => {
  const { d1, owner, as, v: [v1, v2, v3] } = await setup();
  const r1 = as(R1), r2 = as(R2), learner = as(L);

  assert.deepEqual((await learner('GET', '/reviewer/me')).body.reviewer, false);
  assert.equal((await learner('GET', '/reviewer/queue')).status, 403, 'a learner who is not a reviewer has no queue');
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { userId: ADMIN, displayName: 'Me' })).body.error, 'recalled_reviewer_self');
  assert.equal((await owner('POST', '/nmc-preview/recalled-questions/assign-review', {})).body.error, 'recalled_assign_no_reviewers');
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A', registrationNo: 'REG-1', verified: true })).status, 200);
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, displayName: 'Dr B' })).status, 200);
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, isAdmin: true })).status, 400, 'unknown fields are refused');

  const assigned = (await owner('POST', '/nmc-preview/recalled-questions/assign-review', { dueDays: 7 })).body;
  assert.deepEqual([assigned.questions, assigned.doubleChecked, assigned.perReviewer.map((p) => p.assigned)], [3, 1, [2, 2]], 'guideline-dependent goes to both; the rest are split');
  assert.equal((await owner('POST', '/nmc-preview/recalled-questions/assign-review', {})).body.questions, 0, 'assigning twice adds nothing');
  assert.equal((await owner('POST', '/nmc-preview/recalled-questions/assign-review', { dueDays: 31 })).status, 400);

  assert.equal((await r1('GET', '/reviewer/queue')).body.error, 'recalled_reviewer_agreement_required');
  assert.equal((await r1('POST', '/reviewer/agree', { consentName: true, consentCertificate: true })).body.agreed, true);
  await r2('POST', '/reviewer/agree', { consentName: false, consentCertificate: true });

  const q1 = (await r1('GET', '/reviewer/queue')).body;
  assert.deepEqual(q1.items.map((i) => i.questionVersionId).sort(), [v1, v3].sort());
  for (const i of q1.items) assert.equal('answerOptionId' in i || 'explanation' in i, false, 'no key before answering');
  const a1 = q1.items.find((i) => i.questionVersionId === v1), a3 = q1.items.find((i) => i.questionVersionId === v3);

  const right = (await r1('POST', '/reviewer/answer', { assignmentId: a1.assignmentId, optionId: 'a', confidence: 3 })).body;
  assert.deepEqual([right.matched, right.answerOptionId, right.needsVerdict], [true, 'a', false]);
  assert.equal((await r1('POST', '/reviewer/answer', { assignmentId: a1.assignmentId, optionId: 'b', confidence: 1 })).status, 409, 'a saved answer never changes');
  assert.equal((await r1('POST', '/reviewer/answer', { assignmentId: a3.assignmentId, optionId: 'z', confidence: 2 })).status, 400);
  const wrong = (await r1('POST', '/reviewer/answer', { assignmentId: a3.assignmentId, optionId: 'b', confidence: 3 })).body;
  assert.deepEqual([wrong.matched, wrong.needsVerdict], [false, true]);
  const pending = (await r1('GET', '/reviewer/queue')).body.items;
  assert.deepEqual(pending.map((i) => [i.stage, i.chosenOptionId, i.answerOptionId]), [['verdict', 'b', 'a']]);
  assert.equal((await r1('POST', '/reviewer/verdict', { assignmentId: a3.assignmentId, verdict: 'key_wrong' })).body.error, 'recalled_review_source_required');
  assert.equal((await r1('POST', '/reviewer/verdict', { assignmentId: a1.assignmentId, verdict: 'key_wrong', source: 'Miller 9e' })).body.error, 'recalled_review_no_verdict_needed');
  assert.equal((await r1('POST', '/reviewer/verdict', { assignmentId: a3.assignmentId, verdict: 'key_wrong', source: 'Miller 9e, ch 20', comment: 'Guideline changed' })).status, 200);
  assert.deepEqual((await r1('GET', '/reviewer/queue')).body, { contractId: 'recalled-reviewer-queue-v1', done: 2, open: 0, items: [] });

  const q2 = (await r2('GET', '/reviewer/queue')).body.items;
  assert.equal((await r2('POST', '/reviewer/answer', { assignmentId: a1.assignmentId, optionId: 'a', confidence: 3 })).status, 404, "a reviewer cannot answer someone else's question");
  const b2 = q2.find((i) => i.questionVersionId === v2), b3 = q2.find((i) => i.questionVersionId === v3);
  await r2('POST', '/reviewer/answer', { assignmentId: b3.assignmentId, optionId: 'a', confidence: 2 });
  await r2('POST', '/reviewer/answer', { assignmentId: b2.assignmentId, optionId: 'b', confidence: 1 });
  assert.equal((await r2('POST', '/reviewer/verdict', { assignmentId: b2.assignmentId, verdict: 'reviewer_wrong' })).status, 200, '"I was wrong" needs no source');

  let tray = (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.deepEqual(tray.needsYou.map((x) => x.questionVersionId), [v3], 'the key flag and the disagreement on the double-checked question need the owner');
  const s3 = tray.notChecked.find((x) => x.questionVersionId === v3).review;
  assert.deepEqual([s3.blocked, s3.reviews.map((r) => [r.reviewer, r.state])], [true, [['Dr A', 'key_wrong'], ['Dr B', 'agrees']]]);
  assert.equal(tray.notChecked.find((x) => x.questionVersionId === v2).review.reviews[0].state, 'reviewer_wrong');

  await owner('POST', '/nmc-preview/recalled-questions/check', { questionVersionId: v3, checked: true });
  tray = (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.equal(tray.ready.some((x) => x.questionVersionId === v3), false, 'a flagged question is not ready even when checked');
  let r = await owner('POST', '/nmc-preview/recalled-questions/release', { questionVersionIds: [v3], confirm: 'release' });
  assert.deepEqual([r.status, r.body.refused], [409, [{ id: v3, reason: 'review_flag_unresolved' }]]);
  assert.equal((await owner('POST', '/nmc-preview/recalled-questions/keep-key', { questionVersionId: v3, note: 'ok' })).status, 400, 'a note is required');
  assert.equal((await owner('POST', '/nmc-preview/recalled-questions/keep-key', { questionVersionId: v3, note: 'Checked Miller 9e myself; key stands.' })).body.blocked, false);
  r = await owner('POST', '/nmc-preview/recalled-questions/release', { questionVersionIds: [v3], confirm: 'release' });
  assert.equal(r.body.status, 'recalled_released', JSON.stringify(r.body));

  const list = (await owner('GET', '/nmc-preview/recalled-reviewers')).body.reviewers;
  assert.deepEqual(list.map((x) => [x.displayName, x.verified, x.agreed, x.consentName, x.answered]), [['Dr A', true, true, true, 2], ['Dr B', false, true, false, 2]]);
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R2, active: false });
  assert.equal((await r2('GET', '/reviewer/me')).body.reviewer, false, 'a turned-off reviewer loses access');
  assert.equal((await r2('GET', '/reviewer/queue')).status, 403);

  for (const t of ['recalled_review_answers', 'recalled_review_verdicts', 'recalled_review_assignments', 'recalled_review_resolutions', 'recalled_reviewer_events']) {
    assert.throws(() => d1.raw.prepare(`DELETE FROM ${t}`).run(), /append_only/, t);
  }
});

test('ADR-249: an owner edit makes a new version; the old assignment disappears from the reviewer queue', async () => {
  const { owner, as, v: [v1] } = await setup();
  const r1 = as(R1);
  await owner('POST', '/nmc-preview/recalled-reviewers', { userId: R1, displayName: 'Dr A' });
  await owner('POST', '/nmc-preview/recalled-questions/assign-review', {});
  await r1('POST', '/reviewer/agree', { consentName: false, consentCertificate: false });
  const item = (await r1('GET', '/reviewer/queue')).body.items.find((i) => i.questionVersionId === v1);
  const edit = await owner('POST', '/nmc-preview/recalled-questions/edit', { questionId: v1.split('@')[0], baseVersion: 1, reason: 'Fix stem wording', changes: { stem: 'Synthetic stem, edited?' } });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  assert.equal((await r1('GET', '/reviewer/queue')).body.items.some((i) => i.questionVersionId === v1), false);
  assert.equal((await r1('POST', '/reviewer/answer', { assignmentId: item.assignmentId, optionId: 'a', confidence: 2 })).body.error, 'recalled_review_stale');
  const again = (await owner('POST', '/nmc-preview/recalled-questions/assign-review', {})).body;
  assert.equal(again.questions, 1, 'the new version can be assigned');
});
