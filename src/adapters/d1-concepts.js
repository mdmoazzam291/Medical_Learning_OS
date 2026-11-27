// owner-api concept work on D1 (ADR-165): concept drafts, acceptance (single and batch),
// identity label/alias edits, subject-revision batches and NMC objective wording edits.
// Ports of concept_draft_save_v1, concept_draft_inspect_v1, concept_draft_accept_v1,
// concept_batch_accept_v1, concept_subject_revision_batch_v1, concept_identity_edit_v1 and
// foundation_objective_revision_v1 (bodies checked identical to production by md5).
//
// Postgres serialised these with advisory locks. Here each call reads, plans in memory and
// commits one D1 batch; a batch that loses a race (assertion or unique key) is re-planned
// once from fresh state, which then answers as Postgres would have (replay, stale, conflict).
// Identity and classification acceptance only: never medical review or learner release.
import { isContentAdmin } from './d1-content-access.js';
import { readCatalogConcepts } from './d1-catalog.js';
import { PgNumber, parsePgJson, pgJsonbText, pgJsonbSha256, sha256Hex } from '../domain/pg-jsonb.js';
import { contentLibraryText, identityNameSet, PG_WHITESPACE } from '../domain/d1-content.js';
import { strings, facets } from '../domain/library-manifest-pg.js';
import { pgTextCompare } from '../domain/review-targets.js';
import { md5Hex } from '../domain/md5.js';
import { pgJsonTimestamp } from './d1-content-admin.js';

export class ConceptError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new ConceptError(code); };
class Retry extends Error {}

