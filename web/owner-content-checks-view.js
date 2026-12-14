// ADR-242: content integrity and source-change reports (moved from owner-console.js, unchanged).
import { escape, number, dateTime, metric } from './owner-console-format.js';

export const INTEGRITY_LABELS = {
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
export function integrityMarkup(report) {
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

export function sourceWatchMarkup(report) {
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
