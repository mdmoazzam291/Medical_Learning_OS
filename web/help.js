// Help page (ADR-191): asks the public help assistant on the content Worker. No sign-in, no
// third-party scripts; the answer is rendered as text only.
import { cloudConfig } from './cloud-config.js';
import { markBusy } from './feedback-states.js';

const ENDPOINT = cloudConfig.apiUrl.replace(/\/$/, '') + '/functions/v1/help-api/ask';
const MODE = { ai: 'Answered from Medretica help notes (reworded by AI)', faq: 'From Medretica help notes', 'refused-medical': 'Outside what this helper covers', 'no-match': 'Not in the help notes yet' };

export function answerView(doc, result) {
  const box = doc.createElement('div'); box.className = 'help-answer';
  const p = doc.createElement('p'); p.textContent = result.answer; box.append(p);
  const small = doc.createElement('small'); small.className = 'muted'; small.textContent = (MODE[result.mode] || 'Answer') + ' · Still stuck? Email support@medretica.com.'; box.append(small);
  return box;
}

export async function ask(question, { fetchImpl = fetch } = {}) {
  const res = await fetchImpl(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question }) });
  if (res.status === 429) return { mode: 'no-match', answer: 'Too many questions from this connection for now. Please try again in an hour, or email support@medretica.com.' };
  if (!res.ok) throw new Error('help_unavailable');
  const body = await res.json();
  if (body?.contractId !== 'medretica-help-answer-v1' || typeof body.answer !== 'string') throw new Error('help_unavailable');
  return body;
}

export function mountHelp(doc = document) {
  const form = doc.querySelector('[data-help-form]'), out = doc.querySelector('[data-help-answer]');
  if (!form || !out) return;
  let busy = false;
  const run = async (question) => {
    if (busy || !question.trim()) return;
    busy = true; const restore = markBusy(form.querySelector('button[type="submit"]'), 'Asking…');
    out.textContent = 'Looking that up…';
    try { const r = await ask(question.trim()); out.replaceChildren(answerView(doc, r)); }
    catch { out.textContent = 'The helper is unavailable right now. Please email support@medretica.com.'; }
    finally { busy = false; restore(); }
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); run(form.question.value); });
  doc.querySelectorAll('[data-help-ask]').forEach((b) => b.addEventListener('click', () => { form.question.value = b.getAttribute('data-help-ask'); run(form.question.value); }));
}

if (typeof document !== 'undefined') mountHelp();
