// ADR-200: turn one stored recalled PYQ document (ADR-199) into a learner-catalogue question held as
// admin_preview, plus its teaching row. Pure: no database, UI or provider code.
import { practiceEligible } from './recalled-question.js';

export const RECALLED_CHANGE_REASON = 'Recalled PYQ promoted to Admin preview (ADR-200)';

// Returns { question, teaching } or { skip: reason }. Nothing is invented: exam, year and label come from
// the uploaded document; a question with no explanation, no primary concept or a question image is held back.
export function recalledCatalogEntry(doc, { actor, now }) {
  if (!practiceEligible(doc)) return { skip: 'not_practice_eligible' };
  const primary = doc.concepts.filter((c) => c.role === 'primary');
  if (primary.length !== 1) return { skip: 'primary_concept_missing' };
  if (typeof doc.explanation !== 'string' || !doc.explanation.trim()) return { skip: 'explanation_missing' };
  // Images are not served yet (design step 7): a stem that refers to an unseen image would mislead.
  if (doc.questionImages.length) return { skip: 'question_images_pending' };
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
    teaching: {
      label: doc.label, recalledIn: doc.recalledIn,
      keyStatus: e?.keyCheck === 'agrees' ? 'ai_check_agrees' : 'recalled_unverified',
      keyPoint: e?.keyPoint ?? null, whyCorrect: e?.whyCorrect ?? null,
      distractors: (e?.distractors ?? []).filter((d) => d.whyWrong).map((d) => ({ option: d.option, whyWrong: d.whyWrong })),
      taskType: e?.taskType ?? null, method: e ? e.method : null,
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
