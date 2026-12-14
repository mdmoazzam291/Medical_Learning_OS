// ADR-240 (data visualisation brief PR 6): Jump to.
// Opened with Ctrl+K (Command+K on a Mac) or the menu's Jump to button. It finds any Admin view in
// the registry, and any learner by email through the existing learner search (GET /learners?q=).
// It works from the keyboard (arrows, Home, End, Enter), closes on Escape, returns focus to where
// it was, and keeps no history: nothing typed is stored, and the box is empty each time it opens.
import { ADMIN_AREAS, ADMIN_PAGE, ADMIN_VIEW_REGISTRY, adminViewHref, isAdminViewVisible } from '../src/domain/admin-view-registry.js';
import { createSupabaseAuth } from '../src/adapters/supabase-auth.js';
import { createCloudOwner } from '../src/adapters/cloud-owner.js';
import { cloudConfig } from './cloud-config.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const areaLabel = new Map(ADMIN_AREAS.map(area => [area.id, area.label]));
const LEARNER_MIN = 3;
const samePage = (a, b) => { const norm = path => String(path).replace(/\/$/, '').replace(/\.html$/, ''); return norm(a) === norm(b); };
let owner = null;
const client = () => owner || (owner = createCloudOwner({ ...cloudConfig, auth: createSupabaseAuth({ ...cloudConfig }) }));

/** Views that match every word typed, in registry order. Pure, so tests can check it. */
export function matchViews(query, { signals = {}, showHidden = false } = {}) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  return ADMIN_VIEW_REGISTRY.filter(entry => isAdminViewVisible(entry, signals, showHidden)).filter(entry => {
    const text = (entry.title + ' ' + entry.purpose + ' ' + (areaLabel.get(entry.area) || '')).toLowerCase();
    return words.every(word => text.includes(word));
  }).map(entry => ({ kind: 'view', id: entry.id, title: entry.title, detail: areaLabel.get(entry.area) || '', href: adminViewHref(entry) }));
}

/** Learner rows from the learner search; only what the search already returns. */
export function learnerOptions(payload) {
  const learners = Array.isArray(payload?.learners) ? payload.learners : [];
  return learners.filter(item => item && item.id).slice(0, 8).map(item => ({ kind: 'learner', id: String(item.id), title: String(item.email || item.id), detail: 'Learner' }));
}

export function optionsMarkup(options) {
  return options.map((option, index) => '<li role="option" id="admin-jump-option-' + index + '" class="admin-jump-option" data-index="' + index + '" aria-selected="' + (index === 0) + '">' +
    '<span>' + escape(option.title) + '</span><small>' + escape(option.detail) + '</small></li>').join('');
}

let dialog = null;
let state = { options: [], active: 0, returnTo: null, settings: {}, seq: 0, timer: 0, chose: false };

function build() {
  dialog = document.createElement('dialog');
  dialog.className = 'admin-jump';
  dialog.setAttribute('aria-labelledby', 'admin-jump-title');
  dialog.innerHTML = '<form method="dialog" class="admin-jump-form" role="search">' +
    '<h2 id="admin-jump-title">Jump to</h2>' +
    '<label class="mlos-sr-only" for="admin-jump-input">Find a view, or a learner by email</label>' +
    '<input id="admin-jump-input" type="search" role="combobox" aria-expanded="true" aria-controls="admin-jump-list" aria-autocomplete="list" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Find a view, or a learner by email">' +
    '<ul id="admin-jump-list" class="admin-jump-list" role="listbox" aria-label="Results"></ul>' +
    '<p class="admin-jump-status" role="status" aria-live="polite"></p>' +
    '<p class="admin-jump-hint">Arrow keys to move, Enter to open, Escape to close.</p></form>';
  document.body.append(dialog);
  const input = dialog.querySelector('input');
  input.addEventListener('input', () => update(input.value));
  input.addEventListener('keydown', onKey);
  dialog.querySelector('.admin-jump-list').addEventListener('click', event => {
    const item = event.target.closest('[data-index]');
    if (item) choose(Number(item.dataset.index));
  });
  // Clicking the backdrop (outside the form) closes, like Escape.
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    clearTimeout(state.timer); state.seq++;
    input.value = '';
    if (!state.chose) state.returnTo?.focus?.();
  });
}

