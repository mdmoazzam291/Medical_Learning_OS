// ADR-232 (visual brief 6): one shared empty/error block across learner pages, a skippable
// three-screen first run on Home that never returns once done, and a Library start state
// without idle tabs whose concept search sits inside the empty state.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stateBlock } from '../web/learner-states.js';
import { FIRST_RUN_KEY, readFirstRunFlag, shouldOfferFirstRun, newFirstRun, profileFor, firstRunMarkup } from '../web/first-run.js';
import { workspaceFrame } from '../web/content-workspace-view.js';
import { navigationFor } from '../src/domain/app-navigation.js';
import { publicFiles } from '../scripts/public-surface.js';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const store = initial => { const data = new Map(Object.entries(initial)); return { getItem: k => data.has(k) ? data.get(k) : null, setItem: (k, v) => data.set(k, String(v)) }; };

test('the shared block keeps its default shape and gains heading level, compact and caller content', () => {
  assert.equal(stateBlock({ title: 'A', detail: 'B' }), '<section class="panel state-block state-block-error" role="status"><h2>A</h2><p>B</p></section>');
  assert.match(stateBlock({ kind: 'empty', level: 3, title: 'A' }), /^<section class="panel state-block state-block-empty" role="status"><h3>A<\/h3><\/section>$/);
  const compact = stateBlock({ kind: 'empty', compact: true, title: 'No <b>', detail: 'Try', retry: { action: 'x', label: 'Retry' } });
  assert.match(compact, /^<div class="state-block state-block-compact state-block-empty"><p class="state-block-title">No &lt;b&gt;<\/p><p>Try<\/p><div class="state-block-actions"><button class="secondary" type="button" data-action="x">Retry<\/button><\/div><\/div>$/);
  assert.doesNotMatch(compact, /role="status"/, 'a static placeholder is not a live region');
  assert.match(stateBlock({ title: 'A', content: '<form data-x></form>' }), /<h2>A<\/h2><form data-x><\/form>/);
});

