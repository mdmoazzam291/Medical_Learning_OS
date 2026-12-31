// ADR-240 (data visualisation brief PR 6): Jump to, menu counts, typed confirmation and the
// check that no Admin module is left that nothing loads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicFiles } from '../scripts/public-surface.js';
import { ADMIN_VIEW_REGISTRY, adminMenuModel } from '../src/domain/admin-view-registry.js';
import { adminMenuMarkup } from '../web/admin-menu-view.js';
import { SERVER_PHRASES, typedMatches, typedConfirmField, auditReceiptMarkup } from '../web/admin-confirm.js';
import { matchViews, learnerOptions, optionsMarkup } from '../web/admin-jump.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(join(root, file), 'utf8');
// ADR-242: the owner console is owner-console.js plus the three markup modules it imports.
const OWNER_CONSOLE = ['web/owner-console.js', 'web/owner-console-format.js', 'web/owner-learner-admin-view.js', 'web/owner-content-checks-view.js'];
const readOwnerConsole = () => OWNER_CONSOLE.map(read).join('\n');

test('typed confirmation matches the learner email or gate name, ignoring case and outer spaces', () => {
  assert.equal(typedMatches(' Learner@Example.invalid ', 'learner@example.invalid'), true);
  assert.equal(typedMatches('learner@example.invali', 'learner@example.invalid'), false);
  assert.equal(typedMatches('SUSPEND', 'learner@example.invalid'), false);
  assert.equal(typedMatches('', ''), false, 'an empty target never matches');
  const field = typedConfirmField('learner@example.invalid', "the learner's email");
  assert.match(field, /name="typedConfirm" data-confirm-expected="learner@example\.invalid" data-confirm-what="the learner&#39;s email"/);
  assert.match(field, /autocomplete="off"/);
  assert.match(field, / required>/);
  assert.match(typedConfirmField('<x>', 'the gate name'), /&lt;x&gt;/);
});

test('the page sends the same fixed phrases the server checks, so server checks stay unchanged', () => {
  const learners = read('src/server/owner-d1-learners.js');
  for (const action of ['grant_beta', 'revoke_beta', 'suspend', 'restore', 'throttle', 'unthrottle']) {
    assert.match(learners, new RegExp(action + ": '" + SERVER_PHRASES[action] + "'"), action);
  }
  assert.match(read('src/server/owner-d1-reports.js'), new RegExp("!== '" + SERVER_PHRASES.set_feature_audience + "'"));
  const owner = readOwnerConsole(), gates = read('web/owner-v3-console.js');
  // The typed check runs before any request, and the reason field stays.
  assert.ok(owner.indexOf('checkTypedConfirm(actionFormElement)') < owner.indexOf('owner.learnerAction({'));
  assert.ok(gates.indexOf('checkTypedConfirm(form)') < gates.indexOf("request('/feature-flags', {"));
  assert.match(owner, /<textarea name="reason" minlength="10"/);
  assert.match(gates, /<textarea name="reason" minlength="10"/);
  assert.doesNotMatch(gates, /location\.reload\(\)/, 'a gate change shows its receipt instead of reloading');
});

test('the receipt links to the new audit log entry, which the audit log marks and focuses', () => {
  assert.equal(auditReceiptMarkup('evt-1', 'Recorded.'), '<p class="admin-receipt" role="status">Recorded. <a href="#owner-audit" data-audit-event="evt-1">Open the audit log entry</a></p>');
  assert.equal(auditReceiptMarkup('', 'Recorded.'), '<p class="admin-receipt" role="status">Recorded.</p>');
  const records = read('web/owner-records-console.js');
  assert.match(records, /<tr id="audit-event-' \+ escape\(event\.id\) \+ '" data-audit-event-id="' \+ escape\(event\.id\) \+ '">/);
  assert.match(records, /window\.addEventListener\('mlos:admin-audit-changed', reloadAudit\)/);
  assert.match(records, /row\.setAttribute\('aria-current', 'true'\)/);
});

test('Jump to finds views from the registry, hides hidden views, and lists learners from the search', () => {
  const all = matchViews('');
  const listed = ADMIN_VIEW_REGISTRY.filter(entry => entry.listed !== false && !entry.hiddenUnless).map(entry => entry.id);
  assert.deepEqual(all.map(item => item.id), listed);
  assert.equal(matchViews('system health')[0].id, 'health');
  assert.equal(matchViews('system health')[0].href, '/web/admin.html#owner-infrastructure');
  assert.equal(matchViews('')[0].href, '/web/admin.html', 'Overview has no hash');
  assert.equal(matchViews('reviewer')[0].id, 'questions');
  assert.equal(matchViews('import')[0].id, 'questions');
  assert.ok(matchViews('audit').some(item => item.id === 'audit'));
  assert.ok(!matchViews('payments').some(item => item.id === 'payments'), 'hidden until there is billing data');
  assert.ok(matchViews('payments', { showHidden: true }).some(item => item.id === 'payments'));
  assert.deepEqual(matchViews('nothing matches this'), []);
  const learners = learnerOptions({ learners: [{ id: 'a1', email: 'one@example.invalid' }, { id: '', email: 'skip@example.invalid' }, { id: 'b2' }] });
  assert.deepEqual(learners, [{ kind: 'learner', id: 'a1', title: 'one@example.invalid', detail: 'Learner' }, { kind: 'learner', id: 'b2', title: 'b2', detail: 'Learner' }]);
  assert.deepEqual(learnerOptions(null), []);
  const markup = optionsMarkup(learners);
  assert.match(markup, /<li role="option" id="admin-jump-option-0" class="admin-jump-option" data-index="0" aria-selected="true">/);
  assert.match(markup, /aria-selected="false"/);
});

