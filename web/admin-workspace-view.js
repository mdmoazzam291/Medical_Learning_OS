import { buildAdminActionInbox } from '../src/domain/admin-action-inbox.js';
import { escapeText } from './navigation-view.js';
import { ADMIN_PAGE, ADMIN_VIEW_REGISTRY, adminView, adminViewHref, adminViewFor as registryViewFor } from '../src/domain/admin-view-registry.js';

// ADR-237: the Admin views come from the registry. ADMIN_VIEWS stays as a
// derived export (the views on admin.html, each with its first anchor) until PR 6.
export const ADMIN_VIEWS = Object.freeze(ADMIN_VIEW_REGISTRY.filter(entry => entry.page === ADMIN_PAGE && entry.panels.length)
  .map(entry => Object.freeze({ id: entry.id, label: entry.title, anchor: (entry.hash || entry.oldHashes[0]).slice(1), panels: entry.panels })));
export function adminViewFor(hash = '') { return registryViewFor(ADMIN_PAGE, hash); }
const TWO_FACTOR_VIEWS = new Set(['overview', 'security']);
export function applyAdminWorkspace(app, hash, authorized, { focus = false } = {}) {
  const view = adminViewFor(hash), panels = [...app.querySelectorAll('[data-admin-panel]')];
  let visible = false, hiddenFocus = false;
  for (const panel of panels) {
    panel.hidden = authorized !== true || !view.panels.includes(panel.dataset.adminPanel);
    if (!panel.hidden) visible = true;
    else if (app.ownerDocument?.activeElement && panel.contains(app.ownerDocument.activeElement)) hiddenFocus = true;
  }
  app.dataset.adminView = view.id;
  // The two-factor reminder shows on Today and Admin security only.
  const banner = app.querySelector('#admin-mfa-banner');
  if (banner) banner.hidden = authorized !== true || !TWO_FACTOR_VIEWS.has(view.id);
  const status = app.querySelector('#admin-workspace-status');
  if (status) {
    status.hidden = authorized !== true || visible;
    const message = app.dataset.ownerState === 'unavailable'
      ? '<h2>Owner data unavailable</h2><p>' + escapeText(view.title) + ' could not be loaded. Other tools keep their existing access checks.</p><button type="button" class="secondary" data-owner-dashboard-retry>Retry owner data</button>'
      : '<p>Loading ' + escapeText(view.title) + '…</p>';
    if (!status.hidden && status.innerHTML !== message) status.innerHTML = message;
  }
  if (authorized === true) {
    const heading = app.querySelector('.page-heading h1');
    if (heading) { heading.textContent = view.title; if (focus || hiddenFocus) heading.focus({ preventScroll: true }); }
    const purpose = app.querySelector('#admin-view-purpose');
    if (purpose) purpose.textContent = view.purpose;
  }
  return view;
}
const observed = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : '—';
const metric = (label, value) => '<div class="owner-metric"><span>' + escapeText(label) + '</span><strong>' + escapeText(value) + '</strong></div>';
export function overviewMarkup(dashboard, alerts = null) {
  const inbox = buildAdminActionInbox(dashboard, { alerts });
  const critical = inbox.missing.includes('infrastructure alerts') ? '—' : inbox.actions.filter(action => action.kind === 'infrastructure' && action.priority === 0).length;
  const content = dashboard?.content || {};
  return '<div class="section-heading"><div><p class="card-label">Admin overview</p><h2>Platform at a glance</h2><p>Summary evidence and shortcuts. Open a tool to inspect details or perform an authorized action.</p></div></div>' +
    '<div class="owner-metrics">' + metric('Learners', observed(dashboard?.users?.total)) + metric('Questions', observed(content.questions)) + '</div>' +
    '<h3>Urgent actions</h3><div class="owner-metrics">' + metric('Learner reports', observed(content.openLearnerReports)) + metric('Unresolved rights', observed(content.unresolvedRights)) + metric('Critical alerts', critical) + '</div>' +
    (inbox.missing.length ? '<p class="muted">Not verified: ' + escapeText(inbox.missing.join(' · ')) + '. Unknown counts are shown as —.</p>' : '<p class="muted">Counts are separate signal families; they are not summed into a possibly duplicated total.</p>') +
    '<nav class="owner-summary-links" aria-label="Admin overview shortcuts">' + [['Action Inbox', '/web/admin.html#admin-actions'], ...['learners', 'inventory', 'health'].map(id => [adminView(id).title, adminViewHref(adminView(id))])].map(([label, href]) => '<a class="secondary action-link" href="' + href + '">' + escapeText(label) + ' →</a>').join('') + '</nav>';
}
