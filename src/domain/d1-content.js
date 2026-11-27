// Content database on SQLite/D1 (step 20, owner decision 2026-11-27).
// Rules the Postgres database enforced that SQLite cannot, so the Worker must
// apply them before every write. Pure functions: no database client, identity provider or HTTP here.

// Postgres regex -> JavaScript. Postgres ARE syntax used by the content
// constraints is JavaScript-compatible apart from POSIX classes.
export function compilePostgresRegex(pattern) {
  const js = pattern.replace(/\[\[:cntrl:\]\]/g, '[\\p{Cc}]');
  return new RegExp(js, 'u');
}

// Applies the regex rules from the generated worker-checks.json (see ops/d1-content).
// A null value passes (Postgres: a regex on NULL is NULL, and CHECK accepts NULL).
export function regexViolations(table, row, regexChecks) {
  const out = [];
  for (const rule of regexChecks) {
    if (rule.table !== table) continue;
    const value = row[rule.column];
    if (value == null) continue;
    const matches = compilePostgresRegex(rule.pattern).test(String(value));
    if (matches !== rule.mustMatch) out.push(rule.constraint);
  }
  return out;
}

// public.content_library_text: lower(btrim(regexp_replace(text, '\s+', ' ', 'g'))).
// Measured on production Postgres (2026-11-27): \s matches ASCII whitespace and the
// Unicode spaces below (NEL, NBSP, U+1680, U+2000-200A, U+2028/2029, U+202F, U+205F,
// U+3000) but NOT U+FEFF; lower() equals JavaScript toLowerCase (final sigma, İ, ẞ checked).
export const PG_WHITESPACE = /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g;
export function contentLibraryText(text) {
  return String(text).replace(PG_WHITESPACE, ' ').replace(/^ +| +$/g, '').toLowerCase();
}

// public.concept_identity_name_set_v1: normalised label + aliases, distinct, non-blank.
export function identityNameSet(doc) {
  const names = [];
  if (doc && doc.label != null) names.push(String(doc.label));
  const aliases = doc && Array.isArray(doc.aliases) ? doc.aliases : [];
  for (const a of aliases) if (a != null) names.push(typeof a === 'string' ? a : JSON.stringify(a));
  const set = new Set();
  for (const n of names) {
    if (n.replace(/^ +| +$/g, '') === '') continue;
    set.add(contentLibraryText(n));
  }
  return [...set].sort();
}

// Replaces the Postgres AFTER INSERT trigger concept_identity_names_refresh_v1.
// Returns statements to run in the SAME D1 batch as the acceptance/revision insert,
// so the name index can never disagree with the accepted identity.
export function identityNameStatements(conceptId, doc) {
  const statements = [{ sql: 'DELETE FROM content_concept_identity_names WHERE concept_id = ?', params: [conceptId] }];
  for (const name of identityNameSet(doc)) {
    statements.push({ sql: 'INSERT INTO content_concept_identity_names (concept_id, name_norm) VALUES (?, ?)', params: [conceptId, name] });
  }
  return statements;
}

// Replaces public.content_review_fill_target_identity (BEFORE INSERT). Returns a
// new row; throws the Postgres error message when the target cannot be filled.
export function fillReviewTarget(row) {
  const next = { ...row };
  if (next.target_type == null) {
    if (next.question_version_id != null) next.target_type = 'question_version';
    else throw new Error('review_target_type_required');
  }
  if (next.target_id == null) {
    if (next.target_type === 'question_version' && next.question_version_id != null) next.target_id = next.question_version_id;
    else throw new Error('review_target_id_required');
  }
  return next;
}

// D1 stores timestamps as UTC ISO-8601 text with milliseconds so text order is
// time order. Converts Postgres timestamptz output (e.g. '2026-11-17 13:45:00.123456+00')
// during the copy. Microseconds beyond milliseconds are truncated, never rounded up.
export function toD1Timestamp(value) {
  if (value == null) return null;
  const s = String(value).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$/);
  if (!m) throw new Error(`unrecognised_timestamp:${s}`);
  const frac = (m[3] || '').padEnd(3, '0').slice(0, 3);
  let zone = m[4] || 'Z';
  if (zone !== 'Z') { zone = zone.length === 3 ? `${zone}:00` : zone.replace(/^([+-]\d{2})(\d{2})$/, '$1:$2'); }
  const ms = Date.parse(`${m[1]}T${m[2]}.${frac}${zone}`);
  if (Number.isNaN(ms)) throw new Error(`unrecognised_timestamp:${s}`);
  return new Date(ms).toISOString();
}

// Converts one Postgres row (as JSON from to_jsonb) to the D1 row shape using the
// snapshot column types: jsonb and arrays become JSON text, booleans 0/1, timestamps ISO.
export function toD1Row(row, columns) {
  const out = {};
  for (const c of columns) {
    const v = row[c.n];
    if (v == null) { out[c.n] = null; continue; }
    if (c.ty === 'jsonb' || c.ty.endsWith('[]')) out[c.n] = JSON.stringify(v);
    else if (c.ty === 'boolean') out[c.n] = v ? 1 : 0;
    else if (c.ty.startsWith('timestamp')) out[c.n] = toD1Timestamp(v);
    else if (c.ty === 'integer' || c.ty === 'bigint' || c.ty === 'smallint') out[c.n] = Number(v);
    else out[c.n] = String(v);
  }
  return out;
}
