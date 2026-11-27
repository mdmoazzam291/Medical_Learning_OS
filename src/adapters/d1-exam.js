// Exam simulator data on D1 (step 20, ADR-173). Same results and errors as Postgres:
//   mockReadiness / assembleMock            exam_mock_readiness / exam_assemble_mock
//   mockTestReadiness / assembleTestMock    exam_mock_test_readiness / exam_assemble_test_mock
//   createRun / applyTransition             exam_create_run / exam_apply_transition
//   examDnaObservations                     exam_dna_observations
// Where Postgres raises, these throw ExamError with the Postgres message (study-api maps some
// messages to codes). Comparisons that Postgres makes with `<>` on possibly-NULL values follow
// SQL's three-valued logic (a NULL side is not a mismatch). Checked by
// scripts/d1-exam-parity-db-check.js.
import { pgJsonbText, pgJsonbSha256, sha256Hex } from '../domain/pg-jsonb.js';
import { pgTextCompare, mediaReviewTarget, questionReviewSha256 } from '../domain/review-targets.js';
import { readCatalog } from './d1-catalog.js';
import { loadMediaLinks } from './d1-reviews.js';
import { studyInternals as h, asJsonb } from './d1-study.js';

const { isObj, txt, key, keyText, asRpc, doc, iso, st, first, rows, assertion, stampOf } = h;
export class ExamError extends Error { constructor(code) { super(code); this.code = code; } }
const raise = (code) => { throw new ExamError(code); };
class Retry extends Error {}
const btrim = (s) => (s == null ? null : String(s).replace(/^ +| +$/g, ''));
const len = (s) => [...String(s ?? '')].length;
const ne = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && a !== b; // `<>` is true
const nonEmpty = (v) => v !== null && v !== '';
function uuid(value) {
  if (value === null || value === undefined) return null;
  let t = String(value).trim();
  if (t.startsWith('{') && t.endsWith('}')) t = t.slice(1, -1);
  if (!/^[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){7}$/.test(t)) raise('invalid input syntax for type uuid');
  const x = t.replace(/-/g, '').toLowerCase();
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
function instant(value) {
  if (value === null || value === undefined) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) raise('invalid input syntax for type timestamp with time zone');
  return d;
}
async function commit(db, statements) {
  try { await db.batch(statements); } catch (error) {
    const m = String(error?.message ?? error);
    if (m.includes('batch_assertion_failed') || m.includes('UNIQUE constraint failed')) throw new Retry(m);
    raise('write_failed');
  }
}
async function serialised(code, attempt) {
  for (let i = 0; i < 2; i += 1) { try { return await attempt(); } catch (e) { if (!(e instanceof Retry)) throw e; } }
  return raise(code);
}

