// owner-api routes on D1 that do not touch sign-in data (ADR-166). Same paths, checks and error
// codes as the owner-api edge function (index.ts and _shared/content-coverage.js,
// syllabus-baseline-drafts.js, syllabus-review-preflight.js, nmc-learning-foundation.js).
// The edge copies retire at cutover; until then both exist.
import registry from '../../data/preparation-curriculum.js';
import { auditLimit, auditTimeline, billingSummary } from '../domain/owner-records.js';
import { coveragePage, parseCoverageFilters } from '../domain/content-coverage.js';
import { validateBaselineDraft } from '../domain/syllabus-baseline-drafts.js';
import { alignSyllabusReviewPacket } from '../domain/syllabus-review-preflight.js';
import { auditCanonicalCatalog } from '../domain/catalog-integrity-audit.js';
import { buildSourceWatchReport, validateSourceSighting } from '../domain/medical-source-surveillance.js';
import { foundationDraftPage, parseFoundationFilters } from '../domain/nmc-learning-foundation.js';
import { isContentAdmin } from '../adapters/d1-content-access.js';
import { readCatalog } from '../adapters/d1-catalog.js';
import { OwnerDataError, auditEvents, billingReads, featureFlags, setFeatureFlag, infrastructureAlerts, coverageSnapshot, saveSyllabusBaseline, inspectSyllabusBaselines,
  syllabusReviewPreflight, catalogStamp, integrityReads, sourceWatchReads, insertSourceSighting, foundationDraftReads, currentWordings, currentClassifications } from '../adapters/d1-owner.js';

class ReportError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new ReportError(status, code); };
const messageOf = (e) => (e instanceof OwnerDataError ? e.code : String(e?.message ?? ''));
const uuid = (x) => typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
// owner-api uuidValue / reasonValue
const uuidValue = (value, code) => { if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) fail(400, code); return value; };
const reasonValue = (value) => { if (typeof value !== 'string' || value.trim().length < 10 || value.trim().length > 1000) fail(400, 'owner_action_reason_invalid'); return value.trim(); };

export { ReportError };

