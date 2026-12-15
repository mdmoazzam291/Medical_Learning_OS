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

// ---- owner side ----

export async function listReviewers(db) {
  const rows = await all(db, `SELECT r.user_id, r.display_name, r.level, r.active, r.registration_no, r.verified_at, r.agreed_at, r.consent_name, r.consent_certificate,
      (SELECT count(*) FROM recalled_review_assignments a WHERE a.reviewer_id = r.user_id) assigned,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id WHERE a.reviewer_id = r.user_id) answered
    FROM recalled_reviewers r ORDER BY r.added_at, r.user_id`);
  return { contractId: 'recalled-reviewers-v1', reviewers: rows.map((r) => ({ userId: r.user_id, displayName: r.display_name, level: r.level, active: r.active === 1,
    registrationNo: r.registration_no, verified: Boolean(r.verified_at), agreed: Boolean(r.agreed_at), consentName: r.consent_name === 1, consentCertificate: r.consent_certificate === 1,
    assigned: r.assigned, answered: r.answered })) };
}

// Add a reviewer, or change one (active, name, registration number, verified). Owner only; the route checks that.
export async function setReviewer(db, { userId, displayName, active, registrationNo, verified, actor, now }) {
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
    if (!sets.length) fail('recalled_reviewer_invalid');
    const action = active === undefined || (active ? 1 : 0) === existing.active ? 'updated' : active ? 'activated' : 'deactivated';
    await db.batch([
      db.prepare(`UPDATE recalled_reviewers SET ${sets.join(', ')}, updated_at = ? WHERE user_id = ?`).bind(...vals, at, id),
      db.prepare('INSERT INTO recalled_reviewer_events (user_id, action, detail, actor_id, recorded_at) VALUES (?,?,?,?,?)')
        .bind(id, action, JSON.stringify({ displayName: displayName !== undefined, active, registrationNo: registrationNo !== undefined, verified }), actor, at),
    ]);
  }
  return { contractId: 'recalled-reviewer-v1', ...(await listReviewers(db)).reviewers.find((r) => r.userId === id) };
}

// Guideline-dependent questions (from the intake AI check) go to every active reviewer; the rest are split evenly.
// Only current Admin-preview versions with no assignment yet are assigned, so pressing the button twice is safe.
export async function assignForReview(db, { dueDays = DEFAULT_DUE_DAYS, actor, now }) {
  if (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 30) fail('recalled_assign_invalid');
  const reviewers = (await all(db, 'SELECT user_id FROM recalled_reviewers WHERE active = 1 ORDER BY added_at, user_id')).map((r) => r.user_id);
  if (!reviewers.length) fail('recalled_assign_no_reviewers');
  const rows = await all(db, `SELECT q.question_version_id qv, json_extract(d.document, '$.enrichment.guidelineDependent') gd
    FROM catalog_questions q LEFT JOIN content_recalled_question_drafts d ON d.question_id = q.question_id
    WHERE ${CURRENT} AND NOT EXISTS (SELECT 1 FROM recalled_review_assignments a WHERE a.question_version_id = q.question_version_id)
    ORDER BY q.question_id LIMIT 500`);
  const at = now.toISOString(), due = new Date(now.getTime() + dueDays * DAY_MS).toISOString();
  const put = db.prepare('INSERT INTO recalled_review_assignments (question_version_id, reviewer_id, double_check, assigned_by, assigned_at, due_at) VALUES (?,?,?,?,?,?)');
  const st = []; const per = Object.fromEntries(reviewers.map((r) => [r, 0])); let single = 0, double = 0;
  for (const r of rows) {
    const both = (r.gd === 1 || r.gd === true) && reviewers.length > 1;
    if (both) { double++; for (const who of reviewers) { st.push(put.bind(r.qv, who, 1, actor, at, due)); per[who]++; } continue; }
    const who = reviewers[single % reviewers.length]; single++;
    st.push(put.bind(r.qv, who, 0, actor, at, due)); per[who]++;
  }
  for (let i = 0; i < st.length; i += 90) await db.batch(st.slice(i, i + 90));
  return { contractId: 'recalled-assign-v1', questions: rows.length, doubleChecked: double, dueAt: due, perReviewer: reviewers.map((r) => ({ userId: r, assigned: per[r] })) };
}

