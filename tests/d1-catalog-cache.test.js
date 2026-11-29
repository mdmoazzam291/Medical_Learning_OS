// ADR-185: the in-memory catalog follows every change through the generation counter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1-sqlite.js';
import { draftCatalog } from './helpers/d1-content-fixture.js';
import { catalogLoadStatements, runStatements, readCatalog } from '../src/adapters/d1-catalog.js';

test('cached catalog is reused until a catalog or review row changes', async () => {
  const d1 = createD1({ guards: false });
  await runStatements(d1, catalogLoadStatements(draftCatalog('in_review'), { version: 2, updatedAt: '2026-11-27T00:00:00.000Z' }));
  d1.applyGuards();
  let reads = 0; const prepare = d1.prepare.bind(d1);
  d1.prepare = (sql) => { if (/FROM catalog_questions/.test(sql)) reads += 1; return prepare(sql); };
  const a = await readCatalog(d1); const b = await readCatalog(d1);
  assert.equal(reads, 1); assert.deepEqual(a, b);
  a.body.questions[0].stem = 'mutated'; // callers cannot change the cached copy
  assert.notEqual((await readCatalog(d1)).body.questions[0].stem, 'mutated');
  d1.raw.prepare("UPDATE catalog_meta SET updated_at = '2026-11-29T00:00:00.000Z' WHERE id = 1").run();
  assert.equal((await readCatalog(d1)).updatedAt, '2026-11-29T00:00:00.000Z');
  assert.equal(reads, 2);
});