// Returns a Response, or null when the path is not one of these routes.
export async function reportRoutes(request, path, deps, auth, now, respond, jsonBody) {
  const db = deps.db; const actor = auth.userId; const url = new URL(request.url); const params = url.searchParams; const method = request.method;

  if (method === 'GET' && path === '/audit-events') {
    for (const key of params.keys()) if (key !== 'limit') fail(400, 'query_not_supported');
    let limit = 50;
    try { limit = auditLimit(params.get('limit')); } catch { fail(400, 'audit_limit_invalid'); }
    let events; try { events = await auditEvents(db, limit); } catch { fail(503, 'owner_audit_unavailable'); }
    return respond(200, auditTimeline({ ...events, limit }));
  }
  if (method === 'GET' && path === '/billing-summary') {
    if (url.search) fail(400, 'query_not_supported');
    let reads; try { reads = await billingReads(db); } catch { fail(503, 'owner_billing_unavailable'); }
    return respond(200, billingSummary({ ...reads, now: now.getTime() }));
  }
  if (method === 'GET' && path === '/feature-flags') {
    if (url.search) fail(400, 'query_not_supported');
    try { return respond(200, await featureFlags(db)); } catch { fail(500, 'owner_feature_flags_unavailable'); }
  }
  if (method === 'POST' && path === '/feature-flags') {
    if (url.search) fail(400, 'query_not_supported');
    const input = await jsonBody(request);
    const allowed = new Set(['featureKey', 'audience', 'reason', 'confirmation', 'requestId']);
    if (Object.keys(input).some((key) => !allowed.has(key))) fail(400, 'invalid_fields');
    const featureKey = String(input.featureKey || '');
    if (!/^[a-z][a-z0-9_]{2,63}$/.test(featureKey)) fail(400, 'owner_feature_key_invalid');
    const audience = String(input.audience || '');
    if (!['all', 'beta', 'off'].includes(audience)) fail(400, 'owner_feature_audience_invalid');
    const reason = reasonValue(input.reason);
    const requestId = uuidValue(input.requestId, 'owner_request_id_invalid');
    if (String(input.confirmation || '') !== 'SET FEATURE AUDIENCE') fail(400, 'owner_action_confirmation_required');
    try { return respond(200, await setFeatureFlag(db, { actor, feature: featureKey, audience, reason, requestId, now })); } catch (e) {
      const m = messageOf(e);
      if (m.includes('owner_feature_not_found')) fail(404, 'owner_feature_not_found');
      if (m.includes('owner_feature_audience_invalid')) fail(400, 'owner_feature_audience_invalid');
      if (m.includes('owner_action_reason_invalid')) fail(400, 'owner_action_reason_invalid');
      if (m.includes('content_admin_required')) fail(403, 'content_admin_required');
      fail(500, 'owner_feature_flag_write_failed');
    }
  }
  if (method === 'GET' && path === '/infrastructure-alerts') {
    if (url.search) fail(400, 'query_not_supported');
    try { return respond(200, await infrastructureAlerts(db)); } catch { fail(500, 'owner_infrastructure_alerts_unavailable'); }
  }

  if (method === 'GET' && path === '/content-coverage') {
    let filters; try { filters = parseCoverageFilters(params); } catch { fail(400, 'coverage_filter_invalid'); }
    let data;
    try { data = await coverageSnapshot(db, { actor, snapshotId: filters.snapshot || null, registryVersion: registry.registryVersion, now }); } catch (e) {
      const m = messageOf(e);
      if (m.includes('content_admin_required')) fail(403, 'content_admin_required');
      if (m.includes('coverage_snapshot_expired')) fail(410, 'coverage_snapshot_expired');
      fail(503, 'coverage_snapshot_unavailable');
    }
    if (data?.registryVersion !== registry.registryVersion) fail(503, 'coverage_snapshot_unavailable');
    try { return respond(200, coveragePage(data, filters)); } catch { fail(503, 'coverage_snapshot_invalid'); }
  }

  if (method === 'GET' && path === '/content-integrity') {
    if (url.search) fail(400, 'query_not_supported');
    const cap = 1000;
    let catalog; try { catalog = await readCatalog(db); } catch { fail(503, 'integrity_catalog_unavailable'); }
    if (catalog.version == null) fail(503, 'integrity_catalog_unavailable');
    if (JSON.stringify(catalog.body).length > 8_000_000) fail(503, 'integrity_snapshot_too_large');
    // readCatalog reads the stamp first, then the rows: any later change bumps it, so the final check covers both.
    const before = { version: catalog.version, updated_at: catalog.updatedAt };
    let reads; try { reads = await integrityReads(db); } catch { fail(503, 'integrity_read_unavailable'); }
    for (const r of Object.values(reads)) if (!Number.isSafeInteger(r.count) || r.count < 0 || r.count > cap || r.data.length !== r.count) fail(503, 'integrity_snapshot_incomplete');
    const after = await catalogStamp(db);
    if (!after || after.version !== before.version || after.updated_at !== before.updated_at) fail(409, 'integrity_catalog_changed_retry');
    let audit;
    try {
      audit = auditCanonicalCatalog({ catalog: catalog.body, notes: reads.notes.data, links: reads.links.data, questionMetadata: reads.questionMetadata.data,
        conceptMetadata: reads.conceptMetadata.data, catalogVersion: Number(catalog.version) });
    } catch { fail(503, 'integrity_snapshot_invalid'); }
    return respond(200, { ...audit, observedAt: now.toISOString() });
  }

  if ((method === 'GET' && path === '/source-watch') || (method === 'POST' && path === '/source-watch/sightings')) {
    if (url.search) fail(400, 'query_not_supported');
    let catalog; try { catalog = await readCatalog(db); } catch { fail(503, 'source_watch_catalog_unavailable'); }
    if (catalog.version == null || !Array.isArray(catalog.body.sources) || catalog.body.sources.length > 1000 || JSON.stringify(catalog.body).length > 8_000_000) fail(503, 'source_watch_catalog_unavailable');
    // readCatalog reads the stamp first, then the rows: any later change bumps it, so the final check covers both.
    const before = { version: catalog.version, updated_at: catalog.updatedAt };
    if (method === 'GET') {
      let reads; try { reads = await sourceWatchReads(db); } catch { fail(503, 'source_watch_snapshot_incomplete'); }
      for (const r of Object.values(reads)) if (!Number.isSafeInteger(r.count) || r.count > 1000 || r.data.length !== r.count) fail(503, 'source_watch_snapshot_incomplete');
      const after = await catalogStamp(db);
      if (!after || after.version !== before.version || after.updated_at !== before.updated_at) fail(409, 'source_watch_catalog_changed_retry');
      let projected;
      try { projected = buildSourceWatchReport({ catalog: catalog.body, notes: reads.notes.data, observations: reads.observations.data, catalogVersion: Number(catalog.version) }); }
      catch { fail(503, 'source_watch_projection_unavailable'); }
      return respond(200, { ...projected, asOf: now.toISOString() });
    }
    const input = await jsonBody(request, 10000);
    if (!Number.isSafeInteger(Number(catalog.version)) || input.catalogVersion !== Number(catalog.version)) fail(409, 'source_watch_stale_catalog');
    let row; try { row = validateSourceSighting(input, catalog.body.sources); } catch { fail(400, 'source_watch_sighting_invalid'); }
    const result = await insertSourceSighting(db, { ...row, recorded_by: actor }, { now });
    if (result.error) fail(503, 'source_watch_write_unavailable');
    if (result.duplicate !== undefined) {
      const old = result.duplicate;
      if (!old) fail(409, 'source_watch_request_conflict');
      if (old.recorded_by !== actor || Object.entries(row).some(([key, value]) => old[key] !== value)) fail(409, 'source_watch_request_conflict');
      return respond(200, { contractId: 'owner-medical-source-sighting-receipt-v1', observationId: old.id, recordedAt: old.recorded_at, reusedExisting: true, clinicalApprovalGranted: false });
    }
    return respond(200, { contractId: 'owner-medical-source-sighting-receipt-v1', observationId: result.inserted.id, recordedAt: result.inserted.recorded_at, reusedExisting: false, clinicalApprovalGranted: false });
  }

  if (path.startsWith('/syllabus-review-preflight/')) {
    const match = /^\/syllabus-review-preflight\/([a-fA-F0-9-]{36})$/.exec(path);
    if (!match) fail(404, 'not_found');
    if (method !== 'GET') fail(405, 'method_not_allowed');
    if (!uuid(match[1]) || params.size !== 1 || params.getAll('revision').length !== 1 || !/^(?:[1-9]\d{0,3}|10000)$/.test(params.get('revision') || '')) fail(400, 'syllabus_review_preflight_invalid');
    let data;
    try { data = await syllabusReviewPreflight(db, { actor, baselineId: match[1], revision: Number(params.get('revision')) }); } catch (e) {
      const code = ['content_admin_required', 'syllabus_baseline_not_found', 'syllabus_review_preflight_invalid', 'syllabus_baseline_catalog_unavailable'].find((c) => messageOf(e).includes(c));
      fail(code === 'content_admin_required' ? 403 : code === 'syllabus_baseline_not_found' ? 404 : code === 'syllabus_review_preflight_invalid' ? 400 : 503, code || 'syllabus_review_preflight_unavailable');
    }
    try { return respond(200, alignSyllabusReviewPacket(data, registry)); } catch { fail(503, 'syllabus_review_preflight_unavailable'); }
  }

  if (path === '/syllabus-baseline-drafts' || path.startsWith('/syllabus-baseline-drafts/')) {
    const match = /^\/syllabus-baseline-drafts(?:\/([a-fA-F0-9-]{36}))?$/.exec(path);
    if (!match) fail(404, 'not_found');
    const baselineId = match[1] || null;
    const input = method === 'POST' ? await jsonBody(request, 200000) : undefined;
    if (!['GET', 'POST'].includes(method) || (method === 'POST' && baselineId)) fail(405, 'method_not_allowed');
    for (const key of params.keys()) if (!['offset', 'revision'].includes(key) || params.getAll(key).length !== 1) fail(400, 'syllabus_baseline_invalid');
    if (baselineId && !uuid(baselineId)) fail(400, 'syllabus_baseline_invalid');
    let run;
    if (method === 'GET') {
      const offset = params.get('offset') || '0'; const revision = params.get('revision');
      if (!/^(0|[1-9]\d{0,4})$/.test(offset) || Number(offset) > 50000 || (revision && !/^(?:[1-9]\d{0,3}|10000)$/.test(revision)) || (!baselineId && revision) || (baselineId && params.has('offset'))) fail(400, 'syllabus_baseline_invalid');
      run = () => inspectSyllabusBaselines(db, { actor, baselineId, revision: revision ? Number(revision) : null, offset: Number(offset) });
    } else {
      if (params.size) fail(400, 'syllabus_baseline_invalid');
      let checked; try { checked = validateBaselineDraft(input, registry); } catch { fail(400, 'syllabus_baseline_invalid'); }
      run = () => saveSyllabusBaseline(db, { actor, registryVersion: registry.registryVersion, input: checked, now });
    }
    try { return respond(200, await run()); } catch (e) {
      const code = ['content_admin_required', 'syllabus_baseline_not_found', 'syllabus_baseline_stale', 'syllabus_baseline_request_conflict', 'syllabus_baseline_unknown_concept', 'syllabus_baseline_invalid', 'syllabus_baseline_catalog_unavailable'].find((x) => messageOf(e).includes(x));
      fail(code === 'content_admin_required' ? 403 : code === 'syllabus_baseline_not_found' ? 404 : code === 'syllabus_baseline_invalid' ? 400 : code === 'syllabus_baseline_catalog_unavailable' || !code ? 503 : 409, code || 'syllabus_baseline_unavailable');
    }
  }

  if (path === '/foundation-objective-drafts') return respond(200, await foundationDrafts(db, actor, method, params, deps));
  return null;
}

