const authFragment = new URLSearchParams(location.hash.startsWith('#') ? location.hash.slice(1) : '');
if (['access_token', 'refresh_token', 'error', 'error_code', 'error_description'].some(key => authFragment.has(key))) {
  location.replace('/web/account.html' + location.hash);
}

import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudStudy } from '/src/adapters/cloud-study.js';
import { createCloudReview } from '/src/adapters/cloud-review.js';
import { cloudConfig } from '/web/cloud-config.js';
import { errorMonitor } from '/web/monitoring.js';
import { skeleton, stateBlock } from '/web/learner-states.js';
import { calibrationHomeCard } from '/web/answer-calibration-view.js';

const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
// Keep the public HTML as the single signed-out view, including after sign-out.
const publicHomepage = app.innerHTML;
const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const auth = createSupabaseAuth({ ...cloudConfig });
const cloud = createCloudStudy({ ...cloudConfig, auth });
const review = createCloudReview({ ...cloudConfig, auth });

let studyMinutes = 20;
try {
  const savedMinutes = Number(localStorage.getItem('mlos-study-duration-v1'));
  if ([5, 10, 15, 20, 30, 60, 120].includes(savedMinutes)) studyMinutes = savedMinutes;
} catch { /* A preference-storage outage never blocks learning. */ }

let state = {
  user: auth.currentUser(),
  progress: null,
  questions: null,
  revision: null,
  exam: null,
  calibration: null,
  isAdmin: false,
  loading: false,
  error: null
};

function announce(message) {
  notice.textContent = message;
  notice.hidden = false;
}

function reportUnexpected(error, operation) {
  const status = Number(error?.status || 0);
  if (!status || status >= 500) {
    errorMonitor.capture(error, { component: 'beta-home', operation, code: error?.code || null, status: status || null });
  }
}

function signedOut() {
  return publicHomepage;
}


