import { RECALLED_QUESTION_FORMAT } from '../../src/domain/recalled-question.js';

// ADR-199: synthetic recalled question for tests (no real question content).
export const CID = 'C-0fc516cf-7806-4d29-aa2a-f4919bb402e7';
export const sampleDoc = (over = {}) => ({
  format: RECALLED_QUESTION_FORMAT, id: 'UPYQ-0db47f8e837f066032d5', subject: 'Anaesthesia', label: 'Recalled · INI-CET 2021',
  recalledIn: [{ exam: 'INI-CET', years: ['2021'] }], stem: 'Synthetic stem for a test?', options: [{ id: 'a', text: 'One' }, { id: 'b', text: 'Two' }],
  answerKey: 'a', explanation: 'Synthetic explanation.', questionImages: ['assets/IMG-826b23d39e5683e8eac5.jpeg'], explanationImages: [],
  completeness: 'complete', holdReason: null, concepts: [{ conceptId: CID, role: 'primary', fit: 'exact', testedPoint: 'Synthetic point' }],
  enrichment: { method: 'ai_draft', keyCheck: 'agrees', keyCheckReason: null, guidelineDependent: false, guidelineTopic: null, keyPoint: 'Remember one.', whyCorrect: 'Because.', taskType: 'recall', distractors: [{ option: 'b', whyWrong: 'Not two.', misconceptionId: null, newMisconception: null }] },
  ...over,
});

