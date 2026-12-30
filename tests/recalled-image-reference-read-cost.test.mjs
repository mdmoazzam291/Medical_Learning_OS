import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createD1 } from './helpers/d1-sqlite.js';
import { recalledQuestionRoutes } from '../src/server/recalled-question-routes.js';

// Local SQLite only, mirroring production table/index shapes. The point is the
// query shape (indexed lookup, no json_each over every draft document), not a
// claim that SQLite row counts equal billed D1 rows read.
const NOW = new Date('2026-12-30T00:00:00.000Z');
const ACTOR = '11111111-1111-4111-8111-111111111111';
const CID = 'C-00000000-0000-4000-8000-000000000001';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const id = (n) => 'UPYQ-' + n.toString(16).padStart(6, '0');
const asset = (n) => `assets/IMG-${n.toString(16).padStart(12, '0')}.png`;
const doc = (n, over = {}) => ({
  format: 'mlos-recalled-question-v1', id: id(n), subject: 'Fictional', label: 'Recalled fictional fixture',
  recalledIn: [{ exam: 'Fictional', years: [2020] }], stem: 'Synthetic fixture',
  options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], answerKey: 'a',
  explanation: 'Synthetic explanation', questionImages: [], explanationImages: [],
  completeness: 'complete', concepts: [{ conceptId: CID, role: 'primary', fit: 'exact' }], ...over,
});

function harness(d1) {
  const sql = [];
  const db = {
    raw: d1.raw,
    prepare(query) { sql.push(query); return d1.prepare(query); },
    batch: (statements) => d1.batch(statements),
  };
  const media = { puts: [], async put(key, bytes) { this.puts.push([key, bytes]); } };
  const call = (method, sub, { body, bytes } = {}) => {
    const url = new URL('https://w.example' + sub);
    const request = new Request(url, { method, body: bytes });
    return recalledQuestionRoutes(request, url.pathname, url, db, ACTOR,
      (status, payload) => ({ status, body: payload }),
      (status, code) => { throw Object.assign(new Error(code), { status, code }); },
      async () => body, NOW, media);
  };
  return { db, sql, media, call };
}

function seedDraft(d1, n, document) {
  d1.raw.prepare('INSERT INTO content_recalled_question_drafts (question_id, subject, practice_eligible, document, source, staged_by) VALUES (?, ?, 0, ?, ?, ?)')
    .run(id(n), 'Fictional', JSON.stringify(document), 'fictional:test', ACTOR);
}

