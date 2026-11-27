#!/usr/bin/env node
// Builds the Cloudflare D1 (SQLite) schema for the content database (step 20,
// owner decision 2026-11-27) from the captured Postgres schema snapshot.
//
// Inputs:  ops/d1-content/postgres-schema-snapshot.json (read-only capture of
//          the live Supabase tables in scope; metadata only, no rows).
// Outputs: cloudflare/d1-content/0001_content_schema.sql  (tables, checks, indexes)
//          cloudflare/d1-content/0002_content_guards.sql  (append-only and guard triggers)
//          cloudflare/d1-content/worker-checks.json       (rules SQLite cannot express;
//                                                          enforced by the Worker before writes)
//
// Usage: node ops/d1-content/build-d1-schema.js [--check]
//   --check  fail if the committed outputs differ from a fresh build.
//
// Nothing here touches a live database.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const snapshotPath = join(root, 'ops/d1-content/postgres-schema-snapshot.json');
const outDir = join(root, 'cloudflare/d1-content');

export const NOW_SQL = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";
export const UUID_SQL = "(lower(hex(randomblob(4))||'-'||hex(randomblob(2))||'-4'||substr(hex(randomblob(2)),2)||'-'||substr('89ab',1+(abs(random())%4),1)||substr(hex(randomblob(2)),2)||'-'||hex(randomblob(6))))";

// Append-only tables: any UPDATE or DELETE is refused with the same message the
// Postgres trigger raises, so callers and tests see identical error codes.
export const IMMUTABLE = {
  content_ai_test_review_events: 'ai_test_review_evidence_immutable',
  content_ai_test_source_rights: 'ai_test_review_evidence_immutable',
  content_concept_acceptances: 'concept_draft_immutable',
  content_concept_batch_acceptances: 'concept_draft_immutable',
  content_concept_classification_revisions: 'concept_draft_immutable',
  content_concept_draft_versions: 'concept_draft_immutable',
  content_concept_identity_revisions: 'concept_draft_immutable',
  content_concept_revision_batches: 'concept_draft_immutable',
  content_intake_events: 'content_intake_event_immutable',
  content_media_annotations: 'content_media_immutable',
  content_media_assets: 'content_media_immutable',
  content_question_media_links: 'content_media_immutable',
  content_review_workflow_batch_measurements: 'content_review_batch_measurement_append_only',
  content_review_workflow_measurements: 'content_review_measurement_append_only',
  content_syllabus_baseline_draft_versions: 'concept_draft_immutable',
  content_visual_interaction_profiles: 'content_media_immutable',
  foundation_objective_revisions: 'concept_draft_immutable',
  historical_exam_item_events: 'historical_exam_item_evidence_is_immutable',
  medical_relationship_events: 'medical_relationship_evidence_immutable',
  medical_relationship_versions: 'medical_relationship_evidence_immutable',
  question_exam_evidence_events: 'question_exam_evidence_is_immutable',
  exam_rule_sets: 'exam_rule_set_is_immutable',
  learner_privacy_erasure_receipts: 'privacy_erasure_receipt_is_immutable',
  owner_admin_audit_events: 'owner_admin_audit_immutable',
  owner_feature_flag_audit_events: 'owner_feature_flag_audit_immutable',
  owner_infrastructure_notification_delivery_events: 'owner_infrastructure_delivery_event_immutable',
  study_retention_probe_activation_events: 'retention_probe_activation_event_is_immutable',
  study_retention_probe_protocols: 'retention_probe_protocol_is_immutable',
  study_transfer_pair_validations: 'transfer_pair_validation_is_immutable',
};

