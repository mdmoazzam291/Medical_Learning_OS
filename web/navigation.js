import { navigationFor, routeIdentity, preferenceStore, canSwitchLibraryView, canonicalPagePath, isAdminRouteHref } from '/src/domain/app-navigation.js';
import { navigationMarkup, flyoutMarkup, workspaceMenuMarkup, isPublicGuestNavigation } from '/web/navigation-view.js';
import { mutatePreference } from '/web/navigation-preferences.js';
import { resolveAdminAccess } from '/web/navigation-access.js';
import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudReview } from '/src/adapters/cloud-review.js';
import { cloudConfig } from '/web/cloud-config.js';
import '/web/phone-navigation.js';
// ADR-234: error text under the field for forms marked data-field-errors.
import '/web/form-fields.js';
// ADR-251: the reviewer page sets this flag when the signed-in account is a Founding Reviewer.
const reviewerFlag = () => { try { return globalThis.localStorage?.getItem('mlos-reviewer-v1') === '1'; } catch { return false; } };
const store = preferenceStore();
const navigationAuth = createSupabaseAuth(cloudConfig);
// ADR-215: the same width ranges as the CSS (ADR-214). Phone below 600px; small tablet 600–899px.
const isPhoneWidth = () => innerWidth < 600, isCompactWidth = () => innerWidth < 900;
let compact = isCompactWidth(), phone = isPhoneWidth(), drawerOpen = false;
let workspaceOpener = null, workspaceMaster = null, workspaceReturnFocus = null;
let navigationUser = navigationAuth.currentUser();
const expanded = () => compact ? drawerOpen : prefs.expanded;
let prefs = store.read(), identity = routeIdentity(location.pathname, location.search, location.hash), isAdmin = globalThis.mlosNavigationAdmin === true, opener = null;
let searchQuery = (new URLSearchParams(location.search).get('search') || '').slice(0, 300);
let accessRead = 0;
let lastAdminTarget = null, lastAdminHash = '';
function restoreAdminTarget(event) {
  const page = canonicalPagePath(location.pathname);
  if (!isAdmin || !['/web/admin.html', '/web/content-import.html'].includes(page)) { lastAdminTarget = null; lastAdminHash = ''; return; }
  if (!location.hash && event?.detail?.explicit === true) {
    const main = document.getElementById('main');
    if (page === '/web/content-import.html' || main?.closest('#admin-app')) main?.scrollIntoView({ block: 'start' });
    lastAdminTarget = null; lastAdminHash = ''; return;
  }
  const allowed = location.hash && isAdminRouteHref(page + location.hash);
  if (!allowed) { lastAdminTarget = null; lastAdminHash = ''; return; }
  const target = document.getElementById(location.hash.slice(1));
  if (!target || (page === '/web/admin.html' && !target.closest('#admin-app')) || (target === lastAdminTarget && location.hash === lastAdminHash && event?.detail?.layoutChanged !== true && event?.detail?.explicit !== true)) return;
  target.scrollIntoView({ block: 'start' });
  lastAdminTarget = target; lastAdminHash = location.hash;
}
const shell = document.createElement('div');
shell.id = 'mlos-navigation';
// The page's "Skip to content" link stays first in the tab order, before the header.
const skipLink = document.querySelector('body > a.skip');
if (typeof skipLink?.after === 'function') skipLink.after(shell); else document.body.prepend(shell);
document.body.classList.add('mlos-app');
// UI round 4 U2: light/dark and palette switches crossfade (200ms, see ui-foundation.css) where the browser
// supports view transitions and the learner has not asked for reduced motion; otherwise they switch at once.
function withViewTransition(update) {
  let reduce = false;
  try { reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true; } catch { reduce = false; }
  if (reduce || typeof document.startViewTransition !== 'function') { update(); return; }
  try { document.startViewTransition(update); } catch { update(); }
}
function applyAppearance() {
  document.documentElement.dataset.appearance = prefs.theme;
  document.documentElement.dataset.palette = prefs.palette;
  document.documentElement.dataset.surfaceStyle = prefs.surfaceStyle;
  document.body.dataset.rail = phone && expanded() ? 'expanded' : 'collapsed';
  document.body.dataset.drawer = phone && drawerOpen ? 'open' : 'closed';
  document.body.dataset.navigationLayout = phone ? 'phone' : 'top';
  document.body.dataset.adminWorkspace = identity.master === 'admin' && isAdmin && Boolean(navigationAuth.currentUser()) ? 'true' : 'false';
  document.body.dataset.navigationMemory = store.persistence;
  document.body.dataset.publicNavigation = isPublicGuestNavigation(Boolean(navigationAuth.currentUser()), location.pathname + location.search) ? 'true' : 'false';
}
function render(focusSelector, captureSearch = true) {
  const input = shell.querySelector('#mlos-global-search'), hadSearchFocus = document.activeElement === input;
  if (input && captureSearch) searchQuery = input.value;
  closeWorkspaceMenu();
  applyAppearance();
  navigationUser = navigationAuth.currentUser();
  shell.innerHTML = navigationMarkup({ ...identity, prefs: { ...prefs, expanded: expanded() }, isAdmin, isReviewer: Boolean(navigationUser) && reviewerFlag(), signedIn: Boolean(navigationUser), userEmail: navigationUser?.email || '', phone, currentHref: location.pathname + location.search + location.hash });
  const nextSearch = shell.querySelector('#mlos-global-search');
  if (nextSearch) nextSearch.value = searchQuery;
  opener = null;
  syncDrawerAccessibility();
  window.dispatchEvent(new CustomEvent('mlos:navigation-rendered', { detail: { learnerId: navigationUser?.id || '' } }));
  if (focusSelector) shell.querySelector(focusSelector)?.focus();
  else if (hadSearchFocus) shell.querySelector('#mlos-global-search')?.focus();
}
function syncDrawerAccessibility() {
  const modal = !isPublicGuestNavigation(Boolean(navigationAuth.currentUser()), location.pathname + location.search) && phone && drawerOpen;
  const panel = shell.querySelector('#mlos-panel');
  if (modal) { panel?.setAttribute?.('role', 'dialog'); panel?.setAttribute?.('aria-modal', 'false'); }
  for (const node of document.body.children || []) {
    if (node === shell || ['SCRIPT', 'STYLE', 'LINK'].includes(node.tagName)) continue;
    // Preserve pre-existing inert state rather than enabling unrelated content on dismissal.
    if (modal && !node.hasAttribute('data-mlos-inert')) {
      node.dataset.mlosInert = node.inert ? 'kept' : 'added'; node.inert = true;
    } else if (!modal && node.hasAttribute('data-mlos-inert')) {
      if (node.dataset.mlosInert === 'added') node.inert = false;
      delete node.dataset.mlosInert;
    }
  }
}
function closePublicMenu(restoreFocus = false) {
  const menu = shell.querySelector('.mlos-public-menu');
  if (!menu?.open) return;
  menu.open = false;
  if (restoreFocus) menu.querySelector('summary')?.focus();
}
function closeAccount(restoreFocus = false) {
  const account = shell.querySelector('.mlos-account');
  if (!account?.open) return;
  account.open = false;
  if (restoreFocus) account.querySelector?.('summary')?.focus();
}
function closeDrawer(restoreFocus = false) {
  if (!compact || !drawerOpen) return;
  drawerOpen = false; render(restoreFocus ? '[data-rail]' : undefined);
}
function save(action) { prefs = mutatePreference(store, action, next => { prefs = next; applyAppearance(); window.dispatchEvent(new CustomEvent('mlos:preferences', { detail: { prefs: next } })); }); }
function closeFlyout(restoreFocus = false) {
  const flyout = shell.querySelector('#mlos-flyout'); if (flyout) flyout.hidden = true;
  shell.querySelectorAll('[data-flyout]').forEach(button => button.setAttribute('aria-expanded', 'false'));
  if (restoreFocus) opener?.focus();
  opener = null;
}
function closeWorkspaceMenu(restoreFocus = false) {
  const menu = shell.querySelector('#mlos-workspace-menu');
  if (menu) menu.hidden = true;
  workspaceOpener?.setAttribute?.('aria-expanded', 'false');
  if (workspaceReturnFocus?.dataset?.workspaceMenu) workspaceReturnFocus.setAttribute?.('aria-expanded', 'false');
  if (restoreFocus && workspaceOpener) workspaceReturnFocus?.focus?.();
  workspaceOpener = null; workspaceMaster = null; workspaceReturnFocus = null;
}
function positionWorkspaceMenu() {
  const menu = shell.querySelector('#mlos-workspace-menu');
  if (!menu || !workspaceOpener || !menu.style) return;
  const rect = workspaceReturnFocus?.getBoundingClientRect?.();
  if (!rect) return;
  const width = Math.min(380, innerWidth - 24);
  const top = Math.max(60, rect.bottom + 6);
  menu.style.width = width + 'px';
  menu.style.left = Math.max(12, Math.min(rect.left, innerWidth - width - 12)) + 'px';
  menu.style.top = top + 'px';
  menu.style.maxHeight = Math.max(44, innerHeight - top - 12) + 'px';
}
function openWorkspaceMenu(master, trigger) {
  if (phone || !navigationFor(master, { isAdmin }).length) return;
  if (workspaceOpener === trigger) return closeWorkspaceMenu(true);
  closeWorkspaceMenu(); closeAccount(); closeFlyout(); shell.classList.remove('mlos-search-open');
  const menu = shell.querySelector('#mlos-workspace-menu');
  if (!menu) return;
  const insideMenu = Boolean(trigger.closest?.('#mlos-workspace-menu'));
  workspaceMaster = master;
  workspaceReturnFocus = insideMenu ? shell.querySelector('.mlos-header [data-workspace-menu="' + master + '"]') : trigger.closest?.('.mlos-account')?.querySelector('summary') || trigger;
  menu.innerHTML = workspaceMenuMarkup({ master, currentMaster: identity.master, section: master === identity.master ? identity.section : '', prefs, isAdmin, currentHref: location.pathname + location.search + location.hash });
  workspaceOpener = insideMenu ? menu.querySelector('[data-workspace-menu="' + master + '"]') : trigger;
  if (workspaceReturnFocus?.dataset?.workspaceMenu) workspaceReturnFocus.setAttribute?.('aria-expanded', 'true');
  menu.hidden = false; workspaceOpener?.setAttribute('aria-expanded', 'true'); positionWorkspaceMenu();
  menu.querySelector('a,button,summary')?.focus();
}
function navigateAdminLink(anchor, event) {
  const page = canonicalPagePath(location.pathname);
  if (!anchor || !isAdmin || !['/web/admin.html', '/web/content-import.html'].includes(page) || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || (event.button !== undefined && event.button !== 0)) return;
  const target = new URL(anchor.href, location.origin);
  const registered = !target.hash || isAdminRouteHref(page + target.hash);
  if (target.origin !== location.origin || canonicalPagePath(target.pathname) !== page || target.search !== location.search || !registered) return;
  event.preventDefault();
  if (location.hash !== target.hash) {
    history.pushState(null, '', location.pathname + location.search + target.hash);
    window.dispatchEvent(new CustomEvent('mlos:route', { detail: { explicit: true } }));
  } else restoreAdminTarget({ detail: { explicit: true } });
  closeFlyout();
}
shell.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.hasAttribute?.('data-close-global-search') === true) {
    shell.classList.remove('mlos-search-open');
    shell.querySelector('.mlos-search button[type="submit"]')?.focus();
    return;
  }
  if (!button) {
    if (event.target.closest('summary')?.closest('.mlos-account') && compact && drawerOpen) {
      event.preventDefault(); closeDrawer();
      shell.querySelector('.mlos-account').open = true;
      shell.querySelector('.mlos-account summary')?.focus();
      return;
    }
    const group = event.target.closest('summary')?.closest('details[data-group]');
    if (group) {
      // Persist synchronously: a route redraw can precede the native toggle event.
      event.preventDefault();
      group.open = !group.open;
      save({ type: 'group', id: group.dataset.group, open: group.open });
      return;
    }
    const anchor = event.target.closest('a');
    navigateAdminLink(anchor, event);
    if (anchor && canonicalPagePath(location.pathname) === '/web/library.html') {
      const target = new URL(anchor.href, location.origin);
      if (document.querySelector('#library-app [data-view]') && canSwitchLibraryView(location.pathname, location.search, target.pathname, target.search)) {
        event.preventDefault(); window.dispatchEvent(new CustomEvent('mlos:library-view', { detail: { view: target.searchParams.get('view') } })); closeFlyout();
      }
    }
    if (anchor) { closeWorkspaceMenu(); closeAccount(); closePublicMenu(); closeDrawer(); }
    return;
  }
  if (button.dataset.workspaceMenu) { openWorkspaceMenu(button.dataset.workspaceMenu, button); return; }
  if (button.hasAttribute('data-close-workspace-menu')) { closeWorkspaceMenu(true); return; }
  if (button.hasAttribute('data-close-drawer')) { closeDrawer(true); return; }
  if (button.hasAttribute('data-signout')) {
    button.disabled = true;
    (async () => {
      try { await navigationAuth.signOut(); } catch { /* Adapter clears the local session even when remote logout fails. */ }
      isAdmin = false; globalThis.mlosNavigationAdmin = false; accessRead += 1;
      location.assign('/web/account.html');
    })();
    return;
  }
  if (button.hasAttribute('data-rail')) {
    closeAccount();
    if (compact) drawerOpen = !drawerOpen;
    else save({ type: 'expanded', open: !prefs.expanded });
    render('[data-rail]');
  }
  if (button.hasAttribute('data-theme')) {
    const fromMenu = Boolean(button.closest?.('.mlos-account'));
    closeDrawer(); closeAccount(); closePublicMenu();
    withViewTransition(() => { save({ type: 'theme' }); render(fromMenu ? '.mlos-account summary' : '[data-theme]'); });
  }
  if (button.hasAttribute('data-palette-toggle')) {
    closeDrawer(); closeAccount(); closePublicMenu();
    const palette = prefs.palette === 'lavender_precision' ? 'sage_precision' : 'lavender_precision';
    withViewTransition(() => { save({ type: 'palette', value: palette }); render('.mlos-account summary'); });
  }
  if (button.dataset.pin) {
    event.preventDefault();
    const menuMaster = workspaceMaster;
    const flyoutKey = opener?.dataset.flyout;
    save({ type: 'pin', id: button.dataset.pin }); render();
    if (menuMaster) { const trigger = shell.querySelector('[data-workspace-menu="' + menuMaster + '"]'); if (trigger) { openWorkspaceMenu(menuMaster, trigger); shell.querySelector('[data-pin="' + button.dataset.pin + '"]')?.focus(); } }
    else if (flyoutKey) shell.querySelector('[data-flyout="' + flyoutKey + '"]')?.click();
    else shell.querySelector('[data-pin="' + button.dataset.pin + '"]')?.focus();
  }
  if (button.hasAttribute('data-close-flyout')) closeFlyout(true);
  if (button.dataset.flyout) {
    if (opener === button) return closeFlyout(true);
    closeFlyout();
    const [master, id] = button.dataset.flyout.split(':');
    const row = navigationFor(master, { isAdmin }).find(r => r.id === id);
    if (!row) return;
    opener = button; button.setAttribute('aria-expanded', 'true');
    const flyout = shell.querySelector('#mlos-flyout');
    flyout.innerHTML = flyoutMarkup(row, master, prefs, location.pathname + location.search + location.hash); flyout.hidden = false;
    flyout.querySelector('a,button,summary')?.focus();
  }
});
shell.addEventListener('toggle', event => {
  if (event.target.classList?.contains('mlos-account') && event.target.open) { closeWorkspaceMenu(); closeFlyout(); shell.classList.remove('mlos-search-open'); }
  if (event.target.dataset.group) save({ type: 'group', id: event.target.dataset.group, open: event.target.open });
}, true);
function dismissOutside(event) {
  // The shell may replace its children before this click reaches the document.
  if (event.composedPath?.().includes(shell) || event.target.closest('#mlos-navigation')) return;
  closeWorkspaceMenu(); closeFlyout(); closeAccount(); closePublicMenu(); shell.classList.remove('mlos-search-open');
  closeDrawer();
}
document.addEventListener('pointerdown', dismissOutside);
document.addEventListener('click', event => { dismissOutside(event); navigateAdminLink(event.target.closest('a'), event); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { closeWorkspaceMenu(true); closeFlyout(true); closeAccount(true); closePublicMenu(true); shell.classList.remove('mlos-search-open'); closeDrawer(true); }
  if (event.key === 'Tab' && compact && drawerOpen) {
    const controls = [...(shell.querySelectorAll?.('a,button,summary') || [])].filter(node => !node.disabled && node.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (first && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
      event.preventDefault(); (event.shiftKey ? last : first).focus();
    }
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !event.defaultPrevented && document.body.dataset.adminWorkspace !== 'true' && shell.querySelector('#mlos-global-search')) { event.preventDefault(); closeWorkspaceMenu(); closeDrawer(); closeAccount(); shell.classList.add('mlos-search-open'); shell.querySelector('#mlos-global-search').focus(); }
});
shell.querySelectorAll('form').forEach(form => form.addEventListener('submit', () => closeFlyout()));
shell.addEventListener('submit', event => {
  if (event.target.matches('.mlos-search') && (phone || innerWidth < 1600) && !shell.classList.contains('mlos-search-open')) {
    event.preventDefault(); closeWorkspaceMenu(); closeDrawer(); closeAccount(); shell.classList.add('mlos-search-open'); shell.querySelector('#mlos-global-search').focus();
  }
});
window.addEventListener('mlos:access', event => {
  accessRead += 1;
  const granted = event.detail?.isAdmin === true;
  if (granted !== isAdmin || Boolean(navigationAuth.currentUser()) !== Boolean(navigationUser)) { isAdmin = granted; render(); }
  restoreAdminTarget();
});
window.addEventListener('mlos:admin-ready', restoreAdminTarget);
function syncRoute(event) {
  identity = routeIdentity(location.pathname, location.search, location.hash);
  searchQuery = (new URLSearchParams(location.search).get('search') || '').slice(0, 300);
  closeFlyout(); drawerOpen = false; render(undefined, false); restoreAdminTarget(event);
}
for (const event of ['mlos:route', 'popstate', 'hashchange']) window.addEventListener(event, syncRoute);
window.addEventListener('mlos:preferences', event => { const next = event.detail?.prefs ? store.write(event.detail.prefs) : store.read(); if (JSON.stringify(next) !== JSON.stringify(prefs)) { prefs = next; render(); } });
window.addEventListener('resize', () => {
  const next = isCompactWidth(), nextPhone = isPhoneWidth();
  if (next === compact && nextPhone === phone) { closeWorkspaceMenu(true); return; }
  const adminDrawer = phone && drawerOpen && identity.master === 'admin' && isAdmin;
  const returnMaster = workspaceMaster || (adminDrawer ? 'admin' : null), returnFocus = Boolean(workspaceOpener) || adminDrawer;
  closeWorkspaceMenu();
  compact = next; phone = nextPhone; drawerOpen = false;
  render(returnFocus ? phone ? '[data-rail]' : returnMaster === 'account' ? '.mlos-account summary' : '[data-workspace-menu="' + returnMaster + '"]' : undefined);
});
render();
restoreAdminTarget();
// Discover the header Admin destination for signed-in administrators on every page.
 // The role must come from the server; a stored pin or URL is never sufficient.
if (!isAdmin) {
  const auth = navigationAuth;
  if (auth.currentUser()) {
    const reading = ++accessRead, review = createCloudReview({ ...cloudConfig, auth });
    resolveAdminAccess(() => review.me()).then(granted => {
      if (reading === accessRead) { isAdmin = granted; render(); restoreAdminTarget(); }
    });
  }
}
