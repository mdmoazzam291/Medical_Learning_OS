// owner-api reads and writes on D1 that do not touch sign-in data (ADR-166): audit timeline,
// billing, feature flags, infrastructure alerts and snapshots, the content-coverage snapshot,
// syllabus checklist drafts and their review preflight, content integrity and source watch.
// Ports of owner_feature_flags_v1, owner_admin_set_feature_flag_v1, owner_infrastructure_alerts_v1,
// owner_infrastructure_snapshots_v1, owner_content_coverage_snapshot_v1, syllabus_baseline_draft_save_v1,
// syllabus_baseline_draft_inspect_v1 and syllabus_baseline_review_preflight_v1 (bodies identical to
// production by md5; the two syllabus ones once comment lines are removed), and of the PostgREST
// selects owner-api made, converted to the shapes PostgREST returned.
import { isContentAdmin } from './d1-content-access.js';
import { readCatalog, readCatalogConcepts } from './d1-catalog.js';
import { PgNumber, parsePgJson, pgJsonbText, pgJsonbSha256 } from '../domain/pg-jsonb.js';
import { pgTextCompare } from '../domain/review-targets.js';
import { pgJsonTimestamp } from './d1-content-admin.js';

export class OwnerDataError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new OwnerDataError(code); };
class Retry extends Error {}

// ---- shared helpers ----------------------------------------------------------------------
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof PgNumber);
const jtype = (v) => (v === undefined ? undefined : v === null ? 'null' : Array.isArray(v) ? 'array'
  : v instanceof PgNumber || typeof v === 'number' ? 'number' : typeof v === 'string' ? 'string' : typeof v === 'boolean' ? 'boolean' : 'object');
const txt = (v) => (v === undefined || v === null ? null : typeof v === 'string' ? v : v instanceof PgNumber ? v.text : typeof v === 'number' || typeof v === 'boolean' ? String(v) : pgJsonbText(v));
const jv = (v) => (v === undefined ? null : v); // x->'k' inside jsonb_build_object: missing -> JSON null
const btrim = (s) => (s == null ? null : s.replace(/^ +| +$/g, ''));
const len = (s) => [...s].length;
const between = (n, lo, hi) => n >= lo && n <= hi;
const keysAre = (o, keys) => isObj(o) && Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const isOne = (v) => jtype(v) === 'number' && Number(txt(v)) === 1;
const asRpc = (value) => JSON.parse(pgJsonbText(value));
const asJsonb = (input) => parsePgJson(JSON.stringify(input));
const enc = new TextEncoder();
const tooBig = (p, max) => enc.encode(pgJsonbText(p)).length > max;
const stamp = (stored) => (stored == null ? null : pgJsonTimestamp(new Date(stored)));
const iso = (d) => d.toISOString();
const doc = (text) => parsePgJson(text);
function pgUuid(value, code) {
  if (value === null) return null;
  let t = String(value);
  if (t.startsWith('{') && t.endsWith('}')) t = t.slice(1, -1);
  if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) fail(code);
  const h = t.replace(/-/g, '').toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
// jsonb equality: numbers compare numerically, everything else by canonical text.
const jsonbEq = (a, b) => (jtype(a) === 'number' && jtype(b) === 'number' ? Number(txt(a)) === Number(txt(b)) : a !== undefined && b !== undefined && pgJsonbText(a) === pgJsonbText(b));
const byText = (a, b) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : pgTextCompare(a, b)); // NULLS LAST

async function rows(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results; }
async function first(db, sql, ...params) { return db.prepare(sql).bind(...params).first(); }
const st = (db, sql, ...params) => db.prepare(sql).bind(...params);
const assertion = (db, code, condition, ...params) => st(db, `INSERT INTO mlos_batch_assertions (code, ok) SELECT ?, CASE WHEN ${condition} THEN 1 ELSE 0 END`, code, ...params);
async function requireAdmin(db, actor) { if (!(await isContentAdmin(db, actor))) fail('content_admin_required'); }
async function commit(db, statements) {
  try { await db.batch(statements); } catch (error) {
    const m = String(error?.message ?? error);
    if (m.includes('batch_assertion_failed') || m.includes('UNIQUE constraint failed')) throw new Retry(m);
    throw error;
  }
}
async function serialised(code, attempt) {
  for (let i = 0; i < 2; i += 1) { try { return await attempt(); } catch (e) { if (!(e instanceof Retry)) throw e; } }
  fail(code);
}