// ---- rule set and catalog ------------------------------------------------------------------------
async function verifiedRule(db, ruleSetId) {
  if (len(btrim(ruleSetId ?? '')) < 1) raise('exam_rule_set_required');
  const rule = await first(db, "SELECT * FROM exam_rule_sets WHERE rule_set_id = ? AND verification_status = 'verified'", btrim(ruleSetId));
  if (!rule) raise('exam_rule_set_not_available');
  const meta = await first(db, 'SELECT version FROM catalog_meta WHERE id = 1');
  if (!meta) raise('study_catalog_unavailable');
  return { rule, catalogVersion: meta.version };
}
// The shared question filter of the four readiness/assembly functions (jsonb ->> semantics).
function playable(q) {
  return nonEmpty(keyText(q, 'questionId')) && nonEmpty(keyText(q, 'questionVersionId')) && nonEmpty(keyText(q, 'answerOptionId'))
    && Array.isArray(key(q, 'options')) && q.options.length >= 2
    && (key(q, 'conceptLinks') === undefined ? [] : key(q, 'conceptLinks')).some((l) => keyText(l, 'role') === 'primary' && nonEmpty(keyText(l, 'conceptId')));
}
const published = (q) => keyText(q, 'status') === 'published' && nonEmpty(keyText(q, 'publishedAt'));
const versionNumber = (q) => { const t = keyText(q, 'version'); return t !== null && /^[0-9]+$/.test(t) ? Number(t) : 0; };
// row_number() over (partition by questionId order by [class,] version desc, questionVersionId desc) = 1
function latestPerQuestion(items, classRank = () => 0) {
  const best = new Map();
  for (const it of items) {
    const k = keyText(it.q, 'questionId'); const cur = best.get(k);
    const better = !cur || classRank(it) < classRank(cur) || (classRank(it) === classRank(cur) && (versionNumber(it.q) > versionNumber(cur.q)
      || (versionNumber(it.q) === versionNumber(cur.q) && pgTextCompare(keyText(it.q, 'questionVersionId'), keyText(cur.q, 'questionVersionId')) > 0)));
    if (better) best.set(k, it);
  }
  return [...best.values()];
}
async function seededChoice(items, seed, required) {
  const keyed = await Promise.all(items.map(async (it) => ({ it, qv: keyText(it.q, 'questionVersionId'), hash: await sha256Hex(`${btrim(seed)}:${keyText(it.q, 'questionVersionId')}`) })));
  keyed.sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0) || pgTextCompare(a.qv, b.qv));
  return keyed.slice(0, required);
}
function seedOk(seed) { if (len(btrim(seed ?? '')) < 8 || len(seed) > 200) raise('invalid_exam_assembly_seed'); }

// ---- exam_mock_readiness / exam_assemble_mock -------------------------------------------------------
async function productionPool(db) {
  const { body } = await readCatalog(db);
  return latestPerQuestion((body.questions ?? []).filter((q) => published(q) && playable(q)).map((q) => ({ q })));
}
export async function mockReadiness(db, { ruleSetId }) {
  const { rule, catalogVersion } = await verifiedRule(db, ruleSetId);
  const eligible = (await productionPool(db)).length;
  const shortage = Math.max(0, rule.total_questions - eligible);
  return asRpc({ contractId: 'exam-mock-readiness-v1', ruleSetId: rule.rule_set_id, examId: rule.exam_id, ruleSetSha256: rule.rule_set_sha256, catalogVersion,
    requiredUniqueQuestions: rule.total_questions, eligibleUniqueQuestions: eligible, shortage, ready: shortage === 0,
    blockers: shortage > 0 ? ['insufficient-unique-published-questions'] : [],
    eligibility: { policyId: 'published-distinct-question-v1', publishedOnly: true, publicationGateCarriesReviewAssurance: true, distinctStableQuestionIdsRequired: true, multiplePublishedVersionsCountOnce: true },
    assembly: { policyId: 'distinct-published-randomized-v1', contentMixFidelity: 'unstratified-reviewed-pool', examBlueprintFidelity: false,
      note: 'Timing and navigation can be rule-faithful even when content-mix blueprint fidelity is not established.' } });
}
export async function assembleMock(db, { ruleSetId, seed }) {
  if (len(btrim(ruleSetId ?? '')) < 1) raise('exam_rule_set_required');
  seedOk(seed);
  const { rule, catalogVersion } = await verifiedRule(db, ruleSetId);
  const chosen = await seededChoice(await productionPool(db), seed, rule.total_questions);
  const base = { contractId: 'exam-mock-assembly-v1', ruleSetId: rule.rule_set_id, examId: rule.exam_id, catalogVersion, policyId: 'distinct-published-randomized-v1' };
  if (chosen.length < rule.total_questions) {
    return asRpc({ ...base, ready: false, requiredUniqueQuestions: rule.total_questions, assembledQuestions: chosen.length, shortage: rule.total_questions - chosen.length,
      questionVersionIds: [], blockers: ['insufficient-unique-published-questions'], examBlueprintFidelity: false });
  }
  return asRpc({ ...base, ruleSetSha256: rule.rule_set_sha256, ready: true, requiredUniqueQuestions: rule.total_questions, assembledQuestions: chosen.length, shortage: 0,
    questionVersionIds: chosen.map((c) => c.qv).sort(pgTextCompare), examBlueprintFidelity: false, contentMixFidelity: 'unstratified-reviewed-pool' });
}

