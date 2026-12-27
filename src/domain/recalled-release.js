// ADR-200: turn one stored recalled PYQ document (ADR-199) into a learner-catalogue question held as
// admin_preview, plus its teaching row. Pure: no database, UI or provider code.
import { practiceEligible, normalizeExplanationSource } from './recalled-question.js';
import { documentImages } from './recalled-images.js';

export const RECALLED_CHANGE_REASON = 'Recalled PYQ promoted to Admin preview (ADR-200)';

// Returns { question, teaching } or { skip: reason }. Nothing is invented: exam, year and label come from
// the uploaded document; a question with no explanation, no primary concept or a question image is held back.
// `uploaded` is the set of image asset paths already stored (ADR-201); a question waits until all of its
// images are uploaded, so a stem never refers to an image the learner cannot see.
// Shared structural practice prerequisites; not a release decision.
export function recalledPracticeHold(doc) {
  if (!practiceEligible(doc)) return 'not_practice_eligible';
  const primary = doc.concepts.filter((c) => c.role === 'primary');
  if (primary.length !== 1) return 'primary_concept_missing';
  if (!['exact', 'contains'].includes(primary[0].fit)) return 'primary_concept_unsupported';
  return null;
}

export function recalledCatalogEntry(doc, { actor, now, uploaded = new Set() }) {
  const hold = recalledPracticeHold(doc);
  if (hold) return { skip: hold };
  const primary = doc.concepts.filter((c) => c.role === 'primary');
  if (typeof doc.explanation !== 'string' || !doc.explanation.trim()) return { skip: 'explanation_missing' };
  const images = documentImages(doc);
  if (images.some((i) => !uploaded.has(i.assetPath))) return { skip: 'images_pending' };
  const first = doc.recalledIn[0];
  const year = Math.min(...first.years.map(Number));
  const links = [...primary, ...doc.concepts.filter((c) => c.role === 'secondary')].map((c) => ({ conceptId: c.conceptId, role: c.role }));
  const e = doc.enrichment ?? null;
  return {
    question: {
      questionId: doc.id, questionVersionId: `${doc.id}@1`, version: 1, supersedes: null,
      authorId: actor, changeReason: RECALLED_CHANGE_REASON, stem: doc.stem,
      options: doc.options.map((o) => ({ optionId: o.id, text: o.text })), answerOptionId: doc.answerKey,
      explanation: doc.explanation, conceptLinks: links, sourceIds: [],
      provenance: { kind: 'recalled_pyq', exam: first.exam, year, evidence: doc.label },
      status: 'admin_preview', reviews: [], publishedAt: now.toISOString(),
    },
    images,
    teaching: {
      label: doc.label, recalledIn: doc.recalledIn,
      keyStatus: e?.keyCheck === 'agrees' ? 'ai_check_agrees' : 'recalled_unverified',
      keyPoint: e?.keyPoint ?? null, whyCorrect: e?.whyCorrect ?? null,
      distractors: (e?.distractors ?? []).filter((d) => d.whyWrong).map((d) => ({ option: d.option, whyWrong: d.whyWrong })),
      taskType: e?.taskType ?? null, method: e ? e.method : null,
      // ADR-220: Admin only; never part of what learners see.
      explanationSource: normalizeExplanationSource(doc.explanationSource) ?? { kind: 'unknown' },
    },
  };
}

// A learner-catalogue concept row from an accepted private identity document.
export function catalogConceptFromIdentity(conceptId, accepted) {
  const clean = (xs) => [...new Set((Array.isArray(xs) ? xs : []).filter((x) => typeof x === 'string' && x.trim()))];
  const label = typeof accepted?.label === 'string' && accepted.label.trim() ? accepted.label : null;
  if (!label) return null;
  return { conceptId, label, aliases: clean(accepted.aliases).filter((a) => a !== label), subjectTags: clean(accepted.classification?.subjects) };
}

// ADR-200 step 3: what the answer screen shows after a recalled question is answered. Built from the stored
// teaching row; the selected option's "why wrong" is pulled out so the learner sees their own error first.
// `method` never leaves the server, and nothing here says how the text was made.
export function recalledTeachingView(t, { selectedOptionId, answerOptionId, options }) {
  if (!t) return null;
  const text = (id) => options.find((o) => o.optionId === id)?.text ?? null;
  const wrong = new Map(t.distractors.map((d) => [d.option, d.whyWrong]));
  const chosenWrong = selectedOptionId !== answerOptionId ? { optionId: selectedOptionId, text: text(selectedOptionId), whyWrong: wrong.get(selectedOptionId) ?? null } : null;
  return {
    contractId: 'recalled-teaching-v1', label: t.label, recalledIn: t.recalledIn,
    keyNote: t.keyStatus === 'ai_check_agrees' ? 'Recalled key, checked against the explanation; not an official key.' : 'Recalled key; not verified.',
    keyPoint: t.keyPoint, whyCorrect: t.whyCorrect, chosenWrong,
    otherOptions: t.distractors.filter((d) => d.option !== selectedOptionId).map((d) => ({ optionId: d.option, text: text(d.option), whyWrong: d.whyWrong })),
    taskType: t.taskType,
  };
}

// ADR-200: label rule lives in content-library.js (served to the browser); re-exported here.
export { recalledLabel } from './content-library.js';

// Design step 5: a wrong answer given with high confidence is flagged "Worth reviewing". Observational only:
// it changes no score, schedule or mastery estimate. Needs a saved confidence; no confidence means no flag.
export const CONFIDENT = new Set(['fairly_sure', 'certain']);
export function worthReviewing({ correct, confidence, confidenceSaved }) {
  return correct === false && confidenceSaved === true && CONFIDENT.has(confidence);
}
