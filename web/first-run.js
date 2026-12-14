// ADR-232: the first-run flow for a new learner, at most three screens on Home:
// 1. exam goal (saved to the account) and exam date (kept on this device),
// 2. time per day (the length of Study Now, kept on this device),
// 3. start the first session with real published content, or say plainly that none is published yet.
// Skippable on every screen, and never shown again once done or skipped. Pure string builders and
// small decision helpers: no network and no DOM here; web/app.js does the saving and focus.
import { stateBlock } from './learner-states.js';
import { busyAttrs, busyLabel } from './feedback-states.js';

export const FIRST_RUN_KEY = 'mlos-first-run-v1';
export const TARGET_DATE_KEY = 'mlos-personal-target-v1';
export const DURATION_KEY = 'mlos-study-duration-v1';
export const DURATIONS = [5, 10, 15, 20, 30, 60, 120];
const GOALS = [['both', 'Both · NEET-PG + INI-CET'], ['neet-pg', 'NEET-PG'], ['ini-cet', 'INI-CET']];

const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// { available, value }: available is false when this browser cannot keep the flag, so the flow is
// not offered at all (it could not promise to stay away once done).
export function readFirstRunFlag(storage) {
  try { const value = storage.getItem(FIRST_RUN_KEY); return { available: true, value: value === 'done' || value === 'skipped' ? value : null }; }
  catch { return { available: false, value: null }; }
}

// Offer the flow only to a learner who is new by every signal we can read: no answers recorded,
// no exam goal saved on the account, and no earlier finish or skip on this device. Any read that
// failed counts as "not known to be new", so an outage never shows setup to an existing learner.
export function shouldOfferFirstRun({ flag, progress, preparation }) {
  if (!flag?.available || flag.value) return false;
  if (!progress || Number(progress.attempts ?? 0) !== 0) return false;
  return Boolean(preparation?.loaded) && preparation.profile === null;
}

export function newFirstRun(minutes = 20) {
  return { step: 1, goal: 'both', primary: 'neet-pg', targetDate: '', minutes: DURATIONS.includes(minutes) ? minutes : 20, saving: false, error: null };
}

export function profileFor(goal, primary) {
  const pathwayIds = goal === 'both' ? ['neet-pg', 'ini-cet'] : [goal];
  return { schemaVersion: 1, pathwayIds, primaryPathwayId: goal === 'both' ? primary : goal };
}

export const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(value));

const skip = '<button class="text-button" type="button" data-action="first-run-skip">Skip setup</button>';
const frame = (step, title, intro, body) =>
  '<section class="hero first-run" id="first-run" aria-labelledby="first-run-title"><div>' +
  '<p class="first-run-step">Step ' + step + ' of 3</p>' +
  '<h2 id="first-run-title" tabindex="-1">' + escape(title) + '</h2><p>' + escape(intro) + '</p>' + body + '</div></section>';

// today: YYYY-MM-DD in the learner's own time zone (the exam date cannot be in the past).
// study: { hasWork, noContent } from Home's own reads.
export function firstRunMarkup(run, { today = '', study = {} } = {}) {
  if (run.step === 2) {
    return frame(2, 'How much time can you study on most days?', 'This sets the length of Start on Home. You can change it there at any time.',
      '<fieldset class="duration-picker"><legend>Minutes per day</legend><div class="duration-options">' +
      DURATIONS.map(m => '<button type="button" data-action="first-run-minutes" data-minutes="' + m + '" aria-pressed="' + (run.minutes === m) + '">' + m + ' min</button>').join('') +
      '</div></fieldset><div class="first-run-actions"><button class="primary" type="button" data-action="first-run-next">Continue</button>' +
      '<button class="secondary" type="button" data-action="first-run-back">Back</button>' + skip + '</div>');
  }
  if (run.step === 3) {
    const finish = '<button class="secondary" type="button" data-action="first-run-finish">Go to Home</button>';
    const body = study.noContent
      ? stateBlock({ kind: 'empty', compact: true, title: 'Nothing is published to study yet.', detail: 'Your goal is saved. Reviewed questions appear in Study as soon as they are published.', links: [{ href: '/web/nmc-catalogue.html', label: 'Explore the NMC curriculum →' }] }) +
        '<div class="first-run-actions">' + finish + '</div>'
      : '<div class="first-run-actions"><a class="primary action-link" data-first-run-start href="' + (study.hasWork ? '/web/medical.html?studyNow=' + run.minutes : '/web/medical.html') + '">' +
        (study.hasWork ? 'Start ' + run.minutes + ' min →' : 'Open Study →') + '</a>' + finish + '</div>';
    return frame(3, 'Start your first session', study.noContent
      ? 'You are set up. Here is what is available today.'
      : 'Your first session uses reviewed, published questions only. You can stop at any point and your answers are kept.', body);
  }
  const options = (list, selected) => list.map(([id, label]) => '<option value="' + id + '"' + (selected === id ? ' selected' : '') + '>' + escape(label) + '</option>').join('');
  return frame(1, 'Set your exam and date', 'Two questions so your next step fits your exam. You can change both later in Account.',
    '<form id="first-run-goal" class="first-run-form" data-field-errors>' +
    '<div class="first-run-field"><label for="first-run-exam">Exam</label><select id="first-run-exam" name="preparationGoal"' + (run.saving ? ' disabled' : '') + '>' + options(GOALS, run.goal) + '</select></div>' +
    '<div class="first-run-field"><label for="first-run-primary">If preparing for both, which comes first?</label><select id="first-run-primary" name="primaryGoal"' + (run.saving ? ' disabled' : '') + '>' + options(GOALS.slice(1), run.primary) + '</select></div>' +
    '<div class="first-run-field"><label for="first-run-date">Exam date (optional)</label><input id="first-run-date" type="date" name="targetDate"' + (today ? ' min="' + escape(today) + '"' : '') + ' value="' + escape(run.targetDate) + '"' + (run.saving ? ' disabled' : '') + '></div>' +
    '<p class="muted">Your exam goal is saved to your account. The date stays on this device.</p>' +
    (run.error ? stateBlock({ compact: true, title: 'Your exam goal was not saved.', detail: 'Check your connection and try again, or skip setup and set it later in Account.' }) : '') +
    '<div class="first-run-actions"><button class="primary" type="submit"' + busyAttrs(run.saving) + '>' + busyLabel(run.saving, 'Save and continue', 'Saving…') + '</button>' + skip + '</div></form>');
}
