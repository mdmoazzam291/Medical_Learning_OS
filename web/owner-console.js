import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudOwner } from '/src/adapters/cloud-owner.js';
import { cloudConfig } from '/web/cloud-config.js';
import { errorMonitor } from '/web/monitoring.js';
import { overviewMarkup, pipelineMarkup } from '/web/admin-today-view.js';
import { adminViewFor } from '/web/admin-workspace-view.js';
import { systemHealthMarkup } from '/web/admin-evidence-view.js';
import { buildNeedsYouNow } from '/src/domain/admin-pipeline.js';
import '/web/admin-tables.js';
import { checkTypedConfirm, SERVER_PHRASES, auditReceiptMarkup, auditChanged } from '/web/admin-confirm.js';
// ADR-242: markup and formatting live in three modules; this file keeps loading, state and events.
import { escape, number, dateTime, metric, statusPills, recentUsers, reviewGrantRows, infrastructureRows } from '/web/owner-console-format.js';
import { learnerSearchResults, learnerDetailMarkup } from '/web/owner-learner-admin-view.js';
import { integrityMarkup, sourceWatchMarkup } from '/web/owner-content-checks-view.js';

const app = document.querySelector('#admin-app');
const notice = document.querySelector('#notice');
const auth = createSupabaseAuth({ ...cloudConfig });
const owner = createCloudOwner({ ...cloudConfig, auth });
let loading = false;
let lastDashboard = null;
let latestAlerts = null;
// ADR-238: Today and the pipeline board read three more routes. undefined = not asked yet.
let pipeline = { staged: undefined, queue: undefined, drafts: undefined, calibration: undefined };
let pipelineLoading = false;
let failedMain = null;

function announce(message) {
  if (!notice) return;
  notice.textContent = message;
  notice.hidden = false;
}

function refreshToday() {
  const summary = app?.querySelector('#owner-home');
  if (summary && lastDashboard) summary.innerHTML = overviewMarkup(lastDashboard, latestAlerts, pipeline);
  // ADR-240: open counts in the menu. Overview: items under Needs you now; System health: open
  // alerts. A count that could not be checked is sent as null and shows nothing.
  if (lastDashboard) {
    const needs = buildNeedsYouNow({ dashboard: lastDashboard, alerts: latestAlerts, staged: pipeline.staged, queue: pipeline.queue });
    const openAlerts = Array.isArray(latestAlerts) ? latestAlerts.filter(item => item?.state === 'open').length : null;
    window.dispatchEvent(new CustomEvent('mlos:admin-counts', { detail: { overview: needs.items.length, health: openAlerts } }));
  }
  const board = app?.querySelector('#admin-content-pipeline-board');
  if (board && lastDashboard && pipeline.drafts !== undefined) board.innerHTML = pipelineMarkup({ dashboard: lastDashboard, ...pipeline });
}
// ADR-238: read the three pipeline routes once a dashboard is shown and Today or the pipeline is open.
async function loadPipeline() {
  if (pipelineLoading || pipeline.drafts !== undefined || !lastDashboard || !['overview', 'pipeline'].includes(adminViewFor(location.hash).id)) return;
  pipelineLoading = true;
  const read = call => call().then(value => value ?? null, () => null);
  try {
    const [staged, queue, drafts, calibration] = await Promise.all([read(() => owner.stagedConceptBatches()), read(() => owner.recalledReleaseQueue()), read(() => owner.recalledQuestions()), read(() => owner.learnerCalibration())]);
    pipeline = { staged, queue, drafts, calibration };
  } finally { pipelineLoading = false; refreshToday(); }
}

async function runContentIntegrity() {
  const output = app?.querySelector('#owner-integrity-results');
  const button = app?.querySelector('[data-owner-integrity-run]');
  if (!output || !button || button.disabled) return;
  button.disabled = true;
  output.innerHTML = '<p class="muted">Scanning catalog, note links and metadata…</p>';
  try {
    output.innerHTML = integrityMarkup(await owner.contentIntegrity());
  } catch (error) {
    output.innerHTML = '<p class="muted">Audit unavailable: ' +
      escape(error?.code || error?.message || 'read_failed') +
      '. No clean-status claim can be made. Retry after checking the owner API deployment.</p>';
    if (Number(error?.status || 0) >= 500) errorMonitor.capture(error, { component: 'owner-console', operation: 'content_integrity' });
  } finally {
    button.disabled = false;
  }
}

