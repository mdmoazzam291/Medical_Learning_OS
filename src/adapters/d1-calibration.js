// ADR-223 / ADR-239: the attempts that answer calibration reads, for one learner (study-api's
// /answer-confidence/calibration) or for every learner (owner-api's /learner-calibration).
// One query for both, so the learner's own card and the Admin's pooled view cannot drift apart.
// Read-only. Key trust is the latest verification event for the attempted version, else the
// attempt's own stamp; versions of one question share its question id.
const SELECT = `SELECT a.learner_id, a.id AS attempt_id, a.recorded_at, json_extract(a.event, '$.correct') AS correct, c.confidence,
    coalesce((SELECT cq.question_id FROM catalog_questions cq WHERE cq.question_version_id = json_extract(a.event, '$.questionVersionId') LIMIT 1),
      json_extract(a.event, '$.questionVersionId')) AS question_id,
    coalesce((SELECT k.level FROM question_key_verification_events k WHERE k.question_version_id = json_extract(a.event, '$.questionVersionId')
      ORDER BY k.recorded_at DESC, k.id DESC LIMIT 1), t.trust_level, 'unknown') AS key_trust
  FROM study_attempts a
  LEFT JOIN study_answer_confidence_events c ON c.attempt_id = a.id AND c.learner_id = a.learner_id
  LEFT JOIN study_attempt_trust t ON t.attempt_id = a.id`;

const attempt = (r) => ({ attemptId: r.attempt_id, recordedAt: r.recorded_at, questionId: r.question_id,
  correct: r.correct === 1 ? true : r.correct === 0 ? false : null, confidence: r.confidence ?? null, keyTrust: r.key_trust });

async function read(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results; }

export async function calibrationAttempts(db, learnerId) {
  return (await read(db, `${SELECT} WHERE a.learner_id = ?`, learnerId)).map(attempt);
}

// Only learners who gave at least one confidence choice are read; the others cannot contribute.
export async function calibrationAttemptsByLearner(db) {
  const rows = await read(db, `${SELECT} WHERE a.learner_id IN (SELECT DISTINCT learner_id FROM study_answer_confidence_events)`);
  const byLearner = new Map();
  for (const r of rows) {
    if (!byLearner.has(r.learner_id)) byLearner.set(r.learner_id, []);
    byLearner.get(r.learner_id).push(attempt(r));
  }
  return byLearner;
}