function home() {
  const p = state.progress || {};
  const revision = state.revision;
  const due = revision?.dueCount;
  const unseen = revision?.unseenCount;
  const nextDue = revision?.nextDueAt ? new Date(revision.nextDueAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : null;
  const hasWork = Boolean(due || unseen);
  // Nothing published yet: say so plainly instead of implying the learner is up to date.
  const noContent = !state.loading && revision && !hasWork && Array.isArray(state.questions) && state.questions.length === 0;
  const heading = state.loading ? 'Finding your next step…'
    : noContent ? 'Questions and notes are being prepared.'
    : !revision ? 'Check your next step in Study.'
      : due ? due + ' review' + (due === 1 ? ' is' : 's are') + ' ready.'
        : unseen ? 'Build on something new.' : 'Your scheduled reviews are up to date.';
  const reason = state.loading ? 'Reading your saved progress and review schedule.'
    : noContent ? 'Nothing is published to study yet. You can set your exam goals now and explore the NMC curriculum while content is added.'
    : !revision ? 'Your revision schedule is temporarily unavailable. You can still open the reviewed QBank.'
      : due ? 'Return to what is due, then work through the next recommended questions.'
        : unseen ? 'Reviewed questions are available for your next study session.'
          : nextDue ? 'Your next scheduled review is ' + nextDue + '. You can browse the QBank in the meantime.' : 'Browse reviewed questions or revisit a concept in your Vault.';
  const durations = hasWork && !state.loading ? '<fieldset class="duration-picker"><legend>How much time do you have?</legend><div class="duration-options">' + [5, 10, 15, 20, 30, 60, 120].map(minutes => '<button type="button" data-action="duration" data-minutes="' + minutes + '" aria-pressed="' + (studyMinutes === minutes) + '">' + minutes + ' min</button>').join('') + '</div></fieldset>' : '';
  const action = noContent ? '<a class="primary action-link" href="/web/nmc-catalogue.html">Explore the NMC curriculum →</a> <a class="secondary action-link" href="/web/account.html">Set exam goals</a>'
    : '<a class="primary action-link study-start" data-study-start href="' + (hasWork ? '/web/medical.html?studyNow=' + studyMinutes : '/web/medical.html') + '">' + (hasWork ? 'Start ' + studyMinutes + ' min →' : 'Open Study →') + '</a>';
  const exam = state.exam;
  const scheduleHint = nextDue ? '<small>Next scheduled review: ' + escape(nextDue) + '</small>' : '';
  // ADR-213: what happened, Retry, and where to go instead.
  const error = state.error ? stateBlock({
    title: 'Some study information is unavailable.',
    detail: 'Part of your progress or review schedule did not load, usually because of a brief connection problem. Your saved answers are unaffected.',
    retry: { action: 'reload', label: 'Retry' },
    // The Study Now card above already links to Study, so the way out here is Library.
    links: [{ href: '/web/library.html', label: 'Open Library →' }]
  }) : '';
  // ADR-213: while loading, show the shape of the card instead of a "Loading…" line.
  const nextStep = state.loading
    ? '<div><span class="eyebrow">STUDY NOW</span><h2 id="study-next-title" class="mlos-sr-only">' + escape(heading) + '</h2>' + skeleton('next-step', 'Reading your saved progress and review schedule…') + '</div>'
    : '<div><span class="eyebrow">STUDY NOW</span><h2 id="study-next-title">' + escape(heading) + '</h2><p>' + escape(reason) + '</p>' + durations + action + (noContent ? '' : '<small>Study Now resumes unfinished work when available. Future reviews stay on their schedule.</small>') + scheduleHint + '</div>';
  const snapshot = state.loading
    ? skeleton('metrics')
    : '<div class="metrics"><div><strong>' + (due ?? '—') + '</strong><span>Due reviews</span></div><div><strong>' + (state.progress ? (p.attempts ?? 0) : '—') + '</strong><span>Saved attempts</span></div><div><strong>' + (state.questions?.length ?? '—') + '</strong><span>Reviewed questions</span></div></div>';
  return '<main id="main" class="home-page" tabindex="-1"><div class="page-heading"><div><span class="eyebrow">YOUR LEARNING WORKSPACE</span><h1>What should you study next?</h1><p>A clear next step, at your pace.</p></div></div><section class="hero study-next" id="study-next" aria-labelledby="study-next-title" aria-busy="' + state.loading + '">' + nextStep + '</section>' + error + '<div class="card-grid home-cards"><section class="panel learning-snapshot" aria-label="Learning snapshot">' + snapshot + '</section>' + (state.loading ? '' : calibrationHomeCard(state.calibration)) + '<section class="panel"><span class="eyebrow">NEURALVAULT</span><h2>Connect the concepts.</h2><p>Revisit a concept and keep your private notes alongside reviewed knowledge.</p><a class="secondary action-link" href="/web/vault.html">Open Vault →</a></section><section class="panel"><span class="eyebrow">EXAMS</span><h2>Practice the exam flow.</h2><p>' + (exam ? exam.ready ? 'Your reviewed question pool is ready for a full mock.' : 'Check available practice and full-mock readiness in Exams.' : 'Open Exams to check available practice.') + '</p><a class="secondary action-link" href="/web/exam.html">Open Exams →</a></section></div><p class="muted">Saved attempts show how much you have practised, not how well you know a topic.</p></main>';
}

function render() {
  globalThis.mlosNavigationAdmin = state.user && state.isAdmin === true;
  globalThis.dispatchEvent?.(new CustomEvent('mlos:access', { detail: { isAdmin: globalThis.mlosNavigationAdmin } }));
  const recovery = auth.currentUser()
    ? 'Your saved login is kept. Retry when the connection is available.'
    : 'This session is no longer available. Sign in again or retry.';
  app.innerHTML = state.user ? home() : signedOut() + (state.error ? stateBlock({
    title: 'Your workspace could not be loaded.',
    detail: recovery,
    retry: { action: 'reload', label: 'Retry' },
    links: [{ href: '/web/account.html', label: auth.currentUser() ? 'Open Account →' : 'Sign in again →' }]
  }) : '');
}

async function loadHome() {
  if (state.loading) return;
  state = { ...state, user: null, loading: true, progress: null, questions: null, revision: null, exam: null, calibration: null, isAdmin: false, error: null };
  try {
    const session = await auth.getSession();
    if (!session?.user) {
      state = { ...state, user: null, loading: false };
      render();
      return;
    }
    state = { ...state, user: auth.currentUser() || session.user, loading: true, progress: null, questions: null, revision: null, exam: null, calibration: null, isAdmin: false, error: null };
    render();
    const reads = await Promise.allSettled([cloud.progress(), cloud.questions('all'), cloud.due(15), cloud.examSimulatorReadiness('neet-pg:2026@1'), review.me(), cloud.answerCalibration()]);
    const operations = ['load_progress', 'load_questions', 'load_revision', 'load_exam', 'load_admin_status', 'load_answer_calibration'];
    reads.forEach((result, index) => {
      if (result.status === 'rejected') reportUnexpected(result.reason, operations[index]);
    });
    const [progress, questions, revision, exam, admin, calibration] = reads.map(result => result.status === 'fulfilled' ? result.value : null);
    const isAdmin = admin?.isAdmin === true;
    state = {
      ...state,
      loading: false,
      progress,
      questions: Array.isArray(questions?.questions) ? questions.questions : null,
      revision,
      exam,
      calibration,
      isAdmin,
      error: reads.slice(0, 4).some(result => result.status === 'rejected') ? 'home_projection_unavailable' : null
    };
  } catch (error) {
    reportUnexpected(error, 'load_home');
    state = { ...state, user: null, progress: null, questions: null, revision: null, exam: null, calibration: null, isAdmin: false, loading: false, error: error.code || error.message || 'beta_home_unavailable' };
  }
  render();
}

app.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  event.preventDefault();
  if (target.dataset.action === 'duration') {
    const minutes = Number(target.dataset.minutes);
    if (![5, 10, 15, 20, 30, 60, 120].includes(minutes)) return;
    studyMinutes = minutes;
    try { localStorage.setItem('mlos-study-duration-v1', String(minutes)); } catch { /* Optional UI preference. */ }
    app.querySelectorAll('[data-action="duration"]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.minutes) === minutes)));
    const start = app.querySelector('[data-study-start]');
    if (start) {
      start.href = '/web/medical.html?studyNow=' + minutes;
      start.textContent = 'Start ' + minutes + ' min →';
    }
  }
  if (target.dataset.action === 'reload') loadHome();
});

if (!['access_token', 'refresh_token', 'error', 'error_code', 'error_description'].some(key => authFragment.has(key))) loadHome();