test('migration backfills thousands of drafts and legacy shapes exactly for matchable paths', () => {
  const d1 = createD1();
  // Rewind to the pre-migration state, seed, then apply 0024 as production would.
  d1.raw.exec('DROP TRIGGER recalled_draft_images_after_insert; DROP TRIGGER recalled_draft_images_after_document_update; DROP TABLE content_recalled_question_draft_images; DROP INDEX catalog_question_recalled_images_asset;');
  d1.raw.exec('BEGIN');
  for (let n = 1; n <= 3000; n++) {
    seedDraft(d1, n, doc(n, { questionImages: [asset(n)], explanationImages: n % 3 ? [] : [asset(9000 + n)] }));
  }
  seedDraft(d1, 3001, { id: id(3001) }); // both arrays missing
  seedDraft(d1, 3002, doc(3002, { questionImages: asset(3002), explanationImages: [asset(3003), 42, null, { x: 1 }] }));
  seedDraft(d1, 3003, doc(3003, { questionImages: [asset(3004), asset(3004)], explanationImages: 'not-an-asset' }));
  d1.raw.exec('COMMIT');
  d1.raw.exec(readFileSync('cloudflare/d1-content/0024_recalled_draft_images.sql', 'utf8'));

  const rows = d1.raw.prepare('SELECT question_id, role, position, asset_path FROM content_recalled_question_draft_images ORDER BY question_id, role, position').all();
  assert.equal(rows.length, 3000 + 1000 + 2 + 3);
  assert.deepEqual(rows.filter((r) => r.question_id === id(3002)).map((r) => [r.role, r.position, r.asset_path]),
    [['explanation', 0, asset(3003)], ['prompt', 0, asset(3002)]]);
  assert.deepEqual(rows.filter((r) => r.question_id === id(3003)).map((r) => [r.role, r.position, r.asset_path]),
    [['explanation', 0, 'not-an-asset'], ['prompt', 0, asset(3004)], ['prompt', 1, asset(3004)]]);
  // Distinct referenced paths equal the old json_each union over text values.
  const referenced = d1.raw.prepare('SELECT DISTINCT asset_path p FROM content_recalled_question_draft_images').all().map((r) => r.p).sort();
  const legacy = d1.raw.prepare(`SELECT DISTINCT j.value p FROM content_recalled_question_drafts d, json_each(d.document, '$.questionImages') j WHERE j.type = 'text'
    UNION SELECT DISTINCT j.value FROM content_recalled_question_drafts d, json_each(d.document, '$.explanationImages') j WHERE j.type = 'text'`).all().map((r) => r.p).sort();
  assert.deepEqual(referenced, legacy);
  // Re-applying the migration is a no-op for the backfill.
  d1.raw.exec(readFileSync('cloudflare/d1-content/0024_recalled_draft_images.sql', 'utf8'));
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_draft_images').get().n, rows.length);
  d1.raw.close();
});

test('upload and status use indexed lookups with no json_each over drafts; semantics preserved', async () => {
  const d1 = createD1();
  d1.raw.prepare('INSERT INTO content_concept_identity_names (concept_id, name_norm) VALUES (?, ?)').run(CID, 'fictional');
  const h = harness(d1);
  // Stage through the production route: draft, concept link and image rows land together.
  const staged = await h.call('POST', '/recalled-questions', {
    body: { source: 'fictional:test', questions: [doc(1, { questionImages: [asset(1)], explanationImages: [asset(2)] }), doc(2)] },
  });
  assert.equal(staged.status, 200);
  assert.deepEqual(d1.raw.prepare('SELECT role, position, asset_path FROM content_recalled_question_draft_images ORDER BY role, position').all()
    .map((r) => [r.role, r.position, r.asset_path]),
  [['explanation', 0, asset(2)], ['prompt', 0, asset(1)]]);
  // Identical retry stays unchanged and does not duplicate image rows.
  const retry = await h.call('POST', '/recalled-questions', {
    body: { source: 'fictional:test', questions: [doc(1, { questionImages: [asset(1)], explanationImages: [asset(2)] })] },
  });
  assert.equal(retry.body.receipts[0].status, 'unchanged');
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_draft_images').get().n, 2);

  // Thousands of unrelated drafts must not change the referenced check shape.
  d1.raw.exec('BEGIN');
  for (let n = 100; n < 3100; n++) {
    seedDraft(d1, n, doc(n, { questionImages: [asset(n)] }));
  }
  d1.raw.exec('COMMIT');

  h.sql.length = 0;
  const status = await h.call('GET', '/recalled-images');
  assert.equal(status.body.referenced, 3002);
  assert.equal(status.body.uploaded, 0);
  assert.equal(status.body.missing.length, 3002);

  const upload = (path) => h.call('POST', '/recalled-images?path=' + encodeURIComponent(path), { bytes: PNG });
  assert.equal((await upload(asset(1))).body.status, 'recalled_image_stored'); // draft-only first upload
  assert.equal((await upload(asset(2))).body.status, 'recalled_image_stored'); // explanation reference
  await assert.rejects(upload(asset(777777)), (e) => e.status === 404 && e.code === 'recalled_image_not_referenced');
  assert.ok(h.sql.every((q) => !q.includes('json_each')), h.sql.join('\n'));

  // Catalog-only reference (draft row gone) still authorises upload; identical
  // bytes re-upload, different bytes are refused while catalogued and unflagged.
  d1.raw.prepare(`INSERT INTO catalog_questions (question_version_id, position, question_id, version, author_id, change_reason, stem, options, answer_option_id, explanation, provenance, status, published_at)
    VALUES (?, 0, ?, 1, ?, 'fixture', 'Stem', '[{"id":"a"},{"id":"b"}]', 'a', 'Why', '{"kind":"recalled_pyq"}', 'admin_preview', '2026-12-30T00:00:00.000Z')`)
    .run(id(1) + '@1', id(1), ACTOR);
  d1.raw.prepare('INSERT INTO catalog_question_recalled_images VALUES (?, ?, ?, ?)').run(id(1) + '@1', 'prompt', 0, asset(1));
  d1.raw.prepare('DELETE FROM content_recalled_question_drafts WHERE question_id = ?').run(id(1));
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM content_recalled_question_draft_images WHERE asset_path = ?').get(asset(1)).n, 0, 'cascade removes draft image rows');
  assert.equal((await upload(asset(1))).status, 200, 'catalog reference alone is enough');
  const changed = new Uint8Array([...PNG, 1]);
  await assert.rejects(h.call('POST', '/recalled-images?path=' + encodeURIComponent(asset(1)), { bytes: changed }),
    (e) => e.status === 409 && e.code === 'recalled_image_in_use');

  for (const table of ['content_recalled_question_draft_images', 'catalog_question_recalled_images']) {
    const plan = d1.raw.prepare(`EXPLAIN QUERY PLAN SELECT 1 FROM ${table} WHERE asset_path = ?`).all(asset(1)).map((r) => r.detail).join(' ');
    assert.match(plan, /USING (COVERING )?INDEX/, `${table}: ${plan}`);
    assert.doesNotMatch(plan, /^SCAN/, `${table}: ${plan}`);
  }
  d1.raw.close();
});


