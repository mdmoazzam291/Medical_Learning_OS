// ADR-241: the NMC upload controls moved from Admin › Concept foundation to the Import page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nmcUploadsMarkup, mountNmcUploads } from '../web/admin-nmc-uploads.js';
import { batchReviewMarkup, importLink } from '../web/nmc-concept-batch-review.js';
import { prerequisiteMarkup } from '../web/nmc-prerequisite-drafts.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(join(root, file), 'utf8');

function fakeRoot() {
  const notes = {};
  let onChange = null;
  return {
    innerHTML: '',
    querySelector(selector) { const key = selector.match(/data-nmc-status="([a-z]+)"/)?.[1]; return key ? (notes[key] ||= { textContent: '' }) : null; },
    addEventListener(type, fn) { if (type === 'change') onChange = fn; },
    removeEventListener() { onChange = null; },
    replaceChildren() { this.innerHTML = ''; },
    notes,
    async change(attr, files) {
      const target = { files, value: 'x', matches: selector => selector === '[' + attr + ']' };
      onChange({ target });
      for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
      return target;
    }
  };
}
const file = (name, text) => ({ name, text: async () => text });

test('the Import page markup has the three NMC uploads with their file types', () => {
  const html = nmcUploadsMarkup();
  assert.match(html, /type="file" accept="\.json,application\/json" multiple data-batch-file/);
  assert.match(html, /Upload prerequisite CSV <input type="file" accept="\.csv,text\/csv" data-prq-file>/);
  assert.match(html, /Upload parent CSV <input type="file" accept="\.csv,text\/csv" data-par-file>/);
  assert.match(html, /href="\/web\/admin\.html#owner-foundation"/);
  assert.match(nmcUploadsMarkup({ batch: '<x>' }), /&lt;x&gt;/);
});

test('uploads go to the same stage routes with the same messages as before', async () => {
  const calls = [];
  const r = fakeRoot();
  const dispose = mountNmcUploads({
    root: r,
    stageBatch: async batch => { calls.push(['batch', batch.batchId]); return { status: 'batch_staged', concepts: 3 }; },
    stagePrerequisites: async (links, source) => { calls.push(['prerequisites', links, source]); return { links: links.length }; },
    stageParents: async (links, source) => { calls.push(['parents', links, source]); return { links: links.length }; }
  });
  assert.match(r.innerHTML, /data-batch-file/);
  const picked = await r.change('data-batch-file', [file('a.json', '{"batchId":"fixture-a"}'), file('bad.json', '{')]);
  assert.equal(picked.value, '', 'the picker is cleared so the same file can be chosen again');
  assert.deepEqual(calls.shift(), ['batch', 'fixture-a']);
  assert.match(r.notes.batch.textContent, /^a\.json: staged \(3\); bad\.json: not staged \(/);
  await r.change('data-prq-file', [file('prereq v1.csv', 'prerequisiteConceptId,conceptId,strength,reason\nC-a,C-b,essential,Needs A\n')]);
  assert.deepEqual(calls.shift(), ['prerequisites', [{ prerequisiteConceptId: 'C-a', conceptId: 'C-b', strength: 'essential', reason: 'Needs A' }], 'prereq v1.csv']);
  assert.equal(r.notes.links.textContent, 'Stored 1 links from prereq v1.csv.');
  await r.change('data-par-file', [file('parents.csv', 'conceptId,parentConceptId\nC-a,C-p\n')]);
  assert.deepEqual(calls.shift(), ['parents', [{ conceptId: 'C-a', parentConceptId: 'C-p' }], 'parents.csv']);
  assert.equal(r.notes.links.textContent, 'Stored 1 parent links from parents.csv.');
  await r.change('data-prq-file', [file('wrong.csv', 'a,b\n1,2\n')]);
  assert.equal(calls.length, 0, 'a CSV without the columns is not sent');
  assert.equal(r.notes.links.textContent, 'Not stored: csv_columns_missing');
  dispose();
  assert.equal(r.innerHTML, '');
});

test('Admin › Concept foundation no longer has upload controls and points to Import', () => {
  for (const html of [batchReviewMarkup(null, 'x', null, importLink), prerequisiteMarkup({ total: 0 })]) {
    assert.doesNotMatch(html, /type="file"/);
    assert.match(html, /href="\/web\/content-import\.html#nmc-uploads"/);
  }
  const boot = read('web/content-coverage-boot.js');
  assert.doesNotMatch(boot, /stageConceptBatch|stagePrerequisiteDrafts|stageParentDrafts/);
  for (const file of ['web/nmc-concept-batch-review.js', 'web/nmc-prerequisite-drafts.js', 'web/recalled-question-pilot.js']) assert.doesNotMatch(read(file), /data-batch-file|data-prq-file|data-par-file/, file);
});

test('the Import page shows the section only after the server says Admin', () => {
  const html = read('web/content-import.html');
  assert.match(html, /<section class="panel" id="nmc-uploads" aria-labelledby="nmc-uploads-heading" hidden><h2 id="nmc-uploads-heading">NMC uploads<\/h2>/);
  assert.match(html, /<script type="module" src="\/web\/admin-nmc-uploads-boot\.js"><\/script>/);
  assert.doesNotMatch(html, /style=/);
  const boot = read('web/admin-nmc-uploads-boot.js');
  assert.match(boot, /resolveAdminAccess\(\(\) => review\.me\(\)\)\.then\(granted => \{\s*if \(!granted\) return;/);
  assert.ok(boot.indexOf('mountNmcUploads(') < boot.indexOf('section.hidden = false'), 'mounted before it is shown');
  const surface = read('scripts/public-surface.js');
  for (const file of ['web/admin-nmc-uploads.js', 'web/admin-nmc-uploads-boot.js']) assert.match(surface, new RegExp("'" + file.replace(/[.-]/g, '\\$&') + "'"));
});
