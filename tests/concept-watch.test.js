// Admin-only AI-draft "watch out" block after a wrong answer (concept-watch-v1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { conceptWatchIndex, conceptWatchFor } from '../src/domain/concept-watch.js';
import { setup, clock, L } from './helpers/study-route-fixture.js';
import { draftCatalog, ADMIN } from './helpers/d1-content-fixture.js';

import { hasPrivateData, readPrivateJson, PRIVATE_DATA_SKIP } from '../scripts/private-data.js';
// ADR-244: the real layers are private; that test runs where the local copy exists.
const skip = !hasPrivateData('data/nmc-concept-misconceptions.json', 'data/nmc-concept-confusions.json') && PRIVATE_DATA_SKIP;

test('index pairs both directions and caps per concept; unknown concepts give nothing', () => {
  const idx = conceptWatchIndex({ misconceptions: { misconceptions: [{ misconceptionId: 'mc:1', conceptId: 'A', misconception: 'm', correction: 'c', kind: 'k', label: 'A', guidelineSensitive: false }] },
    confusions: { pairs: [{ conceptIdA: 'A', conceptIdB: 'B', labelA: 'Aa', labelB: 'Bb', discriminator: 'A differs from B' }] } });
  assert.deepEqual(conceptWatchFor(idx, 'A').confusable, [{ conceptId: 'B', label: 'Bb', discriminator: 'A differs from B' }]);
  assert.deepEqual(conceptWatchFor(idx, 'B').confusable, [{ conceptId: 'A', label: 'Aa', discriminator: 'A differs from B' }]);
  assert.equal(conceptWatchFor(idx, 'B').misconceptions.length, 0);
  assert.equal(conceptWatchFor(idx, 'Z'), null);
  assert.equal(conceptWatchFor(idx, 'A').audience, 'admin-only');
});

test('the real AI-draft layers load and stay marked as drafts', { skip }, () => {
  const m = readPrivateJson('data/nmc-concept-misconceptions.json'); const c = readPrivateJson('data/nmc-concept-confusions.json');
  assert.equal(m.learnerActivation, false); assert.equal(c.learnerActivation, false);
  const idx = conceptWatchIndex({ misconceptions: m, confusions: c });
  const one = conceptWatchFor(idx, m.misconceptions[0].conceptId);
  assert.ok(one.misconceptions.length >= 1 && one.misconceptions.length <= 3);
});

async function wrongAnswer(user, correct = false, watchDep = null) {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const q0 = draftCatalog('published').questions[0];
  const conceptId = q0.conceptLinks.find((l) => l.role === 'primary').conceptId;
  const idx = conceptWatchIndex({ misconceptions: { misconceptions: [{ misconceptionId: 'mc:1', conceptId, misconception: 'wrong idea', correction: 'right idea', kind: 'k', label: 'x', guidelineSensitive: false }] }, confusions: { pairs: [] } });
  const { call } = await setup({ learner: user, extra: { conceptWatch: watchDep ?? (() => idx) } });
  const sid = (await call('POST', '/sessions', {})).body.sessionId;
  const optionId = correct ? q0.answerOptionId : q0.options.find((o) => o.optionId !== q0.answerOptionId).optionId;
  const r = await call('POST', `/sessions/${sid}/answer`, { requestId: 'r1', position: 0, optionId });
  const retry = await call('POST', `/sessions/${sid}/answer`, { requestId: 'r1', position: 0, optionId });
  return { r, retry };
}

test('answer route: Admin sees the block on a wrong answer only; learners never; not stored in the receipt', async () => {
  const admin = await wrongAnswer(ADMIN);
  assert.equal(admin.r.status, 200);
  assert.deepEqual(admin.r.body.conceptWatch.misconceptions, [{ misconceptionId: 'mc:1', misconception: 'wrong idea', correction: 'right idea', kind: 'k' }]);
  assert.deepEqual(admin.retry.body.conceptWatch, admin.r.body.conceptWatch, 'retry adds it again from the index');
  assert.equal((await wrongAnswer(L)).r.body.conceptWatch, undefined);
  assert.equal((await wrongAnswer(ADMIN, true)).r.body.conceptWatch, undefined);
});

test('study page labels the block as an AI draft for Admin only', () => {
  const src = readFileSync(new URL('../web/medical.js', import.meta.url), 'utf8');
  assert.match(src, /<strong>Watch out<\/strong> <span class="ai-draft-badge">AI draft · Admin only<\/span>/);
  assert.match(src, /Not clinically reviewed\. Not a diagnosis of your error\./);
  assert.match(src, /w\.audience !== 'admin-only'/);
});

test('ADR-244: the private layers load only for an Admin, and a load failure only omits the block', async () => {
  let loads = 0;
  const counting = async () => { loads++; throw new Error('foundation_data_missing'); };
  const learner = await wrongAnswer(L, false, counting);
  assert.equal(learner.r.status, 200);
  assert.equal(loads, 0, 'a learner answer never loads the private layers');
  const admin = await wrongAnswer(ADMIN, false, counting);
  assert.equal(admin.r.status, 200);
  assert.equal(admin.r.body.conceptWatch, undefined);
  assert.ok(loads >= 1);
});
