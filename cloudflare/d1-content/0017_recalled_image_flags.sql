-- ADR-206: the owner's "image needs replacing" flag on a recalled-question image (e.g. third-party artwork or a
-- watermark), and its clearing or replacement. Append-only. A flagged image blocks release of every question
-- version that shows it; replacing the file (owner upload) records 'replaced' and lifts the flag.
-- Written only from the signed-in Admin's own action; never by an agent or by AI.
CREATE TABLE IF NOT EXISTS content_recalled_image_flag_events (
  id INTEGER PRIMARY KEY, -- rowid; rows are never deleted (trigger below), so ids only grow
  asset_path TEXT NOT NULL REFERENCES content_recalled_question_images (asset_path),
  action TEXT NOT NULL CHECK (action IN ('flagged','cleared','replaced')),
  note TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 300),
  previous_sha256 TEXT CHECK (previous_sha256 IS NULL OR length(previous_sha256) = 64),
  actor_id TEXT NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 200),
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS content_recalled_image_flag_events_path ON content_recalled_image_flag_events (asset_path, id);
CREATE TRIGGER IF NOT EXISTS content_recalled_image_flag_events_no_update BEFORE UPDATE ON content_recalled_image_flag_events BEGIN SELECT RAISE(ABORT, 'recalled_image_flag_events_append_only'); END;
CREATE TRIGGER IF NOT EXISTS content_recalled_image_flag_events_no_delete BEFORE DELETE ON content_recalled_image_flag_events BEGIN SELECT RAISE(ABORT, 'recalled_image_flag_events_append_only'); END;