async function runSourceWatch() {
  const output = app?.querySelector('#owner-source-watch-results');
  const button = app?.querySelector('[data-owner-source-watch-run]');
  if (!output || !button || button.disabled) return;
  button.disabled = true;
  output.innerHTML = '<p class="muted">Reading canonical references and owner evidence…</p>';
  try { output.innerHTML = sourceWatchMarkup(await owner.sourceWatch()); }
  catch (error) {
    output.innerHTML = '<p class="muted">Source-watch evidence unavailable: ' +
      escape(error?.code || error?.message || 'read_failed') +
      '. Nothing has been verified automatically.</p>';
    if (Number(error?.status || 0) >= 500) errorMonitor.capture(error, { component: 'owner-console', operation: 'source_watch_read' });
  } finally { button.disabled = false; }
}
async function submitSourceSighting(form) {
  const button = form.querySelector('button[type="submit"]');
  if (button?.disabled) return;
  const source = app?.querySelector('#owner-source-watch-results');
  const version = Number(source?.querySelector('[data-watch-catalog-version]')?.dataset.watchCatalogVersion);
  if (!Number.isSafeInteger(version)) { announce('Load the current source watch first.'); return; }
  const data = new FormData(form);
  const kind = String(data.get('kind') || '');
  const observedVersion = String(data.get('observedVersion') || '').trim();
  if (kind === 'version_seen' && !observedVersion) {
    announce('Enter the different version you observed.'); return;
  }
  if (kind === 'source_retired' && observedVersion) {
    announce('Remove the observed version when reporting retirement.'); return;
  }
  if (button) button.disabled = true;
  try {
    const receipt = await owner.recordSourceSighting({
      requestId: crypto.randomUUID(), sourceId: String(data.get('sourceId') || ''),
      kind, observedVersion: kind === 'source_retired' ? null : observedVersion,
      evidenceUrl: String(data.get('evidenceUrl') || '').trim(),
      evidenceNote: String(data.get('evidenceNote') || '').trim(),
      catalogVersion: version
    });
    if (receipt.contractId !== 'owner-medical-source-sighting-receipt-v1') {
      throw Error('unexpected_sighting_receipt');
    }
    announce('Source sighting recorded; independent medical review remains required.');
    await runSourceWatch();
  } catch (error) {
    announce('Evidence was not recorded: ' + (error?.code || error?.message || 'source_sighting_failed') + '.');
    if (Number(error?.status || 0) >= 500) errorMonitor.capture(error, { component: 'owner-console', operation: 'source_watch_write' });
  } finally { if (button) button.disabled = false; }
}

