// Admin recalled panel: only images a stored question still needs are uploaded from a picked folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountRecalledPilot } from '../web/recalled-question-pilot.js';

test('image upload sends only missing images and reports the skipped ones', async () => {
  const handlers = {}; const root = { innerHTML: '', addEventListener: (t, f) => { handlers[t] = f; }, removeEventListener() {}, querySelector: () => null };
  const sent = [];
  let status = { referenced: 2, uploaded: 0, missing: ['assets/IMG-aaaaaaaaaaaa.jpeg', 'assets/IMG-bbbbbbbbbbbb.png'] };
  mountRecalledPilot({ root, load: async () => ({ subjects: [] }), stage: async () => ({}), imageStatus: async () => status,
    uploadImage: async (path) => { if (path.endsWith('bbbbbbbbbbbb.png')) throw Object.assign(new Error('x'), { code: 'recalled_image_type_mismatch' }); sent.push(path); } });
  await new Promise((r) => setTimeout(r, 10));
  const pick = (names) => handlers.change({ target: { matches: (s) => s === '[data-rq-images]', files: names.map((name) => ({ name })) } });
  await pick(['IMG-aaaaaaaaaaaa.jpeg', 'IMG-cccccccccccc.jpeg', 'IMG-bbbbbbbbbbbb.png', 'notes.txt']);
  assert.deepEqual(sent, ['assets/IMG-aaaaaaaaaaaa.jpeg'], 'unneeded files are not sent');
  assert.match(root.innerHTML, /Stored 1 image\. Skipped 2 not needed\. Not stored: IMG-bbbbbbbbbbbb\.png \(recalled_image_type_mismatch\)/);
  await pick(['IMG-cccccccccccc.jpeg', 'IMG-dddddddddddd.jpeg']);
  assert.equal(sent.length, 1, 'nothing sent when no picked file is needed');
  assert.match(root.innerHTML, /None of the 2 selected files are needed/);
});
