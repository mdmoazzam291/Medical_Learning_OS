import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adminPreviewOnlyConceptIds } from '../src/domain/content-library.js';

const q = (status, ...conceptIds) => ({ status, conceptLinks: conceptIds.map((conceptId, i) => ({ conceptId, role: i ? 'secondary' : 'primary' })) });

test('concepts reached only through Admin-preview questions are hidden', () => {
  const catalog = { questions: [q('admin_preview', 'C-a', 'C-b'), q('published', 'C-b'), q('in_review', 'C-c'), q('admin_preview', 'C-d')] };
  assert.deepEqual([...adminPreviewOnlyConceptIds(catalog)].sort(), ['C-a', 'C-d']);
});

test('a published canonical note makes a preview-only concept visible', () => {
  const catalog = { questions: [q('admin_preview', 'C-a'), q('admin_preview', 'C-d')] };
  assert.deepEqual([...adminPreviewOnlyConceptIds(catalog, { publishedNoteConceptIds: ['C-d'] })], ['C-a']);
});

test('concepts without any question link (existing catalogue concepts) stay visible', () => {
  assert.equal(adminPreviewOnlyConceptIds({ questions: [] }).size, 0);
  assert.equal(adminPreviewOnlyConceptIds(null).size, 0);
  assert.equal(adminPreviewOnlyConceptIds({ questions: [null, { status: 'admin_preview' }] }).size, 0);
});

// The rule on the content Worker's Vault routes (study-d1-api).
import { setup, clock, L } from './helpers/study-route-fixture.js';
import { ADMIN } from './helpers/d1-content-fixture.js';

test('Worker Vault: list, search and detail hide preview-only concepts from learners, not from the Admin', async () => {
  clock.at = new Date('2026-11-29T10:00:00.000Z');
  for (const [user, visible] of [[L, false], [ADMIN, true]]) {
    const { d1, call } = await setup({ status: 'admin_preview', learner: user });
    const concept = d1.raw.prepare('SELECT concept_id, label FROM catalog_concepts WHERE concept_id IN (SELECT concept_id FROM catalog_question_concepts)').get();
    const list = await call('GET', '/vault/concepts');
    assert.equal(list.status, 200);
    assert.equal(list.body.concepts.some((c) => c.conceptId === concept.concept_id), visible, `list for ${user}`);
    const search = await call('GET', `/vault/search?q=${encodeURIComponent(concept.label.slice(0, 6))}`);
    assert.equal(search.body.results.some((c) => c.conceptId === concept.concept_id), visible, `search for ${user}`);
    const detail = await call('GET', `/vault/concepts/${encodeURIComponent(concept.concept_id)}`);
    assert.equal(detail.status, visible ? 200 : 404, `detail for ${user}`);
  }
});
