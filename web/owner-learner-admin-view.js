// ADR-242: learner search results and the learner administration card (moved from owner-console.js, unchanged).
import { typedConfirmField } from './admin-confirm.js';
import { escape, metric, dateTime } from './owner-console-format.js';

export function learnerSearchResults(learners) {
  if (!learners.length) return '<p class="muted">No matching learner identity.</p>';
  return `<div class="owner-search-results">${learners.map(learner => `<article><div><strong>${escape(learner.email || 'No email')}</strong>${learner.isAdmin === true ? '<span class="badge">Owner</span>' : ''}${learner.betaActive === true ? '<span class="badge">Beta</span>' : ''}${learner.isSuspended === true ? '<span class="badge">Suspended</span>' : ''}</div><p>${escape(learner.id || '')}</p><small>Created ${escape(dateTime(learner.createdAt))} · last sign-in ${escape(dateTime(learner.lastSignInAt))}</small><p><button class="secondary" type="button" data-owner-learner-id="${escape(learner.id || '')}">Manage learner</button></p></article>`).join('')}</div>`;
}

// ADR-240: the owner types the learner's email (or ID when there is no email) to confirm.
export function actionForm(action, title, confirmTarget, extra = '') {
  return `<form class="owner-action-form" data-action="${escape(action)}" data-field-errors><h4>${escape(title)}</h4>${extra}<label>Reason<textarea name="reason" minlength="10" maxlength="1000" required placeholder="Why is this change necessary?"></textarea></label>${typedConfirmField(confirmTarget.value, confirmTarget.what)}<button class="${action === 'suspend' || action === 'revoke_beta' || action === 'throttle' ? 'secondary' : 'primary'}" type="submit">${escape(title)}</button></form>`;
}

export function learnerDetailMarkup(payload) {
  const learner = payload?.learner || {};
  const audit = Array.isArray(payload?.audit) ? payload.audit : [];
  const ownerProtected = learner.isAdmin === true;
  const target = learner.email ? { value: learner.email, what: "the learner's email" } : { value: learner.id || '', what: "the learner's ID" };
  const betaExtra = '<label>Beta access until<input name="betaAccessUntil" type="datetime-local" required></label>';
  const suspendExtra = '<label>Suspension duration<select name="suspensionHours" required><option value="24">24 hours</option><option value="168">7 days</option><option value="720">30 days</option><option value="8760">1 year</option></select></label>';
  const throttleExtra = '<label>Throttle for<select name="throttleHours" required><option value="24">24 hours</option><option value="168">7 days</option><option value="720">30 days</option></select></label><label>New limit<select name="throttleFactor" required><option value="5">1/5 of normal</option><option value="10" selected>1/10 of normal</option><option value="50">1/50 of normal</option></select></label>';
  const actions = ownerProtected
    ? '<div class="review-packet"><strong>Owner account protected</strong><p class="muted">The singleton owner cannot be beta-mutated, suspended, restored or throttled through learner administration.</p></div>'
    : `<div class="owner-action-grid">${actionForm('grant_beta','Grant beta access',target,betaExtra)}${actionForm('revoke_beta','Revoke beta access',target)}${actionForm('suspend','Suspend account',target,suspendExtra)}${actionForm('restore','Restore account',target)}${actionForm('throttle','Throttle requests',target,throttleExtra)}${actionForm('unthrottle','Remove throttle',target)}</div>`;
  const history = audit.length
    ? `<div class="owner-audit-list">${audit.map(event => `<article><div><strong>${escape(event.action || '')}</strong><span>${escape(dateTime(event.createdAt))}</span></div><p>${escape(event.reason || '')}</p></article>`).join('')}</div>`
    : '<p class="muted">No owner administration events for this learner.</p>';
  return `<div class="owner-learner-detail" data-learner-id="${escape(learner.id || '')}"><div class="section-heading"><div><h3>${escape(learner.email || learner.id || 'Learner')}</h3><p>${escape(learner.id || '')}</p></div><div>${learner.betaActive === true ? '<span class="badge">Beta access</span>' : '<span class="badge">Standard access</span>'} ${learner.isSuspended === true ? '<span class="badge">Suspended</span>' : '<span class="badge">Can sign in</span>'}</div></div><div class="owner-metrics">${metric('Beta until', learner.betaActive ? dateTime(learner.betaAccessUntil) : 'None')}${metric('Suspended until', learner.isSuspended ? dateTime(learner.bannedUntil) : 'No')}${metric('Last sign-in', dateTime(learner.lastSignInAt))}</div>${actions}<h4>History</h4>${history}</div>`;
}
