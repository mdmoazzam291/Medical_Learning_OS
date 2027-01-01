import { preparationAccountMarkup } from '/web/preparation-view.js';
import { calibrationRecordMarkup } from '/web/answer-calibration-view.js';
import { mountCharts } from '/web/chart-interaction.js';
import { createLearnerReturn } from '/web/auth-return.js';
import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudStudy } from '/src/adapters/cloud-study.js';
import { createCloudReview } from '/src/adapters/cloud-review.js';
import { cloudConfig } from '/web/cloud-config.js';
import { errorMonitor } from '/web/monitoring.js';
import '/web/account-two-factor.js';
import '/web/mfa-gate.js';
import { stateBlock } from '/web/learner-states.js';
import { showFieldError, clearFieldError } from '/web/form-fields.js';

const root = document.querySelector('#account-app');
const notice = document.querySelector('#notice');
let navigationStorage;
try { navigationStorage = sessionStorage; } catch { /* Sign-in can continue without optional return memory. */ }
const learnerReturn = createLearnerReturn({ storage: navigationStorage });
const callbackParams = new URLSearchParams(location.hash.slice(1));
learnerReturn.capture(location.search, callbackParams.has('access_token') || callbackParams.has('error'));

const escape = text => String(text).replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[c]));
const auth = createSupabaseAuth({ ...cloudConfig });
const cloud = createCloudStudy({ ...cloudConfig, auth });
const review = createCloudReview({ ...cloudConfig, auth });
let accountLoadGeneration = 0;
let preparationState = { profile:null, loading:true, saving:false, error:null };
const emptyProjectionErrors = () => ({ progress: null, questions: null, retention: null });
let state = { user: auth.currentUser(), loading: false, progress: null, questions: null, calibration: null, retentionConsent: null, retentionSaving: false, recoveryMode: false, isAdmin: false, reviewKinds: [], projectionErrors: emptyProjectionErrors() };

const OAUTH_RETURN_KEY = 'mlos-oauth-consent-return-v1';
const OAUTH_RETURN_MAX_AGE_MS = 10 * 60 * 1000;

function resumePendingOAuthConsent() {
  let pending = null;
  try { pending = JSON.parse(sessionStorage.getItem(OAUTH_RETURN_KEY) || 'null'); } catch {}
  try { sessionStorage.removeItem(OAUTH_RETURN_KEY); } catch { return false; }
  if (!pending || typeof pending.path !== 'string' || !Number.isFinite(Number(pending.createdAt))) return false;
  if (Date.now() - Number(pending.createdAt) > OAUTH_RETURN_MAX_AGE_MS || Number(pending.createdAt) > Date.now()) return false;
  let target;
  try { target = new URL(pending.path, window.location.origin); } catch { return false; }
  if (target.origin !== window.location.origin || target.pathname !== '/oauth/consent') return false;
  const id = target.searchParams.get('authorization_id');
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(String(id || ''))) return false;
  location.replace(target.pathname + '?authorization_id=' + encodeURIComponent(id));
  return true;
}

function announce(message) { notice.textContent = message; notice.hidden = false; }

function finishSignIn() {
  if (resumePendingOAuthConsent()) { learnerReturn.clear(); return; }
  const destination = learnerReturn.destination(location.search);
  learnerReturn.clear();
  location.replace(destination);
}
function reportUnexpected(error, operation) {
  const status = Number(error?.status || 0);
  if (!status || status >= 500) errorMonitor.capture(error, { component: 'account', operation, code: error?.code || null, status: status || null });
}
function projectionError(result) {
  if (result?.status !== 'rejected') return null;
  return result.reason?.code || result.reason?.message || 'projection_unavailable';
}
function signedOutState() {
  accountLoadGeneration += 1;
  preparationState = { profile:null, loading:false, saving:false, error:null };
  return { user: null, loading: false, progress: null, questions: null, calibration: null, retentionConsent: null, retentionSaving: false, recoveryMode: false, isAdmin: false, reviewKinds: [], projectionErrors: emptyProjectionErrors() };
}

