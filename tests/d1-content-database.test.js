// Step 20 (owner decision 2026-11-27): content database on Cloudflare D1.
// Local checks only: the generated SQLite schema, its guards, the Worker-side
// rules SQLite cannot express, and the access checks. No live database is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createD1 } from './helpers/d1-sqlite.js';
import { buildSchema, regexToSql, IMMUTABLE, ERASABLE, REPLACED } from '../ops/d1-content/build-d1-schema.js';
import { regexViolations, identityNameSet, identityNameStatements, fillReviewTarget, toD1Timestamp, toD1Row, contentLibraryText } from '../src/domain/d1-content.js';
import { isContentAdmin, hasActiveReviewerGrant, requireContentAdmin, requireReviewer, AccessDenied } from '../src/adapters/d1-content-access.js';

const snapshot = JSON.parse(readFileSync('ops/d1-content/postgres-schema-snapshot.json', 'utf8'));
const workerChecks = JSON.parse(readFileSync('cloudflare/d1-content/worker-checks.json', 'utf8'));
const SHA = 'a'.repeat(64);
const ADMIN = '11111111-1111-4111-8111-111111111111';
const REVIEWER = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';

function assertAbort(fn, message) {
  assert.throws(fn, (e) => String(e.message).includes(message), `expected ${message}`);
}

// Inserts one placeholder row with type-correct values, with CHECK and foreign
// keys switched off, so the append-only triggers can be exercised on any table.
function placeholderRow(d1, table) {
  const cols = snapshot.tables.find((t) => t.t === table).cols;
  d1.raw.exec('PRAGMA ignore_check_constraints = ON; PRAGMA foreign_keys = OFF;');
  try {
    if (table === 'study_transfer_pair_validations') d1.raw.exec("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES ('x', 'test')");
    const names = cols.map((c) => c.n);
    const values = cols.map((c) => (/^(integer|bigint|smallint|boolean)$/.test(c.ty) ? 1 : (c.ty === 'jsonb' || c.ty.endsWith('[]') ? '[]' : 'x')));
    d1.raw.prepare(`INSERT INTO ${table} (${names.join(',')}) VALUES (${names.map(() => '?').join(',')})`).run(...values);
  } finally {
    d1.raw.exec('PRAGMA ignore_check_constraints = OFF; PRAGMA foreign_keys = ON;');
  }
}

test('generated D1 files match a fresh build from the Postgres snapshot', () => {
  const out = execFileSync(process.execPath, ['ops/d1-content/build-d1-schema.js', '--check'], { encoding: 'utf8' });
  assert.match(out, /up to date/);
});

test('every table and column in scope exists in the D1 schema', () => {
  const d1 = createD1();
  const tables = d1.raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT IN ('mlos_privacy_erasure_mode', 'mlos_batch_assertions', 'mlos_catalog_generation', 'mlos_help_ask_counters', 'content_concept_staged_batches', 'content_concept_prerequisite_drafts', 'content_concept_parent_drafts', 'content_recalled_question_drafts', 'content_recalled_question_concepts', 'content_recalled_question_images', 'content_recalled_question_draft_images', 'content_recalled_question_check_events', 'content_recalled_question_release_events', 'content_recalled_image_flag_events', 'content_recalled_explanation_clearance_events', 'recalled_reviewers', 'recalled_reviewer_events', 'recalled_review_assignments', 'recalled_review_answers', 'recalled_review_verdicts', 'recalled_review_resolutions', 'recalled_review_assignment_events', 'recalled_review_views', 'recalled_review_verdict_sources', 'recalled_review_explanation_ratings', 'recalled_reviewer_invites') AND name NOT LIKE 'catalog\\_%' ESCAPE '\\' ORDER BY name").all().map((r) => r.name);
  const kept = snapshot.tables.filter((t) => !REPLACED[t.t]);
  assert.deepEqual(tables, kept.map((t) => t.t).sort());
  for (const t of kept) {
    const cols = d1.raw.prepare(`PRAGMA table_info(${t.t})`).all().map((r) => r.name);
    assert.deepEqual(cols, t.cols.map((c) => c.n), t.t);
  }
});

