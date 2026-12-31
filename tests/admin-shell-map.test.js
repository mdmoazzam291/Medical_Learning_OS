// ADR-237: the Admin view registry, side menu, page header and load budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ADMIN_AREAS, ADMIN_VIEW_REGISTRY, adminView, adminViewFor, adminViewHref, adminMenuHref,
  adminMenuModel, isAdminRouteHref, isAdminViewVisible, listedAdminViews, billingHasRecords
} from '../src/domain/admin-view-registry.js';
import { adminMenuMarkup } from '../web/admin-menu-view.js';
import { routeIdentity } from '../src/domain/app-navigation.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// The brief's audit table: every old address, and where it opens now.
const AUDIT = [
  ['/web/admin.html', '', 'overview'],
  ['/web/admin.html', '#owner-home', 'overview'],
  ['/web/admin.html', '#admin-actions', 'overview'],
  ['/web/admin.html', '#owner-overview', 'overview'],
  ['/web/admin.html', '#admin-questions', 'questions'],
  ['/web/admin.html', '#admin-question-imports', 'questions'],
  ['/web/admin.html', '#admin-reviewers', 'reviewers'],
  ['/web/content-import.html', '', 'import'],
  ['/web/admin.html', '#admin-content-pipeline', 'pipeline'],
  ['/web/admin.html', '#owner-foundation', 'foundation'],
  ['/web/admin.html', '#owner-concept-drafts', 'concept-drafts'],
  ['/web/admin.html', '#owner-coverage', 'inventory'],
  ['/web/admin.html', '#owner-content', 'inventory'],
  ['/web/admin.html', '#owner-integrity', 'inventory'],
  ['/web/review.html', '', 'reviews'],
  ['/web/review.html', '?workspace=references', 'reviews'],
  ['/web/admin.html', '#owner-source-watch', 'source-watch'],
  ['/web/admin.html', '#owner-users', 'learners'],
  ['/web/admin.html', '#owner-access-signals', 'learners'],
  ['/web/admin.html', '#owner-audit', 'audit'],
  ['/web/admin.html', '#owner-learning', 'learning'],
  ['/web/admin.html', '#research-gate', 'learning'],
  ['/web/admin.html', '#m11c-pair-3', 'learning'],
  ['/web/admin.html', '#owner-infrastructure', 'health'],
  ['/web/admin.html', '#owner-infrastructure-alerts', 'health'],
  ['/web/admin.html', '#owner-features', 'features'],
  ['/web/admin.html', '#admin-security', 'security'],
  ['/web/admin.html', '#owner-review-authority', 'security'],
  ['/web/admin.html', '#owner-payments', 'payments'],
  ['/web/admin.html', '#owner-exam-syllabus', 'exam-syllabus'],
  ['/web/content-import.html', '#medical-relationships', 'relationships'],
  ['/web/admin.html', '#owner-ai', 'ai']
];

test('every row of the audit table, old links included, opens the right view', () => {
  for (const [page, tail, expected] of AUDIT) {
    const hash = tail.startsWith('#') ? tail : '';
    assert.equal(adminViewFor(page, hash).id, expected, page + tail);
    assert.equal(routeIdentity(page, tail.startsWith('?') ? tail : '', hash).section, adminView(expected).area, page + tail);
  }
  // Clean and old page paths both resolve.
  assert.equal(adminViewFor('/web/admin', '#owner-users').id, 'learners');
  assert.equal(adminViewFor('/web/content-import', '').id, 'import');
  // Unknown fragments fall back to Overview, and are not registered routes.
  assert.equal(adminViewFor('/web/admin.html', '#owner-learner-query').id, 'overview');
  assert.equal(isAdminRouteHref('/web/admin.html#owner-learner-query'), false);
  assert.equal(isAdminRouteHref('/web/admin.html#m11c-pair-0'), false);
  for (const [page, tail] of AUDIT) if (page === '/web/admin.html' && tail) assert.equal(isAdminRouteHref(page + tail), true, tail);
});

test('five areas and thirteen top-level views, with ids that keep old pins and preferences valid', () => {
  assert.deepEqual(ADMIN_AREAS.map(area => [area.id, area.label]), [
    ['overview', 'Today'], ['content', 'Content'], ['learners', 'Learners'], ['research', 'Learning evidence'], ['operations', 'System']
  ]);
  const listed = listedAdminViews();
  assert.equal(listed.length, 13);
  assert.deepEqual(listed.map(entry => entry.id), ['overview', 'questions', 'pipeline', 'foundation', 'concept-drafts', 'inventory', 'reviews', 'learners', 'audit', 'learning', 'health', 'features', 'security']);
  const ids = ADMIN_VIEW_REGISTRY.map(entry => entry.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const entry of ADMIN_VIEW_REGISTRY) {
    assert.ok(ADMIN_AREAS.some(area => area.id === entry.area), entry.id);
    assert.ok(entry.title && entry.purpose, entry.id + ' has a title and a one-line purpose');
    assert.ok(entry.purpose.length <= 120, entry.id + ' purpose fits one line');
  }
  // Every old hash belongs to exactly one view.
  const hashes = ADMIN_VIEW_REGISTRY.filter(entry => entry.page === '/web/admin.html').flatMap(entry => [entry.hash, ...entry.oldHashes]).filter(Boolean);
  assert.equal(new Set(hashes).size, hashes.length);
});

