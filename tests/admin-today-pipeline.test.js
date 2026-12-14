// ADR-238: Today (Needs you now, health strip, compact stats), the Content pipeline board,
// status tokens and the Admin wording pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildContentPipeline, buildNeedsYouNow, RELEASE_QUEUE_LIMIT } from '../src/domain/admin-pipeline.js';
import { overviewMarkup, pipelineMarkup, providerLevel, providerWord, stat, statusToken } from '../web/admin-today-view.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const pick = n => Array.from({ length: n }, (_, i) => ({ questionVersionId: 'qv-' + i, label: 'Synthetic', stem: 'Synthetic stem' }));
const emptyDashboard = {
  generatedAt: '2026-12-14T10:00:00Z',
  users: { total: 0, new7d: 0 }, learning: { activeLearners7d: 0, attempts7d: 0 },
  content: { questions: 0, catalogVersion: 3, openLearnerReports: 0, closedLearnerReports: 0, unresolvedRights: 0, pendingReview: { medical: 0, references: 0, rights: 0 } },
  accessSignals: { needsReview: 0 },
  infrastructure: { database: 'healthy', ownerApi: { status: 'healthy' }, cloudflare: { status: 'healthy' }, r2: { status: 'degraded' }, resend: { status: 'configured' }, sentry: {} }
};
const emptySources = {
  staged: { contractId: 'nmc-concept-staged-batches-v1', batches: [] },
  queue: { contractId: 'recalled-release-queue-v1', releasedTotal: 0, ready: [], notChecked: [], imageNeedsReplacing: [], undoable: [] },
  drafts: { contractId: 'recalled-question-drafts-v1', subjects: [] }
};
const fullDashboard = {
  ...emptyDashboard,
  accessSignals: { needsReview: 2 },
  content: { ...emptyDashboard.content, openLearnerReports: 2, closedLearnerReports: 5, unresolvedRights: 1, pendingReview: { medical: 1, references: 3, rights: 4 } }
};
const fullSources = {
  staged: { contractId: 'nmc-concept-staged-batches-v1', batches: [{ batchId: 'b1', acceptedAt: null }, { batchId: 'b2', acceptedAt: null }, { batchId: 'b3', acceptedAt: '2026-12-10T00:00:00Z' }] },
  queue: { contractId: 'recalled-release-queue-v1', releasedTotal: 90, ready: pick(4), notChecked: pick(12), imageNeedsReplacing: pick(1), undoable: [] },
  drafts: { contractId: 'recalled-question-drafts-v1', subjects: [{ subject: 'Anaesthesia', total: 100, eligible: 90 }] }
};
const fullAlerts = [{ state: 'open', severity: 'critical', provider: 'Synthetic edge', status: 'Synthetic outage' }];

test('Today says "Nothing needs you right now" when every source answered with nothing waiting', () => {
  const html = overviewMarkup(emptyDashboard, [], { staged: emptySources.staged, queue: emptySources.queue });
  assert.match(html, /<h2 id="admin-needs-heading">Needs you now<\/h2>/);
  assert.match(html, /Nothing needs you right now/);
  assert.doesNotMatch(html, /admin-needs-list|Could not check/);
});

test('Today lists every waiting item with its count and a link', () => {
  const state = buildNeedsYouNow({ dashboard: fullDashboard, alerts: fullAlerts, ...fullSources });
  assert.deepEqual(state.missing, []);
  const html = overviewMarkup(fullDashboard, fullAlerts, { staged: fullSources.staged, queue: fullSources.queue });
  const links = [...html.matchAll(/<li><a href="([^"]+)"><span>([^<]+)<\/span><strong>([^<]+)<\/strong><\/a><\/li>/g)].map(m => [m[2], m[3], m[1]]);
  const needs = html.slice(html.indexOf('admin-needs-list'), html.indexOf('System health'));
  assert.equal([...needs.matchAll(/<li>/g)].length, state.items.length);
  for (const [label, count, href] of [
    ['Synthetic edge alert', 'Open', '/web/admin.html#owner-infrastructure-alerts'],
    ['Learners flagged for unusual access', '2', '/web/admin.html#owner-access-signals'],
    ['Learner-reported content issues', '2', '/web/review.html'],
    ['Unresolved source rights', '1', '/web/review.html?workspace=rights'],
    ['Medical review pending', '1', '/web/review.html?workspace=medical'],
    ['Reference review pending', '3', '/web/review.html?workspace=references'],
    ['Rights review pending', '4', '/web/review.html?workspace=rights'],
    ['Concept batches waiting for you to accept', '2', '/web/admin.html#owner-foundation'],
    ['Recalled questions checked, not released', '4', '/web/admin.html#admin-questions']
  ]) assert.ok(links.some(row => row[0] === label && row[1] === count && row[2] === href), label);
  assert.doesNotMatch(html, /Nothing needs you right now/);
});