function signedOut() {
  const redirectTo = new URL('/web/account.html', window.location.origin).href;
  const googleUrl = auth.oauthAuthorizeUrl('google', { redirectTo });
  return `<main id="main" class="account-page"><a class="text-button" href="/">← Back to app</a><div class="page-heading"><div><span class="eyebrow">ACCOUNT</span><h1>Sign in to Medretica.</h1><p>Your authenticated identity connects Study Now, reviewed medical questions, exams and NeuralVault across sessions.</p></div><span class="badge">BETA</span></div><section class="panel"><span class="eyebrow">ONE EMAIL · ONE LEARNER ACCOUNT</span><h2>Use Google or a password. Your learner history stays attached to the same verified email.</h2><p>If Google and email/password use the same verified email address, Supabase links them to one user instead of creating a second learner profile.</p></section><div class="two-column"><section class="panel"><h2>Sign in</h2><a class="primary action-link oauth-google" href="${escape(googleUrl)}">Continue with Google</a><p class="auth-divider"><span>or use email</span></p><form id="signin-form"><label>Email<input name="email" type="email" autocomplete="email" required></label><label>Password<input name="password" type="password" autocomplete="current-password" minlength="8" maxlength="128" required></label><button class="secondary" type="submit">Sign in with email</button></form><p class="auth-divider"><span>forgot password?</span></p><form id="recovery-request-form"><label>Email<input name="email" type="email" autocomplete="email" required></label><button class="text-button" type="submit">Send password reset link</button></form></section><section class="panel"><h2>Create learner account</h2><p>New email? Create it with a password. Already used Google with this email? Continue with Google first, then add password sign-in from Account. This avoids creating or guessing a second account.</p><form id="signup-form"><label>Email<input name="email" type="email" autocomplete="email" required></label><label>Password<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label><button class="secondary" type="submit">Create email account</button></form></section></div><section class="panel" id="sign-in-methods"><span class="eyebrow">SECURITY</span><h2>Admin authority is never carried by learner-facing credentials or browser metadata.</h2><p>Content approval is checked server-side against the single beta content-admin account. Learner accounts can study, annotate and report issues, but cannot approve or publish content.</p></section></main>`;
}

function retentionPilotPanel() {
  const consent = state.retentionConsent;
  if (!consent && state.loading && !state.projectionErrors.retention) {
    return '<section class="panel" id="research"><h2>Optional memory check</h2><p class="muted" role="status">Checking study availability…</p></section>';
  }
  if (!consent || state.projectionErrors.retention) {
    // ADR-232: Account empty and error states use the shared block.
    return '<section class="panel" id="research"><h2>Memory check study</h2>' + stateBlock({ compact: true, title: 'We couldn’t check whether this study is available.', detail: 'No memory check can be scheduled right now.', retry: { action: 'refresh', label: 'Retry account data' } }) + '</section>';
  }

  if (consent.availability === 'inactive') {
    return '<section class="panel" id="research"><h2>Memory check study: not active</h2><p>This optional study is not active. You can continue studying as usual.</p></section>';
  }

  const protocol = consent.protocol || {};
  const targetDays = Number(protocol.targetDays ?? 7);
  const windowStart = Number(protocol.windowStartDays ?? 6);
  const windowEnd = Number(protocol.windowEndDays ?? 8);
  const maxWeekly = Number(protocol.maxProbeAssignmentsPerLearnerPer7Days ?? 1);
  const maxTotal = Number(protocol.maxTotalAssignments ?? 20);
  const current = consent.optedIn === true;

  if (current) {
    return `<section class="panel" id="research"><div class="section-heading"><div><h2>Memory check study: joined</h2></div><span class="badge">OPTED IN</span></div><p>If you join, you may receive a different published question around day ${targetDays} (day ${windowStart}–${windowEnd}), after eligible study activity.</p><p>Limits: up to ${maxWeekly} check-ins per learner every 7 days and ${maxTotal} check-ins in total. These check-ins will never replace revision that is due or work on questions you got wrong.</p><p class="muted">Joining does not change your score or your learning progress estimates. You can leave the study at any time; this stops future check-ins.</p><button class="secondary" data-action="withdraw-retention" ${state.retentionSaving ? 'disabled aria-busy="true"' : ''}>${state.retentionSaving ? 'Saving…' : 'Leave the memory check study'}</button></section>`;
  }

  return `<section class="panel" id="research"><div class="section-heading"><div><h2>Help test whether learning survives delay.</h2></div><span class="badge">OPTIONAL</span></div><p>If you join, the study may later offer a different published question around day ${targetDays} (accepted window: day ${windowStart}–${windowEnd}) after eligible learning evidence.</p><p>Limits: up to ${maxWeekly} check-ins per learner every 7 days and ${maxTotal} check-ins in total. These check-ins will never replace revision that is due or work on questions you got wrong.</p><p class="muted">This study checks whether you remember material after a delay. It does not affect your score. Opting in does not activate a question by itself, and you may withdraw from future assignments.</p><form id="retention-optin-form"><label class="review-attestation"><input type="checkbox" name="attested" required> I choose to opt in to this optional memory check study under the protocol described above.</label><button class="secondary" type="submit" ${state.retentionSaving ? 'disabled aria-busy="true"' : ''}>${state.retentionSaving ? 'Saving…' : 'Opt in to memory check study'}</button></form></section>`;
}