// Learner evidence: never updated; deleted only by the account-erasure routine.
// Postgres allows the delete when the session setting mlos.privacy_erasure is
// 'learner-erasure-v1'. SQLite has no session settings, so the erasure routine
// inserts a row into mlos_privacy_erasure_mode as the FIRST statement of its D1
// batch and deletes it as the LAST; the batch is atomic, so the row never
// outlives the erasure (a failed batch rolls back both).
export const ERASABLE = {
  exam_run_events: 'exam_ledger_is_immutable',
  exam_run_receipts: 'exam_ledger_is_immutable',
  learner_content_issue_reports: 'learner_content_issue_report_append_only',
  learner_content_issue_triage_events: 'learner_content_issue_triage_append_only',
  study_answer_confidence_events: 'learner_evidence_is_append_only',
  study_attempts: 'learner_evidence_is_append_only',
  study_memory_judgments: 'learner_evidence_is_append_only',
  study_policy_experiment_assignments: 'learner_evidence_is_append_only',
  study_recommendation_events: 'learner_evidence_is_append_only',
  study_recommendation_transport_events: 'learner_evidence_is_append_only',
  study_retention_probe_assignments: 'learner_evidence_is_append_only',
  study_retention_probe_client_events: 'learner_evidence_is_append_only',
  study_retention_probe_consent_events: 'learner_evidence_is_append_only',
  study_retention_probe_response_bindings: 'learner_evidence_is_append_only',
  study_retention_probe_served_events: 'learner_evidence_is_append_only',
  study_schedule_decision_events: 'learner_evidence_is_append_only',
  study_visual_interaction_events: 'learner_evidence_is_append_only',
};

// Tables replaced by a hand-written D1 layout instead of a 1:1 copy.
export const REPLACED = {
  study_catalog: 'cloudflare/d1-content/0003_catalog.sql (one row per concept, source and question version; ADR-160)',
};

// Postgres guards that cannot live in SQLite and are therefore Worker duties.
// Each must have a Worker implementation and a test before the switch.
export const WORKER_DUTIES = [
  { table: 'content_concept_acceptances', postgres: 'concept_identity_names_refresh_v1 (AFTER INSERT)', worker: 'Rebuild content_concept_identity_names for the concept in the same D1 batch as the insert (identityNameStatements in src/domain/d1-content.js; used by src/adapters/d1-concepts.js).' },
  { table: 'content_concept_identity_revisions', postgres: 'concept_identity_names_refresh_v1 (AFTER INSERT)', worker: 'Same as above.' },
  { table: 'content_review_events', postgres: 'content_review_fill_target_identity (BEFORE INSERT sets target_type/target_id)', worker: 'Fill target_type and target_id before insert; SQLite cannot change NEW. The CHECK still refuses a row without them.' },
  { table: 'content_review_events', postgres: 'content_review_current_status_guard (question branch reads study_catalog)', worker: 'study_catalog stays on Supabase, so the Worker must confirm the question is in_review there before inserting. The neural-note branch is a SQLite trigger.' },
  { table: 'study_attempts', postgres: 'study_bind_question_presentation_v1 (BEFORE INSERT sets presentation and receipt from the session, catalog and question metadata)', worker: 'Compute presentation and receipt before the insert; SQLite cannot change NEW.' },
  { table: 'study_attempts', postgres: 'study_stamp_attempt_trust_v1 (AFTER INSERT writes study_attempt_trust from question_key_trust_v1, never blocking the answer)', worker: 'Insert the study_attempt_trust row in the same D1 batch; on any error record trust_level unknown, as Postgres does.' },
  { table: '(erasure)', postgres: "session setting mlos.privacy_erasure = 'learner-erasure-v1'", worker: 'Account erasure batch: INSERT INTO mlos_privacy_erasure_mode first, deletes, then DELETE FROM mlos_privacy_erasure_mode last, all in one D1 batch.' },
  { table: '(all)', postgres: 'FOREIGN KEY ... REFERENCES auth.users', worker: 'User ids come only from the verified Supabase token. Account erasure must also delete or anonymise the user\'s D1 rows (reviewer grants cascade today).' },
  { table: 'study_catalog', postgres: 'body jsonb (one row)', worker: 'Replaced by catalog_* tables (0003_catalog.sql); readCatalog rebuilds the JSON and validates it. Every Postgres function that read c.body must read through readCatalog or the catalog_* tables.' },
  { table: 'owner_content_coverage_snapshots', postgres: 'payload jsonb allowed up to 8 MB', worker: 'D1 refuses rows over 2 MB; keep payloads under 1.5 MB or store them in R2 with a pointer.' },
  { table: '(all)', postgres: 'learner_runtime_access_v1 and other learner gates read learner_* and owner_learner_access_state', worker: 'These tables move too (owner 2026-11-27: Supabase keeps only sign-in), so the runtime access check becomes a D1 query in the Worker; until then it stays a Supabase call.' },
  { table: '(all)', postgres: 'row-level security policies', worker: 'Every route checks the verified user against content_admin_account or content_reviewer_grants before reading or writing.' },
];

const STRIP_CASTS = /::(?:timestamp with time zone|timestamp without time zone|double precision|character varying|[a-z_]+)(?:\[\])?/g;

