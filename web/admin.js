import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudReview } from '/src/adapters/cloud-review.js';
import { cloudConfig } from '/web/cloud-config.js';
import { errorMonitor } from '/web/monitoring.js';
import { adminAssuranceDecision } from '/src/domain/admin-assurance.js';
// ADR-242: the research gate and two-factor markup live in their own modules.
import { researchWorkspace } from '/web/admin-research-view.js';
import { mfaChallengeScreen, mfaEnrollScreen, mfaBanner, securityPanel } from '/web/admin-mfa-view.js';

const root = document.querySelector('#admin-app');
const notice = document.querySelector('#notice');
const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const auth = createSupabaseAuth({ ...cloudConfig });
const review = createCloudReview({ ...cloudConfig, auth });

let adminLoad = 0;
let state = {
  user: auth.currentUser(),
  isAdmin: false,
  reviewKinds: [],
  pairs: [],
  researchGate: null,
  loading: false,
  submitting: false,
  error: null,
  // Two-factor state: null (unknown) | { mode: 'ok'|'recommend'|'challenge'|'enroll', aal, factors, enrollment }
  mfa: null
};

function announce(message) {
  notice.textContent = message;
  notice.hidden = false;
}

function reportUnexpected(error, operation) {
  const status = Number(error?.status || 0);
  if (!status || status >= 500) {
    errorMonitor.capture(error, { component: 'admin-console', operation, code: error?.code || null, status: status || null });
  }
}

function signedOut() {
  return '<main id="main" class="account-page"><a class="text-button" href="/">← App</a><div class="page-heading"><div><span class="eyebrow">Admin</span><h1>Sign in with the content-admin account.</h1><p>Admin authority is verified on the server. Learner accounts cannot open review queues or approve content.</p></div></div><section class="panel"><a class="primary action-link" href="/web/account.html">Open sign in →</a></section></main>';
}

function restricted() {
  return '<main id="main" class="account-page"><a class="text-button" href="/">← App</a><div class="page-heading"><div><span class="eyebrow">Admin</span><h1>Admin access only.</h1><p>This authenticated account is a learner account and has no content approval authority.</p></div></div><section class="panel"><a class="secondary action-link" href="/web/account.html">Account →</a></section></main>';
}

function adminHome() {
  // ADR-237: one page header (title, purpose, Updated and Refresh). "Signed in as" and
  // the review gates show once, at the foot of the Admin menu.
  root.dataset.adminEmail = state.user?.email || '';
  root.dataset.adminGates = state.reviewKinds.join(', ');
  return '<div class="shell"><div class="workspace"><main id="main" tabindex="-1"><div class="page-heading admin-page-header"><div><h1 tabindex="-1">Overview</h1><p id="admin-view-purpose" class="admin-purpose"></p></div><div class="admin-header-tools"><span id="admin-updated" class="admin-updated" hidden></span><button type="button" class="secondary admin-header-jump" data-admin-jump aria-keyshortcuts="Control+K Meta+K">Jump to</button><button type="button" class="secondary" data-admin-refresh data-owner-dashboard-retry>Refresh</button></div></div>' + mfaBanner(state) + '<section id="admin-workspace-status" class="panel" role="status" hidden></section><div data-admin-panel="research" hidden>' + researchWorkspace(state) + '</div><div data-admin-panel="security" hidden>' + securityPanel(state) + '</div></main></div></div>';
}

function render() {
  globalThis.mlosNavigationAdmin = Boolean(state.user && state.isAdmin === true);
  globalThis.dispatchEvent?.(new CustomEvent('mlos:access', { detail: { isAdmin: globalThis.mlosNavigationAdmin } }));
  if (!state.user) root.innerHTML = signedOut();
  else if (state.mfa?.mode === 'challenge') root.innerHTML = mfaChallengeScreen(state);
  else if (!state.isAdmin) root.innerHTML = state.loading ? '<main id="main" class="account-page"><h1>Verifying Admin access…</h1><p>Owner controls remain unavailable until the server confirms access.</p></main>' : state.accessUnavailable ? '<main id="main" class="account-page"><h1>Admin access unavailable</h1><p>Server access verification could not be completed. Owner controls remain unavailable.</p><button class="secondary" data-action="reload">Retry</button></main>' : restricted();
  else if (state.mfa?.mode === 'enroll') root.innerHTML = mfaEnrollScreen(state);
  else {
    const research = root.querySelector?.('[data-admin-panel="research"]');
    if (research) {
      research.innerHTML = researchWorkspace(state);
      const security = root.querySelector?.('[data-admin-panel="security"]');
      if (security && security !== research) security.innerHTML = securityPanel(state);
      const banner = root.querySelector?.('#admin-mfa-banner');
      if (banner && banner !== research && state.mfa?.mode !== 'recommend') banner.remove();
    }
    else root.innerHTML = adminHome();
  }
  globalThis.dispatchEvent?.(new CustomEvent('mlos:admin-ready'));
}

