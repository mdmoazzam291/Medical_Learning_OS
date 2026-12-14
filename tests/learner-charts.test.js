// ADR-236: learner charts. Exam by section, reviews coming up and the Home strip. Specs are built
// from route-shaped synthetic fixtures (a 3-section exam and a 14-day forecast) at five data sizes
// and three widths; the views are checked for placement, wording and the CSP rules of ADR-235.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { examSectionsSpec, reviewForecastSpec } from '../src/domain/chart-specs.js';
import { reviewForecast } from '../src/domain/review-forecast.js';
import { metric } from '../src/domain/metric-definitions.js';
import { renderChartSvg } from '../web/charts.js';
import { examSectionsChart, forecastHomeChart, forecastStudyPanel, homeSnapshotMetrics } from '../web/learner-charts-view.js';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const NOW = new Date('2026-12-14T06:00:00.000Z');
const WIDTHS = [320, 390, 1440];

function autopsy(questions) {
  const sections = ['Anatomy', 'Physiology', 'Pathology'].map((label, s) => {
    const total = Math.floor(questions / 3) + (s < questions % 3 ? 1 : 0);
    const correct = Math.floor(total * [0.6, 0.45, 0.7][s]);
    const incorrect = Math.floor((total - correct) * 0.7);
    return { sectionId: 's' + s, label, correct, incorrect, unanswered: total - correct - incorrect, score: correct * 4 - incorrect };
  });
  return { sections };
}

function forecast(reviews) {
  const dues = [];
  for (let i = 0; i < reviews; i++) dues.push(new Date(NOW.getTime() + ((i * 7) % 14) * 86400000 + 60000).toISOString());
  return reviewForecast(dues, { now: NOW });
}

const SIZES = { zero: 0, one: 1, below: 2, minimum: 3, large: 1400 };

function geometry(svg, width, label) {
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/, label);
  assert.doesNotMatch(svg, /\sstyle=/, label + ': no style attributes');
  const [, vw, vh] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  assert.equal(Number(vw), width);
  for (const m of svg.matchAll(/\s(x|x1|x2|cx)="(-?[\d.]+)"/g)) assert.ok(Number(m[2]) >= -1 && Number(m[2]) <= width + 1, `${label}: ${m[1]}=${m[2]}`);
  for (const m of svg.matchAll(/\s(y|y1|y2|cy)="(-?[\d.]+)"/g)) assert.ok(Number(m[2]) >= -1 && Number(m[2]) <= Number(vh) + 1, `${label}: ${m[1]}=${m[2]}`);
  const hits = [...svg.matchAll(/<rect class="chart-hit" x="[\d.-]+" y="[\d.-]+" width="([\d.]+)" height="([\d.]+)"\/>/g)];
  for (const h of hits) assert.ok(Number(h[2]) >= 24, `${label}: hit height ${h[2]}`);
  return hits;
}

test('ADR-236 exam by section: one stacked bar per section, in exam order, at every size and width', () => {
  for (const [size, n] of Object.entries(SIZES)) {
    const spec = examSectionsSpec(autopsy(n));
    assert.ok(spec, size);
    assert.equal(spec.form, 'stackedBar');
    assert.deepEqual(spec.series.map((s) => s.label), ['✓ Right', '✗ Wrong', 'Unanswered']);
    assert.equal(spec.enoughData, n > 0, size);
    if (!spec.enoughData) { assert.equal(spec.notEnough, 'This exam had no questions to show.'); continue; }
    assert.deepEqual(spec.rows.map((r) => r.label), ['Anatomy', 'Physiology', 'Pathology'].slice(0, Math.min(3, n)));
    for (const width of WIDTHS) {
      const hits = geometry(renderChartSvg(spec, { width, uid: 'exam' }), width, `exam ${size} ${width}`);
      assert.equal(hits.length, spec.rows.length);
      for (const h of hits) assert.ok(Number(h[1]) >= 24, `exam ${size} ${width}: hit width ${h[1]}`);
    }
  }
});

test('ADR-236 exam by section: finding names the section with the most wrong answers', () => {
  const spec = examSectionsSpec(autopsy(60));
  assert.match(spec.finding, /^Most wrong answers were in Physiology: \d+ of its 20 questions\.$/);
  assert.equal(examSectionsSpec({ sections: [{ sectionId: 'a', label: 'A', correct: 5, incorrect: 0, unanswered: 0, score: 20 }] }).finding, 'In A: 5 right, 0 wrong and 0 unanswered, of 5 questions.');
  assert.equal(examSectionsSpec({ sections: [{ sectionId: 'a', label: 'A', correct: 5, incorrect: 0, unanswered: 0, score: 20 }, { sectionId: 'b', label: 'B', correct: 2, incorrect: 0, unanswered: 0, score: 8 }] }).finding, 'Every question in this exam was answered right.');
  assert.equal(examSectionsSpec({ sections: [{ sectionId: 'a', label: 'A', correct: 1.5, incorrect: 0, unanswered: 0, score: 0 }] }), null, 'bad counts draw nothing');
});

