// ADR-239: Observed learning evidence, System health sections, Today's line and the subject chart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pooledCalibration, answerCalibration, POOLED_CALIBRATION_CONTRACT } from '../src/domain/answer-calibration.js';
import { pooledCalibrationSpec, journeySpec, signupsSpec, subjectContentSpec } from '../src/domain/chart-specs.js';
import { subjectCounts } from '../src/domain/content-coverage.js';
import { metric } from '../src/domain/metric-definitions.js';
import { northStarMarkup, systemHealthMarkup, NOT_MEASURED } from '../web/admin-evidence-view.js';
import { northStarLine, overviewMarkup } from '../web/admin-today-view.js';
import { coverageMarkup } from '../web/content-coverage-view.js';

const FORBIDDEN = /mastery|readiness|\brank\b|percentile|streak|time on app/i;

function attempts(prefix, n, right, confidence = 'certain') {
  return Array.from({ length: n }, (_, i) => ({ attemptId: prefix + i, recordedAt: '2026-12-0' + (1 + (i % 9)) + 'T10:00:00Z', questionId: prefix + 'q' + i, correct: i < right, confidence, keyTrust: 'verified' }));
}
const ready = (prefix, n, right) => answerCalibration(attempts(prefix, n, right));
const funnel = (extra = {}) => ({ contractId: 'owner-learner-funnel-v1', generatedAt: '2026-12-14T06:00:00Z', accounts: 40, emailConfirmed: 30, studiedOnce: 30, studiedOnTwoOrMoreDays: 15, studiedAgain7DaysAfterFirst: 5, eligibleFor7DayReturn: 20, activeLearners7d: 9, activeLearners30d: 20, twoFactorEnabled: 2, signups7d: 3, signups30d: 10, weeklySignups: [], ...extra });

test('pooled calibration: no level numbers below 3 learners, sums answers from 3', () => {
  const two = pooledCalibration([ready('a', 50, 40), ready('b', 60, 30)]);
  assert.equal(two.contractId, POOLED_CALIBRATION_CONTRACT);
  assert.equal(two.learners, 2); assert.equal(two.enoughLearners, false); assert.deepEqual(two.levels, []);
  const spec2 = pooledCalibrationSpec(two);
  assert.equal(spec2.enoughData, false);
  assert.match(spec2.notEnough, /Not enough learners yet: 2 learners have 50 or more counted answers, and 3 are needed/);
  const three = pooledCalibration([ready('a', 50, 40), ready('b', 60, 30), ready('c', 90, 81), answerCalibration(attempts('d', 20, 10))]);
  assert.equal(three.learners, 3); assert.equal(three.answers, 200); assert.equal(three.largestLearnerShare, 45);
  assert.equal(three.learnersStillBuilding, 1);
  const spec = pooledCalibrationSpec(three);
  assert.equal(spec.enoughData, true); assert.equal(spec.rows.length, 1);
  assert.match(spec.finding, /^Across 3 learners, answers chosen as/);
  assert.equal(spec.table.rows[0][1], '151');
  assert.equal(pooledCalibrationSpec(null), null);
  assert.equal(pooledCalibrationSpec({ contractId: 'other', levels: [] }), null);
});

test('journey funnel: step 4 is a share of learners who started 7+ days ago, shares only from 20', () => {
  const spec = journeySpec(funnel());
  assert.deepEqual(spec.rows.map(r => r.value), [40, 30, 15, 5]);
  assert.deepEqual(spec.rows.map(r => r.share), ['', '75%', '50%', '25%']);
  assert.match(spec.rows[3].readout, /25% of the 20 learners who started 7\+ days ago/);
  const small = journeySpec(funnel({ accounts: 8, studiedOnce: 4, studiedOnTwoOrMoreDays: 2, studiedAgain7DaysAfterFirst: 1, eligibleFor7DayReturn: 2 }));
  assert.deepEqual(small.rows.map(r => r.share), ['', '', '', '']);
  assert.equal(small.table.rows[1][2], 'Shown from 20');
  assert.equal(journeySpec(funnel({ accounts: 0, studiedOnce: 0, studiedOnTwoOrMoreDays: 0, studiedAgain7DaysAfterFirst: 0, eligibleFor7DayReturn: 0 })).enoughData, false);
  assert.equal(journeySpec(funnel({ accounts: null })), null);
  assert.equal(journeySpec({}), null);
});

test('weekly sign-ups: missing weeks filled with zero, 12 weeks, this week last and marked', () => {
  // 14 Dec 2026 06:00Z is Monday 14 Dec in India time, so this week starts 14 Dec.
  const spec = signupsSpec(funnel({ weeklySignups: [{ weekStart: '2026-11-30', signups: 4 }, { weekStart: '2026-12-14', signups: 1 }] }));
  assert.equal(spec.rows.length, 12);
  assert.equal(spec.rows.at(-1).id, '2026-12-14'); assert.equal(spec.rows.at(-1).direct, true);
  assert.equal(spec.rows.at(-2).value, 0); assert.equal(spec.rows.at(-3).value, 4);
  assert.equal(spec.rows.filter(r => r.direct).length, 1);
  assert.equal(spec.total, 5);
  assert.match(spec.finding, /the most in one week was 4, the week starting 30 Nov/);
  const none = signupsSpec(funnel());
  assert.equal(none.enoughData, false); assert.match(none.notEnough, /No sign-ups in the last 12 weeks/);
  assert.equal(signupsSpec(funnel({ weeklySignups: [{ weekStart: 'bad', signups: 1 }] })), null);
});

