// Learning-loop evidence on D1 (step 20, ADR-171): memory ratings, the Study Now session start,
// and the read-only evidence projections behind the revision, diagnostics and Study Now pages.
//   recordMemoryJudgment          study_record_memory_judgment
//   startRecommendationSession    study_start_recommendation_session
//   conceptEvidence               study_concept_evidence
//   mistakeEvidence               study_mistake_evidence
//   fsrsShadowEvidence            study_fsrs_shadow_evidence
//   schedulePolicyOutcomes        study_schedule_policy_outcomes
//   recommendationOutcomes        study_recommendation_outcomes
//   studyNowIntegrity             study_now_completion_integrity_v1
// Same results as Postgres (scripts/d1-study-parity-db-check.js), with the casts of d1-study.js;
// times are kept to milliseconds and text is ordered as production orders it (en_US).
import { PgNumber, pgJsonbText } from '../domain/pg-jsonb.js';
import { pgTextCompare } from '../domain/review-targets.js';
import { studyInternals as h, asJsonb } from './d1-study.js';

const { txt, key, keyText, asRpc, doc, iso, st, first, rows, assertion, commit, serialised, raise, pgUuid, pgBigint, pgBoolean, pgTimestamptz, instant, stampOf, elements, jsonbEqual, isObj } = h;
const LABEL = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' };
const digits = (t) => (t !== null && /^[0-9]+$/.test(t) ? pgBigint(t) : null); // case when x ~ '^[0-9]+$' then x::bigint
const num = (b) => (b === null ? null : Number(b));
const stamp = (d) => (d === null ? null : stampOf(d.toISOString()));
// ORDER BY text ASC: production collation, NULLS LAST. ORDER BY time: NULLS LAST asc / FIRST desc.
const textAsc = (a, b) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : pgTextCompare(a, b));
const timeAsc = (a, b) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : a - b);
const idCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // uuid order = canonical text order
const floorMs = (later, earlier) => (later === null || earlier === null ? null : Math.floor(later - earlier)); // floor(epoch*1000)
const greatest0 = (v) => (v === null ? 0 : Math.max(0, v)); // greatest(0, NULL) = 0
// round(avg(bigint)) and round(numeric): half away from zero, exact.
function roundMean(values) {
  if (!values.length) return null;
  const sum = values.reduce((a, b) => a + b, 0n); const n = BigInt(values.length);
  const neg = sum < 0n; const abs = neg ? -sum : sum;
  let q = abs / n; if ((abs % n) * 2n >= n) q += 1n;
  return Number(neg ? -q : q);
}
// double precision in jsonb prints the shortest round-trip decimal, as JavaScript does.
const dbl = (x) => (x === null || Number.isInteger(x) ? x : new PgNumber(String(x).includes('e') ? x.toFixed(20).replace(/0+$/, '') : String(x)));
const ratio = (a, b) => (b === 0 ? null : dbl(a / b));
const groupBy = (list, keyOf) => { const m = new Map(); for (const x of list) { const k = keyOf(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };

// study_original_attempt_evidence_v1 rows of one learner, with the event fields cast.
async function originalAttempts(db, learner) {
  return (await rows(db, 'SELECT id, session_id, option_id, event, receipt, recorded_at, presentation FROM study_attempts WHERE learner_id = ?', learner))
    .filter((r) => keyText(doc(r.presentation), 'representation') === 'original')
    .map((r) => { const e = doc(r.event); return { id: r.id, session: r.session_id, option: r.option_id, event: e, receipt: doc(r.receipt), recorded: Date.parse(r.recorded_at), recordedAt: r.recorded_at,
      qv: keyText(e, 'questionVersionId'), concept: keyText(e, 'conceptId'), occurredText: keyText(e, 'occurredAt'), correctText: keyText(e, 'correct'), durationText: keyText(e, 'durationMs') }; });
}
const cast = (a, now) => ({ ...a, occurred: pgTimestamptz(a.occurredText, now)?.getTime() ?? null, correct: pgBoolean(a.correctText) });
const byRecorded = (a, b) => a.recorded - b.recorded || idCmp(a.id, b.id);
const after = (a, b) => a.recorded > b.recorded || (a.recorded === b.recorded && a.id > b.id);
async function judgments(db, learner) {
  return new Map((await rows(db, 'SELECT id, attempt_id, rating, scale_id, prompt_id, recorded_at FROM study_memory_judgments WHERE learner_id = ?', learner)).map((j) => [j.attempt_id, j]));
}

// ---- study_record_memory_judgment -----------------------------------------------------------
const judgmentReceipt = (r) => asRpc({ schemaVersion: 1, type: 'memory.rating', id: r.id, attemptId: r.attempt_id, questionVersionId: r.question_version_id, rating: r.rating,
  ratingLabel: LABEL[r.rating] ?? null, scaleId: r.scale_id, promptId: r.prompt_id, recordedAt: stampOf(r.recorded_at) });
export async function recordMemoryJudgment(db, { learner, attempt, rating, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = pgUuid(learner); const a = pgUuid(attempt);
  if (l === null || a === null) raise();
  if (rating !== null && rating !== undefined && !(rating >= 1 && rating <= 4)) raise();
  return serialised(async () => {
    const att = await first(db, 'SELECT id, event FROM study_attempts WHERE id = ? AND learner_id = ?', a, l);
    if (!att) return asRpc({ error: 'attempt_not_found' });
    const existing = await first(db, 'SELECT * FROM study_memory_judgments WHERE attempt_id = ?', a);
    if (existing) {
      if (existing.learner_id !== l || (rating != null && existing.rating !== rating)) return asRpc({ error: 'conflicting_memory_judgment' });
      return judgmentReceipt(existing);
    }
    const qv = keyText(doc(att.event), 'questionVersionId');
    if (qv === null || rating == null) raise();
    const r = { id: newId(), learner_id: l, attempt_id: a, question_version_id: qv, rating, scale_id: 'fsrs-4-v1', prompt_id: 'post-answer-recall-v1', recorded_at: iso(now) };
    await commit(db, [st(db, `INSERT INTO study_memory_judgments (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map(() => '?').join(', ')})`, ...Object.values(r))]);
    return judgmentReceipt(r);
  });
}

// ---- study_start_recommendation_session ------------------------------------------------------
export async function startRecommendationSession(db, { learner, id, ids, started, availableMinutes, plan, now = new Date(), newId = () => crypto.randomUUID() }) {
  const l = pgUuid(learner); const sid = pgUuid(id); const at = iso(instant(started));
  const list = asJsonb(ids) ?? null; const p = asJsonb(plan) ?? null; // jsonb parameters
  if (l === null || sid === null) raise();
  if (!(availableMinutes >= 5 && availableMinutes <= 120)) raise();
  if (!Array.isArray(list) || list.length < 1) raise();
  if (!isObj(p) || (keyText(p, 'strategy') ?? '') === '' || !Array.isArray(key(p, 'selected'))) raise();
  const selectedIds = p.selected.map((item) => keyText(item, 'questionVersionId'));
  if (!jsonbEqual(selectedIds, list)) raise(); // study_now_plan_session_mismatch
  return serialised(async () => {
    const open = await first(db, 'SELECT id FROM study_sessions WHERE learner_id = ? AND closed = 0 LIMIT 1', l);
    if (open) return asRpc({ id: open.id, resumed: true, recommendationId: null });
    const recommendation = newId();
    await commit(db, [
      assertion(db, 'no_open_session', 'NOT EXISTS (SELECT 1 FROM study_sessions WHERE learner_id = ? AND closed = 0)', l),
      st(db, 'INSERT INTO study_sessions (id, learner_id, question_version_ids, question_started_at, created_at) VALUES (?, ?, ?, ?, ?)', sid, l, pgJsonbText(list), at, iso(now)), // created_at = now(); the plan event keeps p_started
      st(db, 'INSERT INTO study_recommendation_events (id, learner_id, session_id, strategy, available_minutes, plan, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        recommendation, l, sid, keyText(p, 'strategy'), availableMinutes, pgJsonbText(p), at),
    ]);
    return asRpc({ id: sid, resumed: false, recommendationId: recommendation });
  });
}

// ---- study_concept_evidence ------------------------------------------------------------------
export async function conceptEvidence(db, { learner, now = new Date() }) {
  const l = pgUuid(learner);
  const attempts = (await originalAttempts(db, l)).filter((a) => (a.concept ?? '') !== '')
    .map((a) => ({ ...cast(a, now), duration: digits(a.durationText) }));
  const marks = await judgments(db, l);
  const concepts = [...groupBy(attempts, (a) => a.concept)].sort(([x], [y]) => textAsc(x, y)).map(([concept, list]) => {
    const latest = [...list].sort((a, b) => timeAsc(b.occurred, a.occurred) || idCmp(b.id, a.id))[0]; // occurred desc (nulls first), id desc
    const times = list.map((a) => a.occurred).filter((t) => t !== null);
    const perQuestion = groupBy(list, (a) => a.qv);
    const rated = list.map((a) => [a, marks.get(a.id)]).filter(([, j]) => j);
    const count = (f) => rated.filter(([a, j]) => f(a, j)).length;
    const total = list.length;
    return { conceptId: concept, totalAttempts: total, distinctQuestionVersions: new Set(list.map((a) => a.qv).filter((q) => q !== null)).size,
      correct: list.filter((a) => a.correct === true).length, incorrect: list.filter((a) => a.correct === false).length, latestCorrect: latest.correct,
      firstAttemptAt: times.length ? stamp(new Date(Math.min(...times))) : null, lastAttemptAt: times.length ? stamp(new Date(Math.max(...times))) : null,
      meanDurationMs: roundMean(list.map((a) => a.duration).filter((d) => d !== null)),
      repeatAttemptCount: [...perQuestion.values()].reduce((n, g) => n + Math.max(g.length - 1, 0), 0),
      ratedAttempts: rated.length, ratingCoverage: ratio(rated.length, total),
      ratingCounts: { Again: count((a, j) => j.rating === 1), Hard: count((a, j) => j.rating === 2), Good: count((a, j) => j.rating === 3), Easy: count((a, j) => j.rating === 4) },
      discordance: { correctAgain: count((a, j) => a.correct === true && j.rating === 1), incorrectGoodOrEasy: count((a, j) => a.correct === false && j.rating >= 3),
        total: count((a, j) => a.correct === true && j.rating === 1) + count((a, j) => a.correct === false && j.rating >= 3) } };
  });
  return asRpc({ contractId: 'concept-observation-v1', learnerId: l, concepts });
}

// ---- study_mistake_evidence ------------------------------------------------------------------
export async function mistakeEvidence(db, { learner, now = new Date() }) {
  const l = pgUuid(learner);
  const attempts = (await originalAttempts(db, l)).filter((a) => (a.qv ?? '') !== '' && (a.concept ?? '') !== '')
    .map((a) => ({ ...cast(a, now), duration: digits(a.durationText), answer: keyText(a.receipt, 'answerOptionId') }));
  const errors = attempts.filter((a) => a.correct === false);
  const marks = await judgments(db, l);
  const episodes = errors.map((e) => {
    const prior = errors.filter((p) => p.qv === e.qv && after(e, p));
    const next = attempts.filter((a) => a.qv === e.qv && after(a, e)).sort(byRecorded)[0] ?? null;
    const rating = marks.get(e.id)?.rating ?? null;
    return { e, rating, prior: prior.length, sameDistractor: prior.filter((p) => p.option === e.option).length, next };
  });
  const fingerprints = [...groupBy(episodes, (x) => x.e.concept)].sort(([x], [y]) => textAsc(x, y)).map(([concept, list]) => {
    const times = list.map((x) => x.e.occurred).filter((t) => t !== null);
    const ordered = [...list].sort((x, y) => timeAsc(x.e.occurred, y.e.occurred) || idCmp(x.e.id, y.e.id));
    return { conceptId: concept, incorrectAttempts: list.length, affectedQuestionVersions: new Set(list.map((x) => x.e.qv)).size,
      firstErrorAt: times.length ? stamp(new Date(Math.min(...times))) : null, lastErrorAt: times.length ? stamp(new Date(Math.max(...times))) : null,
      patternCounts: { repeatedQuestionErrors: list.filter((x) => x.prior > 0).length, repeatedSameDistractor: list.filter((x) => x.sameDistractor > 0).length,
        incorrectGoodEasyRecall: list.filter((x) => x.rating !== null && x.rating >= 3).length, recoveredNextRetrieval: list.filter((x) => x.next && x.next.correct === true).length,
        repeatedErrorNextRetrieval: list.filter((x) => x.next && x.next.correct === false).length, awaitingRetest: list.filter((x) => !x.next).length },
      episodes: ordered.map(({ e, rating, prior, sameDistractor, next }) => ({
        attemptId: e.id, questionVersionId: e.qv, occurredAt: e.occurred === null ? null : stamp(new Date(e.occurred)), selectedOptionId: e.option, answerOptionId: e.answer,
        durationMs: num(e.duration), memoryRating: rating, memoryRatingLabel: rating === null ? null : LABEL[rating] ?? null, priorErrorCount: prior, priorSameDistractorCount: sameDistractor,
        signals: ['incorrect-response', ...(prior > 0 ? ['repeat-error-same-question'] : []), ...(sameDistractor > 0 ? ['repeat-same-distractor'] : []), ...(rating !== null && rating >= 3 ? ['incorrect-with-good-easy-recall'] : [])],
        nextRetrieval: next ? { attemptId: next.id, occurredAt: next.occurred === null ? null : stamp(new Date(next.occurred)), correct: next.correct, durationMs: num(next.duration),
          intervalMs: greatest0(floorMs(next.occurred, e.occurred)) } : null,
        resolution: !next ? 'awaiting-retest' : next.correct === true ? 'recovered-next-retrieval' : 'repeated-error-next-retrieval' })) };
  });
  return asRpc({ contractId: 'mistake-observation-v1', learnerId: l, fingerprints });
}

// ---- study_fsrs_shadow_evidence --------------------------------------------------------------
export async function fsrsShadowEvidence(db, { learner, now = new Date() }) {
  const l = pgUuid(learner);
  const marks = await judgments(db, l);
  const joined = (await originalAttempts(db, l)).map((a) => { const j = marks.get(a.id) ?? null;
    return { ...cast(a, now), duration: digits(a.durationText) ?? 0n, j, rating: j ? j.rating : null, ratedAt: j ? Date.parse(j.recorded_at) : null }; });
  const rated = joined.filter((x) => x.j);
  const count = (f) => joined.filter(f).length;
  const lags = rated.filter((x) => x.occurred !== null && x.ratedAt >= x.occurred).map((x) => BigInt(x.ratedAt - x.occurred));
  const coverage = [...groupBy(joined, (x) => x.qv)].sort(([x], [y]) => textAsc(x, y)).map(([qv, list]) => {
    const r = list.filter((x) => x.j).length;
    return { questionVersionId: qv, totalAttempts: list.length, ratedAttempts: r, unratedAttempts: list.length - r, ratingCoverage: ratio(r, list.length), fullyRated: list.length > 0 && list.length === r };
  });
  const reviews = [...rated].sort((x, y) => timeAsc(x.occurred, y.occurred) || idCmp(x.id, y.id)).map((x) => ({
    attemptId: x.id, questionVersionId: x.qv, conceptId: x.concept, reviewedAt: x.occurred === null ? null : stamp(new Date(x.occurred)), ratedAt: stampOf(x.j.recorded_at),
    rating: x.rating, ratingLabel: LABEL[x.rating] ?? null, correct: x.correct, durationMs: num(x.duration), ratingLagMs: greatest0(floorMs(x.ratedAt, x.occurred)) }));
  const correctAgain = count((x) => x.j && x.correct === true && x.rating === 1); const incorrectGood = count((x) => x.j && x.correct === false && x.rating >= 3);
  return asRpc({ learnerId: l, scaleId: 'fsrs-4-v1', promptId: 'post-answer-recall-v1', livePolicyId: 'bootstrap-binary-v1', fsrsControlsDueDates: false,
    totalAttempts: joined.length, ratedAttempts: rated.length, unratedAttempts: joined.length - rated.length, ratingCoverage: ratio(rated.length, joined.length),
    ratedQuestionCount: new Set(rated.map((x) => x.qv).filter((q) => q !== null)).size, fullyRatedQuestionCount: coverage.filter((c) => c.fullyRated).length, questionCoverage: coverage,
    ratingCounts: { Again: count((x) => x.rating === 1), Hard: count((x) => x.rating === 2), Good: count((x) => x.rating === 3), Easy: count((x) => x.rating === 4) },
    discordance: { correctAgain, incorrectGoodOrEasy: incorrectGood, total: correctAgain + incorrectGood },
    meanRatingLagMs: roundMean(lags), hasReplayableEvidence: rated.length > 0, reviews });
}

// ---- study_schedule_policy_outcomes -----------------------------------------------------------
export async function schedulePolicyOutcomes(db, { learner, now = new Date() }) {
  const l = pgUuid(learner);
  const original = await originalAttempts(db, l);
  const byId = new Map(original.map((a) => [a.id, a]));
  const decisions = (await rows(db, 'SELECT * FROM study_schedule_decision_events WHERE learner_id = ?', l)).filter((d) => byId.has(d.attempt_id));
  const out = decisions.map((d) => {
    const origin = byId.get(d.attempt_id);
    const next = original.filter((a) => a.qv === d.question_version_id && (a.recorded > origin.recorded || (a.recorded === origin.recorded && a.id > d.attempt_id))).sort(byRecorded)[0] ?? null;
    const nextOccurred = next ? pgTimestamptz(next.occurredText, now)?.getTime() ?? null : null;
    const due = Date.parse(d.proposed_due_at);
    return { d, row: { decisionId: d.id, comparisonGroupId: d.attempt_id, attemptId: d.attempt_id, questionVersionId: d.question_version_id, policyId: d.policy_id, policyVersion: d.policy_version,
      role: d.role, configVersion: d.config_version, evidenceCutoffAt: stampOf(d.evidence_cutoff_at), proposedDueAt: stampOf(d.proposed_due_at), decision: doc(d.decision),
      observedNextAttemptId: next ? next.id : null, observedNextAttemptAt: nextOccurred === null ? null : stamp(new Date(nextOccurred)),
      observedCorrect: next ? pgBoolean(next.correctText) : null, observedDurationMs: next ? num(digits(next.durationText)) : null,
      retrievalOffsetMs: nextOccurred === null ? null : Math.floor(nextOccurred - due), observedAfterProposedDue: nextOccurred === null ? null : nextOccurred >= due } };
  });
  out.sort((x, y) => Date.parse(x.d.evidence_cutoff_at) - Date.parse(y.d.evidence_cutoff_at) || idCmp(x.d.attempt_id, y.d.attempt_id)
    || textAsc(x.d.role, y.d.role) || textAsc(x.d.policy_id, y.d.policy_id) || textAsc(x.d.config_version, y.d.config_version));
  return asRpc(out.map((x) => x.row));
}

// Study Now plans with their sessions (study_recommendation_events joined to study_sessions).
async function recommendations(db, learner) {
  return (await rows(db, `SELECT r.id, r.session_id, r.strategy, r.available_minutes, r.plan, r.created_at, s.position, s.closed
    FROM study_recommendation_events r JOIN study_sessions s ON s.id = r.session_id AND s.learner_id = r.learner_id WHERE r.learner_id = ?`, learner))
    .map((r) => ({ ...r, plan: doc(r.plan), created: Date.parse(r.created_at) }));
}
const byCreated = (a, b) => a.created - b.created || idCmp(a.id, b.id);
const selectedItems = (plan) => { const s = key(plan, 'selected'); return s === undefined ? [] : elements(s); };

// ---- study_recommendation_outcomes ------------------------------------------------------------
export async function recommendationOutcomes(db, { learner }) {
  const l = pgUuid(learner);
  const original = await originalAttempts(db, l);
  const recs = (await recommendations(db, l)).sort(byCreated);
  return asRpc(recs.map((r) => {
    const inSession = original.filter((a) => a.session === r.session_id);
    const recordedTimes = inSession.map((a) => a.recorded);
    const correctCount = inSession.filter((a) => pgBoolean(a.correctText) === true).length;
    const items = selectedItems(r.plan).map((item) => {
      const qv = keyText(item, 'questionVersionId');
      const current = original.filter((a) => a.session === r.session_id && qv !== null && a.qv === qv).sort(byRecorded)[0] ?? null;
      const since = current ? current.recorded : r.created;
      const followup = original.filter((a) => a.session !== r.session_id && qv !== null && a.qv === qv && a.recorded > since).sort(byRecorded)[0] ?? null;
      return { reason: keyText(item, 'reason'), followup, json: { questionVersionId: qv, reason: keyText(item, 'reason'), estimatedMs: num(digits(keyText(item, 'estimatedMs'))), attempted: current !== null,
        correct: current ? pgBoolean(current.correctText) : null, actualAnswerMs: current ? num(digits(current.durationText)) : null, attemptedAt: current ? stampOf(current.recordedAt) : null,
        followup: followup ? { attemptedAt: stampOf(followup.recordedAt), correct: pgBoolean(followup.correctText), durationMs: num(digits(followup.durationText)) } : null } };
    });
    const observed = items.filter((i) => i.followup).length; const observedCorrect = items.filter((i) => i.followup && pgBoolean(i.followup.correctText) === true).length;
    const declared = digits(keyText(r.plan, 'selectedCount'));
    if (declared !== null && declared > 2147483647n) raise();
    const selectedLength = key(r.plan, 'selected') === undefined ? null : elements(key(r.plan, 'selected')).length;
    return { recommendationId: r.id, sessionId: r.session_id, strategy: r.strategy, availableMinutes: r.available_minutes, createdAt: stampOf(r.created_at), sessionClosed: r.closed === 1,
      sessionPosition: r.position, selectedCount: declared !== null ? Number(declared) : selectedLength, estimatedMs: num(digits(keyText(r.plan, 'estimatedMs'))),
      attemptedCount: inSession.length, correctCount, accuracy: ratio(correctCount, inSession.length),
      actualAnswerMs: Number(inSession.reduce((n, a) => n + (digits(a.durationText) ?? 0n), 0n)),
      firstAttemptAt: recordedTimes.length ? stamp(new Date(Math.min(...recordedTimes))) : null, lastAttemptAt: recordedTimes.length ? stamp(new Date(Math.max(...recordedTimes))) : null,
      candidateMix: { mistakeRepair: items.filter((i) => i.reason === 'mistake-repair').length, dueRevision: items.filter((i) => i.reason === 'due-revision').length, newLearning: items.filter((i) => i.reason === 'new-learning').length },
      followupObservedCount: observed, followupCorrectCount: observedCorrect, followupAccuracy: ratio(observedCorrect, observed), items: items.map((i) => i.json) };
  }));
}

// ---- study_now_completion_integrity_v1 --------------------------------------------------------
export async function studyNowIntegrity(db, { learner }) {
  const l = pgUuid(learner);
  const original = await originalAttempts(db, l);
  const authoritative = new Set((await rows(db, "SELECT attempt_id FROM study_schedule_decision_events WHERE learner_id = ? AND role = 'authoritative'", l)).map((r) => r.attempt_id));
  const rated = new Set((await rows(db, 'SELECT attempt_id FROM study_memory_judgments WHERE learner_id = ?', l)).map((r) => r.attempt_id));
  const hosted = new Set((await rows(db, "SELECT attempt_id FROM study_recommendation_transport_events WHERE learner_id = ? AND transport_kind = 'hosted-browser-cors' AND event_kind = 'answer'", l)).map((r) => r.attempt_id));
  const evaluated = (await recommendations(db, l)).map((r) => {
    const items = selectedItems(r.plan).map((item) => {
      const qv = keyText(item, 'questionVersionId');
      const a = original.filter((x) => x.session === r.session_id && qv !== null && x.qv === qv).sort(byRecorded)[0] ?? null;
      return { questionVersionId: qv, reason: keyText(item, 'reason'), attemptId: a ? a.id : null, attemptedAt: a ? stampOf(a.recordedAt) : null,
        authoritativeScheduleRecorded: Boolean(a && authoritative.has(a.id)), memoryRatingRecorded: Boolean(a && rated.has(a.id)), hostedBrowserAnswer: Boolean(a && hosted.has(a.id)) };
    });
    if (!items.length) return null; // no selected items: no rows after the lateral join
    const closed = r.closed === 1; const n = items.length; const attempted = items.filter((i) => i.attemptId).length;
    const auth = items.filter((i) => i.authoritativeScheduleRecorded).length; const host = items.filter((i) => i.hostedBrowserAnswer).length;
    const complete = n > 0 && closed && attempted === n && auth === n;
    return { r, items, closed, n, attempted, auth, memory: items.filter((i) => i.memoryRatingRecorded).length, host, complete, gate: complete && host > 0,
      blockers: [...(!closed ? ['session-open'] : []), ...(attempted !== n ? ['selected-items-unattempted'] : []), ...(auth !== attempted ? ['authoritative-reschedule-evidence-missing'] : []), ...(host === 0 ? ['no-hosted-browser-answer-evidence'] : [])] };
  }).filter(Boolean).sort((x, y) => byCreated(x.r, y.r));
  const latest = evaluated.length ? evaluated[evaluated.length - 1] : null;
  const common = (e) => ({ recommendationId: e.r.id, sessionId: e.r.session_id, createdAt: stampOf(e.r.created_at), sessionClosed: e.closed, selectedCount: e.n, attemptedCount: e.attempted,
    authoritativeScheduleCount: e.auth, memoryRatingCount: e.memory, hostedBrowserAnswerCount: e.host, evidenceChainComplete: e.complete, hostedM05cGateSatisfied: e.gate, blockers: e.blockers });
  return asRpc({ contractId: 'study-now-completion-integrity-v1', learnerId: l, recommendationCount: evaluated.length, completeEvidenceChainCount: evaluated.filter((e) => e.complete).length,
    hostedBrowserGateSatisfied: evaluated.some((e) => e.gate), openRecommendationSessionCount: evaluated.filter((e) => !e.closed).length, memoryRatingRequiredForCompletion: false,
    latestRecommendation: latest ? { ...common(latest), strategy: latest.r.strategy, availableMinutes: latest.r.available_minutes, sessionPosition: latest.r.position, items: latest.items } : null,
    recommendations: evaluated.map(common),
    interpretation: { scope: 'acceptance-integrity-not-learning-quality', memoryRatingOptional: true, masteryInferenceAuthority: false, schedulerPolicyPromotionAuthority: false } });
}