// A D1 row as PostgREST returned it: timestamptz as Postgres JSON text, jsonb/arrays parsed, booleans.
export function restRow(row, { ts = [], json = [], bool = [] } = {}) {
  const out = { ...row };
  for (const c of ts) out[c] = stamp(row[c]);
  for (const c of json) out[c] = row[c] == null ? null : JSON.parse(row[c]);
  for (const c of bool) out[c] = row[c] == null ? null : Boolean(row[c]);
  return out;
}

// ---- audit timeline and billing (owner-api PostgREST selects) -------------------------------
export async function auditEvents(db, limit) {
  const learnerEvents = (await rows(db, 'SELECT id, admin_user_id, learner_id, action, reason, before_state, after_state, created_at FROM owner_admin_audit_events ORDER BY created_at DESC LIMIT ?', limit))
    .map((r) => restRow(r, { ts: ['created_at'], json: ['before_state', 'after_state'] }));
  const featureEvents = (await rows(db, 'SELECT id, admin_user_id, feature_key, before_audience, after_audience, reason, created_at FROM owner_feature_flag_audit_events ORDER BY created_at DESC LIMIT ?', limit))
    .map((r) => restRow(r, { ts: ['created_at'] }));
  return { learnerEvents, featureEvents };
}
export async function billingReads(db) {
  return {
    offers: await rows(db, 'SELECT offer_id, status FROM consumer_billing_offers'),
    subscriptions: await rows(db, 'SELECT environment, lifecycle_status FROM consumer_billing_subscriptions LIMIT 10000'),
    payments: (await rows(db, 'SELECT payment_id, subscription_id, environment, payment_status, amount_minor, recorded_at, provider_verified_at FROM consumer_billing_payments ORDER BY recorded_at DESC LIMIT 5000'))
      .map((r) => restRow(r, { ts: ['recorded_at', 'provider_verified_at'] })),
    inbox: await rows(db, "SELECT environment, processing_status FROM consumer_billing_webhook_inbox WHERE processing_status IN ('unprocessed', 'needs_review') LIMIT 5000"),
  };
}