// ---- internal test pool: human-published plus AI-test-reviewed in_review questions ------------------
async function testPool(db) {
  const { body } = await readCatalog(db);
  const events = await rows(db, "SELECT question_version_id, review_kind, decision, target_sha256 FROM content_ai_test_review_events WHERE policy_id = 'ai-test-review-v1'");
  const byQuestion = new Map(); for (const e of events) { if (!byQuestion.has(e.question_version_id)) byQuestion.set(e.question_version_id, []); byQuestion.get(e.question_version_id).push(e); }
  const items = [];
  for (const q of (body.questions ?? []).filter(playable)) {
    let cls = null;
    if (published(q)) cls = 'human_published';
    else if (keyText(q, 'status') === 'in_review') {
      const mine = byQuestion.get(keyText(q, 'questionVersionId')) ?? [];
      let matching = 0;
      for (const e of mine.filter((x) => x.decision === 'approved')) {
        // current_review_target_sha256 (raises, as in Postgres, if the target cannot be built)
        let sha;
        try { sha = await questionReviewSha256(q, body.sources, mediaReviewTarget(await loadMediaLinks(db, q.questionVersionId), e.review_kind), e.review_kind); } catch (err) { raise(String(err?.message ?? 'review_target_failed')); }
        if (e.target_sha256 === sha) matching += 1;
      }
      if (matching === 3 && !mine.some((x) => x.decision === 'rejected')) cls = 'ai_test_only';
    }
    if (cls) items.push({ q, cls });
  }
  return latestPerQuestion(items, (it) => (it.cls === 'human_published' ? 0 : 1));
}
export async function mockTestReadiness(db, { ruleSetId }) {
  const { rule, catalogVersion } = await verifiedRule(db, ruleSetId);
  const pool = await testPool(db);
  const human = pool.filter((p) => p.cls === 'human_published').length; const ai = pool.length - human;
  const shortage = Math.max(0, rule.total_questions - pool.length);
  return asRpc({ contractId: 'exam-mock-test-readiness-v1', ruleSetId: rule.rule_set_id, examId: rule.exam_id, catalogVersion, requiredUniqueQuestions: rule.total_questions,
    humanPublishedUniqueQuestions: human, aiTestOnlyUniqueQuestions: ai, eligibleUniqueQuestions: pool.length, shortage, ready: shortage === 0, testingOnly: true,
    productionReadinessUnaffected: true, productionPublicationRequiresHumanReview: true, blockers: shortage > 0 ? ['insufficient-internal-test-eligible-questions'] : [] });
}
export async function assembleTestMock(db, { ruleSetId, seed }) {
  if (len(btrim(ruleSetId ?? '')) < 1) raise('exam_rule_set_required');
  seedOk(seed);
  const { rule, catalogVersion } = await verifiedRule(db, ruleSetId);
  const chosen = await seededChoice(await testPool(db), seed, rule.total_questions);
  const base = { contractId: 'exam-mock-test-assembly-v1', ruleSetId: rule.rule_set_id, examId: rule.exam_id, catalogVersion, policyId: 'human-published-plus-ai-test-reviewed-v1' };
  if (chosen.length < rule.total_questions) {
    return asRpc({ ...base, ready: false, testingOnly: true, productionEquivalent: false, requiredUniqueQuestions: rule.total_questions, assembledQuestions: chosen.length,
      shortage: rule.total_questions - chosen.length, questionVersionIds: [], blockers: ['insufficient-internal-test-eligible-questions'], examBlueprintFidelity: false });
  }
  return asRpc({ ...base, ruleSetSha256: rule.rule_set_sha256, ready: true, testingOnly: true, productionEquivalent: false, productionPublicationRequiresHumanReview: true,
    requiredUniqueQuestions: rule.total_questions, assembledQuestions: chosen.length, aiTestOnlyQuestions: chosen.filter((c) => c.it.cls === 'ai_test_only').length, shortage: 0,
    questionVersionIds: chosen.map((c) => c.qv).sort(pgTextCompare), examBlueprintFidelity: false, contentMixFidelity: 'exam-priority-planned-not-yet-validated' });
}

