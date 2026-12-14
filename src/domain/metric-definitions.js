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
  }
]);

export function metric(id) {
  const found = METRICS[id];
  if (!found) throw new Error('unknown metric ' + id);
  return found;
}
