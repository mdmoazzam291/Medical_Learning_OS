// ADR-223: learner view of how well their confidence matches their results.
// Words: "how well your confidence matches your results". Descriptive only.
import { calibrationSentence, calibrationProgressSentence } from '../src/domain/answer-calibration.js';
import { calibrationSpec } from '../src/domain/chart-specs.js';
import { chartFigure } from './charts.js';

const escape = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SCOPE = 'From your first try at each question whose answer key is confirmed. It never changes your score or revision timing.';

// Nothing to show for a learner who has never been offered the confidence choice.
export function calibrationVisible(summary) {
  if (!summary || summary.contractId !== 'answer-calibration-v1' || !Array.isArray(summary.levels)) return false;
  return summary.captureEnabled === true || summary.counted > 0;
}

function sentences(summary) {
  return summary.levels.filter(level => level.shown).map(level => `<li>${escape(calibrationSentence(level))}</li>`).join('');
}

// ADR-235: the same levels as a dot-and-range chart, drawn from the route's own numbers. Shown only
// once the summary is ready; the sentences above stay as ADR-223 wrote them.
function chart(summary, uid) {
  const spec = calibrationSpec(summary);
  return spec && spec.enoughData ? chartFigure(spec, { uid }) : '';
}

function hidden(summary) {
  const few = summary.levels.filter(level => !level.shown && level.answers > 0);
  if (!few.length) return '';
  return `<p class="muted">Not shown yet, because fewer than ${summary.minPerLevel} answers: ${few.map(level => `${escape(level.label)} (${level.answers})`).join(', ')}.</p>`;
}

// Account › Learning record.
export function calibrationRecordMarkup(summary) {
  if (!calibrationVisible(summary)) return '';
  const head = '<h3 id="calibration-title">How well your confidence matches your results</h3>';
  if (!summary.ready) {
    return `<section class="calibration-record" aria-labelledby="calibration-title" data-calibration="record">${head}<p>${escape(calibrationProgressSentence(summary))}</p><p class="muted">${escape(SCOPE)}</p></section>`;
  }
  return `<section class="calibration-record" aria-labelledby="calibration-title" data-calibration="record">${head}${chart(summary, 'calibration-record')}<ul class="calibration-list">${sentences(summary)}</ul>${hidden(summary)}<p class="muted">${escape(SCOPE)} "Likely" is the range the true rate probably falls in.</p></section>`;
}

// Small Home card: only once there are enough answers in total.
export function calibrationHomeCard(summary) {
  if (!calibrationVisible(summary) || !summary.ready) return '';
  const list = sentences(summary);
  if (!list) return '';
  return `<section class="panel calibration-card" aria-labelledby="calibration-card-title" data-calibration="home"><h2 id="calibration-card-title">How well your confidence matches your results.</h2>${chart(summary, 'calibration-home')}<ul class="calibration-list">${list}</ul><a class="secondary action-link" href="/web/account.html#account-record">See your record →</a></section>`;
}
