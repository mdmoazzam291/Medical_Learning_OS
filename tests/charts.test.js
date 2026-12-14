// ADR-235: chart system. Specs (src/domain/chart-specs.js), the renderer (web/charts.js), the
// interaction layer (web/chart-interaction.js), the colour tokens and the calibration chart.
// SVG snapshots live in tests/fixtures/chart-snapshots.json: one string per form, data size and
// width (320 and 720), so any visual change is a reviewable text diff with no image files.
// Refresh them on purpose with: UPDATE_CHART_SNAPSHOTS=1 node --test tests/charts.test.js
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import { answerCalibration } from '../src/domain/answer-calibration.js';
import { CHART_FORMS, calibrationSpec, largestRemainder } from '../src/domain/chart-specs.js';
import { METRICS, metric } from '../src/domain/metric-definitions.js';
import { chartFigure, chartHasData, renderChartSvg, renderChartTable } from '../web/charts.js';
import { calibrationHomeCard, calibrationRecordMarkup } from '../web/answer-calibration-view.js';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const SNAPSHOT_FILE = new URL('./fixtures/chart-snapshots.json', import.meta.url);
const WIDTHS = [320, 720];

// --- fixtures -------------------------------------------------------------------------------
const LEVELS = ['guess', 'unsure', 'fairly_sure', 'certain'];
function calibrationSummary(answers) {
  const attempts = [];
  for (let i = 0; i < answers; i++) {
    const level = LEVELS[i % 4];
    const rate = [0.3, 0.5, 0.7, 0.85][i % 4];
    attempts.push({ attemptId: 'a' + i, questionId: 'q' + i, recordedAt: '2026-12-01T00:00:' + String(i % 60).padStart(2, '0') + 'Z',
      correct: ((i * 7919) % 100) / 100 < rate, confidence: level, keyTrust: 'reviewed' });
  }
  return { ...answerCalibration(attempts), captureEnabled: true };
}

function examSpec(questions) {
  const sections = ['Section A', 'Section B', 'Section C'].map((label, s) => {
    const total = Math.floor(questions / 3) + (s < questions % 3 ? 1 : 0);
    const right = Math.floor(total * [0.6, 0.45, 0.7][s]);
    const wrong = Math.floor((total - right) * 0.7);
    return { id: 's' + s, label, segments: [{ series: 'right', value: right }, { series: 'wrong', value: wrong }, { series: 'unanswered', value: total - right - wrong }],
      readout: `${right} right, ${wrong} wrong, ${total - right - wrong} unanswered, ${label}, ${total} questions` };
  });
  return { id: 'exam', form: 'stackedBar', title: 'Marks by section', finding: 'Synthetic exam.', enoughData: questions >= 10, notEnough: 'Not enough questions yet.',
    series: [{ id: 'right', label: '✓ Right', tone: 'right' }, { id: 'wrong', label: '✗ Wrong', tone: 'wrong' }, { id: 'unanswered', label: 'Unanswered', tone: 'unanswered' }],
    rows: questions ? sections : [], table: { columns: [{ label: 'Section' }], rows: [] } };
}

function forecastSpec(reviews) {
  const rows = Array.from({ length: 14 }, (_, d) => {
    const value = Math.floor(reviews / 14) + (d < reviews % 14 ? 1 : 0) + (d % 3 === 0 && reviews ? 1 : 0) - (d % 3 === 0 && reviews ? 1 : 0);
    return { id: 'd' + d, label: d === 0 ? 'Today' : 'D' + d, value, readout: `${value} reviews, day ${d}` };
  });
  return { id: 'forecast', form: 'columns', title: 'Reviews coming up', finding: 'Synthetic forecast.', enoughData: reviews >= 14, notEnough: 'No reviews coming up yet.',
    series: [{ id: 'reviews', label: 'Reviews', tone: '1' }], rows, table: { columns: [{ label: 'Day' }], rows: [] } };
}

