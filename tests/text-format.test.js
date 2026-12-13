import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatText, formatStem, formatInline, renderPipeTable } from '../web/text-format.js';
import { renderCanonicalNote } from '../web/canonical-note-reader.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
// Only the tags this module writes itself may appear; anything else in content must stay text.
const OWN_TAGS = /^<\/?(div|p|br|strong|ul|ol|li|table|thead|tbody|tr|th|td)\b/;
const tagsIn = html => [...html.matchAll(/<[^>]*>/g)].map(m => m[0]);

test('raw HTML in content always stays visible text (escape first)', () => {
  for (const source of ['<script>alert(1)</script>', '&lt;script&gt;alert(1)&lt;/script&gt;', '**<img src=x onerror=alert(1)>**', '| <b>x</b> | y |', '- <a href="javascript:x">l</a>', 'Option A: <svg onload=x> Option B: "q"']) {
    const html = formatText(source);
    assert.doesNotMatch(html, /<script|<img|<svg|<a |<b>/, source);
    for (const tag of tagsIn(html)) assert.match(tag, OWN_TAGS, source + ' -> ' + tag);
  }
  assert.match(formatText('<script>alert(1)</script>'), /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.equal(formatStem('<script>x</script>'), '&lt;script&gt;x&lt;/script&gt;');
  assert.equal(formatInline('**<i>**'), '<strong>&lt;i&gt;</strong>');
});

test('blank lines make paragraphs and single line breaks are kept', () => {
  assert.equal(formatText('First line\nsecond line\n\nNext paragraph'), '<div class="fmt-text"><p>First line<br>second line</p><p>Next paragraph</p></div>');
});

test('-, • and 1. lines become lists, and **bold** becomes strong', () => {
  const html = formatText('Causes:\n- **Sepsis**\n• Trauma\n\n1. Airway\n2) Breathing');
  assert.match(html, /<ul><li><strong>Sepsis<\/strong><\/li><li>Trauma<\/li><\/ul>/);
  assert.match(html, /<ol><li>Airway<\/li><li>Breathing<\/li><\/ol>/);
});

test('"Option A:" runs become a list under "Other options" (the etomidate case)', () => {
  const html = formatText('Etomidate keeps blood pressure stable. Other Options: Option A: Propofol causes hypotension. Option B: Ketamine raises blood pressure. Option D: Thiopentone releases histamine.');
  assert.match(html, /<p>Etomidate keeps blood pressure stable\.<\/p><p class="fmt-options-heading"><strong>Other options<\/strong><\/p><ul class="fmt-options">/);
  assert.match(html, /<li><strong>Option A:<\/strong> Propofol causes hypotension\.<\/li><li><strong>Option B:<\/strong> Ketamine raises blood pressure\.<\/li><li><strong>Option D:<\/strong> Thiopentone releases histamine\.<\/li><\/ul>/);
  assert.doesNotMatch(html, /Other Options:/);
  // Options on their own lines work the same way.
  assert.match(formatText('Option A: one\nOption B: two'), /<ul class="fmt-options"><li><strong>Option A:<\/strong> one<\/li><li><strong>Option B:<\/strong> two<\/li><\/ul>/);
  // One mention of an option is ordinary prose.
  assert.equal(formatText('Option A: is the answer because of X.'), '<div class="fmt-text"><p>Option A: is the answer because of X.</p></div>');
});

test('pipe tables become real tables inside their own scrolling, focusable box', () => {
  const html = formatText('| Drug | Dose | Route |\n|---|:---:|---|\n| Adrenaline | 0.5 mg | IM |\n| Short row |');
  assert.match(html, /^<div class="fmt-text"><div class="fmt-table" role="region" aria-label="Table" tabindex="0"><table><thead><tr><th scope="col">Drug<\/th><th scope="col">Dose<\/th><th scope="col">Route<\/th><\/tr><\/thead>/);
  assert.match(html, /<tr><td>Adrenaline<\/td><td>0\.5 mg<\/td><td>IM<\/td><\/tr><tr><td>Short row<\/td><td><\/td><td><\/td><\/tr>/);
  assert.match(renderPipeTable(['| a | b |', '| c | d |']), /<tbody><tr><td>a<\/td><td>b<\/td><\/tr><tr><td>c<\/td><td>d<\/td><\/tr><\/tbody>/, 'no separator row means no header');
});

test('question stems keep their line breaks and stay phrasing content', () => {
  const stem = formatStem('A 45-year-old man has fatigue.\nHb 8 g/dL\nMCV 70 fL\n\n\n\nWhat is the next step?');
  assert.equal(stem, 'A 45-year-old man has fatigue.<br>Hb 8 g/dL<br>MCV 70 fL<br><br>What is the next step?');
  assert.doesNotMatch(stem, /<p|<div|<ul|<table/);
});

test('reviewed notes in Library and NeuralVault render pipe tables with the same formatter', () => {
  const { html } = renderCanonicalNote('## Doses\n| Drug | Dose |\n|---|---|\n| `x` | <script>y</script> |\nAfter the table.');
  assert.match(html, /<div class="fmt-table canonical-note-table" role="region" aria-label="Table" tabindex="0"><table><thead>/);
  assert.match(html, /<td><code>x<\/code><\/td><td>&lt;script&gt;y&lt;\/script&gt;<\/td>/);
  assert.match(html, /<\/table><\/div><p>After the table\.<\/p>/);
});

test('Study, Exam and Library use the formatter; CSS keeps tables inside their own box', () => {
  const medical = read('web/medical.js');
  assert.match(medical, /import \{ formatText, formatStem \} from '\/web\/text-format\.js';/);
  assert.match(medical, /<summary>Full explanation<\/summary>' \+ formatText\(text\) \+ '<\/details>/);
  assert.match(medical, /<h2>Reasoning<\/h2>' \+ formatText\(text\)/);
  assert.match(medical, /<legend>' \+ formatStem\(q\.stem\) \+ '<\/legend>/);
  assert.match(read('web/exam.js'), /<legend id="exam-question-stem" tabindex="-1">' \+ formatStem\(q\.stem\) \+ '<\/legend>/);
  assert.match(read('web/content-workspace-view.js'), /<div class="cw-dossier-body">'\+formatText\(item\.body\)\+'<\/div>/);
  const css = read('web/ui-foundation.css');
  assert.match(css, /\.fmt-table\{width:0;min-width:100%;max-width:100%;overflow-x:auto;/);
});

test('one AI-draft badge style everywhere; learners never see the explanation source', () => {
  const css = read('web/ui-foundation.css');
  assert.match(css, /\.ai-draft-badge\{[^}]*border:1px dashed currentColor/);
  assert.match(read('web/medical.js'), /<span class="ai-draft-badge">AI draft · Admin only<\/span>/);
  assert.match(read('web/medical.js'), /Explanation source: <span class="ai-draft-badge">AI draft<\/span>/);
  assert.match(read('web/nmc-admin-learner-preview.js'), /<summary>Concept links and misconceptions <span class="ai-draft-badge">AI draft<\/span><\/summary>/);
  assert.match(read('web/nmc-admin-learner-preview.js'), /role="note"><span class="ai-draft-badge">AI draft<\/span>/);
  assert.match(read('web/nmc-prerequisite-drafts.js'), /<h3>Prerequisite drafts <span class="ai-draft-badge">AI draft<\/span><\/h3>/);
  assert.match(read('web/nmc-admin-overlay.js'), /badge\.className='ai-draft-badge';badge\.textContent='AI draft'/);
  // The source block lives only inside the Admin edit sheet, which renders only when the server sends recalledEdit.
  const medical = read('web/medical.js');
  assert.match(medical, /function recalledEditSheet\(receipt\) \{\n  const d = receipt\?\.recalledEdit;\n  if \(!d \|\| !Array\.isArray\(d\.options\)\) return '';/);
  assert.equal((medical.match(/ recalledExplanationClearance\(d\) \+/g) || []).length, 1);
  assert.equal((medical.match(/explanationSourceFields\(d\.explanationSource\)/g) || []).length, 1);
});
