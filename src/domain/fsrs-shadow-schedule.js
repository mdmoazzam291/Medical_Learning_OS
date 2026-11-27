// FSRS shadow schedule (ADR-171): replays real memory ratings through FSRS-6 to compare with the
// live binary schedule. Observational only; it never sets due dates. Same logic and settings as
// study-api's buildFsrsShadowSchedule. The FSRS library (ts-fsrs 5.4.2) is passed in, so this
// module has no package dependency; the Worker supplies it when it is bundled.
export const FSRS_SHADOW_ENGINE = Object.freeze({
  package: 'ts-fsrs', packageVersion: '5.4.2', algorithmVersion: 'FSRS-6', configVersion: 'fsrs-shadow-default-v1',
  requestRetention: 0.9, maximumIntervalDays: 36500, enableFuzz: false, enableShortTerm: true,
});

export class FsrsShadowError extends Error { constructor(code) { super(code); this.code = code; } }

export function fsrsShadowScheduler(lib) {
  return lib.fsrs({ request_retention: FSRS_SHADOW_ENGINE.requestRetention, maximum_interval: FSRS_SHADOW_ENGINE.maximumIntervalDays,
    enable_fuzz: FSRS_SHADOW_ENGINE.enableFuzz, enable_short_term: FSRS_SHADOW_ENGINE.enableShortTerm });
}

// lib: { fsrs, createEmptyCard, Rating } from ts-fsrs.
export function buildFsrsShadowSchedule(evidence, liveRevisionRows, nowIso, lib) {
  if (!evidence?.hasReplayableEvidence || !Array.isArray(evidence?.reviews) || !evidence.reviews.length) return null;
  const scheduler = fsrsShadowScheduler(lib);
  const rating = (value) => {
    if (value === 1) return lib.Rating.Again;
    if (value === 2) return lib.Rating.Hard;
    if (value === 3) return lib.Rating.Good;
    if (value === 4) return lib.Rating.Easy;
    throw new FsrsShadowError('invalid_fsrs_shadow_rating');
  };
  const liveByQuestion = new Map((liveRevisionRows ?? []).map((row) => [String(row.question_version_id), row]));
  const fullyRated = new Set((Array.isArray(evidence?.questionCoverage) ? evidence.questionCoverage : [])
    .filter((row) => row?.fullyRated === true).map((row) => String(row.questionVersionId)));
  const grouped = new Map();
  for (const review of evidence.reviews) {
    const questionVersionId = String(review.questionVersionId ?? '');
    if (!questionVersionId) throw new FsrsShadowError('invalid_fsrs_shadow_review');
    if (!fullyRated.has(questionVersionId)) continue;
    const list = grouped.get(questionVersionId) ?? [];
    list.push(review);
    grouped.set(questionVersionId, list);
  }
  const now = new Date(nowIso);
  const items = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([questionVersionId, reviews]) => {
    reviews.sort((a, b) => String(a.reviewedAt).localeCompare(String(b.reviewedAt)) || String(a.attemptId).localeCompare(String(b.attemptId)));
    let card = lib.createEmptyCard(new Date(reviews[0].reviewedAt));
    for (const review of reviews) card = scheduler.next(card, new Date(review.reviewedAt), rating(review.rating)).card;
    const live = liveByQuestion.get(questionVersionId);
    const fsrsDueAt = card.due.toISOString();
    const liveDueAt = live?.due_at ?? null;
    const liveDueMs = liveDueAt ? Date.parse(liveDueAt) : NaN;
    return { questionVersionId, ratedReviewCount: reviews.length, fsrsDueAt, liveDueAt, dueDeltaMs: Number.isFinite(liveDueMs) ? Date.parse(fsrsDueAt) - liveDueMs : null,
      stability: card.stability, difficulty: card.difficulty, scheduledDays: card.scheduled_days, reps: card.reps, lapses: card.lapses, state: card.state,
      retrievabilityNow: scheduler.get_retrievability(card, now, false) };
  });
  return { engine: FSRS_SHADOW_ENGINE, generatedAt: nowIso, itemCount: items.length,
    skippedIncompleteQuestionCount: Math.max(0, Number(evidence?.ratedQuestionCount ?? 0) - items.length), items };
}