function recoveryPasswordPanel() {
  if (!state.recoveryMode) return '';
  return `<section class="panel"><div class="section-heading"><div><h2>Choose a new password for this learner account.</h2></div><span class="badge">RECOVERY SESSION</span></div><p>This changes the password sign-in method only. Your account and all Medretica history stay unchanged.</p><form id="recovery-password-form" data-field-errors><label>New password<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label><label>Confirm password<input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label><button class="primary" type="submit">Set new password</button></form></section>`;
}

function signInMethodsPanel() {
  const providers = new Set(Array.isArray(state.user?.providers) ? state.user.providers : []);
  const hasGoogle = providers.has('google');
  const hasPassword = providers.has('email');

  const badges = [
    hasGoogle ? '<span class="badge">Google connected</span>' : '<span class="badge">Google not yet used</span>',
    hasPassword ? '<span class="badge">Email + password connected</span>' : '<span class="badge">Password not set</span>'
  ].join(' ');

  if (hasGoogle && hasPassword) {
    return `<section class="panel" id="sign-in-methods"><div class="section-heading"><div><h2>One learner account, two ways in.</h2></div><div>${badges}</div></div><p>You can sign in with Google or with this account's email and password. Both open the same learner ID, history, NeuralVault, revision state and exam evidence.</p></section>`;
  }

  if (hasGoogle && !hasPassword) {
    return `<section class="panel" id="sign-in-methods"><div class="section-heading"><div><h2>Add password sign-in to this Google account.</h2></div><div>${badges}</div></div><p>This does not create another account. It adds email/password authentication to the same verified learner identity.</p><form id="add-password-form" data-field-errors><label>New password<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label><label>Confirm password<input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label><button class="secondary" type="submit">Add password sign-in</button></form></section>`;
  }

  if (hasPassword && !hasGoogle) {
    return `<section class="panel" id="sign-in-methods"><div class="section-heading"><div><h2>Email + password is connected.</h2></div><div>${badges}</div></div><p>If you later choose Continue with Google using this same verified email, it connects to this same learner account. Your learning history stays together.</p></section>`;
  }

  return `<section class="panel" id="sign-in-methods"><h2>Identity details are refreshing.</h2><p>Your learning history remains securely linked to this account.</p></section>`;
}

