-- ADR-195: AI-draft prerequisite links between accepted concept identities, uploaded by the Admin.
-- Kept in D1, not the repository (ADR-192). Drafts only: no clinical approval, no learner activation.
CREATE TABLE IF NOT EXISTS content_concept_prerequisite_drafts (
  prerequisite_concept_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  strength TEXT NOT NULL CHECK (strength IN ('essential', 'helpful')),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 400),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 120),
  staged_by TEXT NOT NULL,
  staged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (prerequisite_concept_id, concept_id),
  CHECK (prerequisite_concept_id <> concept_id)
) STRICT;
CREATE INDEX IF NOT EXISTS content_concept_prerequisite_drafts_concept ON content_concept_prerequisite_drafts (concept_id);
