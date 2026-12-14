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
  },
  // ADR-239: Admin learning evidence, sign-ups and content by subject.
  {
    id: 'calibration.pooled-share-right',
    label: 'Share right, all learners',
    counts: 'ADR-223 run for each learner; learners with at least 50 counted answers add their answers at each confidence level. Admin and erased accounts are left out',
    window: 'Every recorded answer',
    minN: 10,
    minTotal: 3,
    source: '/owner-api/learner-calibration',
    belowMinimum: 'Not enough learners yet',
    unit: '%'
  },
  {
    id: 'journey.accounts',
    label: 'Learner accounts',
    counts: 'Sign-in accounts that are not Admin accounts',
    window: 'All time',
    minN: 0,
    minTotal: 1,
    source: '/owner-api/learner-funnel',
    belowMinimum: 'No learner accounts yet',
    unit: 'count'
  },
  {
    id: 'journey.studied-once',
    label: 'Answered a question',
    counts: 'Learners with at least one saved answer; share of learner accounts',
    window: 'All time',
    minN: 20,
    minTotal: 1,
    source: '/owner-api/learner-funnel',
    belowMinimum: '',
    unit: 'count'
  },
  {
    id: 'journey.two-days',
    label: 'Studied on 2+ days',
    counts: 'Learners who answered on two or more days, India time; share of those who answered a question',
    window: 'All time',
    minN: 20,
    minTotal: 1,
    source: '/owner-api/learner-funnel',
    belowMinimum: '',
    unit: 'count'
  },
  {
    id: 'journey.back-after-7-days',
    label: 'Back 7+ days later',
    counts: 'Learners who answered again 7 or more days after their first day; share of learners whose first day was 7 or more days ago',
    window: 'All time',
    minN: 20,
    minTotal: 1,
    source: '/owner-api/learner-funnel',
    belowMinimum: '',
    unit: 'count'
  },
  {
    id: 'signups.weekly',
    label: 'Sign-ups per week',
    counts: 'New learner accounts each week, weeks starting Monday in India time; Admin accounts left out',
    window: 'The last 12 weeks',
    minN: 0,
    minTotal: 1,
    source: '/owner-api/learner-funnel',
    belowMinimum: 'No sign-ups in the last 12 weeks',
    unit: 'count'
  },
  {
    id: 'content.published',
    label: 'Published',
    counts: 'Questions whose latest published version has its main concept in this subject; a question counts in every subject of its main concept',
    window: 'Now',
    minN: 0,
    minTotal: 1,
    source: '/owner-api/content-coverage',
    belowMinimum: 'No questions in the inventory yet',
    unit: 'count'
  },
  {
    id: 'content.not-yet-published',
    label: 'Not yet published',
    counts: 'Question drafts and revisions waiting for review, plus staged import entries, by the subject of their concepts',
    window: 'Now',
    minN: 0,
    minTotal: 1,
    source: '/owner-api/content-coverage',
    belowMinimum: 'No questions in the inventory yet',
    unit: 'count'
  }
]);

export function metric(id) {
  const found = METRICS[id];
  if (!found) throw new Error('unknown metric ' + id);
  return found;
}
