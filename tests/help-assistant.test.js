// Help assistant (ADR-191): FAQ-only answers, medical refusal, model output checks, rate limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { answerHelp, matchFaq, looksMedical, acceptGenerated, validateQuestion } from '../src/domain/help-assistant.js';
import { handleHelpRequest } from '../src/server/help-d1-api.js';
import { createD1 } from './helpers/d1-sqlite.js';

const faq = JSON.parse(readFileSync(new URL('../data/help-faq.json', import.meta.url), 'utf8'));
const ORIGIN = 'https://medretica.com';

test('the FAQ is well formed and contains no medical content', () => {
  const ids = new Set();
  for (const e of faq.entries) {
    assert.ok(e.id && !ids.has(e.id)); ids.add(e.id);
    assert.ok(e.question && e.answer && e.keywords.length);
    assert.equal(looksMedical(e.answer), false, e.id);
  }
});

test('common questions reach the right FAQ entry', () => {
  const top = (q) => matchFaq(q, faq)[0]?.id;
  assert.equal(top('How do I turn on 2FA?'), 'two-factor');
  assert.equal(top('I forgot my password'), 'forgot-password');
  assert.equal(top('how much does pro cost'), 'plans');
  assert.equal(top('what is study now'), 'study-now');
  assert.equal(top('can I delete my data'), 'data-export-delete');
  assert.deepEqual(matchFaq('qwerty zxcv', faq), []);
});

test('medical questions are refused before any model call', async () => {
  let called = false;
  const r = await answerHelp('What is the treatment of pneumonia?', faq, { generate: async () => { called = true; return 'x'; } });
  assert.equal(r.mode, 'refused-medical'); assert.equal(called, false);
});

test('model output is used only when it passes the checks; otherwise the FAQ text', async () => {
  const ok = await answerHelp('How do I turn on 2FA?', faq, { generate: async () => 'Open Account & Security and choose Set up two-factor, then scan the code.' });
  assert.equal(ok.mode, 'ai');
  for (const bad of [async () => 'See https://evil.example now for help.', async () => 'Email me at x@y.com for help please.', async () => { throw new Error(); }, async () => '']) {
    const r = await answerHelp('How do I turn on 2FA?', faq, { generate: bad });
    assert.equal(r.mode, 'faq'); assert.equal(r.answer, faq.entries.find((e) => e.id === 'two-factor').answer);
  }
  assert.equal((await answerHelp('qwerty zxcv', faq)).mode, 'no-match');
  assert.equal(acceptGenerated('Contact support@medretica.com about it.', []), 'Contact support@medretica.com about it.');
  assert.equal(validateQuestion('x'.repeat(401)), null);
});

function call(d1, body, { origin = ORIGIN, ip = '1.2.3.4', now = new Date('2026-11-30T10:15:00Z'), extra = {} } = {}) {
  return handleHelpRequest(new Request('https://api.medretica.com/functions/v1/help-api/ask', { method: 'POST', headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify(body) }),
    { db: d1, faq, allowedOrigins: new Set([ORIGIN]), salt: 's', now: () => now, ...extra });
}

test('route: answers, rejects bad input and other origins, never stores the question', async () => {
  const d1 = createD1();
  const r = await call(d1, { question: 'How do I sign in?' });
  assert.equal(r.status, 200); assert.equal((await r.json()).contractId, 'medretica-help-answer-v1');
  assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal((await call(d1, { question: 'hi', extra: 1 })).status, 400);
  assert.equal((await call(d1, { question: 'How do I sign in?' }, { origin: 'https://evil.example' })).status, 403);
  const stored = JSON.stringify(d1.raw.prepare('SELECT * FROM mlos_help_ask_counters').all());
  assert.doesNotMatch(stored, /sign in|1\.2\.3\.4/);
});

