// ADR-238: Admin Today (the Overview view), the Content pipeline board, compact stats
// and status tokens. Loaded with owner-console.js, never before the first view.
import { buildContentPipeline, buildNeedsYouNow } from '../src/domain/admin-pipeline.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const format = value => new Intl.NumberFormat().format(value);
const counted = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

// A value the server did not return reads "Not available" with the reason, never a dash.
export const NOT_AVAILABLE = 'Not available';
export function stat(label, value, context = '', why = 'Not in this snapshot') {
  const missing = value === null || value === undefined || value === '' || value === NOT_AVAILABLE;
  return '<div class="owner-metric' + (missing ? ' is-missing' : '') + '"><span>' + escape(label) + '</span><strong>' +
    escape(missing ? NOT_AVAILABLE : value) + '</strong>' + ((missing ? why : context) ? '<small>' + escape(missing ? why : context) + '</small>' : '') + '</div>';
}

// Status tokens: each level has its own shape, glyph and word, so colour is never the only cue.
const LEVELS = Object.freeze({
  ok: { glyph: '✓', word: 'OK' },
  warning: { glyph: '!', word: 'Warning' },
  critical: { glyph: '✕', word: 'Critical' },
  unknown: { glyph: '?', word: 'Not checked' }
});
export function statusToken(level, word = '') {
  const known = LEVELS[level] ? level : 'unknown';
  return '<span class="admin-status" data-status="' + known + '"><span class="admin-status-icon" aria-hidden="true">' + LEVELS[known].glyph +
    '</span><span class="admin-status-word">' + escape(word || LEVELS[known].word) + '</span></span>';
}
// Provider states from the dashboard. "configured" means set up but not probed, so it is not OK.
export function providerLevel(status) {
  const value = String(status || '').toLowerCase();
  if (value === 'healthy' || value === 'ok') return 'ok';
  if (value === 'degraded' || value === 'warning' || value === 'stale') return 'warning';
  if (value === 'down' || value === 'failed' || value === 'failing' || value === 'critical' || value === 'error') return 'critical';
  return 'unknown';
}
export function providerWord(status) {
  const level = providerLevel(status), value = String(status || '').toLowerCase();
  if (level !== 'unknown') return LEVELS[level].word;
  return value === 'configured' ? 'Not checked' : NOT_AVAILABLE;
}
export function healthProviders(infra = {}) {
  return [
    ['Database', infra?.database === 'healthy' ? 'healthy' : infra?.database ? 'degraded' : null],
    ['Admin API', infra?.ownerApi?.status],
    ['Cloudflare edge', infra?.cloudflare?.status],
    ['R2 backups', infra?.r2?.status],
    ['Email (Resend)', infra?.resend?.status],
    ['Error reports (Sentry)', infra?.sentry?.status]
  ].map(([name, status]) => ({ name, status: status ?? null, level: providerLevel(status), word: providerWord(status) }));
}

const HEALTH_HREF = '/web/admin.html#owner-infrastructure';
function needsMarkup(state, pending) {
  if (state.items.length) {
    return '<ul class="admin-needs-list">' + state.items.map(item => '<li><a href="' + escape(item.href) + '"><span>' + escape(item.label) + '</span>' +
      (counted(item.count) ? '<strong>' + format(item.count) + (item.atLeast ? '+' : '') + '</strong>' : '<strong>Open</strong>') + '</a></li>').join('') + '</ul>';
  }
  if (pending.length) return '<p class="admin-needs-empty">Still checking ' + escape(pending.join(' and ')) + '.</p>';
  if (state.missing.length) return '<p class="admin-needs-empty">Nothing found that needs you.</p>';
  return '<p class="admin-needs-empty">Nothing needs you right now</p>';
}
// ADR-239: one line on the evidence that matters most, linking to Observed learning. Calibration
// numbers show only from 3 contributing learners; the other outcomes are named as not measured.
const LEARNING_HREF = '/web/admin.html#owner-learning';
const UNMEASURED = 'Retention, transfer and score gain: not measured yet';
export function northStarLine(pooled) {
  if (pooled === undefined) return '';
  let calibration;
  if (!pooled || pooled.contractId !== 'learner-calibration-pooled-v1' || !counted(pooled.learners) || !counted(pooled.answers)) calibration = 'Confidence and results: ' + NOT_AVAILABLE.toLowerCase();
  else if (pooled.enoughLearners !== true) calibration = 'Confidence and results: not enough learners yet (' + format(pooled.learners) + ' of 3)';
  else calibration = 'Confidence and results: ' + format(pooled.learners) + ' learners, ' + format(pooled.answers) + ' answers';
  return '<p class="admin-north-star"><a href="' + LEARNING_HREF + '">' + escape(calibration + '. ' + UNMEASURED + '.') + '</a></p>';
}

