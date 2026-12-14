import { escapeText } from './navigation-view.js';
import { ADMIN_PAGE, ADMIN_VIEW_REGISTRY, adminViewFor as registryViewFor } from '../src/domain/admin-view-registry.js';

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
// ADR-238: Today's markup (overviewMarkup) moved to /web/admin-today-view.js, which loads with owner-console.js.
