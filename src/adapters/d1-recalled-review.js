import {heldWithdrawals,originalEvents} from './d1-review-access.js';
import {hasPrivateRevisions} from './d1-private-question-editor.js';
// ADR-249: Founding Reviewers check recalled PYQs inside Medretica before the owner releases them.
// A reviewer answers blind (the key is never sent before their answer is saved); on a mismatch they record
// "I was wrong", "key is wrong" or "unsure" with a source. The owner sees each reviewer's result in the release
// tray; an unresolved "key is wrong" or "unsure" blocks release until the owner keeps the key (with a note) or
// edits the question (a new version). Reviewers never release, edit questions or see learner data.
export class RecalledReviewError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new RecalledReviewError(code); };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QV = /^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/;
export const VERDICTS = Object.freeze(['reviewer_wrong', 'key_wrong', 'unsure']);
export const DEFAULT_DUE_DAYS = 7;
const DAY_MS = 86400000;

async function all(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results ?? []; }
const one = (db, sql, ...params) => db.prepare(sql).bind(...params).first();
const text = (v, max) => (typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null);

// Current Admin-preview recalled versions: the only versions a reviewer may see or answer.
const CURRENT = `q.status = 'admin_preview' AND json_extract(q.provenance, '$.kind') = 'recalled_pyq'
  AND q.version = (SELECT max(x.version) FROM catalog_questions x WHERE x.question_id = q.question_id)`;
// ADR-252: an assignment is closed once the owner withdrew it or the reviewer sent it back ("can't judge"); its due
// date is the latest extension, if any.
const CLOSED = (a) => `EXISTS (SELECT 1 FROM recalled_review_assignment_events ce WHERE ce.assignment_id = ${a}.id AND ce.action IN ('withdrawn','cant_judge'))`;
const DUE = (a) => `coalesce((SELECT de.due_at FROM recalled_review_assignment_events de WHERE de.assignment_id = ${a}.id AND de.action = 'extended' ORDER BY de.id DESC LIMIT 1), ${a}.due_at)`;
const previewUnanswered = (db, code, assignmentId, reviewerId, agreed=false) => db.prepare(`INSERT INTO mlos_batch_assertions(code,ok) SELECT ?, EXISTS(
  SELECT 1 FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id=a.question_version_id
  WHERE a.id=? AND a.reviewer_id=? AND ${CURRENT} AND NOT ${CLOSED('a')}
    AND NOT EXISTS(SELECT 1 FROM recalled_review_answers r WHERE r.assignment_id=a.id)
    ${agreed?"AND EXISTS(SELECT 1 FROM recalled_reviewers r WHERE r.user_id=a.reviewer_id AND r.active=1 AND r.agreed_at IS NOT NULL)":""})`)
  .bind(code,assignmentId,reviewerId);
const assertionFailed = e => String(e?.message).includes('batch_assertion_failed');
export const LEVELS = Object.freeze(['L1', 'L2', 'L3', 'L4']);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// ---- owner side ----

// Per-reviewer work statistics across BOTH assignment ledgers: Study-preview questions
// (recalled_review_*) and private held drafts (recalled_held_review_*, migration 0025).
// Definitions (also shown in Admin): Assigned = assignments not withdrawn (Study also
// counts closed/stale in its assigned total, broken out as closed); Answered = a saved
// answer; Assessed = a saved verdict (Study: verdict only needed on a mismatch, so
// assessed there counts verdicts; held: no_concern/concern/cannot_verify); Pending =
// not withdrawn and not yet assessed-or-matched-complete (Study: open current questions
// plus mismatches awaiting a verdict; held: no verdict yet); Overdue = pending past due.
// Grouped queries only; no draft-document scans (held matched-key reads the snapshot
// key only for rows that already have an answer).
const emptyHeld = () => ({ available: false, assigned: 0, withdrawn: 0, answered: 0, noteOnly: 0, matched: 0, assessed: 0,
  pending: 0, awaitingAnswer: 0, awaitingVerdict: 0, overdue: 0, lastAssignedAt: null, lastAnsweredAt: null, lastAssessedAt: null,
  verdicts: { no_concern: 0, concern: 0, cannot_verify: 0 }, subjects: [] });
