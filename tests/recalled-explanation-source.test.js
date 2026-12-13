// ADR-220: where each recalled-question explanation came from, and the release gate on it. Synthetic content only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleDoc } from './helpers/recalled-question-sample.js';
import { contentFixture, ADMIN } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { validateBatch } from '../src/domain/nmc-concept-batch.js';
import { validateRecalledQuestion, normalizeExplanationSource, explanationSourceCleared, EXPLANATION_SOURCE_KINDS, RecalledQuestionError } from '../src/domain/recalled-question.js';
import { applyRecalledEdit, RecalledEditError } from '../src/domain/recalled-edit.js';
import { recalledCatalogEntry, recalledTeachingView } from '../src/domain/recalled-release.js';
import { readRecalledTeaching } from '../src/adapters/d1-recalled-release.js';
import { readCatalog } from '../src/adapters/d1-catalog.js';
import { projectLibrary } from '../src/domain/content-library.js';
import { releaseTrayMarkup } from '../web/recalled-question-pilot.js';

const NOW = new Date('2026-12-13T12:00:00.000Z');

test('ADR-220 format: missing means unknown; each kind is accepted; bad values are refused', () => {
  assert.deepEqual(validateRecalledQuestion(sampleDoc()).explanationSource, { kind: 'unknown' }, 'an upload without the field stores unknown');
  assert.deepEqual(validateRecalledQuestion(sampleDoc({ explanationSource: null })).explanationSource, { kind: 'unknown' });
  for (const kind of EXPLANATION_SOURCE_KINDS) assert.deepEqual(validateRecalledQuestion(sampleDoc({ explanationSource: { kind } })).explanationSource, { kind }, kind);
  assert.deepEqual(normalizeExplanationSource({ kind: 'third-party', name: ' A textbook ', url: 'https://example.org/page', note: 'Chapter 3' }),
    { kind: 'third-party', name: 'A textbook', url: 'https://example.org/page', note: 'Chapter 3' });
  for (const bad of [{ kind: 'copied' }, {}, { kind: 'third-party', site: 'x' }, { kind: 'third-party', url: 'http://example.org' }, { kind: 'third-party', name: 'two\nlines' },
    { kind: 'third-party', name: '' }, { kind: 'third-party', note: 'x'.repeat(301) }, 'third-party', ['owner-written']]) {
    assert.equal(normalizeExplanationSource(bad), null, JSON.stringify(bad));
    assert.throws(() => validateRecalledQuestion(sampleDoc({ explanationSource: bad })), (e) => e instanceof RecalledQuestionError && e.field === 'explanationSource');
  }
  // ADR-198 unchanged for the question itself: a valid upload still needs no question source.
  assert.equal(validateRecalledQuestion(sampleDoc()).practiceEligible, true);
});

test('ADR-220 rule: owner-written and AI-drafted are cleared; third-party and unknown need the owner mark', () => {
  const expect = { 'owner-written': [true, true, true], 'ai-drafted': [true, true, true], 'third-party': [false, true, true], unknown: [false, true, true] };
  for (const kind of EXPLANATION_SOURCE_KINDS) {
    assert.deepEqual([null, 'explanation_rewritten', 'permission_recorded'].map((c) => explanationSourceCleared({ kind }, c)), expect[kind], kind);
    assert.equal(explanationSourceCleared({ kind }, 'withdrawn'), expect[kind][0], kind + ' withdrawn');
  }
  assert.equal(explanationSourceCleared(null, null), false, 'no source at all is unknown');
});

test('ADR-220 edits: the source is an editable teaching field and is carried to the next version', () => {
  const { question, teaching } = recalledCatalogEntry(sampleDoc({ questionImages: [] }), { actor: ADMIN, now: NOW });
  assert.deepEqual(teaching.explanationSource, { kind: 'unknown' });
  const r = applyRecalledEdit(question, teaching, { explanationSource: { kind: 'owner-written', note: 'Rewritten from my notes' } }, { actor: ADMIN, reason: 'Recorded the explanation source', now: NOW });
  assert.deepEqual([r.changed, r.teaching.explanationSource], [['explanationSource'], { kind: 'owner-written', note: 'Rewritten from my notes' }]);
  const s = applyRecalledEdit(question, { ...teaching, explanationSource: null }, { stem: 'Changed stem?' }, { actor: ADMIN, reason: 'Stem typo corrected here', now: NOW });
  assert.deepEqual([s.changed, s.teaching.explanationSource], [['stem'], { kind: 'unknown' }], 'a stored NULL reads as unknown and is not a change');
  assert.throws(() => applyRecalledEdit(question, teaching, { explanationSource: { kind: 'unknown' } }, { actor: ADMIN, reason: 'Nothing really changes', now: NOW }), (e) => e instanceof RecalledEditError && e.code === 'recalled_edit_no_change');
  assert.throws(() => applyRecalledEdit(question, teaching, { explanationSource: { kind: 'scraped' } }, { actor: ADMIN, reason: 'Bad explanation source', now: NOW }), (e) => e instanceof RecalledEditError && e.code === 'recalled_edit_explanation_source_invalid');
});

