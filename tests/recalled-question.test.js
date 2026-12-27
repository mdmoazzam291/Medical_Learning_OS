import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRecalledQuestion, practiceEligible, RecalledQuestionError } from '../src/domain/recalled-question.js';
import { sampleDoc, CID } from './helpers/recalled-question-sample.js';
import { splitOptions, stemOnly, toDocument } from '../ops/questions/build-recalled-batch.js';
import { questionMarkup } from '../web/recalled-question-pilot.js';

test('ADR-199: a valid recalled question passes and is practice eligible', () => {
  assert.equal(validateRecalledQuestion(sampleDoc()).practiceEligible, true);
});

test('ADR-199: disputed, incomplete, held and keyless questions stay out of practice', () => {
  const base = sampleDoc();
  assert.equal(practiceEligible({ ...base, enrichment: { ...base.enrichment, keyCheck: 'disagrees' } }), false);
  assert.equal(practiceEligible({ ...base, completeness: 'incomplete' }), false);
  assert.equal(practiceEligible({ ...base, completeness: 'recovered_held' }), false);
  assert.equal(practiceEligible({ ...base, answerKey: null }), false);
  assert.equal(practiceEligible({ ...base, completeness: 'recovered' }), true);
});

test('ADR-199: invalid documents are refused with the failing field', () => {
  const bad = (over, field) => assert.throws(() => validateRecalledQuestion(sampleDoc(over)), (e) => e instanceof RecalledQuestionError && e.field === field);
  bad({ label: 'INI-CET 2021' }, 'label');
  bad({ answerKey: 'c' }, 'answerKey');
  bad({ questionImages: ['../secret.png'] }, 'questionImages');
  bad({ provenance: 'Ed 8' }, 'keys');
  bad({ concepts: [{ conceptId: 'x', role: 'primary', fit: 'exact', testedPoint: null }] }, 'concepts');
  const e = sampleDoc().enrichment;
  bad({ enrichment: { ...e, method: 'verified' } }, 'enrichment.method');
  bad({ enrichment: { ...e, distractors: [{ option: 'a', whyWrong: 'x', misconceptionId: null, newMisconception: null }] } }, 'enrichment.distractors');
});

test('ADR-199: builder splits options, strips repeated options from the stem and maps links', () => {
  const options = splitOptions(['a) One', 'b) Two']);
  assert.deepEqual(options, [{ id: 'a', text: 'One' }, { id: 'b', text: 'Two' }]);
  assert.equal(stemOnly('Which is it? a) One b) Two', options), 'Which is it?');
  const doc = toDocument({ id: 'UPYQ-0db47f8e837f066032d5', subject: 'Anaesthesia', label: 'Recalled · AIIMS PG 2017', recalled_in: [{ exam: 'AIIMS PG', years: ['2017'] }], question_text: 'Q? a) One b) Two', options: ['a) One', 'b) Two'], answer_key: 'b', explanation: null, question_images: [], explanation_images: [], completeness: 'complete' },
    { primary_id: CID, fit: 'contains', secondary_ids: '', tested_point: 'x' }, null);
  assert.equal(validateRecalledQuestion(doc).practiceEligible, true);
  assert.equal(doc.concepts[0].role, 'primary');
});

test('ADR-199: question view shows recall note and teaching notes but never draft wording', () => {
  const q = { ...validateRecalledQuestion(sampleDoc({ questionImages: [] })), concepts: [{ conceptId: CID, role: 'primary', fit: 'exact', label: 'Burns' }], askedWithConcept: 2 };
  const before = questionMarkup(q, { confidence: null, choice: null });
  assert.match(before, /How sure are you\?/);
  assert.match(before, /disabled/);
  const after = questionMarkup(q, { confidence: 'sure', choice: 'b' });
  assert.match(after, /Not quite/);
  assert.match(after, /Answer key not verified/);
  assert.match(after, /Why b is wrong:<\/strong> Not two\./);
  assert.match(after, /asked 2× in this set/);
  // ADR-229: right and wrong options carry a word and mark, not colour alone.
  assert.match(after, /class="rq-option rq-right"[^>]*>.*?<span class="rq-mark">✓ Correct answer<\/span><\/button>/);
  assert.match(after, /class="rq-option rq-wrong"[^>]*>.*?<span class="rq-mark">✗ Your answer<\/span><\/button>/);
  assert.doesNotMatch(before, /rq-mark/);
  assert.doesNotMatch(after.replace(/<[^>]+>/g, ' '), /\bAI\b|draft|verified by|reviewed/i);
});
