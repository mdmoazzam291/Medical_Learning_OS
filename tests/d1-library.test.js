// ADR-163: library imports on D1 — stage, publish (v2 → v1 → legacy chain) and widen.
// Synthetic, nonclinical fixture content only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentFixture, ADMIN, OTHER } from './helpers/d1-content-fixture.js';
import { readCatalog } from '../src/adapters/d1-catalog.js';
import { stageImport, publishImport, widenAudience, LibraryError } from '../src/adapters/d1-library.js';
import { parsePgJson, pgJsonbText, sha256Hex } from '../src/domain/pg-jsonb.js';
import { validateManifestPg, ManifestError, librarySignature } from '../src/domain/library-manifest-pg.js';
import { mergeArray } from '../src/domain/library-publish.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';

const NOW = new Date('2026-11-27T04:00:00.000Z');
const facets = (subjects = ['physiology']) => ({ subjects, systems: [], organs: [], domains: [], tasks: [] });
function manifest(over = {}) {
  return {
    schemaVersion: 1, importId: 'test-import-1',
    concepts: [{ conceptId: 'C-test-1', label: 'Synthetic concept', aliases: ['synthetic alias'], subjectTags: ['physiology'], classification: facets() }],
    sources: [{ sourceId: 'SRC-test-1', title: 'Synthetic source', url: null, version: '1', evidence: 'Synthetic fixture written for tests' }],
    questions: [
      { questionId: 'q-test-1', stem: 'Synthetic stem one?', options: [{ optionId: 'a', text: 'Alpha' }, { optionId: 'b', text: 'Beta' }], answerOptionId: 'a', explanation: 'Synthetic explanation.', conceptLinks: [{ conceptId: 'C-test-1', role: 'primary' }], sourceIds: ['SRC-test-1'], origins: [{ kind: 'pyq', examId: 'test-exam', year: 2025, session: 'Synthetic session', evidence: 'Synthetic recall' }], classification: facets() },
      { questionId: 'q-test-2', stem: 'Synthetic stem two?', options: [{ optionId: 'a', text: 'Gamma' }, { optionId: 'b', text: 'Delta' }], answerOptionId: 'b', explanation: 'Synthetic explanation two.', conceptLinks: [{ conceptId: 'C-test-1', role: 'primary' }], sourceIds: ['SRC-test-1'], origins: [], classification: facets() },
    ],
    notes: [{ noteId: 'n-test-1', conceptId: 'C-test-1', title: 'Synthetic note', bodyMarkdown: 'Synthetic body.', sourceIds: ['SRC-test-1'], provenance: { kind: 'ai_generated_original', evidence: 'Synthetic' } }],
    noteQuestionLinks: [{ noteId: 'n-test-1', questionId: 'q-test-1', relation: 'explains', section: '' }],
    ...over,
  };
}
let counter = 0;
const ids = () => { counter += 1; return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`; };
async function staged(m = manifest()) {
  const d1 = await contentFixture();
  const pg = parsePgJson(JSON.stringify(m));
  const r = await stageImport(d1, pg, ADMIN);
  return { d1, digest: r.digest, stage: r };
}
// Notes need a real rights decision: publish_verified_neural_note does not accept owner_waived.
const OWNED = [{ sourceId: 'SRC-test-1', rightsStatus: 'owned', evidence: 'Synthetic fixture written for tests' }];
const publish = (d1, digest, over = {}) => publishImport(d1, { importId: 'test-import-1', reviewer: ADMIN, expectedDigest: digest, rightsDecisions: OWNED, reviewNotes: 'Reviewed synthetic import', attested: true, audience: 'admin-preview', ...over }, { now: NOW, newId: ids });
const refused = (p, code) => assert.rejects(p, (e) => e instanceof LibraryError && e.message === code, code);

test('staging stores the manifest with the Postgres digest (sha256 of jsonb text) and is idempotent', async () => {
  const m = manifest();
  const { d1, stage } = await staged(m);
  assert.equal(stage.digest, await sha256Hex(pgJsonbText(parsePgJson(JSON.stringify(m)))));
  assert.deepEqual(stage, { contractId: 'content-library-stage-v1', importId: 'test-import-1', digest: stage.digest, status: 'draft', publicationAuthority: false });
  assert.deepEqual(await stageImport(d1, parsePgJson(JSON.stringify(m)), ADMIN), stage);
  await refused(stageImport(d1, parsePgJson(JSON.stringify({ ...m, concepts: [{ ...m.concepts[0], label: 'Changed' }] })), ADMIN), 'import_payload_conflict');
  await refused(stageImport(d1, parsePgJson(JSON.stringify({ ...m, questions: [], notes: [], noteQuestionLinks: [] })), ADMIN), 'manifest_invalid');
  await refused(stageImport(d1, parsePgJson(JSON.stringify(m)), OTHER), 'content_admin_required');
});

test('Postgres-only manifest rules are enforced (beyond the JavaScript pre-check)', () => {
  const bad = (m, code) => assert.throws(() => validateManifestPg(parsePgJson(JSON.stringify(m))), (e) => e instanceof ManifestError && e.message === code, code);
  bad(manifest({ sources: [{ ...manifest().sources[0], title: '   ' }] }), 'source_invalid');
  bad(manifest({ sources: [{ ...manifest().sources[0], url: 'https:// x' }] }), 'source_invalid');
  const q = manifest().questions[0];
  bad(manifest({ questions: [{ ...q, options: [{ optionId: 'a', text: 'Alpha' }, { optionId: 'b', text: ' alpha ' }] }] }), 'answer_invalid');
  bad(manifest({ questions: [{ ...q, origins: [{ ...q.origins[0], year: '2025' }] }] }), 'pyq_invalid');
  assert.doesNotThrow(() => validateManifestPg(parsePgJson(JSON.stringify(manifest()))));
});

test('publishing an import adds concepts, sources, waived rights, three reviews and publication per question, and the note', async () => {
  const { d1, digest } = await staged();
  const r = await publish(d1, digest);
  assert.equal(r.newQuestions, 2); assert.equal(r.existingQuestionsLinked, 0); assert.equal(r.newNotes, 1);
  assert.equal(r.audience, 'admin-preview'); assert.equal(r.audienceQuestionCount, 2);
  assert.deepEqual(r.questionMap, { 'q-test-1': 'q-test-1', 'q-test-2': 'q-test-2' });
  const { body } = await readCatalog(d1);
  const added = body.questions.filter((q) => q.authorId === 'import-source:test-import-1');
  assert.deepEqual(added.map((q) => [q.questionVersionId, q.status, q.reviews.length]), [['q-test-1@1', 'admin_preview', 3], ['q-test-2@1', 'admin_preview', 3]]);
  assert.equal(added[0].provenance.kind, 'recalled_pyq'); assert.equal(added[1].provenance.kind, 'original');
  assert.equal(body.sources.find((s) => s.sourceId === 'SRC-test-1').rights.status, 'owned');
  assert.equal(d1.raw.prepare("SELECT status FROM neural_canonical_note_versions WHERE concept_id = 'C-test-1'").get().status, 'published');
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM content_library_note_question_links').get().n, 1);
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM content_library_audience_events WHERE audience = 'admin-preview'").get().n, 2);
  assert.equal(d1.raw.prepare("SELECT status FROM content_library_imports WHERE import_id = 'test-import-1'").get().status, 'published');
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM mlos_batch_assertions').get().n, 0);
  // Same request again returns the stored receipt and the current audience, changing nothing.
  const again = await publish(d1, digest);
  assert.equal(again.audience, 'admin-preview'); assert.equal(again.newQuestions, 2);
});

test('question-only sources get an audited owner_waived event; a note on such a source is refused, as in Postgres', async () => {
  const { d1, digest } = await staged(manifest({ notes: [], noteQuestionLinks: [] }));
  const r = await publish(d1, digest, { rightsDecisions: [] });
  assert.equal(r.newQuestions, 2);
  const ev = d1.raw.prepare("SELECT rights_status, evidence FROM source_rights_events WHERE source_id = 'SRC-test-1'").get();
  assert.equal(ev.rights_status, 'owner_waived'); assert.match(ev.evidence, /ADR-146/);
  const withNote = await staged();
  await refused(publish(withNote.d1, withNote.digest, { rightsDecisions: [] }), 'publication_rights_unresolved');
});

test('widening moves admin-preview questions to all learners', async () => {
  const { d1, digest } = await staged();
  await publish(d1, digest);
  const before = (await readCatalog(d1)).version;
  assert.deepEqual(await widenAudience(d1, 'test-import-1', ADMIN, { now: NOW, newId: ids }), { importId: 'test-import-1', audience: 'all-learners', widenedQuestionCount: 2 });
  const { body, version } = await readCatalog(d1);
  assert.equal(version, before + 1);
  assert.ok(body.questions.filter((q) => q.authorId === 'import-source:test-import-1').every((q) => q.status === 'published'));
  assert.equal((await widenAudience(d1, 'test-import-1', ADMIN, { now: NOW, newId: ids })).widenedQuestionCount, 0);
  await refused(widenAudience(d1, 'missing', ADMIN), 'import_not_found');
  await refused(widenAudience(d1, 'test-import-1', OTHER), 'content_admin_required');
});

test('a second import that repeats a published question links to it instead of copying it', async () => {
  const { d1, digest } = await staged();
  await publish(d1, digest, { audience: 'all-learners' });
  const m2 = manifest({ importId: 'test-import-2', questions: [{ ...manifest().questions[0], questionId: 'q-other-id', stem: '  SYNTHETIC   stem one? ' }], notes: [], noteQuestionLinks: [] });
  const s2 = await stageImport(d1, parsePgJson(JSON.stringify(m2)), ADMIN);
  const r2 = await publishImport(d1, { importId: 'test-import-2', reviewer: ADMIN, expectedDigest: s2.digest, rightsDecisions: [], reviewNotes: 'ok', attested: true, audience: 'all-learners' }, { now: NOW, newId: ids });
  assert.equal(r2.newQuestions, 0); assert.equal(r2.existingQuestionsLinked, 1);
  assert.deepEqual(r2.questionMap, { 'q-other-id': 'q-test-1' });
  const meta = JSON.parse(d1.raw.prepare("SELECT origins FROM content_library_question_metadata WHERE question_id = 'q-test-1'").get().origins);
  assert.equal(meta.length, 1, 'identical origins merge to one');
});

test('publish refusals follow Postgres', async () => {
  const { d1, digest } = await staged();
  await refused(publish(d1, 'f'.repeat(64)), 'stale_import_digest');
  await refused(publish(d1, digest, { audience: 'everyone' }), 'audience_invalid');
  await refused(publish(d1, digest, { reviewer: OTHER }), 'content_admin_required');
  await refused(publish(d1, digest, { reviewNotes: '   ' }), 'review_attestation_required');
  await refused(publish(d1, digest, { importId: 'nope' }), 'import_not_found');
  await refused(publish(d1, digest, { rightsDecisions: [{ sourceId: 'SRC-unknown', rightsStatus: 'owned', evidence: 'x' }] }), 'rights_source_invalid');
  // Concept label already used by a different concept id.
  const clash = manifest({ importId: 'test-import-3', concepts: [{ ...manifest().concepts[0], conceptId: 'C-test-9', label: 'Demonstration canonical concept' }], questions: [{ ...manifest().questions[1], conceptLinks: [{ conceptId: 'C-test-9', role: 'primary' }] }], notes: [], noteQuestionLinks: [] });
  const { body } = await readCatalog(d1);
  clash.concepts[0].label = body.concepts[0].label;
  const s3 = await stageImport(d1, parsePgJson(JSON.stringify(clash)), ADMIN);
  await refused(publishImport(d1, { importId: 'test-import-3', reviewer: ADMIN, expectedDigest: s3.digest, rightsDecisions: [], reviewNotes: 'ok', attested: true, audience: 'admin-preview' }, { now: NOW, newId: ids }), 'concept_identity_conflict');
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM catalog_concepts WHERE concept_id = 'C-test-9'").get().n, 0, 'nothing written');
});

test('a change after planning aborts the whole import with nothing written', async () => {
  const { d1, digest } = await staged();
  const real = d1.prepare;
  let done = false;
  d1.prepare = (sql) => { if (!done && sql.startsWith('INSERT INTO mlos_batch_assertions')) { done = true; d1.raw.exec('UPDATE catalog_meta SET version = version + 1'); } return real.call(d1, sql); };
  await refused(publish(d1, digest), 'publication_conflict_retry');
  d1.prepare = real;
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM catalog_questions WHERE author_id = 'import-source:test-import-1'").get().n, 0);
  assert.equal(d1.raw.prepare("SELECT status FROM content_library_imports WHERE import_id = 'test-import-1'").get().status, 'draft');
});

test('signature and merge helpers equal production Postgres output (captured 2026-11-27)', () => {
  assert.equal(librarySignature({ stem: '  Hello   World ', options: [{ text: 'b' }, { text: 'A' }] }), '["hello world", ["a", "b"]]');
  assert.equal(librarySignature({ stem: 'x', options: [] }), '["x", null]');
  assert.equal(pgJsonbText(mergeArray(['b', 'a'], ['A', 'a'])), '["a", "A", "b"]');
  assert.equal(pgJsonbText(mergeArray([{ kind: 'pyq', year: 2025 }, { b: 1 }], [{ a: 2 }, { b: 1 }])), '[{"a": 2}, {"b": 1}, {"kind": "pyq", "year": 2025}]');
});

test('the import routes answer like content-library-api', async () => {
  const d1 = await contentFixture();
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }) };
  const call = (method, path, body) => handleContentRequest(new Request(`https://w.example/content-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  let res = await call('POST', '/imports', { manifest: manifest() });
  assert.equal(res.status, 200);
  const { digest } = await res.json();
  res = await call('GET', '/imports'); assert.equal((await res.json()).imports.length, 1);
  res = await call('GET', '/imports/test-import-1'); const det = await res.json();
  assert.equal(det.status, 'draft'); assert.equal(det.sources.length, 1);
  res = await call('POST', '/imports/test-import-1/publish', { digest, rightsDecisions: OWNED, reviewNotes: 'ok', attested: true });
  assert.equal(res.status, 200); assert.equal((await res.json()).audience, 'admin-preview', 'no audience means Admin only');
  res = await call('POST', '/imports/test-import-1/widen', { confirm: 'yes' }); assert.equal(res.status, 400);
  res = await call('POST', '/imports/test-import-1/widen', { confirm: 'all-learners' }); assert.equal((await res.json()).widenedQuestionCount, 2);
  res = await call('POST', '/imports', { manifest: { ...manifest(), questions: [] , notes: [], noteQuestionLinks: [] } }); assert.equal(res.status, 400); assert.equal((await res.json()).error, 'manifest_invalid');
});