function sqlString(s) { return `'${s.replace(/'/g, "''")}'`; }

// Parse a Postgres bracket expression body into a list of literal chars and ranges.
function parseClass(body) {
  const items = [];
  let negated = false;
  let i = 0;
  if (body[0] === '^') { negated = true; i = 1; }
  const chars = [];
  while (i < body.length) {
    if (body.startsWith('[:', i)) return null; // POSIX classes: leave to the Worker
    let c = body[i];
    if (c === '\\') { c = body[i + 1]; i += 2; chars.push({ lit: c, escaped: true }); continue; }
    chars.push({ lit: c, escaped: false }); i += 1;
  }
  for (let k = 0; k < chars.length; k += 1) {
    const a = chars[k];
    const dash = chars[k + 1];
    const b = chars[k + 2];
    if (dash && !dash.escaped && dash.lit === '-' && b) { items.push({ from: a.lit, to: b.lit }); k += 2; }
    else items.push({ lit: a.lit });
  }
  return { negated, items };
}

function globClass(cls, negate) {
  // GLOB classes have no escapes: put '-' last and ']' first; ranges stay as a-b.
  const lits = cls.items.filter((x) => x.lit !== undefined).map((x) => x.lit);
  const ranges = cls.items.filter((x) => x.from !== undefined).map((x) => `${x.from}-${x.to}`);
  if (lits.includes('^') || lits.includes('[')) return null;
  const hasClose = lits.includes(']');
  const hasDash = lits.includes('-');
  const rest = lits.filter((c) => c !== ']' && c !== '-');
  const neg = negate !== cls.negated;
  return `[${neg ? '^' : ''}${hasClose ? ']' : ''}${ranges.join('')}${rest.join('')}${hasDash ? '-' : ''}]`;
}

// Translate an anchored regex of the form ^(single-char classes)*[class]{m,n}$ to SQL.
export function regexToSql(col, pattern) {
  if (!pattern.startsWith('^') || !pattern.endsWith('$')) return null;
  const body = pattern.slice(1, -1);
  const segs = [];
  let i = 0;
  while (i < body.length) {
    let cls;
    if (body[i] === '[') {
      const end = body.indexOf(']', body[i + 1] === ']' ? i + 2 : i + 1);
      // handle escaped ']' inside class conservatively
      if (end < 0 || body.slice(i + 1, end).includes('[')) return null;
      cls = parseClass(body.slice(i + 1, end));
      if (!cls) return null;
      i = end + 1;
    } else if (/[A-Za-z0-9:@_-]/.test(body[i])) {
      cls = { negated: false, items: [{ lit: body[i] }] };
      i += 1;
    } else return null;
    let min = 1; let max = 1;
    const q = body.slice(i).match(/^\{(\d+)(?:,(\d+))?\}/);
    if (q) { min = Number(q[1]); max = q[2] === undefined ? min : Number(q[2]); i += q[0].length; }
    else if (body[i] === '+') { min = 1; max = Infinity; i += 1; }
    else if (body[i] === '*') { min = 0; max = Infinity; i += 1; }
    else if (body[i] === '?') { min = 0; max = 1; i += 1; }
    segs.push({ cls, min, max });
  }
  // Only the last segment may vary in length; earlier ones must be fixed-length.
  if (segs.slice(0, -1).some((s) => s.min !== s.max)) return null;
  const fixedBefore = [];
  for (const s of segs.slice(0, -1)) for (let r = 0; r < s.min; r += 1) fixedBefore.push(s.cls);
  const tail = segs.slice(-1);
  const parts = [];
  const lenMin = fixedBefore.length + (tail[0] ? tail[0].min : 0);
  const lenMax = fixedBefore.length + (tail[0] ? tail[0].max : 0);
  if (lenMax === Infinity) parts.push(`length(${col}) >= ${lenMin}`);
  else if (lenMin === lenMax) parts.push(`length(${col}) = ${lenMin}`);
  else parts.push(`length(${col}) BETWEEN ${lenMin} AND ${lenMax}`);
  fixedBefore.forEach((cls, idx) => {
    const g = globClass(cls, false);
    if (!g) throw new Error('glob');
    parts.push(`substr(${col},${idx + 1},1) GLOB '${g.replace(/'/g, "''")}'`);
  });
  if (tail[0]) {
    const g = globClass(tail[0].cls, true);
    if (!g) return null;
    const from = fixedBefore.length + 1;
    const target = from === 1 ? col : `substr(${col},${from})`;
    parts.push(`${target} NOT GLOB '*${g.replace(/'/g, "''")}*'`);
  }
  return `(${parts.join(' AND ')})`;
}

