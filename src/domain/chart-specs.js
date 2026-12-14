// ADR-235: numbers are computed once and drawn twice. Pure functions here turn a route's data
// into a chart spec (rows, labels, a one-sentence finding and the table); web/charts.js draws
// the SVG and the table from the same spec, so the two cannot disagree. A spec uses what the
// route already computed: calibration's percent and likely range come from ADR-223's code and
// are never recomputed here.
import { CALIBRATION_CONTRACT, POOLED_CALIBRATION_CONTRACT, calibrationProgressSentence } from './answer-calibration.js';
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

// ---- ADR-239: Admin learning evidence, sign-ups and content by subject --------------------------

// Pooled calibration (owner-api /learner-calibration) → dotRange, the same form and axis as a
// learner's own card. Below 3 contributing learners the route sends no level numbers, so the
// chart says "Not enough learners yet" and never draws a zero.
export function pooledCalibrationSpec(pooled) {
  if (!pooled || pooled.contractId !== POOLED_CALIBRATION_CONTRACT || !Array.isArray(pooled.levels)) return null;
  const share = metric('calibration.pooled-share-right');
  const range = metric('calibration.likely-range');
  const answers = metric('calibration.answers');
  const rows = pooled.enoughLearners !== true ? [] : pooled.levels.filter((level) => level && level.shown === true && percentRow(level)).map((level) => ({
    id: String(level.confidence), label: String(level.label), value: level.percent, low: level.likelyLow, high: level.likelyHigh, n: level.answers,
    readout: `${level.percent}% right (likely ${level.likelyLow}–${level.likelyHigh}%), ${level.label}, ${plural(level.answers, 'answer', 'answers')}`
  }));
  const enoughData = rows.length > 0;
  const learners = count(pooled.learners) ?? 0;
  const notEnough = pooled.enoughLearners !== true
    ? `${share.belowMinimum}: ${plural(learners, 'learner has', 'learners have')} 50 or more counted answers, and ${share.minTotal} are needed.`
    : `${metric('calibration.share-right').belowMinimum} at any confidence level.`;
  const finding = !enoughData ? '' : rows.length === 1
    ? `Across ${plural(learners, 'learner', 'learners')}, answers chosen as ${rows[0].label} were right ${rows[0].value}% of the time.`
    : `Across ${plural(learners, 'learner', 'learners')}, ${rows[0].label} answers were right ${rows[0].value}% of the time and ${rows[rows.length - 1].label} answers ${rows[rows.length - 1].value}%.`;
  return {
    id: 'pooled-calibration', form: 'dotRange', title: share.label + ' at each confidence level',
    finding, enoughData, moreNeeded: 0, notEnough: enoughData ? '' : notEnough,
    axis: { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], unit: '%' },
    series: [{ id: 'share', label: share.label, tone: '1' }],
    rows,
    table: {
      columns: [{ label: 'Confidence' }, { label: 'Right', numeric: true }, { label: answers.label, numeric: true }, { label: 'Share right', numeric: true }, { label: range.label, numeric: true }],
      rows: rows.map((row) => {
        const level = pooled.levels.find((l) => String(l.confidence) === row.id);
        return [row.label, String(level.correct), String(row.n), row.value + '%', row.low + '–' + row.high + '%'];
      })
    }
  };
}

// A share is shown only when its denominator reaches the metric's minimum (20).
const shareText = (part, whole, min) => (count(part) !== null && count(whole) !== null && whole >= min && whole > 0 ? Math.round((part / whole) * 100) + '%' : '');

// Learner funnel (owner-api /learner-funnel) → funnel: accounts → answered a question → studied on
// two or more days → back 7+ days later. Steps 2 and 3 are shares of the step before; step 4 is a
// share of the learners who started 7 or more days ago, and its table row and readout say so.
export function journeySpec(funnel) {
  if (!funnel || funnel.contractId !== 'owner-learner-funnel-v1') return null;
  const keys = ['accounts', 'studiedOnce', 'studiedOnTwoOrMoreDays', 'studiedAgain7DaysAfterFirst', 'eligibleFor7DayReturn'];
  if (keys.some((k) => count(funnel[k]) === null)) return null;
  const accounts = metric('journey.accounts');
  const once = metric('journey.studied-once');
  const twoDays = metric('journey.two-days');
  const back = metric('journey.back-after-7-days');
  const min = once.minN;
  const eligible = funnel.eligibleFor7DayReturn;
  const steps = [
    { id: 'accounts', m: accounts, value: funnel.accounts, share: '', of: '' },
    { id: 'studied-once', m: once, value: funnel.studiedOnce, share: shareText(funnel.studiedOnce, funnel.accounts, min), of: 'of learner accounts' },
    { id: 'two-days', m: twoDays, value: funnel.studiedOnTwoOrMoreDays, share: shareText(funnel.studiedOnTwoOrMoreDays, funnel.studiedOnce, min), of: 'of those who answered a question' },
    { id: 'back-after-7-days', m: back, value: funnel.studiedAgain7DaysAfterFirst, share: shareText(funnel.studiedAgain7DaysAfterFirst, eligible, min), of: `of the ${plural(eligible, 'learner', 'learners')} who started 7+ days ago` }
  ];
  const rows = steps.map((s) => ({
    id: s.id, label: s.m.label, value: s.value, n: s.value, share: s.share,
    readout: `${s.m.label}: ${s.value}${s.share ? ` (${s.share} ${s.of})` : s.of ? `, ${s.of}` : ''}`
  }));
  const enoughData = funnel.accounts >= accounts.minTotal;
  const finding = !enoughData ? '' : `${plural(funnel.accounts, 'learner account', 'learner accounts')}; ${funnel.studiedOnce} answered a question and ${funnel.studiedAgain7DaysAfterFirst} came back 7 or more days after their first day.`;
  return {
    id: 'learner-journey', form: 'funnel', title: 'Learner journey', finding, enoughData, moreNeeded: 0,
    notEnough: enoughData ? '' : accounts.belowMinimum + '.',
    series: [{ id: 'learners', label: 'Learners', tone: '1' }],
    rows,
    eligibleFor7DayReturn: eligible,
    table: {
      columns: [{ label: 'Step' }, { label: 'Learners', numeric: true }, { label: 'Share', numeric: true }, { label: 'Share of' }],
      rows: steps.map((s) => [s.m.label, String(s.value), s.share || (s.of ? `Shown from ${min}` : ''), s.of])
    }
  };
}

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (n) => { const d = new Date(n * 86400000); return `${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`; };
const dayNo = (date) => Math.round(Date.parse(date + 'T00:00:00Z') / 86400000);