// staged and queue: undefined while their requests are still running, null or a payload once they answered.
export function overviewMarkup(dashboard, alerts = null, { staged = undefined, queue = undefined, calibration = undefined } = {}) {
  const state = buildNeedsYouNow({ dashboard, alerts, staged, queue });
  const pending = [...(staged === undefined ? ['concept batches'] : []), ...(queue === undefined ? ['recalled questions'] : [])];
  const users = dashboard?.users || {}, learning = dashboard?.learning || {}, content = dashboard?.content || {};
  const health = healthProviders(dashboard?.infrastructure);
  return '<h2 id="admin-needs-heading">Needs you now</h2>' + needsMarkup(state, pending) +
    (state.missing.length ? '<p class="muted admin-not-checked">Could not check: ' + escape(state.missing.join(', ')) + '.</p>' : '') +
    '<h2>System health</h2><ul class="admin-health-strip">' + health.map(item => '<li><a href="' + HEALTH_HREF + '"><span>' + escape(item.name) + '</span>' +
      statusToken(item.level, item.word) + '</a></li>').join('') + '</ul>' +
    '<h2>Platform snapshot</h2><div class="owner-metrics admin-stats">' +
    stat('Learners', counted(users.total) ? format(users.total) : null, counted(users.new7d) ? format(users.new7d) + ' new in 7 days' : '') +
    stat('Active learners', counted(learning.activeLearners7d) ? format(learning.activeLearners7d) : null, 'Answered a question in 7 days') +
    stat('Answers', counted(learning.attempts7d) ? format(learning.attempts7d) : null, 'In the last 7 days') +
    stat('Questions', counted(content.questions) ? format(content.questions) : null, counted(content.catalogVersion) ? 'Content version ' + content.catalogVersion : '') +
    '</div>' + northStarLine(calibration);
}

function cell(stage, bottleneck) {
  const value = counted(stage.count) ? format(stage.count) + (stage.atLeast ? '+' : '') : NOT_AVAILABLE;
  return '<li class="admin-pipeline-stage"' + (bottleneck ? ' data-bottleneck' : '') + '><a href="' + escape(stage.href) + '"><span>' + escape(stage.label) +
    '</span><strong>' + escape(value) + '</strong>' + (bottleneck ? '<small>Most waiting here</small>' : counted(stage.count) ? '' : '<small>Could not load</small>') + '</a></li>';
}
export function pipelineMarkup(sources = {}) {
  const board = buildContentPipeline(sources);
  return '<div class="admin-pipeline">' + board.streams.map(stream => '<section class="admin-pipeline-stream" aria-labelledby="pipeline-' + stream.id + '"><h2 id="pipeline-' + stream.id + '">' +
    escape(stream.label) + '</h2><ol class="admin-pipeline-stages">' + stream.stages.map(stage => cell(stage, stage.id === stream.bottleneck)).join('') + '</ol>' +
    (!stream.bottleneck && stream.stages.every(stage => !stage.waiting || counted(stage.count)) ? '<p class="muted">Nothing is waiting in this stream.</p>' : '') + '</section>').join('') + '</div>' +
    (board.missing.length ? '<p class="muted admin-not-checked">Could not load: ' + escape(board.missing.join(', ')) + '.</p>' : '');
}