function dashboardMarkup(data) {
  const users = data?.users || {};
  const learning = data?.learning || {};
  const content = data?.content || {};
  const ai = data?.ai || {};
  const infra = data?.infrastructure || {};
  const learnerAdmin = data?.learnerAdministration || {};
  const temporary = data?.reviewAuthority?.temporary === true;

  return `<section id="owner-console" class="owner-console" aria-label="Medretica owner console">
    <section id="owner-home" class="panel admin-today" data-admin-panel="overview" hidden aria-labelledby="admin-needs-heading">${overviewMarkup(data, latestAlerts, pipeline)}</section>

    <section id="owner-users" class="panel" data-admin-panel="users" hidden>
      <div class="section-heading"><div><h2>Learners and access</h2><p>Every change needs a reason and a typed confirmation, and is kept in the learner's history.</p></div></div>
      <div class="owner-metrics">${metric('Learners', number(users.total))}${metric('New in 7 days', number(users.new7d))}${metric('Signed in, 7 days', number(users.signedIn7d))}${metric('Beta active', number(learnerAdmin.activeBetaLearners))}${metric('Suspended', number(learnerAdmin.suspendedLearners))}</div>
      <form id="owner-learner-search-form" class="owner-search"><label for="owner-learner-query">Find learner by email or exact user ID</label><div><input id="owner-learner-query" name="q" type="search" minlength="2" maxlength="160" autocomplete="off" placeholder="email or user UUID" required><button class="secondary" type="submit">Search</button></div></form>
      <div id="owner-learner-results" aria-live="polite"></div><div id="owner-learner-detail" aria-live="polite"></div>
      <h3>Recently joined</h3>${recentUsers(users.recent)}
    </section>

    <section id="owner-learning" class="panel" data-admin-panel="learning" hidden>
      <div class="section-heading"><div><h2>What learners did</h2><p>Counts of what learners did in the last 7 days. They are not a measure of what anyone knows.</p></div></div>
      <div class="owner-metrics">${metric('Answers', number(learning.attempts7d), `${number(learning.attemptsTotal)} in all`)}${metric('Study sessions', number(learning.sessions7d), `${number(learning.openSessions)} open now`)}${metric('Exams started', number(learning.examRuns7d), `${number(learning.examRunsTotal)} in all`)}${metric('Exams finished', number(learning.examCompletedTotal), 'In all')}</div>
      <p class="muted">Latest recorded study attempt: ${escape(dateTime(learning.latestAttemptAt))}.</p>
    </section>

    <section id="owner-content" class="panel" data-admin-panel="content" hidden>
      <div class="section-heading"><div><h2>Content in the library</h2><p>Content version ${number(content.catalogVersion)}.</p></div><a class="primary action-link" href="/web/review.html">Open reviews →</a></div>
      <div class="owner-metrics">${metric('Concepts', number(content.concepts))}${metric('Sources', number(content.sources))}${metric('Questions', number(content.questions))}${metric('Reviews recorded', number(content.reviewEvidence))}${metric('Learner reports', number(content.openLearnerReports), 'Open')}${metric('Sources without rights', number(content.unresolvedRights))}</div>
      <div class="owner-status-block"><strong>Questions by state</strong><p>${statusPills(content.questionStatus)}</p></div><div class="owner-status-block"><strong>Notes by state</strong><p>${statusPills(content.canonicalNoteStatus)}</p></div><div class="owner-status-block"><strong>Waiting for review</strong><p>${statusPills(content.pendingReview)}</p></div>
      <h3>Checks</h3>
      <nav aria-label="Content checks"><a href="#owner-integrity">Content integrity</a> · <a href="#owner-source-watch">Source changes</a></nav>
    </section>

    <section id="owner-foundation" class="panel" data-admin-panel="foundation" hidden aria-label="NMC Foundation">
      <section id="owner-foundation-objectives" class="concept-editor" aria-label="NMC Foundation draft review"></section>
      <section id="owner-learner-preview" class="concept-editor" aria-label="NMC objectives learner preview (Admin only)"></section>
      <section id="owner-concept-batch" class="concept-editor" aria-label="Canonical concept batch review"></section>
      <section id="owner-prerequisite-drafts" class="concept-editor" aria-label="Prerequisite drafts"></section>
    </section>

    <section id="admin-questions" class="panel qb-shell" data-admin-panel="questions" hidden aria-label="Question Bank">
      <nav class="qb-tabs" aria-label="Question Bank views"><a href="#admin-questions" data-qb-nav="browse">Browse</a><a href="#admin-reviewers" data-qb-nav="review">Review</a><a href="#admin-question-imports" data-qb-nav="imports">Imports</a><a href="#admin-question-release" data-qb-nav="release">Release</a></nav>
      <div id="qb-browse-panel">
        <div id="owner-question-bank" aria-label="Question inventory"></div>
        <dialog class="qb-focus" id="qb-practice-panel" aria-label="Admin preview practice by subject"><form method="dialog"><button class="secondary">Close</button></form><section id="owner-recalled-practice" class="concept-editor"></section></dialog>
      </div>
      <div id="admin-question-release" hidden>
        <div class="section-heading"><div><h2>Release Desk</h2><p>Inspect completed reviews and resolve blockers. Review evidence never publishes a question.</p></div></div>
        <div id="owner-question-release" aria-label="Private review decision queue"></div>
        <section id="owner-preview-release" class="concept-editor" aria-label="Existing preview release gate"></section>
        <section id="owner-release-history" class="concept-editor" aria-label="Release event history"></section>
      </div>
      <div id="admin-question-imports" hidden>
        <section id="owner-question-intake" class="qb-intake" aria-label="Private question intake">
          <h2>Add questions</h2><p class="muted">Choose the collection, validate its files, then deliberately stage private drafts. Save the receipt before retrying.</p>
          <fieldset disabled id="controls"><legend>Source and files</legend>
            <label>Question collection<select id="qbank-import-kind" aria-label="Question collection"><option value="original">Medretica Original QBank</option><option value="recalled">Recalled PYQs (held-only intake)</option><option value="external">Authorized external QBank (validation only; review integration held)</option></select></label>
            <label>Structured JSON file<input type="file" id="batch" accept=".json,application/json"></label>
            <label>Original prompt images (if required)<input type="file" multiple id="assets" accept="image/png,image/jpeg,image/webp,image/gif"></label>
            <label class="qb-consent"><input id="qbank-import-authority" type="checkbox"> I confirm authorized private processing and storage for these exact records.</label>
            <p class="muted qb-small">This is not copyright clearance, clinical approval or learner release. Use the source-specific format and exact image checksums.</p>
            <div class="qb-import-actions"><button class="secondary" id="check" type="button">Validate files</button><button id="send" class="primary" type="button" disabled>Stage private drafts</button></div>
          </fieldset>
          <details class="qb-sage-themes">
            <summary>Watermark appearance</summary>
            <p class="muted qb-small">Illustration samples only. Uploaded images stay unchanged.</p>
            <div class="qb-sage-pair">
              <div class="qb-sage-light">Light · Sage 12% <small>Current theme</small></div>
              <div class="qb-sage-dark">Dark · Mist 6% <small>Current theme</small></div>
            </div>
          </details>
          <p id="status" role="status">Checking Admin access…</p><details><summary>Import receipts</summary><pre id="receipts"></pre></details><a hidden id="save" download="intake-receipts.json">Save receipts</a>
          <div class="qb-import-actions"><a class="secondary action-link" href="#admin-questions">Browse questions →</a><a class="secondary action-link" href="/web/content-import.html">Other content, NMC &amp; relationship imports</a></div>
        </section>
        <section id="owner-question-import-history" class="qb-import-history" aria-label="Stored private question imports"></section>
        <button type="button" class="secondary qb-advanced" data-qb-advanced aria-expanded="false">Missing media repair &amp; existing Admin-preview preparation</button>
        <div id="qb-advanced-panel" hidden><section id="owner-recalled-pilot" class="concept-editor" aria-label="Existing recalled media and preview preparation"></section></div>
      </div>
    </section>

    <section id="admin-reviewers" class="panel qb-shell" data-admin-panel="reviewers" hidden aria-label="Question Bank review">
      <nav class="qb-tabs" aria-label="Question Bank views"><a href="#admin-questions" data-qb-nav="browse">Browse</a><a href="#admin-reviewers" data-qb-nav="review" aria-current="page">Review</a><a href="#admin-question-imports" data-qb-nav="imports">Imports</a><a href="#admin-question-release" data-qb-nav="release">Release</a></nav>
      <div class="qb-review-tabs" role="group" aria-label="Review views"><button type="button" data-qb-review="queue" aria-pressed="true">Work queue</button><button type="button" data-qb-review="team" aria-pressed="false">Reviewer team &amp; tools</button></div>
      <div id="qb-review-queue"><div id="owner-question-work-queue" aria-label="Private review queue"></div></div>
      <div id="qb-review-team" hidden><section id="owner-reviewers" class="concept-editor" aria-label="Founding Reviewers"></section></div>
    </section>

    <section id="admin-content-pipeline" class="panel" data-admin-panel="pipeline" hidden aria-label="Content pipeline">
      <div id="admin-content-pipeline-board" aria-live="polite">${pipeline.drafts === undefined ? '<p class="muted">Loading the pipeline…</p>' : pipelineMarkup({ dashboard: data, ...pipeline })}</div>
    </section>

    <section id="owner-coverage" class="panel" data-admin-panel="coverage" hidden aria-label="Content Inventory">
      <div class="section-heading"><div><h2>Inventory and coverage</h2><p>What content exists and what it covers.</p></div></div>
      <nav aria-label="Content editors"><a href="#owner-concept-drafts">Concept drafts</a> · <a href="#owner-exam-syllabus">Exam syllabus</a></nav>
      <div id="owner-coverage-body"><p>Loading the content inventory…</p></div>
    </section>

    <section id="owner-concept-drafts" class="panel" data-admin-panel="concept-drafts" hidden aria-label="Concept Drafts">
      <section id="owner-concept-editor" class="concept-editor" aria-label="Concept draft editor"></section>
    </section>

    <section id="owner-exam-syllabus" class="panel" data-admin-panel="exam-syllabus" hidden aria-label="Exam Syllabus">
      <section id="owner-syllabus-baselines" class="concept-editor" aria-label="Syllabus baseline draft editor"></section>
    </section>

    <section id="owner-integrity" class="panel" data-admin-panel="integrity" hidden aria-label="Catalog integrity audit">
      <div class="section-heading"><div><h2>Content integrity</h2><p>Checks every question version, its sources and linked notes. It only reads; nothing is published or deleted.</p></div><button class="secondary" type="button" data-owner-integrity-run>Run the check</button></div>
      <div id="owner-integrity-results" role="status" aria-live="polite"><p class="muted">Not run yet in this session.</p></div>
    </section>

    <section id="owner-source-watch" class="panel" data-admin-panel="source-watch" hidden aria-label="Medical source change surveillance">
      <div class="section-heading"><div><h2>Source changes</h2><p>New versions of medical sources, with the questions and notes they affect. Nothing is changed automatically.</p></div><button class="secondary" type="button" data-owner-source-watch-run>Load source changes</button></div>
      <div id="owner-source-watch-results" aria-live="polite"><p class="muted">Not loaded yet in this session.</p></div>
    </section>

    <section id="owner-review-authority" class="panel" data-admin-panel="authority" hidden>
      <div class="section-heading"><div><h2>Review permissions</h2><p>${temporary ? 'Medical, reference and rights review are separate permissions, each for a limited time.' : 'Check the review permission policy.'}</p></div></div>${reviewGrantRows(data?.reviewAuthority)}
    </section>

    <section id="owner-ai" class="panel" data-admin-panel="ai" hidden>
      <div class="section-heading"><div><h2>AI runs and costs</h2><p>${ai.telemetryAvailable === true ? 'AI runs and costs are being recorded.' : 'AI usage is not recorded yet, so no numbers are shown.'}</p></div></div>
      ${ai.telemetryAvailable === true ? '<p>AI run and cost ledgers are available for aggregation.</p>' : `<div class="review-packet"><strong>Needed before numbers can show</strong><p>${escape(Array.isArray(ai.requiredTelemetry) ? ai.requiredTelemetry.join(' + ') : 'ai_runs + ai_cost_ledger')}</p></div>`}
    </section>

    <section id="owner-infrastructure" class="panel" data-admin-panel="health" hidden>
      <div class="section-heading"><div><h2>Providers</h2><p>Cloudflare and R2 are checked live. Email numbers come from the last saved report. Error reports show "Not checked" until a read token is connected.</p></div></div>${infrastructureRows(infra)}
      <p class="muted">Content last changed: ${escape(dateTime(infra.catalogFreshnessAt))}.</p>
    </section>

    <section id="owner-health-more" class="panel" data-admin-panel="health-more" hidden>
      <div class="section-heading"><div><h2>Backups, free-tier use and deploys</h2><p>Each shows its numbers once the server can read them. Until then it says what it needs.</p></div></div>
      ${systemHealthMarkup(infra)}
    </section>
  </section>`;
}