// ---- feature flags ----------------------------------------------------------------------------
export async function featureFlags(db) {
  const flags = (await rows(db, 'SELECT feature_key, audience, description, mapped_surface, updated_at FROM owner_feature_flags'))
    .sort((a, b) => pgTextCompare(a.feature_key, b.feature_key))
    .map((f) => ({ featureKey: f.feature_key, audience: f.audience, description: f.description, mappedSurface: f.mapped_surface, updatedAt: stamp(f.updated_at) }));
  return asRpc({ contractId: 'owner-feature-flags-v1', flags });
}
const pgTrim = (s) => s.replace(/^ +| +$/g, '');
export async function setFeatureFlag(db, { actor, feature, audience, reason, requestId, now = new Date(), newId = () => crypto.randomUUID() }) {
  return serialised('owner_feature_flag_write_failed', async () => {
    if (!(await first(db, 'SELECT 1 AS ok FROM content_admin_account WHERE singleton = 1 AND admin_user_id = ?', actor))) fail('content_admin_required');
    if (!['all', 'beta', 'off'].includes(audience)) fail('owner_feature_audience_invalid');
    if (pgTrim(reason ?? '').length < 10 || [...reason].length > 1000) fail('owner_action_reason_invalid');
    const request = requestId.toLowerCase();
    const done = await first(db, 'SELECT * FROM owner_feature_flag_audit_events WHERE request_id = ?', request);
    if (done) {
      return asRpc({ contractId: 'owner-feature-flag-receipt-v1', idempotent: true, eventId: done.id, featureKey: done.feature_key,
        beforeAudience: done.before_audience, afterAudience: done.after_audience, createdAt: stamp(done.created_at) });
    }
    const flag = await first(db, 'SELECT audience FROM owner_feature_flags WHERE feature_key = ?', feature);
    if (!flag) fail('owner_feature_not_found');
    const id = newId(); const at = iso(now);
    await commit(db, [
      assertion(db, 'feature_flag_unchanged', '(SELECT audience FROM owner_feature_flags WHERE feature_key = ?) = ?', feature, flag.audience),
      st(db, 'UPDATE owner_feature_flags SET audience = ?, updated_at = ?, updated_by = ? WHERE feature_key = ?', audience, at, actor, feature),
      st(db, 'INSERT INTO owner_feature_flag_audit_events (id, request_id, admin_user_id, feature_key, before_audience, after_audience, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id, request, actor, feature, flag.audience, audience, pgTrim(reason), at)]);
    return asRpc({ contractId: 'owner-feature-flag-receipt-v1', idempotent: false, eventId: id, featureKey: feature, beforeAudience: flag.audience, afterAudience: audience, createdAt: stamp(at) });
  });
}

// ---- infrastructure ---------------------------------------------------------------------------
export async function infrastructureAlerts(db) {
  const open = (await first(db, "SELECT count(*) AS n FROM owner_infrastructure_alerts WHERE state = 'open'")).n;
  const recent = await rows(db, 'SELECT * FROM owner_infrastructure_alerts ORDER BY last_seen_at DESC LIMIT 50');
  recent.sort((a, b) => (a.state === 'open' ? 0 : 1) - (b.state === 'open' ? 0 : 1) || (a.last_seen_at < b.last_seen_at ? 1 : a.last_seen_at > b.last_seen_at ? -1 : 0));
  return asRpc({ contractId: 'owner-infrastructure-alerts-v1', openCount: open,
    alerts: recent.map((a) => ({ id: a.id, provider: a.provider, state: a.state, severity: a.severity, status: a.status, evidence: doc(a.evidence),
      firstSeenAt: stamp(a.first_seen_at), lastSeenAt: stamp(a.last_seen_at), resolvedAt: stamp(a.resolved_at) })) });
}
export async function infrastructureSnapshots(db) {
  const providers = {};
  for (const s of await rows(db, 'SELECT provider, status, source, observed_at, metrics FROM owner_infrastructure_snapshots')) {
    providers[s.provider] = { status: s.status, source: s.source, observedAt: stamp(s.observed_at), metrics: doc(s.metrics) };
  }
  return asRpc({ contractId: 'owner-infrastructure-snapshots-v1', providers });
}

// ---- owner_content_coverage_snapshot_v1 -------------------------------------------------------
const EMPTY_FACETS = () => ({ subjects: [], systems: [], organs: [], domains: [], tasks: [] });
// trim(both '-' from regexp_replace(lower(exam), '[^a-z0-9]+', '-', 'g'))
const examSlug = (exam) => (exam === null ? null : exam.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''));
export async function coverageSnapshot(db, { actor, snapshotId = null, registryVersion = null, now = new Date(), newId = () => crypto.randomUUID() }) {
  await requireAdmin(db, actor);
  if (registryVersion === null || !between(len(registryVersion), 1, 240)) fail('coverage_snapshot_unavailable');
  if (snapshotId !== null) {
    const kept = await first(db, 'SELECT payload FROM owner_content_coverage_snapshots WHERE snapshot_id = ? AND actor_id = ? AND registry_version = ? AND expires_at > ?', snapshotId.toLowerCase(), actor, registryVersion, iso(now));
    if (!kept) fail('coverage_snapshot_expired');
    return JSON.parse(kept.payload);
  }
  const { version, body } = await readCatalog(db);
  if (version == null) fail('coverage_snapshot_unavailable');
  const conceptMeta = new Map((await rows(db, 'SELECT concept_id, classification FROM content_library_concept_metadata')).map((r) => [r.concept_id, doc(r.classification)]));
  const questionMeta = new Map((await rows(db, 'SELECT question_id, origins, concept_links, concept_links_version_id, classification FROM content_library_question_metadata'))
    .map((r) => [r.question_id, { origins: r.origins == null ? null : doc(r.origins), concept_links: r.concept_links == null ? null : doc(r.concept_links), concept_links_version_id: r.concept_links_version_id, classification: r.classification == null ? null : doc(r.classification) }]));
  const concepts = body.concepts.map((x) => ({ conceptId: txt(x.conceptId), label: txt(x.label), aliases: x.aliases === undefined ? [] : x.aliases,
    classification: conceptMeta.get(txt(x.conceptId)) ?? { ...EMPTY_FACETS(), subjects: x.subjectTags === undefined ? [] : x.subjectTags } }));
  const questions = body.questions.map((q) => {
    const m = questionMeta.get(txt(q.questionId));
    const extraLinks = m && m.concept_links_version_id === txt(q.questionVersionId) && Array.isArray(m.concept_links) ? m.concept_links.filter((l) => txt(l.role) !== null && txt(l.role) !== 'primary') : [];
    const origins = (m && Array.isArray(m.origins) ? m.origins : []).map((o) => (txt(o.kind) === 'pyq'
      ? { kind: 'pyq', examId: txt(o.examId), year: jv(o.year), session: txt(o.session) } : { kind: 'platform', platformId: txt(o.platformId) }));
    const prov = isObj(q.provenance) ? q.provenance : {};
    if (['licensed_pyq', 'recalled_pyq'].includes(txt(prov.kind))) {
      const slug = examSlug(txt(prov.exam));
      const has = (m && Array.isArray(m.origins) ? m.origins : []).some((o) => txt(o.kind) === 'pyq' && slug !== null && txt(o.examId) === slug && jsonbEq(o.year, prov.year));
      if (!has) origins.push({ kind: 'pyq', examId: slug, year: jv(prov.year), session: 'unspecified' });
    }
    return { questionId: txt(q.questionId), questionVersionId: txt(q.questionVersionId), version: jv(q.version), status: txt(q.status),
      conceptLinks: [...(Array.isArray(q.conceptLinks) ? q.conceptLinks : []), ...extraLinks], origins, classification: m?.classification ?? EMPTY_FACETS() };
  });
  const notes = (await rows(db, 'SELECT id, concept_id, status FROM neural_canonical_note_versions ORDER BY rowid')).map((n) => ({ id: n.id, conceptId: n.concept_id, status: n.status }));
  const links = (await rows(db, 'SELECT note_version_id, question_id, relation FROM content_library_note_question_links ORDER BY rowid')).map((l) => ({ noteVersionId: l.note_version_id, questionId: l.question_id, relation: l.relation }));
  const candidates = [];
  for (const i of await rows(db, "SELECT import_id, manifest FROM content_library_imports WHERE status = 'draft' ORDER BY rowid")) {
    for (const q of doc(i.manifest).questions ?? []) {
      const ids = Array.isArray(q.conceptLinks) ? [...new Set(q.conceptLinks.map((l) => txt(l.conceptId)))].sort(byText) : [];
      candidates.push({ importId: i.import_id, questionId: txt(q.questionId), conceptIds: ids });
    }
  }
  let payload = { catalogVersion: version, concepts, questions, notes, links, candidates };
  if (enc.encode(pgJsonbText(payload)).length > 8000000 || ['concepts', 'questions', 'notes', 'candidates', 'links'].some((k) => payload[k].length > 50000)) fail('coverage_snapshot_unavailable');
  const id = newId(); const expires = new Date(now.getTime() + 5 * 60000);
  payload = { ...payload, snapshotId: id, asOf: pgJsonTimestamp(now), expiresAt: pgJsonTimestamp(expires), registryVersion };
  const text = pgJsonbText(payload);
  await db.batch([st(db, 'DELETE FROM owner_content_coverage_snapshots WHERE expires_at <= ?', iso(now)),
    st(db, 'INSERT INTO owner_content_coverage_snapshots (snapshot_id, actor_id, registry_version, created_at, expires_at, payload) VALUES (?, ?, ?, ?, ?, ?)', id, actor, registryVersion, iso(now), iso(expires), text)]);
  return JSON.parse(text);
}

// ---- syllabus checklist drafts ---------------------------------------------------------------
const SYL_ID = /^[a-zA-Z0-9:_.@-]{1,160}$/;
const DOC_KEYS = ['changeReason', 'conceptIds', 'label', 'pathwayVersionId', 'scopeDeclaration', 'sourceKind', 'sourceLocator', 'sourceVersion'];
async function currentIdentityRows(db, ids) {
  if (!ids.length) return [];
  return rows(db, 'SELECT concept_id, identity_digest FROM content_concept_current_identities WHERE concept_id IN (SELECT value FROM json_each(?))', JSON.stringify(ids));
}
const identityEvents = (db, ids) => `(SELECT count(*) FROM content_concept_acceptances WHERE concept_id IN (SELECT value FROM json_each(${ids}))) + (SELECT count(*) FROM content_concept_identity_revisions WHERE concept_id IN (SELECT value FROM json_each(${ids})))`;

export async function saveSyllabusBaseline(db, { actor, registryVersion, input, now = new Date(), newId = () => crypto.randomUUID() }) {
  return serialised('syllabus_baseline_stale', async () => {
    const I = 'syllabus_baseline_invalid';
    await requireAdmin(db, actor);
    const p = asJsonb(input);
    if (registryVersion == null || len(registryVersion) > 160 || !/^[a-zA-Z0-9:_.@-]+$/.test(registryVersion) || !isObj(p) || tooBig(p, 200000)) fail(I);
    if (!keysAre(p, ['baselineId', 'document', 'expectedDigest', 'requestId', 'schemaVersion']) || !isOne(p.schemaVersion) || jtype(p.requestId) !== 'string'
      || !['string', 'null'].includes(jtype(p.baselineId)) || !['string', 'null'].includes(jtype(p.expectedDigest))) fail(I);
    const request = pgUuid(txt(p.requestId), I); let id = pgUuid(txt(p.baselineId), I);
    const expected = txt(p.expectedDigest); const d = p.document;
    if ((id === null) !== (expected === null) || (expected !== null && !/^[0-9a-f]{64}$/.test(expected)) || !isObj(d)) fail(I);
    const s = (k) => (jtype(d[k]) === 'string' ? d[k] : null);
    if (!keysAre(d, DOC_KEYS) || s('label') === null || !between(len(btrim(d.label)), 1, 240) || s('pathwayVersionId') === null || !SYL_ID.test(d.pathwayVersionId)
      || s('sourceKind') === null || !['official', 'expert', 'historical'].includes(d.sourceKind) || s('scopeDeclaration') === null || !['partial', 'complete-proposed'].includes(d.scopeDeclaration)
      || s('sourceLocator') === null || !between(len(btrim(d.sourceLocator)), 8, 2000) || s('sourceVersion') === null || !between(len(btrim(d.sourceVersion)), 1, 240)
      || s('changeReason') === null || !between(len(btrim(d.changeReason)), 8, 2000) || jtype(d.conceptIds) !== 'array' || d.conceptIds.length > 2000
      || d.conceptIds.some((c) => jtype(c) !== 'string' || !SYL_ID.test(c)) || new Set(d.conceptIds).size !== d.conceptIds.length) fail(I);
    const fp = await pgJsonbSha256(p);
    const saved = await first(db, 'SELECT * FROM content_syllabus_baseline_draft_versions WHERE request_id = ?', request);
    if (saved) {
      if (saved.submitted_by !== actor || saved.request_fingerprint !== fp || saved.registry_version !== registryVersion) fail('syllabus_baseline_request_conflict');
      return asRpc(baselineReceipt(saved));
    }
    let revision;
    if (id === null) { id = newId(); revision = 1; } else {
      const latest = await first(db, 'SELECT * FROM content_syllabus_baseline_draft_versions WHERE baseline_id = ? ORDER BY revision DESC LIMIT 1', id);
      if (!latest) fail('syllabus_baseline_not_found');
      if (latest.digest !== expected || latest.pathway_version_id !== d.pathwayVersionId || latest.registry_version !== registryVersion) fail('syllabus_baseline_stale');
      revision = latest.revision + 1;
      if (revision > 10000) fail(I);
    }
    const meta = await first(db, 'SELECT version FROM catalog_meta WHERE id = 1');
    const concepts = meta ? await readCatalogConcepts(db) : null;
    if (!concepts || concepts.length > 50000) fail('syllabus_baseline_catalog_unavailable');
    const inCatalog = new Set(concepts.map((c) => txt(c.conceptId)));
    const identities = await currentIdentityRows(db, d.conceptIds);
    const known = new Set(identities.map((r) => r.concept_id));
    if (d.conceptIds.some((c) => !inCatalog.has(c) && !known.has(c))) fail('syllabus_baseline_unknown_concept');
    const bindings = identities.filter((r) => !inCatalog.has(r.concept_id)).sort((a, b) => pgTextCompare(a.concept_id, b.concept_id))
      .map((r) => ({ conceptId: r.concept_id, identityDigest: r.identity_digest }));
    const digest = await pgJsonbSha256({ baselineId: id, revision, previous: expected, catalogVersion: meta.version, registryVersion, document: d, privateIdentityBindings: bindings });
    const row = { baseline_id: id, revision, pathway_version_id: d.pathwayVersionId, catalog_version: meta.version, registry_version: registryVersion, previous_digest: expected,
      document: pgJsonbText(d), private_identity_bindings: pgJsonbText(bindings), digest, submitted_by: actor, recorded_at: iso(now), request_id: request, request_fingerprint: fp };
    const ids = JSON.stringify(d.conceptIds);
    const events = (await first(db, `SELECT ${identityEvents(db, '?1')} AS n`, ids)).n;
    await commit(db, [
      assertion(db, 'catalog_unchanged', '(SELECT version FROM catalog_meta WHERE id = 1) = ?', meta.version),
      st(db, `INSERT INTO mlos_batch_assertions (code, ok) SELECT 'identities_unchanged', CASE WHEN ${identityEvents(db, '?1')} = ?2 THEN 1 ELSE 0 END`, ids, events),
      st(db, `INSERT INTO content_syllabus_baseline_draft_versions (baseline_id, revision, pathway_version_id, catalog_version, registry_version, previous_digest, document, private_identity_bindings, digest, submitted_by, recorded_at, request_id, request_fingerprint)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ...Object.values(row))]);
    return asRpc(baselineReceipt(row));
  });
}
const baselineReceipt = (r) => ({ baselineId: r.baseline_id, revision: r.revision, digest: r.digest, catalogVersion: r.catalog_version, registryVersion: r.registry_version,
  privateIdentityBindings: doc(r.private_identity_bindings), recordedAt: stamp(r.recorded_at), status: 'draft' });

export async function inspectSyllabusBaselines(db, { actor, baselineId = null, revision = null, offset = 0 }) {
  await requireAdmin(db, actor);
  if (!between(offset, 0, 50000) || (revision !== null && !between(revision, 1, 10000)) || (baselineId === null && revision !== null)) fail('syllabus_baseline_invalid');
  if (baselineId !== null) {
    const id = baselineId.toLowerCase();
    const row = await first(db, 'SELECT * FROM content_syllabus_baseline_draft_versions WHERE baseline_id = ? AND (? IS NULL OR revision = ?) ORDER BY revision DESC LIMIT 1', id, revision, revision);
    if (!row) fail('syllabus_baseline_not_found');
    const all = await rows(db, 'SELECT revision, digest, recorded_at FROM content_syllabus_baseline_draft_versions WHERE baseline_id = ? ORDER BY revision DESC', id);
    return asRpc({ contractId: 'admin-syllabus-baseline-drafts-v1', status: 'draft',
      version: { baselineId: row.baseline_id, revision: row.revision, digest: row.digest, previousDigest: row.previous_digest, catalogVersion: row.catalog_version, registryVersion: row.registry_version,
        privateIdentityBindings: doc(row.private_identity_bindings), document: doc(row.document), recordedAt: stamp(row.recorded_at) },
      isLatest: all[0].revision === row.revision, history: all.slice(0, 50).map((h) => ({ revision: h.revision, digest: h.digest, recordedAt: stamp(h.recorded_at) })) });
  }
  const total = (await first(db, 'SELECT count(DISTINCT baseline_id) AS n FROM content_syllabus_baseline_draft_versions')).n;
  const page = await rows(db, `SELECT * FROM content_syllabus_baseline_draft_versions d WHERE d.revision = (SELECT max(revision) FROM content_syllabus_baseline_draft_versions x WHERE x.baseline_id = d.baseline_id)
    ORDER BY d.recorded_at DESC, d.baseline_id LIMIT 50 OFFSET ?`, offset);
  return asRpc({ contractId: 'admin-syllabus-baseline-drafts-v1', status: 'draft-only', total, offset, nextOffset: offset + 50 < total ? offset + 50 : null,
    baselines: page.map((r) => { const d = doc(r.document); return { baselineId: r.baseline_id, revision: r.revision, digest: r.digest, catalogVersion: r.catalog_version, registryVersion: r.registry_version,
      pathwayVersionId: r.pathway_version_id, label: txt(d.label), scopeDeclaration: txt(d.scopeDeclaration), conceptCount: Array.isArray(d.conceptIds) ? d.conceptIds.length : null, recordedAt: stamp(r.recorded_at) }; }) });
}

export async function syllabusReviewPreflight(db, { actor, baselineId, revision }) {
  await requireAdmin(db, actor);
  if (baselineId == null || revision == null || !between(revision, 1, 10000)) fail('syllabus_review_preflight_invalid');
  const id = baselineId.toLowerCase();
  const draft = await first(db, 'SELECT * FROM content_syllabus_baseline_draft_versions WHERE baseline_id = ? AND revision = ?', id, revision);
  if (!draft) fail('syllabus_baseline_not_found');
  const latest = (await first(db, 'SELECT max(revision) AS r FROM content_syllabus_baseline_draft_versions WHERE baseline_id = ?', id)).r;
  const meta = await first(db, 'SELECT version FROM catalog_meta WHERE id = 1');
  const concepts = meta ? await readCatalogConcepts(db) : null;
  if (!concepts || concepts.length > 5000) fail('syllabus_baseline_catalog_unavailable');
  const labels = new Map(); for (const c of concepts) labels.set(txt(c.conceptId), txt(c.label)); // jsonb_object_agg: last duplicate wins
  const d = doc(draft.document); const bindings = doc(draft.private_identity_bindings);
  const ids = Array.isArray(d.conceptIds) ? d.conceptIds.map(txt) : [];
  const current = new Map((await rows(db, 'SELECT concept_id, accepted_document, identity_digest FROM content_concept_current_identities WHERE concept_id IN (SELECT value FROM json_each(?))', JSON.stringify(ids))).map((r) => [r.concept_id, r]));
  const members = ids.map((cid) => {
    const a = current.get(cid); const canonical = labels.has(cid);
    const pinnedEntry = (Array.isArray(bindings) ? bindings : []).find((e) => isObj(e) && txt(e.conceptId) === cid);
    const pinned = pinnedEntry ? txt(pinnedEntry.identityDigest) : null;
    return { conceptId: cid,
      label: canonical ? labels.get(cid) : a && pinned !== null && pinned === a.identity_digest ? txt(doc(a.accepted_document).label) : 'Identity unavailable',
      kind: canonical ? 'canonical' : a ? 'accepted-private' : 'missing',
      identityDigest: a && !canonical ? a.identity_digest : null,
      bindingMatches: canonical ? pinned === null : a ? pinned !== null && pinned === a.identity_digest : false };
  });
  return asRpc({ contractId: 'admin-syllabus-review-preflight-v1', baselineId: draft.baseline_id, revision: draft.revision, digest: draft.digest,
    authoredCatalogVersion: draft.catalog_version, currentCatalogVersion: meta.version, registryVersion: draft.registry_version, pathwayVersionId: draft.pathway_version_id,
    scopeDeclaration: txt(d.scopeDeclaration), sourceKind: txt(d.sourceKind), sourceLocator: txt(d.sourceLocator), sourceVersion: txt(d.sourceVersion), isLatest: latest === draft.revision, members });
}

// ---- content integrity and source watch (owner-api PostgREST reads) ---------------------------
export async function catalogStamp(db) {
  return first(db, 'SELECT version, updated_at FROM catalog_meta WHERE id = 1');
}
// .select(columns, { count: 'exact' }).range(0, cap - 1): rows plus the exact total.
export async function boundedRows(db, sql, countSql, cap, convert = (r) => r) {
  const total = (await first(db, countSql)).n;
  return { count: total, data: (await rows(db, `${sql} LIMIT ?`, cap)).map(convert) };
}
export async function integrityReads(db) {
  const cap = 1000;
  const notes = await boundedRows(db, 'SELECT id, concept_id, status, source_ids, supersedes_id FROM neural_canonical_note_versions ORDER BY rowid', 'SELECT count(*) AS n FROM neural_canonical_note_versions', cap, (r) => restRow(r, { json: ['source_ids'] }));
  const links = await boundedRows(db, 'SELECT note_version_id, question_id, relation FROM content_library_note_question_links ORDER BY rowid', 'SELECT count(*) AS n FROM content_library_note_question_links', cap);
  const questionMetadata = await boundedRows(db, 'SELECT question_id, origins, concept_links_version_id FROM content_library_question_metadata ORDER BY rowid', 'SELECT count(*) AS n FROM content_library_question_metadata', cap, (r) => restRow(r, { json: ['origins'] }));
  const conceptMetadata = await boundedRows(db, 'SELECT concept_id FROM content_library_concept_metadata ORDER BY rowid', 'SELECT count(*) AS n FROM content_library_concept_metadata', cap);
  return { notes, links, questionMetadata, conceptMetadata };
}
export async function sourceWatchReads(db) {
  const notes = await boundedRows(db, 'SELECT id, status, source_ids FROM neural_canonical_note_versions ORDER BY rowid', 'SELECT count(*) AS n FROM neural_canonical_note_versions', 1000, (r) => restRow(r, { json: ['source_ids'] }));
  const observations = await boundedRows(db, 'SELECT id, source_id, cited_version, observed_version, kind, evidence_url, evidence_note, recorded_at FROM owner_medical_source_observations ORDER BY recorded_at DESC',
    'SELECT count(*) AS n FROM owner_medical_source_observations', 1000, (r) => restRow(r, { ts: ['recorded_at'] }));
  return { notes, observations };
}
// owner_medical_source_observations insert; a duplicate request_id answers like PostgREST 23505.
export async function insertSourceSighting(db, row, { now = new Date(), newId = () => crypto.randomUUID() } = {}) {
  const id = newId(); const at = iso(now);
  const cols = Object.keys(row);
  try {
    await db.prepare(`INSERT INTO owner_medical_source_observations (id, recorded_at, ${cols.join(', ')}) VALUES (?, ?, ${cols.map(() => '?').join(', ')})`).bind(id, at, ...cols.map((c) => row[c])).run();
    return { inserted: { id, request_id: row.request_id, recorded_at: stamp(at) } };
  } catch (error) {
    if (!String(error?.message).includes('UNIQUE constraint failed')) return { error: 'write' };
    const old = await first(db, 'SELECT id, request_id, recorded_at, recorded_by, source_id, kind, cited_version, observed_version, evidence_url, evidence_note, catalog_version FROM owner_medical_source_observations WHERE request_id = ?', row.request_id);
    return { duplicate: old ? restRow(old, { ts: ['recorded_at'] }) : null };
  }
}

// ---- foundation objective drafts (owner-api nmc-learning-foundation.js reads) -----------------
export async function foundationDraftReads(db, missingIds) {
  const meta = await first(db, 'SELECT version FROM catalog_meta WHERE id = 1');
  const concepts = meta ? await readCatalogConcepts(db) : null;
  const identities = [];
  for (let i = 0; i < missingIds.length; i += 500) {
    identities.push(...(await rows(db, 'SELECT concept_id, accepted_document, identity_digest FROM content_concept_current_identities WHERE concept_id IN (SELECT value FROM json_each(?))', JSON.stringify(missingIds.slice(i, i + 500))))
      .map((r) => ({ ...r, accepted_document: JSON.parse(r.accepted_document) })));
  }
  return { version: meta?.version ?? null, concepts, identities };
}
// ADR-188: latest body-system/organ/theme tags per concept, kept apart from identities.
export async function currentClassifications(db) {
  const out = {};
  for (const r of await rows(db, 'SELECT concept_id, revision, systems, organs, themes, edited_at FROM content_concept_current_classifications LIMIT 10000')) {
    const x = restRow(r, { ts: ['edited_at'], json: ['systems', 'organs', 'themes'] });
    out[x.concept_id] = { revision: x.revision, systems: x.systems, organs: x.organs, themes: x.themes, editedAt: x.edited_at };
  }
  return out;
}
export async function currentWordings(db) {
  return (await rows(db, 'SELECT objective_version_id, revision, wording, edited_at FROM foundation_objective_current_wordings LIMIT 10000')).map((r) => restRow(r, { ts: ['edited_at'] }));
}