function render(statusText = '') {
  const list = dialog.querySelector('.admin-jump-list');
  const input = dialog.querySelector('input');
  list.innerHTML = optionsMarkup(state.options);
  state.active = Math.min(state.active, Math.max(0, state.options.length - 1));
  select(state.active);
  dialog.querySelector('.admin-jump-status').textContent = statusText || (state.options.length ? state.options.length + (state.options.length === 1 ? ' result' : ' results') : 'No view or learner matches.');
  if (!state.options.length) input.removeAttribute('aria-activedescendant');
}

function select(index) {
  const items = dialog.querySelectorAll('.admin-jump-option');
  if (!items.length) return;
  state.active = (index + items.length) % items.length;
  items.forEach((item, i) => item.setAttribute('aria-selected', String(i === state.active)));
  const current = items[state.active];
  dialog.querySelector('input').setAttribute('aria-activedescendant', current.id);
  current.scrollIntoView?.({ block: 'nearest' });
}

function update(query) {
  const views = matchViews(query, state.settings);
  state.options = views; state.active = 0;
  clearTimeout(state.timer);
  const text = String(query || '').trim();
  const seq = ++state.seq;
  if (text.length < LEARNER_MIN) { render(); return; }
  render(views.length ? '' : 'Looking for learners…');
  state.timer = setTimeout(async () => {
    let learners = [];
    try { learners = learnerOptions(await client().searchLearners(text)); } catch { if (seq === state.seq) render(views.length ? '' : 'Learner search unavailable. Views are still listed.'); return; }
    if (seq !== state.seq) return;
    state.options = [...views, ...learners];
    render();
  }, 250);
}

function onKey(event) {
  if (event.key === 'ArrowDown') { event.preventDefault(); select(state.active + 1); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); select(state.active - 1); }
  else if (event.key === 'Home' && state.options.length) { event.preventDefault(); select(0); }
  else if (event.key === 'End' && state.options.length) { event.preventDefault(); select(state.options.length - 1); }
  else if (event.key === 'Enter') { event.preventDefault(); if (state.options.length) choose(state.active); }
}

function focusHeading() {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const heading = document.querySelector('#main h1, main h1');
    if (heading) { if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1; heading.focus(); }
  }));
}

function choose(index) {
  const option = state.options[index];
  if (!option) return;
  state.chose = true;
  dialog.close();
  const onAdminPage = samePage(location.pathname, ADMIN_PAGE);
  if (option.kind === 'learner') {
    // The learner opens in Learner accounts. On admin.html the console opens it at once; from
    // another Admin page the learner's ID rides in the address once and is removed on arrival.
    if (onAdminPage) {
      location.hash = '#owner-users';
      window.dispatchEvent(new CustomEvent('mlos:admin-open-learner', { detail: { learnerId: option.id } }));
      focusHeading();
    } else location.assign(ADMIN_PAGE + '?learner=' + encodeURIComponent(option.id) + '#owner-users');
    return;
  }
  const target = new URL(option.href, location.origin);
  if (samePage(target.pathname, location.pathname)) {
    if (target.hash) { if (location.hash !== target.hash) location.hash = target.hash; }
    else history.replaceState(history.state, '', location.pathname + location.search);
    window.dispatchEvent(new CustomEvent('mlos:route'));
    focusHeading();
  } else location.assign(option.href);
}

export function openJump({ returnTo = null, signals = {}, showHidden = false } = {}) {
  if (!dialog) build();
  if (dialog.open) { dialog.querySelector('input').focus(); return; }
  state = { options: [], active: 0, returnTo: returnTo || document.activeElement, settings: { signals, showHidden }, seq: state.seq + 1, timer: 0, chose: false };
  dialog.showModal();
  const input = dialog.querySelector('input');
  input.value = '';
  update('');
  input.focus();
}
