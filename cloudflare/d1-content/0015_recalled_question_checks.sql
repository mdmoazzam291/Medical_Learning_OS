-- ADR-203: the owner's "I've checked this" mark on one recalled question version. Append-only events: the
-- current state is the latest event for the version. Recorded only from the signed-in Admin's own action;
-- never written by an agent or by AI. A new version (ADR-202 edit) starts unchecked. Publishes nothing.
CREATE TABLE IF NOT EXISTS content_recalled_question_check_events (
  id INTEGER PRIMARY KEY, -- rowid; rows are never deleted (trigger below), so ids only grow
  question_version_id TEXT NOT NULL REFERENCES catalog_questions (question_version_id),
  action TEXT NOT NULL CHECK (action IN ('checked','unchecked')),
  actor_id TEXT NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 200),
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS content_recalled_question_check_events_version ON content_recalled_question_check_events (question_version_id, id);
CREATE TRIGGER IF NOT EXISTS content_recalled_question_check_events_no_update BEFORE UPDATE ON content_recalled_question_check_events BEGIN SELECT RAISE(ABORT, 'recalled_check_events_append_only'); END;
CREATE TRIGGER IF NOT EXISTS content_recalled_question_check_events_no_delete BEFORE DELETE ON content_recalled_question_check_events BEGIN SELECT RAISE(ABORT, 'recalled_check_events_append_only'); END;
