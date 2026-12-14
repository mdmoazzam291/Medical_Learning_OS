// ADR-237: the Admin side menu on every Admin page (admin.html, content-import.html,
// review.html). It shows only after the server has confirmed Admin access: the shared
// navigation marks body[data-admin-workspace="true"] once it has.
import { adminMenuMarkup } from '/web/admin-menu-view.js';
import { adminViewFor } from '/src/domain/admin-view-registry.js';
import { canonicalPagePath } from '/src/domain/app-navigation.js';
import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { cloudConfig } from '/web/cloud-config.js';

const SHOW_HIDDEN_KEY = 'mlos-admin-hidden-views-v1';
const auth = createSupabaseAuth(cloudConfig);
const signals = {};
const counts = {};
let expanded = false, last = '', frame = 0;
const readShowHidden = () => { try { return globalThis.localStorage?.getItem(SHOW_HIDDEN_KEY) === 'on'; } catch { return false; } };
let showHidden = readShowHidden();
const nav = document.createElement('nav');
nav.id = 'admin-side-menu'; nav.className = 'admin-side-menu'; nav.hidden = true;
nav.setAttribute('aria-label', 'Admin views');

const mode = () => globalThis.innerWidth >= 1280 ? 'column' : globalThis.innerWidth >= 900 ? 'rail' : 'off';
function place() {
  if (nav.isConnected) return;
  const header = document.getElementById('mlos-navigation');
  if (header?.after) header.after(nav); else document.body.prepend(nav);
}
function render() {
  const authorized = document.body.dataset.adminWorkspace === 'true';
  const layout = authorized ? mode() : 'off';
  document.body.dataset.adminMenu = layout;
  if (layout !== 'rail') expanded = false;
  nav.dataset.expanded = String(expanded);
  if (!authorized) { nav.hidden = true; if (last) { nav.innerHTML = ''; last = ''; } return; }
  place();
  const app = document.getElementById('admin-app');
  const current = adminViewFor(canonicalPagePath(location.pathname), location.hash).id;
  const markup = adminMenuMarkup({ current, signals, showHidden, expanded, counts, email: app?.dataset.adminEmail || auth.currentUser()?.email || '', gates: app?.dataset.adminGates || '' });
  nav.hidden = layout === 'off';
  if (markup !== last) {
    const focused = nav.contains(document.activeElement) ? document.activeElement.dataset?.adminMenuView || (document.activeElement.hasAttribute?.('data-admin-menu-toggle') ? 'toggle' : '') : '';
    nav.innerHTML = markup; last = markup;
    if (focused === 'toggle') nav.querySelector('[data-admin-menu-toggle]')?.focus();
    else if (focused) nav.querySelector('[data-admin-menu-view="' + focused + '"]')?.focus();
  }
}
function setExpanded(open, { focusToggle = false } = {}) {
  expanded = open === true && mode() === 'rail';
  render();
  if (expanded) nav.querySelector('.admin-menu-link[aria-current="page"], .admin-menu-link')?.focus();
  else if (focusToggle) nav.querySelector('[data-admin-menu-toggle]')?.focus();
}
nav.addEventListener('click', event => {
  if (event.target.closest('[data-admin-menu-toggle]')) { setExpanded(!expanded); return; }
  if (event.target.closest('a') && expanded) { expanded = false; queueMicrotask(render); }
});
nav.addEventListener('change', event => {
  const box = event.target.closest('[data-admin-show-hidden]');
  if (!box) return;
  showHidden = box.checked === true;
  try { globalThis.localStorage?.setItem(SHOW_HIDDEN_KEY, showHidden ? 'on' : 'off'); } catch { /* This page keeps the choice. */ }
  render();
  nav.querySelector('[data-admin-show-hidden]')?.focus();
});
nav.addEventListener('keydown', event => { if (event.key === 'Escape' && expanded) { event.preventDefault(); setExpanded(false, { focusToggle: true }); } });
window.addEventListener('mlos:admin-signals', event => {
  for (const [key, value] of Object.entries(event.detail || {})) if (typeof value === 'boolean') signals[key] = value;
  render();
});
// ADR-240: open counts for Overview and System health, sent by the console as numbers.
window.addEventListener('mlos:admin-counts', event => {
  for (const [key, value] of Object.entries(event.detail || {})) counts[key] = Number.isSafeInteger(value) ? value : null;
  render();
});
// ADR-240: Jump to. Ctrl+K (Command+K on a Mac) anywhere on an Admin page once access is confirmed;
// the dialog itself loads only when first opened.
function openJump(trigger) {
  if (document.body.dataset.adminWorkspace !== 'true') return;
  const returnTo = trigger || document.activeElement;
  import('/web/admin-jump.js').then(module => module.openJump({ returnTo, signals, showHidden })).catch(() => {});
}
// The menu's button (900px and wider) and the page header's button (narrower screens).
document.addEventListener('click', event => {
  const jump = event.target.closest?.('[data-admin-jump]');
  if (jump) { event.preventDefault(); openJump(jump); }
});
document.addEventListener('keydown', event => {
  if (event.key?.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
  if (document.body.dataset.adminWorkspace !== 'true') return;
  event.preventDefault();
  openJump(null);
});
window.addEventListener('resize', () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); }); });
for (const name of ['mlos:access', 'mlos:admin-ready', 'mlos:route', 'mlos:navigation-rendered', 'popstate', 'hashchange']) window.addEventListener(name, render);
render();
