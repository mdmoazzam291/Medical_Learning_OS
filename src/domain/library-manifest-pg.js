// Port of the Postgres manifest checks content_library_validate_v1 →
// content_library_validate_legacy_v1 (+ content_library_fields/strings/facets/answer/
// signature and question_intelligence_validate_v1). The content-library edge function
// runs the JavaScript validateImport first and Postgres second, so the Worker runs both:
// a manifest is accepted only if both accept it. Error codes are the Postgres ones.
// Input must come from parsePgJson so numbers keep their stored form.
import { PgNumber, pgJsonbText } from './pg-jsonb.js';
import { contentLibraryText } from './d1-content.js';
import { pgTextCompare } from './review-targets.js';
import { SUBJECTS } from './content-library.js';

export class ManifestError extends Error {}
const fail = (code) => { throw new ManifestError(code); };
const ID = /^[a-zA-Z0-9:_@.\-]{1,160}$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FACETS = ['subjects', 'systems', 'organs', 'domains', 'tasks'];
const NON_TEXT = new Set(['schemaVersion', 'year', 'url', 'concepts', 'sources', 'questions', 'notes', 'noteQuestionLinks', 'aliases', 'subjectTags', 'classification', 'options', 'conceptLinks', 'sourceIds', 'origins', 'provenance', ...FACETS]);
const enc = new TextEncoder();

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof PgNumber);
const isNum = (v) => typeof v === 'number' || v instanceof PgNumber;
const numText = (v) => (v instanceof PgNumber ? v.text : String(v));
// x->>'k': text of a JSON value (strings unquoted, null → SQL NULL).
const asText = (v) => (v === undefined || v === null ? null : typeof v === 'string' ? v : isNum(v) ? numText(v) : typeof v === 'boolean' ? String(v) : pgJsonbText(v));
// char_length(btrim(coalesce(x,''))): btrim removes spaces only; length in characters.
const btrimLen = (v) => [...String(v ?? '').replace(/^ +| +$/g, '')].length;
const between = (v, lo, hi) => { const n = btrimLen(v); return n >= lo && n <= hi; };
const idOk = (v) => ID.test(asText(v) ?? '');

export function fields(value, keys) {
  if (!isObj(value)) fail('invalid_fields');
  const have = Object.keys(value).sort(); const want = [...keys].sort();
  if (have.length !== want.length || have.some((k, i) => k !== want[i])) fail('invalid_fields');
  for (const k of keys) if (!NON_TEXT.has(k) && typeof value[k] !== 'string') fail('text_required');
}
export function strings(value) {
  if (!Array.isArray(value) || value.length > 200) fail('array_invalid');
  if (value.some((x) => typeof x !== 'string' || !between(x, 1, 240)) || new Set(value).size !== value.length) fail('array_invalid');
}
export function facets(value) {
  fields(value, FACETS);
  for (const f of FACETS) {
    strings(value[f]);
    if (value[f].some((x) => !SLUG.test(x))) fail('category_invalid');
  }
  if (value.subjects.some((x) => !SUBJECTS.includes(x))) fail('subject_invalid');
}
export function libraryAnswer(q) {
  const o = (Array.isArray(q.options) ? q.options : []).find((x) => isObj(x) && asText(x.optionId) === asText(q.answerOptionId));
  return o ? contentLibraryText(asText(o.text) ?? '') : null;
}
// content_library_signature: jsonb_build_array(text(stem), options' texts sorted by collation)::text
export function librarySignature(q) {
  const opts = (q.options ?? []).map((o) => contentLibraryText(asText(o.text) ?? '')).sort(pgTextCompare);
  return pgJsonbText([contentLibraryText(asText(q.stem) ?? ''), opts.length ? opts : null]);
}

