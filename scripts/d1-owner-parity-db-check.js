// Parity check (ADR-166): owner functions on Postgres (exact function text from the repo
// migrations, md5-identical to production) and their D1 ports give the same answers, error
// codes and stored rows. Covers syllabus checklist drafts and preflight, the content-coverage
// snapshot, feature flags and infrastructure alerts/snapshots. Tables the extracted functions
// read are created with the production column names; seeded rows are identical on both sides.
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-owner-parity-db-check.js
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { catalogLoadStatements, runStatements } from '../src/adapters/d1-catalog.js';
import { pgJsonbText } from '../src/domain/pg-jsonb.js';
import { acceptConceptBatch, editConceptIdentity } from '../src/adapters/d1-concepts.js';
import { OwnerDataError, saveSyllabusBaseline, inspectSyllabusBaselines, syllabusReviewPreflight, coverageSnapshot, featureFlags, setFeatureFlag, infrastructureAlerts, infrastructureSnapshots } from '../src/adapters/d1-owner.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = new PGlite();
const actor = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const ATT = 'identity-and-classification-reviewed-not-medical-or-learner-release';
const NOTES = 'Owner reviewed identity and classification for this synthetic parity batch.';
const REGISTRY = 'preparation-curriculum@parity';
const body = JSON.parse(await readFile(new URL('../data/content-draft.json', import.meta.url), 'utf8'));
const catalogConcept = body.concepts[0];
const question = body.questions[0];
const migrations = new URL('../supabase/migrations/', import.meta.url);
const files = await readdir(migrations);
const fileText = async (suffix) => readFile(new URL(files.find((x) => x.endsWith(suffix)), migrations), 'utf8');
const fn = (text, name) => text.match(new RegExp(`create (?:or replace )?function public\\.${name}\\([\\s\\S]*?as (\\$[a-z_]*\\$)[\\s\\S]*?\\1;`, 'i'))[0];