test('every Postgres CHECK is either in SQLite or listed as a Worker regex rule', () => {
  const { report, jsChecks } = buildSchema(snapshot);
  const total = snapshot.tables.filter((t) => !REPLACED[t.t]).reduce((n, t) => n + (t.cons || []).filter((c) => c.k === 'c').length, 0);
  assert.equal(report.checksTranslated, total);
  assert.deepEqual(report.checksToWorker, []);
  assert.deepEqual(jsChecks.map((c) => `${c.table}.${c.column}`).sort(), workerChecks.regexChecks.map((c) => `${c.table}.${c.column}`).sort());
});

test('regex-to-GLOB translations agree with the original regex', () => {
  const d1 = createD1();
  const patterns = new Set();
  for (const t of snapshot.tables) for (const c of t.cons || []) for (const m of c.def.matchAll(/ ~ '((?:[^']|'')*)'/g)) patterns.add(m[1].replace(/''/g, "'"));
  const alphabet = 'abcdefxyzAZ0129:._@-\\ /\'C';
  let rng = 42; const rand = (n) => { rng = (rng * 1103515245 + 12345) % 2147483648; return rng % n; };
  let compared = 0;
  for (const p of patterns) {
    const sql = regexToSql('v', p);
    if (!sql) continue;
    const re = new RegExp(p);
    const samples = ['', 'a'.repeat(64), 'f'.repeat(64), 'g'.repeat(64), 'a'.repeat(63), 'A'.repeat(64), 'ab', 'a-b', 'a\\b', 'a@1', 'a b', '-a', 'C-x'];
    for (let i = 0; i < 300; i += 1) { let s = ''; const len = rand(4) === 0 ? 60 + rand(10) : rand(12); for (let k = 0; k < len; k += 1) s += alphabet[rand(alphabet.length)]; samples.push(s); }
    for (const s of samples) {
      const ok = d1.raw.prepare(`WITH t(v) AS (SELECT ?) SELECT ${sql} AS ok FROM t`).get(s).ok === 1;
      assert.equal(ok, re.test(s), `${p} on ${JSON.stringify(s)}`);
      compared += 1;
    }
  }
  assert.ok(compared > 1000);
});

test('append-only tables refuse UPDATE and DELETE with the Postgres message', () => {
  for (const [table, message] of Object.entries(IMMUTABLE)) {
    const d1 = createD1();
    placeholderRow(d1, table);
    const col = snapshot.tables.find((t) => t.t === table).cols[0].n;
    assertAbort(() => d1.raw.exec(`UPDATE ${table} SET ${col} = ${col}`), message);
    assertAbort(() => d1.raw.exec(`DELETE FROM ${table}`), message);
    assert.equal(d1.raw.prepare(`SELECT count(*) n FROM ${table}`).get().n, 1, table);
  }
});

test('intake batches: no delete, fixed payload, staged -> promoted|abandoned only', () => {
  const d1 = createD1();
  d1.raw.prepare("INSERT INTO content_intake_batches (batch_key,label,manifest,manifest_sha256,concept_count,source_count,question_count) VALUES ('b1','Batch','{}',?,0,0,1)").run(SHA);
  assertAbort(() => d1.raw.exec('DELETE FROM content_intake_batches'), 'content_intake_batch_delete_forbidden');
  assertAbort(() => d1.raw.exec("UPDATE content_intake_batches SET label='Other'"), 'content_intake_batch_payload_immutable');
  assertAbort(() => d1.raw.exec("UPDATE content_intake_batches SET status='staged'"), 'content_intake_batch_transition_forbidden');
  d1.raw.exec("UPDATE content_intake_batches SET status='abandoned', abandoned_at='2026-11-27T00:00:00.000Z', abandon_reason='duplicate'");
  assertAbort(() => d1.raw.exec("UPDATE content_intake_batches SET status='promoted'"), 'content_intake_batch_transition_forbidden');
});

