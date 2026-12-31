import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { snapshotAssignAllRun, assignAllChunkBody, assertAssignAllReceipt } from '../web/held-assign-all-run.js';
import { publicFileSet } from '../scripts/public-surface.js';

const previewed = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';

test('changing controls mid-run cannot redirect later assign-all chunks', () => {
  const controls = {subject: 'Anaesthesia', reviewerId: previewed, dueDays: '7'};
  const run = snapshotAssignAllRun({...controls, previewKey: JSON.stringify([controls.subject, controls.reviewerId, 7])});
  assert.deepEqual(assignAllChunkBody(run, ''), {subject: 'Anaesthesia', reviewerId: previewed, dueDays: 7, confirm: true, after: ''});
  // Simulate the owner changing every control while chunks are in flight.
  controls.subject = 'Surgery'; controls.reviewerId = other; controls.dueDays = '30';
  assert.deepEqual(assignAllChunkBody(run, 'UPYQ-000100'),
    {subject: 'Anaesthesia', reviewerId: previewed, dueDays: 7, confirm: true, after: 'UPYQ-000100'});
  assert.equal(Object.isFrozen(run), true);
});

test('assign-all run requires the previewed subject and reviewer', () => {
  assert.throws(() => snapshotAssignAllRun({subject: null, reviewerId: other, dueDays: 7,
    previewKey: JSON.stringify([null, previewed, 7])}), /Preview the select-all count/);
  assert.throws(() => snapshotAssignAllRun({subject: null, reviewerId: previewed, dueDays: 14,
    previewKey: JSON.stringify([null, previewed, 7])}), /Preview the select-all count/);
  assert.throws(() => snapshotAssignAllRun({subject: null, reviewerId: previewed, dueDays: 0,
    previewKey: JSON.stringify([null, previewed, 0])}), /Due days/);
});

test('chunk receipt for a different reviewer or subject stops the run', () => {
  const run = snapshotAssignAllRun({subject: null, reviewerId: previewed, dueDays: 7,
    previewKey: JSON.stringify([null, previewed, 7])});
  const receipt = {contractId: 'held-owner-assign-all-v1', subject: null, reviewerId: previewed,
    privateOnly: true, publishesToLearners: false};
  assertAssignAllReceipt(run, receipt);
  assert.throws(() => assertAssignAllReceipt(run, {...receipt, reviewerId: other}), /receipt mismatch/);
  assert.throws(() => assertAssignAllReceipt(run, {...receipt, subject: 'Surgery'}), /receipt mismatch/);
});

test('held-review production wiring snapshots, locks controls and ships the guard', () => {
  const page = readFileSync(new URL('../web/held-review.js', import.meta.url), 'utf8');
  assert.match(page, /from '\/web\/held-assign-all-run\.js'/);
  assert.match(page, /snapshotAssignAllRun\(\{subject:filterSubject\(\),reviewerId:who\.value/);
  assert.match(page, /assignAllChunkBody\(run,after\)/);
  assert.match(page, /busy=true;lockControls\(true\)/);
  assert.match(page, /finally\{busy=false;lockControls\(false\);\}/);
  assert.match(page, /List refresh failed; assignments above are complete/);
  assert.doesNotMatch(page, /assign-all',\{body:\{subject:filterSubject\(\)/);
  assert.equal(publicFileSet.has('web/held-assign-all-run.js'), true);
});
