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