// The owner keeps the key of a flagged version (with a note). Editing instead makes a new version.
export async function keepKey(db, { questionVersionId, note, actor, now }) {
  if (typeof questionVersionId !== 'string' || !QV.test(questionVersionId) || !text(note, 300) || text(note, 300).length < 3) fail('recalled_resolution_invalid');
  const q = await one(db, `SELECT q.question_version_id FROM catalog_questions q WHERE q.question_version_id = ? AND ${CURRENT}`, questionVersionId);
  if (!q) fail('recalled_resolution_not_current');
  await db.prepare("INSERT INTO recalled_review_resolutions (question_version_id, action, note, actor_id, recorded_at) VALUES (?, 'keep_key', ?, ?, ?)")
    .bind(questionVersionId, text(note, 300), actor, now.toISOString()).run();
  return { contractId: 'recalled-resolution-v1', questionVersionId, ...(await reviewSummaries(db, [questionVersionId]))[questionVersionId] };
}

// Per version: each reviewer's result, whether it needs the owner, and whether release is blocked.
// Blocked = a "key is wrong" or "unsure" verdict recorded after the owner's latest "keep key" (or with none).
export async function reviewSummaries(db, questionVersionIds) {
  const out = {};
  for (const qv of questionVersionIds) out[qv] = { reviews: [], needsYou: false, blocked: false, kept: null };
  if (!questionVersionIds.length) return out;
  for (let i = 0; i < questionVersionIds.length; i += 90) {
    const part = questionVersionIds.slice(i, i + 90), marks = part.map(() => '?').join(',');
    const rows = await all(db, `SELECT a.question_version_id qv, a.due_at, r.display_name name, s.chosen_option_id chosen, s.matched, s.answered_at, v.verdict, v.source, v.comment, v.recorded_at verdict_at
      FROM recalled_review_assignments a JOIN recalled_reviewers r ON r.user_id = a.reviewer_id
      LEFT JOIN recalled_review_answers s ON s.assignment_id = a.id LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id
      WHERE a.question_version_id IN (${marks}) ORDER BY a.id`, ...part);
    const kept = await all(db, `SELECT question_version_id qv, note, recorded_at FROM recalled_review_resolutions WHERE question_version_id IN (${marks}) ORDER BY id`, ...part);
    for (const k of kept) out[k.qv].kept = { note: k.note, at: k.recorded_at };
    for (const r of rows) {
      const state = !r.answered_at ? 'pending' : r.matched === 1 ? 'agrees' : r.verdict ?? 'answered_differently';
      out[r.qv].reviews.push({ reviewer: r.name, state, chosen: r.chosen ?? null, source: r.source ?? null, comment: r.comment ?? null, dueAt: r.due_at, at: r.verdict_at ?? r.answered_at ?? null });
    }
  }
  for (const qv of questionVersionIds) {
    const s = out[qv], keptAt = s.kept?.at ?? '';
    const flags = s.reviews.filter((r) => (r.state === 'key_wrong' || r.state === 'unsure') && (!keptAt || r.at > keptAt));
    const answers = new Set(s.reviews.filter((r) => r.chosen).map((r) => r.chosen));
    s.blocked = flags.length > 0;
    s.needsYou = s.blocked || answers.size > 1 || s.reviews.some((r) => r.state === 'answered_differently');
  }
  return out;
}

export async function releaseBlocked(db, questionVersionId) {
  return (await reviewSummaries(db, [questionVersionId]))[questionVersionId].blocked;
}

// ---- reviewer side ----

export async function reviewerRow(db, userId) {
  const r = await one(db, 'SELECT user_id, display_name, level, active, agreed_at, consent_name, consent_certificate FROM recalled_reviewers WHERE user_id = ?', String(userId).toLowerCase());
  return r && r.active === 1 ? r : null;
}

export async function reviewerMe(db, userId) {
  const r = await reviewerRow(db, userId);
  if (!r) return { contractId: 'recalled-reviewer-me-v1', reviewer: false };
  return { contractId: 'recalled-reviewer-me-v1', reviewer: true, displayName: r.display_name, level: r.level, agreed: Boolean(r.agreed_at), consentName: r.consent_name === 1, consentCertificate: r.consent_certificate === 1 };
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
  const rows = await all(db, `SELECT a.id, a.due_at, ${QUESTION_COLS}, s.chosen_option_id chosen, s.matched,
      (SELECT count(*) FROM catalog_question_recalled_images i WHERE i.question_version_id = q.question_version_id AND i.role = 'prompt') images
    FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id
    LEFT JOIN recalled_review_answers s ON s.assignment_id = a.id LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id
    WHERE a.reviewer_id = ? AND ${CURRENT} AND (s.assignment_id IS NULL OR (s.matched = 0 AND v.assignment_id IS NULL))
    ORDER BY a.due_at, a.id LIMIT 200`, r.user_id);
  const done = (await one(db, `SELECT count(*) n FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id
    LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id WHERE a.reviewer_id = ? AND (s.matched = 1 OR v.assignment_id IS NOT NULL)`, r.user_id)).n;
  const at = now.getTime();
  return { contractId: 'recalled-reviewer-queue-v1', done, open: rows.length,
    items: rows.map((row) => row.chosen
      ? { ...itemOf(row), stage: 'verdict', chosenOptionId: row.chosen, answerOptionId: row.answer_option_id, explanation: row.explanation, overdue: Date.parse(row.due_at) < at }
      : { ...itemOf(row), stage: 'answer', overdue: Date.parse(row.due_at) < at }) };
}

