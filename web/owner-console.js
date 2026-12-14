import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudOwner } from '/src/adapters/cloud-owner.js';
import { cloudConfig } from '/web/cloud-config.js';
import { errorMonitor } from '/web/monitoring.js';
import { overviewMarkup, pipelineMarkup, stat, statusToken, providerLevel, providerWord, NOT_AVAILABLE } from '/web/admin-today-view.js';
import { adminViewFor } from '/web/admin-workspace-view.js';
import { systemHealthMarkup } from '/web/admin-evidence-view.js';
import { buildNeedsYouNow } from '/src/domain/admin-pipeline.js';
import '/web/admin-tables.js';
import { typedConfirmField, checkTypedConfirm, SERVER_PHRASES, auditReceiptMarkup, auditChanged } from '/web/admin-confirm.js';

const app = document.querySelector('#admin-app');
const notice = document.querySelector('#notice');
const auth = createSupabaseAuth({ ...cloudConfig });
const owner = createCloudOwner({ ...cloudConfig, auth });
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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

function number(value) {
  const n = Number(value);
  return value !== null && value !== undefined && value !== '' && Number.isFinite(n) ? new Intl.NumberFormat().format(n) : NOT_AVAILABLE;
}

function dateTime(value) {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

function bytes(value) {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n) || n < 0) return NOT_AVAILABLE;
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

// ADR-238: compact stats; a missing value reads "Not available" with the reason.
function metric(label, value, detail = '') {
  return stat(label, value, detail);
}

function statusPills(map) {
  const entries = Object.entries(map || {});
  if (!entries.length) return '<span class="badge">No data yet</span>';
  return entries.map(([key, value]) => `<span class="badge">${escape(key.replaceAll('_', ' '))}: ${number(value)}</span>`).join(' ');
}

function recentUsers(users) {
  if (!Array.isArray(users) || !users.length) return '<p class="muted">No learner identities yet.</p>';
  return `<div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>Learner</th><th>Created</th><th>Last sign-in</th><th>Providers</th></tr></thead><tbody>${users.map(user => `<tr><td><strong>${escape(user.email || 'No email')}</strong><small>${escape(user.id || '')}</small></td><td>${escape(dateTime(user.createdAt))}</td><td>${escape(dateTime(user.lastSignInAt))}</td><td>${escape(Array.isArray(user.providers) ? user.providers.join(', ') : 'Not available')}</td></tr>`).join('')}</tbody></table></div>`;
}

function reviewGrantRows(reviewAuthority) {
  const grants = Array.isArray(reviewAuthority?.grants) ? reviewAuthority.grants : [];
  if (!grants.length) return '<p class="muted">No human-review grants are currently recorded for the owner account.</p>';
  return `<div class="owner-grants">${grants.map(grant => `<div class="owner-grant"><div><strong>${escape(grant.reviewKind)}</strong><span class="badge">${grant.active === true ? 'Active, temporary' : 'Expired'}</span></div><p>Granted ${escape(dateTime(grant.grantedAt))}<br>Expires ${escape(dateTime(grant.expiresAt))}</p></div>`).join('')}</div>`;
}

// ADR-238: each provider shows a status token (icon and word), not a coloured dot.
function infraCard(name, provider, detail) {
  const status = provider?.status || null;
  return `<article><div><strong>${escape(name)}</strong>${statusToken(providerLevel(status), providerWord(status))}${detail ? `<small>${escape(detail)}</small>` : ''}</div></article>`;
}

function infrastructureRows(infra) {
  const storage = infra?.supabaseStorage || {};
  const edge = infra?.cloudflare || {};
  const r2 = infra?.r2 || {};
  const resend = infra?.resend || {};
  const sentry = infra?.sentry || {};
  const resendMetrics = resend.metrics || {};
  const r2Detail = r2.backup?.updatedAt ? `backup ${dateTime(r2.backup.updatedAt)}` : 'backup workflow unavailable';
  const resendDetail = resend.observedAt ? `${number(resendMetrics.monthlyUsed)} / ${number(resendMetrics.monthlyLimit)} monthly · observed ${dateTime(resend.observedAt)}` : 'no recent connector snapshot';
  const sentryDetail = sentry.metrics?.readTelemetryConnected === true ? 'read telemetry connected' : sentry.metrics?.clientSdkConfigured === true ? 'SDK configured · read token not connected' : 'not connected';
  return `<div class="owner-health-grid">
    ${infraCard('Database', { status: infra?.database === 'healthy' ? 'healthy' : infra?.database ? 'degraded' : null }, `${bytes(infra?.databaseBytes)} stored`)}
    ${infraCard('Admin API', infra?.ownerApi || {}, infra?.ownerApi?.version ? `Version ${infra.ownerApi.version}` : '')}
    ${infraCard('Supabase Storage', storage, `${number(storage.bucketCount)} buckets`)}
    ${infraCard('Cloudflare edge', edge, edge.latencyMs != null ? `${number(edge.latencyMs)} ms probe` : 'live health probe')}
    ${infraCard('R2 backup system', r2, r2Detail)}
    ${infraCard('Resend', resend, resendDetail)}
    ${infraCard('Sentry', sentry, sentryDetail)}
  </div>`;
}