test('subject counts and chart: distinct questions by main concept subject, largest first', () => {
  const concepts = [
    { conceptId: 'c1', classification: { subjects: ['anatomy'] } },
    { conceptId: 'c2', classification: { subjects: ['physiology'] } },
    { conceptId: 'c3', classification: { subjects: [] } }
  ];
  const q = (questionId, version, status, conceptId) => ({ questionId, questionVersionId: questionId + 'v' + version, version, status, conceptLinks: [{ conceptId, role: 'primary' }] });
  const questions = [q('q1', 1, 'published', 'c1'), q('q2', 1, 'published', 'c2'), q('q2', 2, 'in_review', 'c2'), q('q3', 1, 'draft', 'c2'), q('q4', 1, 'published', 'c3')];
  const candidates = [{ importId: 'i1', questionId: 'x1', conceptIds: ['c2'] }, { importId: 'i1', questionId: 'x1', conceptIds: ['c2'] }];
  const rows = subjectCounts(concepts, questions, candidates);
  assert.deepEqual(rows.map(r => [r.subject, r.label, r.published, r.pending, r.staged]), [
    ['anatomy', 'Anatomy', 1, 0, 0], ['physiology', 'Physiology', 1, 2, 1], ['unclassified', 'No subject', 1, 0, 0]
  ]);
  const spec = subjectContentSpec(rows);
  assert.equal(spec.rows[0].label, 'Physiology');
  assert.deepEqual(spec.rows[0].segments, [{ series: 'published', value: 1 }, { series: 'not-yet', value: 3 }]);
  assert.deepEqual(spec.series.map(s => s.tone), ['1', '2']);
  assert.equal(subjectContentSpec([{ subject: 'x', label: 'X', published: -1, pending: 0, staged: 0 }]), null);
  assert.equal(subjectContentSpec([]).enoughData, false);
  const html = coverageMarkup({ asOf: '2026-12-14T00:00:00Z', catalogVersion: 1, registryVersion: 'r', summary: {}, rows: [], bySubject: rows }, {});
  assert.match(html, /data-chart="content-by-subject"/);
  assert.match(html, /whatever the filters below/);
});

test('north star: pooled chart or "Not enough learners yet", three outcomes not measured, never a zero', () => {
  assert.equal(NOT_MEASURED.length, 3);
  const failed = northStarMarkup(null);
  assert.match(failed, /not evidence of zero answers/);
  assert.equal(failed.match(/Not measured yet/g).length, 3);
  const two = northStarMarkup(pooledCalibration([ready('a', 50, 40), ready('b', 60, 30)]));
  assert.match(two, /Not enough learners yet/);
  assert.doesNotMatch(two, /<figure/);
  assert.equal(two.match(/Not measured yet/g).length, 3);
  const three = northStarMarkup(pooledCalibration([ready('a', 50, 40), ready('b', 60, 30), ready('c', 90, 81)]));
  assert.match(three, /data-chart="pooled-calibration"/);
  assert.match(three, /3 learners with 50 or more counted answers · 200 counted answers · the largest learner gave 45% of them/);
  for (const html of [failed, two, three]) assert.doesNotMatch(html, FORBIDDEN);
});

test('System health: backups, free-tier use and deploys say "Not connected" and what they need', () => {
  const html = systemHealthMarkup({});
  for (const id of ['backups', 'usage', 'deploys']) assert.match(html, new RegExp('data-health-section="' + id + '"'));
  assert.equal(html.match(/Not connected/g).length, 3);
  assert.match(html, /read-only GitHub token/); assert.match(html, /read-only analytics token for the hosting account/); assert.match(html, /your go-ahead/);
  assert.doesNotMatch(html, /\b0\b/);
  const connected = systemHealthMarkup({ backups: { status: 'connected', rows: [{ label: 'Last database backup', value: '14 Dec 2026, 02:11', note: 'Restore check passed' }] } });
  assert.match(connected, /Last database backup/); assert.equal(connected.match(/Not connected/g).length, 2);
  const malformed = systemHealthMarkup({ backups: { status: 'connected', rows: [{ label: 'x' }] } });
  assert.equal(malformed.match(/Not connected/g).length, 3);
  assert.equal(systemHealthMarkup(null).match(/Not connected/g).length, 3);
});

test('Today north-star line links to Observed learning and stays honest', () => {
  assert.equal(northStarLine(undefined), '');
  assert.match(northStarLine(null), /Confidence and results: not available/);
  assert.match(northStarLine(pooledCalibration([ready('a', 50, 40)])), /not enough learners yet \(1 of 3\)/);
  const line = northStarLine(pooledCalibration([ready('a', 50, 40), ready('b', 60, 30), ready('c', 90, 81)]));
  assert.match(line, /href="\/web\/admin\.html#owner-learning"/);
  assert.match(line, /3 learners, 200 answers\. Retention, transfer and score gain: not measured yet\./);
  assert.match(overviewMarkup({}, null, { staged: null, queue: null, calibration: null }), /admin-north-star/);
  assert.doesNotMatch(overviewMarkup({}, null, { staged: null, queue: null }), /admin-north-star/);
});

test('new metrics are defined with their minimums', () => {
  assert.equal(metric('calibration.pooled-share-right').minTotal, 3);
  for (const id of ['journey.accounts', 'journey.studied-once', 'journey.two-days', 'journey.back-after-7-days', 'signups.weekly', 'content.published', 'content.not-yet-published']) {
    assert.equal(typeof metric(id).label, 'string', id);
    assert.doesNotMatch(metric(id).label, FORBIDDEN);
  }
  assert.equal(metric('journey.studied-once').minN, 20);
});