function mountQuestionNavigation(main) {
  const questions=main.querySelector('#admin-questions'),reviewers=main.querySelector('#admin-reviewers');
  if(!questions||!reviewers)return;
  const route=()=>{
    const imports=location.hash==='#admin-question-imports',release=location.hash==='#admin-question-release';
    questions.querySelector('#qb-browse-panel').hidden=imports||release;questions.querySelector('#admin-question-imports').hidden=!imports;questions.querySelector('#admin-question-release').hidden=!release;
    for(const link of questions.querySelectorAll('[data-qb-nav]')){
      if(link.dataset.qbNav===(release?'release':imports?'imports':'browse'))link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    }
    if(location.hash==='#admin-reviewers'){try{if(sessionStorage.getItem('mlos-open-held-assign')==='1')reviewView('team');}catch{}}
  };
  const reviewView=which=>{
    for(const button of reviewers.querySelectorAll('[data-qb-review]'))button.setAttribute('aria-pressed',String(button.dataset.qbReview===which));
    reviewers.querySelector('#qb-review-queue').hidden=which!=='queue';reviewers.querySelector('#qb-review-team').hidden=which!=='team';
  };
  questions.addEventListener('click',event=>{
    const b=event.target.closest('[data-qb-advanced],[data-qb-practice]');if(!b)return;
    if(b.hasAttribute('data-qb-practice')){questions.querySelector('#qb-practice-panel').showModal();return;}
    const panel=questions.querySelector('#qb-advanced-panel');panel.hidden=!panel.hidden;b.setAttribute('aria-expanded',String(!panel.hidden));
  });
  main.addEventListener('click',async event=>{
    const link=event.target.closest('a[href*="held-review.html?"]');
    if(!link||event.defaultPrevented||event.button||event.ctrlKey||event.shiftKey||event.metaKey||event.altKey)return;
    const url=new URL(link.href),q=url.searchParams;
    if(url.origin!==location.origin||url.pathname!=='/web/held-review.html'||q.has('reviewer')||
      !(q.get('detail')==='1'||q.get('preview')==='1'))return;
    event.preventDefault();
    const dialog=document.createElement('dialog');
    dialog.className='qb-focus';dialog.setAttribute('aria-label','Question detail');
    dialog.innerHTML='<header><button type="button" class="secondary" data-close>← Back</button><a hidden id="back"></a><h1>Question detail</h1></header><p data-intro>Private · No change to learner access</p><p id="status" role="status">Loading question…</p><section id="review-root"></section>';
    document.body.append(dialog);
    let cleanup,dirty=false,saved=false;
    const bank=link.closest('.qb-list')?.parentElement;
    const next=link.closest('.qb-row')?.nextElementSibling?.querySelector('a.qb-row-link');
    if(next){
      const move=document.createElement('button');move.type='button';move.className='secondary';move.textContent='Next →';
      dialog.querySelector('header').append(move);
      move.onclick=()=>{
        if(dirty&&!window.confirm('Discard changes and open the next question?'))return;
        dialog.addEventListener('close',()=>{if(next.isConnected)next.click();},{once:true});
        dialog.close();
      };
      dialog.addEventListener('qb-saved',()=>{move.hidden=true;});
    }
    dialog.addEventListener('qb-saved',()=>{saved=true;dirty=false;});
    const dismiss=()=>{if(!dirty||window.confirm('Discard unsaved changes and return?'))dialog.close();};
    dialog.querySelector('[data-close]').onclick=dismiss;
    dialog.addEventListener('input',()=>{dirty=true;});
    dialog.addEventListener('qb-clean',()=>{dirty=false;});
    dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss();});
    dialog.addEventListener('close',()=>{cleanup?.();dialog.remove();if(saved)bank?.dispatchEvent(new Event('qb-updated'));if(link.isConnected)link.focus({preventScroll:true});},{once:true});
    dialog.showModal();
    try{
      const {mountQuestionDetail}=await import('./held-review.js');
      if(dialog.open)cleanup=mountQuestionDetail(dialog,q);
    }catch{dialog.querySelector('#status').textContent='Question unavailable. Close and try again.';}
  });
  reviewers.addEventListener('click',event=>{const b=event.target.closest('[data-qb-review]');if(b)reviewView(b.dataset.qbReview);});
  const events=['mlos:route','popstate','hashchange'];
  const sync=()=>{if(questions.isConnected)route();else for(const event of events)window.removeEventListener(event,sync);};
  for(const event of events)window.addEventListener(event,sync);route();
}