test('migration-window old writer, document correction and transaction rollback maintain exact derived references', () => {
  const d1 = createD1();
  // Simulates the deployed pre-0024 Worker: only inserts its original draft,
  // with no application-side write to the new table. New Worker uses same path.
  seedDraft(d1, 42, doc(42, { questionImages: [asset(1), asset(1)], explanationImages: [asset(2)] }));
  const refs = () => d1.raw.prepare('SELECT role, position, asset_path FROM content_recalled_question_draft_images WHERE question_id=? ORDER BY role,position').all(id(42)).map(r=>[r.role,r.position,r.asset_path]);
  assert.deepEqual(refs(), [['explanation',0,asset(2)],['prompt',0,asset(1)],['prompt',1,asset(1)]]);
  d1.raw.exec('BEGIN');
  d1.raw.prepare('UPDATE content_recalled_question_drafts SET document=? WHERE question_id=?').run(JSON.stringify(doc(42,{questionImages:[asset(3)]})),id(42));
  assert.deepEqual(refs(), [['prompt',0,asset(3)]]);
  d1.raw.exec('ROLLBACK');
  assert.deepEqual(refs(), [['explanation',0,asset(2)],['prompt',0,asset(1)],['prompt',1,asset(1)]]);
  d1.raw.prepare('UPDATE content_recalled_question_drafts SET document=? WHERE question_id=?').run(JSON.stringify(doc(42,{questionImages:[asset(3)]})),id(42));
  assert.deepEqual(refs(), [['prompt',0,asset(3)]]);
  d1.raw.exec(readFileSync('cloudflare/d1-content/0024_recalled_draft_images.sql','utf8'));
  assert.deepEqual(refs(), [['prompt',0,asset(3)]]);
  d1.raw.prepare('DELETE FROM content_recalled_question_drafts WHERE question_id=?').run(id(42));
  assert.deepEqual(refs(), []);
  d1.raw.close();
});