const TASKS = ['recall', 'classification', 'mechanism', 'etiology', 'risk-factor', 'association', 'clinical-feature', 'diagnosis', 'differential', 'localization', 'investigation-selection', 'interpretation', 'next-best-step', 'treatment-selection', 'emergency-priority', 'treatment-sequence', 'complication', 'prognosis', 'prevention-screening', 'drug-safety', 'quantitative-reasoning', 'evidence-interpretation', 'ethics-communication-safety', 'longitudinal-management'];
const QUALIFIERS = ['initial', 'confirmatory', 'most-accurate', 'reference-standard', 'definitive', 'first-line', 'drug-choice', 'treatment-failure', 'follow-up', 'special-population', 'adverse-effect', 'contraindication', 'interaction', 'discriminating-clue', 'except', 'most-common'];
const PRESENTATIONS = ['one-line', 'clinical-vignette', 'experimental-vignette', 'chart', 'lab-panel', 'graph', 'table', 'image', 'ecg-tracing', 'histology', 'audio', 'video', 'sequential-case'];
const MEDIA = ['image', 'ecg-tracing', 'histology', 'audio', 'video', 'sequential-case'];
const CHECKS = ['decision-facts', 'polarity-timing', 'options-key', 'media-units', 'task-qualifiers', 'distractor-logic', 'reasoning-demand', 'no-answer-leakage'];
function ifields(value, keys) {
  if (!isObj(value)) fail('intelligence_fields_invalid');
  const have = Object.keys(value).sort(); const want = [...keys].sort();
  if (have.length !== want.length || have.some((k, i) => k !== want[i])) fail('intelligence_fields_invalid');
}
const jsonEq = (a, b) => pgJsonbText(a ?? null) === pgJsonbText(b ?? null);

// question_intelligence_validate_v1(p_q, p_m)
export function validateIntelligencePg(q, m) {
  const v = asText(q.questionVersionId) ?? `${asText(q.questionId)}@1`;
  ifields(m, ['primaryTask', 'qualifiers', 'presentation', 'responseFormat', 'reasoningOperations', 'sourceQuestionVersionId', 'derivatives']);
  if (!TASKS.includes(asText(m.primaryTask) ?? '') || asText(m.responseFormat) !== 'single-best-answer') fail('unsupported_task_or_response');
  for (const k of ['qualifiers', 'presentation', 'reasoningOperations']) { strings(m[k]); if (m[k].length > 40) fail('intelligence_tags_invalid'); }
  if (m.qualifiers.some((x) => !QUALIFIERS.includes(x)) || m.presentation.some((x) => !PRESENTATIONS.includes(x))) fail('intelligence_tags_invalid');
  if (asText(m.sourceQuestionVersionId) !== v) fail('stale_source_version');
  if (!Array.isArray(m.derivatives) || m.derivatives.length > 10) fail('derivatives_invalid');
  if (m.derivatives.length > 0 && m.presentation.some((x) => MEDIA.includes(x))) fail('media_derivative_requires_asset_contract');
  if (new Set(m.derivatives.map((d) => asText(d?.variantId))).size !== m.derivatives.length) fail('variant_identity_invalid');
  const stem = asText(q.stem) ?? '';
  for (const d of m.derivatives) {
    ifields(d, ['variantId', 'version', 'representation', 'sourceQuestionVersionId', 'stem', 'options', 'answerOptionId', 'protectedFacts', 'removedFacts', 'validationChecks']);
    const ver = isNum(d.version) ? numText(d.version) : '';
    if (!idOk(d.variantId) || !isNum(d.version) || !/^[0-9]+$/.test(ver) || Number(ver) < 1 || Number(ver) > 9007199254740991) fail('variant_identity_invalid');
    if (!['concise-practice', 'revision-cue'].includes(asText(d.representation) ?? '') || asText(d.sourceQuestionVersionId) !== v || typeof d.stem !== 'string' || !between(d.stem, 1, 100000)) fail('variant_invalid');
    if (!jsonEq(d.options, q.options) || asText(d.answerOptionId) !== asText(q.answerOptionId)) fail('variant_options_key_changed');
    strings(d.protectedFacts);
    if (d.protectedFacts.length < 1 || d.protectedFacts.length > 40 || d.protectedFacts.some((f) => !stem.includes(f) || !d.stem.includes(f))) fail('protected_fact_lost');
    if (!Array.isArray(d.removedFacts) || d.removedFacts.length > 100) fail('removal_evidence_invalid');
    for (const f of d.removedFacts) {
      ifields(f, ['text', 'reason']);
      if (typeof f.text !== 'string' || typeof f.reason !== 'string' || !between(f.text, 1, 4000) || !between(f.reason, 1, 4000) || !stem.includes(f.text)) fail('removal_evidence_invalid');
    }
    ifields(d.validationChecks, CHECKS);
    for (const k of CHECKS) {
      const c = d.validationChecks[k]; ifields(c, ['passed', 'evidence']);
      if (c.passed !== true || typeof c.evidence !== 'string' || !between(c.evidence, 1, 4000)) fail('compression_gate_failed');
    }
  }
}

