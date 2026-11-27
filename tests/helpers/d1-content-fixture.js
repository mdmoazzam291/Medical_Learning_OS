// Shared D1 fixture for review and publishing tests: the content-draft.json catalog
// loaded in copy order (tables, rows, guards), one Admin with all three grants, and
// a rights event for the source whose fingerprint matches the current source.
import { readFileSync } from 'node:fs';
import { createD1 } from './d1-sqlite.js';
import { catalogLoadStatements, runStatements } from '../../src/adapters/d1-catalog.js';
import { sourceFingerprint } from '../../src/domain/review-targets.js';

export const ADMIN = '11111111-1111-4111-8111-111111111111';
export const OTHER = '33333333-3333-4333-8333-333333333333';
export const QV = 'demo:concept-identity@1';

export function draftCatalog(status = 'in_review', authorId = 'fixture-author') {
  const c = JSON.parse(readFileSync('data/content-draft.json', 'utf8'));
  c.questions[0].status = status;
  c.questions[0].authorId = authorId;
  return c;
}

export async function insertRightsEvent(d1, source, id = '55555555-5555-4555-8555-555555555555', fingerprint) {
  const cols = JSON.parse(readFileSync('ops/d1-content/postgres-schema-snapshot.json', 'utf8')).tables.find((t) => t.t === 'source_rights_events').cols;
  const vals = { id, source_id: source.sourceId, source_fingerprint_sha256: fingerprint ?? await sourceFingerprint(source) };
  d1.raw.exec('PRAGMA ignore_check_constraints = ON; PRAGMA foreign_keys = OFF;');
  try {
    d1.raw.prepare(`INSERT INTO source_rights_events (${cols.map((c) => c.n).join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
      .run(...cols.map((c) => vals[c.n] ?? (/^(integer|bigint|smallint|boolean)$/.test(c.ty) ? 1 : (c.ty === 'jsonb' ? '{}' : 'x'))));
  } finally { d1.raw.exec('PRAGMA ignore_check_constraints = OFF; PRAGMA foreign_keys = ON;'); }
}

export async function contentFixture({ status = 'in_review', authorId, grants = ['medical', 'references', 'rights'], rightsEvent = true, body } = {}) {
  const d1 = createD1({ guards: false });
  const catalog = body ?? draftCatalog(status, authorId);
  await runStatements(d1, catalogLoadStatements(catalog, { version: 10, updatedAt: '2026-11-27T00:00:00.000Z' }));
  d1.applyGuards();
  d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(ADMIN);
  for (const k of grants) d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason) VALUES (?, ?, ?, 'test')").run(ADMIN, k, ADMIN);
  if (rightsEvent) await insertRightsEvent(d1, catalog.sources[0]);
  return d1;
}
