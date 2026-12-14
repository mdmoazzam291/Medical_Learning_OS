// ADR-235: numbers are computed once and drawn twice. Pure functions here turn a route's data
// into a chart spec (rows, labels, a one-sentence finding and the table); web/charts.js draws
// the SVG and the table from the same spec, so the two cannot disagree. A spec uses what the
// route already computed: calibration's percent and likely range come from ADR-223's code and
// are never recomputed here.
import { CALIBRATION_CONTRACT, calibrationProgressSentence } from './answer-calibration.js';
import { metric } from './metric-definitions.js';

export const CHART_FORMS = Object.freeze(['dotRange', 'stackedBar', 'columns', 'funnel']);
export const CHART_TONES = Object.freeze(['1', '2', 'right', 'wrong', 'unanswered']);

// Whole-number shares of `total` (default 100) that always sum to exactly `total`
// (largest-remainder method). An all-zero input gives all zeros.
export function largestRemainder(values, total = 100) {
  const list = (Array.isArray(values) ? values : []).map((v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0));
  const sum = list.reduce((a, b) => a + b, 0);
  if (!sum) return list.map(() => 0);
  const exact = list.map((v) => (v / sum) * total);
  const floors = exact.map(Math.floor);
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, r: v - Math.floor(v) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of order) { if (left <= 0) break; floors[i] += 1; left -= 1; }
  return floors;
}

const percentRow = (level) => Number.isInteger(level?.answers) && level.answers > 0
  && [level.percent, level.likelyLow, level.likelyHigh].every((v) => Number.isFinite(v) && v >= 0 && v <= 100);

function calibrationFinding(rows) {
  if (!rows.length) return '';
  const first = rows[0];
  const last = rows[rows.length - 1];
  if (rows.length === 1) return `When you chose ${first.label}, you were right ${first.value}% of the time.`;
  return `When you chose ${first.label}, you were right ${first.value}% of the time; when you chose ${last.label}, ${last.value}%.`;
}

// ADR-223 summary → dotRange spec: one row per confidence level that has enough answers, its share
// right as a dot and its 95% likely range as a line, on a 0–100% axis. Descriptive only.
export function calibrationSpec(summary) {
  if (!summary || summary.contractId !== CALIBRATION_CONTRACT || !Array.isArray(summary.levels)) return null;
  const share = metric('calibration.share-right');
  const range = metric('calibration.likely-range');
  const answers = metric('calibration.answers');
  const rows = summary.levels.filter((level) => level && level.shown === true && percentRow(level)).map((level) => ({
    id: String(level.confidence),
    label: String(level.label),
    value: level.percent,
    low: level.likelyLow,
    high: level.likelyHigh,
    n: level.answers,
    readout: `${level.percent}% right (likely ${level.likelyLow}–${level.likelyHigh}%), ${level.label}, ${level.answers} answers`
  }));
  const enoughData = summary.ready === true && rows.length > 0;
  const notEnough = summary.ready === true
    ? `${share.belowMinimum} at any confidence level.`
    : calibrationProgressSentence(summary);
  return {
    id: 'calibration',
    form: 'dotRange',
    title: share.label + ' at each confidence level',
    finding: enoughData ? calibrationFinding(rows) : '',
    enoughData,
    moreNeeded: Number.isInteger(summary.moreNeeded) ? summary.moreNeeded : 0,
    notEnough: enoughData ? '' : notEnough,
    axis: { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], unit: '%' },
    series: [{ id: 'share', label: share.label, tone: '1' }],
    rows,
    table: {
      columns: [
        { label: 'Confidence' },
        { label: 'Right', numeric: true },
        { label: answers.label, numeric: true },
        { label: share.label, numeric: true },
        { label: range.label, numeric: true }
      ],
      rows: rows.map((row, i) => {
        const level = summary.levels.find((l) => String(l.confidence) === row.id) || summary.levels[i];
        return [row.label, String(level.correct), String(row.n), row.value + '%', row.low + '–' + row.high + '%'];
      })
    }
  };
}

// ---- ADR-236: learner charts -----------------------------------------------------------------

const count = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

function examFinding(rows) {
  const wrong = rows.reduce((s, r) => s + r.wrong, 0);
  const unanswered = rows.reduce((s, r) => s + r.unanswered, 0);
  if (rows.length === 1) {
    const r = rows[0];
    return `In ${r.label}: ${r.right} right, ${r.wrong} wrong and ${r.unanswered} unanswered, of ${plural(r.n, 'question', 'questions')}.`;
  }
  if (!wrong && !unanswered) return 'Every question in this exam was answered right.';
  if (!wrong) return `No answer was wrong; ${plural(unanswered, 'question was', 'questions were')} left unanswered.`;
  // The section with the most wrong answers; a tie goes to the earlier section in exam order.
  const most = rows.reduce((best, r) => (r.wrong > best.wrong ? r : best), rows[0]);
  return `Most wrong answers were in ${most.label}: ${most.wrong} of its ${plural(most.n, 'question', 'questions')}.`;
}