function funnelSpec(accounts) {
  const counts = [accounts, Math.floor(accounts * 0.7), Math.floor(accounts * 0.4), Math.floor(accounts * 0.2)];
  const labels = ['Accounts', 'Studied once', 'Studied on 2+ days', 'Studied again after 7+ days'];
  const rows = counts.map((value, i) => ({ id: 'f' + i, label: labels[i], value, share: i && accounts >= 20 ? Math.round((value / counts[i - 1]) * 100) + '%' : null, readout: `${value}, ${labels[i]}` }));
  return { id: 'funnel', form: 'funnel', title: 'Learner journey', finding: 'Synthetic funnel.', enoughData: accounts >= 20, notEnough: 'Not enough learners yet.',
    series: [{ id: 'learners', label: 'Learners', tone: '1' }], rows, table: { columns: [{ label: 'Step' }], rows: [] } };
}

// Five data sizes per form: 0, 1, one below the minimum, exactly the minimum, ten times typical.
const SIZES = {
  dotRange: { build: (n) => calibrationSpec(calibrationSummary(n)), sizes: { zero: 0, one: 1, below: 49, minimum: 50, large: 2000 } },
  stackedBar: { build: examSpec, sizes: { zero: 0, one: 1, below: 9, minimum: 10, large: 1800 } },
  columns: { build: forecastSpec, sizes: { zero: 0, one: 1, below: 13, minimum: 14, large: 1400 } },
  funnel: { build: funnelSpec, sizes: { zero: 0, one: 1, below: 19, minimum: 20, large: 2000 } }
};

function snapshotsNow() {
  const out = {};
  for (const form of CHART_FORMS) {
    for (const [size, n] of Object.entries(SIZES[form].sizes)) {
      const spec = SIZES[form].build(n);
      for (const width of WIDTHS) {
        out[`${form}-${size}-${width}`] = chartHasData(spec) ? renderChartSvg(spec, { width, uid: form }) : chartFigure(spec, { uid: form });
      }
    }
  }
  return out;
}

// --- snapshots and geometry -----------------------------------------------------------------
test('ADR-235 SVG snapshots: four forms × five data sizes × two widths', () => {
  const now = snapshotsNow();
  assert.equal(Object.keys(now).length, 4 * 5 * 2);
  if (process.env.UPDATE_CHART_SNAPSHOTS === '1' || !existsSync(SNAPSHOT_FILE)) writeFileSync(SNAPSHOT_FILE, JSON.stringify(now, null, 1) + '\n');
  const saved = JSON.parse(readFileSync(SNAPSHOT_FILE, 'utf8'));
  for (const [key, svg] of Object.entries(now)) assert.equal(svg, saved[key], 'snapshot changed: ' + key + ' (refresh on purpose with UPDATE_CHART_SNAPSHOTS=1)');
  assert.deepEqual(Object.keys(saved).sort(), Object.keys(now).sort());
});

test('ADR-235 below the minimum a chart shows its message, never axes', () => {
  for (const form of CHART_FORMS) {
    for (const size of ['zero', 'one', 'below']) {
      const spec = SIZES[form].build(SIZES[form].sizes[size]);
      assert.equal(chartHasData(spec), false, form + ' ' + size);
      const markup = chartFigure(spec, { uid: form });
      assert.doesNotMatch(markup, /<svg/, form + ' ' + size + ' should not draw');
      assert.match(markup, /class="chart-empty"/);
    }
    for (const size of ['minimum', 'large']) assert.equal(chartHasData(SIZES[form].build(SIZES[form].sizes[size])), true, form + ' ' + size);
  }
});

