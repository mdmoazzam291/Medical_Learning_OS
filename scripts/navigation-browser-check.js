import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPages } from './build-pages.js';
import { publicFileSet } from './public-surface.js';
import { MASTERS, navigationFor, routeIdentity } from '../src/domain/app-navigation.js';
import { ADMIN_PAGE, ADMIN_VIEW_REGISTRY } from '../src/domain/admin-view-registry.js';
// ADR-240: the views on admin.html come straight from the registry (ADMIN_VIEWS was removed).
const ADMIN_VIEWS = ADMIN_VIEW_REGISTRY.filter(entry => entry.page === ADMIN_PAGE && entry.panels.length)
  .map(entry => ({ id: entry.id, label: entry.title, anchor: (entry.hash || entry.oldHashes[0]).slice(1), panels: entry.panels }));
async function ensureLibraryFilters(page) {
  const filters=page.locator('.cw-filter-disclosure');await filters.waitFor({state:'attached'});
  if(await filters.getAttribute('open')===null)await filters.locator('summary').click();
}
// Phone shows filters as a bottom sheet over the page (ADR-154): apply one filter, then close the sheet like a learner taps Done.
async function useLibraryFilter(page,label,value) {
  await ensureLibraryFilters(page);await page.getByLabel(label,{exact:true}).selectOption(value);
  const filters=page.locator('.cw-filter-disclosure');if(await filters.count()&&await filters.getAttribute('open')!==null)await filters.locator('summary').click();
}
// Read resolved paint, including the tint gradient, in the actual browser.
function navigationPaint() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');
  const alpha = color => {
    context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3] / 255;
  };
  const paint = (node, pseudo) => {
    if (!node) return { base: 0, maximum: 0, blur: 'none' };
    const styles = getComputedStyle(node, pseudo), base = alpha(styles.backgroundColor);
    const stops = styles.backgroundImage === 'none' ? [] : styles.backgroundImage.match(/(?:color|rgba?|hsla?|oklab|oklch|lab|lch)\([^)]*\)|transparent/g);
    if (styles.backgroundImage !== 'none' && !stops?.length) throw new Error('Unrecognized navigation background paint: ' + styles.backgroundImage);
    const gradient = Math.max(0, ...(stops || []).map(alpha));
    return { base, maximum: gradient + (1 - gradient) * base, blur: styles.backdropFilter || styles.webkitBackdropFilter || 'none' };
  };
  const headerNode = document.querySelector('.mlos-header');
  const header = paint(headerNode, getComputedStyle(headerNode, '::before').content === 'none' ? undefined : '::before'), menu = paint(document.querySelector('#mlos-workspace-menu'));
  const nav = paint(document.querySelector('.mlos-header>.mlos-master-nav'));
  return { header, menu, stackedMaximum: nav.maximum + (1 - nav.maximum) * header.maximum };
}
const engines = await import(process.env.PLAYWRIGHT_MODULE_URL || 'playwright');
const engine = process.env.BROWSER_ENGINE || 'chromium';
assert.ok(['chromium', 'webkit'].includes(engine));
const flatten = rows => rows.flatMap(row => [row, ...flatten(row.children)]);
const destinations = MASTERS.flatMap(master => flatten(navigationFor(master.id, { isAdmin: true })));
for (const row of destinations) {
  const target = new URL(row.href, 'http://localhost');
  assert.ok(publicFileSet.has(target.pathname === '/' ? 'web/index.html' : target.pathname.slice(1)), row.href);
}
const directory = await mkdtemp(join(tmpdir(), 'mlos-navigation-browser-'));
await buildPages({ outputDirectory: directory });
const headers = Object.fromEntries((await readFile(join(directory, '_headers'), 'utf8')).split('\n').filter(l => /^\s+[^:]+:/.test(l)).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost'), path = url.pathname;
  // Cloudflare static assets redirect HTML page links to canonical clean URLs.
  if (path.endsWith('.html') && publicFileSet.has(path.slice(1))) {
    res.writeHead(308, { Location: path.slice(0, -5) + url.search }); return res.end();
  }
  const cleanFile = path.replace(/\/$/, '').slice(1) + '.html';
  const file = path === '/' ? 'web/index.html' : publicFileSet.has(path.slice(1)) ? path.slice(1) : publicFileSet.has(cleanFile) ? cleanFile : path.slice(1);
  if (!publicFileSet.has(file)) { res.writeHead(404); return res.end(); }
  try { res.writeHead(200, { ...headers, 'Content-Type': file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.png') ? 'image/png' : 'text/javascript' }); res.end(await readFile(join(directory, file))); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const JUMP_LEARNER = { id: '22222222-2222-4222-8222-222222222222', email: 'jump-learner@example.invalid', isAdmin: false, createdAt: '2026-12-01T00:00:00Z', lastSignInAt: '2026-12-10T00:00:00Z' };
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'fixture@example.invalid', identities: [{ provider: 'email', identity_data: { email_verified: true } }], app_metadata: { providers: ['email'] } };
const classification = { subjects: ['medicine'], systems: ['respiratory'], organs: ['lung'], domains: [], tasks: ['diagnosis'] };
const question = { questionId: 'fixture-q', questionVersionId: 'fixture-q@1', stem: 'Synthetic question for UI verification only', options: [{ optionId: 'a', text: 'Alpha' }, { optionId: 'b', text: 'Beta' }], conceptLinks: [{ conceptId: 'fixture-c', role: 'primary' }], classification, origins: [], home: { kind: 'original', exams: [], platforms: [] }, observed: { attempts: 0, wrong: 0, state: 'unattempted', repeatedWrong: false }, intelligence: { presentation: ['clinical-vignette'], qualifiers: [], responseFormat: 'single-best-answer' } };
const library = { concepts: [{ conceptId: 'fixture-c', label: 'Synthetic concept', aliases: [], classification }], questions: [question], notes: [{ noteVersionId: 'fixture-n@1', conceptId: 'fixture-c', title: 'Synthetic source note', bodyMarkdown: 'UI verification only. No real clinical content.' }], links: [] };
const browser = await engines[engine].launch({ headless: process.env.NAVIGATION_HEADED !== '1', ...(engine === 'chromium' && process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}) }), errors = [];
try {
  const layouts = engine === 'webkit' ? [['ipad-portrait', 820, 1180], ['ipad-landscape', 1180, 820], ['ipad-split', 620, 1024]] : [['phone', 390, 844], ['tablet', 820, 1180], ['desktop', 1440, 1000]];
  for (const [name, width, height] of layouts) {
    const touch = engine === 'webkit' || width < 900;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: engine === 'webkit', deviceScaleFactor: engine === 'webkit' ? 2 : 1 });
    const activate = async locator => {
      await page.waitForLoadState('networkidle');
      const local = page.locator('#mlos-workspace-menu a,#mlos-workspace-menu button,#mlos-workspace-menu summary,.mlos-panel a,.mlos-panel button,.mlos-panel summary');
      if (await locator.and(local).count()) await openTools();
      if (await locator.count()) {
        const groups = await locator.first().evaluate(node => {
          const keys = []; for (let parent = node.matches('summary') ? node.parentElement.parentElement : node.parentElement; parent; parent = parent.parentElement) if (parent.matches('details[data-group]') && !parent.open) keys.unshift(parent.dataset.group); return keys;
        });
        for (const key of groups) await page.locator('details[data-group="' + key + '"] > summary').click();
      }
      return touch ? locator.tap() : locator.click();
    };
    await context.addInitScript(value => {
      if (sessionStorage.getItem('mlos-navigation-fixture-seeded')) return;
      localStorage.setItem('mlos-supabase-auth-v1', JSON.stringify({ accessToken: 'fixture', refreshToken: 'fixture', expiresAt: 2100000000, user: value }));
      // ADR-232: this fixture is an existing learner who finished first-run setup.
      localStorage.setItem('mlos-first-run-v1', 'done');
      sessionStorage.setItem('mlos-navigation-fixture-seeded', 'true');
    }, user);
    const page = await context.newPage(); page.on('pageerror', error => { errors.push(error.message); console.error('Navigation page error', name, page.url(), error.message); });
    const openTools = async () => {
      await page.waitForFunction(value => document.body?.dataset.navigationLayout === (value < 600 ? 'phone' : 'top') && (value < 600 || Boolean(document.querySelector('.mlos-header>.mlos-master-nav'))), page.viewportSize().width);
      if (page.viewportSize().width < 600) {
        // Authorization can replace the learner shell with the Admin shell after
        // layout readiness. Resolve the current control when it becomes actionable.
        if (await page.locator('.mlos-panel[hidden]').count()) {
          // ADR-155: inside Home/Study/Library/Exams the phone ≡ button gives way to the area menu,
          // whose "All sections & settings" opens the same drawer.
          if (await page.evaluate(() => document.body.dataset.phoneAreaNav === 'true' && Boolean(document.querySelector('.mlos-tabbar')))) {
            await page.locator('[data-area-menu]').click();
            await page.getByRole('button', { name: 'All sections & settings', exact: true }).click();
            await page.locator('.mlos-panel:not([hidden])').waitFor();
          } else await page.getByRole('button', { name: /^(Admin tools|.+: expand navigation)$/ }).click();
        }
        return;
      }
      if (await page.locator('#mlos-workspace-menu').isVisible()) return;
      const url = new URL(page.url()), master = routeIdentity(url.pathname, url.search, url.hash).master;
      const trigger = page.locator('[data-workspace-menu="' + master + '"]').first();
      if (!(await trigger.isVisible()) && master === 'account') await page.getByLabel('Account menu', { exact: true }).click();
      await trigger.click();
      await page.locator('#mlos-workspace-menu').waitFor({ state: 'visible' });
    };
    const closeTools = async () => { if (page.viewportSize().width < 600) { if (!(await page.locator('.mlos-panel[hidden]').count()) && await page.evaluate(() => document.body.dataset.phoneAreaNav === 'true')) { await page.keyboard.press('Escape'); await page.locator('.mlos-panel[hidden]').waitFor({ state: 'attached' }); } else if (!(await page.locator('.mlos-panel[hidden]').count())) await page.getByRole('button', { name: await page.locator('.mlos-admin-toolbar').count() ? /^Admin tools$/ : /^.+: collapse navigation$/ }).click(); } else await page.keyboard.press('Escape'); };
    // Phone pin buttons are temporarily hidden by design. Seed/toggle the existing
    // persisted preference in the test harness; real pin clicks remain tested from 600px.
    const togglePinForNavigationTest = async key => {
      if (page.viewportSize().width >= 600) return activate(page.locator('#mlos-local-nav [data-pin="' + key + '"]'));
      await page.evaluate(pinKey => {
        const existing = JSON.parse(localStorage.getItem('mlos-navigation-v1'));
        const pins = existing.pins.includes(pinKey)
          ? existing.pins.filter(value => value !== pinKey)
          : [...existing.pins, pinKey];
        window.dispatchEvent(new CustomEvent('mlos:preferences', { detail: { prefs: { ...existing, pins } } }));
      }, key);
    };
    // Wait for background access reads before abandoning a document. WebKit
    // reports canceled cross-origin fixture reads as access-control errors.
    const go = async url => { await page.waitForLoadState('networkidle'); await page.goto(url); };
    const reload = async () => { await page.waitForLoadState('networkidle'); await page.reload(); };
    const writes = [], learnerActions = [], nmcUploads = []; let attemptReviewState = "available", admin = true, selectionLibrary = library, selectedIds = null, libraryUnavailable = false, flagsUnavailable = false, alertsUnavailable = false, largeFlags = false, accessStatus = 200, projectionUnavailable = false, projectionDelayed = false, dashboardUnavailable = false, dashboardReads = 0, logoutFails = false;
    await page.route(/^https:\/\/(iyapppmeieqhflnzslao\.supabase\.co|api\.medretica\.com)\//, async route => {
      const req = route.request(), path = new URL(req.url()).pathname;
      const reply = (body, status = 200) => route.fulfill({ status, headers: { 'access-control-allow-origin': origin }, contentType: 'application/json', body: JSON.stringify(body) });
      // ADR-240: the typed-confirmation check records learner actions apart from other writes.
      if (path.endsWith('/owner-api/learner-actions')) { learnerActions.push(JSON.parse(req.postData() || '{}')); return reply({ eventId: 'fixture-audit-event-1' }); }
      // ADR-241: the NMC uploads on the Import page are recorded apart from other writes.
      if (req.method() === 'POST' && path.endsWith('/owner-api/nmc-preview/prerequisite-drafts')) { const body = JSON.parse(req.postData() || '{}'); nmcUploads.push(body); return reply({ links: body.links?.length || 0 }); }
      if (req.method() !== 'GET') writes.push(path);
      if (path.endsWith('/auth/v1/logout')) return reply({}, logoutFails ? 503 : 200);
      if (path.endsWith('/auth/v1/user')) return reply(user);
      if (path.endsWith('/review-api/me')) return accessStatus === 200 ? reply({ isAdmin: admin, reviewKinds: admin ? ['medical', 'references', 'rights'] : [] }) : reply({ error: 'synthetic_access_failure' }, accessStatus);
      // Owner dashboard APIs are independent of the navigation integration under test.
      if (path.endsWith('/owner-api/dashboard')) { dashboardReads++; return dashboardUnavailable ? reply({ error: 'synthetic_dashboard_failure' }, 503) : reply({
        contractId: 'owner-admin-dashboard-v1', owner: { singleton: true, email: 'fixture@example.invalid' },
        generatedAt: '2026-10-12T00:00:00Z', users: { total: 0, recent: [] }, learning: {},
        content: { catalogVersion: 407, questions: 0, sources: 0, concepts: 0, openLearnerReports: 2, closedLearnerReports: 5, unresolvedRights: 1, pendingReview: { medical: 1 } },
        learnerAdministration: { auditEvents: 0 }, reviewAuthority: { temporary: true, grants: [] },
        ai: { telemetryAvailable: false }, infrastructure: { database: 'healthy', publicTableCount: 0, cloudflare: { status: 'healthy' } }
      }); }
      if (path.endsWith('/owner-api/infrastructure-alerts')) return alertsUnavailable ? reply({ error: 'synthetic_alerts_outage' }, 503) : reply({ alerts: [{ state: 'open', severity: 'warning', provider: 'Synthetic edge', status: 'test-only issue' }] });
      if (path.endsWith('/owner-api/content-integrity')) return reply({
        contractId: 'owner-catalog-integrity-v1', catalogVersion: 407,
        scanComplete: true, evidenceScope: 'structural_only', clinicalAccuracyVerified: false,
        rightsVerified: false, crossTableAtomicSnapshot: false, observedAt: '2026-10-12T00:00:00Z',
        emptyCatalog: true, findingCount: 0, byCode: {}, findings: [], findingsTruncated: false,
        totals: { questions: 0, concepts: 0, sources: 0, notes: 0, noteQuestionLinks: 0, questionMetadata: 0, conceptMetadata: 0 }
      });
      if (path.endsWith('/owner-api/source-watch')) return reply({
        contractId: 'owner-medical-source-watch-v1', catalogVersion: 407, asOf: '2026-10-12T00:00:00Z',
        sourceCount: 0, sourcesWithSightings: 0, pendingVerification: 0,
        unmatchedHistoricalSightings: 0, sources: [], scope: 'owner_submitted_evidence_only',
        automatedWebChecks: false, medicalUpdateVerified: false, clinicalApprovalGranted: false
      });
      if (path.endsWith('/owner-api/feature-flags')) {
        if (largeFlags) await new Promise(resolve => setTimeout(resolve, 300));
        return flagsUnavailable ? reply({ error: 'synthetic_flags_outage' }, 503) : reply({ flags: largeFlags ? [{ featureKey: 'synthetic_navigation_gate', audience: 'off', description: 'Navigation fixture only; never submitted.' }] : [] });
      }
      // ADR-238: synthetic pipeline sources (no real data).
      if (path.endsWith('/owner-api/nmc-preview/staged-batches')) return reply({ contractId: 'nmc-concept-staged-batches-v1', batches: [{ batchId: 'fixture-a', stagedAt: '2026-12-13T00:00:00Z', acceptedAt: null, items: 3 }, { batchId: 'fixture-b', stagedAt: '2026-12-12T00:00:00Z', acceptedAt: '2026-12-12T06:00:00Z', items: 4 }] });
      if (path.endsWith('/owner-api/nmc-preview/recalled-questions/release-queue')) return reply({ contractId: 'recalled-release-queue-v1', releasedTotal: 12, ready: [{ id: 'fixture-r1' }, { id: 'fixture-r2' }], notChecked: [{ id: 'fixture-n1' }, { id: 'fixture-n2' }, { id: 'fixture-n3' }], imageNeedsReplacing: [{ id: 'fixture-i1' }], undoable: [] });
      if (path.endsWith('/owner-api/nmc-preview/recalled-questions')) return reply({ contractId: 'recalled-question-drafts-v1', subjects: [{ subject: 'Fixture subject', total: 18, eligible: 16 }] });
      // ADR-240: one synthetic learner for Jump to and the typed confirmation.
      if (path.endsWith('/owner-api/learners')) return reply({ learners: [JUMP_LEARNER] });
      if (path.endsWith('/owner-api/learner')) return reply({ learner: { ...JUMP_LEARNER, betaActive: false, isSuspended: false }, audit: [] });
      if (path.includes('/owner-api/')) return reply({});
      if (path.endsWith('/review-api/transfer-pairs')) {
        if (projectionDelayed) await new Promise(resolve => setTimeout(resolve, 1000));
        return projectionUnavailable ? reply({ error: 'synthetic_projection_failure' }, 503) : reply({ pairs: [] });
      }
      // The review shell may read distinct gate queues; navigation checks never approve content.
      if (path.includes('/review-api/')) return reply({ items: [], questions: [], notes: [], queue: [], sources: [], reviews: [], pending: [], reviewKinds: admin ? ['medical', 'references', 'rights'] : [] });
      // ADR-223: a learner never offered the confidence choice; Home and Account show nothing for it.
      if (path.endsWith('/study-api/answer-confidence/calibration')) return reply({ contractId: 'answer-calibration-v1', counted: 0, minTotal: 50, minPerLevel: 10, ready: false, moreNeeded: 50, captureEnabled: false, levels: [], excluded: { keyNotConfirmed: 0, laterAttempts: 0 } });
      if (path.endsWith('/study-api/answer-confidence/status')) return reply({ contractId: 'answer-confidence-feature-status-v1', featureKey: 'answer_confidence_capture', enabled: false, authority: 'server_entitlement' });
      if (path.endsWith('/content-library-api/library')) return libraryUnavailable ? reply({ error: 'fixture_library_unavailable' }, 503) : reply(selectionLibrary);
      if (path.endsWith('/content-library-api/relationships')) return reply({versions:[],reviewKinds:[]});
   if (path.endsWith('/content-library-api/imports')) return reply({ imports: [] });
      if (path.endsWith('/content-library-api/study')) { selectedIds = req.postDataJSON().questionVersionIds; return reply({ sessionId: 'owned-selection', resumedExisting: true }); }
      if (path.endsWith('/study-api/questions')) return reply({ questions: [question] });
      if (path.endsWith('/study-api/media')) return reply({ media: [] });
      if (path.endsWith('/study-api/progress')) return reply({ attempts: 0, correct: 0, accuracy: null, concepts: [] });
      if (path.endsWith('/study-api/sessions/open')) return reply({ contractId: 'study-open-session-v1', session: null });
      if (path.endsWith('/study-api/revision/forecast')) return reply({ contractId: 'revision-forecast-v1', timeZone: 'Asia/Kolkata', today: '2026-10-01', dayCount: 14, total: 0, overdueInToday: 0, laterThanWindow: 0, days: [], schedulingAuthority: false });
      if (path.endsWith('/study-api/revision/due')) return reply({ dueCount: 0, unseenCount: 1, items: [] });
      if (path.endsWith('/study-api/exam-simulator/readiness')) return reply({ ready: false, eligibleUniqueQuestions: 1, requiredUniqueQuestions: 180, shortage: 179 });
      if (path.endsWith('/study-api/exam-simulator/runs/current')) return reply({ contractId: 'exam-run-view-v1', run: null });
      if (path.endsWith('/study-api/exam-simulator/test-readiness')) return reply({ error: 'internal_exam_test_forbidden' }, 403);
      if (path.endsWith('/study-api/retention-probe/consent')) return reply({ consent: null, protocol: null, activation: { active: false } });
      if (path.endsWith('/study-api/activity')) return reply({ items: [{ questionVersionId: 'fixture-q@1', correct: false, representation: 'concise-practice', recordedAt: '2026-10-01T00:00:00Z' }, { attemptId:'fixture-attempt',questionVersionId:'fixture-q@1',correct:false,representation:'original',recordedAt:'2026-10-01T00:00:00Z' }], nextOffset:50 });
      if (path.endsWith('/study-api/attempts/fixture-attempt/review')) {
        if (attemptReviewState === 'error') return reply({error:'synthetic_read_failure'},503);
        return reply({availability:attemptReviewState,attempt:{questionVersionId:'fixture-q@1',correct:false},question:attemptReviewState === 'available' ? question : null,receipt:attemptReviewState === 'available' ? {selectedOptionId:'a',answerOptionId:'b',explanation:'Saved synthetic explanation',sources:[]} : null});
      }
      if (path.endsWith('/study-api/exam-simulator/history')) return reply({ runs: [{ runId: 'owned-run', examId: 'synthetic', status: 'completed', startedAt: '2026-10-01T00:00:00Z' }, { runId: 'cancelled-run', status: 'cancelled' }], nextOffset: null });
      if (path.endsWith('/study-api/diagnostics/mistakes')) return reply({ fingerprints: [] });
      if (path.endsWith('/study-api/exam-dna')) return reply({ concepts: [] });
      throw new Error('Unexpected navigation request ' + req.method() + ' ' + path);
    });
    await go(origin + '/web/library.html?view=subjects');
    // ADR-237: each view loads its own modules, so settle on what the open view needs.
    const settleAdmin = () => page.waitForFunction(() => {
      const app = document.getElementById('admin-app'), research = document.querySelector('[data-admin-panel="research"]');
      if (app?.dataset.adminModules !== 'ready' || !research || research.textContent.includes('Loading admin evidence')) return false;
      if (!(app.dataset.adminViewModules || '').split(' ').includes('operations')) return true;
      const features = document.getElementById('owner-features-state'), alerts = document.getElementById('owner-alerts-state');
      return Boolean(features && !features.textContent.includes('Loading feature gates') && alerts && !alerts.textContent.includes('Loading infrastructure alerts'));
    });
    const visiblePanels = () => page.locator('[data-admin-panel]:visible').evaluateAll(nodes => [...new Set(nodes.map(node => node.dataset.adminPanel))].sort());
    const expectedPanels = panels => page.evaluate(ids => ids.filter(id => document.querySelector('[data-admin-panel="' + id + '"]')).sort(), panels);
    // Regression: Glass must produce perceptible transparency in both the header
    // and contextual menu. Merely declaring a blur on near-opaque paint is insufficient.
    if (width >= 600) {
      await go(origin + '/web/workspace.html?master=account&section=preferences');
      await page.getByLabel('Surface style', { exact: true }).selectOption('glass');
      await go(origin + '/web/library.html?view=subjects'); await openTools();
      const paint = await page.evaluate(navigationPaint);
      assert.ok(paint.menu.base < .85 && paint.menu.maximum < .90, 'Glass contextual menu remains visibly translucent: ' + JSON.stringify(paint));
      assert.ok(paint.header.base < .85 && paint.stackedMaximum < .90, 'Glass header avoids stacked opaque paint: ' + JSON.stringify(paint));
      assert.notEqual(paint.menu.blur, 'none', 'contextual Glass declares a backdrop blur');
      assert.equal(await page.locator('.mlos-header').evaluate(node => getComputedStyle(node).backdropFilter || getComputedStyle(node).webkitBackdropFilter || 'none'), 'none', 'header container does not trap popup descendants in a backdrop root');
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'glass-initial-menu-' + name + '.png'), fullPage: false });
      // Verify rendered frosting against an ordinary main-content backdrop.
      // A computed blur alone can pass while ancestor/compositing rules suppress it.
      const probeRules = await page.evaluate(() => {
        const sheet = [...document.styleSheets].find(s => s.href?.endsWith('/web/navigation.css'));
        const first = sheet.cssRules.length;
        sheet.insertRule('main{background:repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 4px)}', first);
        sheet.insertRule('#mlos-workspace-menu>*,main>*{visibility:hidden}', first + 1);
        return first;
      });
      // The header (and the menu inside it) slides on a 0.2s transform transition
      // (ADR-155 collapse). A rect or screenshot taken mid-slide reads a fractional
      // top (61.76px instead of 62px) and a half-composited blur, so wait for rest.
      const settleGlass = () => page.waitForFunction(() => document.getAnimations().filter(animation => {
        const target = animation.effect?.target;
        return target?.closest?.('.mlos-header, #mlos-workspace-menu');
      }).every(animation => animation.playState !== 'running')).then(() => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))))
        .then(() => page.waitForFunction(() => document.getAnimations().filter(animation => animation.effect?.target?.closest?.('.mlos-header, #mlos-workspace-menu')).every(animation => animation.playState !== 'running')));
      await settleGlass();
      const rect = await page.locator('#mlos-workspace-menu').boundingBox();
      const clip = { x: Math.ceil(rect.x + 30), y: Math.ceil(rect.y + 80), width: 64, height: 64 };
      const pixelContrast = async (bytes, suffix) => {
        const url = origin + '/__glass-paint-' + name + '-' + suffix + '.png';
        await page.route(url, route => route.fulfill({ contentType: 'image/png', body: bytes }));
        return page.evaluate(async ({ src, clip }) => {
          const image = new Image(); image.src = src; await image.decode();
          const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
          const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
          if (image.width !== Math.round(innerWidth * devicePixelRatio) || image.height !== Math.round(innerHeight * devicePixelRatio)) throw new Error('Glass screenshot/sample viewport mismatch');
          const scale = image.width / innerWidth;
          const rgba = context.getImageData(Math.round(clip.x * scale), Math.round(clip.y * scale), Math.round(clip.width * scale), Math.round(clip.height * scale)).data, values = [];
          for (let i = 0; i < rgba.length; i += 4) values.push(rgba[i] / 255);
          const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
          return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
        }, { src: url, clip });
      };
      await settleGlass();
      const frosted = await page.screenshot({ fullPage: false, ...(process.env.SCREENSHOT_DIR ? { path: join(process.env.SCREENSHOT_DIR, 'glass-probe-frosted-' + name + '.png') } : {}) });
      await page.evaluate(first => {
        const sheet = [...document.styleSheets].find(s => s.href?.endsWith('/web/navigation.css'));
        sheet.insertRule('#mlos-workspace-menu{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}', first + 2);
      }, probeRules);
      await settleGlass();
      const clear = await page.screenshot({ fullPage: false, ...(process.env.SCREENSHOT_DIR ? { path: join(process.env.SCREENSHOT_DIR, 'glass-probe-clear-' + name + '.png') } : {}) });
      const frostedContrast = await pixelContrast(frosted, 'frosted'), clearContrast = await pixelContrast(clear, 'clear');
      await page.evaluate(first => {
        const sheet = [...document.styleSheets].find(s => s.href?.endsWith('/web/navigation.css'));
        for (let i = 0; i < 3; i++) sheet.deleteRule(first);
      }, probeRules);
      let renderingUnavailable = false;
      if (!(clearContrast > .04 && frostedContrast < clearContrast * .25)) {
        // A separate control distinguishes a navigation defect from snapshot
        // paths that parse backdrop-filter but do not render it at all.
        const probe = await context.newPage(), probeUrl = origin + '/__glass-capability.html';
        await probe.route(probeUrl, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html{background:repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 4px)}body{margin:0;min-height:100vh}#probe{position:fixed;left:' + rect.x + 'px;top:' + rect.y + 'px;width:380px;height:300px;background:rgba(221,232,220,.76);backdrop-filter:blur(32px);-webkit-backdrop-filter:blur(32px)}</style><div id="probe"></div>' }));
        try {
          await probe.goto(probeUrl);
          const geometry = await probe.locator('#probe').evaluate(node => ({ x: node.getBoundingClientRect().x, y: node.getBoundingClientRect().y, width: innerWidth, blur: getComputedStyle(node).backdropFilter || getComputedStyle(node).webkitBackdropFilter || 'none' }));
          // Chrome snaps the probe's fixed left/top to 1/64px layout units, so a
          // fractional menu position (for example 61.761px) lands at 61.75px.
          assert.equal(geometry.width, width); assert.ok(Math.abs(geometry.x - rect.x) < 1 / 32, 'probe x ' + geometry.x + ' matches menu x ' + rect.x); assert.ok(Math.abs(geometry.y - rect.y) < 1 / 32, 'probe y ' + geometry.y + ' matches menu y ' + rect.y); assert.notEqual(geometry.blur, 'none');
          const minimalBlur = await pixelContrast(await probe.screenshot({ fullPage: false }), 'minimal-blur');
          await probe.evaluate(() => { const node = document.querySelector('#probe'); node.style.setProperty('backdrop-filter', 'none', 'important'); node.style.setProperty('-webkit-backdrop-filter', 'none', 'important'); });
          assert.equal(await probe.locator('#probe').evaluate(node => getComputedStyle(node).backdropFilter || getComputedStyle(node).webkitBackdropFilter || 'none'), 'none');
          const minimalClear = await pixelContrast(await probe.screenshot({ fullPage: false }), 'minimal-clear');
          assert.ok(minimalClear > .04, 'independent clear control contains visible stripes');
          renderingUnavailable = Math.abs(minimalBlur - minimalClear) < .005;
          if (renderingUnavailable) console.warn('GLASS_FROST_VERIFICATION_UNAVAILABLE', JSON.stringify({ engine, name, minimalBlur, minimalClear, geometry }));
        } finally { await probe.close(); }
      }
      if (!renderingUnavailable) {
        assert.ok(clearContrast > .04 && frostedContrast < clearContrast * .25, 'Glass actually frosts the backdrop: ' + JSON.stringify({ frostedContrast, clearContrast, rect }));
        console.log('GLASS_FROST_VERIFIED', JSON.stringify({ engine, name, frostedContrast, clearContrast }));
      }
      await closeTools(); await go(origin + '/web/workspace.html?master=account&section=preferences');
      await page.getByLabel('Surface style', { exact: true }).selectOption('standard');
      await go(origin + '/web/library.html?view=subjects');
    }
    await page.getByRole('heading', { name: 'Subjects & Topics', exact: true }).waitFor();
    const mainNav = page.getByRole('navigation', { name: 'Main navigation', exact: true, includeHidden: true });
    const adminEntry = page.locator('#mlos-navigation a[data-master="admin"]');
    const enterAdmin = async () => {
      if (await adminEntry.evaluate(node => Boolean(node.closest('.mlos-account'))) && !(await page.locator('.mlos-account').evaluate(node => node.open))) await activate(page.getByLabel('Account menu', { exact: true }));
      await activate(adminEntry);
    };
    await adminEntry.waitFor({ state: 'attached' });
    assert.deepEqual(await mainNav.getByRole('link', { includeHidden: true }).evaluateAll(links => links.map(l => l.getAttribute('aria-label'))), width < 600 ? ['Home', 'Study', 'Library', 'Exams'] : ['Home', 'Study', 'Library', 'Exams', 'Master Admin']);
    assert.equal(await page.evaluate(() => document.body.dataset.rail), 'collapsed');

    assert.equal(await page.locator('[data-subject]').count(), 19);
    assert.equal(new URL(page.url()).pathname, '/web/library');
    assert.equal(await mainNav.getByRole('link', { includeHidden: true, name: 'Library', exact: true }).getAttribute('aria-current'), 'page');
    if (width >= 600) {
    const rowPositions = await mainNav.getByRole('link', { includeHidden: true }).evaluateAll(links => links.map(l => Math.round(l.getBoundingClientRect().top)));
    assert.equal(new Set(rowPositions).size, 1);
    } else if (width < 600) {
      assert.equal(await page.locator('.mlos-panel').isVisible(), false);
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).paddingLeft), '0px');
      assert.equal(await page.locator('.mlos-header').evaluate(node => node.getBoundingClientRect().height), 56);
      assert.equal(await page.locator('main').first().evaluate(node => node.getBoundingClientRect().width), await page.evaluate(() => document.documentElement.clientWidth));
      assert.equal(await page.getByRole('link', { name: 'Master Admin', exact: true }).count(), 0, 'admin master stays out of the closed phone header');
    }
    if (width < 600) {
      for (const phoneWidth of [320, 375, 390, 430]) {
        await page.setViewportSize({ width: phoneWidth, height });
        await page.waitForFunction(() => Boolean(document.querySelector('.mlos-mobile-menu')));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'phone content fits ' + phoneWidth);
        assert.equal(await page.locator('.mlos-header').evaluate(node => [...node.children].every(child => child.getBoundingClientRect().right <= innerWidth)), true, 'phone header fits ' + phoneWidth);
        await openTools();
        assert.equal(await mainNav.getByRole('link', { name: 'Home', exact: true }).isVisible(), true);
        const pinVisibility = await page.locator('#mlos-panel').evaluate(node => {
          const pins = [...node.querySelectorAll('.mlos-pin')];
          return {
            pinsPresent: pins.length > 0,
            allHidden: pins.every(button => getComputedStyle(button).display === 'none')
          };
        });
        assert.deepEqual(pinVisibility, { pinsPresent: true, allHidden: true },
          'phone hides shortcut-pin actions without removing their saved state ' + phoneWidth);
        const drawerFit = await page.locator('#mlos-panel').evaluate(node => {
          const rect = node.getBoundingClientRect();
          const visibleControls = [...node.querySelectorAll('nav a,nav button')].filter(control => control.getClientRects().length);
          return {
            width: rect.width,
            outsideWidth: innerWidth - rect.right,
            controlsFit: visibleControls.every(control => {
              const b = control.getBoundingClientRect();
              return b.left >= rect.left - 1 && b.right <= rect.right + 1;
            })
          };
        });
        const expectedWidth = Math.min(Math.max(216, phoneWidth * .58), 244, phoneWidth - 96);
        assert.ok(Math.abs(drawerFit.width - expectedWidth) < 2, 'actual phone drawer width ' + phoneWidth);
        assert.ok(drawerFit.outsideWidth >= 95, 'outside dismissal region ' + phoneWidth);
        assert.equal(drawerFit.controlsFit, true, 'drawer links and controls fit ' + phoneWidth);
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.activeElement && document.activeElement !== document.body);
        assert.equal(await page.evaluate(() => document.activeElement === (document.body.dataset.phoneAreaNav === 'true' ? document.querySelector('[data-area-menu]') : document.querySelector('.mlos-mobile-menu'))), true, 'drawer returns focus to its opener');
      }
      await page.setViewportSize({ width, height });
    }
    // Rotation dismisses temporary top menus and preserves legacy/device preferences.
    const savedLayout = await page.evaluate(() => JSON.parse(localStorage.getItem('mlos-navigation-v1')));
    for (const desktopExpanded of [false, true]) {
      await page.evaluate(value => window.dispatchEvent(new CustomEvent('mlos:preferences', { detail: { prefs: { ...JSON.parse(localStorage.getItem('mlos-navigation-v1')), expanded: value } } })), desktopExpanded);
      await page.setViewportSize({ width: 820, height: 1180 }); await openTools();
      assert.equal(await page.locator('#mlos-workspace-menu').isVisible(), true);
      await page.locator('.mlos-header [data-workspace-menu="study"]').click();
      assert.equal(await page.locator('.mlos-header [data-master="library"]').getAttribute('aria-current'), 'page');
      assert.equal(await page.locator('.mlos-header [data-workspace-menu="study"]').getAttribute('aria-expanded'), 'true');
      assert.equal(await page.locator('#mlos-workspace-menu').evaluate(node => node.getBoundingClientRect().left === Math.max(12, Math.min(document.querySelector('.mlos-header [data-workspace-menu="study"]').getBoundingClientRect().left, innerWidth - node.getBoundingClientRect().width - 12))), true, 'portrait tools stay anchored to the visible workspace');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.mlos-header [data-workspace-menu="study"]').evaluate(node => document.activeElement === node), true);
      await openTools();
      await page.setViewportSize({ width: 1180, height: 820 });
      await page.waitForFunction(() => document.body.dataset.navigationLayout === 'top' && document.getElementById('mlos-workspace-menu').hidden);
      assert.equal(await page.locator('.mlos-header [data-workspace-menu="library"]').evaluate(node => document.activeElement === node), true, 'rotation focus reaches the replacement header');
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).paddingLeft), '0px');
      await openTools(); await page.keyboard.press('Escape');
      assert.equal(await page.locator('[data-workspace-menu="library"]').evaluate(node => document.activeElement === node), true);
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('mlos-navigation-v1')).expanded), desktopExpanded);
    }
    for (const testWidth of [600, 620, 667, 744, 768, 820, 899, 900, 1000, 1180, 1279, 1280, 1440]) {
      await page.setViewportSize({ width: testWidth, height: 1000 });
      await page.waitForFunction(value => document.body.dataset.navigationLayout === 'top' && Boolean(document.querySelector('.mlos-header>.mlos-master-nav')), testWidth);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'header fit ' + testWidth);
      const headerControls = await page.locator('.mlos-header').evaluate(node => [...node.querySelectorAll('a,button,summary')].filter(n => n.getClientRects().length && !(n.closest('.mlos-account-menu') && !n.closest('.mlos-account').open)).map(n => ({ label: n.getAttribute('aria-label') || n.textContent.trim(), left: n.getBoundingClientRect().left, right: n.getBoundingClientRect().right })));
      const overflowingControls = headerControls.filter(n => n.left < 0 || n.right > testWidth);
      if (overflowingControls.length && process.env.SCREENSHOT_DIR) await page.screenshot({ path: process.env.SCREENSHOT_DIR + '/navigation-fit-' + testWidth + '.png', fullPage: true });
      assert.deepEqual(overflowingControls, [], 'visible controls fit ' + testWidth);
      const workspaces = page.locator('.mlos-header [data-master]');
      assert.equal(await workspaces.count(), 5, 'all authorized workspaces stay at the top ' + testWidth);
      assert.equal(await workspaces.evaluateAll(nodes => nodes.every(n => getComputedStyle(n.querySelector('span')).display !== 'none')), true, 'workspace labels remain visible ' + testWidth);
      assert.equal(await page.locator('.mlos-header [data-master],.mlos-header [data-workspace-menu]').evaluateAll(nodes => nodes.every(n => { const r = n.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; })), true, 'separate touch destinations and disclosures remain usable ' + testWidth);
    }
    // ADR-215: phones turned sideways get one slim top bar (≤48px) with icon-only workspace links
    // that keep their names and 44px targets, and no bottom tab bar.
    for (const [shortWidth, shortHeight] of [[640, 360], [667, 375], [844, 390], [932, 430]]) {
      await page.setViewportSize({ width: shortWidth, height: shortHeight });
      await page.waitForFunction(() => document.body.dataset.navigationLayout === 'top' && Boolean(document.querySelector('.mlos-header>.mlos-master-nav')));
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const slim = await page.evaluate(() => {
        const header = document.querySelector('.mlos-header').getBoundingClientRect();
        const links = [...document.querySelectorAll('.mlos-header .mlos-master-nav [data-master]')];
        const controls = [...document.querySelectorAll('.mlos-header a,.mlos-header button,.mlos-header summary')].filter(n => n.getClientRects().length && !n.closest('.mlos-account-menu'));
        return {
          headerHeight: Math.round(header.height), overflow: document.documentElement.scrollWidth > innerWidth,
          tabbar: Boolean(document.querySelector('.mlos-tabbar')) && getComputedStyle(document.querySelector('.mlos-tabbar')).display !== 'none',
          iconOnly: links.length === 5 && links.every(n => getComputedStyle(n.querySelector('span')).display === 'none' && n.getAttribute('aria-label') && n.querySelector('svg,.mlos-icon')?.getClientRects().length),
          targets: [...document.querySelectorAll('.mlos-header .mlos-master-nav [data-master],.mlos-header .mlos-master-nav [data-workspace-menu]')].filter(n => { const r = n.getBoundingClientRect(); return !(r.width >= 44 && r.height >= 44 && r.bottom <= header.bottom + 0.5); }).map(n => { const r = n.getBoundingClientRect(); return (n.getAttribute('aria-label') || n.textContent.trim()) + ' ' + Math.round(r.width) + '×' + Math.round(r.height) + ' bottom ' + Math.round(r.bottom); }),
          outside: controls.filter(n => { const r = n.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).map(n => n.getAttribute('aria-label') || n.textContent.trim())
        };
      });
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'navigation-slim-' + shortWidth + 'x' + shortHeight + '-' + name + '.png'), fullPage: false });
      assert.deepEqual(slim, { headerHeight: Math.min(48, slim.headerHeight), overflow: false, tabbar: false, iconOnly: true, targets: [], outside: [] }, 'slim landscape bar at ' + shortWidth + '×' + shortHeight);
      assert.ok(slim.headerHeight <= 48 && slim.headerHeight >= 44, 'slim bar height ' + slim.headerHeight + ' at ' + shortWidth + '×' + shortHeight);
    }
    await page.setViewportSize({ width, height });
    await page.evaluate(prefs => window.dispatchEvent(new CustomEvent('mlos:preferences', { detail: { prefs } })), savedLayout);
    await page.waitForFunction(value => document.body?.dataset.navigationLayout === (value < 600 ? 'phone' : 'top') && document.body.dataset.rail === 'collapsed', width);
    await activate(page.getByLabel('Account menu', { exact: true }));
    const accountMenu = page.getByRole('navigation', { name: 'Account navigation', exact: true });
    for (const label of ['Profile', 'Preferences', 'Account & Security']) {
      const link = accountMenu.getByRole('link', { name: label, exact: true });
      assert.equal(await link.isVisible(), true, 'avatar label remains accessible at ' + name);
      assert.equal(await link.evaluate(node => getComputedStyle(node).justifyContent), 'flex-start', 'avatar labels align beside icons');
      assert.notEqual(await link.locator('span').evaluate(node => getComputedStyle(node).display), 'none');
    }
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.mlos-account').evaluate(node => node.open), false);
    assert.equal(await page.getByLabel('Account menu', { exact: true }).evaluate(node => document.activeElement === node), true);
    await openTools();
    assert.equal(await page.locator('#mlos-local-nav').evaluate(node => getComputedStyle(node).display), 'grid');
    if (width >= 600) assert.equal(await page.locator('main').first().evaluate(node => node.inert || Boolean(node.closest('[inert]'))), false, 'top menu leaves the learning canvas usable');
    await activate(page.locator('#mlos-local-nav > details[data-group="library:subjects"] > summary'));
    await activate(page.locator('#mlos-local-nav details[data-group="library:subjects:index"] > summary'));
    await activate(page.locator('#mlos-local-nav > details[data-group="library:references"] > summary'));
    assert.equal(await page.locator('#mlos-local-nav > details[data-group="library:subjects"]').getAttribute('open'), '');
    assert.equal(await page.locator('#mlos-local-nav > details[data-group="library:references"]').getAttribute('open'), '');
    if (width >= 600) assert.equal(await page.locator('#mlos-workspace-menu').evaluate(node => { const r = node.getBoundingClientRect(); return r.top >= 56 && r.bottom <= innerHeight && node.scrollHeight > node.clientHeight; }), true, 'long independent indexes scroll inside the viewport');
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'navigation-library-index-' + name + '.png'), fullPage: false });
    await togglePinForNavigationTest('library:subjects');
    assert.equal(await page.getByRole('navigation', { name: 'Pinned shortcuts', includeHidden: true }).count(), 0, 'same-workspace pin does not duplicate its destination');
    await page.keyboard.press('Control+k');
    await page.getByRole('searchbox', { name: 'Search all published content', exact: true }).fill('Preserved search');
    // ADR-155: inside the phone learning areas the appearance switch lives in the account menu.
    // ADR-215: on small tablets (600–899px) the switch also lives in the account menu.
    if (await page.evaluate(() => document.body.dataset.phoneAreaNav === 'true' || (document.body.dataset.navigationLayout === 'top' && innerWidth < 900))) {
      await page.getByLabel('Account menu', { exact: true }).click();
      await page.getByRole('button', { name: 'Dark mode: off', exact: true }).click();
      await page.keyboard.press('Control+k');
    } else await page.getByRole('button', { name: 'Switch to dark appearance', exact: true }).click();
    assert.equal(await page.getByRole('searchbox', { name: 'Search all published content', exact: true }).inputValue(), 'Preserved search');
    await page.getByRole('searchbox', { name: 'Search all published content', exact: true }).fill('');
    await page.keyboard.press('Escape');
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.appearance), 'dark');
    await reload(); await page.getByRole('heading', { name: 'Subjects & Topics', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.appearance), 'dark');
    assert.equal(await page.evaluate(() => document.body.dataset.rail), 'collapsed');
    if (width >= 900) await closeTools();
    await activate(mainNav.getByRole('link', { includeHidden: true, name: 'Study', exact: true }));
    await page.getByRole('heading', { name: 'Your study workspace.', exact: true }).waitFor();
    await openTools();
    assert.equal(await page.locator('#mlos-local-nav a[aria-current]').innerText(), 'Study Now');
    await page.getByRole('navigation', { name: 'Pinned shortcuts', includeHidden: true }).waitFor({ state: 'attached' });
    await activate(mainNav.getByRole('link', { includeHidden: true, name: 'Exams', exact: true }));
    await page.getByRole('heading', { name: 'Practice the exam with timed, locked sections.', exact: true }).waitFor();
    await activate(mainNav.getByRole('link', { includeHidden: true, name: 'Home', exact: true }));
    await page.getByRole('heading', { name: 'What should you study next?', exact: true }).waitFor();
    await page.getByRole('button', { name: '5 min', exact: true }).click();
    assert.match(await page.locator('[data-study-start]').getAttribute('href'), /studyNow=5$/);
    await activate(page.getByLabel('Account menu', { exact: true }));
    await activate(page.getByRole('navigation', { name: 'Account navigation', exact: true }).getByRole('link', { name: 'Profile', exact: true }));
    await page.getByRole('heading', { name: 'Your Medretica account.', exact: true }).waitFor();
    await adminEntry.waitFor({ state: 'attached' });
    if (width >= 900 && await page.evaluate(() => document.body.dataset.rail === 'expanded')) await closeTools();
    await activate(page.locator('#mlos-local-nav a[href="/web/account.html#research"]'));
    await page.waitForFunction(() => location.hash === '#research');
    await openTools();
    assert.equal(await page.locator('#mlos-local-nav a[aria-current]').innerText(), 'Research Participation');
    await page.goBack();
    await page.waitForFunction(() => location.hash === '');
    await openTools();
    assert.equal(await page.locator('#mlos-local-nav a[aria-current]').innerText(), 'Overview');
    await enterAdmin();
    await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
    await page.locator('#owner-home').waitFor();
    await settleAdmin();
    // ADR-238: Today is one panel: Needs you now, the health strip and the platform snapshot.
    assert.deepEqual(await visiblePanels(), ['overview']);
    assert.match(await page.locator('#owner-home').innerText(), /Needs you now/);
    assert.match(await page.locator('#owner-home').innerText(), /Platform snapshot/);
    assert.doesNotMatch(await page.locator('#owner-home').innerText(), /—/);
    assert.equal(await page.locator('#owner-home form').count(), 0);
    // ADR-237 page header: title, one-line purpose, Updated and Refresh; no eyebrow or owner badge.
    assert.match(await page.locator('#admin-view-purpose').innerText(), /\S/);
    await page.locator('#admin-updated:not([hidden])').waitFor();
    assert.match(await page.locator('#admin-updated').innerText(), /^Updated /);
    assert.equal(await page.locator('.admin-page-header [data-admin-refresh]').count(), 1);
    assert.equal(await page.locator('#admin-app .page-heading .eyebrow').count(), 0);
    assert.doesNotMatch(await page.locator('#admin-app').innerText(), /OWNER ONLY/);
    // ADR-237 side menu: a 248px column from 1280px, a rail from 900px, the Tools sheet below.
    const menuMode = width >= 1280 ? 'column' : width >= 900 ? 'rail' : 'off';
    await page.waitForFunction(mode => document.body.dataset.adminMenu === mode, menuMode);
    const sideMenu = page.locator('#admin-side-menu');
    if (menuMode === 'column') {
      assert.equal(await sideMenu.locator('.admin-menu-link').count(), 13, 'the menu shows thirteen top-level views');
      assert.deepEqual(await sideMenu.locator('.admin-menu-link[aria-current="page"]').evaluateAll(links => links.map(link => link.getAttribute('href'))), ['/web/admin.html']);
      assert.equal(Math.round(await sideMenu.evaluate(node => node.getBoundingClientRect().width)), 248);
      assert.equal(await page.evaluate(() => document.querySelector('#admin-app main').getBoundingClientRect().left >= 248), true, 'content starts beside the menu');
      assert.match(await sideMenu.locator('.admin-menu-foot').innerText(), /Signed in as fixture@example\.invalid/);
      assert.equal(await sideMenu.locator('[data-admin-show-hidden]').isChecked(), false);
      await activate(sideMenu.getByRole('link', { name: 'Feature gates', exact: true }));
      await page.waitForFunction(() => location.hash === '#owner-features');
      await page.getByRole('heading', { name: 'Feature gates', exact: true }).waitFor();
      assert.deepEqual(await sideMenu.locator('.admin-menu-link[aria-current="page"]').evaluateAll(links => links.map(link => link.getAttribute('href'))), ['/web/admin.html#owner-features']);
      await settleAdmin();
      await go(origin + '/web/admin.html');
      await settleAdmin();
    } else if (menuMode === 'rail') {
      assert.equal(await sideMenu.locator('.admin-menu-rail-link').count(), 5);
      assert.equal(await sideMenu.locator('.admin-menu-body').isVisible(), false);
      await activate(sideMenu.locator('[data-admin-menu-toggle]'));
      await sideMenu.locator('.admin-menu-body').waitFor();
      assert.equal(await sideMenu.locator('.admin-menu-link').count(), 13);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.getElementById('admin-side-menu')?.dataset.expanded !== 'true');
    } else {
      assert.equal(await sideMenu.isVisible(), false, 'below 900px the Tools sheet replaces the side menu');
      const overviewHeight = await page.evaluate(() => document.documentElement.scrollHeight);
      console.log('ADR-238: Overview page height at ' + width + 'x' + height + ' is ' + overviewHeight + 'px (ADR-237 baseline 3914px on phone, 2576px on tablet)');
      // ADR-238 done-when: Overview on phone is at most half the PR 3 baseline (3914px at 390x844).
      if (width < 600) assert.ok(overviewHeight <= 1957, 'phone Overview is ' + overviewHeight + 'px, more than half the 3914px baseline');
      if (process.env.SCREENSHOT_DIR) await writeFile(join(process.env.SCREENSHOT_DIR, 'admin-overview-phone-height.txt'), String(overviewHeight) + '\n');
    }
    if (width < 600) {
      await openTools();
      await page.setViewportSize({ width: 820, height });
      await page.locator('.mlos-admin-toolbar [data-workspace-menu="admin"]').waitFor();
      assert.equal(await page.locator('.mlos-admin-toolbar [data-workspace-menu="admin"]').evaluate(node => document.activeElement === node), true, 'Admin phone rotation returns focus to its local trigger');
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => document.body.dataset.navigationLayout === 'phone' && Boolean(document.querySelector('aside')));
    }
    assert.equal(await page.locator('aside').count(), width < 600 ? 1 : 0, 'only phone navigation reserves an aside');
    assert.equal(await page.locator('header').count(), 1, 'only one shared Admin header');
    assert.equal(await page.locator('.mlos-admin-toolbar').evaluate(node => Math.abs(node.getBoundingClientRect().top - document.querySelector('.mlos-header').getBoundingClientRect().bottom) < 1), true, 'Admin toolbar starts directly below the global header');
    assert.equal(await adminEntry.getAttribute('aria-current'), 'page');
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    await activate(page.locator('#mlos-local-nav details[data-group="admin:overview"] > summary'));
    assert.equal(await page.locator('#mlos-local-nav a[aria-current]').getAttribute('href'), '/web/admin.html');
    // The old Action Inbox link opens Today, which lists each waiting item with a link.
    await go(origin + '/web/admin.html#admin-actions');
    await page.locator('#owner-home:not([hidden]) .admin-needs-list').waitFor();
    assert.match(await page.locator('#owner-home').innerText(), /Learner-reported content issues/);
    assert.equal(await page.locator('#owner-home .admin-needs-list a[href="/web/review.html"]').count(), 1);
    await settleAdmin();
    await go(origin + '/web/admin.html#owner-integrity');
    await page.locator('#owner-integrity').waitFor();
    await activate(page.locator('[data-owner-integrity-run]'));
    await page.getByText('No canonical catalog content exists to assess yet.', { exact: false }).waitFor();
    assert.equal(await page.locator('#owner-integrity-results').getByText('Findings', { exact: true }).count(), 1);
    await settleAdmin();
    await go(origin + '/web/admin.html#owner-source-watch');
    await page.locator('#owner-source-watch').waitFor();
    await activate(page.locator('[data-owner-source-watch-run]'));
    await page.getByText('No canonical sources are present.', { exact: false }).waitFor();
    assert.equal(await page.locator('#owner-source-sighting-form').count(), 0, 'no observation can be manufactured without a canonical source');
    await settleAdmin();

    if (name === layouts[0][0]) {
      // Both Admin links remain real destinations when either provider call
      // fails; never show "zero alerts" in place of a failed read.
      flagsUnavailable = true;
      await go(origin + '/web/admin.html#owner-features');
      await page.getByRole('heading', { name: 'Feature gates', exact: true }).waitFor();
      await page.locator('#owner-features-state').getByText('Feature gates unavailable.', { exact: false }).waitFor();
      assert.equal(await page.locator('#owner-features').count(), 1);
      assert.match(await page.locator('#owner-infrastructure-alerts').innerText(), /Synthetic edge/);
      assert.equal(await page.locator('#owner-features [data-owner-v3-feature-form]').count(), 0, 'no feature mutation form on failed feature read');
      flagsUnavailable = false; alertsUnavailable = true;
      await go(origin + '/web/admin.html#owner-infrastructure-alerts');
      await page.locator('#owner-alerts-state').getByText('Infrastructure alerts unavailable.', { exact: false }).waitFor();
      assert.equal(await page.locator('#owner-infrastructure-alerts').count(), 1);
      assert.match(await page.locator('#owner-features').innerText(), /No feature gates are registered/);
      assert.doesNotMatch(await page.locator('#owner-alerts-state').innerText(), /No open infrastructure alerts/);
      alertsUnavailable = false;
      await go(origin + '/web/admin.html#owner-infrastructure-alerts');
      await page.locator('#owner-infrastructure-alerts').getByText('Synthetic edge', { exact: true }).waitFor();
      assert.match(await page.locator('#owner-features').innerText(), /No feature gates are registered/);
    }


    // Outside-panel touch intentionally collapses the rail on a phone.
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) {
      await openTools();
    }
    await activate(page.locator('#mlos-local-nav details[data-group="admin:content"] > summary'));
    assert.equal(await page.locator('#mlos-local-nav details[data-group="admin:overview"]').getAttribute('open'), '', 'Admin groups expand independently');
    // Question Bank is the only top-level entry; legacy Review/Import routes remain reachable inside it.
    assert.equal(await page.locator('#mlos-local-nav a[href="/web/admin.html#admin-questions"]').count(), 1);
    assert.equal(await page.locator('#mlos-local-nav a[href="/web/admin.html#admin-reviewers"], #mlos-local-nav a[href="/web/content-import.html"]').count(), 0);
    assert.equal(await page.locator('#mlos-local-nav [data-pin="admin:content"]').count(), 0);
    // Legacy Admin pins remain stored, but can never surface in learner menus.
    await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('mlos-navigation-v1')); window.dispatchEvent(new CustomEvent('mlos:preferences', { detail: { prefs: { ...p, pins: [...p.pins, 'admin:content', 'admin:operations'] } } })); });
    await openTools();
    assert.equal(await page.locator('[data-group="admin:content"]').count(), 1);
    await closeTools();
    await openTools();

    largeFlags = true;
    await go(origin + '/web/admin.html#owner-infrastructure');
    await page.locator('[data-owner-v3-feature-form]').waitFor({ state: 'attached' });
    await page.waitForFunction(() => {
      const rect = document.getElementById('owner-infrastructure').getBoundingClientRect();
      return rect.top >= document.querySelector('.mlos-header').getBoundingClientRect().bottom && rect.top < innerHeight;
    });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Admin fits the viewport');
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    const operationsGroup = page.locator('#mlos-local-nav details[data-group="admin:operations"]');
    if (!(await operationsGroup.evaluate(node => node.open))) await activate(operationsGroup.locator(':scope > summary'));
    projectionDelayed = true;
    await go(origin + '/web/admin.html#owner-users');
    await page.locator('#owner-learner-query').fill('Unsent navigation draft');
    await page.waitForFunction(() => document.querySelector('[data-admin-panel="research"]')?.textContent.includes('No published alternate pairs'));
    assert.equal(await page.locator('#owner-learner-query').inputValue(), 'Unsent navigation draft', 'background research projection preserves a loaded owner draft');
    projectionDelayed = false;
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    if (!(await operationsGroup.evaluate(node => node.open))) await activate(operationsGroup.locator(':scope > summary'));
    await activate(page.locator('#mlos-local-nav a[href="/web/admin.html#owner-features"]'));
    await page.waitForFunction(() => {
      const rect = document.getElementById('owner-features')?.getBoundingClientRect();
      return location.hash === '#owner-features' && rect && rect.top >= document.querySelector('.mlos-header').getBoundingClientRect().bottom && rect.top < innerHeight;
    });
    assert.equal(await page.locator('#owner-learner-query').inputValue(), 'Unsent navigation draft', 'same-page Admin navigation preserves owner drafts');
    if (width < 900) await openTools();
    assert.equal(await page.locator('#mlos-local-nav a[aria-current="page"]').getAttribute('href'), '/web/admin.html#owner-features');
    await page.locator('#owner-features').scrollIntoViewIfNeeded();
    await activate(page.locator('#mlos-local-nav a[href="/web/admin.html#owner-features"]'));
    await page.waitForFunction(() => document.getElementById('owner-features').getBoundingClientRect().top >= document.querySelector('.mlos-header').getBoundingClientRect().bottom && document.getElementById('owner-features').getBoundingClientRect().top < innerHeight);
    await page.goBack();
    await page.waitForFunction(() => location.hash === '#owner-users' && !document.getElementById('owner-users').hidden);
    assert.equal(await page.locator('#owner-learner-query').inputValue(), 'Unsent navigation draft', 'Back retains the owner workspace');
    await enterAdmin();
    await page.waitForFunction(() => location.hash === '' && scrollY < 100);
    assert.equal(await page.locator('#owner-learner-query').inputValue(), 'Unsent navigation draft', 'Overview navigation retains owner drafts');
    // ADR-238: the health strip links to System health.
    await activate(page.locator('#owner-home .admin-health-strip a').first());
    await page.getByRole('heading', { name: 'System health', exact: true }).waitFor();
    await settleAdmin();
    assert.deepEqual(await visiblePanels(), await expectedPanels(['health', 'alerts', 'health-more']));
    assert.equal(await page.locator('#owner-learner-query').inputValue(), 'Unsent navigation draft', 'Overview shortcuts retain mounted tool drafts');
    // Audit every Admin workspace in both approved palettes and appearances.
    for (const palette of ['sage_precision', 'lavender_precision']) for (const theme of ['light', 'dark']) {
      await page.evaluate(({ palette, theme }) => window.dispatchEvent(new CustomEvent('mlos:preferences', { detail: { prefs: { ...JSON.parse(localStorage.getItem('mlos-navigation-v1')), palette, theme } } })), { palette, theme });
      for (const view of ADMIN_VIEWS) {
        await page.evaluate(hash => { location.hash = hash; }, view.id === 'overview' ? '' : '#' + view.anchor);
        await page.getByRole('heading', { level: 1, name: view.label, exact: true }).waitFor();
        await settleAdmin();
        assert.deepEqual(await visiblePanels(), await expectedPanels(view.panels), view.label);
        // ADR-241: Concept foundation reviews; its upload controls are on the Import page.
        if (view.id === 'foundation') {
          await page.locator('#owner-prerequisite-drafts h3').waitFor();
          assert.equal(await page.locator('#owner-foundation input[type="file"]').count(), 0, 'Concept foundation has no upload controls');
          assert.equal(await page.locator('#owner-prerequisite-drafts a[href="/web/content-import.html#nmc-uploads"]').count(), 1);
        }
        assert.deepEqual(await page.evaluate(() => ({ palette: document.documentElement.dataset.palette, theme: document.documentElement.dataset.appearance, overflow: document.documentElement.scrollWidth > innerWidth })), { palette, theme, overflow: false }, view.label + ' ' + palette + ' ' + theme);
        if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'admin-' + view.id + '-' + palette + '-' + theme + '-' + name + '.png'), fullPage: true });
      }
      // ADR-240: the Jump to dialog in each palette and appearance.
      if (width >= 900) {
        await page.keyboard.press('Control+k');
        await page.locator('dialog.admin-jump').waitFor({ state: 'visible' });
        assert.equal(await page.evaluate(() => document.querySelector('#mlos-navigation')?.classList.contains('mlos-search-open')), false, 'Ctrl+K on Admin opens Jump to, not the header search');
        assert.equal(await page.evaluate(() => { const box = document.querySelector('dialog.admin-jump').getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth; }), true, 'Jump to fits ' + palette + ' ' + theme);
        if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'admin-jump-' + palette + '-' + theme + '-' + name + '.png') });
        await page.keyboard.press('Escape');
        await page.locator('dialog.admin-jump').waitFor({ state: 'hidden' });
      }
      // Intake and the three review entry points are separate authorized tools.
      for (const destination of ['/web/content-import.html', '/web/review.html', '/web/review.html?workspace=references', '/web/review.html?workspace=rights']) {
        await go(origin + destination);
        await adminEntry.waitFor({ state: 'attached' });
        assert.deepEqual(await page.evaluate(() => ({ palette: document.documentElement.dataset.palette, theme: document.documentElement.dataset.appearance, overflow: document.documentElement.scrollWidth > innerWidth })), { palette, theme, overflow: false }, destination);
        // ADR-241: the NMC uploads show on Import once the server says Admin.
        if (destination === '/web/content-import.html') {
          await page.locator('#nmc-uploads').waitFor({ state: 'visible' });
          assert.equal(await page.locator('#nmc-uploads input[type="file"]').count(), 3, 'three NMC uploads on Import');
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Import with NMC uploads fits ' + palette + ' ' + theme);
          if (process.env.SCREENSHOT_DIR) await page.locator('#nmc-uploads').screenshot({ path: join(process.env.SCREENSHOT_DIR, 'import-nmc-uploads-' + palette + '-' + theme + '-' + name + '.png') });
        }
      }
      await go(origin + '/web/admin.html');
      await settleAdmin();
    }
    // ADR-241: a prerequisite CSV chosen on Import is sent to the same stage route.
    if (name === layouts[0][0]) {
      await go(origin + '/web/content-import.html');
      await page.locator('#nmc-uploads').waitFor({ state: 'visible' });
      await page.locator('#nmc-uploads input[data-prq-file]').setInputFiles({ name: 'fixture-links.csv', mimeType: 'text/csv', buffer: Buffer.from('prerequisiteConceptId,conceptId,strength,reason\nfixture-concept-a,fixture-concept-b,essential,Synthetic navigation fixture\n') });
      await page.locator('#nmc-uploads [data-nmc-status="links"]', { hasText: 'Stored 1 links from fixture-links.csv.' }).waitFor();
      assert.deepEqual(nmcUploads, [{ links: [{ prerequisiteConceptId: 'fixture-concept-a', conceptId: 'fixture-concept-b', strength: 'essential', reason: 'Synthetic navigation fixture' }], source: 'fixture-links.csv' }]);
      nmcUploads.length = 0;
    }
    await go(origin + '/web/admin.html');
    await settleAdmin();
    largeFlags = false;
    // ADR-240: Jump to opens by keyboard, goes to System health and back, and a
    // suspension is sent only after the learner's email is typed.
    if (width >= 900) {
      const jump = page.locator('dialog.admin-jump');
      const jumpInput = page.locator('#admin-jump-input');
      assert.match(await page.locator('[data-admin-menu-view="health"] .admin-menu-count').innerText(), /1/, 'System health shows its open count');
      await page.keyboard.press('Control+k');
      await jump.waitFor({ state: 'visible' });
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'admin-jump-input', 'Jump to focuses its search box');
      await jumpInput.fill('system health');
      await page.locator('#admin-jump-list [role="option"][aria-selected="true"]').waitFor();
      await page.keyboard.press('Enter');
      await page.getByRole('heading', { level: 1, name: 'System health', exact: true }).waitFor();
      assert.equal(await jump.isVisible(), false);
      await settleAdmin();
      await page.goBack();
      await page.getByRole('heading', { level: 1, name: 'Overview', exact: true }).waitFor();
      await page.keyboard.press('Control+k');
      await jump.waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await jump.waitFor({ state: 'hidden' });
      await page.keyboard.press('Control+k');
      await jump.waitFor({ state: 'visible' });
      await page.locator('#admin-jump-input').fill('jump-learner');
      await page.locator('#admin-jump-list [role="option"]', { hasText: JUMP_LEARNER.email }).waitFor();
      await page.keyboard.press('Enter');
      await page.locator('#owner-learner-detail .owner-learner-detail[data-learner-id="' + JUMP_LEARNER.id + '"]').waitFor();
      const suspend = page.locator('#owner-learner-detail .owner-action-form[data-action="suspend"]');
      await suspend.locator('textarea[name="reason"]').fill('Synthetic navigation check of typed confirmation.');
      await suspend.locator('input[name="typedConfirm"]').fill('someone-else@example.invalid');
      await suspend.locator('button[type="submit"]').click();
      await page.waitForFunction(() => document.querySelector('#owner-learner-detail .owner-action-form[data-action="suspend"] input[name="typedConfirm"]')?.getAttribute('aria-invalid') === 'true');
      assert.deepEqual(learnerActions, [], 'no suspension is sent before the email is typed');
      await suspend.locator('input[name="typedConfirm"]').fill(JUMP_LEARNER.email);
      await suspend.locator('button[type="submit"]').click();
      await page.locator('#owner-learner-detail .admin-receipt a[data-audit-event="fixture-audit-event-1"]').waitFor();
      assert.equal(learnerActions.length, 1);
      assert.deepEqual({ learnerId: learnerActions[0].learnerId, action: learnerActions[0].action, confirmation: learnerActions[0].confirmation }, { learnerId: JUMP_LEARNER.id, action: 'suspend', confirmation: 'SUSPEND' });
      learnerActions.length = 0;
      await go(origin + '/web/admin.html');
      await settleAdmin();
    }
    if (name === layouts[0][0]) {
      accessStatus = 503; await reload();
      await page.getByRole('heading', { name: 'Admin access unavailable', exact: true }).waitFor();
      assert.equal(await adminEntry.count(), 0);
      accessStatus = 200; projectionUnavailable = true;
      if (width < 900 && await page.evaluate(() => document.body.dataset.rail === 'expanded')) await closeTools();
      await activate(page.locator('[data-action="reload"]'));
      await settleAdmin();
      await go(origin + '/web/admin.html#research-gate');
      await page.getByRole('heading', { name: 'Admin data unavailable', exact: true }).waitFor();
      await adminEntry.waitFor({ state: 'attached' });
      projectionUnavailable = false; await activate(page.locator('[data-action="reload"]'));
      await page.locator('#owner-console').waitFor({ state: 'attached' });
      // ADR-237: feature gates load with the System health and Feature gates views, not with Observed learning.
      await page.evaluate(() => { location.hash = '#owner-features'; });
      await page.locator('#owner-features-state').getByText('No feature gates are registered.', { exact: true }).waitFor({ state: 'attached' });
      assert.equal(await page.locator('#owner-features').count(), 1);
      await settleAdmin();
      accessStatus = 403; await reload();
      await page.getByRole('heading', { name: 'Admin access only.', exact: true }).waitFor();
      assert.equal(await page.locator('#owner-console').count(), 0);
      assert.equal(await adminEntry.count(), 0);
      accessStatus = 200;
      dashboardUnavailable = true;
      const beforeOutage = dashboardReads;
      await go(origin + '/web/admin.html#owner-users');
      await page.getByRole('heading', { name: 'Owner data unavailable', exact: true }).waitFor();
      assert.equal(dashboardReads, beforeOutage + 1, 'failed dashboard waits for an explicit Retry');
      if (width < 900 && await page.evaluate(() => document.body.dataset.rail === 'expanded')) await closeTools();
      dashboardUnavailable = false;
      await activate(page.getByRole('button', { name: 'Retry owner data', exact: true }));
      await page.locator('#owner-users').waitFor();
      await settleAdmin();
      assert.equal(dashboardReads, beforeOutage + 2, 'explicit Retry performs one owner read');
    }
    await go(origin + '/web/admin.html');
    await page.locator('#owner-console').waitFor();
    await settleAdmin();
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    assert.deepEqual(writes, [], 'Admin sidebar actions never change user access or content');
    // ADR-237: one menu entry per view; the reference and rights review queues open from Reviews and reports.
    for (const [href, title] of [['/web/admin.html', 'Overview'], ['/web/admin.html#admin-questions', 'Question Bank'], ['/web/review.html', 'Reviews and reports']]) {
      assert.equal(await page.locator('#mlos-local-nav a[href="' + href + '"]').count(), 1, title);
    }
    await go(origin + '/web/admin.html#owner-content');
    const diagnostics=page.getByRole('navigation',{name:'Content checks'});
    await diagnostics.getByRole('link',{name:'Content integrity',exact:true}).waitFor();
    assert.equal(await diagnostics.getByRole('link',{name:'Source changes',exact:true}).getAttribute('href'),'#owner-source-watch');
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    const overviewContentGroup = page.locator('#mlos-local-nav details[data-group="admin:content"]');
    if (!(await overviewContentGroup.evaluate(node => node.open))) await activate(overviewContentGroup.locator(':scope > summary'));
    // Open the real Tools drawer/sheet before checking it; its markup is not
    // present in every closed responsive navigation state.
    const checkQuestionBankMenu = async () => {
      await openTools();
      const entry = page.locator('#mlos-local-nav a[href="/web/admin.html#admin-questions"]');
      await page.locator('#mlos-local-nav a[href="/web/admin.html#admin-questions"][aria-current="page"]').waitFor({ state: 'attached' });
      assert.equal(await entry.count(), 1);
      assert.equal(await page.locator('#mlos-local-nav a[href="/web/admin.html#admin-reviewers"], #mlos-local-nav a[href="/web/content-import.html"]').count(), 0);
      if (width >= 1280) {
        const side = page.locator('#admin-side-menu .admin-menu-link[data-admin-menu-view="questions"]');
        assert.equal(await side.count(), 1);
        assert.equal(await side.getAttribute('aria-current'), 'page');
      }
      await closeTools();
    };
    await activate(page.locator('#mlos-local-nav a[href="/web/admin.html#admin-questions"]'));
    await page.getByRole('heading', { name: 'Question Bank', exact: true, level: 1 }).waitFor();
    await checkQuestionBankMenu();
    await activate(page.locator('#admin-questions .qb-tabs').getByRole('link', { name: 'Review', exact: true }));
    await page.getByRole('heading', { name: 'Question Bank · Review', exact: true, level: 1 }).waitFor();
    await checkQuestionBankMenu();
    await activate(page.locator('#admin-reviewers .qb-tabs').getByRole('link', { name: 'Imports', exact: true }));
    await page.getByRole('heading', { name: 'Question Bank', exact: true, level: 1 }).waitFor();
    await checkQuestionBankMenu();
    await activate(page.locator('#admin-questions .qb-tabs').getByRole('link', { name: 'Release', exact: true }));
    await page.getByRole('heading', { name: 'Release Desk', exact: true }).waitFor();
    await checkQuestionBankMenu();
    await activate(page.locator('#admin-questions .qb-tabs').getByRole('link', { name: 'Imports', exact: true }));
    await activate(page.getByRole('link', { name: 'Other content, NMC & relationship imports', exact: true }));
    await page.getByRole('heading', { name: 'Import & review', exact: true }).waitFor();
    await page.getByLabel('Import manifest JSON', { exact: true }).fill('Unsent synthetic intake draft');
    // ADR-237: Medical relationships is a hidden view (no create route), so it has no menu link; its old
    // address still opens in place and keeps the unsent intake draft.
    await page.evaluate(() => { location.hash = '#medical-relationships'; });
    await page.waitForFunction(() => location.hash === '#medical-relationships');
    assert.equal(await page.getByLabel('Import manifest JSON', { exact: true }).inputValue(), 'Unsent synthetic intake draft', 'Relationship shortcut preserves the intake document');
    await page.goBack();
    await page.waitForFunction(() => location.hash === '');
    assert.equal(await page.getByLabel('Import manifest JSON', { exact: true }).inputValue(), 'Unsent synthetic intake draft');
    await adminEntry.waitFor({ state: 'attached' });
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) {
      if (width >= 600) assert.equal(await page.locator('#mlos-local-nav details[data-group="admin:content"]').getAttribute('data-active'), 'true');
      await openTools();
    }
    const contentGroup = page.locator('#mlos-local-nav details[data-group="admin:content"]');
    if (!(await contentGroup.evaluate(node => node.open))) await activate(contentGroup.locator(':scope > summary'));
    assert.equal(await page.locator('#mlos-local-nav a[href="/web/admin.html#admin-questions"]').getAttribute('aria-current'), 'page');
    await activate(page.locator('#mlos-local-nav a[href="/web/review.html"]'));
    await page.waitForURL(url => /\/web\/review(\.html)?$/.test(url.pathname));
    await adminEntry.waitFor({ state: 'attached' });
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) {
      if (width >= 600) assert.equal(await page.locator('#mlos-local-nav details[data-group="admin:content"]').getAttribute('data-active'), 'true');
      await openTools();
    }
    const reviewGroup = page.locator('#mlos-local-nav details[data-group="admin:content"]');
    if (!(await reviewGroup.evaluate(node => node.open))) await activate(reviewGroup.locator(':scope > summary'));
    assert.equal(await page.locator('#mlos-local-nav a[href="/web/review.html"]').getAttribute('aria-current'), 'page');
    await activate(mainNav.getByRole('link', { includeHidden: true, name: 'Study', exact: true }));
    await adminEntry.waitFor({ state: 'attached' });
    await openTools();
    assert.equal(await page.locator('#mlos-local-nav [data-group^="admin:"],nav[aria-label="Pinned shortcuts"] [data-group^="admin:"]').count(), 0, 'Admin controls never leak into Study');
    await closeTools();
    await activate(page.getByLabel('Account menu', { exact: true }));
    await activate(page.getByRole('navigation', { name: 'Account navigation', exact: true }).getByRole('link', { name: 'Profile', exact: true }));
    await page.getByRole('heading', { name: 'Your Medretica account.', exact: true }).waitFor();
    admin = false; await reload(); await page.getByRole('heading', { name: 'Your Medretica account.', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('#mlos-navigation') && !document.querySelector('[data-master="admin"]'));
    assert.equal(await adminEntry.count(), 0);
    await go(origin + '/web/library.html?view=notes&subject=medicine&system=respiratory');
    await page.getByRole('heading', { name: 'Synthetic source note', exact: true }).waitFor();
    await page.getByRole('tab', { name: 'Questions', exact: true }).click();
    await page.getByRole('tab', { name: 'Graph', exact: true }).click();
    await page.goBack();
    await page.waitForFunction(() => new URLSearchParams(location.search).get('view') === 'questions' && document.querySelector('[data-view=questions]')?.getAttribute('aria-selected') === 'true');
    assert.equal(await page.locator('#mlos-local-nav a[aria-current]').getAttribute('href'), '/web/library.html?view=questions');
    await page.goBack();
    await page.getByRole('heading', { name: 'Concept Notes', exact: true }).waitFor();
    await page.goForward();
    await page.getByRole('heading', { name: 'Questions', exact: true, level: 1 }).waitFor();
    await page.goForward();
    await page.getByRole('heading', { name: 'Knowledge Graph', exact: true }).waitFor();
    await page.locator('#library-app').evaluate(root => { root.dataset.navigationProbe = 'retained'; });
    await activate(page.locator('#mlos-local-nav a[href="/web/library.html?view=notes"]'));
    await page.getByRole('heading', { name: 'Concept Notes', exact: true }).waitFor();
    assert.equal(await page.locator('#library-app').getAttribute('data-navigation-probe'), 'retained', 'clean-URL shell view changes preserve the workspace');
    assert.equal(await page.getByLabel('Subject', { exact: true }).inputValue(), 'medicine');
    assert.equal(await page.getByLabel('System', { exact: true }).inputValue(), 'respiratory');

    assert.equal(await page.getByLabel('Subject', { exact: true }).inputValue(), 'medicine');
    assert.equal(await page.getByLabel('System', { exact: true }).inputValue(), 'respiratory');
    await go(origin + '/web/library.html?view=recall');
    await page.getByLabel('Your recall', { exact: true }).fill('Unsaved self-review');
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    // ADR-215: on small tablets (600–899px) the switch also lives in the account menu.
    if (await page.evaluate(() => document.body.dataset.phoneAreaNav === 'true' || (document.body.dataset.navigationLayout === 'top' && innerWidth < 900))) {
      await page.getByLabel('Account menu', { exact: true }).click();
      await page.getByRole('button', { name: 'Dark mode: on', exact: true }).click();
    } else await page.getByRole('button', { name: 'Switch to light appearance', exact: true }).click();
    assert.equal(await page.getByLabel('Your recall', { exact: true }).inputValue(), 'Unsaved self-review');
    if (await page.evaluate(() => document.body.dataset.rail === 'expanded')) await closeTools();
    await go(origin + '/web/workspace.html?master=home&section=recent');
    await page.getByText('Concise practice', { exact: true }).waitFor();
    const reviewWrites = writes.length;
    await page.getByRole('link', {name:'Load older activity',exact:true}).click();
    await page.waitForURL('**offset=50');
    await page.getByRole('link', {name:'Review saved attempt',exact:true}).click();
    await page.getByRole('heading', {name:'Saved attempt review',exact:true}).waitFor();
    await page.getByText('Saved synthetic explanation', {exact:true}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('offset'),'50');
    if (process.env.SCREENSHOT_DIR) await page.screenshot({path:join(process.env.SCREENSHOT_DIR,'saved-attempt-review-' + name + '.png'),fullPage:true});
    await reload();
    await page.getByRole('heading', {name:'Saved attempt review',exact:true}).waitFor();
    await page.getByRole('link', {name:'Back to saved activity',exact:true}).click();
    await page.getByRole('link', {name:'Review saved attempt',exact:true}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('offset'),'50');
    assert.equal(new URL(page.url()).searchParams.has('attempt'),false);
    for (const state of ['restricted','error']) {
      attemptReviewState=state;
      await go(origin + '/web/workspace.html?master=home&section=recent&offset=50&attempt=fixture-attempt');
      await page.getByRole('heading', {name:'Review unavailable',exact:true}).waitFor();
      assert.equal(await page.getByText('Saved synthetic explanation', {exact:true}).count(),0);
    }
    attemptReviewState='available';
    assert.equal(writes.length,reviewWrites,'saved attempt review and pagination never write learning data');
    await go(origin + '/web/workspace.html?master=exams&section=autopsy');
    await page.getByRole('link', { name: 'Open GT Autopsy', exact: true }).waitFor();
    assert.equal(await page.locator('a[href*="cancelled-run"]').count(), 0);
    await go(origin + '/web/workspace.html?master=account&section=preferences');
    await page.getByRole('heading', { name: 'Appearance and navigation', exact: true }).waitFor();
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    await togglePinForNavigationTest('account:data');
    if (width < 900) await closeTools();
    await page.getByLabel('Appearance', { exact: true }).selectOption('dark');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.appearance), 'dark');
    assert.equal(await page.evaluate(() => document.body.dataset.rail), 'collapsed');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('mlos-navigation-v1')).pins.includes('account:data')), true, 'pin persists without duplicating the current sidebar');
    await reload(); await page.getByLabel('Appearance', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Appearance', { exact: true }).inputValue(), 'dark');
    admin = true;
    // Style/palette/appearance are independent and survive real Preferences edits and reload.
    for (const surfaceStyle of ['standard', 'glass']) for (const palette of ['sage_precision', 'lavender_precision']) for (const theme of ['light', 'dark']) {
      await page.getByLabel('Surface style', { exact: true }).selectOption(surfaceStyle);
      await page.getByLabel('Colour palette', { exact: true }).selectOption(palette);
      await page.getByLabel('Appearance', { exact: true }).selectOption(theme);
      const prefsBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('mlos-navigation-v1')));
      await reload(); await page.getByLabel('Surface style', { exact: true }).waitFor();
      assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('mlos-navigation-v1'))), prefsBefore, 'full saved preference equality');
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'preferences-' + surfaceStyle + '-' + palette + '-' + theme + '-' + name + '.png'), fullPage: surfaceStyle !== 'glass' });
      for (const destination of ['/', '/web/medical.html', '/web/library.html?view=notes', '/web/admin.html']) {
        await go(origin + destination); await page.locator('.mlos-header .mlos-theme').waitFor({ state: 'attached' });
        if (destination === '/web/admin.html') await settleAdmin();
        const actual = await page.evaluate(() => {
          const root = document.documentElement, headerNode = document.querySelector('.mlos-header');
          const before = getComputedStyle(headerNode, '::before'), header = before.content === 'none' ? getComputedStyle(headerNode) : before;
          const reading = [...document.querySelectorAll('main .panel,main .session-card,main .explanation')];
          return { surfaceStyle: root.dataset.surfaceStyle, palette: root.dataset.palette, theme: root.dataset.appearance, adminMenu: document.body.dataset.adminMenu || '',
            overflow: root.scrollWidth > innerWidth, padding: getComputedStyle(document.body).paddingLeft,
            blur: header.backdropFilter || header.webkitBackdropFilter || 'none', navColor: header.backgroundColor,
            readingBlur: reading.every(node => ['none',''].includes(getComputedStyle(node).backdropFilter || 'none')) };
        });
        assert.equal(actual.surfaceStyle, surfaceStyle); assert.equal(actual.palette, palette); assert.equal(actual.theme, theme);
        // ADR-237: on Admin the body leaves room for the side menu (248px column from 1280px, 56px rail from 900px).
        const menuPadding = actual.adminMenu === 'column' && width >= 1280 ? '248px' : actual.adminMenu === 'rail' && width >= 900 ? '56px' : '0px';
        assert.equal(actual.overflow, false); assert.equal(actual.padding, destination === '/web/admin.html' ? menuPadding : '0px', 'body padding on ' + destination); assert.equal(actual.readingBlur, true);
        if (width >= 600 && surfaceStyle === 'glass') { assert.notEqual(actual.navColor, 'rgb(255, 255, 255)'); assert.notEqual(actual.blur, 'none'); }
        else assert.equal(actual.blur, 'none');
        if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'surface-' + surfaceStyle + '-' + palette + '-' + theme + '-' + name + '-' + (destination === '/' ? 'home' : destination.includes('medical') ? 'study' : destination.includes('admin') ? 'admin' : 'library') + '.png'), fullPage: surfaceStyle !== 'glass' });
        if (destination.includes('library')) {
          await openTools();
          if (width >= 600 && surfaceStyle === 'glass') {
            const paint = await page.evaluate(navigationPaint);
            assert.ok(paint.menu.base < .85 && paint.menu.maximum < .90, 'contextual Glass stays translucent in ' + palette + '/' + theme);
            assert.notEqual(paint.menu.blur, 'none');
          }
          if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'menu-' + surfaceStyle + '-' + palette + '-' + theme + '-' + name + '.png'), fullPage: false });
          await closeTools();
        }
      }
      await go(origin + '/web/workspace.html?master=account&section=preferences');
      await page.getByLabel('Surface style', { exact: true }).waitFor();
    }
    // Exercise the fallback cascade in real CSSOM: force the reduced-transparency
    // media branch, then omit the supports branch as an older renderer would.
    if (width >= 600) {
      const fallbacks = await page.evaluate(() => {
        const root = document.documentElement, saved = { ...root.dataset };
        const sheet = [...document.styleSheets].find(s => s.href?.endsWith('/web/navigation.css'));
        const glass = [...sheet.cssRules].find(r => r.type === CSSRule.MEDIA_RULE && /min-width:\s*600px/.test(r.conditionText) && r.cssText.includes('--nav-tint'));
        const supportsIndex = [...glass.cssRules].findIndex(r => r.type === CSSRule.SUPPORTS_RULE);
        const supportsText = glass.cssRules[supportsIndex].cssText;
        const reduced = [...glass.cssRules].find(r => r.type === CSSRule.MEDIA_RULE && r.conditionText.includes('prefers-reduced-transparency'));
        const reducedMedia = reduced.media.mediaText, results = [];
        const inspect = mode => {
          for (const palette of ['sage_precision', 'lavender_precision']) for (const theme of ['light', 'dark']) {
            root.dataset.surfaceStyle = 'glass'; root.dataset.palette = palette; root.dataset.appearance = theme;
            const swatch = document.createElement('span'); swatch.style.color = getComputedStyle(root).getPropertyValue(theme === 'dark' ? '--sidebar' : '--soft'); document.body.append(swatch);
            const expected = getComputedStyle(swatch).color; swatch.remove();
            const header = getComputedStyle(document.querySelector('.mlos-header')), menu = getComputedStyle(document.querySelector('#mlos-workspace-menu'));
            results.push({ mode, palette, theme, opaque: header.backgroundColor === expected && menu.backgroundColor === expected, unblurred: [header, menu].every(s => (s.backdropFilter || s.webkitBackdropFilter || 'none') === 'none') });
          }
        };
        try {
          reduced.media.mediaText = 'all'; inspect('reduced-transparency'); reduced.media.mediaText = reducedMedia;
          glass.deleteRule(supportsIndex);
          try { inspect('unsupported-glass'); } finally { glass.insertRule(supportsText, supportsIndex); }
        } finally { reduced.media.mediaText = reducedMedia; Object.assign(root.dataset, saved); }
        return results;
      });
      for (const fallback of fallbacks) { assert.equal(fallback.opaque, true, JSON.stringify(fallback)); assert.equal(fallback.unblurred, true, JSON.stringify(fallback)); }
    }
    // Every real section/module leaf is reachable through rendered menu links.
    await go(origin + '/web/library.html?view=subjects'); await openTools();
    for (const master of MASTERS) {
      if (master.id === 'account') continue;
      if (width < 600) continue; // phone catalog already covered by unchanged drawer and the existing route sweep
      const currentMenu = page.locator('#mlos-workspace-menu');
      if (master.id === 'admin') { await enterAdmin(); await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor(); await settleAdmin(); await openTools(); }
      else await page.locator('.mlos-header [data-workspace-menu="' + master.id + '"]').click();
      await currentMenu.locator('.mlos-workspace-heading strong').filter({ hasText: master.label + ' tools' }).waitFor();
      for (const row of flatten(navigationFor(master.id, { isAdmin: true }))) assert.ok(await currentMenu.locator('a').evaluateAll((nodes, href) => nodes.some(n => n.getAttribute('href') === href), row.href), master.id + ':' + row.id);
    }
    await closeTools();
    await go(origin + '/web/workspace.html?master=account&section=preferences'); await page.getByLabel('Surface style', { exact: true }).waitFor();
    await page.getByLabel('Surface style', { exact: true }).selectOption('standard');
    // Exact approved light palettes, independent dark appearance, and cross-page persistence.
    for (const [palette, background, ink, primary, firstStop] of [
      ['sage_precision', 'rgb(250, 250, 247)', 'rgb(25, 42, 34)', '#244A3A', 'rgb(233, 241, 231)'],
      ['lavender_precision', 'rgb(219, 216, 233)', 'rgb(32, 32, 32)', '#373737', 'rgb(151, 139, 227)']
    ]) {
      await page.getByLabel('Colour palette', { exact: true }).selectOption(palette);
      assert.equal(await page.getByLabel('Appearance', { exact: true }).inputValue(), 'dark');
      await page.getByLabel('Appearance', { exact: true }).selectOption('light');
      for (const destination of ['/', '/web/medical.html', '/web/library.html?view=notes', '/web/exam.html', '/web/account.html', '/web/admin.html']) {
        await go(origin + destination);
        await page.locator('.mlos-header .mlos-theme').waitFor({ state: 'attached' });
        if (destination === '/web/admin.html') await page.locator('#owner-home').waitFor();
        const actual = await page.evaluate(() => ({
          palette: document.documentElement.dataset.palette,
          bg: getComputedStyle(document.body).backgroundColor,
          ink: getComputedStyle(document.body).color,
          primary: getComputedStyle(document.documentElement).getPropertyValue('--forest').trim(),
          overflow: document.documentElement.scrollWidth > innerWidth
        }));
        const wide = actual.overflow ? await page.evaluate(() => [...document.querySelectorAll('body *')].filter(node => node.getBoundingClientRect().right > innerWidth + 1).slice(-6).map(node => node.tagName.toLowerCase() + (node.id ? '#' + node.id : '') + (typeof node.className === 'string' && node.className ? '.' + node.className.trim().split(/\s+/).join('.') : '') + ' right=' + Math.round(node.getBoundingClientRect().right))) : [];
        assert.deepEqual(actual, { palette, bg: background, ink, primary, overflow: false }, destination + ' ' + palette + ' at ' + width + 'px' + (wide.length ? ' widest: ' + wide.join(', ') : ''));
        if (destination === '/') assert.ok((await page.locator('.hero').first().evaluate(node => getComputedStyle(node).backgroundImage)).includes(firstStop));
      }
      await go(origin + '/web/workspace.html?master=account&section=preferences');
      await page.getByLabel('Colour palette', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Colour palette', { exact: true }).inputValue(), palette);
      await reload(); await page.getByLabel('Colour palette', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Colour palette', { exact: true }).inputValue(), palette);
      await page.getByLabel('Appearance', { exact: true }).selectOption('dark');
      assert.equal(await page.evaluate(() => document.documentElement.dataset.palette), palette);
    }

    admin = false;
    // The landing uses different CSS and no learner session: verify it independently.
    for (const palette of ['sage_precision', 'lavender_precision']) for (const appearance of ['light', 'dark']) {
      const signedOut = await browser.newContext({ viewport: { width, height }, hasTouch: touch });
      await signedOut.addInitScript(({ palette, appearance }) => localStorage.setItem('mlos-navigation-v1', JSON.stringify({ version: 1, palette, theme: appearance })), { palette, appearance });
      const landing = await signedOut.newPage();
      landing.on('pageerror', error => errors.push(error.message));
      await landing.goto(origin + '/web/account.html');
      await landing.locator('body.account-landing-active').waitFor();
      const actual = await landing.evaluate(() => {
        const root = getComputedStyle(document.documentElement), body = getComputedStyle(document.body);
        const expectedBg = root.getPropertyValue('--bg').trim(), expectedInk = root.getPropertyValue('--ink').trim();
        const swatch = document.createElement('span'); document.body.append(swatch);
        swatch.style.color = expectedBg; const bg = getComputedStyle(swatch).color;
        swatch.style.color = expectedInk; const ink = getComputedStyle(swatch).color; swatch.remove();
        return { palette: document.documentElement.dataset.palette, appearance: document.documentElement.dataset.appearance, backgroundMatches: body.backgroundColor === bg, inkMatches: body.color === ink,
          authHeaders: document.querySelectorAll('header').length,
          overflow: document.documentElement.scrollWidth > innerWidth };
      });
      assert.deepEqual(actual, { palette, appearance, backgroundMatches: true, inkMatches: true, authHeaders: 1, overflow: false }, palette + ' signed-out ' + appearance);
      await signedOut.close();
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(writes.length, 0, 'navigation and self-review must not create learning or publication writes');
    await go(origin + '/web/library.html?view=media&category=radiology');
    await page.getByRole('heading', { name: 'Media Library', exact: true }).waitFor();
    await activate(page.locator('#mlos-local-nav a[href="/web/library.html?view=notes"]'));
    await page.getByRole('heading', { name: 'Concept Notes', exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('category'), null);
    assert.equal(await page.getByRole('heading', { name: 'Synthetic source note', exact: true }).count(), 1);
    await go(origin + '/web/library.html?view=references&reference=labs-diagnostics&subject=medicine&count=5');
    await page.getByRole('heading', { name: 'Reference Tools', exact: true }).waitFor();
    await activate(page.getByRole('tab', { name: 'Notes', exact: true }));
    assert.equal(new URL(page.url()).searchParams.get('reference'), null);
    assert.equal(await page.getByRole('heading', { name: 'Synthetic source note', exact: true }).count(), 1);
    assert.equal(await page.getByLabel('Subject', { exact: true }).inputValue(), 'medicine');
    assert.equal(await page.getByLabel('Question count', { exact: true }).inputValue(), '5');
    await page.goBack();
    await page.getByRole('heading', { name: 'Reference Tools', exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('reference'), 'labs-diagnostics');
    await page.goForward();
    await page.getByRole('heading', { name: 'Concept Notes', exact: true }).waitFor();
    if (width < 900) {
      assert.equal(await page.locator('#cw-pane-dialog').evaluate(node=>node.open),false,'Global search starts without a Library pane');
      await activate(page.getByRole('button', { name: 'Search all published content', exact: true }));
      assert.equal(await page.locator('#cw-pane-dialog').evaluate(node=>node.open),false,'Global search must not open an underlying Library pane');
      await page.getByRole('searchbox', { name: 'Search all published content', exact: true }).fill('Unsubmitted draft');
      const outsideX = await page.evaluate(() => document.documentElement.clientWidth - 12);
      assert.equal(await page.evaluate(x => document.elementFromPoint(x, 170)?.hasAttribute('data-close-global-search'), outsideX),
        true, 'Expanded search must cover the underlying Library controls with a dismiss-only surface');
      if (touch) await page.touchscreen.tap(outsideX, 170); else await page.mouse.click(outsideX, 170);
      assert.equal(await page.locator('#mlos-navigation').evaluate(node => node.classList.contains('mlos-search-open')), false);
      assert.equal(await page.locator('#cw-pane-dialog').evaluate(node => node.open), false,
        'Outside tap must only dismiss search, never open the Explorer or context dialog');
      await activate(page.getByRole('button', { name: 'Search all published content', exact: true }));
      assert.equal(await page.locator('#cw-pane-dialog').evaluate(node=>node.open),false,'Global search must not open an underlying Library pane');
      assert.equal(await page.getByRole('searchbox', { name: 'Search all published content', exact: true }).inputValue(), 'Unsubmitted draft');
      await page.keyboard.press('Escape');
    }
    if (name === layouts[0][0]) {
      await openTools();
      await activate(page.locator('#mlos-local-nav a[href="/web/library.html?view=subjects&subject=anatomy&module=gross-regional-anatomy"]'));
      await page.getByRole('heading', { name: 'Subjects & Topics', exact: true }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('subject'), 'anatomy');
      assert.equal(new URL(page.url()).searchParams.get('module'), 'gross-regional-anatomy');
    }
    libraryUnavailable = true;
    await go(origin + '/web/library.html?view=notes');
    await page.getByRole('button', { name: 'Retry library', exact: true }).waitFor();
    await activate(page.locator('#mlos-local-nav a[href="/web/library.html?view=graph"]'));
    await page.waitForURL('**/web/library?view=graph');
    await page.getByRole('button', { name: 'Retry library', exact: true }).waitFor();
    assert.equal(await page.locator('#mlos-local-nav a[aria-current]').getAttribute('href'), '/web/library.html?view=graph');
    libraryUnavailable = false;
    const otherClassification = { ...classification, systems: ['cardiovascular'] };
    selectionLibrary = {
      ...library,
      concepts: [...library.concepts, { conceptId: 'fixture-c2', label: 'Second synthetic concept', aliases: [], classification: otherClassification }],
      notes: [...library.notes, { noteVersionId: 'fixture-n2@1', conceptId: 'fixture-c2', title: 'Second synthetic note', bodyMarkdown: 'Second isolated source body.' }],
      questions: [{ ...question, intelligence: { ...question.intelligence, presentation: ['image'] } }, { ...question, questionId: 'fixture-q2', questionVersionId: 'fixture-q2@1', classification: otherClassification, conceptLinks: [{ conceptId: 'fixture-c2', role: 'primary' }], intelligence: { ...question.intelligence, presentation: ['image'] } }]
    };
    await go(origin + '/web/library.html?view=recall');
    if (await page.evaluate(() => document.body.dataset.rail === 'expanded')) await closeTools();
    await page.getByLabel('Your recall', { exact: true }).fill('Draft tied to first source');
    await page.getByRole('button', { name: 'Next card', exact: true }).click();
    await page.getByLabel('Your recall', { exact: true }).fill('Draft tied to second source');
    await useLibraryFilter(page,'Concept','fixture-c');
    assert.equal(await page.getByLabel('Your recall', { exact: true }).count(), 1, 'Recall after concept filter: ' + JSON.stringify(errors) + ' ' + await page.locator('#library-app').innerText());
    assert.equal(await page.getByLabel('Your recall', { exact: true }).inputValue(), 'Draft tied to first source');
    await page.getByRole('button', { name: 'Reveal source note', exact: true }).click();
    await useLibraryFilter(page,'Concept','fixture-c2');
    assert.equal(await page.getByLabel('Your recall', { exact: true }).inputValue(), 'Draft tied to second source');
    assert.equal(await page.getByRole('button', { name: 'Reveal source note', exact: true }).isVisible(), true);
    assert.equal(await page.getByText('Second isolated source body.', { exact: true }).count(), 0);
    await go(origin + '/web/library.html?view=images&system=respiratory');
    await page.getByRole('button', { name: 'Open original media', exact: true }).click();
    await page.getByRole('heading', { name: 'Original media', exact: true }).waitFor();
    await useLibraryFilter(page,'System','cardiovascular');
    assert.equal(await page.getByRole('heading', { name: 'Original media', exact: true }).count(), 0);
    await page.evaluate(() => localStorage.setItem('mlos-library-device-v1', JSON.stringify({ version: 1, bookmarks: [], views: Array.from({ length: 30 }, (_, i) => ({ id: 'limit-' + i, name: 'Saved fixture ' + i, view: 'notes', filters: {} })) })));
    await go(origin + '/web/library.html?view=notes');
    page.once('dialog', dialog => dialog.accept('Overflow fixture'));
    await page.getByRole('button', { name: 'Save current view', exact: true }).click();
    await page.getByText('You have 30 saved views. Delete one before saving another.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('mlos-library-device-v1')).views.length), 30);
    await go(origin + '/web/library.html?view=subjects&master=study');
    await page.getByRole('heading', { name: 'Subjects & Topics', exact: true }).waitFor();
    await useLibraryFilter(page,'Subject','medicine');
    assert.equal(new URL(page.url()).searchParams.get('master'), 'study');
    assert.equal(await mainNav.getByRole('link', { includeHidden: true, name: 'Study', exact: true }).getAttribute('aria-current'), 'page');
    await reload();
    await page.getByRole('heading', { name: 'Subjects & Topics', exact: true }).waitFor();
    assert.equal(await mainNav.getByRole('link', { includeHidden: true, name: 'Study', exact: true }).getAttribute('aria-current'), 'page');
    selectionLibrary = { ...library, questions: [question, { ...question, questionId: 'fixture-q2', questionVersionId: 'fixture-q2@3' }, { ...question, questionId: 'fixture-q3', questionVersionId: 'fixture-q3@2' }] };
    await go(origin + '/web/library.html?view=questions&master=study&build=1');
    await page.getByRole('heading', { name: 'Build Session', exact: true }).waitFor();
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    await togglePinForNavigationTest('study:build');
    await go(origin + '/web/library.html?view=notes');
    await page.getByRole('heading', { name: 'Concept Notes', exact: true }).waitFor();
    await useLibraryFilter(page,'Collection','pyq');
    assert.equal(await page.locator('[data-filter="keyword"] option[value="diagnosis"]').count(), 0);
    await useLibraryFilter(page,'Collection','');
    if (await page.evaluate(() => document.body.dataset.rail === 'collapsed')) await openTools();
    await togglePinForNavigationTest('library:notes');
    await activate(page.getByRole('navigation', { name: 'Pinned shortcuts', includeHidden: true }).getByRole('link', { name: 'Questions', exact: true, includeHidden: true }));
    await page.getByRole('heading', { name: 'Build Session', exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('build'), '1');
    await activate(page.getByRole('navigation', { name: 'Pinned shortcuts', includeHidden: true }).getByRole('link', { name: 'Concept Notes', exact: true, includeHidden: true }));
    await page.getByRole('heading', { name: 'Concept Notes', exact: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('build'), null);
    await activate(page.getByRole('navigation', { name: 'Pinned shortcuts', includeHidden: true }).getByRole('link', { name: 'Questions', exact: true, includeHidden: true }));
    await page.getByRole('heading', { name: 'Build Session', exact: true }).waitFor();
    if (width < 900 && await page.evaluate(() => document.body.dataset.rail === 'expanded')) await closeTools();
    await page.getByLabel('Question count', { exact: true }).selectOption('1');
    await reload(); await page.getByRole('heading', { name: 'Build Session', exact: true }).waitFor();
    assert.equal(await page.getByLabel('Question count', { exact: true }).inputValue(), '1');
    await useLibraryFilter(page,'Subject','medicine');
    await useLibraryFilter(page,'System','respiratory');
    await page.getByRole('link', { name: 'Synthetic concept (primary)', exact: true }).first().click();
    await page.getByRole('heading', { name: 'Build Session', exact: true }).waitFor();
    assert.equal(await page.getByLabel('Subject', { exact: true }).inputValue(), 'medicine');
    assert.equal(await page.getByLabel('System', { exact: true }).inputValue(), 'respiratory');
    assert.equal(await page.getByLabel('Question count', { exact: true }).inputValue(), '1');
    await page.getByRole('tab', { name: 'Graph', exact: true }).click();
    assert.equal(await page.getByLabel('Question count', { exact: true }).inputValue(), '1');
    assert.equal(new URL(page.url()).searchParams.get('build'), '1');
    await page.getByRole('button', { name: 'Study these questions (up to 1)', exact: true }).click();
    await page.getByRole('link', { name: 'Continue unfinished session', exact: true }).waitFor();
    assert.deepEqual(selectedIds, ['fixture-q@1']);
    assert.deepEqual(writes, ['/functions/v1/content-library-api/study'], 'only explicit practice starts a session');
    if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: join(process.env.SCREENSHOT_DIR, 'navigation-preferences-' + name + '.png'), fullPage: true });
    await activate(page.getByLabel('Account menu', { exact: true }));
    await activate(accountMenu.getByRole('link', { name: 'Preferences', exact: true }));
    await page.getByRole('heading', { name: 'Appearance and navigation', exact: true }).waitFor();
    await activate(page.getByLabel('Account menu', { exact: true }));
    await activate(accountMenu.getByRole('link', { name: 'Account & Security', exact: true }));
    await page.locator('#sign-in-methods').waitFor();
    assert.equal(new URL(page.url()).hash, '#sign-in-methods');
    for (const fail of [false, true]) {
      logoutFails = fail;
      await page.evaluate(value => localStorage.setItem('mlos-supabase-auth-v1', JSON.stringify({ accessToken: 'fixture', refreshToken: 'fixture', expiresAt: 2100000000, user: value })), user);
      await go(origin + '/web/account.html');
      await page.getByRole('heading', { name: 'Your Medretica account.', exact: true }).waitFor();
      await activate(page.getByLabel('Account menu', { exact: true }));
      await activate(accountMenu.getByRole('button', { name: 'Sign out', exact: true }));
      await page.waitForFunction(() => !JSON.parse(localStorage.getItem('mlos-supabase-auth-v1') || 'null'));
      await page.waitForFunction(() => !document.querySelector('[data-master="admin"]'));
      await page.waitForLoadState('networkidle');
      await page.locator('body.account-landing-active').waitFor();
      await activate(page.getByLabel('Open public menu', { exact: true }));
      const guestMenu = page.getByRole('navigation', { name: 'Public menu', exact: true });
      assert.equal(await guestMenu.getByRole('link', { name: 'Sign in', exact: true }).count(), 0);
      assert.equal(await guestMenu.getByRole('link', { name: 'Create account', exact: true }).count(), 0);
      assert.equal(await guestMenu.getByRole('link', { name: 'Preferences', exact: true }).isVisible(), true);
      assert.equal(await guestMenu.getByRole('button', { name: 'Sign out', exact: true }).count(), 0);
    }

    await page.waitForLoadState('networkidle'); await context.close();
  }
  assert.deepEqual(errors, []);
  console.log('Navigation actions, 172 contextual nested leaves, touch dismissal, history, pins and persistence passed in ' + engine + '.');
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true, force: true }); }
