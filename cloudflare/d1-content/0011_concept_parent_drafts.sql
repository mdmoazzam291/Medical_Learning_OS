-- ADR-197: AI-draft single-parent links between accepted concept identities (one optional parent per
-- concept, ADR-144), uploaded by the Admin. Kept in D1, not the repository (ADR-192). Drafts only.
CREATE TABLE IF NOT EXISTS content_concept_parent_drafts (
  concept_id TEXT NOT NULL PRIMARY KEY,
  parent_concept_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 120),
  staged_by TEXT NOT NULL,
  staged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (concept_id <> parent_concept_id)
) STRICT;
CREATE INDEX IF NOT EXISTS content_concept_parent_drafts_parent ON content_concept_parent_drafts (parent_concept_id);