test('library imports: identity fixed and a published import never changes', () => {
  const d1 = createD1();
  d1.raw.prepare("INSERT INTO content_library_imports (import_id,manifest,digest) VALUES ('i1','{}',?)").run(SHA);
  assertAbort(() => d1.raw.exec("UPDATE content_library_imports SET manifest='{\"a\":1}'"), 'immutable_import');
  d1.raw.exec("UPDATE content_library_imports SET status='published', receipt='{}'");
  assertAbort(() => d1.raw.exec("UPDATE content_library_imports SET receipt='{\"b\":2}'"), 'immutable_import');
  // The CHECK copied from Postgres still ties status to receipt.
  d1.raw.prepare("INSERT INTO content_library_imports (import_id,manifest,digest) VALUES ('i2','{}',?)").run(SHA);
  assert.throws(() => d1.raw.exec("UPDATE content_library_imports SET status='published' WHERE import_id='i2'"), /CHECK constraint/);
});

test('no new concept draft once the proposal is accepted', () => {
  const d1 = createD1();
  placeholderRow(d1, 'content_concept_acceptances');
  const cols = snapshot.tables.find((t) => t.t === 'content_concept_draft_versions').cols;
  d1.raw.exec('PRAGMA ignore_check_constraints = ON;');
  assertAbort(() => d1.raw.prepare(`INSERT INTO content_concept_draft_versions (${cols.map((c) => c.n).join(',')}) VALUES (${cols.map((c) => (c.ty === 'integer' ? 1 : c.ty === 'jsonb' ? "'{}'" : "'x'")).join(',')})`).run(), 'concept_already_accepted');
});

test('review events: note must be in review; question target must match; media rights must be resolved', () => {
  const d1 = createD1();
  // These are the 0002 guards on their own; the catalog-based question guard (0004) is tested in d1-reviews.
  d1.raw.exec('DROP TRIGGER content_review_question_guard');
  const noteId = '44444444-4444-4444-8444-444444444444';
  d1.raw.prepare("INSERT INTO neural_canonical_note_versions (id,concept_id,version,title,body_markdown,source_ids,status,content_sha256,author_id,provenance) VALUES (?, 'c1', 1, 'T', 'B', '[\"s1\"]', 'draft', ?, ?, '{\"kind\":\"ai_generated_original\",\"evidence\":\"model\"}')").run(noteId, SHA, ADMIN);
  const review = (row) => d1.raw.prepare('INSERT INTO content_review_events (question_version_id,review_kind,reviewer_id,decision,notes,target_sha256,target_type,target_id) VALUES (?,?,?,?,?,?,?,?)')
    .run(row.q ?? null, row.kind ?? 'medical', REVIEWER, row.decision ?? 'approved', 'checked', SHA, row.type, row.id);
  assertAbort(() => review({ type: 'neural_note_version', id: noteId }), 'neural_note_not_in_review');
  assertAbort(() => review({ type: null, id: noteId }), 'review_target_type_required');
  assertAbort(() => review({ type: 'question_version', id: 'q2', q: 'q1' }), 'review_target_identity_mismatch');
  // Notes cannot change status in place (append-only versions are a later step); use a second note in review.
  const inReview = '55555555-5555-4555-8555-555555555555';
  d1.raw.prepare("INSERT INTO neural_canonical_note_versions (id,concept_id,version,title,body_markdown,source_ids,status,content_sha256,author_id,provenance) VALUES (?, 'c1', 2, 'T', 'B', '[\"s1\"]', 'in_review', ?, ?, '{\"kind\":\"ai_generated_original\",\"evidence\":\"model\"}')").run(inReview, SHA, ADMIN);
  review({ type: 'neural_note_version', id: inReview });
  // Media with unknown rights blocks a rights approval for the linked question.
  d1.raw.prepare("INSERT INTO content_media_assets (media_asset_version_id,media_asset_id,version,modality,mime_type,content_sha256,width,height,delivery_ref,source,diagnosis_evidence,review) VALUES ('m1@1','m1',1,'ecg','image/png',?,10,10,'r2://x','{\"rightsStatus\":\"unknown\"}','evidence','{}')").run(SHA);
  d1.raw.exec("INSERT INTO content_question_media_links (question_version_id,media_asset_version_id,role,display_order,blind_first_look,annotation_version_ids) VALUES ('q1','m1@1','prompt',0,0,'[]')");
  assertAbort(() => review({ type: 'question_version', id: 'q1', q: 'q1', kind: 'rights' }), 'media_rights_not_resolved');
  review({ type: 'question_version', id: 'q1', q: 'q1', kind: 'rights', decision: 'rejected' });
});