function signedIn() {
  const p = state.progress;
  const count = Array.isArray(state.questions) ? state.questions.length : null;
  const degraded = Object.values(state.projectionErrors).some(Boolean);
  const body = state.loading
    ? '<p>Loading your learning account…</p>'
    : `<div class="metrics"><div><strong>${p ? (p.attempts ?? 0) : '—'}</strong><span>Recorded attempts</span></div><div><strong>${p ? (p.correct ?? 0) : '—'}</strong><span>Correct</span></div><div><strong>${count ?? '—'}</strong><span>Published questions</span></div></div>${degraded ? stateBlock({ compact: true, title: 'Some of your record couldn’t load.', detail: 'Your saved answers are unaffected. Try again.', retry: { action: 'refresh', label: 'Retry' } }) : ''}${calibrationRecordMarkup(state.calibration)}`;
  const admin = state.isAdmin
    ? `<section class="panel reviewer-access" id="account-admin"><div><h2>Content Admin Console</h2><p>This account is the beta content authority for Medical, References and Rights review. Learners do not receive these controls.</p></div><a class="secondary action-link" href="/web/admin.html">Open Admin Console →</a></section>`
    : '';
  const jumpNav = `<nav class="account-jump-nav" aria-label="Account sections"><a href="#account-record">Learning record</a><a href="#preparation-profile">Exam goals</a><a href="#sign-in-methods">Sign-in &amp; security</a><a href="#research">Memory study</a>${state.isAdmin ? '<a href="#account-admin">Admin</a>' : ''}</nav>`;
  const deleteMailto = `mailto:support@medretica.com?subject=${encodeURIComponent('Account deletion request — Medretica')}&body=${encodeURIComponent(`Please permanently delete my Medretica account and associated learning data.\n\nRegistered email: ${state.user?.email || ''}\nConfirmation: I understand that account deletion is permanent.`)}`;
  const privacyPanel = `<section class="panel" id="account-privacy"><h2>Privacy &amp; account deletion</h2><p>You can review how your data is handled or request permanent deletion of your account and server-held learning data. Clearing browser storage or uninstalling the app does not delete your server account.</p><p class="account-quick-links"><a class="secondary action-link" href="/web/delete-account.html">Delete account &amp; data →</a> <a class="text-button" href="${escape(deleteMailto)}">Email deletion request</a></p></section>`;
  return `<main id="main" class="account-page"><a class="text-button" href="/">← Back to app</a><div class="page-heading"><div><span class="eyebrow">ACCOUNT</span><h1>Your Medretica account.</h1><p>${escape(state.user?.email || 'Authenticated learner')}</p></div><button class="secondary" data-action="signout">Sign out</button></div><div class="account-layout">${jumpNav}<div class="account-sections"><section class="panel" id="account-record"><div class="section-heading"><h2>Learning record</h2><button class="text-button" data-action="refresh" ${state.loading ? 'disabled' : ''}>${state.loading ? 'Reloading…' : 'Reload'}</button></div>${body}<p class="account-quick-links"><a class="primary action-link" href="/">Home →</a> <a class="secondary action-link" href="/web/medical.html">Study →</a> <a class="secondary action-link" href="/web/exam.html">Exams →</a> <a class="secondary action-link" href="/web/vault.html">NeuralVault →</a></p><p class="muted">You only study questions that have been published for learners. Drafts never appear here.</p></section>${preparationAccountMarkup(preparationState)}${recoveryPasswordPanel()}<div class="two-column account-security-grid">${signInMethodsPanel()}<div id="account-two-factor"></div></div>${retentionPilotPanel()}${admin}${privacyPanel}<details class="panel account-governance"><summary>Content governance: learner and admin responsibilities</summary><p>Learners may report suspected errors. Only the server-authorized content admin can approve Medical, References, Rights, or research pair-validation evidence.</p></details></div></div></main>`;
}

function render() {
  globalThis.mlosNavigationAdmin = Boolean(state.user && state.isAdmin === true);
  globalThis.dispatchEvent?.(new CustomEvent('mlos:access', { detail: { isAdmin: globalThis.mlosNavigationAdmin } })); root.innerHTML = state.user ? signedIn() : signedOut(); mountCharts(root); }

async function loadReviewerAccess(generation, learnerId) {
  try {
    const me = await review.me();
    if (generation !== accountLoadGeneration || auth.currentUser()?.id !== learnerId || state.user?.id !== learnerId) return;
    state = {
      ...state,
      isAdmin: me?.isAdmin === true,
      reviewKinds: me?.isAdmin === true && Array.isArray(me?.reviewKinds) ? me.reviewKinds : []
    };
  } catch (error) {
    if (generation !== accountLoadGeneration || auth.currentUser()?.id !== learnerId || state.user?.id !== learnerId) return;
    state = { ...state, isAdmin: false, reviewKinds: [] };
    if (Number(error?.status || 0) >= 500) reportUnexpected(error, 'load_admin_access');
  }
}

// ADR-212: the newest load may stop early when the signed-in identity changed under it. It must still clear
// "Refreshing…" and redraw; otherwise the page keeps a disabled Refresh button with nothing left to finish it.
function settleAbandonedLoad(generation) {
  if (generation !== accountLoadGeneration) return;
  state = { ...state, loading: false };
  if (preparationState.loading) preparationState = { ...preparationState, loading: false };
  render();
}