async function heldStats(db, at) {
  const tables = await all(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('recalled_held_review_assignments','recalled_held_review_answers','recalled_held_review_verdicts','recalled_held_review_withdrawals')");
  const out = new Map();
  if (tables.length < 4) return out;
  const current=await hasPrivateRevisions(db)?"a.revision_digest IS (SELECT p.digest FROM content_private_question_revisions p WHERE p.lane='held' AND p.question_id=a.question_id ORDER BY p.version DESC LIMIT 1)":'1=1';
  for (const x of await all(db, `SELECT a.reviewer_id rid,
      sum(CASE WHEN w.assignment_id IS NULL THEN 1 ELSE 0 END) assigned,
      sum(CASE WHEN w.assignment_id IS NOT NULL THEN 1 ELSE 0 END) withdrawn,
      sum(CASE WHEN w.assignment_id IS NULL AND n.option_id IS NOT NULL THEN 1 ELSE 0 END) answered,
      sum(CASE WHEN w.assignment_id IS NULL AND n.assignment_id IS NOT NULL AND n.option_id IS NULL THEN 1 ELSE 0 END) note_only,
      sum(CASE WHEN w.assignment_id IS NULL AND v.assignment_id IS NOT NULL THEN 1 ELSE 0 END) assessed,
      sum(CASE WHEN w.assignment_id IS NULL AND v.assignment_id IS NULL THEN 1 ELSE 0 END) pending,
      sum(CASE WHEN w.assignment_id IS NULL AND n.assignment_id IS NULL THEN 1 ELSE 0 END) awaiting_answer,
      sum(CASE WHEN w.assignment_id IS NULL AND n.assignment_id IS NOT NULL AND v.assignment_id IS NULL THEN 1 ELSE 0 END) awaiting_verdict,
      sum(CASE WHEN w.assignment_id IS NULL AND v.assignment_id IS NULL AND a.due_at < ? THEN 1 ELSE 0 END) overdue,
      sum(CASE WHEN w.assignment_id IS NULL AND v.verdict = 'no_concern' THEN 1 ELSE 0 END) v_no_concern,
      sum(CASE WHEN w.assignment_id IS NULL AND v.verdict = 'concern' THEN 1 ELSE 0 END) v_concern,
      sum(CASE WHEN w.assignment_id IS NULL AND v.verdict = 'cannot_verify' THEN 1 ELSE 0 END) v_cannot_verify,
      max(a.assigned_at) last_assigned, max(n.answered_at) last_answered, max(v.recorded_at) last_assessed
    FROM recalled_held_review_assignments a
    LEFT JOIN recalled_held_review_answers n ON n.assignment_id = a.id
    LEFT JOIN recalled_held_review_verdicts v ON v.assignment_id = a.id
    LEFT JOIN ${await heldWithdrawals(db)} w ON w.assignment_id = a.id
    WHERE ${current}
    GROUP BY a.reviewer_id`, at)) {
    out.set(x.rid, { ...emptyHeld(), available: true, assigned: x.assigned ?? 0, withdrawn: x.withdrawn ?? 0,
      answered: x.answered ?? 0, noteOnly: x.note_only ?? 0, assessed: x.assessed ?? 0, pending: x.pending ?? 0,
      awaitingAnswer: x.awaiting_answer ?? 0, awaitingVerdict: x.awaiting_verdict ?? 0, overdue: x.overdue ?? 0,
      lastAssignedAt: x.last_assigned ?? null, lastAnsweredAt: x.last_answered ?? null, lastAssessedAt: x.last_assessed ?? null,
      verdicts: { no_concern: x.v_no_concern ?? 0, concern: x.v_concern ?? 0, cannot_verify: x.v_cannot_verify ?? 0 } });
  }
  for (const x of await all(db, `SELECT a.reviewer_id rid, count(*) matched
    FROM recalled_held_review_assignments a JOIN recalled_held_review_answers n ON n.assignment_id = a.id
    WHERE ${current} AND n.option_id IS NOT NULL AND n.option_id = json_extract(a.snapshot, '$.answerKey')
      AND NOT EXISTS (SELECT 1 FROM ${await heldWithdrawals(db)} w WHERE w.assignment_id = a.id)
    GROUP BY a.reviewer_id`)) { const h = out.get(x.rid); if (h) h.matched = x.matched ?? 0; }
  for (const x of await all(db, `SELECT a.reviewer_id rid, d.subject,
      sum(CASE WHEN w.assignment_id IS NULL THEN 1 ELSE 0 END) assigned,
      sum(CASE WHEN w.assignment_id IS NULL AND n.option_id IS NOT NULL THEN 1 ELSE 0 END) answered,
      sum(CASE WHEN w.assignment_id IS NULL AND v.assignment_id IS NOT NULL THEN 1 ELSE 0 END) assessed,
      sum(CASE WHEN w.assignment_id IS NULL AND v.assignment_id IS NULL THEN 1 ELSE 0 END) pending,
      sum(CASE WHEN w.assignment_id IS NULL AND v.assignment_id IS NULL AND a.due_at < ? THEN 1 ELSE 0 END) overdue
    FROM recalled_held_review_assignments a JOIN content_recalled_question_drafts d ON d.question_id = a.question_id
    LEFT JOIN recalled_held_review_answers n ON n.assignment_id = a.id
    LEFT JOIN recalled_held_review_verdicts v ON v.assignment_id = a.id
    LEFT JOIN ${await heldWithdrawals(db)} w ON w.assignment_id = a.id
    WHERE ${current}
    GROUP BY a.reviewer_id, d.subject ORDER BY d.subject`, at)) {
    const h = out.get(x.rid); if (h && x.assigned) h.subjects.push({ subject: x.subject, assigned: x.assigned ?? 0,
      answered: x.answered ?? 0, assessed: x.assessed ?? 0, pending: x.pending ?? 0, overdue: x.overdue ?? 0 });
  }
  return out;
}
// Original draft assignment ledger is separate from recalled Study and held counts.
// Only exact imported versions still in draft and non-withdrawn assignments are counted.
async function originalStats(db,at){
  const tables=await all(db,"SELECT name FROM sqlite_master WHERE type='table' AND name IN ('original_draft_review_assignments','original_draft_review_events')");
  if(tables.length!==2)return null;
  const current=await hasPrivateRevisions(db)?"AND (NOT EXISTS(SELECT 1 FROM content_private_question_revisions p WHERE p.lane='original' AND p.question_id=a.question_id) OR a.digest=(SELECT p.digest FROM content_private_question_revisions p WHERE p.lane='original' AND p.question_id=a.question_id ORDER BY p.version DESC LIMIT 1))":'';
  const rows=await all(db,`SELECT a.reviewer_id rid,count(*) assigned,
    sum(CASE WHEN n.assignment_id IS NOT NULL THEN 1 ELSE 0 END) answered,
    sum(CASE WHEN v.assignment_id IS NOT NULL THEN 1 ELSE 0 END) assessed,
    sum(CASE WHEN v.assignment_id IS NULL THEN 1 ELSE 0 END) pending,
    sum(CASE WHEN v.assignment_id IS NULL AND a.due_at<? THEN 1 ELSE 0 END) overdue,
    sum(CASE WHEN json_extract(v.payload,'$.decision') IN ('concern','cannot_verify') THEN 1 ELSE 0 END) concerns
    FROM original_draft_review_assignments a JOIN content_library_imports i ON i.import_id=a.import_id AND i.digest=a.import_digest AND i.status='draft'
    LEFT JOIN original_draft_review_events n ON n.assignment_id=a.id AND n.kind='answer'
    LEFT JOIN original_draft_review_events v ON v.assignment_id=a.id AND v.kind='verdict'
    WHERE NOT EXISTS(SELECT 1 FROM ${await originalEvents(db)} w WHERE w.assignment_id=a.id AND w.kind='withdraw') ${current}
    GROUP BY a.reviewer_id`,at);
  return new Map(rows.map(({rid,...stats})=>[rid,stats]));
}
async function studySubjects(db, at) {
  const out = new Map();
  for (const x of await all(db, `SELECT a.reviewer_id rid, d.subject, count(*) assigned,
      sum(CASE WHEN s.assignment_id IS NOT NULL THEN 1 ELSE 0 END) answered,
      sum(CASE WHEN v.assignment_id IS NOT NULL THEN 1 ELSE 0 END) assessed,
      sum(CASE WHEN (${CURRENT} AND NOT ${CLOSED('a')} AND s.assignment_id IS NULL)
        OR (s.matched = 0 AND v.assignment_id IS NULL) THEN 1 ELSE 0 END) pending,
      sum(CASE WHEN ${CURRENT} AND NOT ${CLOSED('a')} AND s.assignment_id IS NULL AND ${DUE('a')} < ? THEN 1 ELSE 0 END) overdue
    FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    JOIN content_recalled_question_drafts d ON d.question_id = q.question_id
    LEFT JOIN recalled_review_answers s ON s.assignment_id = a.id
    LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id
    GROUP BY a.reviewer_id, d.subject ORDER BY d.subject`, at)) {
    if (!out.has(x.rid)) out.set(x.rid, []);
    out.get(x.rid).push({ subject: x.subject, assigned: x.assigned ?? 0, answered: x.answered ?? 0,
      assessed: x.assessed ?? 0, pending: x.pending ?? 0, overdue: x.overdue ?? 0 });
  }
  return out;
}

export async function listReviewers(db, now = new Date()) {
  const at = now.toISOString(), weekAgo = new Date(now.getTime() - 7 * DAY_MS).toISOString();
  const rows = await all(db, `SELECT r.user_id, r.display_name, r.level, r.active, r.registration_no, r.verified_at, r.agreed_at, r.consent_name, r.consent_certificate,
      (SELECT count(*) FROM recalled_review_assignments a WHERE a.reviewer_id = r.user_id) assigned,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id WHERE a.reviewer_id = r.user_id) answered,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND s.matched = 1) matched,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND s.matched = 1 AND s.confidence = 1) guessed,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_verdicts v ON v.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND v.verdict IN ('key_wrong','unsure')) flagged,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_verdicts v ON v.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND v.verdict IN ('key_wrong','unsure')
        AND EXISTS (SELECT 1 FROM recalled_review_resolutions k WHERE k.question_version_id = a.question_version_id AND k.recorded_at >= v.recorded_at)) kept_over,
      (SELECT count(*) FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
        WHERE a.reviewer_id = r.user_id AND ${CURRENT} AND NOT ${CLOSED('a')} AND NOT EXISTS (SELECT 1 FROM recalled_review_answers s WHERE s.assignment_id = a.id)) open,
      (SELECT count(*) FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
        WHERE a.reviewer_id = r.user_id AND ${CURRENT} AND NOT ${CLOSED('a')} AND ${DUE('a')} < ? AND NOT EXISTS (SELECT 1 FROM recalled_review_answers s WHERE s.assignment_id = a.id)) overdue,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_verdicts v ON v.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND v.verdict = 'reviewer_wrong') v_reviewer_wrong,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_verdicts v ON v.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND v.verdict = 'key_wrong') v_key_wrong,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_verdicts v ON v.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND v.verdict = 'unsure') v_unsure,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND s.matched = 0
        AND NOT EXISTS (SELECT 1 FROM recalled_review_verdicts v WHERE v.assignment_id = a.id)) awaiting_verdict,
      (SELECT count(*) FROM recalled_review_assignments a WHERE a.reviewer_id = r.user_id AND ${CLOSED('a')}) closed,
      (SELECT max(v.recorded_at) FROM recalled_review_assignments a JOIN recalled_review_verdicts v ON v.assignment_id = a.id WHERE a.reviewer_id = r.user_id) last_verdict,
      (SELECT max(a.assigned_at) FROM recalled_review_assignments a WHERE a.reviewer_id = r.user_id) last_assigned,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_assignment_events x ON x.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND x.action = 'cant_judge') cant_judge,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_explanation_ratings x ON x.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND x.rating = 'unclear') unclear,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND s.answered_at >= ?) week,
      (SELECT max(s.answered_at) FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id WHERE a.reviewer_id = r.user_id) last_active, r.away_until
    FROM recalled_reviewers r ORDER BY r.added_at, r.user_id`, at, weekAgo);
  // ADR-252: seconds from first showing a question to the saved answer (server clock), per reviewer.
  const timing = new Map();
  for (const x of await all(db, `SELECT a.reviewer_id rid, (julianday(s.answered_at) - julianday(w.first_shown_at)) * 86400 secs
    FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id JOIN recalled_review_views w ON w.assignment_id = a.id`)) {
    if (!timing.has(x.rid)) timing.set(x.rid, []);
    if (Number.isFinite(x.secs) && x.secs >= 0) timing.get(x.rid).push(x.secs);
  }
  const median = (v) => { if (!v?.length) return null; const t = [...v].sort((p, q) => p - q), m = t.length >> 1; return Math.round(t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2); };
  const held = await heldStats(db, at);
  const originals = await originalStats(db, at);
  const subjects = await studySubjects(db, at);
  const latest = (...xs) => xs.filter(Boolean).sort().at(-1) ?? null;
  return { contractId: 'recalled-reviewers-v3', reviewers: rows.map((r) => {
    const h = held.get(r.user_id) ?? emptyHeld();
    const studyVerdicts = { reviewer_wrong: r.v_reviewer_wrong ?? 0, key_wrong: r.v_key_wrong ?? 0, unsure: r.v_unsure ?? 0 };
    const study = { assigned: r.assigned, answered: r.answered, matched: r.matched, guessed: r.guessed,
      assessed: studyVerdicts.reviewer_wrong + studyVerdicts.key_wrong + studyVerdicts.unsure,
      pending: r.open + (r.awaiting_verdict ?? 0), awaitingAnswer: r.open, awaitingVerdict: r.awaiting_verdict ?? 0,
      overdue: r.overdue, closed: r.closed ?? 0, cantJudge: r.cant_judge, verdicts: studyVerdicts,
      lastAssignedAt: r.last_assigned ?? null, lastAnsweredAt: r.last_active ?? null, lastAssessedAt: r.last_verdict ?? null,
      subjects: subjects.get(r.user_id) ?? [] };
    const totals = { assigned: study.assigned + h.assigned, answered: study.answered + h.answered,
      matched: study.matched + h.matched, assessed: study.assessed + h.assessed,
      pending: study.pending + h.pending, overdue: study.overdue + h.overdue,
      lastActivityAt: latest(study.lastAnsweredAt, study.lastAssessedAt, h.lastAnsweredAt, h.lastAssessedAt) };
    return { userId: r.user_id, displayName: r.display_name, level: r.level, active: r.active === 1,
    registrationNo: r.registration_no, verified: Boolean(r.verified_at), agreed: Boolean(r.agreed_at), consentName: r.consent_name === 1, consentCertificate: r.consent_certificate === 1,
    assigned: r.assigned, answered: r.answered, matched: r.matched, guessed: r.guessed, flagged: r.flagged, keptOverObjection: r.kept_over, open: r.open, overdue: r.overdue,
    answeredThisWeek: r.week, lastActiveAt: totals.lastActivityAt, cantJudge: r.cant_judge, unclearExplanations: r.unclear,
    stats: { study, held: h, totals, original: originals===null?null:(originals.get(r.user_id)??{assigned:0,answered:0,assessed:0,pending:0,overdue:0,concerns:0}) },
    awayUntil: r.away_until && r.away_until > at.slice(0, 10) ? r.away_until : null,
    medianSecondsToAnswer: median(timing.get(r.user_id)), fastAnswers: (timing.get(r.user_id) ?? []).filter((x) => x < 15).length };
  }) };
}

// Admin › Reviewers overview: the review pipeline over current Admin-preview versions, overdue questions, a
// spot-check sample of agreements (the owner never sees agreements otherwise) and the intake AI key check
// compared with what reviewers found.
export async function reviewOverview(db, now = new Date()) {
  const versions = (await all(db, `SELECT q.question_version_id qv, substr(q.stem, 1, 160) stem, t.label FROM catalog_questions q
    JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id WHERE ${CURRENT} ORDER BY q.question_id LIMIT 500`));
  const sums = await reviewSummaries(db, versions.map((v) => v.qv), now);
  const pipeline = { unassigned: 0, waiting: 0, reviewed: 0, needsYou: 0 };
  const overdue = [];
  for (const v of versions) {
    const s = sums[v.qv];
    if (!s.reviews.length) pipeline.unassigned++;
    else if (s.needsYou) pipeline.needsYou++;
    else if (s.reviewed) pipeline.reviewed++;
    else pipeline.waiting++;
    for (const r of s.reviews) if (r.state === 'pending' && r.overdue) overdue.push({ assignmentId: r.assignmentId, reviewerId: r.reviewerId, questionVersionId: v.qv, label: v.label, stem: v.stem, reviewer: r.reviewer, dueAt: r.dueAt });
  }
  // Deterministic ~1 in 10 sample of agreements (so the list does not change on every load), at least one per reviewer.
  const agreements = await all(db, `SELECT a.id, a.question_version_id qv, r.display_name name, s.confidence, s.answered_at, substr(q.stem, 1, 160) stem, q.options, q.answer_option_id key, t.label
    FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id JOIN recalled_reviewers r ON r.user_id = a.reviewer_id
    JOIN catalog_questions q ON q.question_version_id = a.question_version_id JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id
    WHERE s.matched = 1 AND ${CURRENT} ORDER BY a.id`);
  const picked = agreements.filter((x) => (x.id * 2654435761) % 1000 < 100);
  for (const name of new Set(agreements.map((x) => x.name))) if (!picked.some((x) => x.name === name)) picked.push(agreements.find((x) => x.name === name));
  const spotCheck = picked.sort((x, y) => x.id - y.id).slice(0, 50).map((x) => ({ questionVersionId: x.qv, label: x.label, stem: x.stem, reviewer: x.name,
    confidence: x.confidence, key: x.key, keyText: JSON.parse(x.options).find((o) => o.optionId === x.key)?.text ?? '' }));
  // Intake AI key check (ADR-199 enrichment) against each reviewer's result.
  const ai = await all(db, `SELECT coalesce(json_extract(d.document, '$.enrichment.keyCheck'), 'none') ai, s.matched, s.confidence, v.verdict
    FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id
    JOIN catalog_questions q ON q.question_version_id = a.question_version_id LEFT JOIN content_recalled_question_drafts d ON d.question_id = q.question_id`);
  const aiVsHuman = {};
  for (const x of ai) {
    const outcome = x.matched === 1 ? (x.confidence === 1 ? 'guessed' : 'agrees') : x.verdict ?? 'awaiting_verdict';
    aiVsHuman[x.ai] ??= { agrees: 0, guessed: 0, reviewer_wrong: 0, key_wrong: 0, unsure: 0, awaiting_verdict: 0 };
    aiVsHuman[x.ai][outcome]++;
  }
  return { contractId: 'recalled-review-overview-v1', pipeline, overdue, spotCheck, aiVsHuman };
}

// Add a reviewer, or change one (active, name, registration number, verified). Owner only; the route checks that.
export async function setReviewer(db, { userId, displayName, active, registrationNo, verified, level, awayUntil, actor, now }) {
  if (level !== undefined && !LEVELS.includes(level)) fail('recalled_reviewer_invalid');
  if (awayUntil !== undefined && awayUntil !== null && (typeof awayUntil !== 'string' || !DATE.test(awayUntil) || Number.isNaN(Date.parse(awayUntil)))) fail('recalled_reviewer_invalid');
  if (typeof userId !== 'string' || !UUID.test(userId)) fail('recalled_reviewer_invalid');
  if (active !== undefined && typeof active !== 'boolean') fail('recalled_reviewer_invalid');
  if (verified !== undefined && typeof verified !== 'boolean') fail('recalled_reviewer_invalid');
  if (displayName !== undefined && !text(displayName, 120)) fail('recalled_reviewer_invalid');
  if (registrationNo !== undefined && registrationNo !== null && !text(registrationNo, 80)) fail('recalled_reviewer_invalid');
  if (userId.toLowerCase() === String(actor).toLowerCase()) fail('recalled_reviewer_self');
  const at = now.toISOString();
  const id = userId.toLowerCase();
  const existing = await one(db, 'SELECT user_id, active, verified_at FROM recalled_reviewers WHERE user_id = ?', id);
  if (!existing) {
    if (!text(displayName, 120)) fail('recalled_reviewer_invalid');
    await db.batch([
      db.prepare('INSERT INTO recalled_reviewers (user_id, display_name, active, registration_no, verified_at, added_by, added_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
        .bind(id, text(displayName, 120), active === false ? 0 : 1, registrationNo ? text(registrationNo, 80) : null, verified ? at : null, actor, at, at),
      db.prepare("INSERT INTO recalled_reviewer_events (user_id, action, actor_id, recorded_at) VALUES (?, 'added', ?, ?)").bind(id, actor, at),
    ]);
  } else {
    const sets = [], vals = [];
    if (displayName !== undefined) { sets.push('display_name = ?'); vals.push(text(displayName, 120)); }
    if (active !== undefined) { sets.push('active = ?'); vals.push(active ? 1 : 0); }
    if (registrationNo !== undefined) { sets.push('registration_no = ?'); vals.push(registrationNo ? text(registrationNo, 80) : null); }
    if (verified !== undefined) { sets.push('verified_at = ?'); vals.push(verified ? (existing.verified_at ?? at) : null); }
    if (level !== undefined) { sets.push('level = ?'); vals.push(level); }
    if (awayUntil !== undefined) { sets.push('away_until = ?'); vals.push(awayUntil); }
    if (!sets.length) fail('recalled_reviewer_invalid');
    const action = active === undefined || (active ? 1 : 0) === existing.active ? 'updated' : active ? 'activated' : 'deactivated';
    await db.batch([
      db.prepare(`UPDATE recalled_reviewers SET ${sets.join(', ')}, updated_at = ? WHERE user_id = ?`).bind(...vals, at, id),
      db.prepare('INSERT INTO recalled_reviewer_events (user_id, action, detail, actor_id, recorded_at) VALUES (?,?,?,?,?)')
        .bind(id, action, JSON.stringify({ displayName: displayName !== undefined, active, registrationNo: registrationNo !== undefined, verified, level, awayUntil }), actor, at),
    ]);
  }
  return { contractId: 'recalled-reviewer-v1', ...(await listReviewers(db)).reviewers.find((r) => r.userId === id) };
}

// ---- ADR-255: pending invites ----
// An invite holds an email that has no Medretica account yet. It becomes a reviewer only when an account holds
// exactly that email, the email is confirmed (so the person owns the mailbox) and the account is not suspended.
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}$/;
export const normEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const inviteOut = (r) => ({ id: r.id, email: r.email, displayName: r.display_name, registrationNo: r.registration_no ?? null, invitedAt: r.invited_at });

export async function listInvites(db) {
  return (await all(db, 'SELECT id, email, display_name, registration_no, invited_at FROM recalled_reviewer_invites WHERE closed_at IS NULL ORDER BY invited_at, id')).map(inviteOut);
}

export async function inviteReviewer(db, { email, displayName, registrationNo, actor, now }) {
  const e = normEmail(email);
  if (!EMAIL.test(e) || e.length > 320 || !text(displayName, 120)) fail('recalled_reviewer_invalid');
  if (registrationNo !== undefined && registrationNo !== null && !text(registrationNo, 80)) fail('recalled_reviewer_invalid');
  if (await one(db, 'SELECT id FROM recalled_reviewer_invites WHERE email = ? AND closed_at IS NULL', e)) fail('recalled_reviewer_invite_exists');
  await db.prepare('INSERT INTO recalled_reviewer_invites (email, display_name, registration_no, invited_by, invited_at) VALUES (?,?,?,?,?)')
    .bind(e, text(displayName, 120), registrationNo ? text(registrationNo, 80) : null, actor, now.toISOString()).run();
  return { contractId: 'recalled-reviewer-invite-v1', ...(await listInvites(db)).find((i) => i.email === e) };
}

export async function cancelInvite(db, { id, actor, now }) {
  if (!Number.isInteger(id) || id < 1) fail('recalled_reviewer_invalid');
  const r = await db.prepare("UPDATE recalled_reviewer_invites SET closed_at = ?, closed_reason = 'cancelled', closed_by = ? WHERE id = ? AND closed_at IS NULL")
    .bind(now.toISOString(), actor, id).run();
  if (!r.meta?.changes) fail('recalled_reviewer_invite_not_found');
  return { contractId: 'recalled-reviewer-invite-v1', cancelled: id };
}

// Closes the open invite for an email once that person was added directly (the owner found their account).
export async function closeInviteAsLinked(db, { email, userId, now }) {
  await db.prepare("UPDATE recalled_reviewer_invites SET closed_at = ?, closed_reason = 'linked', closed_by = ?, linked_user_id = ? WHERE email = ? AND closed_at IS NULL")
    .bind(now.toISOString(), String(userId).toLowerCase(), String(userId).toLowerCase(), normEmail(email)).run();
}

// user: a sign-in directory record ({ id, email, emailConfirmedAt, bannedUntil }). Returns { linked, invite } or null.
// A reviewer row that already exists (for example one the owner turned off) is never turned back on here.
export async function linkInvite(db, { user, now }) {
  if (!user || !UUID.test(String(user.id ?? ''))) return null;
  const inv = await one(db, 'SELECT id, display_name, registration_no, invited_by FROM recalled_reviewer_invites WHERE email = ? AND closed_at IS NULL', normEmail(user.email));
  if (!inv) return null;
  if (!user.emailConfirmedAt) return { linked: false, waiting: 'confirm_email', invite: inv.id };
  if (user.bannedUntil && Date.parse(user.bannedUntil) > now.getTime()) return null;
  const id = String(user.id).toLowerCase();
  if (id === String(inv.invited_by).toLowerCase()) return null;
  const at = now.toISOString();
  const close = db.prepare("UPDATE recalled_reviewer_invites SET closed_at = ?, closed_reason = 'linked', closed_by = ?, linked_user_id = ? WHERE id = ? AND closed_at IS NULL").bind(at, id, id, inv.id);
  if (await one(db, 'SELECT user_id FROM recalled_reviewers WHERE user_id = ?', id)) { await close.run(); return { linked: true, existing: true, invite: inv.id }; }
  await db.batch([
    db.prepare('INSERT INTO recalled_reviewers (user_id, display_name, active, registration_no, added_by, added_at, updated_at) VALUES (?,?,1,?,?,?,?)')
      .bind(id, inv.display_name, inv.registration_no ?? null, inv.invited_by, at, at),
    db.prepare("INSERT INTO recalled_reviewer_events (user_id, action, detail, actor_id, recorded_at) VALUES (?, 'added', ?, ?, ?)")
      .bind(id, JSON.stringify({ invite: inv.id }), inv.invited_by, at),
    close,
  ]);
  return { linked: true, existing: false, invite: inv.id };
}

// Owner side: try each open invite against the sign-in directory. Best effort: a lookup that fails leaves it open.
export async function resolveInvites(db, signin, now, limit = 20) {
  if (!signin) return 0;
  let linked = 0;
  for (const inv of (await listInvites(db)).slice(0, limit)) {
    try {
      const exact = ((await signin.search(inv.email)).users ?? []).filter((u) => normEmail(u.email) === inv.email);
      if (exact.length === 1 && (await linkInvite(db, { user: exact[0], now }))?.linked) linked += 1;
    } catch { /* stays open; tried again next time */ }
  }
  return linked;
}

// Reviewer side, on the reviewer page: a signed-in account that is not a reviewer yet claims its invite.
export async function claimInvite(db, signin, userId, now) {
  if (!signin || !UUID.test(String(userId))) return null;
  if (await one(db, 'SELECT user_id FROM recalled_reviewers WHERE user_id = ?', String(userId).toLowerCase())) return null;
  if (!(await one(db, 'SELECT id FROM recalled_reviewer_invites WHERE closed_at IS NULL LIMIT 1'))) return null;
  const user = ((await signin.users([String(userId).toLowerCase()])) ?? [])[0];
  return user ? linkInvite(db, { user, now }) : null;
}

// Guideline-dependent questions (from the intake AI check) go to every active reviewer; the rest go to the reviewer
// with the fewest open questions. A new version of a question someone already reviewed goes to a reviewer who has not
// seen that question (and so not its key) when there is one; otherwise it is a re-check, not blind.
// Only current Admin-preview versions with no assignment yet are assigned, so pressing the button twice is safe.
// preview: true counts what would be assigned and writes nothing.
// ADR-254: an optional filter limits which questions are assigned: subject, with or without a question image,
// guideline-dependent only, task type.
export const TASK_TYPES = Object.freeze(['recall', 'mechanism', 'application', 'image_interpretation', 'calculation', 'management_next_step']);
function filterSql(filter, d = 'd', q = 'q') {
  if (filter == null) return { sql: '', params: [] };
  if (typeof filter !== 'object' || Array.isArray(filter) || Object.keys(filter).some((k) => !['subject', 'image', 'guideline', 'taskType'].includes(k))) fail('recalled_assign_invalid');
  const sql = [], params = [];
  if (filter.subject !== undefined) { if (!text(filter.subject, 60)) fail('recalled_assign_invalid'); sql.push(`${d}.subject = ?`); params.push(filter.subject); }
  if (filter.image !== undefined) {
    if (!['with', 'without'].includes(filter.image)) fail('recalled_assign_invalid');
    sql.push(`${filter.image === 'with' ? '' : 'NOT '}EXISTS (SELECT 1 FROM catalog_question_recalled_images fi WHERE fi.question_version_id = ${q}.question_version_id AND fi.role = 'prompt')`);
  }
  if (filter.guideline !== undefined) { if (filter.guideline !== true) fail('recalled_assign_invalid'); sql.push(`json_extract(${d}.document, '$.enrichment.guidelineDependent') = 1`); }
  if (filter.taskType !== undefined) { if (!TASK_TYPES.includes(filter.taskType)) fail('recalled_assign_invalid'); sql.push(`json_extract(${d}.document, '$.enrichment.taskType') = ?`); params.push(filter.taskType); }
  return { sql: sql.map((x) => ' AND ' + x).join(''), params };
}
// ADR-256: reviewerIds (optional) limits the assignment to the reviewers the owner ticked; limit (optional) caps how
// many questions this run assigns. With chosen reviewers, a question never goes to a chosen reviewer who already saw
// an earlier version (and so its key); if none of them is left, the question is skipped and counted.
export async function assignForReview(db, { dueDays = DEFAULT_DUE_DAYS, preview = false, filter = null, reviewerIds = null, limit = null, actor, now }) {
  if (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 30 || typeof preview !== 'boolean') fail('recalled_assign_invalid');
  if (limit !== null && (!Number.isInteger(limit) || limit < 1 || limit > 500)) fail('recalled_assign_invalid');
  let chosen = null;
  if (reviewerIds !== null) {
    if (!Array.isArray(reviewerIds) || !reviewerIds.length || reviewerIds.length > 50 || reviewerIds.some((x) => typeof x !== 'string' || !UUID.test(x))) fail('recalled_assign_invalid');
    chosen = new Set(reviewerIds.map((x) => x.toLowerCase()));
  }
  const f = filterSql(filter);
  // ADR-252: reviewers who said they are away get nothing new until the day after their date.
  const available = (await all(db, 'SELECT user_id, display_name FROM recalled_reviewers WHERE active = 1 AND (away_until IS NULL OR away_until < ?) ORDER BY added_at, user_id', now.toISOString().slice(0, 10)));
  if (chosen && [...chosen].some((x) => !available.some((r) => r.user_id === x))) fail('recalled_assignment_reviewer_unavailable');
  const reviewers = chosen ? available.filter((r) => chosen.has(r.user_id)) : available;
  if (!reviewers.length) fail('recalled_assign_no_reviewers');
  const ids = reviewers.map((r) => r.user_id);
  const rows = await all(db, `SELECT q.question_version_id qv, q.question_id qid, json_extract(d.document, '$.enrichment.guidelineDependent') gd
    FROM catalog_questions q LEFT JOIN content_recalled_question_drafts d ON d.question_id = q.question_id
    WHERE ${CURRENT} AND NOT EXISTS (SELECT 1 FROM recalled_review_assignments a WHERE a.question_version_id = q.question_version_id AND NOT ${CLOSED('a')})${f.sql}
    ORDER BY q.question_id LIMIT 500`, ...f.params);
  // ADR-252: a question whose assignment was withdrawn or sent back is assigned again, never to the same reviewer.
  const had = new Map();
  for (const x of rows.length ? await all(db, `SELECT question_version_id qv, reviewer_id rid FROM recalled_review_assignments WHERE question_version_id IN (${rows.map(() => '?').join(',')})`, ...rows.map((r) => r.qv)) : []) {
    if (!had.has(x.qv)) had.set(x.qv, new Set()); had.get(x.qv).add(x.rid);
  }
  const load = Object.fromEntries(ids.map((r) => [r, 0]));
  for (const x of await all(db, `SELECT a.reviewer_id rid, count(*) n FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    WHERE ${CURRENT} AND NOT ${CLOSED('a')} AND NOT EXISTS (SELECT 1 FROM recalled_review_answers s WHERE s.assignment_id = a.id) GROUP BY a.reviewer_id`)) if (x.rid in load) load[x.rid] = x.n;
  const seenRows = rows.length ? await all(db, `SELECT DISTINCT q.question_id qid, a.reviewer_id rid FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    WHERE q.question_id IN (${rows.map(() => '?').join(',')})`, ...rows.map((r) => r.qid)) : [];
  const seen = new Map();
  for (const x of seenRows) { if (!seen.has(x.qid)) seen.set(x.qid, new Set()); seen.get(x.qid).add(x.rid); }
  const at = now.toISOString(), due = new Date(now.getTime() + dueDays * DAY_MS).toISOString();
  const put = db.prepare('INSERT INTO recalled_review_assignments (question_version_id, reviewer_id, double_check, assigned_by, assigned_at, due_at) VALUES (?,?,?,?,?,?)');
  const st = []; const per = Object.fromEntries(ids.map((r) => [r, 0])); let double = 0, recheck = 0, edited = 0, noReviewer = 0, seenKey = 0, assigned = 0, overLimit = 0;
  for (const r of rows) {
    if (limit !== null && assigned >= limit) { overLimit++; continue; }
    const saw = seen.get(r.qid) ?? new Set(), taken = had.get(r.qv) ?? new Set();
    const open = ids.filter((who) => !taken.has(who) && !(chosen && saw.has(who)));
    if (!open.length) { if (chosen && ids.some((who) => !taken.has(who))) seenKey++; else noReviewer++; continue; }
    assigned++;
    if (saw.size && !taken.size) edited++;
    if ((r.gd === 1 || r.gd === true) && open.length > 1 && !taken.size) {
      double++;
      for (const who of open) { st.push(put.bind(r.qv, who, 1, actor, at, due)); per[who]++; load[who]++; if (saw.has(who)) recheck++; }
      continue;
    }
    const fresh = open.filter((who) => !saw.has(who));
    const pool = fresh.length ? fresh : open;
    const who = pool.reduce((best, x) => (load[x] < load[best] ? x : best), pool[0]);
    if (!fresh.length) recheck++;
    st.push(put.bind(r.qv, who, 0, actor, at, due)); per[who]++; load[who]++;
  }
  if (!preview) for (let i = 0; i < st.length; i += 90) await db.batch(st.slice(i, i + 90));
  return { contractId: 'recalled-assign-v2', preview, questions: assigned, doubleChecked: double, editedVersions: edited, rechecks: recheck, noReviewer, skippedSeenKey: seenKey, notAssignedOverLimit: overLimit, dueAt: due,
    chosen: Boolean(chosen),
    perReviewer: reviewers.map((r) => ({ userId: r.user_id, displayName: r.display_name, assigned: per[r.user_id] })) };
}

// The owner keeps the key of a flagged version (with a note). Editing instead makes a new version. On a version no
// reviewer has finished, this is the owner's signed override: it counts as reviewed (ADR-251).
export async function keepKey(db, { questionVersionId, note, actor, now }) {
  if (typeof questionVersionId !== 'string' || !QV.test(questionVersionId) || !text(note, 300) || text(note, 300).length < 3) fail('recalled_resolution_invalid');
  const q = await one(db, `SELECT q.question_version_id FROM catalog_questions q WHERE q.question_version_id = ? AND ${CURRENT}`, questionVersionId);
  if (!q) fail('recalled_resolution_not_current');
  await db.prepare("INSERT INTO recalled_review_resolutions (question_version_id, action, note, actor_id, recorded_at) VALUES (?, 'keep_key', ?, ?, ?)")
    .bind(questionVersionId, text(note, 300), actor, now.toISOString()).run();
  return { contractId: 'recalled-resolution-v1', questionVersionId, ...(await reviewSummaries(db, [questionVersionId]))[questionVersionId] };
}

// Per version: each reviewer's result, whether it needs the owner, whether it is reviewed and whether release is blocked.
// States: pending, agrees, guessed (matched while "Guessing"), reviewer_wrong, key_wrong, unsure, answered_differently
// (mismatch, verdict not given yet). recheck = the reviewer already saw an earlier version of this question (not blind).
// Blocked = a "key is wrong", "unsure" or verdict still awaited after the owner's latest "keep key" (or with none).
// Reviewed (ADR-251) = every assigned reviewer has answered and at least one agreed (or said "I was wrong") with
// confidence, or the owner kept the key. Release needs reviewed and not blocked.
export async function reviewSummaries(db, questionVersionIds, now = new Date()) {
  const out = {};
  for (const qv of questionVersionIds) out[qv] = { reviews: [], needsYou: false, blocked: false, reviewed: false, kept: null };
  if (!questionVersionIds.length) return out;
  const t = now.getTime();
  for (let i = 0; i < questionVersionIds.length; i += 90) {
    const part = questionVersionIds.slice(i, i + 90), marks = part.map(() => '?').join(',');
    const rows = await all(db, `SELECT a.id aid, a.reviewer_id rid, a.question_version_id qv, ${DUE('a')} due_at, r.display_name name,
        (SELECT x.action FROM recalled_review_assignment_events x WHERE x.assignment_id = a.id AND x.action IN ('withdrawn','cant_judge') ORDER BY x.id LIMIT 1) closed,
        (SELECT x.recorded_at FROM recalled_review_assignment_events x WHERE x.assignment_id = a.id AND x.action = 'cant_judge' ORDER BY x.id LIMIT 1) cant_at,
        (SELECT x.note FROM recalled_review_assignment_events x WHERE x.assignment_id = a.id AND x.action = 'cant_judge' ORDER BY x.id LIMIT 1) cant_note,
        (SELECT x.rating FROM recalled_review_explanation_ratings x WHERE x.assignment_id = a.id) rating,
        (SELECT x.issues FROM recalled_review_explanation_ratings x WHERE x.assignment_id = a.id) rating_issues,
        (SELECT x.note FROM recalled_review_explanation_ratings x WHERE x.assignment_id = a.id) rating_note, s.chosen_option_id chosen, s.matched, s.confidence, s.answered_at, v.verdict, v.source, v.comment, v.recorded_at verdict_at,
        EXISTS (SELECT 1 FROM recalled_review_assignments e JOIN catalog_questions eq ON eq.question_version_id = e.question_version_id JOIN catalog_questions cq ON cq.question_version_id = a.question_version_id
          WHERE e.reviewer_id = a.reviewer_id AND eq.question_id = cq.question_id AND eq.version < cq.version) recheck
      FROM recalled_review_assignments a JOIN recalled_reviewers r ON r.user_id = a.reviewer_id
      LEFT JOIN recalled_review_answers s ON s.assignment_id = a.id LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id
      WHERE a.question_version_id IN (${marks}) ORDER BY a.id`, ...part);
    const kept = await all(db, `SELECT question_version_id qv, note, recorded_at FROM recalled_review_resolutions WHERE question_version_id IN (${marks}) ORDER BY id`, ...part);
    for (const k of kept) out[k.qv].kept = { note: k.note, at: k.recorded_at };
    for (const r of rows) {
      if (r.closed === 'withdrawn') continue;
      const state = r.closed === 'cant_judge' ? 'cant_judge' : !r.answered_at ? 'pending' : r.matched === 1 ? (r.confidence === 1 ? 'guessed' : 'agrees') : r.verdict ?? 'answered_differently';
      out[r.qv].reviews.push({ assignmentId: r.aid, reviewerId: r.rid, reviewer: r.name, state, chosen: r.chosen ?? null, confidence: r.confidence ?? null, source: r.source ?? null, comment: r.comment ?? r.cant_note ?? null,
        dueAt: r.due_at, overdue: state === 'pending' && Date.parse(r.due_at) < t, recheck: r.recheck === 1, explanation: r.rating ?? null,
        explanationIssues: r.rating_issues ? JSON.parse(r.rating_issues) : [], explanationNote: r.rating_note ?? null, at: r.cant_at ?? r.verdict_at ?? r.answered_at ?? null });
    }
  }
  for (const qv of questionVersionIds) {
    const s = out[qv], keptAt = s.kept?.at ?? '';
    const after = (r) => !keptAt || r.at > keptAt;
    const open = s.reviews.filter((r) => ['key_wrong', 'unsure', 'answered_differently'].includes(r.state) && after(r));
    const answers = new Set(s.reviews.filter((r) => r.chosen).map((r) => r.chosen));
    s.blocked = open.length > 0;
    s.reviewed = Boolean(s.kept) || (s.reviews.length > 0 && !s.reviews.some((r) => r.state === 'pending') && s.reviews.some((r) => r.state === 'agrees' || r.state === 'reviewer_wrong'));
    s.needsYou = s.blocked || (answers.size > 1 && !s.kept) || s.reviews.some((r) => ((r.state === 'guessed' || r.state === 'cant_judge') && after(r)) || r.overdue);
  }
  return out;
}

// What release needs from review (ADR-249, ADR-251).
export async function releaseReviewState(db, questionVersionId, now = new Date()) {
  const s = (await reviewSummaries(db, [questionVersionId], now))[questionVersionId];
  return { blocked: s.blocked, reviewed: s.reviewed };
}
export async function releaseBlocked(db, questionVersionId) {
  return (await releaseReviewState(db, questionVersionId)).blocked;
}

// ---- reviewer side ----

export async function reviewerRow(db, userId) {
  const r = await one(db, 'SELECT user_id, display_name, level, active, agreed_at, consent_name, consent_certificate, away_until FROM recalled_reviewers WHERE user_id = ?', String(userId).toLowerCase());
  return r && r.active === 1 ? r : null;
}

export async function reviewerMe(db, userId) {
  const r = await reviewerRow(db, userId);
  if (!r) return { contractId: 'recalled-reviewer-me-v1', reviewer: false };
  return { contractId: 'recalled-reviewer-me-v1', reviewer: true, displayName: r.display_name, level: r.level, agreed: Boolean(r.agreed_at), consentName: r.consent_name === 1, consentCertificate: r.consent_certificate === 1,
    awayUntil: r.away_until ?? null };
}

export async function agree(db, { userId, consentName, consentCertificate, now }) {
  if (typeof consentName !== 'boolean' || typeof consentCertificate !== 'boolean') fail('recalled_reviewer_agree_invalid');
  const r = await reviewerRow(db, userId);
  if (!r) fail('recalled_reviewer_required');
  const at = now.toISOString();
  await db.batch([
    db.prepare('UPDATE recalled_reviewers SET agreed_at = coalesce(agreed_at, ?), consent_name = ?, consent_certificate = ?, updated_at = ? WHERE user_id = ?')
      .bind(at, consentName ? 1 : 0, consentCertificate ? 1 : 0, at, r.user_id),
    db.prepare("INSERT INTO recalled_reviewer_events (user_id, action, detail, actor_id, recorded_at) VALUES (?, 'agreed', ?, ?, ?)")
      .bind(r.user_id, JSON.stringify({ consentName, consentCertificate }), r.user_id, at),
  ]);
  return reviewerMe(db, userId);
}

async function requireAgreed(db, userId) {
  const r = await reviewerRow(db, userId);
  if (!r) fail('recalled_reviewer_required');
  if (!r.agreed_at) fail('recalled_reviewer_agreement_required');
  return r;
}

const QUESTION_COLS = 'q.question_version_id qv, q.stem, q.options, q.answer_option_id, q.explanation, t.label';
const itemOf = (row) => ({ assignmentId: row.id, questionVersionId: row.qv, label: row.label, stem: row.stem, options: JSON.parse(row.options).map((o) => ({ optionId: o.optionId, text: o.text })),
  dueAt: row.due_at, images: row.images ?? 0 });

// The reviewer's open work, oldest due first. A question not yet answered comes without its key.
// A mismatch waiting for a verdict comes with the key, their answer and the explanation.
export async function reviewerQueue(db, { userId, now }) {
  const r = await requireAgreed(db, userId);
  const rows = await all(db, `SELECT a.id, ${DUE('a')} due_at, ${QUESTION_COLS}, s.chosen_option_id chosen, s.matched,
      (SELECT count(*) FROM catalog_question_recalled_images i WHERE i.question_version_id = q.question_version_id AND i.role = 'prompt') images,
      EXISTS (SELECT 1 FROM recalled_review_assignments e JOIN catalog_questions eq ON eq.question_version_id = e.question_version_id
        WHERE e.reviewer_id = a.reviewer_id AND eq.question_id = q.question_id AND eq.version < q.version) recheck
    FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id
    LEFT JOIN recalled_review_answers s ON s.assignment_id = a.id LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id
    WHERE a.reviewer_id = ? AND ${CURRENT} AND NOT ${CLOSED('a')} AND (s.assignment_id IS NULL OR (s.matched = 0 AND v.assignment_id IS NULL))
    ORDER BY due_at, a.id LIMIT 200`, r.user_id);
  // ADR-252: the first item is what the page shows; note when it was first shown (never changed afterwards).
  if (rows[0] && !rows[0].chosen) await db.prepare('INSERT OR IGNORE INTO recalled_review_views (assignment_id, first_shown_at) VALUES (?, ?)').bind(rows[0].id, now.toISOString()).run();
  const done = (await one(db, `SELECT count(*) n FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id
    LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id WHERE a.reviewer_id = ? AND (s.matched = 1 OR v.assignment_id IS NOT NULL)`, r.user_id)).n;
  const week = (await one(db, `SELECT count(*) n FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id
    WHERE a.reviewer_id = ? AND s.answered_at >= ?`, r.user_id, new Date(now.getTime() - 7 * DAY_MS).toISOString())).n;
  // The reviewer's own earlier sources, offered as suggestions (most recent first).
  const sources = (await all(db, `SELECT v.source, max(v.recorded_at) at FROM recalled_review_verdicts v JOIN recalled_review_assignments a ON a.id = v.assignment_id
    WHERE a.reviewer_id = ? AND v.source IS NOT NULL GROUP BY v.source ORDER BY at DESC LIMIT 12`, r.user_id)).map((x) => x.source);
  const at = now.getTime();
  return { contractId: 'recalled-reviewer-queue-v2', done, open: rows.length, doneThisWeek: week, nextDueAt: rows[0]?.due_at ?? null, sources,
    items: rows.map((row) => row.chosen
      ? { ...itemOf(row), stage: 'verdict', recheck: row.recheck === 1, chosenOptionId: row.chosen, answerOptionId: row.answer_option_id, explanation: row.explanation, overdue: Date.parse(row.due_at) < at }
      : { ...itemOf(row), stage: 'answer', recheck: row.recheck === 1, overdue: Date.parse(row.due_at) < at }) };
}

// The reviewer's finished work, newest first, with what the owner did: kept the key, edited the question (a newer
// version exists), released it, or not decided yet. This is how a reviewer learns when the key was right.
export async function reviewerHistory(db, { userId }) {
  const r = await requireAgreed(db, userId);
  const rows = await all(db, `SELECT a.id, q.question_version_id qv, q.question_id qid, q.version, q.status, substr(q.stem, 1, 200) stem, q.options, q.answer_option_id key, t.label,
      s.chosen_option_id chosen, s.matched, s.confidence, s.answered_at, v.verdict, v.source, v.recorded_at verdict_at,
      (SELECT k.note FROM recalled_review_resolutions k WHERE k.question_version_id = q.question_version_id ORDER BY k.id DESC LIMIT 1) kept,
      (SELECT max(x.version) FROM catalog_questions x WHERE x.question_id = q.question_id) latest
    FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id
    JOIN catalog_questions q ON q.question_version_id = a.question_version_id JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id
    WHERE a.reviewer_id = ? ORDER BY s.answered_at DESC, a.id DESC LIMIT 100`, r.user_id);
  return { contractId: 'recalled-reviewer-history-v1', items: rows.map((x) => {
    const text = (id) => JSON.parse(x.options).find((o) => o.optionId === id)?.text ?? '';
    const outcome = x.latest > x.version ? 'edited' : x.status === 'published' ? 'released' : x.kept ? 'key_kept' : 'waiting';
    return { assignmentId: x.id, questionVersionId: x.qv, label: x.label, stem: x.stem, chosenOptionId: x.chosen, chosenText: text(x.chosen), answerOptionId: x.key, answerText: text(x.key),
      matched: x.matched === 1, confidence: x.confidence, verdict: x.verdict ?? null, source: x.source ?? null, answeredAt: x.answered_at, outcome, ownerNote: outcome === 'key_kept' ? x.kept : null };
  }) };
}

// For "Report another problem": the question version and its primary concept, if the reviewer is assigned to it.
export async function reviewerReportTarget(db, { userId, assignmentId }) {
  const row = await ownAssignment(db, userId, assignmentId);
  const c = await one(db, "SELECT concept_id FROM catalog_question_concepts WHERE question_version_id = ? AND role = 'primary' ORDER BY position LIMIT 1", row.qv);
  if (!c) fail('recalled_review_not_found');
  return { questionVersionId: row.qv, conceptId: c.concept_id };
}

async function ownAssignment(db, userId, assignmentId, allowClosed = false) {
  if (!Number.isSafeInteger(assignmentId) || assignmentId < 1) fail('recalled_review_invalid');
  const r = await requireAgreed(db, userId);
  const row = await one(db, `SELECT a.id, a.due_at, ${QUESTION_COLS}, ${CLOSED('a')} closed FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id WHERE a.id = ? AND a.reviewer_id = ?`, assignmentId, r.user_id);
  if (!row) fail('recalled_review_not_found');
  if (!(await one(db, `SELECT 1 ok FROM catalog_questions q WHERE q.question_version_id = ? AND ${CURRENT}`, row.qv))) fail('recalled_review_stale');
  if (row.closed === 1 && !allowClosed) fail('recalled_review_closed');
  return row;
}

// Saves the blind answer, then returns the key. Never changes a saved answer.
export async function submitAnswer(db, { userId, assignmentId, optionId, confidence, now }) {
  if (typeof optionId !== 'string' || !Number.isInteger(confidence) || confidence < 1 || confidence > 3) fail('recalled_review_invalid');
  const row = await ownAssignment(db, userId, assignmentId);
  const options = JSON.parse(row.options);
  if (!options.some((o) => o.optionId === optionId)) fail('recalled_review_invalid');
  // A repeat Save (double tap, retry on a slow connection) returns the answer already saved; it never changes it.
  const saved = await one(db, 'SELECT chosen_option_id, matched FROM recalled_review_answers WHERE assignment_id = ?', assignmentId);
  if (saved) return { contractId: 'recalled-review-answer-v1', assignmentId, matched: saved.matched === 1, chosenOptionId: saved.chosen_option_id, answerOptionId: row.answer_option_id,
    explanation: row.explanation, needsVerdict: saved.matched !== 1 && !(await one(db, 'SELECT 1 ok FROM recalled_review_verdicts WHERE assignment_id = ?', assignmentId)), alreadySaved: true };
  const matched = optionId === row.answer_option_id;
  try{await db.batch([previewUnanswered(db,'recalled_preview_answer_current',assignmentId,String(userId).toLowerCase(),true),
    db.prepare('INSERT INTO recalled_review_answers (assignment_id, chosen_option_id, confidence, matched, answered_at) VALUES (?,?,?,?,?)')
      .bind(assignmentId, optionId, confidence, matched ? 1 : 0, now.toISOString())]);}
  catch(e){if(!assertionFailed(e))throw e;
    // Retry only the read of an existing answer, never a new write after a lost race.
    await ownAssignment(db,userId,assignmentId);
    const prior=await one(db,'SELECT chosen_option_id, matched FROM recalled_review_answers WHERE assignment_id=?',assignmentId);
    if(prior)return {contractId:'recalled-review-answer-v1',assignmentId,matched:prior.matched===1,chosenOptionId:prior.chosen_option_id,answerOptionId:row.answer_option_id,explanation:row.explanation,needsVerdict:prior.matched!==1&&!(await one(db,'SELECT 1 ok FROM recalled_review_verdicts WHERE assignment_id=?',assignmentId)),alreadySaved:true};
    fail('recalled_review_stale');
  }
  return { contractId: 'recalled-review-answer-v1', assignmentId, matched, chosenOptionId: optionId, answerOptionId: row.answer_option_id, explanation: row.explanation, needsVerdict: !matched };
}

// After a mismatch: "I was wrong", "key is wrong" or "unsure". A source is required for the last two.
export async function submitVerdict(db, { userId, assignmentId, verdict, source = null, sourceParts = null, comment = null, now }) {
  if (!VERDICTS.includes(verdict)) fail('recalled_review_invalid');
  // ADR-252: the source in parts (work, edition or year, page or section); the joined text is kept as the source.
  let parts = null;
  if (sourceParts !== null) {
    if (source !== null || typeof sourceParts !== 'object' || Array.isArray(sourceParts) || Object.keys(sourceParts).some((k) => !['work', 'edition', 'locator'].includes(k))) fail('recalled_review_invalid');
    const work = text(sourceParts.work, 160), edition = sourceParts.edition == null || sourceParts.edition === '' ? null : text(sourceParts.edition, 60),
      locator = sourceParts.locator == null || sourceParts.locator === '' ? null : text(sourceParts.locator, 80);
    if (!work || work.length < 2 || (sourceParts.edition && !edition) || (sourceParts.locator && !locator)) fail('recalled_review_invalid');
    parts = { work, edition, locator }; source = [work, edition, locator].filter(Boolean).join(', ');
  }
  const src = source === null ? null : text(source, 300);
  if (source !== null && (!src || src.length < 3)) fail('recalled_review_invalid');
  if (verdict !== 'reviewer_wrong' && !src) fail('recalled_review_source_required');
  const note = comment === null ? null : text(comment, 1000);
  if (comment !== null && !note) fail('recalled_review_invalid');
  await ownAssignment(db, userId, assignmentId);
  const a = await one(db, 'SELECT matched FROM recalled_review_answers WHERE assignment_id = ?', assignmentId);
  if (!a) fail('recalled_review_answer_first');
  if (a.matched === 1) fail('recalled_review_no_verdict_needed');
  const saved = await one(db, 'SELECT verdict FROM recalled_review_verdicts WHERE assignment_id = ?', assignmentId);
  if (saved) return { contractId: 'recalled-review-verdict-v1', assignmentId, verdict: saved.verdict, alreadySaved: true };
  const st = [db.prepare('INSERT INTO recalled_review_verdicts (assignment_id, verdict, source, comment, recorded_at) VALUES (?,?,?,?,?)')
    .bind(assignmentId, verdict, src, note, now.toISOString())];
  if (parts) st.push(db.prepare('INSERT INTO recalled_review_verdict_sources (assignment_id, work, edition, locator) VALUES (?,?,?,?)').bind(assignmentId, parts.work, parts.edition, parts.locator));
  await db.batch(st);
  return { contractId: 'recalled-review-verdict-v1', assignmentId, verdict };
}

// ADR-252: "Can't judge this": the reviewer sends a question back without answering (outside their knowledge).
// Only before answering. The question goes to the owner's Needs you and is assigned to someone else next time.
export async function cantJudge(db, { userId, assignmentId, note = null, now }) {
  const row = await ownAssignment(db, userId, assignmentId, true);
  const n = note === null || note === '' ? null : text(note, 300);
  if (note !== null && note !== '' && !n) fail('recalled_review_invalid');
  const prior = await one(db, "SELECT action FROM recalled_review_assignment_events WHERE assignment_id = ? AND action IN ('withdrawn','cant_judge') ORDER BY id LIMIT 1", row.id);
  if (prior?.action === 'cant_judge') return { contractId: 'recalled-review-cant-judge-v1', assignmentId, alreadySaved: true };
  if (prior) fail('recalled_review_closed');
  if (await one(db, 'SELECT 1 ok FROM recalled_review_answers WHERE assignment_id = ?', assignmentId)) fail('recalled_review_already_answered');
  try{await db.batch([previewUnanswered(db,'recalled_preview_cant_judge_current',assignmentId,String(userId).toLowerCase(),true),
    db.prepare("INSERT INTO recalled_review_assignment_events (assignment_id, action, note, actor_id, recorded_at) VALUES (?, 'cant_judge', ?, ?, ?)")
      .bind(assignmentId,n,String(userId).toLowerCase(),now.toISOString())]);}
  catch(e){if(!assertionFailed(e))throw e;fail('recalled_review_stale');}
  return { contractId: 'recalled-review-cant-judge-v1', assignmentId };
}

// ADR-252: one-tap rating of the explanation, after answering. A repeat returns the saved rating.
// ADR-253: "unclear" needs at least one problem from the list or a note saying what is wrong.
export const EXPLANATION_ISSUES = Object.freeze(['why_key', 'why_not_others', 'wrong_or_outdated', 'confusing', 'missing_data']);
export async function rateExplanation(db, { userId, assignmentId, rating, issues = [], note = null, now }) {
  if (!['clear', 'unclear'].includes(rating)) fail('recalled_review_invalid');
  if (!Array.isArray(issues) || issues.some((x) => !EXPLANATION_ISSUES.includes(x)) || new Set(issues).size !== issues.length) fail('recalled_review_invalid');
  const n = note === null || note === '' ? null : text(note, 1000);
  if (note !== null && note !== '' && !n) fail('recalled_review_invalid');
  if (rating === 'clear' && (issues.length || n)) fail('recalled_review_invalid');
  if (rating === 'unclear' && !issues.length && !n) fail('recalled_review_explanation_reason_required');
  await ownAssignment(db, userId, assignmentId, true);
  if (!(await one(db, 'SELECT 1 ok FROM recalled_review_answers WHERE assignment_id = ?', assignmentId))) fail('recalled_review_answer_first');
  const saved = await one(db, 'SELECT rating, issues, note FROM recalled_review_explanation_ratings WHERE assignment_id = ?', assignmentId);
  if (saved) return { contractId: 'recalled-review-rating-v1', assignmentId, rating: saved.rating, issues: saved.issues ? JSON.parse(saved.issues) : [], note: saved.note ?? null, alreadySaved: true };
  await db.prepare('INSERT INTO recalled_review_explanation_ratings (assignment_id, rating, issues, note, recorded_at) VALUES (?,?,?,?,?)')
    .bind(assignmentId, rating, issues.length ? JSON.stringify(issues) : null, n, now.toISOString()).run();
  return { contractId: 'recalled-review-rating-v1', assignmentId, rating, issues, note: n };
}

// ADR-252: the reviewer says they are away until a date (or back: null). Nothing new is assigned meanwhile.
export async function setAway(db, { userId, awayUntil, now }) {
  const r = await requireAgreed(db, userId);
  if (awayUntil !== null && (typeof awayUntil !== 'string' || !DATE.test(awayUntil) || Number.isNaN(Date.parse(awayUntil)) || awayUntil < now.toISOString().slice(0, 10))) fail('recalled_reviewer_invalid');
  const at = now.toISOString();
  await db.batch([
    db.prepare('UPDATE recalled_reviewers SET away_until = ?, updated_at = ? WHERE user_id = ?').bind(awayUntil, at, r.user_id),
    db.prepare("INSERT INTO recalled_reviewer_events (user_id, action, detail, actor_id, recorded_at) VALUES (?, 'updated', ?, ?, ?)").bind(r.user_id, JSON.stringify({ awayUntil }), r.user_id, at),
  ]);
  return reviewerMe(db, userId);
}

// ADR-252: the owner withdraws an open assignment, extends its due date, or reassigns it to another active reviewer
// (withdraw + a new assignment). Answered assignments are not changed.
export async function changeAssignment(db, { assignmentId, action, dueDays = null, toUserId = null, note = null, reviewerId = null, actor, now }) {
  if (!Number.isSafeInteger(assignmentId) || assignmentId < 1 || (reviewerId!==null&&(typeof reviewerId!=='string'||!UUID.test(reviewerId))) || !['withdraw', 'extend', 'reassign'].includes(action)) fail('recalled_assignment_change_invalid');
  if ((action === 'extend' || action === 'reassign') && (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 30)) fail('recalled_assignment_change_invalid');
  if (action === 'reassign' && (typeof toUserId !== 'string' || !UUID.test(toUserId))) fail('recalled_assignment_change_invalid');
  const n = note === null || note === '' ? null : text(note, 300);
  if (note !== null && note !== '' && !n) fail('recalled_assignment_change_invalid');
  const a = await one(db, `SELECT a.id, a.question_version_id qv, a.reviewer_id rid, a.double_check, ${CLOSED('a')} closed,
      EXISTS (SELECT 1 FROM recalled_review_answers s WHERE s.assignment_id = a.id) answered,
      EXISTS (SELECT 1 FROM catalog_questions q WHERE q.question_version_id = a.question_version_id AND ${CURRENT}) current
    FROM recalled_review_assignments a WHERE a.id = ?`, assignmentId);
  if (!a) fail('recalled_assignment_not_found');
  if (a.closed === 1 || a.answered === 1 || a.current !== 1 || (reviewerId!==null&&a.rid!==reviewerId.toLowerCase())) fail('recalled_assignment_not_open');
  const at = now.toISOString(), due = dueDays ? new Date(now.getTime() + dueDays * DAY_MS).toISOString() : null;
  const ev = (action2, dueAt) => db.prepare('INSERT INTO recalled_review_assignment_events (assignment_id, action, due_at, note, actor_id, recorded_at) VALUES (?,?,?,?,?,?)').bind(assignmentId, action2, dueAt, n, actor, at);
  const guarded=async statements=>{try{await db.batch([previewUnanswered(db,'recalled_preview_change_current',assignmentId,a.rid),...statements]);}catch(e){if(assertionFailed(e))fail('recalled_assignment_not_open');throw e;}};
  if (action === 'extend') { await guarded([ev('extended', due)]); return { contractId: 'recalled-assignment-change-v1', assignmentId, action, dueAt: due }; }
  if (action === 'withdraw') { await guarded([ev('withdrawn', null)]); return { contractId: 'recalled-assignment-change-v1', assignmentId, action }; }
  const to = toUserId.toLowerCase();
  if (to === a.rid) fail('recalled_assignment_same_reviewer');
  if (!(await one(db, 'SELECT 1 ok FROM recalled_reviewers WHERE user_id = ? AND active = 1', to))) fail('recalled_assignment_reviewer_unavailable');
  if (await one(db, 'SELECT 1 ok FROM recalled_review_assignments WHERE question_version_id = ? AND reviewer_id = ?', a.qv, to)) fail('recalled_assignment_reviewer_had_it');
  await guarded([db.prepare("INSERT INTO mlos_batch_assertions(code,ok) SELECT 'recalled_preview_target_current', EXISTS(SELECT 1 FROM recalled_reviewers WHERE user_id=? AND active=1) AND NOT EXISTS(SELECT 1 FROM recalled_review_assignments WHERE question_version_id=? AND reviewer_id=?)").bind(to,a.qv,to),ev('withdrawn', null),
    db.prepare('INSERT INTO recalled_review_assignments (question_version_id, reviewer_id, double_check, assigned_by, assigned_at, due_at) VALUES (?,?,?,?,?,?)').bind(a.qv, to, a.double_check, actor, at, due)]);
  return { contractId: 'recalled-assignment-change-v1', assignmentId, action, toUserId: to, dueAt: due };
}

// ADR-254: categories after the intake check, from what the intake already stored. Per subject, split into questions
// with and without a question image; each group counts practice-eligible vs held, the AI key check, guideline-dependent,
// task type, exam and year, and (for versions in Admin preview or released) where review stands.
export async function recalledCategories(db, now = new Date()) {
  const drafts = await all(db, `SELECT d.question_id id, d.subject, d.practice_eligible eligible, json_array_length(d.document, '$.questionImages') imgs,
      json_extract(d.document, '$.enrichment.keyCheck') kc, json_extract(d.document, '$.enrichment.guidelineDependent') gd,
      json_extract(d.document, '$.enrichment.taskType') task, json_extract(d.document, '$.recalledIn') recalled,
      (SELECT q.question_version_id FROM catalog_questions q WHERE q.question_id = d.question_id ORDER BY q.version DESC LIMIT 1) qv,
      (SELECT q.status FROM catalog_questions q WHERE q.question_id = d.question_id ORDER BY q.version DESC LIMIT 1) status
    FROM content_recalled_question_drafts d ORDER BY d.subject, d.question_id`);
  const sums = await reviewSummaries(db, drafts.filter((x) => x.status === 'admin_preview').map((x) => x.qv), now);
  const bump = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
  const group = () => ({ total: 0, inPractice: 0, heldOut: 0, guidelineDependent: 0, keyCheck: {}, taskType: {}, exam: {}, review: {} });
  const subjects = new Map();
  for (const x of drafts) {
    if (!subjects.has(x.subject)) subjects.set(x.subject, { subject: x.subject, total: 0, withImage: group(), withoutImage: group() });
    const s = subjects.get(x.subject); s.total++;
    const g = (x.imgs ?? 0) > 0 ? s.withImage : s.withoutImage;
    g.total++;
    if (x.eligible === 1) g.inPractice++; else g.heldOut++;
    if (x.gd === 1) g.guidelineDependent++;
    bump(g.keyCheck, x.kc ?? 'none'); bump(g.taskType, x.task ?? 'not_set');
    try { for (const r of JSON.parse(x.recalled ?? '[]')) for (const y of r.years ?? []) bump(g.exam, r.exam + ' ' + y); } catch { /* checked at intake */ }
    const sum = sums[x.qv];
    bump(g.review, x.status === 'published' ? 'released' : !x.status ? 'not_in_preview' : x.status !== 'admin_preview' ? 'other'
      : !sum?.reviews.length ? 'not_assigned' : sum.needsYou ? 'needs_you' : sum.reviewed ? 'reviewed' : 'with_reviewers');
  }
  return { contractId: 'recalled-categories-v1', subjects: [...subjects.values()] };
}

// ADR-254: one reviewer's open (unanswered, not withdrawn) work on current versions, for withdrawing in bulk.
export async function openAssignments(db, { reviewerId, page = false, after = '', subject = '', image = '' }) {
  if (typeof reviewerId !== 'string' || !UUID.test(reviewerId)) fail('recalled_reviewer_invalid');
  const reviewer = reviewerId.toLowerCase();
  if (page && (typeof after !== 'string' || (after !== '' && (!/^[1-9][0-9]*$/.test(after) || !Number.isSafeInteger(Number(after)))) ||
      typeof subject !== 'string' || subject.length > 120 || subject !== subject.trim() || !['','with','without'].includes(image))) fail('recalled_reviewer_invalid');
  const hasImage = "EXISTS (SELECT 1 FROM catalog_question_recalled_images i WHERE i.question_version_id = q.question_version_id AND i.role = 'prompt')";
  const from = `FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id LEFT JOIN content_recalled_question_drafts d ON d.question_id = q.question_id
    WHERE a.reviewer_id = ? AND ${CURRENT} AND NOT ${CLOSED('a')} AND NOT EXISTS (SELECT 1 FROM recalled_review_answers s WHERE s.assignment_id = a.id)`;
  const projection = `SELECT a.id, a.question_version_id qv, ${DUE('a')} due_at, a.double_check, substr(q.stem, 1, 160) stem, t.label, d.subject, ${hasImage} img`;
  const pack = r => ({ assignmentId: r.id, questionVersionId: r.qv, label: r.label, stem: r.stem, subject: r.subject ?? null, image: r.img === 1, doubleCheck: r.double_check === 1, dueAt: r.due_at });
  if (!page) {
    const rows = await all(db, `${projection} ${from} ORDER BY due_at, a.id LIMIT 500`, reviewer);
    return { contractId: 'recalled-open-assignments-v1', reviewerId: reviewer, items: rows.map(pack) };
  }
  const conditions = [subject ? ' AND d.subject = ?' : '', image ? ' AND '+(image==='without'?'NOT ':'')+hasImage : ''].join('');
  const args = [reviewer,...(subject?[subject]:[])];
  // Count is advisory and may change as a reviewer completes work. Cursor uses immutable assignment ID.
  const total = (await one(db, `SELECT count(*) n ${from}${conditions}`, ...args)).n;
  const rows = await all(db, `${projection} ${from}${conditions} AND a.id > ? ORDER BY a.id LIMIT 26`, ...args, Number(after||0));
  const items = rows.slice(0,25).map(pack);
  return { contractId:'recalled-open-assignments-page-v1', reviewerId:reviewer, subject, image, after, total, items, next:rows.length>25?String(items.at(-1).assignmentId):null };
}

// ADR-254: the same change for many open assignments. Each is checked on its own: the ones that can change do,
// the rest are listed with the reason (already answered, already withdrawn, the new reviewer had it…).
export async function changeAssignments(db, { assignmentIds, action, dueDays = null, toUserId = null, note = null, reviewerId = null, actor, now }) {
  if (!Array.isArray(assignmentIds) || !assignmentIds.length || assignmentIds.length > 200 || new Set(assignmentIds).size !== assignmentIds.length
    || assignmentIds.some((x) => !Number.isSafeInteger(x) || x < 1)) fail('recalled_assignment_change_invalid');
  const changed = [], refused = [];
  for (const assignmentId of assignmentIds) {
    try { await changeAssignment(db, { assignmentId, action, dueDays, toUserId, note, reviewerId, actor, now }); changed.push(assignmentId); }
    catch (e) { if (e instanceof RecalledReviewError && e.code !== 'recalled_assignment_change_invalid') refused.push({ assignmentId, reason: e.code }); else throw e; }
  }
  return { contractId: 'recalled-assignments-change-v1', action, changed, refused };
}

// Prompt images for a question the reviewer is assigned (current version only).
export async function reviewerMayViewImage(db, userId, questionVersionId) {
  const r = await reviewerRow(db, userId);
  if (!r?.agreed_at) return false;
  return Boolean(await one(db, `SELECT 1 ok FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    WHERE a.reviewer_id = ? AND a.question_version_id = ? AND ${CURRENT} AND NOT ${CLOSED('a')}`, r.user_id, questionVersionId));
}