test('column CHECKs copied from Postgres reject bad values', () => {
  const d1 = createD1();
  assert.throws(() => d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id,review_kind,granted_by,reason) VALUES (?, 'surgery', ?, 'r')").run(REVIEWER, ADMIN), /CHECK constraint/);
  assert.throws(() => d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id,review_kind,granted_by,reason) VALUES (?, 'medical', ?, '   ')").run(REVIEWER, ADMIN), /CHECK constraint/);
  assert.throws(() => d1.raw.prepare("INSERT INTO content_intake_batches (batch_key,label,manifest,manifest_sha256,concept_count,source_count,question_count) VALUES ('b1','L','[]',?,0,0,1)").run(SHA), /CHECK constraint/);
  assert.throws(() => d1.raw.prepare("INSERT INTO content_intake_batches (batch_key,label,manifest,manifest_sha256,concept_count,source_count,question_count) VALUES ('b1','L','{}',?,0,0,1)").run('A'.repeat(64)), /CHECK constraint/);
  assert.throws(() => d1.raw.prepare("INSERT INTO content_intake_batches (batch_key,label,manifest,manifest_sha256,concept_count,source_count,question_count) VALUES ('b 1','L','{}',?,0,0,1)").run(SHA), /CHECK constraint/);
});

test('defaults fill uuid ids and ISO timestamps', () => {
  const d1 = createD1();
  d1.raw.prepare("INSERT INTO content_intake_batches (batch_key,label,manifest,manifest_sha256,concept_count,source_count,question_count) VALUES ('b1','L','{}',?,0,0,1)").run(SHA);
  const row = d1.raw.prepare('SELECT id, created_at, status FROM content_intake_batches').get();
  assert.match(row.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(row.created_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.equal(row.status, 'staged');
});

test('Worker regex rules cover the constraints SQLite cannot express', () => {
  const rules = workerChecks.regexChecks;
  assert.equal(rules.length, 4);
  assert.deepEqual(regexViolations('owner_medical_source_observations', { evidence_url: 'https://who.int/x' }, rules), []);
  assert.equal(regexViolations('owner_medical_source_observations', { evidence_url: 'http://who.int/x' }, rules).length, 1);
  assert.deepEqual(regexViolations('content_concept_classification_revisions', { concept_id: `C-${'a'.repeat(32)}` }, rules), []);
  assert.equal(regexViolations('content_concept_classification_revisions', { concept_id: 'C-xyz' }, rules).length, 1);
  assert.deepEqual(regexViolations('foundation_objective_revisions', { objective_version_id: 'lo:an:1.2:explain@3', wording: 'Describe the cardiac cycle.' }, rules), []);
  assert.equal(regexViolations('foundation_objective_revisions', { objective_version_id: 'lo:an@x', wording: 'ok' }, rules).length, 1);
  assert.equal(regexViolations('foundation_objective_revisions', { wording: 'Bad\u0007bell character' }, rules).length, 1);
  assert.deepEqual(regexViolations('foundation_objective_revisions', { objective_version_id: null }, rules), []);
});

test('identity names follow content_library_text and refresh atomically in one batch', async () => {
  // Matches production Postgres content_library_text, measured 2026-11-27.
  assert.equal(contentLibraryText('  Brown Séquard \t Syndrome '), 'brown séquard syndrome');
  for (const cp of [9, 10, 11, 12, 13, 32, 0x85, 0xa0, 0x1680, 0x2000, 0x2003, 0x2007, 0x2008, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000]) assert.equal(contentLibraryText(`a${String.fromCodePoint(cp)}b`), 'a b', cp.toString(16));
  assert.equal(contentLibraryText('a﻿b'), 'a﻿b', 'U+FEFF is not a space in Postgres');
  assert.equal(contentLibraryText('ΑΣ ΣΑ İ ẞ Ǆ'), 'ας σα i̇ ß ǆ');
  assert.deepEqual(identityNameSet({ label: 'Heart  Failure', aliases: ['heart failure', ' CHF ', '', null] }), ['chf', 'heart failure']);
  const d1 = createD1();
  const run = (stmts) => d1.batch(stmts.map((s) => d1.prepare(s.sql).bind(...s.params)));
  await run(identityNameStatements('C-a', { label: 'Heart failure', aliases: ['CHF'] }));
  await run(identityNameStatements('C-b', { label: 'Asthma' }));
  // A clash with another concept's name aborts the whole batch, so C-b keeps its old names.
  await assert.rejects(run(identityNameStatements('C-b', { label: 'Bronchial asthma', aliases: ['chf'] })), /UNIQUE/);
  const names = d1.raw.prepare('SELECT concept_id, name_norm FROM content_concept_identity_names ORDER BY 1,2').all().map((r) => `${r.concept_id}:${r.name_norm}`);
  assert.deepEqual(names, ['C-a:chf', 'C-a:heart failure', 'C-b:asthma']);
});

test('review target is filled the way the Postgres trigger fills it', () => {
  assert.deepEqual(fillReviewTarget({ question_version_id: 'q1' }), { question_version_id: 'q1', target_type: 'question_version', target_id: 'q1' });
  assert.throws(() => fillReviewTarget({}), /review_target_type_required/);
  assert.throws(() => fillReviewTarget({ target_type: 'neural_note_version' }), /review_target_id_required/);
});

test('copy helpers convert Postgres values to D1 values', () => {
  assert.equal(toD1Timestamp('2026-11-17 13:45:00.123456+00'), '2026-11-17T13:45:00.123Z');
  assert.equal(toD1Timestamp('2026-11-17T19:15:00+05:30'), '2026-11-17T13:45:00.000Z');
  assert.throws(() => toD1Timestamp('yesterday'), /unrecognised_timestamp/);
  const cols = [{ n: 'a', ty: 'jsonb' }, { n: 'b', ty: 'text[]' }, { n: 'c', ty: 'boolean' }, { n: 'd', ty: 'timestamp with time zone' }, { n: 'e', ty: 'bigint' }, { n: 'f', ty: 'uuid' }];
  assert.deepEqual(toD1Row({ a: { x: 1 }, b: ['p'], c: true, d: '2026-11-17T13:45:00+00:00', e: '7', f: ADMIN }, cols), { a: '{"x":1}', b: '["p"]', c: 1, d: '2026-11-17T13:45:00.000Z', e: 7, f: ADMIN });
});

test('access: Admin and active reviewer grants are checked in D1', async () => {
  const d1 = createD1();
  d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(ADMIN);
  d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason) VALUES (?, 'medical', ?, 'test')").run(ADMIN, ADMIN);
  d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason, expires_at) VALUES (?, 'rights', ?, 'test', '2026-11-01T00:00:00.000Z')").run(ADMIN, ADMIN);
  // A grant held by someone who is not the content Admin does not count (Postgres joins the two).
  d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason) VALUES (?, 'medical', ?, 'test')").run(REVIEWER, ADMIN);
  const now = new Date('2026-11-27T00:00:00Z');
  assert.equal(await isContentAdmin(d1, ADMIN), true);
  assert.equal(await isContentAdmin(d1, REVIEWER), false);
  assert.equal(await hasActiveReviewerGrant(d1, ADMIN, 'medical', now), true);
  assert.equal(await hasActiveReviewerGrant(d1, ADMIN, 'rights', now), false, 'expired grant');
  assert.equal(await hasActiveReviewerGrant(d1, REVIEWER, 'medical', now), false, 'not the Admin');
  assert.equal(await hasActiveReviewerGrant(d1, OTHER, 'medical', now), false);
  await requireContentAdmin(d1, ADMIN);
  await assert.rejects(requireContentAdmin(d1, OTHER), (e) => e instanceof AccessDenied && e.status === 403);
  await assert.rejects(requireReviewer(d1, ADMIN, 'references', now), (e) => e.code === 'reviewer_grant_required');
  await assert.rejects(isContentAdmin(d1, "x' OR 1=1 --"), (e) => e.status === 401);
  await assert.rejects(hasActiveReviewerGrant(d1, REVIEWER, 'surgery', now), (e) => e.code === 'review_kind_invalid');
});

