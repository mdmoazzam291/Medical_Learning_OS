// ADR-205: concept retest as a one-off suggestion. Pure: no database, UI or provider code.
// After a confident wrong answer (fairly sure / certain), suggest a *different* question on the same concept
// 2–14 days later, unless the learner has already answered any question on that concept since. Derived only
// from saved attempts and confidence, so it is always rebuildable; it changes no score, schedule or mastery.
export const RETEST_MIN_DAYS = 2;
export const RETEST_MAX_DAYS = 14;
const DAY = 86400000;
const CONFIDENT = new Set(['fairly_sure', 'certain']);

// misses: [{ attemptId, questionVersionId, conceptId, occurredAt, correct, confidence }]
// attempts: every original attempt of the learner [{ conceptId, occurredAt }]
// questions: questions this learner may see [{ questionId, questionVersionId, conceptId (primary) }]
// questionIdOf: questionVersionId -> questionId (for the missed question, which may be retired)
export function retestSuggestions({ misses, attempts, questions, questionIdOf, now, limit = 3 }) {
  const t = now.getTime();
  const due = misses
    .filter((m) => m.correct === false && CONFIDENT.has(m.confidence) && typeof m.conceptId === 'string')
    .map((m) => ({ ...m, at: Date.parse(m.occurredAt) }))
    .filter((m) => Number.isFinite(m.at) && t - m.at >= RETEST_MIN_DAYS * DAY && t - m.at <= RETEST_MAX_DAYS * DAY)
    .sort((a, b) => b.at - a.at);
  const out = [], seen = new Set();
  for (const m of due) {
    if (seen.has(m.conceptId)) continue;
    seen.add(m.conceptId);
    if (attempts.some((a) => a.conceptId === m.conceptId && Date.parse(a.occurredAt) > m.at)) continue; // already revisited
    const missedQuestionId = questionIdOf(m.questionVersionId);
    const other = questions.find((q) => q.conceptId === m.conceptId && q.questionId !== missedQuestionId);
    if (!other) continue; // no different question yet: stay quiet
    out.push({ conceptId: m.conceptId, missedAt: m.occurredAt, questionId: other.questionId, questionVersionId: other.questionVersionId });
    if (out.length >= limit) break;
  }
  return out;
}