function learnerSearchResults(learners) {
  if (!learners.length) return '<p class="muted">No matching learner identity.</p>';
  return `<div class="owner-search-results">${learners.map(learner => `<article><div><strong>${escape(learner.email || 'No email')}</strong>${learner.isAdmin === true ? '<span class="badge">Owner</span>' : ''}${learner.betaActive === true ? '<span class="badge">Beta</span>' : ''}${learner.isSuspended === true ? '<span class="badge">Suspended</span>' : ''}</div><p>${escape(learner.id || '')}</p><small>Created ${escape(dateTime(learner.createdAt))} · last sign-in ${escape(dateTime(learner.lastSignInAt))}</small><p><button class="secondary" type="button" data-owner-learner-id="${escape(learner.id || '')}">Manage learner</button></p></article>`).join('')}</div>`;
}

// ADR-240: the owner types the learner's email (or ID when there is no email) to confirm.
function actionForm(action, title, confirmTarget, extra = '') {
  return `<form class="owner-action-form" data-action="${escape(action)}" data-field-errors><h4>${escape(title)}</h4>${extra}<label>Reason<textarea name="reason" minlength="10" maxlength="1000" required placeholder="Why is this change necessary?"></textarea></label>${typedConfirmField(confirmTarget.value, confirmTarget.what)}<button class="${action === 'suspend' || action === 'revoke_beta' || action === 'throttle' ? 'secondary' : 'primary'}" type="submit">${escape(title)}</button></form>`;
}