test('learner evidence is never updated and is deleted only inside an erasure batch', async () => {
  for (const [table, message] of Object.entries(ERASABLE)) {
    const d1 = createD1();
    placeholderRow(d1, table);
    const col = snapshot.tables.find((t) => t.t === table).cols[0].n;
    assertAbort(() => d1.raw.exec(`UPDATE ${table} SET ${col} = ${col}`), message);
    assertAbort(() => d1.raw.exec(`DELETE FROM ${table}`), message);
    // A failed erasure batch rolls back the window too, so protection is back.
    await assert.rejects(d1.batch([
      d1.prepare("INSERT INTO mlos_privacy_erasure_mode (mode, learner_id) VALUES ('learner-erasure-v1', ?)").bind(OTHER),
      d1.prepare(`DELETE FROM ${table}`),
      d1.prepare('INSERT INTO no_such_table VALUES (1)'),
    ]));
    assert.equal(d1.raw.prepare('SELECT count(*) n FROM mlos_privacy_erasure_mode').get().n, 0);
    assertAbort(() => d1.raw.exec(`DELETE FROM ${table}`), message);
    await d1.batch([
      d1.prepare("INSERT INTO mlos_privacy_erasure_mode (mode, learner_id) VALUES ('learner-erasure-v1', ?)").bind(OTHER),
      d1.prepare(`DELETE FROM ${table}`),
      d1.prepare('DELETE FROM mlos_privacy_erasure_mode'),
    ]);
    assert.equal(d1.raw.prepare(`SELECT count(*) n FROM ${table}`).get().n, 0, table);
    assert.throws(() => d1.raw.exec("INSERT INTO mlos_privacy_erasure_mode VALUES ('other', 'x')"), /CHECK constraint/);
  }
});