export const ACCEPT_ATTESTATION = 'identity-and-classification-reviewed-not-medical-or-learner-release';
const CONCEPT_ID = /^C-([a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
const HEX64 = /^[a-f0-9]{64}$/;
const CNTRL = /\p{Cc}/u; // [[:cntrl:]] on production = U+0001-001F, U+007F-009F (measured 2026-11-27)
const enc = new TextEncoder();

// ---- Postgres value semantics -------------------------------------------------------
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof PgNumber);
const jtype = (v) => (v === undefined ? undefined : v === null ? 'null' : Array.isArray(v) ? 'array'
  : v instanceof PgNumber || typeof v === 'number' ? 'number' : typeof v === 'string' ? 'string' : typeof v === 'boolean' ? 'boolean' : 'object');
// x->>'k': strings unquoted, JSON null / missing -> SQL NULL, other values as jsonb text.
const txt = (v) => (v === undefined || v === null ? null : typeof v === 'string' ? v : v instanceof PgNumber ? v.text : typeof v === 'number' || typeof v === 'boolean' ? String(v) : pgJsonbText(v));
const btrim = (s) => (s == null ? null : s.replace(/^ +| +$/g, ''));
const len = (s) => [...s].length;
const between = (n, lo, hi) => n >= lo && n <= hi;
// `value !~ re` inside an OR chain: NULL never raises (PL/pgSQL IF treats NULL as false).
const notMatch = (value, re) => value !== null && !re.test(value);
const keysAre = (o, keys) => isObj(o) && Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const isOne = (v) => jtype(v) === 'number' && Number(txt(v)) === 1; // jsonb '1' equality is numeric
const same = (a, b) => pgJsonbText(a) === pgJsonbText(b); // jsonb equality (documents hold no numbers)
// jsonb returned by an RPC reaches the client with jsonb key order.
const asRpc = (value) => JSON.parse(pgJsonbText(value));
// What the current database client sends: JSON.stringify of the validated input, parsed by Postgres as jsonb.
const asJsonb = (input) => parsePgJson(JSON.stringify(input));
// pg_column_size(p_input) is the in-memory jsonb size; the canonical text size stands in for it
// (both far above the route body limits that come first).
const tooBig = (p, max) => enc.encode(pgJsonbText(p)).length > max;
function pgUuid(value, code) {
  if (value === null) return null;
  let t = String(value);
  if (t.startsWith('{') && t.endsWith('}')) t = t.slice(1, -1);
  if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) fail(code);
  const h = t.replace(/-/g, '').toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
function pgInt(value, code) { // (text)::integer
  if (value === null) return null;
  if (!/^\s*[+-]?\d+\s*$/.test(value)) fail(code);
  const n = Number(value.trim());
  if (!Number.isSafeInteger(n) || n < -2147483648 || n > 2147483647) fail(code);
  return n;
}
const fingerprint = (p) => pgJsonbSha256(p);
const iso = (d) => d.toISOString();
const stamp = (stored) => pgJsonTimestamp(new Date(stored));
const doc = (text) => parsePgJson(text);

// ---- reads and commit ----------------------------------------------------------------
async function rows(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results; }
async function first(db, sql, ...params) { return db.prepare(sql).bind(...params).first(); }
async function requireAdmin(db, actor) { if (!(await isContentAdmin(db, actor))) fail('content_admin_required'); }
const st = (db, sql, ...params) => db.prepare(sql).bind(...params);
const assertion = (db, code, condition, ...params) => st(db, `INSERT INTO mlos_batch_assertions (code, ok) SELECT ?, CASE WHEN ${condition} THEN 1 ELSE 0 END`, code, ...params);
const catalogUnchanged = (db, version) => assertion(db, 'catalog_unchanged', '(SELECT version FROM catalog_meta WHERE id = 1) IS ?', version);

async function commit(db, statements) {
  try { await db.batch(statements); } catch (error) {
    const m = String(error?.message ?? error);
    if (m.includes('batch_assertion_failed') || m.includes('UNIQUE constraint failed')) throw new Retry(m);
    if (m.includes('concept_already_accepted')) fail('concept_already_accepted');
    throw error;
  }
}
// Advisory-lock stand-in: plan, commit, and re-plan once from fresh state if the commit lost a race.
async function serialised(code, attempt) {
  for (let i = 0; i < 2; i += 1) {
    try { return await attempt(); } catch (error) { if (!(error instanceof Retry)) throw error; }
  }
  fail(code);
}

// Name index rows (trigger concept_identity_names_refresh_v1) for one concept, in the same batch.
function nameStatements(db, conceptId, identityDoc) {
  return [st(db, 'DELETE FROM content_concept_identity_names WHERE concept_id = ?', conceptId),
    st(db, 'INSERT INTO content_concept_identity_names (concept_id, name_norm) SELECT ?, value FROM json_each(?)', conceptId, JSON.stringify(identityNameSet(identityDoc)))];
}

// Catalog facts used by targets and name checks.
async function loadCatalog(db) {
  const meta = await first(db, 'SELECT version FROM catalog_meta WHERE id = 1');
  const concepts = meta ? await readCatalogConcepts(db) : null;
  const names = new Map(); // normalised name -> conceptIds in the published list
  for (const c of concepts ?? []) for (const n of identityNameSet(c)) { if (!names.has(n)) names.set(n, []); names.get(n).push(txt(c.conceptId)); }
  return { version: meta ? meta.version : null, concepts, byId: new Map((concepts ?? []).map((c) => [txt(c.conceptId), c])), names };
}
async function loadMetadata(db, conceptIds) {
  const out = new Map();
  if (!conceptIds.length) return out;
  for (const r of await rows(db, 'SELECT concept_id, classification FROM content_library_concept_metadata WHERE concept_id IN (SELECT value FROM json_each(?))', JSON.stringify(conceptIds))) out.set(r.concept_id, r.classification);
  return out;
}
const metadataUnchanged = (db, conceptId, text) => assertion(db, 'concept_metadata_unchanged', '(SELECT classification FROM content_library_concept_metadata WHERE concept_id = ?) IS ?', conceptId, text ?? null);

// concept_draft_project_target_v1(c, m)
async function projectTarget(c, m) {
  const classification = m ?? { subjects: c.subjectTags === undefined ? [] : c.subjectTags, systems: [], organs: [], domains: [], tasks: [] };
  return { conceptId: txt(c.conceptId), label: txt(c.label), aliases: c.aliases === undefined ? [] : c.aliases, classification,
    digest: await pgJsonbSha256({ concept: c, classification: m ?? null }) };
}
// concept_draft_target_v1(p_id): the published concept projected with its metadata, or null.
async function targetFor(ctx, conceptId) {
  const c = conceptId === null ? undefined : ctx.catalog.byId.get(conceptId);
  if (!c) return null;
  const m = ctx.metadata.get(conceptId);
  return projectTarget(c, m === undefined ? null : doc(m));
}

// concept_identity_name_conflict_v1: any normalised name held by another accepted identity
// (name index, as updated by earlier items of the same batch) or another published concept.
function nameConflict(ctx, conceptId, identityDoc) {
  for (const n of identityNameSet(identityDoc)) {
    const holder = ctx.nameIndex.get(n);
    if (holder !== undefined && holder !== conceptId) return true;
    if ((ctx.catalog.names.get(n) ?? []).some((id) => id !== conceptId)) return true;
  }
  return false;
}
async function loadNameIndex(db, docs) {
  const wanted = [...new Set(docs.flatMap((d) => identityNameSet(d)))];
  const index = new Map();
  if (wanted.length) for (const r of await rows(db, 'SELECT concept_id, name_norm FROM content_concept_identity_names WHERE name_norm IN (SELECT value FROM json_each(?))', JSON.stringify(wanted))) index.set(r.name_norm, r.concept_id);
  return index;
}
function setNames(ctx, conceptId, identityDoc) {
  for (const [n, id] of [...ctx.nameIndex]) if (id === conceptId) ctx.nameIndex.delete(n);
  for (const n of identityNameSet(identityDoc)) ctx.nameIndex.set(n, conceptId);
}

// ---- concept_draft_save_v1 -------------------------------------------------------------
const DRAFT_KEYS = ['baseDigest', 'conceptId', 'document', 'expectedDigest', 'proposalId', 'requestId', 'schemaVersion'];
const DOC_KEYS = ['aliases', 'changeReason', 'classification', 'label', 'sourceEvidence'];
function checkDraft(p) {
  const I = 'concept_draft_invalid';
  if (!isObj(p) || tooBig(p, 262144)) fail(I);
  if (!keysAre(p, DRAFT_KEYS) || !isOne(p.schemaVersion)) fail(I);
  const request = pgUuid(txt(p.requestId), I); let proposal = pgUuid(txt(p.proposalId), I);
  const expected = txt(p.expectedDigest); const concept = txt(p.conceptId); const base = txt(p.baseDigest); const d = p.document;
  if (['requestId', 'proposalId', 'conceptId', 'baseDigest', 'expectedDigest'].some((k) => !['string', 'null'].includes(jtype(p[k])))) fail(I);
  if (request === null || (proposal === null) !== (expected === null) || (expected !== null && !HEX64.test(expected)) || (base !== null && !HEX64.test(base))
    || (concept !== null && !/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(concept)) || (proposal !== null && concept === null)
    || (proposal === null && (concept === null) !== (base === null))) fail(I);
  if (!isObj(d)) fail(I);
  if (!keysAre(d, DOC_KEYS) || jtype(d.label) !== 'string' || !between(len(btrim(d.label)), 1, 240) || jtype(d.sourceEvidence) !== 'string'
    || !between(len(btrim(d.sourceEvidence)), 1, 4000) || jtype(d.changeReason) !== 'string' || !between(len(btrim(d.changeReason)), 1, 4000)) fail(I);
  try { strings(d.aliases); facets(d.classification); } catch { fail(I); }
  if (Object.values(d.classification).some((list) => list.some((x) => len(x) > 160))) fail(I);
  return { request, proposal, expected, concept, base, document: d };
}
const draftReceipt = (r) => ({ proposalId: r.proposal_id, revision: r.revision, conceptId: r.concept_id, digest: r.digest, recordedAt: stamp(r.recorded_at) });

// Plans one save against ctx (and records it there, so a batch's accept sees it).
async function planDraftSave(ctx, actor, p, now, newId) {
  const v = checkDraft(p);
  const fp = await fingerprint(p);
  const saved = ctx.draftsByRequest.get(v.request);
  if (saved) {
    if (saved.request_fingerprint !== fp || saved.submitted_by !== actor) fail('concept_draft_request_conflict');
    return { receipt: draftReceipt(saved), row: saved, statements: [] };
  }
  let { proposal, concept } = v; let operation; let revision;
  if (proposal !== null) {
    const prev = ctx.latestDraft.get(proposal);
    if (!prev) fail('concept_draft_not_found');
    if (prev.digest !== v.expected || prev.concept_id !== concept || prev.base_digest !== v.base) fail('concept_draft_stale');
    operation = prev.operation; revision = prev.revision + 1;
  } else {
    proposal = newId(); revision = 1; operation = concept === null ? 'create' : 'revise';
    if (concept === null) concept = `C-${newId()}`;
  }
  const target = await targetFor(ctx, concept);
  if ((operation === 'create' && target !== null) || (operation === 'revise' && (target === null || target.digest !== v.base))) fail('concept_draft_target_changed');
  if (ctx.acceptedProposals.has(proposal)) fail('concept_already_accepted'); // BEFORE INSERT trigger
  const digest = await pgJsonbSha256({ proposal, revision, concept, base: v.base, previous: v.expected, document: v.document });
  const row = { proposal_id: proposal, revision, concept_id: concept, operation, base_digest: v.base, previous_digest: v.expected, document: pgJsonbText(v.document),
    digest, submitted_by: actor, recorded_at: iso(now), request_id: v.request, request_fingerprint: fp };
  ctx.draftsByRequest.set(v.request, row); ctx.latestDraft.set(proposal, row);
  const statements = [st(ctx.db, `INSERT INTO content_concept_draft_versions (proposal_id, revision, concept_id, operation, base_digest, previous_digest, document, digest, submitted_by, recorded_at, request_id, request_fingerprint)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, row.proposal_id, row.revision, row.concept_id, row.operation, row.base_digest, row.previous_digest, row.document, row.digest, row.submitted_by, row.recorded_at, row.request_id, row.request_fingerprint)];
  if (operation === 'revise') statements.unshift(catalogUnchanged(ctx.db, ctx.catalog.version), metadataUnchanged(ctx.db, concept, ctx.metadata.get(concept)));
  return { receipt: draftReceipt(row), row, statements };
}

async function draftContext(db, { requestIds = [], proposalIds = [], conceptIds = [] }) {
  const catalog = await loadCatalog(db);
  const draftsByRequest = new Map(); const latestDraft = new Map(); const acceptedProposals = new Set(); const acceptByRequest = new Map();
  if (requestIds.length) for (const r of await rows(db, 'SELECT * FROM content_concept_draft_versions WHERE request_id IN (SELECT value FROM json_each(?))', JSON.stringify(requestIds))) draftsByRequest.set(r.request_id, r);
  if (proposalIds.length) {
    for (const r of await rows(db, `SELECT d.* FROM content_concept_draft_versions d WHERE d.proposal_id IN (SELECT value FROM json_each(?))
      AND d.revision = (SELECT max(revision) FROM content_concept_draft_versions x WHERE x.proposal_id = d.proposal_id)`, JSON.stringify(proposalIds))) latestDraft.set(r.proposal_id, r);
    for (const r of await rows(db, 'SELECT proposal_id FROM content_concept_acceptances WHERE proposal_id IN (SELECT value FROM json_each(?))', JSON.stringify(proposalIds))) acceptedProposals.add(r.proposal_id);
  }
  if (requestIds.length) for (const r of await rows(db, 'SELECT * FROM content_concept_acceptances WHERE request_id IN (SELECT value FROM json_each(?))', JSON.stringify(requestIds))) acceptByRequest.set(r.request_id, r);
  return { db, catalog, metadata: await loadMetadata(db, conceptIds), draftsByRequest, latestDraft, acceptedProposals, acceptByRequest, nameIndex: new Map() };
}

export async function saveConceptDraft(db, { actor, input, now = new Date(), newId = () => crypto.randomUUID() }) {
  return serialised('concept_draft_stale', async () => {
    await requireAdmin(db, actor);
    const p = asJsonb(input);
    const v = checkDraft(p);
    const ctx = await draftContext(db, { requestIds: [v.request], proposalIds: v.proposal ? [v.proposal] : [], conceptIds: v.concept ? [v.concept] : [] });
    const plan = await planDraftSave(ctx, actor, p, now, newId);
    if (plan.statements.length) await commit(db, plan.statements);
    return asRpc(plan.receipt);
  });
}

// ---- concept_draft_accept_v1 -----------------------------------------------------------
const ACCEPT_KEYS = ['attestation', 'digest', 'proposalId', 'requestId', 'reviewNotes', 'revision', 'schemaVersion'];
function checkAccept(p) {
  const I = 'concept_accept_invalid';
  if (!isObj(p) || tooBig(p, 8192)) fail(I);
  if (!keysAre(p, ACCEPT_KEYS) || !isOne(p.schemaVersion) || jtype(p.requestId) !== 'string' || jtype(p.proposalId) !== 'string' || jtype(p.revision) !== 'number'
    || jtype(p.digest) !== 'string' || jtype(p.reviewNotes) !== 'string' || jtype(p.attestation) !== 'string') fail(I);
  const request = pgUuid(txt(p.requestId), I); const proposal = pgUuid(txt(p.proposalId), I); const revision = pgInt(txt(p.revision), I);
  const notes = btrim(p.reviewNotes);
  if (!between(revision, 1, 10000) || !HEX64.test(p.digest) || !between(len(notes), 20, 4000) || p.attestation !== ACCEPT_ATTESTATION) fail(I);
  return { request, proposal, revision, digest: p.digest, notes, attestation: p.attestation };
}
const acceptReceipt = (a) => ({ proposalId: a.proposal_id, revision: a.revision, conceptId: a.concept_id, draftDigest: a.draft_digest, identityDigest: a.accepted_identity_digest,
  catalogVersionAtAcceptance: a.catalog_version_at_acceptance, learnerPublished: false, acceptedAt: stamp(a.accepted_at), status: 'concept_accepted' });

async function planAccept(ctx, actor, p, now) {
  const v = checkAccept(p);
  const fp = await fingerprint(p);
  const done = ctx.acceptByRequest.get(v.request);
  if (done) {
    if (done.request_fingerprint !== fp || done.accepted_by !== actor) fail('concept_accept_request_conflict');
    return { receipt: acceptReceipt(done), statements: [] };
  }
  const draft = ctx.latestDraft.get(v.proposal);
  if (!draft) fail('concept_accept_not_found');
  if (draft.revision !== v.revision || draft.digest !== v.digest) fail('concept_accept_stale');
  if (ctx.acceptedProposals.has(v.proposal)) fail('concept_already_accepted');
  if (ctx.catalog.concepts === null || ctx.catalog.concepts.length > 5000) fail('concept_accept_catalog_unavailable');
  const target = await targetFor(ctx, draft.concept_id);
  if ((draft.operation === 'create' && target !== null) || (draft.operation === 'revise' && (target === null || target.digest !== draft.base_digest))) fail('concept_accept_target_changed');
  if (draft.operation === 'revise') fail('concept_accept_revision_requires_release');
  const d = typeof draft.document === 'string' ? doc(draft.document) : draft.document;
  if (nameConflict(ctx, draft.concept_id, d)) fail('concept_accept_identity_conflict');
  const after = { conceptId: draft.concept_id, label: txt(d.label), aliases: d.aliases === undefined ? null : d.aliases, classification: d.classification === undefined ? null : d.classification };
  const row = { proposal_id: draft.proposal_id, revision: draft.revision, concept_id: draft.concept_id, draft_digest: draft.digest, previous_canonical_digest: draft.base_digest,
    accepted_document: pgJsonbText(after), accepted_identity_digest: await pgJsonbSha256(after), catalog_version_at_acceptance: ctx.catalog.version,
    accepted_by: actor, accepted_at: iso(now), request_id: v.request, request_fingerprint: fp, review_notes: v.notes, attestation: v.attestation };
  ctx.acceptByRequest.set(v.request, row); ctx.acceptedProposals.add(v.proposal); setNames(ctx, draft.concept_id, after);
  const statements = [st(ctx.db, `INSERT INTO content_concept_acceptances (proposal_id, revision, concept_id, draft_digest, previous_canonical_digest, accepted_document, accepted_identity_digest, catalog_version_at_acceptance, accepted_by, accepted_at, request_id, request_fingerprint, review_notes, attestation)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, row.proposal_id, row.revision, row.concept_id, row.draft_digest, row.previous_canonical_digest, row.accepted_document, row.accepted_identity_digest,
  row.catalog_version_at_acceptance, row.accepted_by, row.accepted_at, row.request_id, row.request_fingerprint, row.review_notes, row.attestation), ...nameStatements(ctx.db, row.concept_id, after)];
  return { receipt: acceptReceipt(row), row, statements, draft };
}

export async function acceptConceptDraft(db, { actor, input, now = new Date() }) {
  return serialised('concept_accept_stale', async () => {
    await requireAdmin(db, actor);
    const p = asJsonb(input);
    const v = checkAccept(p);
    const ctx = await draftContext(db, { requestIds: [v.request], proposalIds: [v.proposal] });
    const draft = ctx.latestDraft.get(v.proposal);
    if (draft) { ctx.metadata = await loadMetadata(db, [draft.concept_id]); ctx.nameIndex = await loadNameIndex(db, [doc(draft.document)]); }
    const plan = await planAccept(ctx, actor, p, now);
    if (plan.statements.length) {
      await commit(db, [catalogUnchanged(db, ctx.catalog.version), metadataUnchanged(db, plan.draft.concept_id, ctx.metadata.get(plan.draft.concept_id)),
        assertion(db, 'draft_unchanged', '(SELECT max(revision) FROM content_concept_draft_versions WHERE proposal_id = ?) = ?', v.proposal, plan.draft.revision), ...plan.statements]);
    }
    return asRpc(plan.receipt);
  });
}

// ---- concept_draft_inspect_v1 ----------------------------------------------------------
export async function inspectConceptDrafts(db, { actor, proposalId = null, revision = null, offset = 0 }) {
  await requireAdmin(db, actor);
  if (!between(offset, 0, 50000) || (revision !== null && !between(revision, 1, 10000)) || (proposalId === null && revision !== null)) fail('concept_draft_invalid');
  if (proposalId !== null) {
    const pid = proposalId.toLowerCase();
    const row = await first(db, `SELECT * FROM content_concept_draft_versions WHERE proposal_id = ? AND (? IS NULL OR revision = ?) ORDER BY revision DESC LIMIT 1`, pid, revision, revision);
    if (!row) fail('concept_draft_not_found');
    const all = await rows(db, 'SELECT revision, digest, recorded_at FROM content_concept_draft_versions WHERE proposal_id = ? ORDER BY revision DESC', pid);
    const d = doc(row.document);
    const mine = [txt(d.label), ...(Array.isArray(d.aliases) ? d.aliases.map(txt) : [])].filter((x) => x !== null).map((x) => btrim(x).toLowerCase());
    const matches = (await readCatalogConcepts(db))
      .filter((c) => txt(c.conceptId) !== null && txt(c.conceptId) !== row.concept_id)
      .filter((c) => [txt(c.label), ...(Array.isArray(c.aliases) ? c.aliases.map(txt) : [])].some((n) => n !== null && mine.includes(btrim(n).toLowerCase())))
      .sort((a, b) => pgTextCompare(txt(a.conceptId), txt(b.conceptId))).slice(0, 20)
      .map((c) => ({ conceptId: txt(c.conceptId), label: txt(c.label) }));
    const acc = await first(db, 'SELECT revision, accepted_at, catalog_version_at_acceptance, accepted_identity_digest FROM content_concept_acceptances WHERE proposal_id = ?', pid);
    return asRpc({
      acceptance: acc ? { status: 'concept_accepted', revision: acc.revision, acceptedAt: stamp(acc.accepted_at), catalogVersionAtAcceptance: acc.catalog_version_at_acceptance, identityDigest: acc.accepted_identity_digest, learnerPublished: false } : null,
      nameMatches: matches, contractId: 'admin-concept-drafts-v1',
      version: { proposalId: row.proposal_id, revision: row.revision, conceptId: row.concept_id, operation: row.operation, baseDigest: row.base_digest, digest: row.digest, document: d, recordedAt: stamp(row.recorded_at) },
      isLatest: all[0].revision === row.revision,
      history: all.slice(0, 50).map((h) => ({ revision: h.revision, digest: h.digest, recordedAt: stamp(h.recorded_at) })),
      historyTruncated: all.length > 50,
    });
  }
  const catalog = await loadCatalog(db);
  if (catalog.concepts === null) fail('concept_draft_catalog_unavailable');
  if (catalog.concepts.length > 5000) fail('concept_draft_catalog_too_large');
  const ids = catalog.concepts.map((c) => txt(c.conceptId)).filter((x) => x !== null);
  const metadata = await loadMetadata(db, ids);
  const sorted = [...catalog.concepts].sort((a, b) => {
    const x = txt(a.conceptId); const y = txt(b.conceptId);
    return x === null ? (y === null ? 0 : 1) : y === null ? -1 : pgTextCompare(x, y); // NULLS LAST
  });
  const concepts = [];
  for (const c of sorted) { const m = metadata.get(txt(c.conceptId)); concepts.push(await projectTarget(c, m === undefined ? null : doc(m))); }
  if (enc.encode(pgJsonbText(concepts)).length > 4000000) fail('concept_draft_catalog_too_large');
  const total = (await first(db, 'SELECT count(DISTINCT proposal_id) AS n FROM content_concept_draft_versions')).n;
  const latest = await rows(db, `SELECT d.proposal_id, d.revision, d.concept_id, d.document, d.digest, d.recorded_at FROM content_concept_draft_versions d
    WHERE d.revision = (SELECT max(revision) FROM content_concept_draft_versions x WHERE x.proposal_id = d.proposal_id)
    ORDER BY d.recorded_at DESC, d.proposal_id LIMIT 50 OFFSET ?`, offset);
  return asRpc({
    contractId: 'admin-concept-drafts-v1', concepts,
    drafts: latest.map((r) => ({ proposalId: r.proposal_id, revision: r.revision, conceptId: r.concept_id, label: txt(doc(r.document).label), digest: r.digest, recordedAt: stamp(r.recorded_at) })),
    offset, totalDrafts: total, nextOffset: offset + 50 < total ? offset + 50 : null,
  });
}

// ---- concept_batch_accept_v1 -----------------------------------------------------------
// concept_batch_request_uuid_v1: md5-derived, version-4-shaped request IDs per item and step.
export function batchRequestUuid(batch, key, step) {
  const h = md5Hex(`concept-batch|${batch}|${key}|${step}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const BATCH_KEYS = ['attestation', 'batchId', 'batchSha256', 'items', 'requestId', 'reviewNotes', 'schemaVersion'];
const BATCH_ID = /^[a-z0-9][a-z0-9:._-]{0,119}$/;
function checkBatchEnvelope(p, I, maxItems) {
  if (!isObj(p) || tooBig(p, 2097152)) fail(I);
  if (!keysAre(p, BATCH_KEYS) || !isOne(p.schemaVersion) || jtype(p.items) !== 'array' || !between(p.items.length, 1, maxItems)) fail(I);
  const request = pgUuid(txt(p.requestId), I);
  const batch = txt(p.batchId); const sha = txt(p.batchSha256); const notes = btrim(txt(p.reviewNotes)); const att = txt(p.attestation);
  if (request === null || notMatch(batch, BATCH_ID) || notMatch(sha, HEX64) || !between(len(notes ?? ''), 20, 4000) || att !== ACCEPT_ATTESTATION) fail(I);
  return { request, batch, sha, notes, att };
}
const batchReplay = (done) => ({ batchId: done.batch_id, status: 'batch_accepted', items: done.item_count, receipts: doc(done.receipts), acceptedAt: stamp(done.accepted_at), learnerPublished: false });

export async function acceptConceptBatch(db, { actor, input, now = new Date(), newId = () => crypto.randomUUID() }) {
  return serialised('concept_batch_conflict', async () => {
    await requireAdmin(db, actor);
    const p = asJsonb(input);
    const e = checkBatchEnvelope(p, 'concept_batch_invalid', 300);
    const fp = await fingerprint(p);
    const done = await first(db, 'SELECT * FROM content_concept_batch_acceptances WHERE batch_id = ?', e.batch);
    if (done) {
      if (done.request_fingerprint !== fp || done.accepted_by !== actor) fail('concept_batch_conflict');
      return asRpc(batchReplay(done));
    }
    const keys = p.items.map((item) => (isObj(item) ? txt(item.conceptKey) : null)).filter((k) => k !== null);
    const requestIds = keys.flatMap((k) => [batchRequestUuid(e.batch, k, 'save'), batchRequestUuid(e.batch, k, 'accept')]);
    const ctx = await draftContext(db, { requestIds });
    ctx.nameIndex = await loadNameIndex(db, p.items.filter((i) => isObj(i) && isObj(i.document)).map((i) => i.document));
    const seen = new Set(); const receipts = []; const statements = [catalogUnchanged(db, ctx.catalog.version)];
    for (const item of p.items) {
      if (!isObj(item) || !keysAre(item, ['conceptKey', 'document']) || notMatch(txt(item.conceptKey), /^nmc-concept:[a-f0-9]{16}$/)) fail('concept_batch_invalid');
      const key = txt(item.conceptKey);
      if (seen.has(key)) fail('concept_batch_duplicate_key');
      seen.add(key);
      const save = await planDraftSave(ctx, actor, { schemaVersion: new PgNumber('1'), requestId: batchRequestUuid(e.batch, key, 'save'), proposalId: null, expectedDigest: null, conceptId: null, baseDigest: null, document: item.document }, now, newId);
      const acc = await planAccept(ctx, actor, { schemaVersion: new PgNumber('1'), requestId: batchRequestUuid(e.batch, key, 'accept'), proposalId: save.receipt.proposalId,
        revision: new PgNumber(String(save.receipt.revision)), digest: save.receipt.digest, reviewNotes: e.notes, attestation: e.att }, now);
      statements.push(...save.statements, ...acc.statements);
      receipts.push({ conceptKey: key, conceptId: acc.receipt.conceptId, proposalId: acc.receipt.proposalId, revision: acc.receipt.revision, draftDigest: save.receipt.digest,
        identityDigest: acc.receipt.identityDigest, label: txt(item.document?.label) });
    }
    statements.push(st(db, `INSERT INTO content_concept_batch_acceptances (batch_id, batch_sha256, request_id, request_fingerprint, accepted_by, accepted_at, review_notes, attestation, item_count, receipts)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, e.batch, e.sha, e.request, fp, actor, iso(now), e.notes, e.att, p.items.length, pgJsonbText(receipts)));
    await commit(db, statements);
    return asRpc({ batchId: e.batch, status: 'batch_accepted', items: receipts.length, receipts, learnerPublished: false });
  });
}