function mountDashboard(data) {
  const main = app?.querySelector('.workspace main#main');
  if (!main || main.querySelector('#owner-console')) return;
  const heading = main.querySelector(':scope > .page-heading');
  if (!heading) return;
  const wrapper = document.createElement('div'); wrapper.innerHTML = dashboardMarkup(data); heading.insertAdjacentElement('afterend', wrapper.firstElementChild);
  mountQuestionNavigation(main);
  // ADR-237: the page header shows "Updated <time>"; hidden views read these signals.
  if (typeof data?.generatedAt === 'string') app.dataset.ownerGeneratedAt = data.generatedAt;
  window.dispatchEvent(new CustomEvent('mlos:admin-signals', { detail: { aiLedgers: data?.ai?.telemetryAvailable === true } }));
  window.dispatchEvent(new CustomEvent('mlos:admin-ready'));
}

async function enhance() {
  if (loading || app?.querySelector('#owner-console')) return;
  const main = app?.querySelector('.workspace main#main');
  if (!main || main === failedMain) return;
  loading = true;
  app.dataset.ownerState = 'loading';
  try {
    const session = await auth.getSession();
    if (!session?.user) return;
    const dashboard = await owner.dashboard();
    if (app.querySelector('.workspace main#main') !== main) return;
    if (dashboard?.contractId !== 'owner-admin-dashboard-v1' || dashboard?.owner?.singleton !== true) throw Error('owner_dashboard_invalid_payload');
    app.dataset.ownerState = 'loaded';
    failedMain = null;
    latestAlerts = null;
    pipeline = { staged: undefined, queue: undefined, drafts: undefined, calibration: undefined };
    lastDashboard = dashboard; mountDashboard(dashboard); loadPipeline();
    if (pendingLearner) { const id = pendingLearner; pendingLearner = ''; showLearner(id); }
  } catch (error) {
    if (app.querySelector('.workspace main#main') === main) {
      failedMain = main;
      app.dataset.ownerState = 'unavailable';
      window.dispatchEvent(new CustomEvent('mlos:admin-ready'));
    }
    if (![401,403].includes(Number(error?.status || 0))) errorMonitor.capture(error, { component: 'owner-console', operation: 'load_dashboard', code: error?.code || null });
  } finally {
    loading = false;
    const currentMain = app.querySelector('.workspace main#main');
    if (currentMain && currentMain !== main) queueMicrotask(enhance);
  }
}