// ---- exam_create_run -------------------------------------------------------------------------------
const runReceipt = (run, revision, status, state, idempotent) => asRpc({ runId: run, revision, status, state, idempotent });
export async function createRun(db, { learner, run, examId, ruleSetId, engineId, state, startedAt, scheduledEndAt, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner); const r = uuid(run); const s = asJsonb(state) ?? null;
  const started = instant(startedAt); const end = instant(scheduledEndAt);
  if (l === null || r === null) raise('exam_run_identity_required');
  if (len(btrim(examId ?? '')) < 1 || len(btrim(ruleSetId ?? '')) < 1 || len(btrim(engineId ?? '')) < 1) raise('exam_run_config_required');
  if (!isObj(s) || ne(keyText(s, 'runId'), r) || ne(keyText(s, 'ruleSetId'), ruleSetId) || ne(keyText(s, 'engineId'), engineId) || ne(keyText(s, 'status'), 'in_progress') || key(s, 'answerKey') !== undefined) raise('invalid_exam_run_state');
  if (started !== null && end !== null && end <= started) raise('invalid_exam_run_schedule');
  return serialised('exam_run_already_open', async () => {
    const existing = await first(db, 'SELECT * FROM exam_runs WHERE id = ?', r);
    if (existing) {
      if (existing.learner_id === l && existing.rule_set_id === ruleSetId && existing.engine_id === engineId) return runReceipt(existing.id, existing.state_revision, existing.status, doc(existing.state), true);
      raise('exam_run_id_collision');
    }
    if (await first(db, "SELECT 1 AS x FROM exam_runs WHERE learner_id = ? AND status = 'in_progress'", l)) raise('exam_run_already_open');
    const hash = await pgJsonbSha256({ eventType: 'run.created', state: s });
    const at = iso(started);
    await commit(db, [
      st(db, `INSERT INTO exam_runs (id, learner_id, exam_id, rule_set_id, engine_id, status, state_revision, state, started_at, scheduled_end_at, completed_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'in_progress', 0, ?, ?, ?, NULL, ?, ?)`, r, l, btrim(examId), btrim(ruleSetId), btrim(engineId), pgJsonbText(s), at, iso(end), at, at),
      st(db, `INSERT INTO exam_run_events (id, run_id, learner_id, request_key, revision_after, event_type, event, transition_sha256, occurred_at, recorded_at)
        VALUES (?, ?, ?, 'run:create', 0, 'run.created', ?, ?, ?, ?)`, newId(), r, l, pgJsonbText({ examId: btrim(examId), ruleSetId: btrim(ruleSetId), engineId: btrim(engineId) }), hash, at, iso(now)),
    ]);
    return runReceipt(r, 0, 'in_progress', s, false);
  });
}

