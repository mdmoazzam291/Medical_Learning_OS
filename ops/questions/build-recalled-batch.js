#!/usr/bin/env node
// ADR-199: builds Admin upload files (mlos-recalled-question-v1 documents) from the owner's private files.
// The inputs and outputs are private and must never be committed (ADR-192). Run locally:
//   node ops/questions/build-recalled-batch.js <questions.jsonl> <links.csv> <outDir> [--subject Name] [--enrichment file.json]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { RECALLED_QUESTION_FORMAT, validateRecalledQuestion } from '../../src/domain/recalled-question.js';
import { parseCsv } from '../../web/nmc-prerequisite-drafts.js';

const OPTION_RE = /^\s*([a-f])\)\s*([\s\S]*)$/;

export function splitOptions(options) {
  return options.map((raw, i) => {
    const m = OPTION_RE.exec(String(raw));
    const id = 'abcdef'[i];
    return { id, text: (m && m[1] === id ? m[2] : String(raw)).trim() };
  });
}

// The stored question text repeats the options at its end ("… a) x b) y"); keep only the stem.
export function stemOnly(text, options) {
  const first = options[0];
  if (!first) return text.trim();
  const at = text.lastIndexOf('a) ' + first.text.slice(0, 30));
  return (at > 0 ? text.slice(0, at) : text).trim();
}

const camelDistractor = (d) => ({ option: d.option, whyWrong: d.why_wrong ?? null, misconceptionId: d.misconception_id ?? null, newMisconception: d.new_misconception ?? null });

export function toDocument(q, links, enrichment) {
  const options = splitOptions(q.options || []);
  const concepts = [];
  if (links?.primary_id) concepts.push({ conceptId: links.primary_id, role: 'primary', fit: links.fit, testedPoint: links.tested_point || null });
  for (const s of String(links?.secondary_ids || '').split(/[;, ]+/).filter(Boolean).slice(0, 2)) if (s !== links.primary_id) concepts.push({ conceptId: s, role: 'secondary', fit: 'contains', testedPoint: null });
  const e = enrichment && {
    method: 'ai_draft', keyCheck: enrichment.key_check, keyCheckReason: enrichment.key_check_reason ?? null,
    guidelineDependent: Boolean(enrichment.guideline_dependent), guidelineTopic: enrichment.guideline_topic ?? null,
    keyPoint: enrichment.key_point ?? null, whyCorrect: enrichment.why_correct ?? null, taskType: enrichment.task_type ?? null,
    distractors: (enrichment.distractors || []).map(camelDistractor),
  };
  return {
    format: RECALLED_QUESTION_FORMAT, id: q.id, subject: q.subject, label: q.label,
    recalledIn: (q.recalled_in || []).map((r) => ({ exam: r.exam, years: r.years.map(String) })),
    stem: stemOnly(q.question_text || '', options), options, answerKey: q.answer_key || null,
    explanation: q.explanation || null,
    questionImages: (q.question_images || []).map((a) => a.asset), explanationImages: (q.explanation_images || []).map((a) => a.asset),
    completeness: q.completeness || 'complete', holdReason: q.hold_reason ?? null, concepts,
    ...(e ? { enrichment: e } : {}),
  };
}

function main(argv) {
  const [qPath, linksPath, outDir, ...rest] = argv;
  if (!qPath || !linksPath || !outDir) { console.error('usage: build-recalled-batch.js <questions.jsonl> <links.csv> <outDir> [--subject Name] [--enrichment file.json]'); process.exit(2); }
  const flag = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
  const subject = flag('--subject');
  const enr = flag('--enrichment') ? JSON.parse(readFileSync(flag('--enrichment'), 'utf8')) : {};
  const [head, ...rows] = parseCsv(readFileSync(linksPath, 'utf8'));
  const links = new Map(rows.map((r) => [r[head.indexOf('qid')], Object.fromEntries(head.map((h, i) => [h, r[i]]))]));
  const docs = [], skipped = [];
  for (const line of readFileSync(qPath, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const q = JSON.parse(line);
    if (subject && q.subject !== subject) continue;
    if (!q.question_text) { skipped.push([q.id, 'no question text']); continue; }
    try { docs.push(validateRecalledQuestion(toDocument(q, links.get(q.id), enr[q.id]))); }
    catch (e) { skipped.push([q.id, e.message]); }
  }
  mkdirSync(outDir, { recursive: true });
  const size = 100;
  for (let i = 0; i < docs.length; i += size) {
    const part = docs.slice(i, i + size).map(({ practiceEligible, ...d }) => d);
    writeFileSync(join(outDir, `recalled-${(subject || 'all').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${String(i / size + 1).padStart(2, '0')}.json`), JSON.stringify(part));
  }
  console.log(JSON.stringify({ documents: docs.length, eligible: docs.filter((d) => d.practiceEligible).length, skipped }, null, 1));
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
