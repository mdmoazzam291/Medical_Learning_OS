// PR B step 1 (ADR-202): the owner's edit of an Admin-preview recalled question becomes a new question version.
// Pure: no database, UI or provider code. Concept links, tags and images are carried over unchanged here.
import { normalizeExplanationSource } from './recalled-question.js';
export const EDIT_FIELDS = ['stem', 'options', 'answerOptionId', 'explanation', 'keyPoint', 'whyCorrect', 'distractors', 'taskType', 'explanationSource', 'images'];
const TEACHING_FIELDS = ['keyPoint', 'whyCorrect', 'distractors', 'taskType', 'explanationSource'];
const IMG = /^assets\/IMG-[0-9a-f]{12,40}\.(jpe?g|png|webp|gif)$/;
const MAX_PER_ROLE = 6;
const TASKS = ['recall', 'mechanism', 'application', 'image_interpretation', 'calculation', 'management_next_step'];
export class RecalledEditError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new RecalledEditError(code); };
const text = (v, max) => typeof v === 'string' && v.trim().length >= 1 && v.length <= max;
const optText = (v, max) => v === null || text(v, max);

// A reason the owner gives for the change: one line, kept with the new version.
export function checkReason(reason) {
  if (typeof reason !== 'string' || reason.trim().length < 10 || reason.trim().length > 300 || /[\r\n]/.test(reason)) fail('recalled_edit_reason_invalid');
  return reason.trim();
}

// current: catalog question (current version); teaching: its teaching row view; changes: the edited fields.
// Returns { question, teaching, changed } for the next version. Option ids are fixed; their text may change.
// images (ADR-207): { prompt: [assetPath], explanation: [assetPath] } in display order; `currentImages` is the same
// shape for the current version. Checking that each file exists is the adapter's job.
export function applyRecalledEdit(current, teaching, changes, { actor, reason, now, currentImages = { prompt: [], explanation: [] } }) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) fail('recalled_edit_invalid');
  const keys = Object.keys(changes);
  if (!keys.length || keys.some((k) => !EDIT_FIELDS.includes(k))) fail('recalled_edit_invalid');
  const q = structuredClone(current); const t = structuredClone(teaching);
  const sourceBefore = normalizeExplanationSource(teaching.explanationSource) ?? { kind: 'unknown' };
  t.explanationSource = sourceBefore;
  if ('stem' in changes) { if (!text(changes.stem, 6000)) fail('recalled_edit_stem_invalid'); q.stem = changes.stem; }
  if ('options' in changes) {
    const o = changes.options;
    if (!Array.isArray(o) || o.length !== q.options.length || o.some((x, i) => !x || Object.keys(x).sort().join() !== 'optionId,text' || x.optionId !== q.options[i].optionId || !text(x.text, 1000))) fail('recalled_edit_options_invalid');
    q.options = o.map((x) => ({ optionId: x.optionId, text: x.text }));
  }
  if ('answerOptionId' in changes) { if (!q.options.some((o) => o.optionId === changes.answerOptionId)) fail('recalled_edit_key_invalid'); q.answerOptionId = changes.answerOptionId; }
  if ('explanation' in changes) { if (!text(changes.explanation, 20000)) fail('recalled_edit_explanation_invalid'); q.explanation = changes.explanation; }
  if ('keyPoint' in changes) { if (!optText(changes.keyPoint, 300)) fail('recalled_edit_teaching_invalid'); t.keyPoint = changes.keyPoint; }
  if ('whyCorrect' in changes) { if (!optText(changes.whyCorrect, 500)) fail('recalled_edit_teaching_invalid'); t.whyCorrect = changes.whyCorrect; }
  if ('taskType' in changes) { if (changes.taskType !== null && !TASKS.includes(changes.taskType)) fail('recalled_edit_teaching_invalid'); t.taskType = changes.taskType; }
  // ADR-220: where the explanation came from ({ kind, name?, url?, note? }); null means unknown.
  if ('explanationSource' in changes) {
    const src = normalizeExplanationSource(changes.explanationSource);
    if (!src) fail('recalled_edit_explanation_source_invalid');
    t.explanationSource = src;
  }
  if ('distractors' in changes) {
    const d = changes.distractors;
    if (!Array.isArray(d) || d.length > 5 || d.some((x) => !x || Object.keys(x).sort().join() !== 'option,whyWrong' || !q.options.some((o) => o.optionId === x.option) || !text(x.whyWrong, 300))
      || new Set(d.map((x) => x.option)).size !== d.length) fail('recalled_edit_teaching_invalid');
    t.distractors = d.map((x) => ({ option: x.option, whyWrong: x.whyWrong }));
  }
  let images = currentImages;
  if ('images' in changes) {
    const im = changes.images;
    if (!im || typeof im !== 'object' || Array.isArray(im) || Object.keys(im).sort().join() !== 'explanation,prompt'
      || ['prompt', 'explanation'].some((r) => !Array.isArray(im[r]) || im[r].length > MAX_PER_ROLE || im[r].some((x) => typeof x !== 'string' || !IMG.test(x)) || new Set(im[r]).size !== im[r].length)) fail('recalled_edit_images_invalid');
    images = { prompt: [...im.prompt], explanation: [...im.explanation] };
  }
  // A "why wrong" note never stays on the option that is now the key.
  t.distractors = t.distractors.filter((x) => x.option !== q.answerOptionId);
  const changed = EDIT_FIELDS.filter((f) => {
    if (f === 'images') return JSON.stringify(images) !== JSON.stringify(currentImages);
    const before = TEACHING_FIELDS.includes(f) ? (f === 'explanationSource' ? sourceBefore : teaching[f]) : current[f];
    const after = TEACHING_FIELDS.includes(f) ? t[f] : q[f];
    return JSON.stringify(before) !== JSON.stringify(after);
  });
  if (!changed.length) fail('recalled_edit_no_change');
  // A changed key is the owner's key, still not an official one.
  if (changed.includes('answerOptionId')) t.keyStatus = 'recalled_unverified';
  const version = current.version + 1;
  Object.assign(q, { version, questionVersionId: `${current.questionId}@${version}`, supersedes: current.questionVersionId, authorId: actor, changeReason: checkReason(reason),
    status: 'admin_preview', reviews: [], publishedAt: now.toISOString() });
  return { question: q, teaching: t, images, changed };
}
