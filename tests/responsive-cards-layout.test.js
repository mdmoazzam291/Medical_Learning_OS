// ADR-217: Home, Library, NeuralVault and NMC Topics at every size (responsive step 4).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const adrBlock = css => css.slice(css.indexOf('/* ADR-217'));

test('Home puts the snapshot, NeuralVault and Exams cards in one card grid', async () => {
  const app = await read('web/app.js');
  assert.match(app, /<main id="main" class="home-page" tabindex="-1">/);
  const grid = app.slice(app.indexOf('<div class="card-grid home-cards">'));
  assert.ok(grid.length < app.length, 'home card grid is rendered');
  const end = grid.indexOf('Open Exams →</a></section></div>');
  assert.ok(end > 0, 'the grid closes after the Exams card');
  const inside = grid.slice(0, end);
  assert.match(inside, /class="panel learning-snapshot"/);
  assert.match(inside, /href="\/web\/vault\.html"/);
  assert.doesNotMatch(inside, /class="two-column"/);
});

test('card grids are 1, 2 and 3 columns at the ADR-214 widths', async () => {
  const css = adrBlock(await read('web/ui-foundation.css'));
  assert.match(css, /\.card-grid\{display:grid;grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /@media \(min-width:600px\)\{\.card-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}\}/);
  assert.match(css, /@media \(min-width:1280px\)\{\.card-grid\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}\}/);
  // ADR-225 (amends ADR-217): the snapshot is a full-width strip at every width, its numbers stay side by side,
  // and the cards below it are a row of three (with Confidence) or two (before 50 answers) from 1280px.
  assert.match(css, /\n\.home-cards>\.learning-snapshot\{grid-column:1 \/ -1\}/);
  assert.match(css, /@media \(min-width:600px\) and \(max-width:1279\.98px\)\{\.home-cards>\[data-calibration="home"\]\{grid-column:1 \/ -1\}\}/);
  assert.match(css, /@media \(min-width:1280px\)\{\.home-cards:not\(:has\(>\[data-calibration="home"\]\)\)\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}\}/);
  assert.doesNotMatch(css, /\.home-cards>\.learning-snapshot \.metrics\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /#nmc-results\{display:grid;grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /@media \(min-width:600px\)\{#nmc-results\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}\}/);
  assert.match(css, /@media \(min-width:1280px\)\{#nmc-results\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)\}\.nmc-page\{max-width:var\(--container\)\}\}/);
});

test('cards whose inside depends on their own width use container queries', async () => {
  const css = adrBlock(await read('web/ui-foundation.css'));
  assert.match(css, /\.nmc-topic\{container-type:inline-size\}/);
  assert.match(css, /@container \(min-width:440px\)\{\.nmc-references/);
  assert.match(css, /\.vault-index\{container:vault-index \/ inline-size\}/);
  assert.match(css, /@container vault-index \(min-width:520px\)/);
  assert.match(css, /@container vault-index \(min-width:860px\)/);
});

test('NeuralVault list and note sit side by side only from 1280px', async () => {
  const css = adrBlock(await read('web/ui-foundation.css'));
  const vault = await read('web/vault.js');
  assert.match(css, /@media \(max-width:1279\.98px\)\{\s*\.vault-layout\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(vault, /const VAULT_SIDE_BY_SIDE = '\(min-width: 1280px\)';/);
  assert.equal((vault.match(/matchMedia\(VAULT_SIDE_BY_SIDE\)/g) || []).length, 2);
  assert.doesNotMatch(vault, /matchMedia\('\(min-width: 600px\)'\)/);
});

test('sticky panels and jump targets start below the top bar', async () => {
  const css = adrBlock(await read('web/ui-foundation.css'));
  assert.match(css, /:root\{--page-top:56px\}/);
  assert.match(css, /@media \(max-height:500px\) and \(orientation:landscape\)\{\s*:root\{--page-top:48px\}/);
  assert.match(css, /\.nmc-filters\{top:var\(--page-top\)\}/);
  assert.match(css, /\.cw-explorer,\.cw-context\{top:calc\(var\(--page-top\) \+ 16px\)/);
  assert.match(css, /\.vault-index\{top:calc\(var\(--page-top\) \+ 16px\)/);
  assert.match(css, /\.canonical-note-content \.canonical-note-heading\{scroll-margin-top:calc\(var\(--page-top\) \+ 16px\)\}/);
});
