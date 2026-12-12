import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { skeleton, stateBlock } from '../web/learner-states.js';
import { publicFileSet } from '../scripts/public-surface.js';

test('labelled skeleton announces once; unlabelled skeleton is decorative (ADR-213)', () => {
  const labelled = skeleton('next-step', 'Reading <your> schedule');
  assert.match(labelled, /data-skeleton role="status" aria-busy="true"/);
  assert.match(labelled, /class="mlos-sr-only">Reading &lt;your&gt; schedule</);
  assert.match(labelled, /class="skeleton-shapes" aria-hidden="true"/);
  assert.match(labelled, /skeleton-button/);
  const decorative = skeleton('metrics');
  assert.doesNotMatch(decorative, /role="status"/);
  assert.match(decorative, /data-skeleton aria-hidden="true"/);
  assert.equal((decorative.match(/skeleton-number/g) || []).length, 3);
  assert.match(skeleton('question', 'x'), /skeleton-option/);
  assert.match(skeleton('unknown-shape', 'x'), /skeleton-heading/);
});

test('state block orders what happened, Retry, then where to go, and escapes every field (ADR-213)', () => {
  const html = stateBlock({ title: 'A <b>', detail: 'B & C', retry: { action: 'reload', label: 'Retry' }, links: [{ href: '/web/medical.html?x="1"', label: 'Open Study →' }] });
  assert.match(html, /^<section class="panel state-block state-block-error" role="status"><h2>A &lt;b&gt;<\/h2><p>B &amp; C<\/p><div class="state-block-actions"><button class="secondary" type="button" data-action="reload">Retry<\/button><a class="text-button" href="\/web\/medical.html\?x=&quot;1&quot;">Open Study →<\/a><\/div><\/section>$/);
  assert.match(stateBlock({ kind: 'empty', title: 'Nothing yet' }), /state-block-empty/);
  assert.doesNotMatch(stateBlock({ title: 'No actions' }), /state-block-actions/);
  assert.match(stateBlock({ title: 'Busy', retry: { action: 'reload', label: 'Retry', disabled: true } }), /data-action="reload" disabled>/);
});

test('Home and Study use the shared blocks and no plain "Loading…" lines (ADR-213)', async () => {
  const [home, study, html, css] = await Promise.all(['../web/app.js', '../web/medical.js', '../web/medical.html', '../web/ui-foundation.css']
    .map(path => readFile(new URL(path, import.meta.url), 'utf8')));
  assert.equal(publicFileSet.has('web/learner-states.js'), true);
  for (const source of [home, study]) {
    assert.match(source, /import \{ skeleton, stateBlock \} from '\/web\/learner-states\.js';/);
    assert.doesNotMatch(source, /<p role="status">(Loading|Reading|Opening)[^<]*…<\/p>/);
  }
  assert.doesNotMatch(html, /Opening authenticated medical QBank/);
  assert.match(html, /data-skeleton/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.skeleton-line/);
  // Learners never see raw error codes in Study notices.
  assert.doesNotMatch(study, /announce\('[^']*: ' \+ state\.error/);
});

test('skeletons use width classes, never inline styles (CSP style-src self)', async () => {
  const { skeleton } = await import('../web/learner-states.js');
  for (const shape of ['next-step', 'metrics', 'question', 'results']) {
    const html = skeleton(shape, 'x');
    assert.doesNotMatch(html, /style=/);
    for (const m of html.matchAll(/skeleton-w(\d+)/g)) assert.ok([28, 35, 40, 55, 64, 70, 80, 85, 92, 96].includes(Number(m[1])), m[0]);
  }
});

test('medical.html static skeleton has no inline styles (CSP style-src self)', async () => {
  const html = await readFile(new URL('../web/medical.html', import.meta.url), 'utf8');
  assert.match(html, /data-skeleton/);
  assert.doesNotMatch(html, /style="/);
});