async function loadAdmin() {
  const loading = ++adminLoad;
  if (!state.user) { render(); return; }
  state = { ...state, isAdmin: false, reviewKinds: [], pairs: [], researchGate: null, loading: true, error: null, accessUnavailable: false, mfa: null };
  render();
  try {
    const session = await auth.getSession();
    if (loading !== adminLoad) return;
    if (!session?.user) {
      state = { ...state, user: null, loading: false, isAdmin: false, reviewKinds: [], pairs: [], researchGate: null };
      render();
      return;
    }
    const me = await review.me();
    if (loading !== adminLoad) return;
    if (me?.isAdmin !== true) {
      state = { ...state, user: auth.currentUser() || session.user, loading: false, isAdmin: false, reviewKinds: [], pairs: [], researchGate: null };
      render();
      return;
    }
    // Two-factor gate. The server enforces the same rule; this only avoids
    // rendering owner tools that would all fail with admin_mfa_required.
    let mfaStatus = null;
    try { mfaStatus = await auth.mfaStatus(); }
    catch (error) { reportUnexpected(error, 'mfa_status'); }
    if (loading !== adminLoad) return;
    if (mfaStatus) {
      const decision = adminAssuranceDecision({ aal: mfaStatus.aal, factors: mfaStatus.factors });
      if (!decision.allowed) {
        state = { ...state, user: auth.currentUser() || session.user, loading: false, isAdmin: false, mfa: { mode: 'challenge', aal: mfaStatus.aal, factors: mfaStatus.factors } };
        render();
        return;
      }
      state = { ...state, mfa: { mode: decision.enrollmentRecommended ? 'recommend' : 'ok', aal: mfaStatus.aal, factors: mfaStatus.factors } };
    } else state = { ...state, mfa: null };
    state = { ...state, isAdmin: true, reviewKinds: Array.isArray(me.reviewKinds) ? me.reviewKinds : [] };
    render();
    const result = await review.transferPairs();
    if (loading !== adminLoad) return;
    state = {
      ...state,
      user: auth.currentUser() || session.user,
      loading: false,
      isAdmin: true,
      reviewKinds: Array.isArray(me.reviewKinds) ? me.reviewKinds : [],
      pairs: Array.isArray(result?.pairs) ? result.pairs : [],
      researchGate: result?.researchGate || null,
      error: null
    };
  } catch (error) {
    if (loading !== adminLoad) return;
    reportUnexpected(error, 'load_admin');
    state = {
      ...state, loading: false, error: error.code || error.message || 'admin_console_unavailable',
      accessUnavailable: !state.isAdmin && ![401, 403].includes(Number(error?.status)),
      ...([401, 403].includes(Number(error?.status)) ? { isAdmin: false, reviewKinds: [], pairs: [], researchGate: null } : {}),
      ...(Number(error?.status) === 401 ? { user: null } : {})
    };
  }
  render();
}

// Only this module's own buttons. The owner console's learner action forms also carry
// data-action (suspend, restore and so on); cancelling their submit button's click here
// stopped those forms from submitting (ADR-240).
const ADMIN_SHELL_ACTIONS = new Set(['reload', 'mfa-setup', 'mfa-cancel', 'mfa-remove']);
root.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target || !ADMIN_SHELL_ACTIONS.has(target.dataset.action)) return;
  event.preventDefault();
  if (target.dataset.action === 'reload') loadAdmin();
  if (target.dataset.action === 'mfa-setup') { state = { ...state, mfa: { ...(state.mfa || {}), mode: 'enroll', enrollment: null } }; render(); }
  if (target.dataset.action === 'mfa-cancel') {
    const pending = state.mfa?.enrollment?.factorId;
    (async () => {
      if (pending) { try { await auth.mfaUnenroll(pending); } catch (error) { reportUnexpected(error, 'mfa_cancel_unenroll'); } }
      await loadAdmin();
    })();
  }
  if (target.dataset.action === 'mfa-remove') {
    const factorId = target.dataset.factorId;
    if (!factorId || !globalThis.confirm?.('Remove this two-factor device? Your other enrolled device will still be required.')) return;
    (async () => {
      try { await auth.mfaUnenroll(factorId); announce('Two-factor device removed.'); }
      catch (error) { reportUnexpected(error, 'mfa_remove'); announce('Device was not removed: ' + (error.code || 'mfa_remove_failed') + '.'); }
      await loadAdmin();
    })();
  }
});