// ---- concept_subject_revision_batch_v1 -------------------------------------------------
async function currentIdentities(db, conceptIds) {
  const out = new Map();
  if (conceptIds.length) for (const r of await rows(db, 'SELECT concept_id, accepted_document, identity_digest, identity_revision FROM content_concept_current_identities WHERE concept_id IN (SELECT value FROM json_each(?))', JSON.stringify(conceptIds))) out.set(r.concept_id, r);
  return out;
}

export async function reviseConceptSubjects(db, { actor, input, now = new Date() }) {
  return serialised('concept_revision_conflict', async () => {
    await requireAdmin(db, actor);
    const p = asJsonb(input);
    const I = 'concept_revision_invalid';
    const e = checkBatchEnvelope(p, I, 1000);
    const fp = await fingerprint(p);
    const done = await first(db, 'SELECT * FROM content_concept_revision_batches WHERE batch_id = ?', e.batch);
    if (done) {
      if (done.request_fingerprint !== fp || done.accepted_by !== actor) fail('concept_revision_conflict');
      return asRpc(batchReplay(done));
    }
    const catalog = await loadCatalog(db);
    const current = await currentIdentities(db, p.items.map((i) => (isObj(i) ? txt(i.conceptId) : null)).filter((x) => x !== null));
    const seen = []; const receipts = []; const statements = [catalogUnchanged(db, catalog.version)];
    for (const item of p.items) {
      if (!isObj(item) || !keysAre(item, ['addSubjects', 'conceptId', 'previousIdentityDigest']) || jtype(item.addSubjects) !== 'array'
        || !between(item.addSubjects.length, 1, 19) || notMatch(txt(item.previousIdentityDigest), HEX64)) fail(I);
      const id = txt(item.conceptId);
      if (id !== null && seen.includes(id)) fail('concept_revision_duplicate');
      seen.push(id);
      const cur = id === null ? undefined : current.get(id);
      if (!cur) fail('concept_revision_not_found');
      if (catalog.byId.has(id)) fail('concept_revision_learner_visible');
      const prev = txt(item.previousIdentityDigest);
      if (prev !== null && cur.identity_digest !== prev) fail('concept_revision_stale');
      const add = item.addSubjects; const curDoc = doc(cur.accepted_document); const had = (curDoc.classification?.subjects ?? []).map(txt);
      if (add.some((x) => jtype(x) !== 'string') || new Set(add).size !== add.length || add.some((x) => had.includes(x))) fail(I);
      const subjects = [...curDoc.classification.subjects, ...add];
      const next = { ...curDoc, classification: { ...curDoc.classification, subjects } };
      try { facets(next.classification); } catch { fail(I); }
      const digest = await pgJsonbSha256(next);
      const revision = cur.identity_revision + 1;
      statements.push(st(db, `INSERT INTO content_concept_identity_revisions (concept_id, revision, previous_identity_digest, revised_document, revised_identity_digest, added_subjects, batch_id, accepted_by, accepted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, revision, cur.identity_digest, pgJsonbText(next), digest, pgJsonbText(add), e.batch, actor, iso(now)), ...nameStatements(db, id, next));
      receipts.push({ conceptId: id, revision, previousIdentityDigest: cur.identity_digest, identityDigest: digest, subjects });
    }
    statements.push(st(db, `INSERT INTO content_concept_revision_batches (batch_id, batch_sha256, request_id, request_fingerprint, accepted_by, accepted_at, review_notes, attestation, item_count, receipts)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, e.batch, e.sha, e.request, fp, actor, iso(now), e.notes, e.att, p.items.length, pgJsonbText(receipts)));
    await commit(db, statements);
    return asRpc({ batchId: e.batch, status: 'batch_accepted', items: receipts.length, receipts, learnerPublished: false });
  });
}

// ---- concept_identity_edit_v1 ----------------------------------------------------------
const EDIT_KEYS = ['aliases', 'changeReason', 'conceptId', 'label', 'previousIdentityDigest', 'requestId', 'schemaVersion'];
export async function editConceptIdentity(db, { actor, input, now = new Date() }) {
  return serialised('concept_edit_stale', async () => {
    await requireAdmin(db, actor);
    const I = 'concept_edit_invalid';
    const p = asJsonb(input);
    if (!isObj(p) || tooBig(p, 32768)) fail(I);
    const aliases = p.aliases;
    if (!keysAre(p, EDIT_KEYS) || !isOne(p.schemaVersion) || jtype(p.label) !== 'string' || jtype(aliases) !== 'array' || aliases.length > 50
      || aliases.some((a) => jtype(a) !== 'string' || !between(len(btrim(a)), 1, 240) || CNTRL.test(a))
      || aliases.length !== new Set(aliases.map(contentLibraryText)).size
      || notMatch(txt(p.previousIdentityDigest), HEX64) || notMatch(txt(p.conceptId), CONCEPT_ID)) fail(I);
    const request = pgUuid(txt(p.requestId), I);
    const id = txt(p.conceptId); const label = btrim(p.label); const reason = btrim(txt(p.changeReason));
    if (request === null || !between(len(label), 2, 240) || CNTRL.test(label) || !between(len(reason ?? ''), 10, 2000) || (reason !== null && CNTRL.test(reason))
      || aliases.some((a) => contentLibraryText(a) === contentLibraryText(label))) fail(I);
    const fp = await fingerprint(p);
    const doneRow = await first(db, 'SELECT * FROM content_concept_identity_revisions WHERE request_id = ?', request);
    if (doneRow) {
      if (doneRow.request_fingerprint !== fp || doneRow.accepted_by !== actor) fail('concept_edit_request_conflict');
      const d = doc(doneRow.revised_document);
      return asRpc({ conceptId: doneRow.concept_id, revision: doneRow.revision, previousIdentityDigest: doneRow.previous_identity_digest, identityDigest: doneRow.revised_identity_digest,
        label: txt(d.label), aliases: d.aliases === undefined ? null : d.aliases, learnerPublished: false, status: 'concept_identity_edited' });
    }
    const cur = id === null ? undefined : (await currentIdentities(db, [id])).get(id);
    if (!cur) fail('concept_edit_not_found');
    const ctx = { catalog: await loadCatalog(db) };
    if (ctx.catalog.byId.has(id)) fail('concept_edit_learner_visible');
    const prev = txt(p.previousIdentityDigest);
    if (prev !== null && cur.identity_digest !== prev) fail('concept_edit_stale');
    const curDoc = doc(cur.accepted_document);
    const next = { ...curDoc, label, aliases };
    if (same(next, curDoc)) fail('concept_edit_no_change');
    ctx.nameIndex = await loadNameIndex(db, [next]);
    if (nameConflict(ctx, id, next)) fail('concept_edit_identity_conflict');
    const digest = await pgJsonbSha256(next);
    const revision = cur.identity_revision + 1;
    await commit(db, [catalogUnchanged(db, ctx.catalog.version),
      st(db, `INSERT INTO content_concept_identity_revisions (concept_id, revision, previous_identity_digest, revised_document, revised_identity_digest, added_subjects, batch_id, accepted_by, accepted_at, change_kind, change_reason, request_id, request_fingerprint)
        VALUES (?, ?, ?, ?, ?, '[]', 'admin-edit', ?, ?, 'label-alias-edit', ?, ?, ?)`, id, revision, cur.identity_digest, pgJsonbText(next), digest, actor, iso(now), reason, request, fp),
      ...nameStatements(db, id, next)]);
    return asRpc({ conceptId: id, revision, previousIdentityDigest: cur.identity_digest, identityDigest: digest, label, aliases, learnerPublished: false, status: 'concept_identity_edited' });
  });
}

// ---- foundation_objective_revision_v1 --------------------------------------------------
const OBJECTIVE_KEYS = ['baseWordingSha256', 'changeReason', 'objectiveVersionId', 'requestId', 'schemaVersion', 'wording'];
const OBJECTIVE_ID = /^lo:[A-Za-z0-9:._-]{1,200}@[0-9]{1,4}$/;
export async function reviseObjectiveWording(db, { actor, input, now = new Date() }) {
  return serialised('objective_edit_stale', async () => {
    await requireAdmin(db, actor);
    const I = 'objective_edit_invalid';
    const p = asJsonb(input);
    if (!isObj(p) || tooBig(p, 8192)) fail(I);
    if (!keysAre(p, OBJECTIVE_KEYS) || !isOne(p.schemaVersion) || jtype(p.wording) !== 'string' || jtype(p.changeReason) !== 'string'
      || notMatch(txt(p.baseWordingSha256), HEX64) || notMatch(txt(p.objectiveVersionId), OBJECTIVE_ID)) fail(I);
    const request = pgUuid(txt(p.requestId), I);
    const id = txt(p.objectiveVersionId); const base = txt(p.baseWordingSha256);
    const wording = btrim(p.wording.replace(PG_WHITESPACE, ' ')); const reason = btrim(p.changeReason);
    if (request === null || !between(len(wording), 12, 500) || !between(len(reason), 10, 2000) || CNTRL.test(reason)) fail(I);
    // Table CHECK (wording !~ '[[:cntrl:]]'): Postgres raised the constraint name, which owner-api maps to 503.
    if (CNTRL.test(wording)) fail('foundation_objective_revisions_wording_check');
    const sha = await sha256Hex(wording);
    const fp = await fingerprint(p);
    const doneRow = await first(db, 'SELECT * FROM foundation_objective_revisions WHERE request_id = ?', request);
    if (doneRow) {
      if (doneRow.request_fingerprint !== fp || doneRow.edited_by !== actor) fail('objective_edit_request_conflict');
      return asRpc({ objectiveVersionId: doneRow.objective_version_id, revision: doneRow.revision, wording: doneRow.wording, wordingSha256: doneRow.wording_sha256, learnerPublished: false, status: 'objective_wording_edited' });
    }
    const cur = id === null ? null : await first(db, 'SELECT revision, wording_sha256 FROM foundation_objective_revisions WHERE objective_version_id = ? ORDER BY revision DESC LIMIT 1', id);
    if (cur && cur.wording_sha256 !== base) fail('objective_edit_stale');
    if (sha === base) fail('objective_edit_no_change');
    const revision = (cur?.revision ?? 0) + 1;
    await commit(db, [st(db, `INSERT INTO foundation_objective_revisions (objective_version_id, revision, base_wording_sha256, wording, wording_sha256, change_reason, edited_by, edited_at, request_id, request_fingerprint)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, revision, base, wording, sha, reason, actor, iso(now), request, fp)]);
    return asRpc({ objectiveVersionId: id, revision, wording, wordingSha256: sha, learnerPublished: false, status: 'objective_wording_edited' });
  });
}
