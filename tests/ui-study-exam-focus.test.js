import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('active QBank Study uses a single compact progress strip and moves secondary metadata below the form', async () => {
  const med = await read('web/medical.js');
  const css = await read('web/ui-foundation.css');
  assert.match(med, /class="study-progress-bar"/);
  assert.match(med, /class="study-progress-track"/);
  assert.match(med, /class="study-meta-footer"/);
  assert.ok(med.indexOf('<form id="medical-answer-form"') < med.indexOf('class="study-meta-footer"'));
  assert.match(css, /\.study-active-page \.option,\.exam-question \.option\{min-height:56px/);
});

test('Exam Mode keeps the question navigator reachable: a side column on tablet/desktop, a bottom sheet on phone (ADR-218)', async () => {
  const exam = await read('web/exam.js');
  const css = await read('web/ui-foundation.css');
  assert.match(exam, /id="exam-palette"/);
  assert.match(exam, /class="secondary exam-palette-jump" data-action="open-palette" aria-haspopup="dialog"/);
  assert.match(css, /@media \(max-width:599\.98px\),\(max-height:500px\)\{\n  \.exam-layout\{grid-template-columns:1fr;gap:var\(--space-gap\)\}\n  \.exam-rail\{display:contents\}\n  \.exam-palette\{display:none\}/);
  assert.match(css, /\.exam-rail\{position:sticky;top:calc\(var\(--page-top\) \+ 16px\)/);
});
