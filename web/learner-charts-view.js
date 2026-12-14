// ADR-236: the learner charts after calibration. Exam by section (on an exam result) and reviews
// coming up (Study always; Home only when any day has reviews). Both draw from specs in
// src/domain/chart-specs.js through the one chart system (ADR-235). Descriptive only: no goal
// line, no target, nothing that rewards volume.
import { examSectionsSpec, reviewForecastSpec } from '../src/domain/chart-specs.js';
import { metric } from '../src/domain/metric-definitions.js';
import { chartFigure } from './charts.js';

const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IST_NOTE = 'Days are counted in India time. Reviews already due count in today.';

// Exam result: above the section table, which already shows the same numbers and the score, so the
// chart leaves out its own "Show numbers".
export function examSectionsChart(autopsy) {
  const spec = examSectionsSpec(autopsy);
  if (!spec || !spec.enoughData) return '';
  return '<div class="learner-chart" data-learner-chart="exam-sections">' + chartFigure(spec, { uid: 'exam-sections', numbers: false }) + '</div>';
}

// Home: inside the learning snapshot, under the three numbers, only when some review is coming up.
export function forecastHomeChart(forecast) {
  const spec = reviewForecastSpec(forecast);
  if (!spec || !spec.enoughData) return '';
  return '<div class="learner-chart forecast-home" data-forecast="home">' + chartFigure(spec, { uid: 'forecast-home' }) + '<p class="muted">' + escape(IST_NOTE) + '</p></div>';
}

// Study: always shown once the route has answered. With nothing scheduled it says so in one line.
// Nothing at all if the forecast did not load (the rest of Study still works).
export function forecastStudyPanel(forecast) {
  const spec = reviewForecastSpec(forecast);
  if (!spec) return '';
  const coming = metric('revision.coming-up');
  const body = spec.enoughData
    ? chartFigure(spec, { uid: 'forecast-study' }) + '<p class="muted">' + escape(IST_NOTE) + '</p>'
    : '<h2 id="forecast-title">' + escape(coming.label) + '</h2><p>' + escape(spec.notEnough) + '</p>';
  return '<section class="panel forecast-panel" data-forecast="study"' + (spec.enoughData ? ' aria-label="' + escape(coming.label) + '"' : ' aria-labelledby="forecast-title"') + '>' + body + '</section>';
}

// Home's learning snapshot (ADR-236, owner decision D4): due now, new to you and reviewed questions.
// "Saved attempts" is gone from Home, because the strip should not reward volume; Account keeps
// "Recorded attempts".
export function homeSnapshotMetrics({ due, unseen, reviewed }) {
  const item = (value, id) => '<div><strong>' + escape(value ?? '—') + '</strong><span>' + escape(metric(id).label) + '</span></div>';
  return '<div class="metrics">' + item(due, 'revision.due-now') + item(unseen, 'revision.new-to-you') + item(reviewed, 'catalog.reviewed-questions') + '</div>';
}
