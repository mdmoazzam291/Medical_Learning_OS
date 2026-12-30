// Local stand-in for a Cloudflare D1 binding, backed by node:sqlite, for tests only.
// Implements the subset the content Worker uses: prepare().bind().first()/all()/run()
// and batch() (all-or-nothing, like D1).
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const sizeOf = (db) => db.prepare('PRAGMA page_count').get().page_count * db.prepare('PRAGMA page_size').get().page_size;

// Copy order (step 2): tables first, then the copied rows, then the guards,
// so historical rows are not re-judged as new writes.
export const D1_TABLE_FILES = ['cloudflare/d1-content/0001_content_schema.sql', 'cloudflare/d1-content/0003_catalog.sql', 'cloudflare/d1-content/0005_views.sql'];
export const D1_GUARD_FILES = ['cloudflare/d1-content/0002_content_guards.sql', 'cloudflare/d1-content/0004_review_guards.sql', 'cloudflare/d1-content/0006_catalog_generation.sql', 'cloudflare/d1-content/0007_alert_delivery_retention.sql', 'cloudflare/d1-content/0008_help_ask_counters.sql', 'cloudflare/d1-content/0009_staged_concept_batches.sql', 'cloudflare/d1-content/0010_concept_prerequisite_drafts.sql', 'cloudflare/d1-content/0011_concept_parent_drafts.sql', 'cloudflare/d1-content/0012_recalled_question_drafts.sql', 'cloudflare/d1-content/0013_recalled_question_teaching.sql', 'cloudflare/d1-content/0014_recalled_question_images.sql', 'cloudflare/d1-content/0015_recalled_question_checks.sql', 'cloudflare/d1-content/0016_recalled_question_releases.sql', 'cloudflare/d1-content/0017_recalled_image_flags.sql', 'cloudflare/d1-content/0018_recalled_explanation_source.sql', 'cloudflare/d1-content/0019_recalled_reviewers.sql', 'cloudflare/d1-content/0020_recalled_review_more.sql', 'cloudflare/d1-content/0021_explanation_unclear_reason.sql', 'cloudflare/d1-content/0022_recalled_reviewer_invites.sql', 'cloudflare/d1-content/0024_recalled_draft_images.sql'];
export const D1_SCHEMA_FILES = [...D1_TABLE_FILES, ...D1_GUARD_FILES];

class Statement {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...params) { return new Statement(this.db, this.sql, params); }
  async first() { return this.db.prepare(this.sql).get(...this.params) ?? null; }
  // Like D1, results carry meta.size_after: the database size in bytes after the query.
  async all() { const results = this.db.prepare(this.sql).all(...this.params); return { results, success: true, meta: { size_after: sizeOf(this.db) } }; }
  async run() { const r = this.db.prepare(this.sql).run(...this.params); return { success: true, meta: { changes: Number(r.changes) } }; }
  runSync() { return this.db.prepare(this.sql).run(...this.params); }
}

export function createD1({ root = process.cwd(), guards = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const f of guards ? D1_SCHEMA_FILES : D1_TABLE_FILES) db.exec(readFileSync(`${root}/${f}`, 'utf8'));
  return {
    raw: db,
    applyGuards() { for (const f of D1_GUARD_FILES) db.exec(readFileSync(`${root}/${f}`, 'utf8')); },
    prepare(sql) { return new Statement(db, sql); },
    async batch(statements) {
      db.exec('SAVEPOINT d1_batch');
      try {
        const out = statements.map((s) => { const r = s.runSync(); return { success: true, meta: { changes: Number(r.changes) } }; });
        db.exec('RELEASE d1_batch');
        return out;
      } catch (error) {
        db.exec('ROLLBACK TO d1_batch');
        db.exec('RELEASE d1_batch');
        throw error;
      }
    },
  };
}