test('generic library publication cannot claim a reserved recalled identity', async()=>{
 const m=manifest(); m.questions[0].questionId='UPYQ-abcdef';m.noteQuestionLinks[0].questionId='UPYQ-abcdef';
 const {d1,digest}=await staged(m); await refused(publish(d1,digest),'question_identity_conflict');
 assert.equal(d1.raw.prepare("SELECT count(*) n FROM catalog_questions WHERE question_id='UPYQ-abcdef'").get().n,0);
});
test('generic widening refuses a mixed legacy reserved-ID preview, preserving all previews',async()=>{
 const {d1,digest}=await staged();await publish(d1,digest);
 // Fictional historical malformed authority state injected directly; supported writer cannot create it.
 const row=d1.raw.prepare("SELECT * FROM catalog_questions WHERE question_id='q-test-1'").get();
 row.question_id='UPYQ-abcdef';row.question_version_id='UPYQ-abcdef@1';row.position=d1.raw.prepare('SELECT max(position)+1 p FROM catalog_questions').get().p;
 const cols=Object.keys(row);d1.raw.prepare('INSERT INTO catalog_questions('+cols.join(',')+') VALUES('+cols.map(()=>'?').join(',')+')').run(...Object.values(row));
 await refused(widenAudience(d1,'test-import-1',ADMIN,{now:NOW,newId:ids}),'question_identity_conflict');
 assert.equal(d1.raw.prepare("SELECT count(*) n FROM catalog_questions WHERE author_id='import-source:test-import-1' AND status='published'").get().n,0);
});