test('Jump to keeps no history and is keyboard-only friendly', () => {
  const jump = read('web/admin-jump.js');
  assert.doesNotMatch(jump, /localStorage|sessionStorage|indexedDB|document\.cookie/);
  for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter']) assert.match(jump, new RegExp("'" + key + "'"));
  assert.match(jump, /role="combobox"/);
  assert.match(jump, /aria-activedescendant/);
  assert.match(jump, /state\.returnTo\?\.focus\?\.\(\)/);
  assert.match(jump, /showModal\(\)/, 'a modal dialog closes on Escape');
  const menu = read('web/admin-menu.js');
  assert.match(menu, /event\.ctrlKey \|\| event\.metaKey/);
  assert.match(menu, /import\('\/web\/admin-jump\.js'\)/, 'the dialog loads only when first opened');
});

test('menu counts show on Overview and System health and are part of the link name', () => {
  const model = adminMenuModel({ counts: { overview: 3, health: 0, audit: 2.5 } });
  const views = model.flatMap(area => area.views);
  assert.equal(views.find(item => item.id === 'overview').count, 3);
  assert.equal(views.find(item => item.id === 'health').count, null, 'zero shows nothing');
  assert.equal(views.find(item => item.id === 'audit').count, null, 'only whole numbers');
  const markup = adminMenuMarkup({ counts: { overview: 3, health: 1 } });
  assert.match(markup, /<span>Overview<\/span><span class="admin-menu-count"><span class="mlos-sr-only">, <\/span>3<span class="mlos-sr-only"> open<\/span><\/span>/);
  assert.match(markup, /<span>System health<\/span><span class="admin-menu-count"><span class="mlos-sr-only">, <\/span>1<span class="mlos-sr-only"> open<\/span><\/span>/);
  assert.match(markup, /<button type="button" class="admin-menu-jump" data-admin-jump aria-keyshortcuts="Control\+K Meta\+K">/);
  assert.match(read('web/owner-console.js'), /new CustomEvent\('mlos:admin-counts', \{ detail: \{ overview: needs\.items\.length, health: openAlerts \} \}\)/);
});

// Every Admin module the site serves must be loaded by a page, by another module or by a lazy import.
test('no Admin module is left that nothing loads', () => {
  const seen = new Set(), queue = [];
  const add = file => { const name = relative(root, normalize(file)); if (!seen.has(name) && existsSync(join(root, name))) { seen.add(name); queue.push(name); } };
  const scan = (file, text) => {
    for (const match of text.matchAll(/(?:import|export)\s*(?:[^'"]*?from\s*)?["']([^"']+\.js)["']|import\(\s*["']([^"']+\.js)["']\s*\)|<script[^>]*src=["']([^"']+\.js)["']/g)) {
      const spec = match[1] || match[2] || match[3];
      add(spec.startsWith('/') ? join(root, spec.slice(1)) : resolve(dirname(join(root, file)), spec));
    }
  };
  for (const page of publicFiles.filter(file => file.endsWith('.html')).concat(['index.html'])) if (existsSync(join(root, page))) scan(page, read(page));
  while (queue.length) { const file = queue.shift(); scan(file, read(file)); }
  const admin = publicFiles.filter(file => /^(web\/(admin|owner)[^/]*|src\/domain\/admin-[^/]*)\.js$/.test(file));
  assert.ok(admin.length >= 15, 'the check sees the Admin modules');
  assert.deepEqual(admin.filter(file => !seen.has(file)), []);
  assert.equal(existsSync(join(root, 'src/domain/operational-recovery.js')), false, 'removed: nothing loaded it');
  assert.doesNotMatch(read('web/admin-workspace-view.js'), /export const ADMIN_VIEWS/);
});

test('ADR-240: on Admin pages Ctrl+K belongs to Jump to, not the header search', () => {
  const nav = read('web/navigation.js');
  assert.match(nav, /event\.key\.toLowerCase\(\) === 'k' && !event\.defaultPrevented && document\.body\.dataset\.adminWorkspace !== 'true'/);
});

test('ADR-240: the Admin shell click handler leaves the learner action forms to submit', () => {
  const admin = read('web/admin.js');
  // ADR-242: the shell's buttons are drawn by admin.js and the two markup modules it imports.
  const shellMarkup = ['web/admin.js', 'web/admin-research-view.js', 'web/admin-mfa-view.js'].map(read).join('\n');
  const shellActions = [...new Set([...shellMarkup.matchAll(/data-action="([a-z-]+)"/g)].map(m => m[1]))];
  assert.deepEqual(shellActions.sort(), ['mfa-cancel', 'mfa-remove', 'mfa-setup', 'reload']);
  const listed = admin.match(/const ADMIN_SHELL_ACTIONS = new Set\(\[([^\]]*)\]\)/);
  assert.ok(listed, 'admin.js lists the actions it handles');
  const handled = [...listed[1].matchAll(/'([a-z-]+)'/g)].map(m => m[1]);
  for (const action of shellActions) assert.ok(handled.includes(action), action + ' is handled');
  assert.match(admin, /if \(!target \|\| !ADMIN_SHELL_ACTIONS\.has\(target\.dataset\.action\)\) return;\s*event\.preventDefault\(\);/);
  const consoleSource = readOwnerConsole();
  assert.match(consoleSource, /<form class="owner-action-form" data-action=/);
  for (const action of ['grant_beta', 'revoke_beta', 'suspend', 'restore', 'throttle', 'unthrottle']) assert.equal(handled.includes(action), false, action + ' is left to its form');
});
