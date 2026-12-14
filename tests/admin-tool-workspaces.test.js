import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { buildAdminActionInbox } from '../src/domain/admin-action-inbox.js';
import { buildNeedsYouNow } from '../src/domain/admin-pipeline.js';
const confirm = await import('../web/admin-confirm.js');
import { navigationFor, routeIdentity } from '../src/domain/app-navigation.js';
const views = await import('../web/admin-workspace-view.js').catch(error => { if (error.code === 'ERR_MODULE_NOT_FOUND') return {}; throw error; });
const today = await import('../web/admin-today-view.js');
const evidence = await import('../web/admin-evidence-view.js');
// ADR-242: owner-console.js imports its markup from three modules; the harness provides them.
const ownerFormat = await import('../web/owner-console-format.js');
const learnerView = await import('../web/owner-learner-admin-view.js');
const checksView = await import('../web/owner-content-checks-view.js');
const source = (await readFile(new URL('../web/owner-console.js', import.meta.url), 'utf8')).replace(/^import .*;\n/gm, '').replace(/^export .*;\n?/gm, '');
const context = vm.createContext({ document: { querySelector: () => null }, createSupabaseAuth: () => ({}), createCloudOwner: () => ({}), cloudConfig: {}, buildAdminActionInbox, buildNeedsYouNow, ...confirm, ...today, ...evidence, ...ownerFormat, ...learnerView, ...checksView, adminViewFor: views.adminViewFor, location: { hash: '' }, window: { addEventListener() {} } });
vm.runInContext(source, context);
function fixture() {
  const panels = ['overview', 'snapshot', 'actions', 'users', 'authority', 'learning', 'content', 'integrity', 'source-watch', 'ai', 'health', 'alerts', 'health-more', 'features', 'research'].map(id => ({ dataset: { adminPanel: id }, hidden: false, contains: () => false }));
  const heading = { textContent: '', focus() {} }, status = { hidden: true, innerHTML: '' };
  const app = { dataset: { ownerState: 'loaded' }, ownerDocument: { activeElement: null }, querySelectorAll: () => panels, querySelector: key => key === '.page-heading h1' ? heading : key === '#admin-workspace-status' ? status : null };
  return { app, panels, heading, status, visible: () => panels.filter(panel => !panel.hidden).map(panel => panel.dataset.adminPanel) };
}
test('mounted owner tools start hidden rather than flashing the full dashboard', () => {
  const markup = vm.runInContext('dashboardMarkup({})', context);
  for (const id of ['owner-home', 'admin-content-pipeline', 'owner-users', 'owner-learning', 'owner-content', 'owner-integrity', 'owner-source-watch', 'owner-review-authority', 'owner-ai', 'owner-infrastructure', 'owner-health-more']) {
    assert.match(markup, new RegExp('<section\\b[^>]*id="' + id + '"[^>]*\\bhidden\\b'), id);
  }
});
test('Overview, Learner Accounts and Feature Gates show only their own panels', () => {
  assert.equal(typeof views.applyAdminWorkspace, 'function');
  const h = fixture();
  // ADR-237: a view shows every panel the registry gives it, and nothing else.
  for (const [hash, expected] of [['', ['overview']], ['#owner-users', ['users']], ['#owner-features', ['features']], ['#owner-infrastructure-alerts', ['health', 'alerts', 'health-more']], ['#research-gate', ['learning', 'research']]]) {
    views.applyAdminWorkspace(h.app, hash, true);
    assert.deepEqual(h.visible(), expected, hash || 'overview');
  }
});
test('workspace visibility never creates Admin authority from a URL', () => {
  assert.equal(typeof views.applyAdminWorkspace, 'function');
  const h = fixture(); views.applyAdminWorkspace(h.app, '#owner-users', false);
  assert.deepEqual(h.visible(), []); assert.equal(h.status.hidden, true);
});
test('a missing selected tool shows loading or an honest owner-data error', () => {
  assert.equal(typeof views.applyAdminWorkspace, 'function');
  const h = fixture(); h.panels.splice(h.panels.findIndex(panel => panel.dataset.adminPanel === 'features'), 1);
  views.applyAdminWorkspace(h.app, '#owner-features', true);
  assert.deepEqual(h.visible(), []); assert.equal(h.status.hidden, false); assert.match(h.status.innerHTML, /Loading/);
  h.app.dataset.ownerState = 'unavailable'; views.applyAdminWorkspace(h.app, '#owner-features', true);
  assert.match(h.status.innerHTML, /unavailable/); assert.match(h.status.innerHTML, /data-owner-dashboard-retry/);
});
test('Today has no tool forms and keeps unknown sources named (ADR-238)', () => {
  const missing = today.overviewMarkup({ content: {} }, null, { staged: null, queue: null });
  assert.match(missing, /Could not check: infrastructure alerts/); assert.match(missing, /Not available/);
  assert.doesNotMatch(missing, /<form\b|—/);
  assert.doesNotMatch(missing, /data-owner-v3-feature-form|owner-learner-search-form/);
});
test('old Content Overview and AI Usage links still open their views (ADR-237)', () => {
  const rows = navigationFor('admin', { isAdmin: true });
  // Content Overview, Content Coverage and Content Integrity are one Content inventory view now.
  assert.equal(rows.find(row => row.id === 'content').children.filter(row => row.href === '/web/admin.html#owner-coverage').length, 1);
  assert.equal(routeIdentity('/web/admin', '', '#owner-content').section, 'content');
  // AI usage is hidden from the menu while no ledger reports, but its old link still opens under System.
  assert.equal(rows.find(row => row.id === 'operations').children.filter(row => row.href === '/web/admin.html#owner-ai').length, 0);
  assert.equal(routeIdentity('/web/admin', '', '#owner-ai').section, 'operations');
});
test('failed owner projection marks the selected workspace unavailable', async () => {
  const app = { dataset: {}, addEventListener() {}, querySelector: key => key === '.workspace main#main' ? main : null };
  const main = { querySelector: () => null }, events = [];
  const failed = vm.createContext({ document: { querySelector: key => key === '#admin-app' ? app : null }, createSupabaseAuth: () => ({ getSession: async () => ({ user: { id: 'synthetic' } }) }), createCloudOwner: () => ({ dashboard: async () => { throw Object.assign(new Error('synthetic_outage'), { status: 503 }); } }), cloudConfig: {}, errorMonitor: { capture() {} }, window: { addEventListener() {}, dispatchEvent: event => events.push(event) }, CustomEvent: class { constructor(type) { this.type = type; } }, MutationObserver: class { observe() {} }, queueMicrotask });
  vm.runInContext(source, failed); await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.dataset.ownerState, 'unavailable');
  assert.equal(events.filter(event => event.type === 'mlos:admin-ready').length, 1);
});
test('an owner-data outage stops mutation-driven retries until explicit Retry', async () => {
  let notify, reads = 0, html = ''; const handlers = {};
  const status = { hidden: true, get innerHTML() { return html; }, set innerHTML(value) { html = value; if (reads < 3) notify?.(); } };
  const main = { querySelector: () => null }, heading = { textContent: '', focus() {} };
  const app = { dataset: {}, querySelectorAll: () => [], querySelector: key => key === '.workspace main#main' ? main : key === '#admin-workspace-status' ? status : key === '.page-heading h1' ? heading : null, addEventListener(type, fn) { handlers[type] = fn; } };
  const failed = vm.createContext({ document: { querySelector: key => key === '#admin-app' ? app : null }, createSupabaseAuth: () => ({ getSession: async () => ({ user: { id: 'synthetic' } }) }), createCloudOwner: () => ({ dashboard: async () => { reads++; throw Object.assign(new Error('synthetic_outage'), { status: 503 }); } }), cloudConfig: {}, errorMonitor: { capture() {} }, window: { addEventListener() {}, dispatchEvent() { views.applyAdminWorkspace(app, '#owner-users', true); } }, CustomEvent: class {}, MutationObserver: class { constructor(fn) { notify = fn; } observe() {} }, queueMicrotask });
  vm.runInContext(source, failed); await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 1);
  handlers.click({ target: { closest: key => key === '[data-owner-dashboard-retry]' ? {} : null } }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads, 2);
});
