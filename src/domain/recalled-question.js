import { decodeBasicEntities } from './html-entities.js';
// ADR-198/199: shape of one recalled PYQ document (format mlos-recalled-question-v1) and the rule that
// decides whether it may be practised. Pure functions: no database, UI or provider code.
export const RECALLED_QUESTION_FORMAT = 'mlos-recalled-question-v1';
const TASKS = ['recall', 'mechanism', 'application', 'image_interpretation', 'calculation', 'management_next_step'];
const KEY_CHECKS = ['agrees', 'disagrees', 'explanation_contradicts_key', 'cannot_judge'];
const COMPLETENESS = ['complete', 'recovered', 'recovered_held', 'incomplete'];
const OPTION_IDS = ['a', 'b', 'c', 'd', 'e', 'f'];
const CONCEPT_ID = /^C-[0-9a-f-]{36}$/;
const ASSET = /^assets\/IMG-[0-9a-f]{12,40}\.(jpe?g|png|webp|gif)$/;

const str = (v, max, min = 1) => typeof v === 'string' && v.trim().length >= min && v.length <= max;
const optStr = (v, max) => v === null || v === undefined || str(v, max);
const only = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k));

export class RecalledQuestionError extends Error {
  constructor(field) { super('recalled_question_invalid:' + field); this.field = field; }
}
const need = (ok, field) => { if (!ok) throw new RecalledQuestionError(field); };

// Practice needs a complete (or cleanly recovered) question with a key, and, when the key was checked,
// agreement. Disputed, unjudged, held and incomplete questions stay visible to the Admin but out of practice.
export function practiceEligible(doc) {
  if (!['complete', 'recovered'].includes(doc.completeness) || !doc.answerKey) return false;
  return !doc.enrichment || doc.enrichment.keyCheck === 'agrees';
}

// Decode HTML entities in learner-visible text before validating and storing (ADR-211).
export function decodeRecalledText(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return doc;
  const d = decodeBasicEntities;
  const out = { ...doc };
  for (const f of ['stem', 'explanation', 'holdReason']) if (typeof out[f] === 'string') out[f] = d(out[f]);
  if (Array.isArray(out.options)) out.options = out.options.map((o) => (o && typeof o === 'object' && typeof o.text === 'string' ? { ...o, text: d(o.text) } : o));
  if (out.enrichment && typeof out.enrichment === 'object') {
    const e = { ...out.enrichment };
    for (const f of ['keyPoint', 'whyCorrect', 'keyCheckReason']) if (typeof e[f] === 'string') e[f] = d(e[f]);
    if (Array.isArray(e.distractors)) e.distractors = e.distractors.map((x) => (x && typeof x === 'object' && typeof x.whyWrong === 'string' ? { ...x, whyWrong: d(x.whyWrong) } : x));
    out.enrichment = e;
  }
  return out;
}

export function validateRecalledQuestion(input) {
  const doc = decodeRecalledText(input);
  need(only(doc, ['format', 'id', 'subject', 'label', 'recalledIn', 'stem', 'options', 'answerKey', 'explanation', 'questionImages', 'explanationImages', 'completeness', 'holdReason', 'concepts', 'enrichment']), 'keys');
  need(doc.format === RECALLED_QUESTION_FORMAT, 'format');
  need(typeof doc.id === 'string' && /^UPYQ-[0-9a-f]{6,34}$/.test(doc.id), 'id');
  need(str(doc.subject, 60), 'subject');
  need(str(doc.label, 160) && doc.label.startsWith('Recalled'), 'label');
  need(Array.isArray(doc.recalledIn) && doc.recalledIn.length >= 1 && doc.recalledIn.length <= 6 && doc.recalledIn.every((r) => only(r, ['exam', 'years']) && str(r.exam, 40) && Array.isArray(r.years) && r.years.length >= 1 && r.years.every((y) => /^(19|20)\d\d$/.test(String(y)))), 'recalledIn');
  need(str(doc.stem, 6000), 'stem');
  need(Array.isArray(doc.options) && doc.options.length >= 2 && doc.options.length <= 6 && doc.options.every((o, i) => only(o, ['id', 'text']) && o.id === OPTION_IDS[i] && str(o.text, 1000)), 'options');
  need(doc.answerKey === null || doc.options.some((o) => o.id === doc.answerKey), 'answerKey');
  need(optStr(doc.explanation, 20000), 'explanation');
  for (const f of ['questionImages', 'explanationImages']) need(Array.isArray(doc[f]) && doc[f].length <= 20 && doc[f].every((a) => typeof a === 'string' && ASSET.test(a)), f);
  need(COMPLETENESS.includes(doc.completeness), 'completeness');
  need(optStr(doc.holdReason, 400), 'holdReason');
  need(Array.isArray(doc.concepts) && doc.concepts.length <= 3 && doc.concepts.every((c) => only(c, ['conceptId', 'role', 'fit', 'testedPoint']) && CONCEPT_ID.test(c.conceptId) && ['primary', 'secondary'].includes(c.role) && ['exact', 'contains', 'none'].includes(c.fit) && optStr(c.testedPoint, 160)), 'concepts');
  need(doc.concepts.filter((c) => c.role === 'primary').length <= 1 && new Set(doc.concepts.map((c) => c.conceptId)).size === doc.concepts.length, 'concepts');
  if (doc.enrichment !== undefined && doc.enrichment !== null) {
    const e = doc.enrichment;
    need(only(e, ['method', 'keyCheck', 'keyCheckReason', 'guidelineDependent', 'guidelineTopic', 'keyPoint', 'whyCorrect', 'taskType', 'distractors']), 'enrichment');
    need(e.method === 'ai_draft', 'enrichment.method');
    need(KEY_CHECKS.includes(e.keyCheck) && optStr(e.keyCheckReason, 400), 'enrichment.keyCheck');
    need(typeof e.guidelineDependent === 'boolean' && optStr(e.guidelineTopic, 160), 'enrichment.guideline');
    need(optStr(e.keyPoint, 300) && optStr(e.whyCorrect, 500), 'enrichment.text');
    need(e.taskType === null || e.taskType === undefined || TASKS.includes(e.taskType), 'enrichment.taskType');
    need(Array.isArray(e.distractors) && e.distractors.length <= 5 && e.distractors.every((d) => only(d, ['option', 'whyWrong', 'misconceptionId', 'newMisconception']) && doc.options.some((o) => o.id === d.option) && d.option !== doc.answerKey && optStr(d.whyWrong, 300) && (d.misconceptionId === null || d.misconceptionId === undefined || /^mc:[0-9a-f]{16}$/.test(d.misconceptionId)) && optStr(d.newMisconception, 300)), 'enrichment.distractors');
  }
  return { ...doc, practiceEligible: practiceEligible(doc) };
}