test('hidden views (D9) stay off the menu until their signal, and Show hidden views lists them', () => {
  const hidden = ['payments', 'exam-syllabus', 'relationships', 'ai'];
  for (const id of hidden) {
    assert.equal(isAdminViewVisible(adminView(id), {}), false, id);
    assert.equal(isAdminViewVisible(adminView(id), {}, true), true, id);
  }
  assert.equal(isAdminViewVisible(adminView('payments'), { payments: true }), true);
  assert.equal(isAdminViewVisible(adminView('ai'), { aiLedgers: true }), true);
  // Source watch is never its own menu item; it marks Reviews and reports.
  assert.equal(isAdminViewVisible(adminView('source-watch'), {}, true), false);
  const marked = adminMenuModel({ current: 'source-watch' }).flatMap(area => area.views).filter(view => view.current);
  assert.deepEqual(marked.map(view => view.id), ['reviews']);
  assert.equal(adminMenuHref('/web/admin.html#owner-source-watch'), '/web/review.html');
  assert.equal(adminMenuHref('/web/admin.html#owner-infrastructure-alerts'), '/web/admin.html#owner-infrastructure');
  assert.equal(adminMenuHref('/web/library.html?view=graph'), '/web/library.html?view=graph');
});

test('Question Bank has one visible destination, including when legacy review and import addresses open', () => {
  assert.equal(adminView('questions').title, 'Question Bank');
  for (const id of ['reviewers', 'import']) {
    assert.equal(isAdminViewVisible(adminView(id), {}, true), false, id);
    assert.equal(adminView(id).menuAs, 'questions', id);
  }
  for (const href of ['/web/admin.html#admin-questions', '/web/admin.html#admin-reviewers',
    '/web/admin.html#admin-question-imports', '/web/content-import.html', '/web/content-import.html#nmc-uploads']) {
    assert.equal(adminMenuHref(href), '/web/admin.html#admin-questions', href);
  }
  for (const current of ['questions', 'reviewers', 'import']) {
    const views = adminMenuModel({ current, showHidden: true }).flatMap(area => area.views);
    assert.deepEqual(views.filter(view => view.current).map(view => view.id), ['questions']);
    assert.equal(views.filter(view => ['questions', 'reviewers', 'import'].includes(view.id)).length, 1);
  }
  assert.equal(adminViewFor('/web/content-import.html', '#medical-relationships').id, 'relationships');
  assert.equal(adminViewFor('/web/review.html').id, 'reviews');
});

test('payments shows once any payment, subscription or price offer exists', () => {
  assert.equal(billingHasRecords(null), false);
  assert.equal(billingHasRecords({ contractId: 'other' }), false);
  const empty = { contractId: 'owner-billing-summary-v1', offers: { total: 0 }, recentPayments: [], production: { payments: 0, subscriptions: { active: 0 } }, sandbox: {} };
  assert.equal(billingHasRecords(empty), false);
  assert.equal(billingHasRecords({ ...empty, offers: { total: 2 } }), true);
  assert.equal(billingHasRecords({ ...empty, recentPayments: [{ id: 'synthetic' }] }), true);
  assert.equal(billingHasRecords({ ...empty, sandbox: { subscriptions: { active: 1 } } }), true);
});