async function ownAssignment(db, userId, assignmentId) {
  if (!Number.isSafeInteger(assignmentId) || assignmentId < 1) fail('recalled_review_invalid');
  const r = await requireAgreed(db, userId);
  const row = await one(db, `SELECT a.id, a.due_at, ${QUESTION_COLS} FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id WHERE a.id = ? AND a.reviewer_id = ?`, assignmentId, r.user_id);
  if (!row) fail('recalled_review_not_found');
  if (!(await one(db, `SELECT 1 ok FROM catalog_questions q WHERE q.question_version_id = ? AND ${CURRENT}`, row.qv))) fail('recalled_review_stale');
  return row;
}

// Saves the blind answer, then returns the key. Never changes a saved answer.
export async function submitAnswer(db, { userId, assignmentId, optionId, confidence, now }) {
  if (typeof optionId !== 'string' || !Number.isInteger(confidence) || confidence < 1 || confidence > 3) fail('recalled_review_invalid');
  const row = await ownAssignment(db, userId, assignmentId);
  const options = JSON.parse(row.options);
  if (!options.some((o) => o.optionId === optionId)) fail('recalled_review_invalid');
  if (await one(db, 'SELECT 1 ok FROM recalled_review_answers WHERE assignment_id = ?', assignmentId)) fail('recalled_review_already_answered');
  const matched = optionId === row.answer_option_id;
  await db.prepare('INSERT INTO recalled_review_answers (assignment_id, chosen_option_id, confidence, matched, answered_at) VALUES (?,?,?,?,?)')
    .bind(assignmentId, optionId, confidence, matched ? 1 : 0, now.toISOString()).run();
  return { contractId: 'recalled-review-answer-v1', assignmentId, matched, chosenOptionId: optionId, answerOptionId: row.answer_option_id, explanation: row.explanation, needsVerdict: !matched };
}

// After a mismatch: "I was wrong", "key is wrong" or "unsure". A source is required for the last two.
export async function submitVerdict(db, { userId, assignmentId, verdict, source = null, comment = null, now }) {
  if (!VERDICTS.includes(verdict)) fail('recalled_review_invalid');
  const src = source === null ? null : text(source, 300);
  if (source !== null && (!src || src.length < 3)) fail('recalled_review_invalid');
  if (verdict !== 'reviewer_wrong' && !src) fail('recalled_review_source_required');
  const note = comment === null ? null : text(comment, 1000);
  if (comment !== null && !note) fail('recalled_review_invalid');
  await ownAssignment(db, userId, assignmentId);
  const a = await one(db, 'SELECT matched FROM recalled_review_answers WHERE assignment_id = ?', assignmentId);
  if (!a) fail('recalled_review_answer_first');
  if (a.matched === 1) fail('recalled_review_no_verdict_needed');
  if (await one(db, 'SELECT 1 ok FROM recalled_review_verdicts WHERE assignment_id = ?', assignmentId)) fail('recalled_review_already_answered');
  await db.prepare('INSERT INTO recalled_review_verdicts (assignment_id, verdict, source, comment, recorded_at) VALUES (?,?,?,?,?)')
    .bind(assignmentId, verdict, src, note, now.toISOString()).run();
  return { contractId: 'recalled-review-verdict-v1', assignmentId, verdict };
}

// Prompt images for a question the reviewer is assigned (current version only).
export async function reviewerMayViewImage(db, userId, questionVersionId) {
  const r = await reviewerRow(db, userId);
  if (!r) return false;
  return Boolean(await one(db, `SELECT 1 ok FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    WHERE a.reviewer_id = ? AND a.question_version_id = ? AND ${CURRENT}`, r.user_id, questionVersionId));
}