test('Today names sources that did not answer and says when it is still checking', () => {
  assert.match(overviewMarkup(emptyDashboard, []), /Still checking concept batches and recalled questions/);
  const failed = overviewMarkup(emptyDashboard, [], { staged: null, queue: {} });
  assert.match(failed, /Could not check: concept batches, recalled questions/);
  assert.doesNotMatch(failed, /Nothing needs you right now/);
});

test('Today health strip shows every provider with an icon and a word, linking to System health', () => {
  const html = overviewMarkup(emptyDashboard, [], emptySources);
  const strip = html.slice(html.indexOf('admin-health-strip'), html.indexOf('Platform snapshot'));
  assert.equal([...strip.matchAll(/href="\/web\/admin\.html#owner-infrastructure"/g)].length, 6);
  assert.match(strip, /data-status="ok"[^]*?✓[^]*?OK/);
  assert.match(strip, /data-status="warning"[^]*?![^]*?Warning/);
  assert.match(strip, /Email \(Resend\)[^]*?Not checked/);
  assert.match(strip, /Error reports \(Sentry\)[^]*?Not available/);
});

test('status tokens pair a level with its own glyph and word', () => {
  assert.equal(providerLevel('healthy'), 'ok'); assert.equal(providerLevel('degraded'), 'warning');
  assert.equal(providerLevel('down'), 'critical'); assert.equal(providerLevel('configured'), 'unknown');
  assert.equal(providerWord('configured'), 'Not checked'); assert.equal(providerWord(undefined), 'Not available');
  assert.match(statusToken('critical'), /data-status="critical"[^]*aria-hidden="true">✕<[^]*Critical/);
  assert.match(statusToken('nonsense'), /data-status="unknown"/);
});

test('compact stats never show a dash: a missing value says Not available and why', () => {
  assert.match(stat('Learners', null), /Not available<\/strong><small>Not in this snapshot<\/small>/);
  assert.match(stat('Learners', '12', '3 new in 7 days'), /<strong>12<\/strong><small>3 new in 7 days<\/small>/);
  const html = overviewMarkup({}, [], emptySources);
  assert.doesNotMatch(html, /—/);
  assert.match(html, /Platform snapshot/);
});