function learnerDetailMarkup(payload) {
  const learner = payload?.learner || {};
  const audit = Array.isArray(payload?.audit) ? payload.audit : [];
  const ownerProtected = learner.isAdmin === true;
  const target = learner.email ? { value: learner.email, what: "the learner's email" } : { value: learner.id || '', what: "the learner's ID" };
  const betaExtra = '<label>Beta access until<input name="betaAccessUntil" type="datetime-local" required></label>';
  const suspendExtra = '<label>Suspension duration<select name="suspensionHours" required><option value="24">24 hours</option><option value="168">7 days</option><option value="720">30 days</option><option value="8760">1 year</option></select></label>';
  const throttleExtra = '<label>Throttle for<select name="throttleHours" required><option value="24">24 hours</option><option value="168">7 days</option><option value="720">30 days</option></select></label><label>New limit<select name="throttleFactor" required><option value="5">1/5 of normal</option><option value="10" selected>1/10 of normal</option><option value="50">1/50 of normal</option></select></label>';
  const actions = ownerProtected
    ? '<div class="review-packet"><strong>Owner account protected</strong><p class="muted">The singleton owner cannot be beta-mutated, suspended, restored or throttled through learner administration.</p></div>'
    : `<div class="owner-action-grid">${actionForm('grant_beta','Grant beta access',target,betaExtra)}${actionForm('revoke_beta','Revoke beta access',target)}${actionForm('suspend','Suspend account',target,suspendExtra)}${actionForm('restore','Restore account',target)}${actionForm('throttle','Throttle requests',target,throttleExtra)}${actionForm('unthrottle','Remove throttle',target)}</div>`;
  const history = audit.length
    ? `<div class="owner-audit-list">${audit.map(event => `<article><div><strong>${escape(event.action || '')}</strong><span>${escape(dateTime(event.createdAt))}</span></div><p>${escape(event.reason || '')}</p></article>`).join('')}</div>`
    : '<p class="muted">No owner administration events for this learner.</p>';
  return `<div class="owner-learner-detail" data-learner-id="${escape(learner.id || '')}"><div class="section-heading"><div><h3>${escape(learner.email || learner.id || 'Learner')}</h3><p>${escape(learner.id || '')}</p></div><div>${learner.betaActive === true ? '<span class="badge">Beta access</span>' : '<span class="badge">Standard access</span>'} ${learner.isSuspended === true ? '<span class="badge">Suspended</span>' : '<span class="badge">Can sign in</span>'}</div></div><div class="owner-metrics">${metric('Beta until', learner.betaActive ? dateTime(learner.betaAccessUntil) : 'None')}${metric('Suspended until', learner.isSuspended ? dateTime(learner.bannedUntil) : 'No')}${metric('Last sign-in', dateTime(learner.lastSignInAt))}</div>${actions}<h4>History</h4>${history}</div>`;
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

const INTEGRITY_LABELS = {
  canonical_answer_conflict: 'Answer conflict in an exact question family',
  canonical_duplicate_family: 'Distinct canonical IDs contain the same stem and options',
  multiple_published_versions: 'More than one published version for a canonical question',
  missing_question_concept: 'Question refers to an absent concept',
  missing_question_source: 'Question refers to an absent source',
  missing_note_concept: 'Note refers to an absent concept',
  missing_note_source: 'Note refers to an absent source',
  missing_note_link_target: 'Note link refers to an absent note version',
  missing_question_link_target: 'Note link refers to an absent question',
  published_note_without_question: 'Published note has no linked canonical question',
  stale_question_graph_binding: 'Question graph metadata targets an older version',
  orphan_question_metadata: 'Question metadata has no canonical question',
  orphan_concept_metadata: 'Concept metadata has no canonical concept',
  repeated_pyq_occurrence: 'Same exam, year and session declared repeatedly'
};
function integrityMarkup(report) {
  if (report?.contractId !== 'owner-catalog-integrity-v1' || report?.scanComplete !== true ||
      report?.evidenceScope !== 'structural_only' || report?.clinicalAccuracyVerified !== false ||
      report?.rightsVerified !== false || !Array.isArray(report?.findings)) {
    return '<p class="muted">Incomplete or unexpected integrity contract. No audit findings can be trusted.</p>';
  }
  const x = report.totals || {};
  const rows = report.findings.map(f =>
    '<tr><td>' + escape(String(f.severity || 'unknown')) + '</td><td><strong>' +
    escape(INTEGRITY_LABELS[f.code] || String(f.code || 'unknown').replaceAll('_', ' ')) +
    '</strong><small>' + escape(f.code || '') + '</small></td><td>' +
    escape(f.entityType || '') + '</td><td><code>' + escape(f.entityId || '') +
    '</code></td><td>' + escape(Array.isArray(f.relatedIds) ? f.relatedIds.join(', ') : '') +
    '</td></tr>').join('');
  return '<p class="muted">Content version ' + escape(report.catalogVersion) + ' · scanned ' +
    escape(report.observedAt || 'unknown time') + ' · complete structural scan: yes</p>' +
    '<div class="owner-metrics">' +
    metric('Questions', number(x.questions)) + metric('Concepts', number(x.concepts)) +
    metric('Sources', number(x.sources)) + metric('Notes', number(x.notes)) +
    metric('Graph edges', number(x.noteQuestionLinks)) + metric('Findings', number(report.findingCount)) +
    '</div>' + (report.emptyCatalog
      ? '<p>No canonical catalog content exists to assess yet. This is not proof of future-content quality.</p>'
      : report.findingCount === 0
        ? '<p>No structural inconsistencies detected within this snapshot. Medical accuracy, rights and contextual equivalence are not assessed.</p>'
        : '<p><strong>' + number(report.findingCount) +
          ' structural findings require investigation.</strong> Review exact IDs before considering repairs; nothing is changed automatically.</p>') +
    (rows ? '<div class="owner-table-wrap"><table class="owner-table"><thead><tr><th>Severity</th><th>Finding</th><th>Entity</th><th>ID</th><th>Related IDs</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' : '') +
    (report.findingsTruncated ? '<p class="muted">Only the first finding samples are shown. Totals include the complete bounded scan.</p>' : '') +
    '<p class="muted">Snapshot limitation: the content version is rechecked, but metadata and note tables are read separately, not in one database transaction. A changing catalog should be re-audited. Clinical correctness, source licensing and semantic duplicates still require independent human review.</p>';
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


function sourceWatchMarkup(report) {
  if (report?.contractId !== 'owner-medical-source-watch-v1' ||
      report?.scope !== 'owner_submitted_evidence_only' ||
      report?.automatedWebChecks !== false ||
      report?.medicalUpdateVerified !== false ||
      report?.clinicalApprovalGranted !== false || !Array.isArray(report.sources)) {
    return '<p class="muted">Unrecognized source-watch evidence contract. No findings can be trusted.</p>';
  }
  const statuses = {
    possible_retirement: 'Possible source retirement',
    possible_version_change: 'Possible version change',
    not_monitored: 'No source sighting recorded'
  };
  const impact = (title, ids) => ids?.length
    ? '<div><strong>' + escape(title) + ' (' + number(ids.length) + ')</strong><small>' + escape(ids.join(', ')) + '</small></div>'
    : '';
  const rows = report.sources.map(source => {
    const a = source.affected || {}, o = source.sighting;
    return '<article class="owner-status-block"><div class="section-heading"><div><strong>' +
      escape(source.title || source.sourceId) + '</strong><p class="muted">Source ID ' +
      escape(source.sourceId) + ' · cited version ' + escape(source.citedVersion) +
      '</p></div><span class="badge">' + escape(statuses[source.status] || 'Status unavailable') +
      '</span></div><p class="muted">Directly referenced published and in-review items: ' +
      number(source.affectedCount) + '</p>' +
      (o ? '<p>Owner-submitted evidence: ' + escape(o.observedVersion || 'Possible retirement') +
        ' · recorded ' + escape(dateTime(o.recordedAt)) + '</p><p>' +
        escape(o.evidenceNote) + '</p><p class="muted">Evidence URL: ' +
        escape(o.evidenceUrl) + '</p>' : '') +
      '<div class="owner-source-impact">' +
      impact('Published question versions', a.publishedQuestionVersions) +
      impact('In-review question versions', a.inReviewQuestionVersions) +
      impact('Published note versions', a.publishedNoteVersions) +
      impact('In-review note versions', a.inReviewNoteVersions) +
      '</div></article>';
  }).join('');
  const options = report.sources.map(src => '<option value="' + escape(src.sourceId) +
    '">' + escape(src.title || src.sourceId) + ' (' + escape(src.sourceId) + ', cited ' +
    escape(src.citedVersion) + ')</option>').join('');
  const form = report.sources.length ? `
    <form id="owner-source-sighting-form" class="owner-source-form">
      <h3>Record a possible reference change</h3>
      <p class="muted">This saves a timestamped owner observation, not independent proof that a medical guideline changed. Use the exact reference and provide externally reviewable evidence.</p>
      <label>Canonical source<select name="sourceId" required>${options}</select></label>
      <label>Evidence type<select name="kind" required>
        <option value="version_seen">Different version observed</option>
        <option value="source_retired">Possible source retirement</option>
      </select></label>
      <label>Observed version (leave empty for possible retirement)<input name="observedVersion" maxlength="300" placeholder="Exact edition, revision identifier or date"></label>
      <label>Source evidence URL (HTTPS)<input name="evidenceUrl" type="url" pattern="https://.*" maxlength="2000" required placeholder="https://official-source.example/..."></label>
      <label>Evidence and why this matters<textarea name="evidenceNote" minlength="20" maxlength="2000" required placeholder="Describe the exact revision or retirement evidence."></textarea></label>
      <button class="secondary" type="submit">Save evidence sighting</button>
    </form>` : '<p class="muted">No canonical sources are present. New PYQ/content imports must pass the existing review process first.</p>';
  return '<span data-watch-catalog-version="' + escape(report.catalogVersion) +
    '" hidden></span><p class="muted">Content version ' + escape(report.catalogVersion) +
    ' · source records ' + number(report.sourceCount) +
    ' · sources with owner sightings ' + number(report.sourcesWithSightings) +
    ' · with affected content awaiting independent verification ' + number(report.pendingVerification) +
    '</p><p class="muted">No automatic website checks have run. Neither observed versions nor their effect on medical truth have been independently confirmed. Older sightings for superseded source versions are not active alerts.</p>' +
    (report.unmatchedHistoricalSightings
      ? '<p class="muted">Historical sightings excluded by current source identity/version: ' +
        number(report.unmatchedHistoricalSightings) + '.</p>' : '') + rows + form +
    '<p class="muted">Use Reference Review for actual medical evaluation. Source-rights decisions and content publication remain separate human gates.</p>';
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

    <section id="admin-questions" class="panel" data-admin-panel="questions" hidden aria-label="Questions">
      <section id="owner-recalled-pilot" class="concept-editor" aria-label="Recalled questions pilot"></section>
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


function mountDashboard(data) {
  const main = app?.querySelector('.workspace main#main');
  if (!main || main.querySelector('#owner-console')) return;
  const heading = main.querySelector(':scope > .page-heading');
  if (!heading) return;
  const wrapper = document.createElement('div'); wrapper.innerHTML = dashboardMarkup(data); heading.insertAdjacentElement('afterend', wrapper.firstElementChild);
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

export { sourceWatchMarkup, integrityMarkup, dashboardMarkup, recentUsers, reviewGrantRows, infrastructureRows, learnerDetailMarkup, learnerSearchResults };
