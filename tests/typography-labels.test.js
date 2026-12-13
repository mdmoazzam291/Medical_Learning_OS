import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

// ADR-230 (visual brief 4): small capitals only in page headers, one h1 per page, fixed-width
// digits where numbers change, and one page-header pattern on learner pages.
const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const webFiles = async () => (await readdir(new URL('../web/', import.meta.url))).filter(f => /\.(js|html)$/.test(f));

// web/account.js#signedOut is frozen by tests/public-guest-navigation.test.js, so its two card labels stay.
const FROZEN = new Set(['account.js:ONE EMAIL · ONE LEARNER ACCOUNT', 'account.js:SECURITY']);

test('ADR-230: at most 40 small-capital labels, and each one introduces a page h1', async () => {
  let total = 0;
  const stray = [];
  for (const file of await webFiles()) {
    const source = await read('web/' + file);
    for (const m of source.matchAll(/<(span|p) class="eyebrow[^"]*"[^>]*>([^<]*)<\/\1>(\s*)(<[a-z0-9]+)?/g)) {
      total++;
      if (m[4] !== '<h1' && !FROZEN.has(file + ':' + m[2])) stray.push(file + ': ' + m[2]);
    }
  }
  assert.ok(total <= 40, 'found ' + total + ' small-capital labels');
  assert.deepEqual(stray, []);
});

test('ADR-230: card labels are plain sentence-case lines, not letter-spaced capitals', async () => {
  const css = await read('web/ui-foundation.css');
  const rule = css.match(/\n\.card-label\{([^}]*)\}/)[1];
  assert.match(rule, /letter-spacing:0/);
  assert.doesNotMatch(rule, /uppercase/);
  for (const file of await webFiles()) {
    const source = await read('web/' + file);
    for (const m of source.matchAll(/class="card-label[^"]*"[^>]*>([^<'$]+)</g)) {
      assert.doesNotMatch(m[1], /^[A-Z0-9 ·&;+-]{6,}$/, file + ' has an all-capitals card label: ' + m[1]);
    }
  }
});

test('ADR-230: timers, counts, scores and progress use fixed-width digits', async () => {
  const css = await read('web/ui-foundation.css');
  const rule = css.match(/\n([^\n{]*\[role=timer\][^{]*)\{font-variant-numeric:tabular-nums\}/);
  assert.ok(rule, 'tabular-nums rule missing');
  for (const selector of ['[role=timer]', '.exam-timer', '.exam-palette-grid', '.study-progress-meta', '.badge', '.owner-metric', 'td', '#exam-question-position']) {
    assert.ok(rule[1].split(',').includes(selector), selector + ' is not covered');
  }
  assert.match(css, /strong,\.metrics,\.schedule-count\{font-variant-numeric:tabular-nums\}/);
});

test('ADR-230: Library and NeuralVault use the shared page header; the concept name is an h2', async () => {
  const library = await read('web/library.html');
  assert.match(library, /<div class="page-heading library-page-heading"><div><span class="eyebrow">LIBRARY<\/span><h1 id="library-title">Medical Library<\/h1><p class="library-intro">/);
  const vault = await read('web/vault.js');
  assert.match(vault, /<div class="page-heading vault-page-heading"><div><span class="eyebrow">NEURALVAULT<\/span><h1>Your concept workspace<\/h1><p>/);
  assert.match(vault, /<h2 id="concept-title" tabindex="-1">' \+ escape\(concept\.label\) \+ '<\/h2>/);
  assert.doesNotMatch(vault, /<h1 id="concept-title"/);
  const libraryJs = await read('web/library.js');
  assert.match(libraryJs, /closest\('\.page-heading'\)/);
  // The guest header hides with the hidden attribute; .page-heading sets display:flex, so it needs an explicit rule.
  assert.match(await read('web/ui-foundation.css'), /\.page-heading\[hidden\]\{display:none\}/);
});

test('ADR-230: focused Study and Exam screens still have one page h1 for screen readers', async () => {
  assert.match(await read('web/medical.js'), /<main id="main" class="account-page study-active-page"><h1 class="mlos-sr-only">Study session in progress<\/h1>/);
  assert.match(await read('web/exam.js'), /<main id="main" class="exam-page exam-active"><h1 class="mlos-sr-only">Exam in progress<\/h1>/);
});

test('ADR-230: the Library context toggle says what it will do instead of repeating the pane title', async () => {
  const view = await read('web/content-workspace-view.js');
  assert.match(view, /aria-controls="cw-context"><span class="cw-toggle-hide">Hide related context<\/span><span class="cw-toggle-show">Show related context<\/span><\/button>/);
  const css = await read('web/ui-foundation.css');
  assert.match(css, /\.cw-toggle-hide\{display:none\}/);
  assert.match(css, /@media \(min-width:1400px\)\{\[data-cw-toggle=context\]\[aria-expanded=true\] \.cw-toggle-hide\{display:inline\}\[data-cw-toggle=context\]\[aria-expanded=true\] \.cw-toggle-show\{display:none\}\}/);
});

test('ADR-230: learner Library labels never show question version IDs', async () => {
  assert.doesNotMatch(await read('web/workspace-view.js'), /'Question version'/);
  assert.doesNotMatch(await read('web/library-workspace-view.js'), /Evidence: ' \+ e\(l\.questionVersionId\)/);
});