async function loadCloud({ forceRefresh = false } = {}) {
  const withTimeout = (promise, timeoutMs, code) => {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(code), { code })), timeoutMs);
      })
    ]).finally(() => clearTimeout(timer));
  };
  const generation = ++accountLoadGeneration;
  let session;
  try {
    session = await auth.getSession({ forceRefresh });
  } catch (error) {
    if (generation !== accountLoadGeneration) return;
    reportUnexpected(error, 'refresh_session');
    state = signedOutState();
    render();
    announce(auth.currentUser()
      ? 'The connection failed. Your saved login is kept; retry when the connection is available.'
      : 'This session is no longer available. Sign in again.');
    return;
  }
  if (generation !== accountLoadGeneration) return;
  if (!session?.user) { state = signedOutState(); render(); return; }
  // ADR-212: this load is the newest one, so if it stops here it must clear any "Refreshing…" state left by an
  // older load it superseded; otherwise the page stays disabled forever.
  if (auth.currentUser()?.id !== session.user.id) { settleAbandonedLoad(generation); return; }
  if (state.user?.id !== session.user.id) {
    preparationState = {profile:null,loading:true,saving:false,error:null};
    state = {...state,progress:null,questions:null,calibration:null,retentionConsent:null,retentionSaving:false,recoveryMode:false,isAdmin:false,reviewKinds:[]};
  } else preparationState = {...preparationState,loading:true};
  state = { ...state, user: session.user, loading: true, projectionErrors: emptyProjectionErrors() }; render();

  let enrichedUser = auth.currentUser() || session.user;
  if (!Array.isArray(enrichedUser?.providers) || enrichedUser.providers.length === 0) {
    try { enrichedUser = await auth.refreshUser(); }
    catch (error) {
      if (Number(error?.status || 0) >= 500) reportUnexpected(error, 'refresh_identity_methods');
    }
  }

  const preparationRead = withTimeout(auth.preparationProfile(), 12000, 'preparation_profile_timeout');
  preparationRead.then(profile => {
    if (generation !== accountLoadGeneration || auth.currentUser()?.id !== session.user.id || state.user?.id !== session.user.id) return;
    preparationState = { ...preparationState, loading:false, error:null, profile };
    render();
  }, (error) => {
    if (generation !== accountLoadGeneration || auth.currentUser()?.id !== session.user.id || state.user?.id !== session.user.id) return;
    preparationState = { ...preparationState, loading:false, error:error?.code || 'preparation_unavailable' };
    render();
  });

  const [progressResult, questionsResult, retentionResult, calibrationResult] = await Promise.allSettled([
    cloud.progress(),
    cloud.questions('all'),
    cloud.retentionProbeConsent(),
    cloud.answerCalibration()
  ]);
  if (generation !== accountLoadGeneration) return;
  if (auth.currentUser()?.id !== session.user.id || state.user?.id !== session.user.id) { settleAbandonedLoad(generation); return; }
  const projectionErrors = {
    progress: projectionError(progressResult),
    questions: projectionError(questionsResult),
    retention: projectionError(retentionResult)
  };
  if (progressResult.status === 'rejected') reportUnexpected(progressResult.reason, 'load_progress');
  if (questionsResult.status === 'rejected') reportUnexpected(questionsResult.reason, 'load_questions');
  if (retentionResult.status === 'rejected') reportUnexpected(retentionResult.reason, 'load_retention_consent');
  // ADR-223: optional view; if it cannot load, the section is simply left out.
  if (calibrationResult.status === 'rejected') reportUnexpected(calibrationResult.reason, 'load_answer_calibration');

  state = {
    ...state,
    user: enrichedUser || auth.currentUser() || session.user,
    loading: false,
    progress: progressResult.status === 'fulfilled' ? progressResult.value : state.progress,
    questions: questionsResult.status === 'fulfilled' ? (questionsResult.value.questions || []) : state.questions,
    retentionConsent: retentionResult.status === 'fulfilled' ? retentionResult.value : state.retentionConsent,
    calibration: calibrationResult.status === 'fulfilled' ? calibrationResult.value : state.calibration,
    projectionErrors
  };
  await loadReviewerAccess(generation, session.user.id);
  if (generation !== accountLoadGeneration) return;
  if (auth.currentUser()?.id !== session.user.id || state.user?.id !== session.user.id) { settleAbandonedLoad(generation); return; }
  if (forceRefresh) {
    announce(Object.values(projectionErrors).some(Boolean)
      ? 'Reloaded, but part of your record is still missing. Try again later.'
      : 'Reloaded. Your record is up to date.');
  }
  render();
}

