// ADR-223: how well a learner's pre-answer confidence matches their results ("calibration").
// Pure and rebuildable: computed on read from saved attempts and confidence events; nothing is
// stored. First attempts only, and only on questions whose answer key is confirmed. It is a
// description of past answers, never mastery, readiness or rank, and it changes no score,
// revision timing or Study Now choice.

export const CALIBRATION_CONTRACT = 'answer-calibration-v1';
export const CALIBRATION_LEVELS = Object.freeze([
  Object.freeze({ confidence: 'guess', label: 'Guess' }),
  Object.freeze({ confidence: 'unsure', label: 'Unsure' }),
  Object.freeze({ confidence: 'fairly_sure', label: 'Fairly sure' }),
  Object.freeze({ confidence: 'certain', label: 'Certain' })
]);
// Only these key-trust levels count as a confirmed answer key (ADR-149 levels). key-unverified,
// key-disputed, ai-checked and unknown are left out.
export const CONFIRMED_KEY_LEVELS = Object.freeze(['reviewed', 'verified']);
export const MIN_ANSWERS_PER_LEVEL = 10;
export const MIN_ANSWERS_TOTAL = 50;
const Z95 = 1.959963984540054;

// 95% Wilson score interval for `correct` successes in `answers` trials, as fractions.
export function wilsonInterval(correct, answers, z = Z95) {
  const n = Number(answers); const k = Number(correct);
  if (!Number.isInteger(n) || !Number.isInteger(k) || n <= 0 || k < 0 || k > n) return null;
  const p = k / n; const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

const pct = (x) => Math.round(x * 100);
const byTime = (a, b) => (String(a.recordedAt) < String(b.recordedAt) ? -1 : String(a.recordedAt) > String(b.recordedAt) ? 1
  : String(a.attemptId) < String(b.attemptId) ? -1 : String(a.attemptId) > String(b.attemptId) ? 1 : 0);

// attempts: [{ attemptId, questionId, recordedAt, correct, confidence (string|null), keyTrust }]
// `questionId` groups versions of one question so an edited version is not a second "first try".
export function answerCalibration(attempts, { minPerLevel = MIN_ANSWERS_PER_LEVEL, minTotal = MIN_ANSWERS_TOTAL } = {}) {
  const known = new Set(CALIBRATION_LEVELS.map((l) => l.confidence));
  const confirmed = new Set(CONFIRMED_KEY_LEVELS);
  const rows = (Array.isArray(attempts) ? attempts : []).filter((a) => a && typeof a === 'object');
  const first = new Map();
  for (const a of [...rows].sort(byTime)) {
    const q = a?.questionId == null ? '' : String(a.questionId);
    if (!q || first.has(q)) continue;
    first.set(q, a);
  }
  const tally = new Map(CALIBRATION_LEVELS.map((l) => [l.confidence, { answers: 0, correct: 0 }]));
  const excluded = { keyNotConfirmed: 0, laterAttempts: 0 };
  for (const a of rows) {
    const q = a.questionId == null ? '' : String(a.questionId);
    if (q && a.confidence && known.has(a.confidence) && first.get(q) !== a) excluded.laterAttempts += 1;
  }
  for (const a of first.values()) {
    if (!a.confidence || !known.has(a.confidence) || typeof a.correct !== 'boolean') continue;
    if (!confirmed.has(a.keyTrust)) { excluded.keyNotConfirmed += 1; continue; }
    const t = tally.get(a.confidence);
    t.answers += 1; if (a.correct) t.correct += 1;
  }
  const counted = [...tally.values()].reduce((sum, t) => sum + t.answers, 0);
  const levels = CALIBRATION_LEVELS.map(({ confidence, label }) => {
    const { answers, correct } = tally.get(confidence);
    const interval = wilsonInterval(correct, answers);
    return { confidence, label, answers, correct,
      percent: answers ? pct(correct / answers) : null,
      likelyLow: interval ? pct(interval.low) : null,
      likelyHigh: interval ? pct(interval.high) : null,
      shown: answers >= minPerLevel };
  });
  return { contractId: CALIBRATION_CONTRACT, counted, minTotal, minPerLevel,
    ready: counted >= minTotal, moreNeeded: Math.max(0, minTotal - counted), levels, excluded,
    firstAttemptsOnly: true, confirmedKeyLevels: [...CONFIRMED_KEY_LEVELS],
    scoringAuthority: false, schedulingAuthority: false, recommendationAuthority: false };
}

// "When you chose Certain, you were right 14 of 20 times (70%; likely 48–85%)."
export function calibrationSentence(level) {
  if (!level || !level.shown || !Number.isInteger(level.answers) || level.answers <= 0) return '';
  return `When you chose ${level.label}, you were right ${level.correct} of ${level.answers} times (${level.percent}%; likely ${level.likelyLow}–${level.likelyHigh}%).`;
}

export function calibrationProgressSentence(summary) {
  const more = Number(summary?.moreNeeded);
  if (!Number.isInteger(more) || more <= 0) return '';
  return `Answer ${more} more ${more === 1 ? 'question' : 'questions'} with a confidence choice to see how well your confidence matches your results.`;
}

// ---- ADR-239: calibration across learners (Admin only) ------------------------------------------
// Runs on per-learner summaries from answerCalibration(), so every ADR-223 rule (first tries,
// confirmed keys only) holds unchanged. Only learners whose own summary is ready (50 counted
// answers) contribute; their per-level answers are added and the Wilson range is taken on the
// pooled counts. No per-learner rows leave this function. Below `minLearners` contributing
// learners no level numbers are returned at all, so a single learner's results cannot be read off.
export const POOLED_CALIBRATION_CONTRACT = 'learner-calibration-pooled-v1';
export const MIN_CONTRIBUTING_LEARNERS = 3;

export function pooledCalibration(summaries, { minLearners = MIN_CONTRIBUTING_LEARNERS, minPerLevel = MIN_ANSWERS_PER_LEVEL } = {}) {
  const list = (Array.isArray(summaries) ? summaries : []).filter((s) => s && s.contractId === CALIBRATION_CONTRACT);
  const ready = list.filter((s) => s.ready === true && Number.isInteger(s.counted) && s.counted > 0);
  const learners = ready.length;
  const answers = ready.reduce((sum, s) => sum + s.counted, 0);
  const largest = ready.reduce((max, s) => Math.max(max, s.counted), 0);
  const enoughLearners = learners >= minLearners;
  const tally = new Map(CALIBRATION_LEVELS.map((l) => [l.confidence, { answers: 0, correct: 0 }]));
  for (const s of ready) {
    for (const level of Array.isArray(s.levels) ? s.levels : []) {
      const t = tally.get(level?.confidence);
      if (!t || !Number.isInteger(level.answers) || !Number.isInteger(level.correct)) continue;
      t.answers += level.answers; t.correct += level.correct;
    }
  }
  const levels = !enoughLearners ? [] : CALIBRATION_LEVELS.map(({ confidence, label }) => {
    const { answers: n, correct } = tally.get(confidence);
    const interval = wilsonInterval(correct, n);
    return { confidence, label, answers: n, correct,
      percent: n ? pct(correct / n) : null,
      likelyLow: interval ? pct(interval.low) : null,
      likelyHigh: interval ? pct(interval.high) : null,
      shown: n >= minPerLevel };
  });
  return { contractId: POOLED_CALIBRATION_CONTRACT, learners, minLearners, enoughLearners,
    learnersStillBuilding: list.filter((s) => s.ready !== true && Number.isInteger(s.counted) && s.counted > 0).length,
    answers, largestLearnerShare: answers ? pct(largest / answers) : null,
    minAnswersPerLearner: MIN_ANSWERS_TOTAL, minPerLevel, levels,
    firstAttemptsOnly: true, confirmedKeyLevels: [...CONFIRMED_KEY_LEVELS], perLearnerRows: false,
    scoringAuthority: false, schedulingAuthority: false, recommendationAuthority: false };
}
