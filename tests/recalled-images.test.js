// ADR-201: recalled-question images. Synthetic bytes and an in-memory stand-in for the R2 bucket.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleDoc } from './helpers/recalled-question-sample.js';
import { contentFixture, ADMIN } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { handleStudyRequest, studyOriginSet } from '../src/server/study-d1-api.js';
import { validateBatch } from '../src/domain/nmc-concept-batch.js';
import { checkImageUpload, sniffImageType, objectKey } from '../src/domain/recalled-images.js';

const NOW = new Date('2026-12-11T12:00:00.000Z');
const L = '22222222-2222-4222-8222-222222222222';
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const JPEG2 = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 9, 9, 9, 9]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const PATH = 'assets/IMG-826b23d39e5683e8eac5.jpeg';
const bucket = () => { const m = new Map(); return { m, async put(k, v, o) { m.set(k, { bytes: new Uint8Array(v), o }); }, async get(k) { const x = m.get(k); return x ? { body: x.bytes, size:x.bytes.length, arrayBuffer:async()=>x.bytes.buffer } : null; } }; };

test('ADR-201 rules: real image type must match the extension; paths are recalled assets', () => {
  assert.equal(sniffImageType(JPEG), 'image/jpeg'); assert.equal(sniffImageType(PNG), 'image/png'); assert.equal(sniffImageType(new Uint8Array([1, 2, 3])), null);
  assert.deepEqual(checkImageUpload(PATH, JPEG), { mimeType: 'image/jpeg' });
  assert.equal(checkImageUpload(PATH, PNG).error, 'recalled_image_type_mismatch');
  assert.equal(checkImageUpload('assets/../x.jpeg', JPEG).error, 'recalled_image_path_invalid');
  assert.equal(checkImageUpload(PATH, new Uint8Array(0)).error, 'recalled_image_size_invalid');
  assert.equal(objectKey(PATH), 'recalled/IMG-826b23d39e5683e8eac5.jpeg');
});