test('route: per-connection hourly limit, and the daily cap only switches the model off', async () => {
  const d1 = createD1();
  for (let i = 0; i < 3; i++) assert.equal((await call(d1, { question: 'How do I sign in?' }, { extra: { perHour: 3 } })).status, 200);
  assert.equal((await call(d1, { question: 'How do I sign in?' }, { extra: { perHour: 3 } })).status, 429);
  assert.equal((await call(d1, { question: 'How do I sign in?' }, { ip: '5.6.7.8', extra: { perHour: 3 } })).status, 200, 'other connection unaffected');
  assert.equal((await call(d1, { question: 'How do I sign in?' }, { now: new Date('2026-11-30T11:01:00Z'), extra: { perHour: 3 } })).status, 200, 'next hour resets');
  let calls = 0; const generate = async () => { calls++; return 'Open Account and choose Google or email and password to sign in.'; };
  const d2 = createD1();
  const a = await (await call(d2, { question: 'How do I sign in?' }, { extra: { perDay: 1, generate } })).json();
  const b = await (await call(d2, { question: 'How do I sign in?' }, { ip: '9.9.9.9', extra: { perDay: 1, generate } })).json();
  assert.equal(a.mode, 'ai'); assert.equal(b.mode, 'faq'); assert.equal(calls, 1);
});

test('modelStatus explains why the model was not used, without the question', async () => {
  const q = 'How do I turn on 2FA?';
  assert.equal((await answerHelp(q, faq)).modelStatus, 'no_model');
  assert.equal((await answerHelp(q, faq, { generate: async () => 'See https://x.example now.' })).modelStatus, 'rejected:link');
  assert.equal((await answerHelp(q, faq, { generate: async () => null })).modelStatus, 'rejected:not_text');
  assert.equal((await answerHelp(q, faq, { generate: async () => 'x'.repeat(700) })).modelStatus, 'rejected:too_long');
  const err = new Error('AiError: 5007: no such model'); err.name = 'InferenceUpstreamError';
  assert.equal((await answerHelp(q, faq, { generate: async () => { throw err; } })).modelStatus, 'error:InferenceUpstreamError:5007');
  assert.equal((await answerHelp(q, faq, { generate: async () => 'Open Account & Security and choose Set up two-factor.' })).modelStatus, 'used');
  assert.equal((await answerHelp(q, faq, { modelUnavailable: 'daily_cap' })).modelStatus, 'daily_cap');
  assert.equal((await answerHelp('qwerty zxcv', faq)).modelStatus, 'not_needed');
});

test('model-worded answers are cached by question hash; a repeat uses no model call and stores no question', async () => {
  const store = new Map();
  const cache = { match: async (r) => store.get(r.url)?.clone() ?? null, put: async (r, res) => { store.set(r.url, res); } };
  let calls = 0; const generate = async () => { calls++; return 'Open Account and choose Google or email and password to sign in.'; };
  const d1 = createD1();
  const a = await (await call(d1, { question: 'How do I sign in?' }, { extra: { generate, cache } })).json();
  const b = await (await call(d1, { question: 'how do i SIGN in' }, { ip: '8.8.8.8', extra: { generate, cache } })).json();
  assert.equal(a.modelStatus, 'used'); assert.equal(b.modelStatus, 'cached'); assert.equal(b.answer, a.answer); assert.equal(calls, 1);
  assert.doesNotMatch([...store.keys()].join(' '), /sign/);
  const faqOnly = await (await call(createD1(), { question: 'How do I sign in?' }, { extra: { cache: { match: async () => null, put: async () => { throw new Error('not for faq'); } } } })).json();
  assert.equal(faqOnly.mode, 'faq');
});

test('the AI adapter reads both response shapes and uses a current model', async () => {
  const { workersAiGenerate, HELP_MODEL } = await import('../src/adapters/workers-ai-help.js');
  assert.notEqual(HELP_MODEL, '@cf/meta/llama-3.1-8b-instruct');
  const seen = [];
  const g1 = workersAiGenerate({ run: async (m) => { seen.push(m); return { response: 'a' }; } });
  const g2 = workersAiGenerate({ run: async () => ({ choices: [{ message: { content: 'b' } }] }) });
  assert.equal(await g1([]), 'a'); assert.equal(await g2([]), 'b'); assert.equal(seen[0], HELP_MODEL);
  assert.equal(workersAiGenerate(undefined), null);
});

test('Help is reachable from both account menus', () => {
  const src = readFileSync(new URL('../web/navigation-view.js', import.meta.url), 'utf8');
  assert.equal((src.match(/href=\\?"\/web\/help\.html\\?"/g) || []).length, 2);
});

test('about questions reach the owner-approved entries', () => {
  const top = (q) => matchFaq(q, faq)[0]?.id;
  assert.equal(top('What is medretica'), 'what-is-medretica');
  assert.equal(top('Is this for FMGE?'), 'who-is-it-for');
  assert.equal(top('who is it for'), 'who-is-it-for');
  assert.equal(top('is it free'), 'plans');
});