async function setup() {
  const clock = { at: NOW };
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => clock.at, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const call = async (method, path, body) => { const r = await handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps); return { status: r.status, body: await r.json() }; };
  const concepts = [{ conceptKey: 'nmc-concept:' + '0'.padStart(16, 'c'), existingConceptId: null, document: { label: 'Source concept', aliases: [], classification: { subjects: ['anaesthesia'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' }, linkedCodes: [], reviewFlags: [] }];
  const batch = { schemaVersion: 1, batchId: 'recalled-explanation-source-v1', subjectId: 'physiology', counts: { concepts: 1, newConcepts: 1, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await call('POST', '/nmc-preview/staged-batches', { batch });
  const [cid] = (await call('POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: 'Owner reviewed identity and classification for this synthetic test.', attested: true })).body.receipts.map((r) => r.conceptId);
  return { clock, d1, call, cid };
}

test('ADR-220 flow: unknown and third-party refused until marked; marks are per version; tray counts; learners see nothing new', async () => {
  const { d1, call, cid } = await setup();
  const doc = (id, explanationSource) => sampleDoc({ id, questionImages: [], concepts: [{ conceptId: cid, role: 'primary', fit: 'exact', testedPoint: null }], ...(explanationSource ? { explanationSource } : {}) });
  const docs = { unknown: doc('UPYQ-aaaaaaaaaa0000000001'), third: doc('UPYQ-aaaaaaaaaa0000000002', { kind: 'third-party', name: 'A coaching platform' }),
    ai: doc('UPYQ-aaaaaaaaaa0000000003', { kind: 'ai-drafted' }), owner: doc('UPYQ-aaaaaaaaaa0000000004', { kind: 'owner-written' }) };
  assert.equal((await call('POST', '/nmc-preview/recalled-questions', { source: 'source test v1', questions: Object.values(docs) })).status, 200);
  assert.deepEqual((await call('GET', '/nmc-preview/recalled-questions?id=' + docs.unknown.id)).body.question.explanationSource, { kind: 'unknown' }, 'stored as unknown');
  assert.equal((await call('POST', '/nmc-preview/recalled-questions/promote', {})).body.promoted.length, 4);
  const v = Object.fromEntries(Object.entries(docs).map(([k, d]) => [k, d.id + '@1']));
  for (const qv of Object.values(v)) await call('POST', '/nmc-preview/recalled-questions/check', { questionVersionId: qv, checked: true });
  assert.equal(d1.raw.prepare('SELECT method FROM catalog_question_teaching WHERE question_version_id = ?').get(v.ai).method, 'ai_draft', 'AI-drafted text keeps its AI-draft label');

  let queue = (await call('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.deepEqual([queue.ready.map((x) => x.questionVersionId).sort(), queue.explanationNotCleared.map((x) => x.questionVersionId).sort(), queue.releasedExplanationNotCleared],
    [[v.ai, v.owner], [v.unknown, v.third], 0]);
  assert.match(releaseTrayMarkup({ queue }), /2 blocked: explanation source not cleared/);
  assert.match(releaseTrayMarkup({ queue, sourceFilter: true }), /Explanation source not cleared<\/h5>.*Synthetic stem/);

  const release = (ids) => call('POST', '/nmc-preview/recalled-questions/release', { questionVersionIds: ids, confirm: ids.length === 1 ? 'release' : 'RELEASE TO ALL LEARNERS' });
  let r = await release([v.unknown, v.third, v.ai, v.owner]);
  assert.deepEqual([r.status, r.body.refused], [409, [{ id: v.unknown, reason: 'explanation_source_not_cleared' }, { id: v.third, reason: 'explanation_source_not_cleared' }]], 'all-or-nothing, with a clear reason');
  assert.equal((await readCatalog(d1)).body.questions.filter((q) => q.status === 'published' && q.provenance?.kind === 'recalled_pyq').length, 0, 'the refusal wrote nothing');

  const clear = (body) => call('POST', '/nmc-preview/recalled-questions/explanation-clearance', body);
  assert.equal((await clear({ questionVersionId: v.unknown, clearance: 'copied' })).status, 400);
  assert.equal((await clear({ questionVersionId: v.unknown, clearance: 'permission_recorded', note: 'two\nlines' })).status, 400);
  assert.equal((await clear({ questionVersionId: 'UPYQ-aaaaaaaaaa0000000009@1', clearance: 'permission_recorded' })).status, 404);
  let c = await clear({ questionVersionId: v.unknown, clearance: 'explanation_rewritten' });
  assert.deepEqual([c.status, c.body.clearance, c.body.cleared, c.body.source], [200, 'explanation_rewritten', true, { kind: 'unknown' }]);
  c = await clear({ questionVersionId: v.unknown, clearance: null });
  assert.deepEqual([c.body.clearance, c.body.cleared], [null, false], 'the mark can be taken back');
  assert.equal((await release([v.unknown])).body.refused[0].reason, 'explanation_source_not_cleared');
  await clear({ questionVersionId: v.unknown, clearance: 'explanation_rewritten' });

  // An edit makes a new version; the mark does not carry over (like the check mark).
  const ed = await call('POST', '/nmc-preview/recalled-questions/edit', { questionId: docs.third.id, baseVersion: 1, reason: 'Corrected a typo in the stem', changes: { stem: 'Synthetic stem, edited?' } });
  assert.equal(ed.status, 200, JSON.stringify(ed.body));
  const third2 = docs.third.id + '@2';
  assert.deepEqual((await readRecalledTeaching(d1, third2)).explanationSource, { kind: 'third-party', name: 'A coaching platform' }, 'the source is stored with the new version');
  assert.equal((await clear({ questionVersionId: v.third, clearance: 'permission_recorded' })).status, 409, 'only the current version can be marked');
  await call('POST', '/nmc-preview/recalled-questions/check', { questionVersionId: third2, checked: true });
  assert.equal((await release([third2])).body.refused[0].reason, 'explanation_source_not_cleared');
  c = await clear({ questionVersionId: third2, clearance: 'permission_recorded', note: 'Written permission on file' });
  assert.deepEqual([c.body.clearance, c.body.note], ['permission_recorded', 'Written permission on file']);

  r = await release([v.unknown, third2, v.ai, v.owner]);
  assert.equal(r.body.status, 'recalled_released', JSON.stringify(r.body));
  queue = (await call('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.deepEqual([queue.releasedTotal, queue.explanationNotCleared.length, queue.releasedExplanationNotCleared], [4, 0, 0]);

  // Versions released before migration 0018 have no stored source (NULL = unknown): they stay released and are counted.
  d1.raw.prepare('UPDATE catalog_question_teaching SET explanation_source = NULL WHERE question_version_id = ?').run(v.owner);
  queue = (await call('GET', '/nmc-preview/recalled-questions/release-queue')).body;
  assert.deepEqual([queue.releasedTotal, queue.releasedExplanationNotCleared], [4, 1]);
  assert.match(releaseTrayMarkup({ queue }), /Warning: 1 released question has an explanation source that is not cleared\. It stays released/);
  assert.equal((await readCatalog(d1)).body.questions.find((q) => q.questionVersionId === v.owner).status, 'published');

  // Learners see nothing new: the teaching view and the library carry no source.
  const t = await readRecalledTeaching(d1, third2);
  const view = recalledTeachingView(t, { selectedOptionId: 'b', answerOptionId: 'a', options: [{ optionId: 'a', text: 'One' }, { optionId: 'b', text: 'Two' }] });
  assert.doesNotMatch(JSON.stringify(view), /explanationSource|coaching platform|third-party/);
  assert.doesNotMatch(JSON.stringify(projectLibrary({ catalog: (await readCatalog(d1)).body })), /explanationSource|explanation_source|coaching platform/);

  assert.throws(() => d1.raw.prepare('DELETE FROM content_recalled_explanation_clearance_events').run(), /append_only/);
  assert.throws(() => d1.raw.prepare("UPDATE content_recalled_explanation_clearance_events SET action = 'withdrawn'").run(), /append_only/);
  assert.throws(() => d1.raw.prepare(`UPDATE catalog_question_teaching SET explanation_source = '{"kind":"scraped"}' WHERE question_version_id = ?`).run(v.ai), /CHECK/);
});
