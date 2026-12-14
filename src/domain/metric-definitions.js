// ADR-235: one definition for every number a chart shows to learners or Admin.
// Views take a number's label, window and minimum from here (metric(id).label), so Home,
// Account and Admin cannot drift apart. Pure data; no UI, database or provider code.
// A test fails if a view asks for an id that is not defined here.

const define = (rows) => Object.freeze(Object.fromEntries(rows.map((row) => [row.id, Object.freeze(row)])));

export const METRICS = define([
  {
    id: 'calibration.share-right',
    label: 'Share right',
    counts: 'First tries at questions whose answer key is confirmed, grouped by the confidence chosen before answering',
    window: 'Every recorded answer',
    minN: 10,
    minTotal: 50,
    source: '/answer-confidence/calibration',
    belowMinimum: 'Not shown yet, because fewer than 10 answers',
    unit: '%'
  },
  {
    id: 'calibration.likely-range',
    label: 'Likely range',
    counts: 'The 95% Wilson score range the true share right probably falls in (ADR-223)',
    window: 'Every recorded answer',
    minN: 10,
    minTotal: 50,
    source: '/answer-confidence/calibration',
    belowMinimum: 'Not shown yet, because fewer than 10 answers',
    unit: '%'
  },
  {
    id: 'calibration.answers',
    label: 'Answers',
    counts: 'First tries with a confidence choice, on questions whose answer key is confirmed',
    window: 'Every recorded answer',
    minN: 0,
    minTotal: 50,
    source: '/answer-confidence/calibration',
    belowMinimum: '',
    unit: 'count'
  },
  // ADR-236: the Home strip and the learner charts.
  {
    id: 'revision.due-now',
    label: 'Due reviews',
    counts: 'Your reviews of published questions that are due now, overdue included',
    window: 'Now',
    minN: 0,
    minTotal: 0,
    source: '/revision/due',
    belowMinimum: '',
    unit: 'count'
  },
  {
    id: 'revision.new-to-you',
    label: 'New to you',
    counts: 'Published questions you have not answered yet',
    window: 'Now',
    minN: 0,
    minTotal: 0,
    source: '/revision/due',
    belowMinimum: '',
    unit: 'count'
  },
  {
    id: 'catalog.reviewed-questions',
    label: 'Reviewed questions',
    counts: 'Published questions that passed the medical, references and rights reviews',
    window: 'Now',
    minN: 0,
    minTotal: 0,
    source: '/questions',
    belowMinimum: '',
    unit: 'count'
  },
  {
    id: 'revision.coming-up',
    label: 'Reviews coming up',
    counts: 'Your reviews of published questions due on each day, in India time, today first; reviews already due count in today',
    window: 'The next 14 days',
    minN: 1,
    minTotal: 1,
    source: '/revision/forecast',
    belowMinimum: 'No reviews are scheduled in the next 14 days',
    unit: 'count'
  },
  {
    id: 'exam.right',
    label: '✓ Right',
    counts: 'Questions in this exam answered right',
    window: 'This completed exam',
    minN: 1,
    minTotal: 1,
    source: '/exam-simulator/runs/{runId}/autopsy',
    belowMinimum: 'This exam had no questions to show',
    unit: 'count'
  },
  {
    id: 'exam.wrong',
    label: '✗ Wrong',
    counts: 'Questions in this exam answered wrong',
    window: 'This completed exam',
    minN: 1,
    minTotal: 1,
    source: '/exam-simulator/runs/{runId}/autopsy',
    belowMinimum: 'This exam had no questions to show',
    unit: 'count'
  },
  {
    id: 'exam.unanswered',
    label: 'Unanswered',
    counts: 'Questions in this exam left without an answer when the section closed',
    window: 'This completed exam',
    minN: 1,
    minTotal: 1,
    source: '/exam-simulator/runs/{runId}/autopsy',
    belowMinimum: 'This exam had no questions to show',
    unit: 'count'
  },
  {
    id: 'exam.score',
    label: 'Score',
    counts: 'Marks for this exam under its marking scheme',
    window: 'This completed exam',
    minN: 0,
    minTotal: 0,
    source: '/exam-simulator/runs/{runId}/autopsy',
    belowMinimum: '',
    unit: 'marks'
  }
]);

export function metric(id) {
  const found = METRICS[id];
  if (!found) throw new Error('unknown metric ' + id);
  return found;
}