// Exam autopsy → stackedBar spec: one bar per section in exam order, split into right, wrong and
// unanswered. Counts come straight from the autopsy; nothing is recomputed but the section total.
export function examSectionsSpec(autopsy) {
  if (!autopsy || !Array.isArray(autopsy.sections)) return null;
  const right = metric('exam.right');
  const wrong = metric('exam.wrong');
  const unanswered = metric('exam.unanswered');
  const score = metric('exam.score');
  const rows = [];
  for (const section of autopsy.sections) {
    const r = count(section?.correct);
    const w = count(section?.incorrect);
    const u = count(section?.unanswered);
    if (r === null || w === null || u === null) return null;
    const n = r + w + u;
    if (!n) continue;
    const label = String(section.label || section.sectionId || 'Section');
    rows.push({
      id: String(section.sectionId ?? label), label, right: r, wrong: w, unanswered: u, n, score: section.score,
      segments: [{ series: 'right', value: r }, { series: 'wrong', value: w }, { series: 'unanswered', value: u }],
      readout: `${label}: ${r} right, ${w} wrong, ${u} unanswered, of ${plural(n, 'question', 'questions')}`
    });
  }
  const enoughData = rows.length > 0;
  return {
    id: 'exam-sections',
    form: 'stackedBar',
    title: 'Right, wrong and unanswered by section',
    finding: enoughData ? examFinding(rows) : '',
    enoughData,
    moreNeeded: 0,
    notEnough: enoughData ? '' : right.belowMinimum + '.',
    series: [{ id: 'right', label: right.label, tone: 'right' }, { id: 'wrong', label: wrong.label, tone: 'wrong' }, { id: 'unanswered', label: unanswered.label, tone: 'unanswered' }],
    rows: rows.map(({ id, label, n, segments, readout }) => ({ id, label, n, segments, readout })),
    table: {
      columns: [{ label: 'Section' }, { label: 'Right', numeric: true }, { label: 'Wrong', numeric: true }, { label: unanswered.label, numeric: true }, { label: score.label, numeric: true }],
      rows: rows.map((r) => [r.label, String(r.right), String(r.wrong), String(r.unanswered), String(r.score ?? '')])
    }
  };
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

// "Mon 15 Dec" for a YYYY-MM-DD date, independent of the device's language and time zone.
export function dayName(date) {
  const m = DATE.exec(String(date));
  if (!m) return String(date);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// Forecast route → columns spec: one column per day, today first, today's count drawn on its
// column. No goal line and no target: the chart says how much is coming, not how much to do.
export function reviewForecastSpec(forecast) {
  if (!forecast || forecast.contractId !== 'revision-forecast-v1' || !Array.isArray(forecast.days) || !forecast.days.length) return null;
  if (forecast.days.some((d) => count(d?.reviews) === null || !DATE.test(String(d?.date)))) return null;
  const coming = metric('revision.coming-up');
  const days = forecast.days;
  const total = days.reduce((s, d) => s + d.reviews, 0);
  const rows = days.map((d, i) => {
    const name = i === 0 ? 'Today' : dayName(d.date);
    return {
      id: d.date,
      label: i === 0 ? 'Today' : String(Number(d.date.slice(8))),
      value: d.reviews,
      n: d.reviews,
      direct: i === 0,
      readout: `${plural(d.reviews, 'review', 'reviews')}, ${i === 0 ? 'today, ' + dayName(d.date) : name}`
    };
  });
  const enoughData = total >= coming.minTotal;
  const busiest = rows.reduce((best, r) => (r.value > best.value ? r : best), rows[0]);
  const window = days.length === 14 ? 'the next 14 days' : `the next ${plural(days.length, 'day', 'days')}`;
  const finding = !enoughData ? ''
    : `${plural(total, 'review is', 'reviews are')} due in ${window}; the most on one day is ${busiest.value}, ${busiest.id === rows[0].id ? 'today' : dayName(busiest.id)}.`;
  return {
    id: 'review-forecast',
    form: 'columns',
    title: coming.label,
    finding,
    enoughData,
    moreNeeded: 0,
    notEnough: enoughData ? '' : (days.length === 14 ? coming.belowMinimum : `No reviews are scheduled in ${window}`) + '.',
    series: [{ id: 'reviews', label: 'Reviews', tone: '1' }],
    rows,
    total,
    table: {
      columns: [{ label: 'Day' }, { label: 'Reviews', numeric: true }],
      rows: rows.map((r, i) => [i === 0 ? 'Today, ' + dayName(r.id) : dayName(r.id), String(r.value)])
    }
  };
}