test('the side menu lists thirteen top-level views, marks the current one and keeps identity at its foot', () => {
  const html = adminMenuMarkup({ current: 'health', email: 'owner@example.invalid', gates: 'medical, references' });
  assert.equal((html.match(/class="admin-menu-link"/g) || []).length, 13);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.match(html, /href="\/web\/admin.html#owner-infrastructure" data-admin-menu-view="health" aria-current="page"/);
  assert.equal((html.match(/class="admin-menu-rail-link"/g) || []).length, 5);
  assert.match(html, /aria-label="System" aria-current="true"/);
  for (const area of ADMIN_AREAS) assert.match(html, new RegExp('>' + area.label + '</h2>'));
  assert.match(html, /<div class="admin-menu-foot"><p>Signed in as <strong>owner@example.invalid<\/strong><\/p><p>Review gates: medical, references<\/p>/);
  assert.match(html, /<input type="checkbox" data-admin-show-hidden> Show hidden views/);
  assert.match(html, /data-admin-menu-toggle aria-expanded="false" aria-controls="admin-menu-body"/);
  assert.doesNotMatch(html, /style=|OWNER ONLY|class="eyebrow"/);
  const all = adminMenuMarkup({ current: 'overview', showHidden: true, signals: { payments: true } });
  assert.equal((all.match(/class="admin-menu-link"/g) || []).length, 17);
  assert.equal((all.match(/admin-menu-note">Hidden/g) || []).length, 3, 'payments has its signal, so it is not marked Hidden');
  assert.match(all, /data-admin-show-hidden checked/);
});

test('Admin pages load the shell, the menu and nothing that needs a view before it opens', () => {
  const admin = read('web/admin.html');
  const scripts = [...admin.matchAll(/<script[^>]*src="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(scripts.filter(src => src.endsWith('.js') && !/appearance-boot|api-preconnect|pwa-register|sentry/.test(src)), ['/web/admin-shell.js', '/web/navigation.js', '/web/mfa-gate.js']);
  for (const lazy of ['owner-v3-console', 'owner-records-console', 'admin-pair-preflight', 'content-coverage-boot', 'admin-workspaces']) assert.doesNotMatch(admin, new RegExp(lazy + '\\.js'));
  for (const page of ['web/content-import.html', 'web/review.html']) assert.match(read(page), /<script type="module" src="\/web\/admin-menu\.js"><\/script>/, page);
  assert.equal(fs.existsSync(path.join(root, 'web/admin-workspaces.js')), false);
  const shell = read('web/admin-shell.js');
  assert.match(shell, /loadAdminViewModules/);
  const views = read('web/admin-views.js');
  for (const module of ['owner-v3-console', 'owner-records-console', 'admin-pair-preflight', 'content-coverage-boot']) assert.match(views, new RegExp("import\\('/web/" + module + "\\.js'\\)"));
});

test('the page header has a title, a purpose, Updated, Jump to (ADR-240) and Refresh, with no eyebrow or owner badge', () => {
  const admin = read('web/admin.js');
  assert.match(admin, /<div class="page-heading admin-page-header"><div><h1 tabindex="-1">Overview<\/h1><p id="admin-view-purpose" class="admin-purpose"><\/p><\/div><div class="admin-header-tools"><span id="admin-updated" class="admin-updated" hidden><\/span><button type="button" class="secondary admin-header-jump" data-admin-jump aria-keyshortcuts="Control\+K Meta\+K">Jump to<\/button><button type="button" class="secondary" data-admin-refresh data-owner-dashboard-retry>Refresh<\/button><\/div><\/div>/);
  for (const file of ['web/owner-console.js', 'web/owner-console-format.js', 'web/owner-learner-admin-view.js', 'web/owner-content-checks-view.js']) assert.doesNotMatch(read(file), /OWNER ONLY/, file);
  const css = read('web/ui-foundation.css');
  const block = css.slice(css.indexOf('/* ADR-237'));
  assert.ok(block.length > 0);
  assert.match(block, /--admin-text:14px;--admin-space:8px;--admin-row:40px;--admin-menu-width:248px/);
  assert.match(block, /@media \(min-width:1280px\)\{\n {2}body\.mlos-app\[data-admin-menu="column"\]\{padding-left:var\(--admin-menu-width\)\}/);
  assert.match(block, /z-index:var\(--z-admin-menu\)/);
  assert.doesNotMatch(block, /!important/);
  for (const file of ['web/admin-menu.js', 'web/admin-menu-view.js', 'web/admin-shell.js', 'web/admin-views.js', 'src/domain/admin-view-registry.js']) assert.doesNotMatch(read(file), /style=|\.style\.(?!setProperty)/, file);
});

// Static imports reachable from a page's script tags.
function closure(entries) {
  const seen = new Set(), stack = [...entries];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file) || !fs.existsSync(path.join(root, file))) continue;
    seen.add(file);
    const source = read(file);
    for (const match of source.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g)) {
      const spec = match[1] || match[2];
      stack.push(spec.startsWith('/') ? spec : path.posix.join(path.posix.dirname(file), spec));
    }
  }
  return seen;
}
const pageScripts = page => [...read(page).matchAll(/<script[^>]*src="([^"]+)"/g)].map(match => match[1].split('?')[0]);

test('Admin-only JavaScript before the first view stays under 30 KB', () => {
  const admin = closure(pageScripts('web/admin.html'));
  const learner = new Set();
  for (const page of ['web/index.html', 'web/medical.html', 'web/library.html', 'web/vault.html', 'web/account.html', 'web/exam.html']) for (const file of closure(pageScripts(page))) learner.add(file);
  const only = [...admin].filter(file => !learner.has(file));
  const bytes = only.reduce((sum, file) => sum + fs.statSync(path.join(root, file)).size, 0);
  assert.ok(bytes < 30 * 1024, 'Admin-only static JavaScript is ' + bytes + ' bytes: ' + only.join(', '));
  // The heavy tools are not in the static closure.
  for (const lazy of ['/web/admin.js', '/web/owner-console.js', '/web/owner-v3-console.js', '/web/owner-records-console.js', '/web/admin-pair-preflight.js']) assert.equal(admin.has(lazy), false, lazy);
});
