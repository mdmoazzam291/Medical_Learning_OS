import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { publicFileSet } from '../scripts/public-surface.js';

const preflight = await readFile(new URL('../web/admin-pair-preflight.js', import.meta.url), 'utf8');
const adminHtml = await readFile(new URL('../web/admin.html', import.meta.url), 'utf8');
const adminViews = await readFile(new URL('../web/admin-views.js', import.meta.url), 'utf8');

 test('M11c preflight is pinned to the exact current anaphylaxis pair', () => {
  assert.match(preflight, /emergency:anaphylaxis:first-line-drug@1/);
  assert.match(preflight, /emergency:anaphylaxis:no-rash-first-action@1/);
  assert.match(preflight, /primary concept emergency:anaphylaxis:first-line-treatment/);
  assert.match(preflight, /Medical, References and Rights review/);
});

test('preflight exposes tentative judgments and explicit overlap risk without claiming authority', () => {
  // ADR-243: the non-authoritative label is a warning status token after the heading, not an eyebrow.
  assert.match(preflight, /heading\.insertAdjacentHTML\('afterend', statusToken\('warning', 'Non-authoritative preflight'\)\)/);
  assert.doesNotMatch(preflight, /card-label/);
  assert.match(preflight, /surfaceNovelty: 'moderate'/);
  assert.match(preflight, /constructAlignment: 'same_primary_construct'/);
  assert.match(preflight, /reasoningAlignment: 'bounded_difference'/);
  assert.match(preflight, /difficultyComparability: 'bounded_difference'/);
  assert.match(preflight, /cueOverlapRisk: 'moderate'/);
  assert.match(preflight, /cue overlap is material rather than negligible/);
  assert.match(preflight, /If either judgment fails, reject the pair/);
});

test('preflight cannot fill, select, attest or submit the human validation form', () => {
  assert.doesNotMatch(preflight, /\.value\s*=/);
  assert.doesNotMatch(preflight, /\.checked\s*=/);
  assert.doesNotMatch(preflight, /requestSubmit\s*\(/);
  assert.doesNotMatch(preflight, /\.submit\s*\(/);
  assert.doesNotMatch(preflight, /dispatchEvent\s*\(/);
  assert.match(preflight, /Nothing below is prefilled, selected or submitted/);
});

test('admin loads the preflight asset and the shared public surface allows it', () => {
  // ADR-237: the preflight loads only when the Learning evidence view opens.
  assert.match(adminViews, /preflight: \(\) => import\('\/web\/admin-pair-preflight\.js'\)/);
  assert.match(adminHtml, /<script type="module" src="\/web\/admin-shell\.js"><\/script>/);
  assert.equal(publicFileSet.has('web/admin-pair-preflight.js'), true);
});