test('ADR-236 exam view: chart without its own numbers, the page table keeps the score', () => {
  const html = examSectionsChart(autopsy(60));
  assert.match(html, /^<div class="learner-chart" data-learner-chart="exam-sections"><figure class="chart chart-stackedBar"/);
  assert.doesNotMatch(html, /Show numbers/);
  assert.equal(examSectionsChart(autopsy(0)), '');
  assert.equal(examSectionsChart(null), '');
  const exam = read('web/exam.js');
  assert.ok(exam.indexOf('examSectionsChart(autopsy)') < exam.indexOf('<th>Section</th><th>Right</th><th>Wrong</th><th>Unanswered</th><th>Score</th>'), 'chart sits above the table');
  assert.match(exam, /if \(state\.run\?\.status === 'completed'\) mountCharts\(root\);/);
});

test('ADR-236 reviews coming up: 14 columns, today first with its count, no goal line', () => {
  for (const [size, n] of Object.entries(SIZES)) {
    const spec = reviewForecastSpec(forecast(n));
    assert.ok(spec, size);
    assert.equal(spec.form, 'columns');
    assert.equal(spec.rows.length, 14);
    assert.equal(spec.rows[0].label, 'Today');
    assert.equal(spec.rows[0].direct, true);
    assert.ok(spec.rows.slice(1).every((r) => !r.direct));
    assert.equal(spec.enoughData, n > 0, size);
    assert.equal(spec.rows.reduce((t, r) => t + r.value, 0), n);
    if (!spec.enoughData) { assert.equal(spec.notEnough, 'No reviews are scheduled in the next 14 days.'); continue; }
    for (const width of WIDTHS) {
      const svg = renderChartSvg(spec, { width, uid: 'forecast' });
      const hits = geometry(svg, width, `forecast ${size} ${width}`);
      assert.equal(hits.length, 14);
      assert.match(svg, new RegExp(`<text class="chart-value"[^>]*>${spec.rows[0].value.toLocaleString('en-IN')}</text>`), 'today carries its count');
      assert.doesNotMatch(svg, /goal|target/i);
    }
  }
  assert.equal(reviewForecastSpec({ contractId: 'other', days: [] }), null);
});

test('ADR-236 reviews coming up: Study always (once loaded), Home only when a review is coming up', () => {
  assert.equal(forecastHomeChart(forecast(0)), '');
  assert.equal(forecastHomeChart(null), '');
  assert.match(forecastHomeChart(forecast(5)), /^<div class="learner-chart forecast-home" data-forecast="home"><figure class="chart chart-columns"/);
  assert.match(forecastHomeChart(forecast(5)), /Days are counted in India time\./);
  assert.equal(forecastStudyPanel(null), '', 'a failed forecast hides the panel and nothing else');
  const empty = forecastStudyPanel(forecast(0));
  assert.match(empty, /<h2 id="forecast-title">Reviews coming up<\/h2><p>No reviews are scheduled in the next 14 days\.<\/p>/);
  assert.doesNotMatch(empty, /<figure/);
  assert.match(forecastStudyPanel(forecast(5)), /data-forecast="study" aria-label="Reviews coming up"><figure class="chart chart-columns"/);
  const study = read('web/medical.js');
  assert.match(study, /forecastStudyPanel\(state\.forecast\)/);
  assert.match(study, /cloud\.forecast\(14\)/);
});

test('ADR-236 Home strip: due reviews, new to you, reviewed questions; no saved-attempts line', () => {
  const html = homeSnapshotMetrics({ due: 3, unseen: 12, reviewed: 40 });
  assert.equal(html, '<div class="metrics"><div><strong>3</strong><span>Due reviews</span></div><div><strong>12</strong><span>New to you</span></div><div><strong>40</strong><span>Reviewed questions</span></div></div>');
  assert.match(homeSnapshotMetrics({}), /<strong>—<\/strong><span>New to you<\/span>/);
  for (const id of ['revision.due-now', 'revision.new-to-you', 'catalog.reviewed-questions']) assert.ok(metric(id).label);
  const app = read('web/app.js');
  assert.doesNotMatch(app, /Saved attempts/);
  assert.doesNotMatch(app, /Saved attempts show how much you have practised/);
  assert.match(app, /homeSnapshotMetrics\(/);
  assert.match(app, /forecastHomeChart\(state\.forecast\)/);
});

test('ADR-236 nothing here shows mastery, readiness, rank, streaks or time on the app', () => {
  const sources = ['web/learner-charts-view.js', 'src/domain/review-forecast.js'].map(read).join('\n');
  assert.doesNotMatch(sources, /mastery|readiness|percentile|predicted rank|streak|time on app/i);
});
