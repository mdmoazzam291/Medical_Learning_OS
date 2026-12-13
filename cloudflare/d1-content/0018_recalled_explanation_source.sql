-- ADR-220: where a recalled question's explanation text came from, stored with each question version, and the
-- owner's per-version clearance mark. Written by this PR; applied by the owner only.
-- explanation_source NULL means unknown (every version promoted before this migration).
-- Clearance events are append-only; the latest action for a version wins. 'withdrawn' takes a mark back.
-- Written only from the signed-in Admin's own action; never by an agent or by AI.
ALTER TABLE catalog_question_teaching ADD COLUMN explanation_source TEXT
  CHECK (explanation_source IS NULL OR (json_valid(explanation_source) AND json_type(explanation_source) = 'object'
    AND json_extract(explanation_source, '$.kind') IN ('owner-written','ai-drafted','third-party','unknown')
    AND length(explanation_source) <= 1200));
CREATE TABLE IF NOT EXISTS content_recalled_explanation_clearance_events (
  id INTEGER PRIMARY KEY, -- rowid; rows are never deleted (trigger below), so ids only grow
  question_version_id TEXT NOT NULL REFERENCES catalog_questions (question_version_id),
  action TEXT NOT NULL CHECK (action IN ('explanation_rewritten','permission_recorded','withdrawn')),
  note TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 300),
  actor_id TEXT NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 200),
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS content_recalled_explanation_clearance_events_qv ON content_recalled_explanation_clearance_events (question_version_id, id);
CREATE TRIGGER IF NOT EXISTS content_recalled_explanation_clearance_events_no_update BEFORE UPDATE ON content_recalled_explanation_clearance_events BEGIN SELECT RAISE(ABORT, 'recalled_explanation_clearance_events_append_only'); END;
CREATE TRIGGER IF NOT EXISTS content_recalled_explanation_clearance_events_no_delete BEFORE DELETE ON content_recalled_explanation_clearance_events BEGIN SELECT RAISE(ABORT, 'recalled_explanation_clearance_events_append_only'); END;
