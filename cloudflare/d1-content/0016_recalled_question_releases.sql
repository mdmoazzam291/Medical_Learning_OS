-- ADR-204: the owner's release of a recalled question version to all learners, and its undo. Append-only.
-- A release needs the owner's latest check on that exact version (ADR-203); undo is allowed for 10 minutes.
-- Written only from the signed-in Admin's own action; never by an agent or by AI.
CREATE TABLE IF NOT EXISTS content_recalled_question_release_events (
  id INTEGER PRIMARY KEY, -- rowid; rows are never deleted (trigger below), so ids only grow
  question_version_id TEXT NOT NULL REFERENCES catalog_questions (question_version_id),
  action TEXT NOT NULL CHECK (action IN ('released','undone')),
  actor_id TEXT NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 200),
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS content_recalled_question_release_events_version ON content_recalled_question_release_events (question_version_id, id);
CREATE TRIGGER IF NOT EXISTS content_recalled_question_release_events_no_update BEFORE UPDATE ON content_recalled_question_release_events BEGIN SELECT RAISE(ABORT, 'recalled_release_events_append_only'); END;
CREATE TRIGGER IF NOT EXISTS content_recalled_question_release_events_no_delete BEFORE DELETE ON content_recalled_question_release_events BEGIN SELECT RAISE(ABORT, 'recalled_release_events_append_only'); END;
