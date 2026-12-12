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

test('Exam Mode puts the active question before the palette on mobile/tablet and offers a palette jump link', async () => {
  const exam = await read('web/exam.js');
  const css = await read('web/ui-foundation.css');
  assert.match(exam, /id="exam-palette"/);
  assert.match(exam, /class="secondary action-link exam-palette-jump" href="#exam-palette"/);
  assert.match(css, /@media \(max-width:899\.98px\)\{[^}]*\.exam-question\{order:-1\}/s);
  assert.match(css, /\.exam-palette\{max-height:240px;overflow-y:auto/);
});