test('ADR-201 routes: upload, status, promote with images, guarded re-upload, signed-in image delivery', async () => {
  const d1 = await contentFixture(); const media = bucket();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, recalledMedia: media, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const owner = (method, path, body, type = 'application/json') => handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method,
    headers: { 'content-type': type, authorization: 'Bearer t' }, body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body) }), deps);
  const concepts = [{ conceptKey: 'nmc-concept:' + '0'.padStart(16, 'e'), existingConceptId: null, document: { label: 'Image concept', aliases: [], classification: { subjects: ['anaesthesia'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' }, linkedCodes: [], reviewFlags: [] }];
  const batch = { schemaVersion: 1, batchId: 'recalled-images-test-v1', subjectId: 'physiology', counts: { concepts: 1, newConcepts: 1, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await owner('POST', '/nmc-preview/staged-batches', { batch });
  const [a] = (await (await owner('POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: 'Owner reviewed identity and classification for this synthetic test.', attested: true })).json()).receipts.map((r) => r.conceptId);
  const q = sampleDoc({ concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: null }] });
  await owner('POST', '/nmc-preview/recalled-questions', { source: 'pilot v1', questions: [q] });

  assert.deepEqual(await (await owner('GET', '/nmc-preview/recalled-images')).json(), { contractId: 'recalled-images-status-v1', referenced: 1, uploaded: 0, missing: [PATH], needsReplacing: [] });
  const put = (path, bytes) => owner('POST', '/nmc-preview/recalled-images?path=' + encodeURIComponent(path), bytes, 'image/jpeg');
  assert.equal((await (await put(PATH, PNG)).json()).error, 'recalled_image_type_mismatch');
  assert.equal((await put('assets/IMG-ffffffffffffffffffff.jpeg', JPEG)).status, 404);
  assert.equal((await (await owner('POST', '/nmc-preview/recalled-questions/promote', {})).json()).skipped[0].reason, 'images_pending');
  const ok = await (await put(PATH, JPEG)).json();
  assert.equal(ok.status, 'recalled_image_stored'); assert.ok(media.m.has('recalled/IMG-826b23d39e5683e8eac5.jpeg'));
  assert.equal((await (await owner('GET', '/nmc-preview/recalled-images')).json()).uploaded, 1);

  assert.deepEqual((await (await owner('POST', '/nmc-preview/recalled-questions/promote', {})).json()).promoted, [q.id]);
  assert.equal((await put(PATH, JPEG2)).status, 409, 'an image shown by a promoted question is not silently replaced');
  assert.equal((await put(PATH, JPEG)).status, 200, 'identical bytes may be uploaded again');
  const ownerMedia=role=>owner('GET','/nmc-preview/question-editor/preview-media?'+new URLSearchParams({questionVersionId:q.id+'@1',role,position:'0'}));
  const checkedMedia=await ownerMedia('prompt');
  assert.equal(checkedMedia.status,200);
  assert.equal(checkedMedia.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(new Uint8Array(await checkedMedia.arrayBuffer()),JPEG);
  assert.equal((await ownerMedia('explanation')).status,409);
  assert.equal((await owner('GET','/nmc-preview/question-editor/preview-media?questionVersionId='+q.id+'@1&role=prompt&position=0&path='+PATH)).status,400);


  // ADR-206: flag → release blocked → replacement allowed (records 'replaced', lifts the flag).
  const flag = (body) => owner('POST', '/nmc-preview/recalled-images/flag', body);
  assert.equal((await flag({ assetPath: PATH, flagged: 'yes' })).status, 400);
  assert.equal((await flag({ assetPath: 'assets/IMG-ffffffffffffffffffff.jpeg', flagged: true })).status, 404);
  assert.equal((await (await flag({ assetPath: PATH, flagged: true, note: 'Third-party watermark' })).json()).needsReplacing, true);
  assert.deepEqual((await (await owner('GET', '/nmc-preview/recalled-images')).json()).needsReplacing, [PATH]);
  await owner('POST', '/nmc-preview/recalled-questions/check', { questionVersionId: q.id + '@1', checked: true });
  const refused = await (await owner('POST', '/nmc-preview/recalled-questions/release', { questionVersionIds: [q.id + '@1'], confirm: 'release' })).json();
  assert.equal(refused.refused[0].reason, 'image_needs_replacing');
  const tray = await (await owner('GET', '/nmc-preview/recalled-questions/release-queue')).json();
  assert.equal(tray.ready.length, 0); assert.equal(tray.imageNeedsReplacing.length, 1);
  const rep = await (await put(PATH, JPEG2)).json();
  assert.equal(rep.status, 'recalled_image_replaced');
  assert.deepEqual((await (await owner('GET', '/nmc-preview/recalled-images')).json()).needsReplacing, []);
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM content_recalled_image_flag_events WHERE action = 'replaced'").get().n, 1);
  assert.throws(() => d1.raw.prepare('DELETE FROM content_recalled_image_flag_events').run(), /append_only/);
  assert.equal((await put(PATH, JPEG)).status, 409, 'without a new flag the image is not replaced again');
  // R3: mutable preview image authority is not sufficient for learner release.
  const imageHeld=await (await owner('POST','/nmc-preview/recalled-questions/release',{questionVersionIds:[q.id+'@1'],confirm:'release'})).json();
  assert.equal(imageHeld.refused[0].reason,'image_version_authority_held');
  const imageQueue=await (await owner('GET','/nmc-preview/recalled-questions/release-queue')).json();
  assert.equal(imageQueue.ready.length,0);assert.equal(imageQueue.imageVersionHeld.length,1);
  const replacedMedia=await ownerMedia('prompt');
  assert.deepEqual(new Uint8Array(await replacedMedia.arrayBuffer()),JPEG2);
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM catalog_questions WHERE status='published'").get().n,0);



  const study = (user, query) => handleStudyRequest(new Request(`https://w.example/functions/v1/study-api/recalled-images?${query}`, { headers: { authorization: 'Bearer t' } }),
    { db: d1, recalledMedia: media, allowedOrigins: studyOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: user }) });
  const qs = (role, position = 0) => new URLSearchParams({ questionVersionId: q.id + '@1', role, position: String(position) }).toString();
  const img = await study(ADMIN, qs('prompt'));
  assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/jpeg'); assert.match(img.headers.get('cache-control'), /private/);
  assert.deepEqual(new Uint8Array(await img.arrayBuffer()), JPEG2, 'the replacement is what is served');
  const etag = img.headers.get('etag'); assert.match(etag, /^"[0-9a-f]{64}"$/); assert.match(img.headers.get('cache-control'), /no-cache/);
  const again = await handleStudyRequest(new Request(`https://w.example/functions/v1/study-api/recalled-images?${qs('prompt')}`, { headers: { authorization: 'Bearer t', 'if-none-match': etag } }),
    { db: d1, recalledMedia: media, allowedOrigins: studyOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN }) });
  assert.equal(again.status, 304, 'unchanged file revalidates without sending bytes');
  assert.equal((await study(L, qs('prompt'))).status, 404, 'a learner cannot fetch an Admin-preview image');
  assert.equal((await study(ADMIN, qs('explanation'))).status, 404, 'explanation images need an attempt (and this question has none)');
  assert.equal((await study(ADMIN, qs('prompt', 1))).status, 404);
  assert.equal((await study(ADMIN, 'questionVersionId=x')).status, 400);

  // ADR-207: a flagged image may be replaced by another type; served with the new type.
  const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0]);
  assert.equal((await put(PATH, GIF)).status, 409, 'not flagged: no replacement');
  await owner('POST', '/nmc-preview/recalled-images/flag', { assetPath: PATH, flagged: true });
  assert.equal((await (await put(PATH, GIF)).json()).status, 'recalled_image_replaced');
  assert.equal((await study(ADMIN, qs('prompt'))).headers.get('content-type'), 'image/gif');

  // ADR-207: add a new image to the explanation through an owner edit (new version), then remove it.
  const added = await (await owner('POST', '/nmc-preview/recalled-images/new', PNG, 'image/png')).json();
  assert.equal(added.status, 'recalled_image_stored'); assert.match(added.assetPath, /^assets\/IMG-[0-9a-f]{20}\.png$/);
  assert.equal((await (await owner('POST', '/nmc-preview/recalled-images/new', PNG, 'image/png')).json()).status, 'recalled_image_exists');
  assert.equal((await owner('POST', '/nmc-preview/recalled-images/new', new Uint8Array([1, 2, 3]), 'image/png')).status, 400);
  const edit = (images, baseVersion) => owner('POST', '/nmc-preview/recalled-questions/edit', { questionId: q.id, baseVersion, reason: 'Owner added an image to the explanation', changes: { images } });
  const missing = await edit({ prompt: [PATH], explanation: ['assets/IMG-' + 'c'.repeat(20) + '.png'] }, 1);
  assert.equal(missing.status, 409); assert.equal((await missing.json()).error, 'recalled_edit_image_missing');
  const e2 = await (await edit({ prompt: [PATH], explanation: [added.assetPath] }, 1)).json();
  assert.equal(e2.version, 2); assert.deepEqual(e2.changed, ['images']);
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM catalog_question_recalled_images WHERE question_version_id = ?").get(q.id + '@2').n, 2);
  await owner('POST', '/nmc-preview/recalled-images/flag', { assetPath: added.assetPath, flagged: true });
  assert.equal((await (await edit({ prompt: [PATH, added.assetPath], explanation: [added.assetPath] }, 2)).json()).error, 'recalled_edit_image_flagged');
  const e3 = await (await edit({ prompt: [PATH], explanation: [] }, 2)).json();
  assert.equal(e3.version, 3);
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM catalog_question_recalled_images WHERE question_version_id = ?").get(q.id + '@3').n, 1);

  // ADR-208: real SQL for the shared count, and Library carries image counts for the current version.
  const { questionImagesWithFlags } = await import('../src/adapters/d1-recalled-image-flags.js');
  assert.deepEqual((await questionImagesWithFlags(d1, q.id + '@3')).map((i) => i.sharedWith), [0], 'retired versions of the same question do not count');
  const lib = await (await handleContentRequest(new Request('https://w.example/functions/v1/content-library-api/library', { headers: { authorization: 'Bearer t' } }), deps)).json();
  const card = lib.questions.find((x) => x.questionId === q.id);
  assert.ok(card, 'Admin sees the preview question in Library'); assert.deepEqual(card.recalledImages, { prompt: 1, explanation: 0 });
});

test('ADR-207: replacement may change type; owner adds and removes images through a new version', async () => {
  const { checkImageUpload, newImagePath } = await import('../src/domain/recalled-images.js');
  const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0]);
  assert.equal(checkImageUpload(PATH, GIF).error, 'recalled_image_type_mismatch');
  assert.deepEqual(checkImageUpload(PATH, GIF, { anyType: true }), { mimeType: 'image/gif' });
  assert.equal(newImagePath('a'.repeat(64), 'image/gif'), 'assets/IMG-' + 'a'.repeat(20) + '.gif');
  assert.equal(newImagePath('x', 'image/gif'), null);
  const { applyRecalledEdit } = await import('../src/domain/recalled-edit.js');
  const cur = { questionId: 'UPYQ-abcdef', questionVersionId: 'UPYQ-abcdef@1', version: 1, options: [{ optionId: 'a', text: 'x' }], answerOptionId: 'a', provenance: { kind: 'recalled_pyq' }, sourceIds: [] };
  const t = { distractors: [] };
  const P = 'assets/IMG-' + 'b'.repeat(20) + '.gif';
  const opts = { actor: 'u', reason: 'Owner added an image', now: NOW, currentImages: { prompt: [], explanation: [] } };
  const r = applyRecalledEdit(cur, t, { images: { prompt: [P], explanation: [] } }, opts);
  assert.deepEqual(r.changed, ['images']); assert.deepEqual(r.images.prompt, [P]);
  assert.throws(() => applyRecalledEdit(cur, t, { images: { prompt: [P, P], explanation: [] } }, opts), /recalled_edit_images_invalid/);
  assert.throws(() => applyRecalledEdit(cur, t, { images: { prompt: Array.from({ length: 7 }, (_, i) => 'assets/IMG-' + String(i).repeat(20) + '.png'), explanation: [] } }, opts), /recalled_edit_images_invalid/);
  assert.throws(() => applyRecalledEdit(cur, t, { images: { prompt: [], explanation: [] } }, opts), /recalled_edit_no_change/);
});

test('ADR-208: shared image count excludes this question and retired versions', async () => {
  const { questionImagesWithFlags } = await import('../src/adapters/d1-recalled-image-flags.js');
  const rows = { 'A@2': [{ role: 'prompt', position: 0, p: 'assets/IMG-' + 'a'.repeat(20) + '.png', a: null, shared: 1 }] };
  const db = { prepare: (sql) => ({ bind: (qv) => ({ all: async () => { assert.match(sql, /q2\.status <> 'retired'/); assert.match(sql, /q2\.question_id <>/); return { results: rows[qv] }; } }) }) };
  assert.deepEqual(await questionImagesWithFlags(db, 'A@2'), [{ role: 'prompt', position: 0, assetPath: 'assets/IMG-' + 'a'.repeat(20) + '.png', needsReplacing: false, sharedWith: 1 }]);
});