function applySessionPreference() {
  auth.setSessionPersistence(root.querySelector('input[name="remember"]')?.checked ?? true);
}

root.addEventListener('click', event => {
  if (event.target.closest('a.oauth-google')) {
    try { applySessionPreference(); }
    catch { event.preventDefault(); announce('This browser cannot save your session choice. Enable site storage and try again.'); }
    return;
  }
  const target = event.target.closest('[data-action]');
  if (!target) return;
  event.preventDefault();
  if (target.dataset.action === 'retry-preparation') { loadCloud(); return; }
  if (target.dataset.action === 'refresh') loadCloud({ forceRefresh: true });
  if (target.dataset.action === 'withdraw-retention') {
    (async () => {
      if (!state.retentionConsent?.protocol?.protocolSha256 || state.retentionSaving || state.projectionErrors.retention) return;
      state = { ...state, retentionSaving: true };
      render();
      try {
        await cloud.setRetentionProbeConsent({
          decision: 'withdraw',
          protocolSha256: state.retentionConsent.protocol.protocolSha256,
          attested: true
        });
        state = { ...state, retentionSaving: false, retentionConsent: await cloud.retentionProbeConsent(), projectionErrors: { ...state.projectionErrors, retention: null } };
        announce('Withdrawn. Future memory check questions remain disabled for this learner unless you opt in again.');
      } catch (error) {
        reportUnexpected(error, 'withdraw_retention_probe');
        state = { ...state, retentionSaving: false };
        announce(`Withdrawal was not recorded: ${error.code || error.message || 'retention_probe_consent_failed'}.`);
      }
      render();
    })();
  }
  if (target.dataset.action === 'signout') {
    (async () => { try { await auth.signOut(); } catch (error) { reportUnexpected(error, 'sign_out'); } state = signedOutState(); announce('Signed out.'); render(); })();
  }
});

