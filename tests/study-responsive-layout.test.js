// ADR-216: Study at every size (responsive step 3). Markup and stylesheet rules that the layout
// browser check relies on; the browser check measures the real result at six sizes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createContext, runInContext } from 'node:vm';
import * as learnerStates from '../web/learner-states.js';
import * as textFormat from '../web/text-format.js';
import * as feedbackStates from '../web/feedback-states.js';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const source = (await read('web/medical.js'))
  .replace(/^import .*;\n/gm, '')
  .replace(/\nrender\(\);\nbootstrap\(\);\s*$/, '');
const css = await read('web/ui-foundation.css');

const session = {
  sessionId: 'session:layout', position: 0, total: 2, closed: false,
  question: {
    stem: 'Synthetic responsive question', questionVersionId: 'synthetic@1',
    options: [{ optionId: 'a', text: 'Synthetic option A' }, { optionId: 'b', text: 'Synthetic option B' }],
    media: [{ modality: 'radiograph', deliveryRef: 'https://example.invalid/synthetic.png' }]
  }
};
const receipt = { selectedOptionId: 'b', answerOptionId: 'a', explanation: 'Synthetic explanation', sources: [], event: { eventId: 'attempt:layout', correct: false } };

function render({ answered = false } = {}) {
  const root = { innerHTML: '', addEventListener() {} };
  const context = createContext({
    document: { querySelector: selector => selector === '#medical-app' ? root : { textContent: '', hidden: true } },
    createSupabaseAuth: () => ({ currentUser: () => ({ email: 'synthetic@example.invalid' }) }),
    createCloudStudy: () => ({}), createCloudOwner: () => ({}),
    cloudConfig: {}, localStorage: {}, URL, URLSearchParams, syncStudyResume: () => {},
    location: { search: '', href: 'https://example.invalid/web/medical.html' }, history: { replaceState() {} },
    errorMonitor: { capture() {} },
    ...learnerStates, ...textFormat, ...feedbackStates
  });
  runInContext(source, context);
  context.testSession = structuredClone(session);
  context.testReceipt = answered ? structuredClone(receipt) : null;
  runInContext("state.user = { id: 'synthetic' }; state.session = testSession; state.selectedOptionId = 'b'; state.receipt = testReceipt; render();", context);
  return root.innerHTML;
}

test('before answering, the question sits in one column and Check answer is in its own bar', () => {
  const html = render();
  assert.match(html, /<form id="medical-answer-form" data-attempt-key=/);
  assert.match(html, /<div class="study-question"><div class="question-media-list"[^]*<fieldset [^>]*><legend>Synthetic responsive question<\/legend>[^]*<\/fieldset><\/div>/);
  assert.match(html, /<div class="study-check-bar"><button class="primary" type="submit">Check answer →<\/button><\/div>/);
  assert.doesNotMatch(html, /class="answer-feedback"/);
});

test('after answering, the form is marked answered and the explanation follows the question column', () => {
  const html = render({ answered: true });
  assert.match(html, /<form id="medical-answer-form" class="study-answered" data-attempt-key=/);
  assert.ok(html.indexOf('</fieldset></div>') < html.indexOf('<section class="answer-feedback"'));
  assert.doesNotMatch(html, /study-check-bar/);
  // ADR-209 result colours and ADR-211 collapsed explanation are unchanged by the new layout.
  assert.match(html, /class="option chosen-incorrect"|option chosen-incorrect/);
});

test('question images fit the column and offer a larger view to touch, mouse and keyboard users', () => {
  const html = render();
  assert.match(html, /<figure class="question-media"><img [^>]*><figcaption>[^<]*<\/figcaption><button type="button" class="text-button media-zoom" data-action="zoom-media">Open image larger<\/button><\/figure>/);
  assert.match(source, /event\.target\.closest\?\.\('\.study \.question-media img\[src\]'\)/);
  assert.match(source, /viewer\.className = 'media-viewer'/);
  assert.match(source, /<form method="dialog" class="media-viewer-bar"><button class="secondary" type="submit">Close<\/button><\/form>/);
  assert.match(css, /\.question-media img\{max-width:100%;height:auto\}\n\.study \.question-media img\{cursor:zoom-in\}/);
  assert.match(css, /\.media-viewer-image\{[^}]*object-fit:contain;touch-action:pinch-zoom\}/);
});

test('stylesheet: sticky Check answer on phones, two columns from 900px, 48px options', () => {
  assert.match(css, /\.study-active-page \.option\{min-height:48px\}/);
  assert.match(css, /@media \(max-width:599\.98px\)\{\n {2}\.study-check-bar\{position:sticky;bottom:var\(--safe-bottom\)/);
  assert.match(css, /body:has\(\.mlos-tabbar\):not\(\[data-nav-collapsed=true\]\) \.study-check-bar\{bottom:calc\(60px \+ var\(--safe-bottom\)\)\}/);
  assert.match(css, /@media \(min-width:900px\)\{\n {2}\.study-active-page\{max-width:min\(var\(--container\),calc\(2 \* var\(--measure\) \+ 12rem\)\)\}/);
  // The options fieldset must be able to shrink below its min-content width, or it runs under the explanation.
  assert.match(css, /#medical-answer-form fieldset,#medical-answer-form \.option,#medical-answer-form \.options\{min-width:0\}/);
  assert.match(css, /#medical-answer-form\{display:grid;grid-template-columns:minmax\(0,var\(--measure\)\) minmax\(0,var\(--measure\)\)/);
  assert.match(css, /#medical-answer-form\.study-answered>\.answer-feedback\{grid-column:2;grid-row:1 \/ span 2;margin-top:0\}/);
  // The phone-landscape (short height) block keeps the button in the page flow, so the stem and two options stay above the fold.
  const shortHeight = css.slice(css.lastIndexOf('@media (max-height:500px){'));
  assert.doesNotMatch(shortHeight, /study-check-bar\{position:sticky/);
});

test('loading and error shapes for a reopening session follow the question column (ADR-213)', () => {
  assert.match(source, /<main id="main" class="account-page study-active-page study-resume-page"><h1>Return to study<\/h1>/);
  assert.match(css, /\.study-active-page \.skeleton-question\{max-width:var\(--measure\)\}/);
  assert.match(css, /\.study-active-page>\.state-block\{max-width:calc\(var\(--measure\) \+ 2 \* var\(--space-card\)\)\}/);
});