// Weekly sign-ups (the funnel's weeklySignups, weeks starting Monday in India time; weeks with no
// sign-up are missing from the route) → columns, one per week, the current week last and labelled.
export function signupsSpec(funnel) {
  if (!funnel || funnel.contractId !== 'owner-learner-funnel-v1' || !Array.isArray(funnel.weeklySignups)) return null;
  const weeks = funnel.weeklySignups;
  if (weeks.some((w) => !DATE.test(String(w?.weekStart)) || count(Number(w?.signups)) === null)) return null;
  const m = metric('signups.weekly');
  const generated = Date.parse(funnel.generatedAt);
  const today = Number.isFinite(generated) ? Math.floor((generated + 330 * 60000) / 86400000) : null;
  // 1970-01-01 was a Thursday: day number + 3 mod 7 is 0 on Mondays.
  const thisWeek = today === null ? null : today - ((today + 3) % 7);
  const known = new Map(weeks.map((w) => [dayNo(w.weekStart), Number(w.signups)]));
  const last = thisWeek ?? Math.max(...known.keys());
  if (!Number.isFinite(last)) return { id: 'weekly-signups', form: 'columns', title: m.label, finding: '', enoughData: false, moreNeeded: 0, notEnough: m.belowMinimum + '.', series: [], rows: [], table: { columns: [], rows: [] } };
  const first = Math.min(last - 77, ...known.keys());
  const rows = [];
  for (let w = first; w <= last; w += 7) {
    const v = known.get(w) ?? 0;
    rows.push({ id: new Date(w * 86400000).toISOString().slice(0, 10), label: shortDate(w), value: v, n: v, direct: w === last,
      readout: `${plural(v, 'sign-up', 'sign-ups')}, week starting ${shortDate(w)}${w === last ? ' (this week)' : ''}` });
  }
  const total = rows.reduce((s, r) => s + r.value, 0);
  const enoughData = total >= m.minTotal;
  const busiest = rows.reduce((best, r) => (r.value > best.value ? r : best), rows[0]);
  return {
    id: 'weekly-signups', form: 'columns', title: m.label,
    finding: enoughData ? `${plural(total, 'sign-up', 'sign-ups')} in ${plural(rows.length, 'week', 'weeks')}; the most in one week was ${busiest.value}, the week starting ${busiest.label}.` : '',
    enoughData, moreNeeded: 0, notEnough: enoughData ? '' : m.belowMinimum + '.',
    series: [{ id: 'signups', label: 'Sign-ups', tone: '1' }], rows, total,
    table: { columns: [{ label: 'Week starting' }, { label: 'Sign-ups', numeric: true }], rows: rows.map((r) => [r.label + (r.direct ? ' (this week)' : ''), String(r.value)]) }
  };
}

// Content by subject (content-coverage bySubject) → stackedBar, one bar per subject, published and
// not yet published (pending plus staged), largest first. Tones 1 and 2, never right/wrong colours.
export function subjectContentSpec(bySubject) {
  if (!Array.isArray(bySubject)) return null;
  const published = metric('content.published');
  const waiting = metric('content.not-yet-published');
  const rows = [];
  for (const s of bySubject) {
    const p = count(s?.published); const pend = count(s?.pending); const st = count(s?.staged);
    if (p === null || pend === null || st === null || typeof s.label !== 'string') return null;
    const notYet = pend + st;
    if (!p && !notYet) continue;
    rows.push({ id: String(s.subject), label: s.label, n: p + notYet, published: p, notYet, pending: pend, staged: st,
      segments: [{ series: 'published', value: p }, { series: 'not-yet', value: notYet }],
      readout: `${s.label}: ${p} published, ${notYet} not yet published (${pend} waiting for review, ${st} staged)` });
  }
  rows.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'en'));
  const enoughData = rows.length > 0;
  const totalPublished = rows.reduce((s, r) => s + r.published, 0);
  const totalWaiting = rows.reduce((s, r) => s + r.notYet, 0);
  return {
    id: 'content-by-subject', form: 'stackedBar', title: 'Questions by subject',
    finding: enoughData ? `${rows[0].label} has the most questions: ${rows[0].published} published and ${rows[0].notYet} not yet published.` : '',
    enoughData, moreNeeded: 0, notEnough: enoughData ? '' : published.belowMinimum + '.',
    series: [{ id: 'published', label: published.label, tone: '1' }, { id: 'not-yet', label: waiting.label, tone: '2' }],
    rows: rows.map(({ id, label, n, segments, readout }) => ({ id, label, n, segments, readout })),
    totals: { published: totalPublished, notYetPublished: totalWaiting },
    table: {
      columns: [{ label: 'Subject' }, { label: published.label, numeric: true }, { label: 'Waiting for review', numeric: true }, { label: 'Staged', numeric: true }],
      rows: rows.map((r) => [r.label, String(r.published), String(r.pending), String(r.staged)])
    }
  };
}
