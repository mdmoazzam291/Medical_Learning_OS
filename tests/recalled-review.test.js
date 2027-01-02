// ADR-249: Founding Reviewers check recalled questions blind inside Medretica; the owner releases. Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, ADMIN, R1, R2, L } from './helpers/recalled-review-setup.js';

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
  const repeat = await r1('POST', '/reviewer/answer', { assignmentId: a1.assignmentId, optionId: 'b', confidence: 1 });
  assert.deepEqual([repeat.status, repeat.body.chosenOptionId, repeat.body.alreadySaved], [200, 'a', true], 'a repeat Save returns the saved answer, which never changes (ADR-251)');
  assert.equal((await r1('POST', '/reviewer/answer', { assignmentId: a3.assignmentId, optionId: 'z', confidence: 2 })).status, 400);
  const wrong = (await r1('POST', '/reviewer/answer', { assignmentId: a3.assignmentId, optionId: 'b', confidence: 3 })).body;
  assert.deepEqual([wrong.matched, wrong.needsVerdict], [false, true]);
  const pending = (await r1('GET', '/reviewer/queue')).body.items;
  assert.deepEqual(pending.map((i) => [i.stage, i.chosenOptionId, i.answerOptionId]), [['verdict', 'b', 'a']]);
  assert.equal((await r1('POST', '/reviewer/verdict', { assignmentId: a3.assignmentId, verdict: 'key_wrong' })).body.error, 'recalled_review_source_required');
  assert.equal((await r1('POST', '/reviewer/verdict', { assignmentId: a1.assignmentId, verdict: 'key_wrong', source: 'Miller 9e' })).body.error, 'recalled_review_no_verdict_needed');
  assert.equal((await r1('POST', '/reviewer/verdict', { assignmentId: a3.assignmentId, verdict: 'key_wrong', source: 'Miller 9e, ch 20', comment: 'Guideline changed' })).status, 200);
  const emptyQ = (await r1('GET', '/reviewer/queue')).body;
  assert.deepEqual([emptyQ.done, emptyQ.open, emptyQ.items, emptyQ.sources], [2, 0, [], ['Miller 9e, ch 20']]);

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

test('draft work is gated by reviewer agreement and never trusts client reviewer IDs', async()=>{
 const {owner,as,d1}=await setup();
 const {readFileSync}=await import('node:fs');
 for(const f of ['0025_held_draft_reviews','0026_original_draft_reviews'])d1.raw.exec(readFileSync('cloudflare/d1-content/'+f+'.sql','utf8'));
 const call=as(R1);
 await owner('POST','/nmc-preview/recalled-reviewers',{userId:R1,displayName:'Dr A',registrationNo:'TEST-1',verified:true});
 assert.equal((await call('GET','/reviewer/held/next')).status,403);
 await call('POST','/reviewer/agree',{consentName:false,consentCertificate:true});
 assert.deepEqual((await call('GET','/reviewer/queue')).body.work,{held:{pending:0},original:{pending:0}});
 for(const lane of ['held','original']){
  assert.deepEqual((await call('GET','/reviewer/'+lane+'/next')).body,{lane,contractId:'reviewer-work-v1',pending:0});
  assert.notEqual((await call('GET','/reviewer/'+lane+'/next?userId='+R2)).status,200);
 }
});

test('Browse counts current preview submissions, not merely assignments or superseded evidence',async()=>{
 const {d1,owner,as,v:[v1,,v3]}=await setup();
 const {readFileSync}=await import('node:fs');
 d1.raw.exec(readFileSync('cloudflare/d1-content/0025_held_draft_reviews.sql','utf8'));
 const {heldOwnerList}=await import('../src/adapters/d1-held-review.js');
 const bank=async state=>(await heldOwnerList(d1,new URL('https://example.invalid/?view=bank&state='+state))).items;
 for(const [i,userId] of [R1,R2].entries()){
  await owner('POST','/nmc-preview/recalled-reviewers',{userId,displayName:'Dr '+i});
  await as(userId)('POST','/reviewer/agree',{consentName:false,consentCertificate:true});
 }
 await owner('POST','/nmc-preview/recalled-questions/assign-review',{dueDays:7});
 assert.equal((await bank('reviewed')).length,0);
 const q=(await as(R1)('GET','/reviewer/queue')).body.items;
 for(const item of q)await as(R1)('POST','/reviewer/answer',{assignmentId:item.assignmentId,optionId:'a',confidence:3});
 const single=(await bank('all')).find(x=>x.assigned===1&&x.reviewed===1);
 assert.ok(single);
 assert.deepEqual((await bank('reviewed')).map(x=>x.id),[single.id]);
 const pending=(await bank('assigned')).find(x=>x.assigned===2);
 assert.equal(pending.reviewed,1);
 assert.ok([v1,v3].includes(pending.preview_version));
 const result=await owner('POST','/nmc-preview/recalled-questions/edit',{questionId:single.id,baseVersion:1,reason:'Synthetic correction',changes:{stem:'Synthetic revision?'}});
 assert.equal(result.status,200);
 assert.equal((await bank('reviewed')).length,0);
 assert.equal((await bank('decisions')).length,0);
});
