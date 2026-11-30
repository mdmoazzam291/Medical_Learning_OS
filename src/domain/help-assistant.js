// Help assistant (ADR-191): answers questions about using Medretica, only from the help FAQ.
// Provider-independent: the language model is an optional injected `generate(messages)` that may
// only rephrase the matched FAQ answers. Without it, or if it fails or strays, the FAQ text is
// returned as is. Medical questions are refused: Medretica's medical content is not reviewed for
// an assistant to quote, and this helper must never give medical advice.

export const HELP_CONTRACT = 'medretica-help-answer-v1';
export const MAX_QUESTION = 400;

const MEDICAL = /\b(diagnos\w*|treat\w*|therap\w*|dose|dosage|drug|medicine|medication|tablet\s?\d|mg\b|symptom\w*|disease|syndrome|patient|pain|fever|infection|cancer|tumou?r|surgery|management of|mechanism of|pathophysiology|investigation of|side effect\w*|contraindicat\w*|antibiotic\w*|pregnan\w*|blood pressure|sugar level|cure)\b/i;

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9@.\- ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function validateQuestion(q) {
  if (typeof q !== 'string') return null;
  const t = q.replace(/\s+/g, ' ').trim();
  return t.length >= 2 && t.length <= MAX_QUESTION ? t : null;
}

export const looksMedical = (q) => MEDICAL.test(q);

// Keyword overlap scoring; a keyword counts once, multi-word keywords weigh more.
export function matchFaq(question, faq, { max = 2 } = {}) {
  const q = ' ' + norm(question) + ' ';
  return (faq?.entries ?? []).map((e) => {
    let score = 0;
    for (const k of e.keywords ?? []) { const kk = norm(k); if (kk && q.includes(' ' + kk + ' ')) score += kk.includes(' ') ? 3 : 2; else if (kk.length > 4 && q.includes(kk)) score += 1; }
    return { e, score };
  }).filter((x) => x.score >= 2).sort((a, b) => b.score - a.score || a.e.id.localeCompare(b.e.id)).slice(0, max).map((x) => x.e);
}

export function promptFor(question, entries) {
  const facts = entries.map((e, i) => `[${i + 1}] ${e.question}\n${e.answer}`).join('\n\n');
  return [
    { role: 'system', content: 'You are the Medretica help assistant. Answer ONLY how to use the Medretica app, using ONLY the facts below. Never give medical information or advice. If the facts do not answer the question, say you are not sure and suggest "Talk to a person". Reply in at most 3 short sentences, plain language, no lists, no links other than support@medretica.com.\n\nFacts:\n' + facts },
    { role: 'user', content: question }
  ];
}

// A generated reply is used only if it is short, non-empty and mentions nothing outside the facts' contact details.
// rejectReason says which check failed (diagnostic; never contains the text).
export function rejectReason(text, entries) {
  if (typeof text !== 'string') return 'not_text';
  const t = text.trim();
  if (t.length < 10) return 'empty';
  if (t.length > 600) return 'too_long';
  if (/https?:\/\//i.test(t)) return 'link';
  const emails = t.match(/[a-z0-9._-]+@[a-z0-9.-]+/gi) ?? [];
  if (emails.some((m) => m.toLowerCase() !== 'support@medretica.com')) return 'email';
  if (looksMedical(t) && !entries.some((e) => looksMedical(e.answer))) return 'medical';
  return null;
}
export function acceptGenerated(text, entries) {
  return rejectReason(text, entries) ? null : text.trim();
}

// modelStatus says why the model was or wasn't used (diagnostic; never contains the question).
const reply = (mode, answer, entries, modelStatus = 'not_needed') => ({ contractId: HELP_CONTRACT, mode, answer, sourceIds: entries.map((e) => e.id), handoff: true, modelStatus });
const errorCode = (e) => String(e?.name || 'Error').replace(/[^A-Za-z]/g, '').slice(0, 40) + (/\d{4}/.test(String(e?.message)) ? ':' + String(e.message).match(/\d{4}/)[0] : '');

export async function answerHelp(question, faq, { generate = null, modelUnavailable = null } = {}) {
  if (looksMedical(question)) {
    return reply('refused-medical', 'I can only help with using Medretica, not with medical questions. For study content, use the Library and NeuralVault; for anything else, choose Talk to a person.', []);
  }
  const entries = matchFaq(question, faq);
  if (!entries.length) return reply('no-match', 'I am not sure about that one. Choose Talk to a person and we will reply, or email support@medretica.com.', []);
  let status = modelUnavailable || 'no_model';
  if (generate) {
    try {
      const raw = await generate(promptFor(question, entries));
      const why = rejectReason(raw, entries);
      if (!why) return reply('ai', raw.trim(), entries, 'used');
      status = 'rejected:' + why;
    } catch (e) { status = 'error:' + errorCode(e); }
  }
  return reply('faq', entries[0].answer, entries.slice(0, 1), status);
}