test('pipeline board: one row per stream, a linked count per stage, the bottleneck named in words', () => {
  const board = buildContentPipeline({ dashboard: fullDashboard, ...fullSources });
  assert.deepEqual(board.missing, []);
  assert.deepEqual(board.streams.map(stream => [stream.id, stream.stages.map(stage => [stage.label, stage.count])]), [
    ['recalled', [['Imported', 100], ['Waiting for your check', 12], ['Image needs replacing', 1], ['Checked, not released', 4], ['Released', 90]]],
    ['concept-batches', [['Staged', 2], ['Accepted', 1]]],
    ['learner-reports', [['Open', 2], ['Closed', 5]]]
  ]);
  assert.deepEqual(board.streams.map(stream => stream.bottleneck), ['not-checked', 'staged', 'open']);
  const html = pipelineMarkup({ dashboard: fullDashboard, ...fullSources });
  assert.equal([...html.matchAll(/class="admin-pipeline-stream"/g)].length, 3);
  assert.equal([...html.matchAll(/Most waiting here/g)].length, 3);
  assert.match(html, /data-bottleneck><a href="\/web\/admin\.html#admin-questions"><span>Waiting for your check<\/span><strong>12<\/strong>/);
  for (const stage of [...html.matchAll(/<li class="admin-pipeline-stage"[^>]*><a href="([^"]+)"/g)]) assert.ok(stage[1].startsWith('/web/'));
});

test('pipeline board with nothing waiting, with a capped queue, and with a failed source', () => {
  const quiet = pipelineMarkup({ dashboard: emptyDashboard, ...emptySources });
  assert.equal([...quiet.matchAll(/Nothing is waiting in this stream/g)].length, 3);
  const capped = buildContentPipeline({ dashboard: emptyDashboard, ...emptySources, queue: { ...emptySources.queue, notChecked: pick(RELEASE_QUEUE_LIMIT) } });
  assert.equal(capped.streams[0].stages[1].atLeast, true);
  assert.match(pipelineMarkup({ dashboard: emptyDashboard, ...emptySources, queue: { ...emptySources.queue, notChecked: pick(RELEASE_QUEUE_LIMIT) } }), /500\+/);
  const failed = pipelineMarkup({ dashboard: {}, staged: null, queue: null, drafts: null });
  assert.match(failed, /Could not load: recalled release queue, recalled imports, concept batches, learner reports/);
  assert.doesNotMatch(failed, /Nothing is waiting|—/);
});

test('the Admin wording pass is pinned (ADR-238)', () => {
  // ADR-242: the owner console is owner-console.js plus the three markup modules it imports.
  const owner = ['web/owner-console.js', 'web/owner-console-format.js', 'web/owner-learner-admin-view.js', 'web/owner-content-checks-view.js'].map(read).join('\n'), v3 = read('web/owner-v3-console.js'), records = read('web/owner-records-console.js');
  for (const gone of ['Platform control tower', 'engagement theatre', 'Catalog v', 'public tables', 'Action inbox', 'card-label', 'NO FALSE NUMBERS', 'EVIDENCE ONLY', '7-DAY WINDOW', 'ACTIVE TEMPORARY', "'—'"]) assert.equal(owner.includes(gone), false, gone);
  for (const present of ['What learners did', 'Content version', 'Content integrity', 'Source changes', 'Review permissions', 'Providers']) assert.ok(owner.includes(present), present);
  assert.ok(read('web/admin-today-view.js').includes('Platform snapshot'));
  assert.equal(v3.includes('SERVER GATED'), false); assert.ok(v3.includes('<h2>Who sees each feature</h2>'), 'the section heading does not repeat the page title');
  assert.equal(records.includes('READ ONLY'), false); assert.equal(records.includes('NEEDS REVIEW'), false);
});

test('the closed learner report count is a read-only count of triage events', () => {
  const adapter = read('src/adapters/d1-learner-admin.js');
  assert.match(adapter, /closedLearnerReports: await count\(db, 'SELECT count\(\*\) AS n FROM learner_content_issue_triage_events'\)/);
});

test('Admin tables: sort state in the address and number-aware ordering', async () => {
  const { readSort, compareRows } = await import('../web/admin-tables.js');
  assert.deepEqual(readSort('?sort=owner-users-0.2.desc'), { key: 'owner-users-0', column: 2, direction: 'desc' });
  assert.equal(readSort('?sort=bad value'), null); assert.equal(readSort(''), null);
  const row = (...cells) => ({ cells: cells.map(textContent => ({ textContent })) });
  const rows = [row('b', '1,200'), row('a', '30'), row('c', 'Not available')];
  assert.deepEqual([...rows].sort(compareRows(1, 'asc', true)).map(r => r.cells[0].textContent), ['a', 'b', 'c']);
  assert.deepEqual([...rows].sort(compareRows(1, 'desc', true)).map(r => r.cells[0].textContent), ['b', 'a', 'c']);
  assert.deepEqual([...rows].sort(compareRows(0, 'desc', false)).map(r => r.cells[0].textContent), ['c', 'b', 'a']);
});