root.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  if (form.id === 'signin-form') {
    (async () => {
      const submit = form.querySelector('button[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      submit.textContent = 'Signing in…';
      try { applySessionPreference(); await auth.signIn(data.get('email'), data.get('password')); finishSignIn(); }
      catch (error) {
        reportUnexpected(error, 'sign_in');
        announce(error.code === 'auth_storage_unavailable' ? 'Browser storage is unavailable. Enable site storage and retry sign-in.' : `Sign in failed: ${error.code || error.message || 'authentication_failed'}.`);
        submit.disabled = false;
        submit.textContent = 'Sign in with email';
      }
    })();
  }
  if (form.id === 'recovery-request-form') {
    (async () => {
      try {
        const redirectTo = new URL('/web/account.html', window.location.origin).href;
        await auth.sendPasswordRecovery(data.get('email'), { redirectTo });
        announce('If an account can receive password recovery for that email, a reset link has been sent.');
      } catch (error) {
        reportUnexpected(error, 'password_recovery_request');
        announce(`Password recovery request failed: ${error.code || error.message || 'recovery_request_failed'}.`);
      }
    })();
  }
  if (form.id === 'preparation-profile-form') {
    (async () => {
      if (preparationState.saving || preparationState.loading || !state.user) return;
      const learnerId = state.user.id, goal = String(data.get('preparationGoal'));
      const pathwayIds = goal === 'both' ? ['neet-pg','ini-cet'] : [goal];
      const profile = {schemaVersion:1,pathwayIds,primaryPathwayId:goal === 'both' ? String(data.get('primaryGoal')) : goal};
      preparationState = {...preparationState,saving:true,error:null}; render();
      try {
        const saved = await auth.setPreparationProfile(profile);
        if (state.user?.id !== learnerId || auth.currentUser()?.id !== learnerId) return;
        preparationState = {profile:saved,loading:false,saving:false,error:null};
        announce('Preparation goals saved to your account. Your learning history and unfinished sessions are kept.');
      } catch (error) {
        if (state.user?.id !== learnerId) return;
        preparationState = {...preparationState,saving:false,error:'preparation_save_failed'};
        announce('Preparation goals were not confirmed saved. Retry when connected.');
      }
      render();
    })();
  }
  if (form.id === 'retention-optin-form') {
    (async () => {
      if (!state.retentionConsent?.protocol?.protocolSha256 || state.retentionSaving || state.projectionErrors.retention) return;
      if (data.get('attested') !== 'on') {
        announce('Explicit opt-in confirmation is required.');
        return;
      }
      state = { ...state, retentionSaving: true };
      render();
      try {
        await cloud.setRetentionProbeConsent({
          decision: 'opt_in',
          protocolSha256: state.retentionConsent.protocol.protocolSha256,
          attested: true
        });
        state = { ...state, retentionSaving: false, retentionConsent: await cloud.retentionProbeConsent(), projectionErrors: { ...state.projectionErrors, retention: null } };
        announce('Opt-in recorded. No probe has been scheduled or activated.');
      } catch (error) {
        reportUnexpected(error, 'opt_in_retention_probe');
        state = { ...state, retentionSaving: false };
        announce(`Opt-in was not recorded: ${error.code || error.message || 'retention_probe_consent_failed'}.`);
      }
      render();
    })();
  }
  if (form.id === 'recovery-password-form') {
    (async () => {
      const password = String(data.get('password') || '');
      const confirmPassword = String(data.get('confirmPassword') || '');
      if (password !== confirmPassword) {
        showFieldError(form.elements.confirmPassword, 'Passwords do not match.');
        form.elements.confirmPassword.focus();
        announce('Passwords do not match.');
        return;
      }
      clearFieldError(form.elements.confirmPassword);
      try {
        const user = await auth.setPassword(password);
        state = { ...state, user, recoveryMode: false };
        render();
        announce('Password updated. Google and email/password still open this same learner account.');
      } catch (error) {
        reportUnexpected(error, 'complete_password_recovery');
        announce(`Password was not updated: ${error.code || error.message || 'password_update_failed'}.`);
      }
    })();
  }
  if (form.id === 'add-password-form') {
    (async () => {
      const password = String(data.get('password') || '');
      const confirmPassword = String(data.get('confirmPassword') || '');
      if (password !== confirmPassword) {
        showFieldError(form.elements.confirmPassword, 'Passwords do not match.');
        form.elements.confirmPassword.focus();
        announce('Passwords do not match.');
        return;
      }
      clearFieldError(form.elements.confirmPassword);
      try {
        const user = await auth.setPassword(password);
        state = { ...state, user };
        render();
        announce('Password sign-in added to this same learner account. You can now use Google or email/password.');
      } catch (error) {
        reportUnexpected(error, 'add_password_identity');
        const message = error.code === 'reauthentication_needed'
          ? 'Sign in again to refresh authentication, then add the password.'
          : (error.code || error.message || 'password_update_failed');
        announce(`Password sign-in was not added: ${message}.`);
      }
    })();
  }
  if (form.id === 'signup-form') {
    (async () => {
      try {
        const emailRedirectTo = new URL('/web/account.html', window.location.origin).href;
        applySessionPreference();
        const result = await auth.signUp(data.get('email'), data.get('password'), { emailRedirectTo });
        state.user = auth.currentUser();
        if (result.session) finishSignIn();
        else announce('If this is a new email, check your inbox to confirm it. If you previously used Google with this email, sign in with Google instead and add password sign-in from Account.');
      } catch (error) { reportUnexpected(error, 'sign_up'); announce(`Account creation failed: ${error.code || error.message || 'authentication_failed'}.`); }
    })();
  }
});

async function bootstrap() {
  try {
    const callback = await auth.consumeImplicitRedirect(window.location.href);
    if (callback.handled) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
      state.user = auth.currentUser();
      state.recoveryMode = callback.type === 'recovery';
      if (!state.recoveryMode) { finishSignIn(); return; }
      announce(callback.type === 'recovery'
        ? 'Recovery link verified. Choose a new password below.'
        : 'Signed in. Your cloud learner session is connected.');
    }
  } catch (error) {
    reportUnexpected(error, 'confirmation_callback');
    if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
    announce(`Email confirmation failed: ${error.code || error.message || 'authentication_failed'}.`);
  }
  if (state.user && !state.recoveryMode && resumePendingOAuthConsent()) return;
  if (state.user) await loadCloud();
  else render();
}

render();
bootstrap();