// ---- Postgres ----
await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema extensions;
 create function extensions.digest(bytea,text) returns bytea language sql immutable as $$select sha256($1)$$;
 create table content_admin_account(singleton boolean not null default true, admin_user_id uuid);
 create function is_content_admin(uuid) returns boolean language sql stable as $$select exists(select 1 from public.content_admin_account where admin_user_id=$1)$$;
 create table study_catalog(id int primary key,version bigint,body jsonb,updated_at timestamptz default now());
 create table content_library_concept_metadata(concept_id text primary key,classification jsonb);
 create table content_library_question_metadata(question_id text primary key, origins jsonb, concept_links jsonb, concept_links_version_id text, classification jsonb);
 create table neural_canonical_note_versions(id uuid primary key, concept_id text, status text);
 create table content_library_note_question_links(note_version_id uuid, question_id text, relation text);
 create table content_library_imports(import_id uuid primary key, status text, manifest jsonb);
 create table owner_feature_flags(feature_key text primary key, audience text not null, description text not null, mapped_surface text not null, updated_at timestamptz not null default now(), updated_by uuid);
 create table owner_feature_flag_audit_events(id uuid primary key default gen_random_uuid(), request_id uuid not null unique, admin_user_id uuid not null, feature_key text not null, before_audience text not null, after_audience text not null, reason text not null, created_at timestamptz not null default now());
 create table owner_infrastructure_alerts(id uuid primary key, provider text, state text, severity text, status text, evidence jsonb, first_seen_at timestamptz, last_seen_at timestamptz, resolved_at timestamptz);
 create table owner_infrastructure_snapshots(provider text primary key, status text, source text, observed_at timestamptz, metrics jsonb);
 grant usage on schema public,extensions to service_role,anon,authenticated;grant select on all tables in schema public to service_role;
 grant update on public.study_catalog to service_role;grant insert,update on public.content_library_concept_metadata to service_role;`);
await pg.query('insert into content_admin_account(admin_user_id) values($1)', [actor]);
await pg.query('insert into study_catalog values(1,7,$1)', [body]);
const lib = await fileText('_canonical_content_library.sql');
for (const name of ['content_library_fields', 'content_library_strings', 'content_library_facets', 'content_library_text']) await pg.exec(fn(lib, name));
for (const suffix of ['_admin_concept_drafts.sql', '_admin_concept_acceptance.sql', '_admin_concept_batch_acceptance.sql', '_admin_concept_subject_revisions.sql', '_concept_identity_name_index.sql',
  '_admin_identity_and_objective_edits.sql', '_admin_syllabus_baseline_drafts.sql', '_admin_syllabus_review_preflight.sql', '_syllabus_current_concept_identities.sql', '_admin_content_coverage_snapshots.sql']) await pg.exec(await fileText(suffix));
const v3 = await fileText('_owner_operations_v3.sql'); const v2 = await fileText('_owner_operations_v2.sql');
for (const [text, name] of [[v3, 'owner_feature_flags_v1'], [v3, 'owner_admin_set_feature_flag_v1'], [v3, 'owner_infrastructure_alerts_v1'], [v2, 'owner_infrastructure_snapshots_v1']]) await pg.exec(fn(text, name));

// ---- D1 ----
const snapshot = JSON.parse(await readFile(new URL('../ops/d1-content/postgres-schema-snapshot.json', import.meta.url), 'utf8'));
const d1 = createD1({ guards: false });
await runStatements(d1, catalogLoadStatements(body, { version: 7, updatedAt: '2026-11-27T00:00:00.000Z' }));
d1.applyGuards();
d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(actor);
// Seeds a D1 row: given values, placeholders for the other NOT NULL columns (constraints off for the seed only).
function seed(table, values) {
  const cols = snapshot.tables.find((t) => t.t === table).cols;
  const fill = (c) => (/^(integer|bigint|smallint)$/.test(c.ty) ? 1 : c.ty === 'boolean' ? 1 : /jsonb|\[\]/.test(c.ty) ? '[]' : c.ty === 'timestamp with time zone' ? '2026-01-01T00:00:00.000Z' : 'x');
  const use = cols.filter((c) => c.n in values || (c.nn && c.d == null));
  d1.raw.exec('PRAGMA ignore_check_constraints = ON;');
  try { d1.raw.prepare(`INSERT INTO ${table} (${use.map((c) => c.n).join(', ')}) VALUES (${use.map(() => '?').join(', ')})`).run(...use.map((c) => (c.n in values ? values[c.n] : fill(c)))); }
  finally { d1.raw.exec('PRAGMA ignore_check_constraints = OFF;'); }
}
async function both(table, pgValues, d1Values = pgValues) {
  const keys = Object.keys(pgValues);
  await pg.query(`insert into ${table}(${keys.join(',')}) values(${keys.map((_, i) => `$${i + 1}`).join(',')})`, keys.map((k) => pgValues[k]));
  seed(table, Object.fromEntries(Object.entries(d1Values).map(([k, v]) => [k, v !== null && typeof v === 'object' ? pgJsonbText(v) : v])));
}

// ---- driver ----
let checks = 0; let clock = Date.parse('2026-11-27T08:00:00.000Z');
const ids = [];
const newId = () => (ids.length ? ids.shift() : crypto.randomUUID());
const VOLATILE = new Set(['recordedAt', 'acceptedAt', 'createdAt', 'updatedAt', 'asOf', 'expiresAt', 'snapshotId', 'eventId']);
const strip = (v) => JSON.parse(JSON.stringify(v, (k, x) => (VOLATILE.has(k) ? undefined : x)));
async function run(label, pgSql, pgArgs, d1Call, { feed } = {}) {
  let pgOut; let pgErr;
  await pg.exec('set role service_role');
  try { pgOut = (await pg.query(pgSql, pgArgs)).rows[0].r; } catch (e) { pgErr = e.message; }
  await pg.exec('reset role');
  if (pgOut && feed) ids.push(...feed(pgOut));
  if (pgErr) ids.length = 0;
  let d1Out; let d1Err; clock += 1000;
  try { d1Out = await d1Call(new Date(clock)); } catch (e) { if (!(e instanceof OwnerDataError) && !e.code) throw e; d1Err = e.code; }
  assert.equal(d1Err, pgErr, `${label}: error`);
  if (!pgErr) assert.equal(JSON.stringify(strip(d1Out)), JSON.stringify(strip(pgOut)), `${label}: result (values and key order)`);
  checks += 1;
  return pgOut;
}

// A private accepted identity (via the batch path, already checked in the concept parity check).
await pg.exec('set role service_role');
const acceptIn = { schemaVersion: 1, requestId: crypto.randomUUID(), batchId: 'owner-parity', batchSha256: 'a'.repeat(64), reviewNotes: NOTES, attestation: ATT,
  items: [{ conceptKey: 'nmc-concept:00000000000000a1', document: { label: 'Private parity concept', aliases: [], classification: { subjects: ['physiology'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic', changeReason: 'Synthetic' } }] };
const accepted = (await pg.query('select public.concept_batch_accept_v1($1,$2) r', [actor, acceptIn])).rows[0].r;
await pg.exec('reset role');
ids.push(accepted.receipts[0].proposalId, accepted.receipts[0].conceptId.slice(2));
await acceptConceptBatch(d1, { actor, input: acceptIn, now: new Date(clock), newId });
const privateId = accepted.receipts[0].conceptId;

// Syllabus checklist drafts.
const sdoc = (o = {}) => ({ label: 'Parity syllabus', pathwayVersionId: 'pathway:parity@1', sourceKind: 'official', scopeDeclaration: 'partial', sourceLocator: 'https://example.org/syllabus', sourceVersion: '2026',
  changeReason: 'Synthetic parity draft', conceptIds: [catalogConcept.conceptId, privateId], ...o });
const sIn = (o = {}) => ({ schemaVersion: 1, requestId: crypto.randomUUID(), baselineId: null, expectedDigest: null, document: sdoc(), ...o });
const SAVE = 'select public.syllabus_baseline_draft_save_v1($1,$2,$3) r';
const save = (label, input, who = actor, reg = REGISTRY) => run(label, SAVE, [who, reg, input], (now) => saveSyllabusBaseline(d1, { actor: who, registryVersion: reg, input, now, newId }), { feed: (o) => (input.baselineId === null && o.revision === 1 ? [o.baselineId] : []) });
const first = sIn();
const s1 = await save('syllabus create', first);
ids.length = 0;
await save('syllabus replay', first);
await save('syllabus request conflict', { ...first, document: sdoc({ label: 'Changed' }) });
await save('syllabus registry conflict', first, actor, 'other@1');
await save('syllabus non-admin', sIn(), other);
await save('syllabus unknown concept', sIn({ document: sdoc({ conceptIds: ['C-00000000000000000000000000000000'] }) }));
await save('syllabus duplicate concept', sIn({ document: sdoc({ conceptIds: [privateId, privateId] }) }));
await save('syllabus bad scope', sIn({ document: sdoc({ scopeDeclaration: 'everything' }) }));
await save('syllabus short locator', sIn({ document: sdoc({ sourceLocator: 'short' }) }));
await save('syllabus stale', sIn({ baselineId: s1.baselineId, expectedDigest: 'b'.repeat(64) }));
await save('syllabus missing baseline', sIn({ baselineId: crypto.randomUUID(), expectedDigest: 'b'.repeat(64) }));
await save('syllabus pathway change is stale', sIn({ baselineId: s1.baselineId, expectedDigest: s1.digest, document: sdoc({ pathwayVersionId: 'pathway:other@1' }) }));
const s2 = await save('syllabus revision 2', sIn({ baselineId: s1.baselineId, expectedDigest: s1.digest, document: sdoc({ conceptIds: [privateId], label: 'Parity syllabus v2' }) }));
const s3 = await save('syllabus second baseline', sIn({ document: sdoc({ label: 'Another syllabus', conceptIds: [catalogConcept.conceptId] }) }));
void s2; void s3;
const INSPECT = 'select public.syllabus_baseline_draft_inspect_v1($1,$2,$3,$4) r';
const inspect = (label, a) => run(label, INSPECT, [actor, a.baselineId ?? null, a.revision ?? null, a.offset ?? 0], () => inspectSyllabusBaselines(d1, { actor, baselineId: a.baselineId ?? null, revision: a.revision ?? null, offset: a.offset ?? 0 }));
await inspect('syllabus list', {});
await inspect('syllabus list offset', { offset: 1 });
await inspect('syllabus detail', { baselineId: s1.baselineId });
await inspect('syllabus revision 1', { baselineId: s1.baselineId, revision: 1 });
await inspect('syllabus missing', { baselineId: crypto.randomUUID() });
await inspect('syllabus revision without id', { revision: 1 });
const PRE = 'select public.syllabus_baseline_review_preflight_v1($1,$2,$3) r';
const pre = (label, id, rev) => run(label, PRE, [actor, id, rev], () => syllabusReviewPreflight(d1, { actor, baselineId: id, revision: rev }));
await pre('preflight revision 1', s1.baselineId, 1);
await pre('preflight latest', s1.baselineId, 2);
await pre('preflight missing', s1.baselineId, 3);
// After the private identity changes, the pinned binding no longer matches.
await pg.exec('set role service_role');
const editIn = { schemaVersion: 1, requestId: crypto.randomUUID(), conceptId: privateId, previousIdentityDigest: accepted.receipts[0].identityDigest, label: 'Private parity renamed', aliases: [], changeReason: 'Synthetic parity rename' };
await pg.query('select public.concept_identity_edit_v1($1,$2) r', [actor, editIn]);
await pg.exec('reset role');
await editConceptIdentity(d1, { actor, input: editIn, now: new Date(clock) });
await pre('preflight after identity edit', s1.baselineId, 2);

// Content-coverage snapshot.
const noteA = '33333333-3333-4333-8333-333333333333'; const noteB = '44444444-4444-4444-8444-444444444444';
await both('content_library_concept_metadata', { concept_id: catalogConcept.conceptId, classification: { subjects: ['physiology'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] } });
await both('content_library_question_metadata', { question_id: question.questionId, origins: [{ kind: 'pyq', examId: 'neet-pg', year: 2021, session: 'march' }, { kind: 'platform', platformId: 'parity-bank' }],
  concept_links: [{ conceptId: catalogConcept.conceptId, role: 'primary' }, { conceptId: 'extra:concept', role: 'supporting' }, { conceptId: 'no-role' }], concept_links_version_id: question.questionVersionId,
  classification: { subjects: ['physiology'], systems: [], organs: [], domains: [], tasks: [] } });
await both('neural_canonical_note_versions', { id: noteA, concept_id: catalogConcept.conceptId, status: 'published' });
await both('neural_canonical_note_versions', { id: noteB, concept_id: 'other', status: 'draft' });
await both('content_library_note_question_links', { note_version_id: noteA, question_id: question.questionId, relation: 'explains' });
await both('content_library_imports', { import_id: '55555555-5555-4555-8555-555555555555', status: 'draft',
  manifest: { questions: [{ questionId: 'imp:1', conceptLinks: [{ conceptId: 'zeta' }, { conceptId: 'Alpha' }, { conceptId: 'zeta' }, { conceptId: 'beta' }] }, { questionId: 'imp:2' }] } });
await both('content_library_imports', { import_id: '66666666-6666-4666-8666-666666666666', status: 'published', manifest: { questions: [{ questionId: 'imp:3', conceptLinks: [] }] } });
const COV = 'select public.owner_content_coverage_snapshot_v1($1,$2,$3) r';
const pgCov = await run('coverage snapshot', COV, [actor, null, REGISTRY], (now) => coverageSnapshot(d1, { actor, registryVersion: REGISTRY, now }));
await run('coverage without registry', COV, [actor, null, null], (now) => coverageSnapshot(d1, { actor, registryVersion: null, now }));
await run('coverage unknown snapshot', COV, [actor, crypto.randomUUID(), REGISTRY], (now) => coverageSnapshot(d1, { actor, snapshotId: crypto.randomUUID(), registryVersion: REGISTRY, now }));
await run('coverage non-admin', COV, [other, null, REGISTRY], (now) => coverageSnapshot(d1, { actor: other, registryVersion: REGISTRY, now }));
// Each side reads back its own stored snapshot unchanged (IDs and times differ between sides).
await pg.exec('set role service_role');
const pgAgain = (await pg.query(COV, [actor, pgCov.snapshotId, REGISTRY])).rows[0].r;
await pg.exec('reset role');
assert.equal(JSON.stringify(pgAgain), JSON.stringify(pgCov));
const d1Cov = await coverageSnapshot(d1, { actor, registryVersion: REGISTRY, now: new Date(clock) });
assert.equal(JSON.stringify(await coverageSnapshot(d1, { actor, snapshotId: d1Cov.snapshotId, registryVersion: REGISTRY, now: new Date(clock + 1000) })), JSON.stringify(d1Cov), 'D1 snapshot read-back');
await assert.rejects(coverageSnapshot(d1, { actor, snapshotId: d1Cov.snapshotId, registryVersion: REGISTRY, now: new Date(clock + 301000) }), (e) => e.code === 'coverage_snapshot_expired');
checks += 2;

// Feature flags. Keys are lowercase (table CHECK), where PGlite's C collation and production agree.
for (const f of [['study_now', 'all', 'Study Now recommendations', 'study'], ['exam_mode', 'beta', 'Exam simulation', 'exam'], ['case_check', 'off', 'Case check', 'misc']]) {
  const at = '2026-11-20T10:00:00.120Z';
  await both('owner_feature_flags', { feature_key: f[0], audience: f[1], description: f[2], mapped_surface: f[3], updated_at: at });
}
const FLAGS = 'select public.owner_feature_flags_v1() r';
await run('flags list', FLAGS, [], () => featureFlags(d1));
const SET = 'select public.owner_admin_set_feature_flag_v1($1,$2,$3,$4,$5) r';
const set = (label, a, who = actor) => run(label, SET, [who, a.feature, a.audience, a.reason, a.requestId], (now) => setFeatureFlag(d1, { actor: who, ...a, now, newId }), { feed: (o) => (o.idempotent ? [] : [o.eventId]) });
const flagReq = { feature: 'exam_mode', audience: 'all', reason: '  Opening exam mode to all learners  ', requestId: crypto.randomUUID() };
await set('flag set', flagReq);
await set('flag replay', flagReq);
await set('flag replay ignores new values', { ...flagReq, audience: 'off' });
await set('flag missing', { ...flagReq, feature: 'nope_flag', requestId: crypto.randomUUID() });
await set('flag bad audience', { ...flagReq, audience: 'some', requestId: crypto.randomUUID() });
await set('flag short reason', { ...flagReq, reason: ' too short ', requestId: crypto.randomUUID() });
await set('flag non-admin', { ...flagReq, requestId: crypto.randomUUID() }, other);
await set('flag back off', { ...flagReq, audience: 'off', requestId: crypto.randomUUID() });
await run('flags list after', FLAGS, [], () => featureFlags(d1));

// Infrastructure alerts and snapshots.
const alert = (id, provider, state, last, resolved = null) => ({ id, provider, state, severity: 'warning', status: state === 'open' ? 'degraded' : 'healthy', evidence: { probe: provider, ms: 1234 },
  first_seen_at: '2026-11-26T01:00:00.000Z', last_seen_at: last, resolved_at: resolved });
await both('owner_infrastructure_alerts', alert('77777777-7777-4777-8777-777777777771', 'supabase', 'resolved', '2026-11-27T03:00:00.500Z', '2026-11-27T03:05:00.000Z'));
await both('owner_infrastructure_alerts', alert('77777777-7777-4777-8777-777777777772', 'cloudflare', 'open', '2026-11-27T02:00:00.000Z'));
await both('owner_infrastructure_alerts', alert('77777777-7777-4777-8777-777777777773', 'github', 'open', '2026-11-27T04:00:00.123Z'));
await run('alerts', 'select public.owner_infrastructure_alerts_v1() r', [], () => infrastructureAlerts(d1));
await both('owner_infrastructure_snapshots', { provider: 'supabase', status: 'healthy', source: 'probe', observed_at: '2026-11-27T04:00:00.010Z', metrics: { p50: 120, ok: true } });
await both('owner_infrastructure_snapshots', { provider: 'cloudflare', status: 'healthy', source: 'probe', observed_at: '2026-11-27T04:00:00.000Z', metrics: {} });
await run('snapshots', 'select public.owner_infrastructure_snapshots_v1() r', [], () => infrastructureSnapshots(d1));

// Stored rows.
const TABLES = {
  content_syllabus_baseline_draft_versions: ['baseline_id', 'revision', 'pathway_version_id', 'catalog_version', 'registry_version', 'previous_digest', 'document', 'private_identity_bindings', 'digest', 'submitted_by', 'request_id', 'request_fingerprint'],
  owner_feature_flag_audit_events: ['id', 'request_id', 'admin_user_id', 'feature_key', 'before_audience', 'after_audience', 'reason'],
  owner_feature_flags: ['feature_key', 'audience', 'description', 'mapped_surface', 'updated_by'],
};
let rowCount = 0;
for (const [table, cols] of Object.entries(TABLES)) {
  const pgRows = (await pg.query(`select ${cols.map((c) => `${c}::text as ${c}`).join(', ')} from public.${table} order by ${cols[0]}::text collate "C", ${cols[1]}::text collate "C"`)).rows.map((r) => ({ ...r }));
  const d1Rows = d1.raw.prepare(`SELECT ${cols.map((c) => `CAST(${c} AS TEXT) AS ${c}`).join(', ')} FROM ${table} ORDER BY ${cols[0]}, ${cols[1]}`).all().map((r) => ({ ...r }));
  assert.deepEqual(d1Rows, pgRows, `${table}: stored rows`);
  rowCount += pgRows.length;
}
console.log(`D1 owner parity passed: ${checks} calls (results, error codes, key order, timestamp text) and ${rowCount} stored rows across ${Object.keys(TABLES).length} tables equal Postgres.`);
