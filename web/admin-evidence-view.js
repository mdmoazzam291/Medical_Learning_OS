// ADR-239: Admin "Observed learning" evidence and the System health sections that are not wired
// yet. Pure markup from route payloads, loaded only with the Admin records and owner consoles.
// Every block fails closed: a missing or unexpected payload says so and never draws a zero.
import { pooledCalibrationSpec, journeySpec, signupsSpec } from '../src/domain/chart-specs.js';
import { chartFigure } from './charts.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const counted = value => Number.isSafeInteger(value) && value >= 0;
const format = value => new Intl.NumberFormat('en-IN').format(value);
const plural = (n, one, many) => format(n) + ' ' + (n === 1 ? one : many);
const UNAVAILABLE = 'Not available';

// The three outcomes the product cannot measure yet. Each says why, so a reader never takes the
// empty row for a zero.
export const NOT_MEASURED = Object.freeze([
  { id: 'retention', label: 'Remembered later', why: 'Needs answers to the same concept checked again days later. No delayed checks are recorded yet.' },
  { id: 'transfer', label: 'Right on a new question', why: 'Needs alternate questions for the same concept. The research check for these pairs is not ready yet.' },
  { id: 'score-gain', label: 'Score change per study hour', why: 'Needs repeated full exams with study time between them. None are recorded yet.' }
]);

function notMeasuredMarkup() {
  return '<ul class="admin-not-measured">' + NOT_MEASURED.map(item => '<li data-not-measured="' + item.id + '"><span>' + escape(item.label) +
    '</span><strong>Not measured yet</strong><small>' + escape(item.why) + '</small></li>').join('') + '</ul>';
}

// North star: how well learners' confidence matched their results, pooled across learners
// (owner-api /learner-calibration), then the outcomes still to be measured.
export function northStarMarkup(pooled) {
  const spec = pooledCalibrationSpec(pooled);
  if (!spec) {
    return '<p class="muted" role="status">Confidence and results across learners: ' + UNAVAILABLE + '. This is not evidence of zero answers. Reload to retry.</p>' + notMeasuredMarkup();
  }
  const facts = [
    plural(pooled.learners, 'learner', 'learners') + ' with 50 or more counted answers',
    plural(pooled.answers, 'counted answer', 'counted answers')
  ];
  if (counted(pooled.learnersStillBuilding) && pooled.learnersStillBuilding > 0) facts.push(plural(pooled.learnersStillBuilding, 'learner', 'learners') + ' still under 50');
  if (typeof pooled.largestLearnerShare === 'number') facts.push('the largest learner gave ' + pooled.largestLearnerShare + '% of them');
  return '<div class="admin-evidence-chart">' + chartFigure(spec, { uid: 'pooled-calibration' }) + '</div>' +
    '<p class="muted">' + escape(facts.join(' · ')) + '. First attempts on questions with a checked answer key only. Admin and erased accounts are left out. This shows whether confidence matched results, not what anyone knows.</p>' +
    notMeasuredMarkup();
}

// Learner journey: the funnel and weekly sign-ups as charts, then the counts that are not steps.
export function journeyMarkup(funnel) {
  const journey = journeySpec(funnel);
  const signups = signupsSpec(funnel);
  if (!journey) return '<p class="muted" role="status">Learner journey: ' + UNAVAILABLE + '. This is not evidence of zero learners. Reload to retry.</p>';
  const other = (label, value, note = '') => '<div class="owner-metric' + (counted(value) ? '' : ' is-missing') + '"><span>' + escape(label) + '</span><strong>' +
    escape(counted(value) ? format(value) : UNAVAILABLE) + '</strong>' + (note ? '<small>' + escape(note) + '</small>' : '') + '</div>';
  return '<div class="admin-evidence-chart">' + chartFigure(journey, { uid: 'learner-journey' }) + '</div>' +
    (signups ? '<div class="admin-evidence-chart">' + chartFigure(signups, { uid: 'weekly-signups' }) + '</div>' : '') +
    '<div class="owner-metrics admin-stats">' +
    other('Email confirmed', funnel.emailConfirmed) +
    other('Active in the last 7 days', funnel.activeLearners7d, counted(funnel.activeLearners30d) ? format(funnel.activeLearners30d) + ' in 30 days' : '') +
    other('Two-factor turned on', funnel.twoFactorEnabled) +
    '</div>' +
    '<p class="muted">Admin accounts are left out. Shares show once a step has 20 or more learners. These count what learners did, not what they know.</p>';
}

// System health beyond the live provider checks. A section shows data only when the dashboard
// sends it in the contract below; until the read-only access exists each says "Not connected"
// and what it needs.
const SECTIONS = Object.freeze([
  { id: 'backups', title: 'Backups', field: 'backups',
    needs: 'A read-only GitHub token for Actions, so the server can read the latest run of the daily database backup and its restore check.' },
  { id: 'usage', title: 'Free-tier use', field: 'usage',
    needs: 'A read-only analytics token for the hosting account, so the server can read Worker requests, database reads and writes, and R2 storage against the free limits.' },
  { id: 'deploys', title: 'Deploys', field: 'deploys',
    needs: 'Version details for the Worker, which needs a change to its deploy settings and your go-ahead.' }
]);

function connectedRows(rows) {
  return '<ul class="admin-health-rows">' + rows.map(row => '<li><span>' + escape(row.label) + '</span><strong>' + escape(row.value) + '</strong>' +
    (row.note ? '<small>' + escape(row.note) + '</small>' : '') + '</li>').join('') + '</ul>';
}
function validRows(section) {
  if (!section || section.status !== 'connected' || !Array.isArray(section.rows) || !section.rows.length) return null;
  const rows = section.rows.filter(row => row && typeof row.label === 'string' && (typeof row.value === 'string' || counted(row.value)));
  return rows.length === section.rows.length ? rows : null;
}

export function systemHealthMarkup(infra) {
  return SECTIONS.map(section => {
    const rows = validRows(infra?.[section.field]);
    const body = rows
      ? connectedRows(rows)
      : '<p><span class="admin-status" data-status="unknown"><span class="admin-status-icon" aria-hidden="true">?</span><span class="admin-status-word">Not connected</span></span></p>' +
        '<p class="muted">' + escape(section.needs) + '</p>';
    return '<div class="owner-status-block admin-health-section" data-health-section="' + section.id + '"><h3>' + escape(section.title) + '</h3>' + body + '</div>';
  }).join('');
}