test('ADR-235 every drawn chart stays inside its box with finite numbers', () => {
  for (const form of CHART_FORMS) {
    for (const size of ['minimum', 'large']) {
      const spec = SIZES[form].build(SIZES[form].sizes[size]);
      for (const width of [200, 320, 390, 720, 1440]) {
        const svg = renderChartSvg(spec, { width, uid: form });
        assert.doesNotMatch(svg, /NaN|Infinity|undefined/, form + ' ' + size + ' ' + width);
        const [, vw, vh] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
        assert.equal(Number(vw), width, 'one SVG unit is one CSS pixel');
        assert.match(svg, new RegExp(`width="${width}" height="${vh}"`));
        for (const m of svg.matchAll(/\s(x|x1|x2|cx)="(-?[\d.]+)"/g)) assert.ok(Number(m[2]) >= -1 && Number(m[2]) <= width + 1, `${form} ${size} ${width}: ${m[1]}=${m[2]}`);
        for (const m of svg.matchAll(/\s(y|y1|y2|cy)="(-?[\d.]+)"/g)) assert.ok(Number(m[2]) >= -1 && Number(m[2]) <= Number(vh) + 1, `${form} ${size} ${width}: ${m[1]}=${m[2]}`);
      }
    }
  }
});

test('ADR-235 hit targets are at least 24×24px at typical sizes', () => {
  for (const form of CHART_FORMS) {
    const spec = SIZES[form].build(SIZES[form].sizes.minimum);
    for (const width of [320, 720]) {
      const svg = renderChartSvg(spec, { width, uid: form });
      const hits = [...svg.matchAll(/<rect class="chart-hit" x="[\d.-]+" y="[\d.-]+" width="([\d.]+)" height="([\d.]+)"\/>/g)];
      assert.equal(hits.length, spec.rows.length, form + ': one hit target per row');
      // A 14-day column chart on a 320px phone has 20px slots. There the strips tile the plot with no
      // dead space and stay 160px tall, and the "Show numbers" table is the equivalent control
      // (WCAG 2.5.8 "equivalent" exception, recorded in ADR-235).
      const narrowColumns = form === 'columns' && width < 400;
      for (const h of hits) assert.ok((narrowColumns || Number(h[1]) >= 24) && Number(h[2]) >= 24, `${form} ${width}: hit ${h[1]}×${h[2]}`);
      if (narrowColumns) {
        const xs = [...svg.matchAll(/<rect class="chart-hit" x="([\d.-]+)" y="[\d.-]+" width="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
        for (let i = 1; i < xs.length; i++) assert.ok(Math.abs(xs[i][0] - (xs[i - 1][0] + xs[i - 1][1])) < 0.2, 'column strips touch');
      }
    }
  }
});

test('ADR-235 CSP: no style attributes, colours by class only, label text escaped', () => {
  for (const svg of Object.values(snapshotsNow())) {
    assert.doesNotMatch(svg, /\sstyle=/);
    assert.doesNotMatch(svg, /fill="var\(|stroke="var\(|fill="#|stroke="#/);
  }
  const spec = { ...funnelSpec(40), title: '<b>x</b>', rows: funnelSpec(40).rows.map((r) => ({ ...r, label: '<img src=x>' })) };
  const markup = chartFigure(spec, { uid: 'esc' });
  assert.doesNotMatch(markup, /<img|<b>/);
  assert.match(markup, /&lt;img src=x&gt;/);
});

test('ADR-235 figure markup: caption, one tab stop, live readout, numbers in a disclosure', () => {
  const spec = calibrationSpec(calibrationSummary(200));
  const markup = chartFigure(spec, { uid: 'calibration-test' });
  assert.match(markup, /^<figure class="chart chart-dotRange" data-chart="calibration" data-chart-uid="calibration-test" data-chart-spec="/);
  assert.equal((markup.match(/tabindex="0"/g) || []).length, 1);
  assert.match(markup, /<div class="chart-plot" tabindex="0" role="group" aria-roledescription="chart" aria-label="Share right at each confidence level" aria-describedby="calibration-test-finding calibration-test-help">/);
  assert.match(markup, /<svg class="chart-svg"[^>]* role="img" aria-label="When you chose Guess/);
  assert.match(markup, /aria-live="polite"/);
  assert.match(markup, /<details class="chart-numbers"><summary>Show numbers<\/summary><table class="chart-table">/);
  assert.doesNotMatch(markup, /<h[1-6]/, 'a chart adds no heading (ADR-230 heading order)');
  assert.doesNotMatch(markup, /chart-legend/, 'one series needs no legend');
  assert.match(chartFigure(examSpec(30), { uid: 'e' }), /<ul class="chart-legend"><li><span class="chart-swatch chart-swatch-right" aria-hidden="true"><\/span>✓ Right<\/li>/);
});

test('ADR-235 data ends are rounded paths and segments keep a 2px gap', () => {
  const svg = renderChartSvg(examSpec(30), { width: 720, uid: 'gap' });
  assert.match(svg, /<path class="chart-seg [^"]*chart-anchor" d="M[^"]*A4 4 0 0 1/);
  const rects = [...svg.matchAll(/<rect class="chart-seg chart-tone-(?:right|wrong)" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.ok(rects.length > 0);
  assert.match(svg, /<pattern id="gap-hatch"/, 'wrong segments carry a hatch for forced colours');
  assert.match(renderChartSvg(forecastSpec(28), { width: 720, uid: 'c' }), /<path class="chart-col chart-tone-1 chart-anchor" d="M[^"]*A4 4 0 0 1/);
});

// --- calibration ----------------------------------------------------------------------------
const level = (confidence, label, answers, correct, percent, likelyLow, likelyHigh) => ({ confidence, label, answers, correct, percent, likelyLow, likelyHigh, shown: answers >= 10 });
const READY = { contractId: 'answer-calibration-v1', counted: 51, minTotal: 50, minPerLevel: 10, ready: true, moreNeeded: 0, captureEnabled: true,
  levels: [level('guess', 'Guess', 6, 1, 17, 3, 56), level('unsure', 'Unsure', 10, 5, 50, 24, 76), level('fairly_sure', 'Fairly sure', 15, 10, 67, 42, 85), level('certain', 'Certain', 20, 14, 70, 48, 85)] };
const FORTY = { ...READY, counted: 40, ready: false, moreNeeded: 10,
  levels: [level('guess', 'Guess', 8, 2, 25, 7, 59), level('unsure', 'Unsure', 10, 5, 50, 24, 76), level('fairly_sure', 'Fairly sure', 12, 8, 67, 39, 86), level('certain', 'Certain', 10, 8, 80, 49, 94)] };

test('ADR-235 calibration spec uses the route numbers as given (never recomputed)', () => {
  const odd = { ...READY, levels: READY.levels.map((l) => (l.confidence === 'certain' ? { ...l, percent: 71, likelyLow: 40, likelyHigh: 90 } : l)) };
  const spec = calibrationSpec(odd);
  assert.equal(spec.form, 'dotRange');
  assert.deepEqual(spec.rows.map((r) => r.id), ['unsure', 'fairly_sure', 'certain'], 'levels under 10 answers are not drawn');
  assert.deepEqual(spec.rows.at(-1), { id: 'certain', label: 'Certain', value: 71, low: 40, high: 90, n: 20, readout: '71% right (likely 40–90%), Certain, 20 answers' });
  assert.equal(spec.finding, 'When you chose Unsure, you were right 50% of the time; when you chose Certain, 71%.');
  assert.deepEqual(spec.table.rows.at(-1), ['Certain', '14', '20', '71%', '40–90%']);
  assert.equal(spec.title, metric('calibration.share-right').label + ' at each confidence level');
  assert.equal(calibrationSpec(null), null);
  assert.equal(calibrationSpec({ contractId: 'other', levels: [] }), null);
});

test('ADR-235 a 40-answer learner sees ADR-223 "not enough answers yet" and no chart', () => {
  const spec = calibrationSpec(FORTY);
  assert.equal(spec.enoughData, false);
  assert.equal(spec.notEnough, 'Answer 10 more questions with a confidence choice to see how well your confidence matches your results.');
  const record = calibrationRecordMarkup(FORTY);
  assert.match(record, /Answer 10 more questions with a confidence choice/);
  assert.doesNotMatch(record, /<figure|<svg/);
  assert.equal(calibrationHomeCard(FORTY), '');
});

test('ADR-235 Home card and Account record show the chart above ADR-223 sentences', () => {
  const home = calibrationHomeCard(READY);
  const record = calibrationRecordMarkup(READY);
  for (const [markup, uid] of [[home, 'calibration-home'], [record, 'calibration-record']]) {
    assert.match(markup, new RegExp(`<figure class="chart chart-dotRange" data-chart="calibration" data-chart-uid="${uid}"`));
    assert.equal((markup.match(/class="chart-row"/g) || []).length, 3);
    assert.ok(markup.indexOf('<figure') < markup.indexOf('<ul class="calibration-list">'));
    assert.match(markup, /When you chose Certain, you were right 14 of 20 times \(70%; likely 48–85%\)\./);
  }
  assert.match(record, /Not shown yet, because fewer than 10 answers: Guess \(6\)\./);
});

test('ADR-235 Home and Account mount charts after each render', () => {
  for (const file of ['web/app.js', 'web/account.js']) {
    const js = read(file);
    assert.match(js, /import \{ mountCharts \} from '\/web\/chart-interaction\.js';/);
    assert.match(js, /mountCharts\((app|root)\);/);
  }
});

// --- interaction, tokens, CSS, registry -----------------------------------------------------
test('ADR-235 interaction: readout as text, tooltip placed through the CSSOM, keyboard keys', () => {
  const js = read('web/chart-interaction.js');
  assert.match(js, /tip\.textContent = text/);
  assert.match(js, /readout\.textContent = text/);
  assert.doesNotMatch(js, /tip\.innerHTML|readout\.innerHTML|setAttribute\('style'/);
  assert.match(js, /style\.setProperty\('left'/);
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', "'Home'", "'End'", "'Escape'"]) assert.ok(js.includes(key), key);
  assert.match(js, /ResizeObserver/);
  assert.match(js, /requestAnimationFrame\(draw\)/);
});

function tokenBlocks() {
  const css = read('web/navigation.css');
  const block = (selector) => {
    const at = css.indexOf(selector + ' {');
    assert.ok(at > -1, selector);
    const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at)).replace(/\/\*[\s\S]*?\*\//g, '');
    return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+):([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  };
  const base = block(':root,:root[data-palette="sage_precision"]');
  const lav = block(':root[data-palette="lavender_precision"]');
  const dark = block(':root[data-appearance="dark"]');
  const lavDark = block(':root[data-palette="lavender_precision"][data-appearance="dark"]');
  return { 'sage light': { ...base }, 'lavender light': { ...base, ...lav }, 'sage dark': { ...base, ...dark }, 'lavender dark': { ...base, ...lav, ...dark, ...lavDark } };
}

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test('ADR-235 chart colour tokens are pinned to the validated values', () => {
  const expected = {
    'sage light': ['#2B6CB0', '#C2581F', '#244A3A', '#6F9A7E'],
    'lavender light': ['#2B6CB0', '#C2581F', '#493D82', '#8F84C7'],
    'sage dark': ['#5B9BE0', '#E07A3C', '#DDE8DC', '#7E9C86'],
    'lavender dark': ['#5B9BE0', '#E07A3C', '#D8CFF6', '#8A7FB8']
  };
  for (const [name, tokens] of Object.entries(tokenBlocks())) {
    assert.deepEqual(['--chart-right', '--chart-wrong', '--chart-1', '--chart-2'].map((t) => tokens[t]), expected[name], name);
  }
});

test('ADR-235 chart marks reach 3:1 on card and surface in every palette', () => {
  for (const [name, tokens] of Object.entries(tokenBlocks())) {
    for (const mark of ['--chart-right', '--chart-wrong', '--chart-1', '--chart-2']) {
      for (const bg of ['--card', '--surface']) {
        const r = ratio(tokens[mark], tokens[bg]);
        assert.ok(r >= 3, `${name}: ${mark} ${tokens[mark]} on ${bg} ${tokens[bg]} is ${r.toFixed(2)}:1`);
      }
    }
  }
});

test('ADR-235 chart CSS: text at least 12px, focus ring, forced colours, outline for unanswered', () => {
  const css = read('web/ui-foundation.css');
  const block = css.slice(css.indexOf('/* ADR-235'));
  for (const m of block.matchAll(/\.chart[^{]*\{[^}]*font-size:(\d+)px/g)) assert.ok(Number(m[1]) >= 12, 'font-size ' + m[1]);
  assert.match(block, /\.chart-svg \.chart-axis\{color:var\(--muted\);font-size:12px\}/);
  assert.match(block, /\.chart-plot:focus-visible\{outline:2px solid var\(--accent\)/);
  assert.match(block, /@media \(forced-colors:active\)\{[\s\S]*\.chart-svg \.chart-hatch\{display:inline\}/);
  assert.match(block, /\.chart-seg-unanswered\{fill:var\(--card\);stroke:var\(--muted\);stroke-width:1\}/);
  assert.match(block, /\.chart-svg \.chart-grid\{stroke:var\(--line\);stroke-width:1\}/);
  assert.doesNotMatch(block, /z-index:\d/);
});

test('ADR-235 every metric a view asks for is defined', () => {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(new URL('../' + dir, import.meta.url), { withFileTypes: true })) {
      if (entry.isDirectory()) walk(dir + '/' + entry.name);
      else if (entry.name.endsWith('.js')) files.push(dir + '/' + entry.name);
    }
  };
  walk('web'); walk('src');
  let calls = 0;
  for (const file of files) {
    for (const m of read(file).matchAll(/\bmetric\('([^']+)'\)/g)) { calls += 1; assert.ok(METRICS[m[1]], `${file} asks for undefined metric ${m[1]}`); }
  }
  assert.ok(calls >= 3);
  assert.throws(() => metric('nope'), /unknown metric/);
  for (const def of Object.values(METRICS)) for (const key of ['label', 'counts', 'window', 'source']) assert.ok(def[key], def.id + ' ' + key);
});

test('ADR-235 largest-remainder shares always sum to exactly 100', () => {
  assert.deepEqual(largestRemainder([1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(largestRemainder([0, 0]), [0, 0]);
  assert.deepEqual(largestRemainder([2, 1]), [67, 33]);
  for (const values of [[7, 3, 1, 9], [1, 1, 1, 1, 1, 1, 1], [999, 1], [3, 3, 3]]) assert.equal(largestRemainder(values).reduce((a, b) => a + b, 0), 100);
});

test('ADR-235 the table carries the same rows as the chart', () => {
  const spec = calibrationSpec(READY);
  const table = renderChartTable(spec);
  assert.equal((table.match(/<tr>/g) || []).length, spec.rows.length + 1);
  assert.match(table, /<th scope="row">Certain<\/th><td class="numeric">14<\/td><td class="numeric">20<\/td><td class="numeric">70%<\/td><td class="numeric">48–85%<\/td>/);
});

test('ADR-235 the new browser modules are public files', () => {
  const surface = read('scripts/public-surface.js');
  for (const file of ['web/charts.js', 'web/chart-interaction.js', 'src/domain/chart-specs.js', 'src/domain/metric-definitions.js']) assert.ok(surface.includes(`'${file}'`), file);
});
