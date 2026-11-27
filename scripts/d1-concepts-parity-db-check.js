// Parity check (ADR-165): the owner-api concept functions on Postgres (the repo migrations,
// identical to production by md5) and their D1 ports give the same answers, error codes and
// stored rows for the same calls. Postgres runs first; its random proposal/concept IDs are fed
// to the D1 side in the same order. Timestamps are excluded (D1 stores milliseconds).
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-concepts-parity-db-check.js
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { catalogLoadStatements, runStatements } from '../src/adapters/d1-catalog.js';
import { pgJsonbText } from '../src/domain/pg-jsonb.js';
import { saveConceptDraft, acceptConceptDraft, inspectConceptDrafts, acceptConceptBatch, reviseConceptSubjects, editConceptIdentity, reviseObjectiveWording, ConceptError } from '../src/adapters/d1-concepts.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = new PGlite();
const actor = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const ATT = 'identity-and-classification-reviewed-not-medical-or-learner-release';
const NOTES = 'Owner reviewed identity and classification for this synthetic parity batch.';
const body = JSON.parse(await readFile(new URL('../data/content-draft.json', import.meta.url), 'utf8'));
const catalogConcept = body.concepts[0];
const metadata = { subjects: ['physiology'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] };

// ---- Postgres ----
await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;
 create function extensions.digest(bytea,text) returns bytea language sql immutable as $$select sha256($1)$$;
 create table content_admin_account(admin_user_id uuid);
 create function is_content_admin(uuid) returns boolean language sql stable as $$select exists(select 1 from public.content_admin_account where admin_user_id=$1)$$;
 create table study_catalog(id int primary key,version bigint,body jsonb,updated_at timestamptz default now());
 create table content_library_concept_metadata(concept_id text primary key,classification jsonb);
 grant usage on schema public,extensions to service_role,anon,authenticated;grant select on all tables in schema public to service_role;
 grant update on public.study_catalog to service_role;grant insert,update on public.content_library_concept_metadata to service_role;`);
await pg.query('insert into content_admin_account values($1)', [actor]);
await pg.query('insert into study_catalog values(1,7,$1)', [body]);
await pg.query('insert into content_library_concept_metadata values($1,$2)', [catalogConcept.conceptId, metadata]);
const files = await readdir(new URL('../supabase/migrations/', import.meta.url));
const lib = await readFile(new URL('../supabase/migrations/20261003224909_canonical_content_library.sql', import.meta.url), 'utf8');
for (const name of ['content_library_fields', 'content_library_strings', 'content_library_facets', 'content_library_text']) {
  await pg.exec(lib.match(new RegExp(`create (?:or replace )?function public\\.${name}\\([\\s\\S]*?as (\\$[a-z_]*\\$)[\\s\\S]*?\\1;`, 'i'))[0]);
}
for (const suffix of ['_admin_concept_drafts.sql', '_admin_concept_acceptance.sql', '_admin_concept_batch_acceptance.sql', '_admin_concept_subject_revisions.sql', '_concept_identity_name_index.sql', '_admin_identity_and_objective_edits.sql']) {
  await pg.exec(await readFile(new URL(`../supabase/migrations/${files.find((x) => x.endsWith(suffix))}`, import.meta.url), 'utf8'));
}

// ---- D1 ----
const d1 = createD1({ guards: false });
await runStatements(d1, catalogLoadStatements(body, { version: 7, updatedAt: '2026-11-27T00:00:00.000Z' }));
d1.applyGuards();
d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(actor);
d1.raw.prepare('INSERT INTO content_library_concept_metadata (concept_id, classification) VALUES (?, ?)').run(catalogConcept.conceptId, pgJsonbText(metadata));

// ---- driver ----
let clock = Date.parse('2026-11-27T06:00:00.000Z');
const ids = []; const seenProposals = new Set();
// When Postgres failed after drawing IDs (rolled back), D1 may draw too; a random ID is then harmless,
// and any mismatch on a success shows up in the result comparison.
const newId = () => (ids.length ? ids.shift() : crypto.randomUUID());
const strip = (v) => JSON.parse(JSON.stringify(v, (k, x) => (k === 'recordedAt' || k === 'acceptedAt' ? undefined : x)));
const stamps = (v) => JSON.stringify(v).match(/"(recordedAt|acceptedAt)"/g)?.length ?? 0;
const SQL = {
  save: 'select public.concept_draft_save_v1($1,$2) r', accept: 'select public.concept_draft_accept_v1($1,$2) r', batch: 'select public.concept_batch_accept_v1($1,$2) r',
  subjects: 'select public.concept_subject_revision_batch_v1($1,$2) r', edit: 'select public.concept_identity_edit_v1($1,$2) r', objective: 'select public.foundation_objective_revision_v1($1,$2) r',
};
const D1FN = { save: saveConceptDraft, accept: acceptConceptDraft, batch: acceptConceptBatch, subjects: reviseConceptSubjects, edit: editConceptIdentity, objective: reviseObjectiveWording };
let checks = 0;
async function both(kind, input, { who = actor, label = kind } = {}) {
  let pgOut; let pgErr;
  await pg.exec('set role service_role');
  try { pgOut = (await pg.query(SQL[kind], [who, input])).rows[0].r; } catch (e) { pgErr = e.message; }
  await pg.exec('reset role');
  if (pgOut && kind === 'save' && !seenProposals.has(pgOut.proposalId)) { seenProposals.add(pgOut.proposalId); ids.push(pgOut.proposalId, ...(input.conceptId === null ? [pgOut.conceptId.slice(2)] : [])); }
  if (pgOut && kind === 'batch' && !pgOut.acceptedAt) for (const r of pgOut.receipts) { seenProposals.add(r.proposalId); ids.push(r.proposalId, r.conceptId.slice(2)); }
  if (pgErr) ids.length = 0;
  let d1Out; let d1Err;
  clock += 1000;
  try { d1Out = await D1FN[kind](d1, { actor: who, input, now: new Date(clock), newId }); } catch (e) { if (!(e instanceof ConceptError)) throw e; d1Err = e.code; }
  assert.equal(d1Err, pgErr, `${label}: error`);
  if (!pgErr) {
    assert.equal(JSON.stringify(strip(d1Out)), JSON.stringify(strip(pgOut)), `${label}: result (values and key order)`);
    assert.equal(stamps(d1Out), stamps(pgOut), `${label}: timestamp fields`);
  }
  checks += 1;
  return pgOut ?? pgErr;
}
async function inspect(args, label) {
  await pg.exec('set role service_role');
  let pgOut; let pgErr;
  try { pgOut = (await pg.query('select public.concept_draft_inspect_v1($1,$2,$3,$4) r', [actor, args.proposalId ?? null, args.revision ?? null, args.offset ?? 0])).rows[0].r; } catch (e) { pgErr = e.message; }
  await pg.exec('reset role');
  let d1Out; let d1Err;
  try { d1Out = await inspectConceptDrafts(d1, { actor, proposalId: args.proposalId ?? null, revision: args.revision ?? null, offset: args.offset ?? 0 }); } catch (e) { if (!(e instanceof ConceptError)) throw e; d1Err = e.code; }
  assert.equal(d1Err, pgErr, `${label}: error`);
  if (!pgErr) assert.equal(JSON.stringify(strip(d1Out)), JSON.stringify(strip(pgOut)), `${label}: result`);
  checks += 1;
  return pgOut;
}

const docOf = (label, aliases = [], extra = {}) => ({ label, aliases, classification: { subjects: ['physiology'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source locator', changeReason: 'Synthetic parity check', ...extra });
const draft = (o) => ({ schemaVersion: 1, requestId: crypto.randomUUID(), proposalId: null, expectedDigest: null, conceptId: null, baseDigest: null, ...o });
const acceptOf = (saved, o = {}) => ({ schemaVersion: 1, requestId: crypto.randomUUID(), proposalId: saved.proposalId, revision: saved.revision, digest: saved.digest, reviewNotes: NOTES, attestation: ATT, ...o });

// Drafts.
const list0 = await inspect({}, 'list before drafts');
const target = list0.concepts.find((c) => c.conceptId === catalogConcept.conceptId);
const a1in = draft({ document: docOf('Alpha parity concept', ['Alpha alias']) });
const a1 = await both('save', a1in, { label: 'create draft' });
await both('save', a1in, { label: 'replay draft' });
await both('save', { ...a1in, document: docOf('Changed') }, { label: 'draft request conflict' });
await both('save', a1in, { who: other, label: 'draft by non-admin' });
const a2 = await both('save', draft({ proposalId: a1.proposalId, expectedDigest: a1.digest, conceptId: a1.conceptId, document: docOf('Alpha parity concept', ['Alpha alias', 'Second alias']) }), { label: 'draft revision 2' });
await both('save', draft({ proposalId: a1.proposalId, expectedDigest: a1.digest, conceptId: a1.conceptId, document: docOf('X') }), { label: 'stale draft' });
await both('save', draft({ proposalId: crypto.randomUUID(), expectedDigest: 'b'.repeat(64), conceptId: 'C-x', document: docOf('X') }), { label: 'draft not found' });
const rv = await both('save', draft({ conceptId: catalogConcept.conceptId, baseDigest: target.digest, document: docOf('Revised catalogue label') }), { label: 'revise catalogue concept' });
await both('save', draft({ conceptId: catalogConcept.conceptId, baseDigest: 'c'.repeat(64), document: docOf('Revised') }), { label: 'revise with wrong base' });
await both('save', draft({ conceptId: catalogConcept.conceptId, document: docOf('Y') }), { label: 'concept without base' });
await both('save', draft({ document: docOf(' ') }), { label: 'blank label' });
await both('save', draft({ document: docOf('Dup', ['A', 'A']) }), { label: 'duplicate alias' });
await both('save', draft({ document: { ...docOf('Bad subject'), classification: { ...docOf('x').classification, subjects: ['not-a-subject'] } } }), { label: 'unknown subject' });
await both('save', draft({ document: docOf('Trailing \u00a0nbsp ') }), { label: 'label with NBSP' });
await inspect({ proposalId: a1.proposalId }, 'inspect latest');
await inspect({ proposalId: a1.proposalId, revision: 1 }, 'inspect revision 1');
const nm = await both('save', draft({ document: docOf(`  ${catalogConcept.label.toUpperCase()}  `) }), { label: 'draft named like catalogue' });
await inspect({ proposalId: nm.proposalId }, 'inspect name matches');
await inspect({ proposalId: crypto.randomUUID() }, 'inspect missing');

// Acceptance.
const acc = acceptOf(a2);
await both('accept', acceptOf(a2, { revision: 1, digest: a1.digest }), { label: 'accept stale revision' });
await both('accept', acc, { label: 'accept' });
await both('accept', acc, { label: 'accept replay' });
await both('accept', { ...acc, reviewNotes: `${NOTES} changed` }, { label: 'accept request conflict' });
await both('accept', acceptOf(a2), { label: 'already accepted' });
await both('accept', acceptOf(rv), { label: 'revise needs release' });
await both('accept', acceptOf(nm), { label: 'catalogue name conflict' });
const clash = await both('save', draft({ document: docOf('Fresh parity label', ['ALPHA   alias']) }), { label: 'draft with taken alias' });
await both('accept', acceptOf(clash), { label: 'accepted alias conflict' });
await both('save', draft({ proposalId: a2.proposalId, expectedDigest: a2.digest, conceptId: a2.conceptId, document: docOf('After acceptance') }), { label: 'draft after acceptance' });
await both('accept', acceptOf(a2, { proposalId: crypto.randomUUID() }), { label: 'accept not found' });
await both('accept', acceptOf(a2, { reviewNotes: 'too short' }), { label: 'accept invalid notes' });

// Batch acceptance.
const key = (i) => `nmc-concept:${i.toString(16).padStart(16, '0')}`;
const batchOf = (batchId, items, o = {}) => ({ schemaVersion: 1, requestId: crypto.randomUUID(), batchId, batchSha256: 'a'.repeat(64), reviewNotes: NOTES, attestation: ATT, items, ...o });
await both('batch', batchOf('parity-fail', [{ conceptKey: key(1), document: docOf('Beta parity') }, { conceptKey: key(2), document: docOf('Gamma parity', ['beta PARITY']) }]), { label: 'batch conflicting within itself' });
await both('batch', batchOf('parity-dup', [{ conceptKey: key(1), document: docOf('Beta parity') }, { conceptKey: key(1), document: docOf('Delta parity') }]), { label: 'batch duplicate key' });
await both('batch', batchOf('parity-bad', [{ conceptKey: 'bad', document: docOf('Beta parity') }]), { label: 'batch bad key' });
const good = batchOf('parity-good', [1, 2, 3].map((i) => ({ conceptKey: key(i), document: docOf(`Batch parity ${i}`, [`Batch alias ${i}`]) })));
const batch = await both('batch', good, { label: 'batch accept' });
await both('batch', good, { label: 'batch replay' });
await both('batch', { ...good, reviewNotes: `${NOTES} changed` }, { label: 'batch conflict' });

// Subject revisions.
const [b1, b2] = batch.receipts;
const rev = { schemaVersion: 1, requestId: crypto.randomUUID(), batchId: 'parity-subjects', batchSha256: 'd'.repeat(64), reviewNotes: NOTES, attestation: ATT,
  items: [{ conceptId: b1.conceptId, previousIdentityDigest: b1.identityDigest, addSubjects: ['pathology'] }, { conceptId: b2.conceptId, previousIdentityDigest: b2.identityDigest, addSubjects: ['pharmacology', 'medicine'] }] };
await both('subjects', { ...rev, batchId: 'parity-stale', items: [{ ...rev.items[0], previousIdentityDigest: 'e'.repeat(64) }] }, { label: 'subjects stale' });
await both('subjects', { ...rev, batchId: 'parity-dup', items: [rev.items[0], rev.items[0]] }, { label: 'subjects duplicate' });
await both('subjects', { ...rev, batchId: 'parity-missing', items: [{ ...rev.items[0], conceptId: 'C-00000000000000000000000000000000' }] }, { label: 'subjects missing concept' });
await both('subjects', { ...rev, batchId: 'parity-have', items: [{ ...rev.items[0], addSubjects: ['physiology'] }] }, { label: 'subjects already present' });
const subj = await both('subjects', rev, { label: 'subjects batch' });
await both('subjects', rev, { label: 'subjects replay' });

// Identity edits.
const s1 = subj.receipts[0];
const edit = { schemaVersion: 1, requestId: crypto.randomUUID(), conceptId: s1.conceptId, previousIdentityDigest: s1.identityDigest, label: '  Renamed parity concept ', aliases: ['New alias'], changeReason: 'Synthetic parity rename' };
await both('edit', { ...edit, previousIdentityDigest: 'f'.repeat(64) }, { label: 'edit stale' });
await both('edit', { ...edit, label: 'Batch parity 2' }, { label: 'edit takes another label' });
await both('edit', { ...edit, conceptId: 'C-00000000000000000000000000000000' }, { label: 'edit missing concept' });
await both('edit', { ...edit, aliases: ['renamed  PARITY concept'] }, { label: 'edit alias equals label' });
const e1 = await both('edit', edit, { label: 'edit' });
await both('edit', edit, { label: 'edit replay' });
await both('edit', { ...edit, changeReason: 'Synthetic parity rename, changed' }, { label: 'edit request conflict' });
await both('edit', { ...edit, requestId: crypto.randomUUID(), previousIdentityDigest: e1.identityDigest, label: 'Renamed parity concept' }, { label: 'edit no change' });
await both('edit', { ...edit, requestId: crypto.randomUUID(), previousIdentityDigest: e1.identityDigest, label: 'Batch parity 1', aliases: [] }, { label: 'edit back to freed name' });

// Objective wording. PGlite runs in C.UTF-8, where NBSP is not \s; production (en_US.UTF-8) treats it
// as a space, as the port does (measured 2026-11-27, pinned in tests/d1-concepts.test.js). Only characters
// both locales agree on are used here.
const base0 = 'a'.repeat(64);
const obj = { schemaVersion: 1, requestId: crypto.randomUUID(), objectiveVersionId: 'lo:parity:objective@1', baseWordingSha256: base0, wording: ' Describe the\u3000synthetic   parity\tobjective ', changeReason: 'Synthetic wording check' };
const o1 = await both('objective', obj, { label: 'objective first edit (U+3000, tab, runs of spaces)' });
await both('objective', obj, { label: 'objective replay' });
await both('objective', { ...obj, changeReason: 'Synthetic wording check, changed' }, { label: 'objective conflict' });
await both('objective', { ...obj, requestId: crypto.randomUUID() }, { label: 'objective stale base' });
await both('objective', { ...obj, requestId: crypto.randomUUID(), baseWordingSha256: o1.wordingSha256 }, { label: 'objective no change' });
await both('objective', { ...obj, requestId: crypto.randomUUID(), baseWordingSha256: o1.wordingSha256, wording: 'Explain the synthetic parity objective' }, { label: 'objective second edit' });
await both('objective', { ...obj, requestId: crypto.randomUUID(), wording: 'too short' }, { label: 'objective too short' });

// Listing after everything, then stored rows.
await inspect({}, 'list after drafts');
await inspect({ offset: 2 }, 'list with offset');
const TABLES = {
  content_concept_draft_versions: ['proposal_id', 'revision', 'concept_id', 'operation', 'base_digest', 'previous_digest', 'document', 'digest', 'submitted_by', 'request_id', 'request_fingerprint'],
  content_concept_acceptances: ['proposal_id', 'revision', 'concept_id', 'draft_digest', 'previous_canonical_digest', 'accepted_document', 'accepted_identity_digest', 'catalog_version_at_acceptance', 'accepted_by', 'request_id', 'request_fingerprint', 'review_notes', 'attestation'],
  content_concept_batch_acceptances: ['batch_id', 'batch_sha256', 'request_id', 'request_fingerprint', 'accepted_by', 'review_notes', 'attestation', 'item_count', 'receipts'],
  content_concept_identity_revisions: ['concept_id', 'revision', 'previous_identity_digest', 'revised_document', 'revised_identity_digest', 'added_subjects', 'batch_id', 'accepted_by', 'change_kind', 'change_reason', 'request_id', 'request_fingerprint'],
  content_concept_revision_batches: ['batch_id', 'batch_sha256', 'request_id', 'request_fingerprint', 'accepted_by', 'review_notes', 'attestation', 'item_count', 'receipts'],
  content_concept_identity_names: ['concept_id', 'name_norm'],
  foundation_objective_revisions: ['objective_version_id', 'revision', 'base_wording_sha256', 'wording', 'wording_sha256', 'change_reason', 'edited_by', 'request_id', 'request_fingerprint'],
};
const JSONB = new Set(['document', 'accepted_document', 'receipts', 'revised_document', 'added_subjects']);
let rowCount = 0;
for (const [table, cols] of Object.entries(TABLES)) {
  const order = cols.slice(0, 2).join(', ');
  const pgRows = (await pg.query(`select ${cols.map((c) => (JSONB.has(c) ? `${c}::text as ${c}` : `${c}::text as ${c}`)).join(', ')} from public.${table} order by ${cols.slice(0, 2).map((c) => `${c}::text collate "C"`).join(', ')}`)).rows;
  const d1Rows = d1.raw.prepare(`SELECT ${cols.map((c) => `CAST(${c} AS TEXT) AS ${c}`).join(', ')} FROM ${table} ORDER BY ${order}`).all().map((r) => ({ ...r }));
  assert.equal(d1Rows.length, pgRows.length, `${table}: row count`);
  assert.deepEqual(d1Rows, pgRows.map((r) => ({ ...r })), `${table}: stored rows`);
  rowCount += pgRows.length;
}
console.log(`D1 concept parity passed: ${checks} calls (results, error codes, key order) and ${rowCount} stored rows across ${Object.keys(TABLES).length} tables equal Postgres.`);