function validateLegacy(m) {
  fields(m, ['schemaVersion', 'importId', 'concepts', 'sources', 'questions', 'notes', 'noteQuestionLinks']);
  if (!(isNum(m.schemaVersion) && Number(numText(m.schemaVersion)) === 1) || !idOk(m.importId)) fail('manifest_invalid');
  for (const k of ['concepts', 'sources', 'questions', 'notes', 'noteQuestionLinks']) {
    const lim = k === 'noteQuestionLinks' ? 500 : (k === 'concepts' || k === 'sources') ? 200 : 100;
    if (!Array.isArray(m[k]) || m[k].length > lim) fail('batch_size_invalid');
  }
  if (m.questions.length + m.notes.length === 0 || enc.encode(pgJsonbText(m)).length > 1048576) fail('empty_or_oversized_import');
  for (const x of m.concepts) {
    fields(x, ['conceptId', 'label', 'aliases', 'subjectTags', 'classification']);
    if (!idOk(x.conceptId) || !between(x.label, 1, 240)) fail('concept_invalid');
    strings(x.aliases); strings(x.subjectTags); facets(x.classification);
  }
  for (const x of m.sources) {
    fields(x, ['sourceId', 'title', 'url', 'version', 'evidence']);
    const urlBad = x.url !== null && !/^https:\/\/[^ /]+/.test(asText(x.url) ?? '');
    if (!idOk(x.sourceId) || !between(x.title, 1, 500) || !between(x.version, 1, 300) || !between(x.evidence, 1, 4000) || urlBad) fail('source_invalid');
  }
  for (const x of m.questions) {
    fields(x, ['questionId', 'stem', 'options', 'answerOptionId', 'explanation', 'conceptLinks', 'sourceIds', 'origins', 'classification']);
    if (!idOk(x.questionId) || !between(x.stem, 1, 100000) || !between(x.explanation, 1, 100000) || !Array.isArray(x.options) || x.options.length < 2 || x.options.length > 10) fail('question_invalid');
    for (const o of x.options) { fields(o, ['optionId', 'text']); if (!idOk(o.optionId) || !between(o.text, 1, 20000)) fail('option_invalid'); }
    if (new Set(x.options.map((o) => o.optionId)).size !== x.options.length || new Set(x.options.map((o) => contentLibraryText(o.text))).size !== x.options.length || libraryAnswer(x) === null) fail('answer_invalid');
    if (!Array.isArray(x.conceptLinks) || x.conceptLinks.length < 1 || x.conceptLinks.length > 50 || x.conceptLinks.filter((l) => asText(l?.role) === 'primary').length !== 1) fail('primary_concept_required');
    for (const o of x.conceptLinks) { fields(o, ['conceptId', 'role']); if (!idOk(o.conceptId) || !['primary', 'secondary', 'prerequisite', 'distractor'].includes(asText(o.role) ?? '')) fail('concept_link_invalid'); }
    strings(x.sourceIds); if (x.sourceIds.length === 0) fail('source_required');
    facets(x.classification);
    if (!Array.isArray(x.origins) || x.origins.length > 100) fail('origins_invalid');
    for (const o of x.origins) {
      if (asText(o?.kind) === 'pyq') {
        fields(o, ['kind', 'examId', 'year', 'session', 'evidence']);
        const y = isNum(o.year) ? numText(o.year) : '';
        if (!idOk(o.examId) || !isNum(o.year) || !/^[0-9]{4}$/.test(y) || Number(y) < 1900 || Number(y) > 2100 || !between(o.session, 1, 200)) fail('pyq_invalid');
      } else if (asText(o?.kind) === 'platform') {
        fields(o, ['kind', 'platformId', 'edition', 'evidence']);
        if (!SLUG.test(o.platformId) || !between(o.edition, 1, 200)) fail('platform_invalid');
      } else fail('origin_invalid');
      if (!between(o.evidence, 1, 4000)) fail('origin_evidence_required');
    }
  }
  for (const x of m.notes) {
    fields(x, ['noteId', 'conceptId', 'title', 'bodyMarkdown', 'sourceIds', 'provenance']);
    if (!idOk(x.noteId) || !idOk(x.conceptId) || !between(x.title, 1, 300) || !between(x.bodyMarkdown, 1, 100000)) fail('note_invalid');
    strings(x.sourceIds); if (x.sourceIds.length === 0) fail('source_required');
    fields(x.provenance, ['kind', 'evidence']);
    if (!['ai_generated_original', 'licensed_adaptation'].includes(x.provenance.kind) || !between(x.provenance.evidence, 1, 2000)) fail('note_provenance_invalid');
    if (!m.noteQuestionLinks.some((l) => asText(l?.noteId) === x.noteId)) fail('note_question_link_required');
  }
  for (const x of m.noteQuestionLinks) {
    fields(x, ['noteId', 'questionId', 'relation', 'section']);
    if (!m.notes.some((n) => n.noteId === x.noteId) || !idOk(x.questionId) || !['explains', 'contrasts', 'prerequisite'].includes(x.relation) || typeof x.section !== 'string' || [...x.section].length > 300) fail('note_link_invalid');
  }
  for (const [k, f] of [['concepts', 'conceptId'], ['sources', 'sourceId'], ['questions', 'questionId'], ['notes', 'noteId']]) {
    if (new Set(m[k].map((x) => asText(x[f]))).size !== m[k].length) fail('duplicate_identifier');
  }
  const seen = new Map();
  for (const q of m.questions) {
    const s = librarySignature(q); const a = libraryAnswer(q);
    if (seen.has(s) && seen.get(s).some((b) => b !== a)) fail('answer_conflict');
    seen.set(s, [...(seen.get(s) ?? []), a]);
  }
}

// content_library_validate_v1
export function validateManifestPg(m) {
  if (isObj(m) && isNum(m.schemaVersion) && Number(numText(m.schemaVersion)) === 1 && numText(m.schemaVersion) === '1') return validateLegacy(m);
  if (!isObj(m) || !(isNum(m.schemaVersion) && Number(numText(m.schemaVersion)) === 2) || enc.encode(pgJsonbText(m)).length > 1048576) fail('schema_version_invalid');
  for (const q of Array.isArray(m.questions) ? m.questions : []) {
    if (isObj(q) && Object.hasOwn(q, 'intelligence')) {
      validateIntelligencePg(q, q.intelligence);
      if (q.intelligence.presentation.some((x) => MEDIA.includes(x))) fail('media_import_requires_asset_contract');
    }
  }
  const questions = (Array.isArray(m.questions) ? m.questions : []).map((q) => (isObj(q) ? Object.fromEntries(Object.entries(q).filter(([k]) => k !== 'intelligence')) : q));
  return validateLegacy({ ...m, schemaVersion: 1, questions });
}