// ADR-240: Jump to opens a learner in Learner accounts. From another Admin page the learner's ID
// arrives once in the address (?learner=) and is removed from it straight away.
const LEARNER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let pendingLearner = '';
function openLearner(learnerId) {
  const id = String(learnerId || '');
  if (!LEARNER_ID.test(id)) return;
  if (app?.querySelector('#owner-learner-detail')) showLearner(id); else pendingLearner = id;
}
window.addEventListener('mlos:admin-open-learner', event => openLearner(event.detail?.learnerId));
if (/[?&]learner=/.test(globalThis.location?.search || '')) {
  const params = new URLSearchParams(location.search);
  {
    const id = params.get('learner');
    params.delete('learner');
    const rest = params.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    openLearner(id);
  }
}

async function showLearner(learnerId) {
  const target = app?.querySelector('#owner-learner-detail');
  if (!target) return;
  target.innerHTML = '<p class="muted">Loading learner administration…</p>';
  try { target.innerHTML = learnerDetailMarkup(await owner.learnerDetail(learnerId)); }
  catch (error) { target.innerHTML = '<p class="muted">Learner details unavailable.</p>'; if (Number(error?.status || 0) >= 500) errorMonitor.capture(error, { component: 'owner-console', operation: 'learner_detail' }); }
}

