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
        WHERE a.reviewer_id = r.user_id AND ${CURRENT} AND NOT EXISTS (SELECT 1 FROM recalled_review_answers s WHERE s.assignment_id = a.id)) open,
      (SELECT count(*) FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
        WHERE a.reviewer_id = r.user_id AND ${CURRENT} AND a.due_at < ? AND NOT EXISTS (SELECT 1 FROM recalled_review_answers s WHERE s.assignment_id = a.id)) overdue,
      (SELECT count(*) FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id WHERE a.reviewer_id = r.user_id AND s.answered_at >= ?) week,
      (SELECT max(s.answered_at) FROM recalled_review_assignments a JOIN recalled_review_answers s ON s.assignment_id = a.id WHERE a.reviewer_id = r.user_id) last_active
    FROM recalled_reviewers r ORDER BY r.added_at, r.user_id`, at, weekAgo);
  return { contractId: 'recalled-reviewers-v2', reviewers: rows.map((r) => ({ userId: r.user_id, displayName: r.display_name, level: r.level, active: r.active === 1,
    registrationNo: r.registration_no, verified: Boolean(r.verified_at), agreed: Boolean(r.agreed_at), consentName: r.consent_name === 1, consentCertificate: r.consent_certificate === 1,
    assigned: r.assigned, answered: r.answered, matched: r.matched, guessed: r.guessed, flagged: r.flagged, keptOverObjection: r.kept_over, open: r.open, overdue: r.overdue,
    answeredThisWeek: r.week, lastActiveAt: r.last_active ?? null })) };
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
    for (const r of s.reviews) if (r.state === 'pending' && r.overdue) overdue.push({ questionVersionId: v.qv, label: v.label, stem: v.stem, reviewer: r.reviewer, dueAt: r.dueAt });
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

// Guideline-dependent questions (from the intake AI check) go to every active reviewer; the rest go to the reviewer
// with the fewest open questions. A new version of a question someone already reviewed goes to a reviewer who has not
// seen that question (and so not its key) when there is one; otherwise it is a re-check, not blind.
// Only current Admin-preview versions with no assignment yet are assigned, so pressing the button twice is safe.
// preview: true counts what would be assigned and writes nothing.
export async function assignForReview(db, { dueDays = DEFAULT_DUE_DAYS, preview = false, actor, now }) {
  if (!Number.isInteger(dueDays) || dueDays < 1 || dueDays > 30 || typeof preview !== 'boolean') fail('recalled_assign_invalid');
  const reviewers = (await all(db, 'SELECT user_id, display_name FROM recalled_reviewers WHERE active = 1 ORDER BY added_at, user_id'));
  if (!reviewers.length) fail('recalled_assign_no_reviewers');
  const ids = reviewers.map((r) => r.user_id);
  const rows = await all(db, `SELECT q.question_version_id qv, q.question_id qid, json_extract(d.document, '$.enrichment.guidelineDependent') gd
    FROM catalog_questions q LEFT JOIN content_recalled_question_drafts d ON d.question_id = q.question_id
    WHERE ${CURRENT} AND NOT EXISTS (SELECT 1 FROM recalled_review_assignments a WHERE a.question_version_id = q.question_version_id)
    ORDER BY q.question_id LIMIT 500`);
  const load = Object.fromEntries(ids.map((r) => [r, 0]));
  for (const x of await all(db, `SELECT a.reviewer_id rid, count(*) n FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    WHERE ${CURRENT} AND NOT EXISTS (SELECT 1 FROM recalled_review_answers s WHERE s.assignment_id = a.id) GROUP BY a.reviewer_id`)) if (x.rid in load) load[x.rid] = x.n;
  const seenRows = rows.length ? await all(db, `SELECT DISTINCT q.question_id qid, a.reviewer_id rid FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    WHERE q.question_id IN (${rows.map(() => '?').join(',')})`, ...rows.map((r) => r.qid)) : [];
  const seen = new Map();
  for (const x of seenRows) { if (!seen.has(x.qid)) seen.set(x.qid, new Set()); seen.get(x.qid).add(x.rid); }
  const at = now.toISOString(), due = new Date(now.getTime() + dueDays * DAY_MS).toISOString();
  const put = db.prepare('INSERT INTO recalled_review_assignments (question_version_id, reviewer_id, double_check, assigned_by, assigned_at, due_at) VALUES (?,?,?,?,?,?)');
  const st = []; const per = Object.fromEntries(ids.map((r) => [r, 0])); let double = 0, recheck = 0, edited = 0;
  for (const r of rows) {
    const saw = seen.get(r.qid) ?? new Set();
    if (saw.size) edited++;
    if ((r.gd === 1 || r.gd === true) && ids.length > 1) {
      double++;
      for (const who of ids) { st.push(put.bind(r.qv, who, 1, actor, at, due)); per[who]++; load[who]++; if (saw.has(who)) recheck++; }
      continue;
    }
    const fresh = ids.filter((who) => !saw.has(who));
    const pool = fresh.length ? fresh : ids;
    const who = pool.reduce((best, x) => (load[x] < load[best] ? x : best), pool[0]);
    if (!fresh.length) recheck++;
    st.push(put.bind(r.qv, who, 0, actor, at, due)); per[who]++; load[who]++;
  }
  if (!preview) for (let i = 0; i < st.length; i += 90) await db.batch(st.slice(i, i + 90));
  return { contractId: 'recalled-assign-v2', preview, questions: rows.length, doubleChecked: double, editedVersions: edited, rechecks: recheck, dueAt: due,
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
    const rows = await all(db, `SELECT a.question_version_id qv, a.due_at, r.display_name name, s.chosen_option_id chosen, s.matched, s.confidence, s.answered_at, v.verdict, v.source, v.comment, v.recorded_at verdict_at,
        EXISTS (SELECT 1 FROM recalled_review_assignments e JOIN catalog_questions eq ON eq.question_version_id = e.question_version_id JOIN catalog_questions cq ON cq.question_version_id = a.question_version_id
          WHERE e.reviewer_id = a.reviewer_id AND eq.question_id = cq.question_id AND eq.version < cq.version) recheck
      FROM recalled_review_assignments a JOIN recalled_reviewers r ON r.user_id = a.reviewer_id
      LEFT JOIN recalled_review_answers s ON s.assignment_id = a.id LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id
      WHERE a.question_version_id IN (${marks}) ORDER BY a.id`, ...part);
    const kept = await all(db, `SELECT question_version_id qv, note, recorded_at FROM recalled_review_resolutions WHERE question_version_id IN (${marks}) ORDER BY id`, ...part);
    for (const k of kept) out[k.qv].kept = { note: k.note, at: k.recorded_at };
    for (const r of rows) {
      const state = !r.answered_at ? 'pending' : r.matched === 1 ? (r.confidence === 1 ? 'guessed' : 'agrees') : r.verdict ?? 'answered_differently';
      out[r.qv].reviews.push({ reviewer: r.name, state, chosen: r.chosen ?? null, confidence: r.confidence ?? null, source: r.source ?? null, comment: r.comment ?? null,
        dueAt: r.due_at, overdue: !r.answered_at && Date.parse(r.due_at) < t, recheck: r.recheck === 1, at: r.verdict_at ?? r.answered_at ?? null });
    }
  }
  for (const qv of questionVersionIds) {
    const s = out[qv], keptAt = s.kept?.at ?? '';
    const after = (r) => !keptAt || r.at > keptAt;
    const open = s.reviews.filter((r) => ['key_wrong', 'unsure', 'answered_differently'].includes(r.state) && after(r));
    const answers = new Set(s.reviews.filter((r) => r.chosen).map((r) => r.chosen));
    s.blocked = open.length > 0;
    s.reviewed = Boolean(s.kept) || (s.reviews.length > 0 && !s.reviews.some((r) => r.state === 'pending') && s.reviews.some((r) => r.state === 'agrees' || r.state === 'reviewer_wrong'));
    s.needsYou = s.blocked || (answers.size > 1 && !s.kept) || s.reviews.some((r) => (r.state === 'guessed' && after(r)) || r.overdue);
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
      (SELECT count(*) FROM catalog_question_recalled_images i WHERE i.question_version_id = q.question_version_id AND i.role = 'prompt') images,
      EXISTS (SELECT 1 FROM recalled_review_assignments e JOIN catalog_questions eq ON eq.question_version_id = e.question_version_id
        WHERE e.reviewer_id = a.reviewer_id AND eq.question_id = q.question_id AND eq.version < q.version) recheck
    FROM recalled_review_assignments a JOIN catalog_questions q ON q.question_version_id = a.question_version_id
    JOIN catalog_question_teaching t ON t.question_version_id = q.question_version_id
    LEFT JOIN recalled_review_answers s ON s.assignment_id = a.id LEFT JOIN recalled_review_verdicts v ON v.assignment_id = a.id
    WHERE a.reviewer_id = ? AND ${CURRENT} AND (s.assignment_id IS NULL OR (s.matched = 0 AND v.assignment_id IS NULL))
    ORDER BY a.due_at, a.id LIMIT 200`, r.user_id);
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
  // A repeat Save (double tap, retry on a slow connection) returns the answer already saved; it never changes it.
  const saved = await one(db, 'SELECT chosen_option_id, matched FROM recalled_review_answers WHERE assignment_id = ?', assignmentId);
  if (saved) return { contractId: 'recalled-review-answer-v1', assignmentId, matched: saved.matched === 1, chosenOptionId: saved.chosen_option_id, answerOptionId: row.answer_option_id,
    explanation: row.explanation, needsVerdict: saved.matched !== 1 && !(await one(db, 'SELECT 1 ok FROM recalled_review_verdicts WHERE assignment_id = ?', assignmentId)), alreadySaved: true };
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
  const saved = await one(db, 'SELECT verdict FROM recalled_review_verdicts WHERE assignment_id = ?', assignmentId);
  if (saved) return { contractId: 'recalled-review-verdict-v1', assignmentId, verdict: saved.verdict, alreadySaved: true };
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