function mfaSubmit(event) {
  const verify = event.target.closest('.admin-mfa-verify-form, .admin-mfa-enroll-verify');
  const start = event.target.closest('.admin-mfa-enroll-start');
  if (!verify && !start) return false;
  event.preventDefault();
  if (state.submitting) return true;
  const data = new FormData(verify || start);
  state.submitting = true;
  render();
  (async () => {
    try {
      if (start) {
        // Stale unverified factors block a new enrolment; they grant nothing, so remove them first.
        for (const factor of (state.mfa?.factors || []).filter(item => item.status !== 'verified')) {
          try { await auth.mfaUnenroll(factor.id); } catch (error) { reportUnexpected(error, 'mfa_clear_unverified'); }
        }
        const name = String(data.get('friendlyName') || 'Authenticator').trim() + ' · ' + new Date().toISOString().slice(0, 10);
        const enrollment = await auth.mfaEnrollTotp(name);
        state = { ...state, submitting: false, mfa: { ...(state.mfa || {}), mode: 'enroll', enrollment } };
        render();
        return;
      }
      await auth.mfaVerify(String(data.get('factorId') || ''), String(data.get('code') || ''));
      state.submitting = false;
      await loadAdmin();
      announce(verify.classList.contains('admin-mfa-enroll-verify') ? 'Two-factor sign-in is on for this admin account.' : 'Code verified.');
    } catch (error) {
      if (Number(error?.status || 0) >= 500 || !error?.status) reportUnexpected(error, start ? 'mfa_enroll' : 'mfa_verify');
      state.submitting = false;
      render();
      const code = error?.code || error?.message || 'mfa_failed';
      announce(['invalid_mfa_code', 'mfa_verification_failed', 'invalid_credentials'].includes(code) || Number(error?.status) === 422
        ? 'That code did not work. Wait for a fresh code and try again.'
        : 'Two-factor step failed: ' + code + '.');
    }
  })();
  return true;
}

root.addEventListener('submit', event => {
  if (mfaSubmit(event)) return;
  const authorizationForm = event.target.closest('.activation-authorization-form, .activation-revoke-form');
  if (authorizationForm) {
    event.preventDefault();
    if (state.submitting) return;
    const data = new FormData(authorizationForm);
    const authorize = authorizationForm.classList.contains('activation-authorization-form');
    let authorizationValidUntil = null;
    if (authorize) {
      const raw = String(data.get('authorizationValidUntil') || '');
      const parsed = new Date(raw);
      if (!raw || Number.isNaN(parsed.getTime())) {
        announce('Choose a valid authorization end time.');
        return;
      }
      authorizationValidUntil = parsed.toISOString();
    }
    state.submitting = true;
    render();
    (async () => {
      try {
        await review.retentionProbeAuthorization({
          decision: authorize ? 'authorize' : 'revoke',
          pairValidationId: authorizationForm.dataset.pairValidationId,
          protocolSha256: authorizationForm.dataset.protocolSha256,
          maxTotalAssignments: authorize ? Number(data.get('maxTotalAssignments')) : null,
          maxAssignmentsPerLearnerPer7Days: authorize ? Number(authorizationForm.dataset.maxPerLearner || 1) : null,
          authorizationValidUntil,
          rationale: data.get('rationale'),
          attested: data.get('attested') === 'on'
        });
        state.submitting = false;
        await loadAdmin();
        announce(authorize
          ? 'Bounded activation authorization recorded. Probe scheduling remains disabled.'
          : 'Activation authorization revoked. Probe scheduling remains disabled.');
      } catch (error) {
        reportUnexpected(error, authorize ? 'authorize_retention_probe' : 'revoke_retention_probe_authorization');
        state.submitting = false;
        render();
        announce('Authorization event was not recorded: ' + (error.code || error.message || 'authorization_failed') + '.');
      }
    })();
    return;
  }

  const form = event.target.closest('.transfer-pair-form');
  if (!form) return;
  event.preventDefault();
  if (state.submitting) return;
  const data = new FormData(form);
  state.submitting = true;
  render();
  (async () => {
    try {
      const result = await review.validateTransferPair({
        questionVersionA: form.dataset.a,
        questionVersionB: form.dataset.b,
        decision: data.get('decision'),
        surfaceNovelty: data.get('surfaceNovelty'),
        constructAlignment: data.get('constructAlignment'),
        reasoningAlignment: data.get('reasoningAlignment'),
        difficultyComparability: data.get('difficultyComparability'),
        cueOverlapRisk: data.get('cueOverlapRisk'),
        retentionProbeComparable: data.get('retentionProbeComparable') === 'on',
        notes: data.get('notes'),
        attested: data.get('attested') === 'on'
      });
      announce('Pair validation recorded immutably. Probe activation remains disabled.');
      state.submitting = false;
      await loadAdmin();
      if (result?.receipt?.retention_probe_comparable === true) {
        announce('Pair validated as retention-probe comparable. Learner opt-in and separate activation authorization are still required.');
      }
    } catch (error) {
      reportUnexpected(error, 'validate_transfer_pair');
      state.submitting = false;
      render();
      announce('Pair validation was not recorded: ' + (error.code || error.message || 'validation_failed') + '.');
    }
  })();
});

render();
loadAdmin();
