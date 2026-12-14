// ADR-242: the Admin two-factor screens and the Admin security panel (moved from admin.js; they now
// take the console state as an argument, otherwise unchanged).
import { verifiedTotpFactors } from '../src/domain/admin-assurance.js';
import { escape } from './admin-research-view.js';

export function mfaChallengeScreen(state) {
  const factors = verifiedTotpFactors(state.mfa?.factors);
  const options = factors.map((factor, index) => '<option value="' + escape(factor.id) + '"' + (index === 0 ? ' selected' : '') + '>' + escape(factor.friendlyName || 'Authenticator ' + (index + 1)) + '</option>').join('');
  return '<main id="main" class="account-page"><a class="text-button" href="/">← App</a><div class="page-heading"><div><span class="eyebrow">ADMIN CONSOLE · TWO-FACTOR</span><h1>Enter your authenticator code.</h1><p>This admin account is protected by two-factor sign-in. Owner tools stay locked until the 6-digit code is verified.</p></div></div>' +
    '<section class="panel"><form class="admin-mfa-verify-form" autocomplete="off">' +
    (factors.length > 1 ? '<label>Device<select name="factorId">' + options + '</select></label>' : '<input type="hidden" name="factorId" value="' + escape(factors[0]?.id || '') + '">') +
    '<label>6-digit code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required autofocus></label>' +
    '<button class="primary" type="submit"' + (state.submitting ? ' disabled' : '') + '>Verify and open admin</button></form>' +
    '<p class="muted">Lost the device? Use another enrolled device, or remove the factor from the Supabase dashboard (Authentication → Users) and enrol again.</p></section></main>';
}

export function mfaEnrollScreen(state) {
  const enrollment = state.mfa?.enrollment;
  if (!enrollment) {
    return '<main id="main" class="account-page"><div class="page-heading"><div><span class="eyebrow">Admin security</span><h1>Set up two-factor sign-in.</h1><p>Use an authenticator app on your phone (iPhone Passwords, Google Authenticator, Microsoft Authenticator or similar). After setup, every admin sign-in will ask for a 6-digit code.</p></div></div>' +
      '<section class="panel"><form class="admin-mfa-enroll-start" autocomplete="off"><label>Device name<input name="friendlyName" maxlength="60" value="iPhone" required></label>' +
      '<div class="review-actions"><button class="primary" type="submit"' + (state.submitting ? ' disabled' : '') + '>Create setup code</button> <button class="secondary" type="button" data-action="mfa-cancel">Not now</button></div></form></section></main>';
  }
  return '<main id="main" class="account-page"><div class="page-heading"><div><span class="eyebrow">ADMIN SECURITY · STEP 2 OF 2</span><h1>Add Medretica to your authenticator.</h1><p>On this iPhone or iPad, tap the setup link. Otherwise type the setup key into the authenticator app by hand. (No QR image is shown: the site security policy blocks inline images.)</p></div></div>' +
    '<section class="panel"><p><a class="primary action-link" href="' + escape(enrollment.uri) + '">Open in authenticator app</a></p>' +
    '<p>Setup key: <code class="admin-mfa-secret">' + escape(enrollment.secret) + '</code></p>' +
    '<form class="admin-mfa-enroll-verify" autocomplete="off"><input type="hidden" name="factorId" value="' + escape(enrollment.factorId) + '">' +
    '<label>Enter the 6-digit code the app now shows<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required></label>' +
    '<div class="review-actions"><button class="primary" type="submit"' + (state.submitting ? ' disabled' : '') + '>Verify and turn on two-factor</button> <button class="secondary" type="button" data-action="mfa-cancel">Cancel setup</button></div></form>' +
    '<p class="muted">Tip: after this works, add a second device (for example your iPad) from Admin Security so losing one phone does not lock you out.</p></section></main>';
}

export function mfaBanner(state) {
  if (state.mfa?.mode !== 'recommend') return '';
  return '<section class="panel" id="admin-mfa-banner" role="status"><div class="section-heading"><div><h2>Turn on two-factor sign-in for this admin account.</h2><p>Right now a password alone opens learner suspensions, feature gates and content tools.</p></div><button class="primary" type="button" data-action="mfa-setup">Set up two-factor</button></div></section>';
}

export function securityPanel(state) {
  const factors = Array.isArray(state.mfa?.factors) ? state.mfa.factors : [];
  const verified = verifiedTotpFactors(factors);
  const rows = verified.length
    ? '<ul>' + verified.map(factor => '<li><strong>' + escape(factor.friendlyName || 'Authenticator') + '</strong> · added ' + escape(factor.createdAt ? new Date(factor.createdAt).toLocaleDateString() : 'unknown date') +
        (verified.length > 1 ? ' <button class="text-button" type="button" data-action="mfa-remove" data-factor-id="' + escape(factor.id) + '">Remove</button>' : '') + '</li>').join('') + '</ul>'
    : '<p>No two-factor device is enrolled.</p>';
  const status = state.mfa === null ? 'Not verified' : verified.length ? (state.mfa.aal === 'aal2' ? 'On · this session verified' : 'On') : 'Off';
  return '<section class="panel" id="admin-security"><div class="section-heading"><div><h2>Two-factor sign-in: ' + escape(status) + '</h2><p>Enforced on the server for every admin API once a device is enrolled. The last device cannot be removed here, so you cannot lock yourself out by accident.</p></div>' +
    '<button class="secondary" type="button" data-action="mfa-setup">' + (verified.length ? 'Add another device' : 'Set up two-factor') + '</button></div>' + rows + '</section>';
}