function relationshipEndpoint(codeByReference, { name, referenceIds }) {
  const codes = referenceIds.map((id) => codeByReference.get(id));
  if (codes.some((code) => !code)) throw new Error('Relationship reference missing');
  return { label: name, codes: [...new Set(codes)].sort() };
}
// nmc-learning-foundation.js readFoundationDrafts, with D1 reads.
async function foundationDrafts(db, actor, method, params, deps) {
  if (method !== 'GET') fail(405, 'method_not_allowed');
  const failStage = () => fail(503, 'foundation_drafts_unavailable');
  let data; try { data = await deps.foundationData(); } catch { failStage(); }
  const { supplement, relationships, unified, names, pack, catalogue, overlay } = data;
  const codeByReference = new Map(catalogue.references.map((row) => [row.referenceId, row.searchCode]));
  let filters;
  try {
    if ([...params.keys()].some((k) => params.getAll(k).length !== 1)) throw new Error();
    filters = parseFoundationFilters(Object.fromEntries(params));
    if (filters.subject && !catalogue.references.some((r) => r.subjectId === filters.subject)) throw new Error();
  } catch { fail(400, 'foundation_filter_invalid'); }
  let admin; try { admin = await isContentAdmin(db, actor); } catch { failStage(); }
  if (!admin) fail(403, 'content_admin_required');
  try {
    const first = await foundationDraftReads(db, []);
    if (first.version == null || !Array.isArray(first.concepts)) throw new Error();
    const concepts = first.concepts.map((c) => ({ conceptId: c.conceptId, label: c.label, aliases: c.aliases || [], subjectTags: c.subjectTags }));
    const catalogIds = new Set(concepts.map((c) => c.conceptId));
    const missingIds = [...new Set(pack.objectives.map((row) => row.objective.conceptId))].filter((id) => !catalogIds.has(id));
    if (missingIds.length) {
      const { identities } = await foundationDraftReads(db, missingIds);
      const requested = new Set(missingIds);
      for (const row of identities) {
        const identity = row.accepted_document;
        if (!requested.has(row.concept_id) || identity?.conceptId !== row.concept_id) throw new Error();
        requested.delete(row.concept_id);
        concepts.push({ conceptId: row.concept_id, label: identity.label, aliases: identity.aliases, subjectTags: identity.classification?.subjects, identityKind: 'accepted-private', identityDigest: row.identity_digest });
      }
    }
    const page = await foundationDraftPage(pack, catalogue, { version: first.version, concepts }, filters, overlay);
    const edited = new Map((await currentWordings(db)).map((r) => [r.objective_version_id, r]));
    page.objectives = page.objectives.map((o) => {
      const r = edited.get(o.objective.objectiveVersionId);
      return r ? { ...o, registryWording: o.wording, wording: r.wording, wordingRevision: r.revision, wordingEditedAt: r.edited_at } : { ...o, wordingRevision: 0 };
    });
    page.classificationRevisions = await currentClassifications(db);
    const used = new Set(pack.objectives.map((row) => row.objective.conceptId));
    page.editableIdentities = concepts.filter((c) => c.identityKind === 'accepted-private' && used.has(c.conceptId))
      .map((c) => ({ conceptId: c.conceptId, label: c.label, aliases: c.aliases, identityDigest: c.identityDigest }));
    const namesOnlyRelationships = relationships.relationships.map(({ narrower, broader }) => ({ narrower: relationshipEndpoint(codeByReference, narrower), broader: relationshipEndpoint(codeByReference, broader) }));
    return { ...page, namesOnlyRelationships, namesOnlyPreview: {
      concepts: [
        ...unified.rows.map((row) => relationshipEndpoint(codeByReference, { name: row.name, referenceIds: row.references.map((link) => link.referenceId) })),
        ...supplement.conceptProposals.map((row) => relationshipEndpoint(codeByReference, { name: row.name, referenceIds: row.sourceLinks.map((link) => link.referenceId) })),
      ],
      headings: names.navigationHeadings.map((row) => row.name), aliases: names.searchAliases.map((row) => row.alias), held: names.heldEntries.map((row) => row.alias) } };
  } catch (e) { if (e instanceof ReportError) throw e; failStage(); }
}