app?.addEventListener('click', event => {
  if (event.target.closest('[data-owner-dashboard-retry]')) { failedMain = null; enhance(); return; }
  if (event.target.closest('[data-owner-integrity-run]')) { runContentIntegrity(); return; }
  if (event.target.closest('[data-owner-source-watch-run]')) { runSourceWatch(); return; }
  const button = event.target.closest('[data-owner-learner-id]');
  if (!button) return;
  showLearner(button.dataset.ownerLearnerId);
});

app?.addEventListener('submit', event => {
  const sighting = event.target.closest('#owner-source-sighting-form');
  if (sighting) { event.preventDefault(); submitSourceSighting(sighting); return; }
  const search = event.target.closest('#owner-learner-search-form');
  if (search) {
    event.preventDefault();
    const results = app.querySelector('#owner-learner-results');
    const query = String(new FormData(search).get('q') || '').trim();
    if (query.length < 2) return;
    if (results) results.innerHTML = '<p class="muted">Searching…</p>';
    (async () => {
      try { const payload = await owner.searchLearners(query); if (results) results.innerHTML = learnerSearchResults(Array.isArray(payload?.learners) ? payload.learners : []); }
      catch (error) { if (results) results.innerHTML = '<p class="muted">Learner search unavailable.</p>'; announce('Learner search could not be completed.'); }
    })();
    return;
  }

  const actionFormElement = event.target.closest('.owner-action-form');
  if (!actionFormElement) return;
  event.preventDefault();
  const detail = actionFormElement.closest('[data-learner-id]');
  const learnerId = detail?.dataset.learnerId;
  if (!learnerId) return;
  const data = new FormData(actionFormElement);
  const action = actionFormElement.dataset.action;
  if (!(action in SERVER_PHRASES)) return;
  if (!checkTypedConfirm(actionFormElement)) return;
  const betaRaw = data.get('betaAccessUntil');
  let betaAccessUntil = null;
  if (action === 'grant_beta') {
    const parsed = new Date(String(betaRaw || ''));
    if (Number.isNaN(parsed.getTime())) { announce('Choose a valid beta access expiry.'); return; }
    betaAccessUntil = parsed.toISOString();
  }
  const button = actionFormElement.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  (async () => {
    try {
      const receipt = await owner.learnerAction({
        learnerId,
        action,
        reason: String(data.get('reason') || ''),
        confirmation: SERVER_PHRASES[action],
        requestId: crypto.randomUUID(),
        betaAccessUntil,
        suspensionHours: action === 'suspend' ? Number(data.get('suspensionHours')) : null,
        ...(action === 'throttle' ? { throttleHours: Number(data.get('throttleHours')), throttleFactor: Number(data.get('throttleFactor')) } : {})
      });
      announce('Learner administration action recorded with an immutable audit receipt.');
      await showLearner(learnerId);
      // ADR-240: link to the new audit log entry, and have the audit log reload.
      app?.querySelector('#owner-learner-detail .owner-learner-detail')?.insertAdjacentHTML('afterbegin', auditReceiptMarkup(receipt?.eventId, 'Recorded.'));
      auditChanged(receipt?.eventId);
    } catch (error) {
      announce('Action not applied: ' + (error?.code || error?.message || 'owner_action_failed') + '.');
      if (Number(error?.status || 0) >= 500) errorMonitor.capture(error, { component: 'owner-console', operation: 'learner_action', code: error?.code || null });
    } finally { if (button) button.disabled = false; }
  })();
});

window.addEventListener('mlos:owner-alerts', event => {
  latestAlerts = Array.isArray(event.detail?.alerts) ? event.detail.alerts : null;
  refreshToday();
});
for (const name of ['hashchange', 'popstate', 'mlos:route']) window.addEventListener(name, loadPipeline);

if (app) {
  const observer = new MutationObserver(() => queueMicrotask(enhance));
  observer.observe(app, { childList: true, subtree: true });
  enhance();
}

export { mountQuestionNavigation, sourceWatchMarkup, integrityMarkup, dashboardMarkup, recentUsers, reviewGrantRows, infrastructureRows, learnerDetailMarkup, learnerSearchResults };