function translateExpr(expr, table, constraint, jsChecks) {
  let s = expr;
  // Regex matches. Replace each with SQL when possible; otherwise with a Worker rule.
  s = s.replace(/\(([a-z_0-9]+) (!?~) '((?:[^']|'')*)'(?:::text)?\)/g, (m, col, op, rawPat) => {
    const pat = rawPat.replace(/''/g, "'");
    const sql = op === '~' ? regexToSql(col, pat) : null;
    if (sql) return sql;
    jsChecks.push({ table, constraint, column: col, pattern: pat, mustMatch: op === '~' });
    return '(1)';
  });
  if (/ !?~\*? /.test(s)) return null;
  s = s.replace(STRIP_CASTS, '');
  s = s.replace(/\bTRIM\(BOTH FROM /g, 'trim(');
  // pg_column_size is the stored (possibly compressed) size; text length is an upper bound, so this is never looser.
  s = s.replace(/\bpg_column_size\(([a-z_0-9]+)\)/g, 'length(CAST($1 AS BLOB))');
  s = s.replace(/\bchar_length\(/g, 'length(').replace(/\bbtrim\(/g, 'trim(');
  s = s.replace(/\bjsonb_typeof\(/g, 'json_type(').replace(/\bjsonb_array_length\(/g, 'json_array_length(');
  s = s.replace(/\bcardinality\(/g, 'json_array_length(');
  s = s.replace(/ = ANY \(ARRAY\[([^\]]*)\]\)/g, ' IN ($1)');
  s = s.replace(/ <> ALL \(ARRAY\[([^\]]*)\]\)/g, ' NOT IN ($1)');
  s = s.replace(/ IS NOT DISTINCT FROM /g, ' IS ').replace(/ IS DISTINCT FROM /g, ' IS NOT ');
  s = s.replace(/json_type\(([^()]*(?:\([^()]*\))?[^()]*)\) = 'string'/g, "json_type($1) = 'text'");
  s = s.replace(/json_type\(([^()]*(?:\([^()]*\))?[^()]*)\) = 'number'/g, "json_type($1) IN ('integer','real')");
  s = s.replace(/json_type\(([^()]*(?:\([^()]*\))?[^()]*)\) = 'boolean'/g, "json_type($1) IN ('true','false')");
  s = s.replace(/\bnow\(\)/g, "strftime('%Y-%m-%dT%H:%M:%fZ','now')");
  if (/\bTRIM\(|\bpg_[a-z_]+\(|ARRAY\[|::|\bjsonb_|\bregexp_|\barray_|\bunnest\(|\bto_jsonb\(| @> | <@ | \? |\bdate_trunc\(|\binterval\b/.test(s)) return null;
  return s;
}

function columnType(ty) {
  if (/^(integer|bigint|smallint|boolean)$/.test(ty)) return 'INTEGER';
  if (/^(numeric|double precision|real)/.test(ty)) return 'REAL';
  return 'TEXT';
}

function translateDefault(d, ty) {
  if (d == null) return null;
  if (d === 'now()') return NOW_SQL;
  if (d === 'gen_random_uuid()') return UUID_SQL;
  if (d === 'true') return '1';
  if (d === 'false') return '0';
  if (/^-?\d+(\.\d+)?$/.test(d)) return d;
  const m = d.match(/^'((?:[^']|'')*)'::([a-z_ ]+)(\[\])?$/);
  if (m) {
    if (m[3]) return m[1] === '{}' ? "'[]'" : null;
    return sqlString(m[1].replace(/''/g, "'"));
  }
  return null;
}

export function buildSchema(snapshot) {
  const scope = new Set(snapshot.tables.filter((t) => !REPLACED[t.t]).map((t) => t.t));
  const report = { tables: 0, columns: 0, checksTranslated: 0, checksToWorker: [], fksKept: 0, fksDropped: [], indexes: 0, indexesSkipped: [], defaultsSkipped: [] };
  const jsChecks = [];
  const out = [];
  out.push('-- Generated by ops/d1-content/build-d1-schema.js from postgres-schema-snapshot.json. Do not edit by hand.');
  out.push('-- Content database (Cloudflare D1, SQLite). Timestamps are UTC ISO-8601 text (YYYY-MM-DDTHH:MM:SS.sssZ);');
  out.push('-- uuid, jsonb and array columns are TEXT (arrays and jsonb as JSON text).');
  out.push('PRAGMA foreign_keys = ON;');
  // Order tables so foreign-key targets come first.
  const byName = new Map(snapshot.tables.map((t) => [t.t, t]));
  const deps = (t) => (t.cons || []).filter((c) => c.k === 'f').map((c) => (c.def.match(/REFERENCES (?:public\.)?([a-z_]+)\(/) || [])[1]).filter((n) => n && scope.has(n) && n !== t.t);
  const ordered = []; const seen = new Set();
  const visit = (t) => { if (seen.has(t.t)) return; seen.add(t.t); deps(t).forEach((n) => visit(byName.get(n))); ordered.push(t); };
  [...snapshot.tables].filter((t) => !REPLACED[t.t]).sort((a, b) => a.t.localeCompare(b.t)).forEach(visit);

  for (const t of ordered) {
    report.tables += 1;
    const lines = [];
    for (const c of t.cols) {
      report.columns += 1;
      const ty = columnType(c.ty);
      let line = `  ${c.n} ${ty}`;
      if (c.nn) line += ' NOT NULL';
      const def = translateDefault(c.d, c.ty);
      if (c.d != null && def == null) report.defaultsSkipped.push(`${t.t}.${c.n}: ${c.d}`);
      if (def != null) line += ` DEFAULT ${def}`;
      if (c.ty === 'jsonb' || c.ty.endsWith('[]')) line += ` CHECK (${c.n} IS NULL OR json_valid(${c.n}))`;
      if (c.ty.endsWith('[]')) line += ` CHECK (${c.n} IS NULL OR json_type(${c.n}) = 'array')`;
      if (c.ty === 'boolean') line += ` CHECK (${c.n} IN (0,1))`;
      lines.push(line);
    }
    const cons = [...(t.cons || [])].sort((a, b) => a.n.localeCompare(b.n));
    for (const c of cons) {
      if (c.k === 'p' || c.k === 'u') {
        lines.push(`  CONSTRAINT ${c.n} ${c.def}`);
      } else if (c.k === 'f') {
        const m = c.def.match(/REFERENCES (?:(public|auth)\.)?([a-z_]+)\(/);
        if (!m || m[1] === 'auth' || !scope.has(m[2])) { report.fksDropped.push(`${t.t}: ${c.def}`); continue; }
        report.fksKept += 1;
        lines.push(`  CONSTRAINT ${c.n} ${c.def.replace(/REFERENCES public\./, 'REFERENCES ')}`);
      } else if (c.k === 'c') {
        const inner = c.def.replace(/^CHECK /, '');
        const sql = translateExpr(inner, t.t, c.n, jsChecks);
        if (sql == null) { report.checksToWorker.push({ table: t.t, constraint: c.n, postgres: c.def }); continue; }
        report.checksTranslated += 1;
        lines.push(`  CONSTRAINT ${c.n} CHECK ${sql}`);
      }
    }
    out.push('');
    out.push(`CREATE TABLE ${t.t} (\n${lines.join(',\n')}\n) STRICT;`);
    for (const idx of [...(t.idx || [])].sort()) {
      let s = idx.replace(/ ON public\./, ' ON ').replace(/ USING btree /, ' ');
      const where = s.match(/ WHERE (.*)$/);
      if (where) {
        const w = translateExpr(where[1], t.t, 'index', []);
        if (w == null) { report.indexesSkipped.push(idx); continue; }
        s = s.replace(/ WHERE .*$/, ` WHERE ${w}`);
      }
      if (/ USING |::|->|\(\(|\bDESC NULLS| NULLS (FIRST|LAST)/.test(s) && !/ WHERE /.test(s)) {
        const cleaned = s.replace(STRIP_CASTS, '').replace(/ NULLS (FIRST|LAST)/g, '');
        if (/ USING |->/.test(cleaned)) { report.indexesSkipped.push(idx); continue; }
        s = cleaned;
      }
      report.indexes += 1;
      out.push(`${s.replace(STRIP_CASTS, '')};`);
    }
  }
  return { sql: `${out.join('\n')}\n`, jsChecks, report };
}

export function buildGuards() {
  const out = [];
  out.push('-- Generated by ops/d1-content/build-d1-schema.js. Do not edit by hand.');
  out.push('-- Append-only and guard triggers, matching the Postgres triggers and their error messages.');
  for (const [table, message] of Object.entries(IMMUTABLE).sort()) {
    out.push('');
    out.push(`CREATE TRIGGER ${table}_no_update BEFORE UPDATE ON ${table} BEGIN SELECT RAISE(ABORT, '${message}'); END;`);
    out.push(`CREATE TRIGGER ${table}_no_delete BEFORE DELETE ON ${table} BEGIN SELECT RAISE(ABORT, '${message}'); END;`);
  }
  out.push('');
  out.push('-- Account-erasure window (see ERASABLE in the generator). Holds a row only inside the erasure batch.');
  out.push("CREATE TABLE mlos_privacy_erasure_mode (mode TEXT NOT NULL PRIMARY KEY CHECK (mode = 'learner-erasure-v1'), learner_id TEXT NOT NULL) STRICT;");
  for (const [table, message] of Object.entries(ERASABLE).sort()) {
    out.push('');
    out.push(`CREATE TRIGGER ${table}_no_update BEFORE UPDATE ON ${table} BEGIN SELECT RAISE(ABORT, '${message}'); END;`);
    out.push(`CREATE TRIGGER ${table}_no_delete BEFORE DELETE ON ${table} WHEN NOT EXISTS (SELECT 1 FROM mlos_privacy_erasure_mode) BEGIN SELECT RAISE(ABORT, '${message}'); END;`);
  }
  out.push(`
-- content_intake_batches: no delete; payload fixed; status only staged -> promoted|abandoned.
CREATE TRIGGER content_intake_batches_no_delete BEFORE DELETE ON content_intake_batches
BEGIN SELECT RAISE(ABORT, 'content_intake_batch_delete_forbidden'); END;
-- One trigger so the payload check runs before the transition check, as in Postgres
-- (SQLite does not guarantee an order between separate triggers).
CREATE TRIGGER content_intake_batches_guard BEFORE UPDATE ON content_intake_batches
BEGIN
  SELECT CASE
    WHEN NEW.batch_key IS NOT OLD.batch_key OR NEW.label IS NOT OLD.label OR NEW.manifest IS NOT OLD.manifest
      OR NEW.manifest_sha256 IS NOT OLD.manifest_sha256 OR NEW.concept_count IS NOT OLD.concept_count
      OR NEW.source_count IS NOT OLD.source_count OR NEW.question_count IS NOT OLD.question_count
      OR NEW.created_at IS NOT OLD.created_at
    THEN RAISE(ABORT, 'content_intake_batch_payload_immutable')
    WHEN OLD.status <> 'staged' OR NEW.status NOT IN ('promoted','abandoned')
    THEN RAISE(ABORT, 'content_intake_batch_transition_forbidden')
  END;
END;

-- content_library_imports: identity and manifest fixed; a published import never changes.
CREATE TRIGGER content_library_imports_protect BEFORE UPDATE ON content_library_imports
WHEN NEW.import_id IS NOT OLD.import_id OR NEW.manifest IS NOT OLD.manifest OR NEW.digest IS NOT OLD.digest
  OR NEW.submitted_by IS NOT OLD.submitted_by OR NEW.created_at IS NOT OLD.created_at OR OLD.status = 'published'
BEGIN SELECT RAISE(ABORT, 'immutable_import'); END;

-- content_concept_draft_versions: no new draft once the proposal is accepted.
CREATE TRIGGER content_concept_drafts_no_post_acceptance BEFORE INSERT ON content_concept_draft_versions
WHEN EXISTS (SELECT 1 FROM content_concept_acceptances WHERE proposal_id = NEW.proposal_id)
BEGIN SELECT RAISE(ABORT, 'concept_already_accepted'); END;

-- Rights approval is refused while any linked media asset has unresolved rights.
CREATE TRIGGER content_ai_test_review_media_rights_guard BEFORE INSERT ON content_ai_test_review_events
WHEN NEW.review_kind = 'rights' AND NEW.decision = 'approved' AND EXISTS (
  SELECT 1 FROM content_question_media_links l
  JOIN content_media_assets a ON a.media_asset_version_id = l.media_asset_version_id
  WHERE l.question_version_id = NEW.question_version_id
    AND coalesce(a.source ->> 'rightsStatus', 'unknown') NOT IN ('owned','licensed','public_domain'))
BEGIN SELECT RAISE(ABORT, 'media_rights_not_resolved'); END;

-- content_review_events: the Worker fills target_type/target_id (SQLite cannot change NEW).
-- One trigger keeps the Postgres order: target required, identity, note status, then media rights.
CREATE TRIGGER content_review_events_guard BEFORE INSERT ON content_review_events
BEGIN
  SELECT CASE
    WHEN NEW.target_type IS NULL THEN RAISE(ABORT, 'review_target_type_required')
    WHEN NEW.target_id IS NULL THEN RAISE(ABORT, 'review_target_id_required')
    WHEN NEW.target_type = 'neural_note_version' AND NEW.question_version_id IS NOT NULL
      THEN RAISE(ABORT, 'review_target_identity_mismatch')
    WHEN NEW.target_type = 'neural_note_version'
      AND (SELECT status FROM neural_canonical_note_versions WHERE id = NEW.target_id) IS NOT 'in_review'
      THEN RAISE(ABORT, 'neural_note_not_in_review')
    WHEN NEW.target_type = 'question_version' AND NEW.target_id IS NOT NEW.question_version_id
      THEN RAISE(ABORT, 'review_target_identity_mismatch')
    WHEN NEW.review_kind = 'rights' AND NEW.decision = 'approved' AND EXISTS (
      SELECT 1 FROM content_question_media_links l
      JOIN content_media_assets a ON a.media_asset_version_id = l.media_asset_version_id
      WHERE l.question_version_id = NEW.question_version_id
        AND coalesce(a.source ->> 'rightsStatus', 'unknown') NOT IN ('owned','licensed','public_domain'))
      THEN RAISE(ABORT, 'media_rights_not_resolved')
  END;
END;
-- Postgres has no update/delete trigger on content_review_events; none is added here.

-- study_sessions: question presentations are fixed once set or once any answer exists.
CREATE TRIGGER study_session_presentation_immutable BEFORE UPDATE ON study_sessions
WHEN NEW.question_presentations IS NOT OLD.question_presentations
  AND (OLD.question_presentations <> '{}' OR EXISTS (SELECT 1 FROM study_attempts WHERE session_id = OLD.id))
BEGIN SELECT RAISE(ABORT, 'immutable_session_presentation'); END;

-- study_transfer_pair_validations: only the content Admin may record one.
CREATE TRIGGER study_transfer_pair_validations_admin_only BEFORE INSERT ON study_transfer_pair_validations
WHEN NOT EXISTS (SELECT 1 FROM content_admin_account WHERE singleton = 1 AND admin_user_id = NEW.validator_id)
BEGIN SELECT RAISE(ABORT, 'content_admin_required'); END;`);
  return `${out.join('\n')}\n`;
}

function main() {
  const check = process.argv.includes('--check');
  const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const { sql, jsChecks, report } = buildSchema(snapshot);
  const guards = buildGuards();
  const checks = `${JSON.stringify({ generatedFrom: 'ops/d1-content/postgres-schema-snapshot.json', capturedAt: snapshot.capturedAt, regexChecks: jsChecks, checksToWorker: report.checksToWorker, workerDuties: WORKER_DUTIES, replacedTables: REPLACED, droppedForeignKeys: report.fksDropped, skippedIndexes: report.indexesSkipped, skippedDefaults: report.defaultsSkipped }, null, 2)}\n`;
  const files = { '0001_content_schema.sql': sql, '0002_content_guards.sql': guards, 'worker-checks.json': checks };
  if (check) {
    const stale = Object.entries(files).filter(([f, body]) => !existsSync(join(outDir, f)) || readFileSync(join(outDir, f), 'utf8') !== body).map(([f]) => f);
    if (stale.length) { console.error(`D1 content schema out of date: ${stale.join(', ')}. Run node ops/d1-content/build-d1-schema.js`); process.exit(1); }
    console.log('D1 content schema up to date.');
    return;
  }
  mkdirSync(outDir, { recursive: true });
  for (const [f, body] of Object.entries(files)) writeFileSync(join(outDir, f), body);
  console.log(JSON.stringify({ tables: report.tables, columns: report.columns, checksTranslated: report.checksTranslated, regexChecksForWorker: jsChecks.length, checksToWorker: report.checksToWorker.length, fksKept: report.fksKept, fksDropped: report.fksDropped.length, indexes: report.indexes, indexesSkipped: report.indexesSkipped.length, defaultsSkipped: report.defaultsSkipped.length }, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