test('session presentations are fixed once set; transfer validations need the Admin', () => {
  const d1 = createD1();
  const sid = '77777777-7777-4777-8777-777777777777';
  d1.raw.prepare("INSERT INTO study_sessions (id, learner_id, question_version_ids, question_started_at) VALUES (?, ?, '[\"q1\"]', '2026-11-27T00:00:00.000Z')").run(sid, OTHER);
  d1.raw.prepare("UPDATE study_sessions SET question_presentations = '{\"q1\":{}}' WHERE id = ?").run(sid);
  assertAbort(() => d1.raw.prepare("UPDATE study_sessions SET question_presentations = '{}' WHERE id = ?").run(sid), 'immutable_session_presentation');
  d1.raw.prepare('UPDATE study_sessions SET position = 1 WHERE id = ?').run(sid);
  const cols = snapshot.tables.find((t) => t.t === 'study_transfer_pair_validations').cols;
  d1.raw.exec('PRAGMA ignore_check_constraints = ON; PRAGMA foreign_keys = OFF;');
  const insert = (validator) => d1.raw.prepare(`INSERT INTO study_transfer_pair_validations (${cols.map((c) => c.n).join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
    .run(...cols.map((c) => (c.n === 'validator_id' ? validator : /^(integer|bigint|smallint|boolean)$/.test(c.ty) ? 1 : (c.ty === 'jsonb' ? '{}' : `x-${validator}`))));
  assertAbort(() => insert(OTHER), 'content_admin_required');
  d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(ADMIN);
  insert(ADMIN);
});