test('Library, NeuralVault, NMC Topics, Exams and Account build their empty and error states with the shared block', async () => {
  for (const file of ['web/library.js', 'web/library-workspace-view.js', 'web/content-workspace-view.js', 'web/vault.js', 'web/nmc-catalogue.js', 'web/exam.js', 'web/account.js', 'web/workspace.js', 'web/preparation-view.js']) {
    const source = await read(file);
    assert.match(source, /import \{ ?stateBlock ?\} from '(\.|\/web)\/learner-states\.js'/, file + ' imports the shared block');
    assert.match(source, /stateBlock\(/, file + ' uses the shared block');
  }
  const old = { 'web/library-workspace-view.js': /<div class="workspace-empty"><p>/, 'web/content-workspace-view.js': /<div class="workspace-empty"><p>/, 'web/vault.js': /No NeuralVault matches\.' : 'No concepts|<section class="panel empty">/, 'web/nmc-catalogue.js': /<button id="nmc-retry">|data-integrated-retry>Retry/, 'web/exam.js': /<h2>We couldn’t check exam readiness/ };
  for (const [file, pattern] of Object.entries(old)) assert.doesNotMatch(await read(file), pattern, file + ' still has an ad hoc state');
  assert.match(await read('web/nmc-catalogue.js'), /No topics match your search\./);
});

test('first run is offered only to a learner who is new by every signal, and never after done or skip', () => {
  const fresh = { flag: readFirstRunFlag(store({})), progress: { attempts: 0 }, preparation: { loaded: true, profile: null } };
  assert.equal(shouldOfferFirstRun(fresh), true);
  assert.equal(shouldOfferFirstRun({ ...fresh, flag: readFirstRunFlag(store({ [FIRST_RUN_KEY]: 'done' })) }), false);
  assert.equal(shouldOfferFirstRun({ ...fresh, flag: readFirstRunFlag(store({ [FIRST_RUN_KEY]: 'skipped' })) }), false);
  assert.equal(shouldOfferFirstRun({ ...fresh, flag: readFirstRunFlag({ getItem() { throw new Error('blocked'); } }) }), false, 'no storage: cannot promise it stays away');
  assert.equal(shouldOfferFirstRun({ ...fresh, progress: { attempts: 1 } }), false);
  assert.equal(shouldOfferFirstRun({ ...fresh, progress: null }), false, 'a failed progress read is not "new"');
  assert.equal(shouldOfferFirstRun({ ...fresh, preparation: { loaded: false, profile: null } }), false);
  assert.equal(shouldOfferFirstRun({ ...fresh, preparation: { loaded: true, profile: { schemaVersion: 1 } } }), false);
  assert.deepEqual(profileFor('both', 'ini-cet'), { schemaVersion: 1, pathwayIds: ['neet-pg', 'ini-cet'], primaryPathwayId: 'ini-cet' });
  assert.deepEqual(profileFor('neet-pg', 'ini-cet'), { schemaVersion: 1, pathwayIds: ['neet-pg'], primaryPathwayId: 'neet-pg' });
});

test('first run has three skippable screens with real content only', () => {
  const run = newFirstRun(30);
  const one = firstRunMarkup(run, { today: '2026-12-13' });
  assert.match(one, /Step 1 of 3/); assert.match(one, /<form id="first-run-goal"/); assert.match(one, /type="date" name="targetDate" min="2026-12-13"/);
  const two = firstRunMarkup({ ...run, step: 2 });
  assert.match(two, /Step 2 of 3/); assert.match(two, /data-minutes="30" aria-pressed="true"/);
  const ready = firstRunMarkup({ ...run, step: 3 }, { study: { hasWork: true } });
  assert.match(ready, /Step 3 of 3/); assert.match(ready, /href="\/web\/medical\.html\?studyNow=30">Start 30 min →/);
  const none = firstRunMarkup({ ...run, step: 3 }, { study: { noContent: true } });
  assert.match(none, /Nothing is published to study yet\./); assert.doesNotMatch(none, /studyNow=/);
  for (const html of [one, two, ready, none]) {
    assert.equal((html.match(/data-action="first-run-(skip|finish)"/g) || []).length, 1, 'every screen has one way out');
    assert.doesNotMatch(html, /style=|sample|example|demo/i, 'no inline style and no sample data shown as the learner\'s');
    assert.doesNotMatch(html, /mastery|retention|rank/i);
  }
});

test('Home keeps the card row (and the calibration slot) under the first run, and saves through existing APIs only', async () => {
  const app = await read('web/app.js');
  assert.match(app, /state\.firstRun \? firstRunMarkup\(/);
  assert.match(app, /<div class="card-grid home-cards">/);
  assert.match(app, /auth\.setPreparationProfile\(profileFor\(goal, primary\)\)/);
  assert.match(app, /remember\(FIRST_RUN_KEY, 'done'\)/);
  assert.ok(publicFiles.includes('web/first-run.js'));
});

const library = { concepts: [{ conceptId: 'a', label: 'Alpha', aliases: ['Alias Alpha'], classification: { systems: ['cardio'] } }, { conceptId: 'b', label: 'Beta', aliases: [], classification: {} }], questions: [], notes: [], sources: [] };

test('Library start state: no idle tabs or save button, concept search inside the empty state', () => {
  const start = workspaceFrame({ library, view: 'overview', filters: {}, options: {} }, '');
  assert.doesNotMatch(start, /role="tablist"/);
  assert.doesNotMatch(start, /Save this concept view/);
  assert.match(start, /class="panel state-block state-block-empty cw-start"[^>]*><h3>Choose a concept to begin\.<\/h3>.*<form class="state-block-search" data-cw-search="start" data-field-errors>/);
  const searched = workspaceFrame({ library, view: 'overview', filters: {}, options: {} }, '', { explorerSearch: 'Alias Alpha' });
  assert.match(searched, /<ul class="state-block-results"><li><a href="[^"]*concept=a[^"]*">Alpha<\/a><\/li><\/ul>/);
  assert.match(workspaceFrame({ library, view: 'overview', filters: {}, options: {} }, '', { explorerSearch: 'zzz' }), /No concepts match “zzz”/);
  const chosen = workspaceFrame({ library, view: 'overview', filters: { concept: 'a' }, options: {} }, '');
  assert.match(chosen, /role="tablist"/); assert.match(chosen, /Save this concept view/); assert.doesNotMatch(chosen, /cw-start/);
  // Notes, Questions and Graph still work as collection views without a concept, so they keep their tabs.
  assert.match(workspaceFrame({ library, view: 'notes', filters: {}, options: {} }, ''), /role="tablist"/);
  const none = workspaceFrame({ library: { ...library, concepts: [] }, view: 'overview', filters: {}, options: {} }, '');
  assert.match(none, /Nothing is published here yet\./); assert.doesNotMatch(none, /data-cw-search="start"/);
});

test('Account > My Data has its own icon in the navigation, not Library\'s', () => {
  const row = navigationFor('account').find(r => r.label === 'My Data');
  assert.equal(row?.icon, 'data');
});