// ---- exam_apply_transition -------------------------------------------------------------------------
const EVENT_TYPES = ['answer.set', 'review.set', 'clock.advanced', 'run.completed', 'run.cancelled'];
export async function applyTransition(db, { learner, run, requestKey, expectedRevision, eventType, event, nextState, occurredAt, completionReceipt = null, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = uuid(learner); const r = uuid(run);
  const ev = asJsonb(event) ?? null; const next = asJsonb(nextState) ?? null; const receipt = completionReceipt == null ? null : asJsonb(completionReceipt);
  const occurred = instant(occurredAt);
  if (l === null || r === null) raise('exam_run_identity_required');
  const reqKey = btrim(requestKey ?? '');
  if (!(len(reqKey) >= 1 && len(reqKey) <= 200)) raise('invalid_request_key');
  if (expectedRevision !== null && expectedRevision !== undefined && expectedRevision < 0) raise('invalid_expected_revision');
  if (!EVENT_TYPES.includes(eventType)) raise('invalid_exam_event_type');
  if (!isObj(ev) || !isObj(next)) raise('invalid_exam_transition_payload');
  return serialised('exam_revision_conflict', async () => {
    const run0 = await first(db, 'SELECT * FROM exam_runs WHERE id = ? AND learner_id = ?', r, l);
    if (!run0) raise('exam_run_not_found');
    if (ne(keyText(next, 'runId'), r) || ne(keyText(next, 'ruleSetId'), run0.rule_set_id) || ne(keyText(next, 'engineId'), run0.engine_id) || key(next, 'answerKey') !== undefined) raise('invalid_exam_next_state');
    const hash = await pgJsonbSha256({ eventType, event: ev, nextState: next, completionReceipt: receipt });
    const existing = await first(db, 'SELECT transition_sha256 FROM exam_run_events WHERE run_id = ? AND request_key = ?', r, reqKey);
    if (existing) {
      if (existing.transition_sha256 !== hash) raise('exam_request_key_collision');
      return runReceipt(run0.id, run0.state_revision, run0.status, doc(run0.state), true);
    }
    if (run0.status !== 'in_progress') raise('exam_run_not_open');
    if (ne(run0.state_revision, expectedRevision)) raise('exam_revision_conflict');
    if (occurred !== null && occurred < new Date(run0.started_at)) raise('exam_event_before_start');
    const status = keyText(next, 'status');
    const castCompleted = () => { const t = keyText(next, 'completedAt'); return t === null || t === '' ? null : instant(t); };
    let completed;
    if (eventType === 'run.completed') {
      if (ne(status, 'completed') || !isObj(receipt) || ne(keyText(receipt, 'runId'), r) || ne(keyText(receipt, 'ruleSetId'), run0.rule_set_id)) raise('invalid_exam_completion');
      completed = castCompleted();
      if (completed === null) raise('exam_completion_time_required');
    } else if (eventType === 'run.cancelled') {
      if (ne(status, 'cancelled') || receipt !== null) raise('invalid_exam_cancellation');
      completed = castCompleted();
    } else {
      if (ne(status, 'in_progress') || receipt !== null) raise('invalid_exam_intermediate_transition');
      completed = null;
    }
    const revision = run0.state_revision + 1; const at = iso(occurred);
    const statements = [
      assertion(db, 'run_revision_unchanged', '(SELECT state_revision FROM exam_runs WHERE id = ?) = ?', r, run0.state_revision),
      st(db, `INSERT INTO exam_run_events (id, run_id, learner_id, request_key, revision_after, event_type, event, transition_sha256, occurred_at, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId(), r, l, reqKey, revision, eventType, pgJsonbText(ev), hash, at, iso(now)),
      st(db, 'UPDATE exam_runs SET state_revision = ?, state = ?, status = ?, completed_at = ?, updated_at = ? WHERE id = ?', revision, pgJsonbText(next), status, completed === null ? null : iso(completed), at, r),
    ];
    if (eventType === 'run.completed') statements.push(st(db, 'INSERT INTO exam_run_receipts (run_id, learner_id, rule_set_id, receipt, completed_at, recorded_at) VALUES (?, ?, ?, ?, ?, ?)', r, l, run0.rule_set_id, pgJsonbText(receipt), iso(completed), iso(now)));
    await commit(db, statements);
    return runReceipt(r, revision, status, next, false);
  });
}

// ---- exam_dna_observations -------------------------------------------------------------------------
const minText = (values) => values.filter((v) => v !== null).sort(pgTextCompare)[0] ?? null;
const distinct = (values) => new Set(values.filter((v) => v !== null && v !== undefined)).size;
export async function examDnaObservations(db, { examId = null }) {
  const occurrences = new Map((await rows(db, "SELECT exam_occurrence_id, exam_id, session, label FROM exam_occurrences WHERE verification_status = 'verified'")).map((o) => [o.exam_occurrence_id, o]));
  const inScope = (id) => { const o = occurrences.get(id); return o && (examId === null || o.exam_id === examId) ? o : null; };
  const { body } = await readCatalog(db);
  const questionById = new Map(); for (const q of body.questions ?? []) if (!questionById.has(keyText(q, 'questionVersionId'))) questionById.set(keyText(q, 'questionVersionId'), q);
  const conceptById = new Map(); for (const c of body.concepts ?? []) if (!conceptById.has(keyText(c, 'conceptId'))) conceptById.set(keyText(c, 'conceptId'), c);
  const items = [];
  const qEvents = await rows(db, 'SELECT * FROM question_exam_evidence_events');
  const qRetracted = new Set(qEvents.filter((e) => e.action === 'retracted').map((e) => e.target_event_id));
  for (const e of qEvents) {
    const o = e.action === 'asserted' && !qRetracted.has(e.id) ? inScope(e.exam_occurrence_id) : null;
    if (!o) continue;
    const q = questionById.get(e.question_version_id);
    const link = q ? (key(q, 'conceptLinks') ?? []).find((x) => keyText(x, 'role') === 'primary') : undefined;
    items.push({ evidenceKey: `question:${e.id}`, itemKey: e.question_version_id, qv: e.question_version_id, historical: null, occurrence: e.exam_occurrence_id, provenance: e.provenance_kind,
      basis: e.evidence_basis, lineage: null, recordedAt: Date.parse(e.recorded_at), o, concept: link ? keyText(link, 'conceptId') : null });
  }
  const hEvents = await rows(db, 'SELECT * FROM historical_exam_item_events');
  const hRetracted = new Set(hEvents.filter((e) => e.action === 'retracted').map((e) => e.target_event_id));
  for (const e of hEvents) {
    const o = e.action === 'asserted' && !hRetracted.has(e.id) ? inScope(e.exam_occurrence_id) : null;
    if (!o) continue;
    for (const concept of doc(e.concept_ids) ?? []) {
      items.push({ evidenceKey: `historical:${e.id}`, itemKey: e.historical_item_id, qv: null, historical: e.historical_item_id, occurrence: e.exam_occurrence_id, provenance: 'recalled_pyq',
        basis: e.evidence_basis, lineage: e.source_lineage_status, recordedAt: Date.parse(e.recorded_at), o, concept: txt(concept) });
    }
  }
  const classes = (list, licensedNeedsBasis) => ({
    licensed: distinct(list.filter((c) => c.provenance === 'licensed_pyq' && (!licensedNeedsBasis || c.basis === 'licensed_primary_source')).map((c) => c.itemKey)),
    corroborated: distinct(list.filter((c) => c.provenance === 'recalled_pyq' && c.basis === 'corroborated_recall').map((c) => c.itemKey)),
    single: distinct(list.filter((c) => c.provenance === 'recalled_pyq' && c.basis === 'single_recall').map((c) => c.itemKey)),
    lineageUnknown: distinct(list.filter((c) => c.provenance === 'recalled_pyq' && c.lineage === 'unknown').map((c) => c.itemKey)),
  });
  const byConcept = new Map(); for (const c of items.filter((x) => x.concept !== null)) { if (!byConcept.has(c.concept)) byConcept.set(c.concept, []); byConcept.get(c.concept).push(c); }
  const concepts = [...byConcept].sort(([a], [b]) => pgTextCompare(a, b)).map(([conceptId, list]) => {
    const k = classes(list, true); const cc = conceptById.get(conceptId);
    const occ = [...new Set(list.map((c) => c.occurrence))].map((id) => { const g = list.filter((c) => c.occurrence === id);
      return { examOccurrenceId: id, examId: minText(g.map((c) => c.o.exam_id)), session: minText(g.map((c) => c.o.session)), label: minText(g.map((c) => c.o.label)),
        distinctEvidenceItems: distinct(g.map((c) => c.itemKey)), distinctQuestionVersions: distinct(g.map((c) => c.qv)), distinctHistoricalItems: distinct(g.map((c) => c.historical)) }; })
      .sort((a, b) => pgTextCompare(a.session, b.session) || pgTextCompare(a.examOccurrenceId, b.examOccurrenceId));
    const evidenceItems = distinct(list.map((c) => c.itemKey)); const occurrencesCount = distinct(list.map((c) => c.occurrence));
    const times = list.map((c) => c.recordedAt);
    return { conceptId, label: cc && keyText(cc, 'label') !== null ? keyText(cc, 'label') : conceptId, subjectTags: cc && key(cc, 'subjectTags') !== undefined ? cc.subjectTags : [],
      observed: { activeAssertions: distinct(list.map((c) => c.evidenceKey)), distinctEvidenceItems: evidenceItems, distinctQuestionVersions: distinct(list.map((c) => c.qv)),
        distinctHistoricalItems: distinct(list.map((c) => c.historical)), distinctExamOccurrences: occurrencesCount,
        firstEvidenceAt: stampOf(new Date(Math.min(...times)).toISOString()), lastEvidenceAt: stampOf(new Date(Math.max(...times)).toISOString()),
        evidenceClasses: { licensedExactItems: k.licensed, corroboratedRecallItems: k.corroborated, singleRecallItems: k.single }, occurrences: occ },
      interpretation: { status: 'descriptive-only', predictiveInferenceEnabled: false },
      uncertainty: { reasons: [...(occurrencesCount < 2 ? ['single-occurrence-only'] : []), ...(k.licensed === 0 && k.corroborated + k.single > 0 ? ['recalled-evidence-only'] : []),
        ...(k.lineageUnknown > 0 ? ['recall-source-lineage-unverified'] : []), ...(evidenceItems < 5 ? ['sparse-concept-sample'] : [])] } };
  });
  const g = classes(items, false); const assertions = distinct(items.map((c) => c.evidenceKey));
  return asRpc({ contractId: 'exam-dna-observation-v2', scope: 'descriptive-historical-pyq-evidence', examFilter: examId, predictiveInferenceEnabled: false,
    summary: { activeAssertions: assertions, distinctEvidenceItems: distinct(items.map((c) => c.itemKey)), distinctQuestionVersions: distinct(items.map((c) => c.qv)),
      distinctHistoricalItems: distinct(items.map((c) => c.historical)), distinctExamOccurrences: distinct(items.map((c) => c.occurrence)),
      evidenceClasses: { licensedExactItems: g.licensed, corroboratedRecallItems: g.corroborated, singleRecallItems: g.single }, sourceLineageUnknownItems: g.lineageUnknown,
      unresolvedQuestionVersions: distinct(items.filter((c) => c.concept === null).map((c) => c.qv)) },
    concepts,
    uncertainty: { reasons: [...(assertions === 0 ? ['no-pyq-evidence'] : []), ...(g.lineageUnknown > 0 ? ['recall-source-lineage-unverified'] : [])] },
    limitations: ['historical-evidence-is-not-a-future-exam-probability', 'recalled-and-licensed-evidence-remain-separate', 'recall-source-count-does-not-prove-independent-corroboration',
      'historical-reconstructions-do-not-store-or-claim-official-item-wording', 'absence-of-evidence-is-not-evidence-of-absence'] });
}
