// ADR-255: possibly the same question; difficulty bands from first answers. Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { similarQuestions, difficultyBand, DIFFICULTY_MIN_LEARNERS } from '../src/domain/recalled-similarity.js';
import { validateRecalledQuestion } from '../src/domain/recalled-question.js';
import { sampleDoc } from './helpers/recalled-question-sample.js';

test('ADR-255: near-identical stems in one subject are paired; other subjects and different questions are not', () => {
  const items = [
    { id: 'A', subject: 'Anaesthesia', stem: 'Which inhalational agent is preferred for induction in children with a difficult airway?', options: ['Sevoflurane', 'Desflurane'] },
    { id: 'B', subject: 'Anaesthesia', stem: 'Which inhalational agent is preferred for induction in children with difficult airway', options: ['Sevoflurane', 'Isoflurane'] },
    { id: 'C', subject: 'Anaesthesia', stem: 'Maximum safe dose of lignocaine with adrenaline for infiltration block', options: ['7 mg/kg'] },
    { id: 'D', subject: 'Pharmacology', stem: 'Which inhalational agent is preferred for induction in children with a difficult airway?', options: ['Sevoflurane'] },
  ];
  const pairs = similarQuestions(items);
  assert.deepEqual(pairs.map((p) => [p.a, p.b]), [['A', 'B']]);
  assert.equal(pairs[0].stemSimilarity, 1);
  assert.ok(pairs[0].optionSimilarity < 1);
  assert.deepEqual(similarQuestions([{ id: 'X', subject: 's', stem: 'a b' }, { id: 'Y', subject: 's', stem: 'a b' }]), [], 'stems too short to judge are skipped');
});

test('ADR-255: difficulty needs enough learners and uses first-answer percentages', () => {
  assert.equal(DIFFICULTY_MIN_LEARNERS, 20);
  assert.equal(difficultyBand(19, 19), 'not_enough');
  assert.equal(difficultyBand(15, 20), 'easy');
  assert.equal(difficultyBand(8, 20), 'medium');
  assert.equal(difficultyBand(7, 20), 'hard');
});

test('ADR-255: optional source book and chapter at intake', () => {
  assert.equal(validateRecalledQuestion({ ...sampleDoc(), sourceRef: { book: "Miller's Anesthesia", chapter: 'Inhaled anaesthetics' } }).sourceRef.book, "Miller's Anesthesia");
  assert.equal(validateRecalledQuestion({ ...sampleDoc(), sourceRef: null }).sourceRef, null);
  assert.throws(() => validateRecalledQuestion({ ...sampleDoc(), sourceRef: { chapter: 'x' } }));
  assert.throws(() => validateRecalledQuestion({ ...sampleDoc(), sourceRef: { book: 'B', page: 4 } }));
});
