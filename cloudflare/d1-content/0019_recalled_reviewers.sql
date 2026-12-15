-- ADR-249: Founding Reviewers check recalled PYQs inside Medretica, blind to the key, before the owner releases.
-- Reviewers are ordinary signed-in accounts that the owner marks as reviewers; they never get Admin access.
-- Assignments, answers, verdicts and owner resolutions are append-only. Release stays the owner's (ADR-204).

-- Who may review. Mutable state (the owner turns a reviewer on or off); every change is also logged below.
CREATE TABLE IF NOT EXISTS recalled_reviewers (
  user_id TEXT PRIMARY KEY CHECK (length(user_id) BETWEEN 1 AND 200),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  level TEXT NOT NULL DEFAULT 'L1' CHECK (level IN ('L1','L2','L3','L4')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  registration_no TEXT CHECK (registration_no IS NULL OR length(registration_no) BETWEEN 1 AND 80),
  verified_at TEXT,
  agreed_at TEXT,
  consent_name INTEGER NOT NULL DEFAULT 0 CHECK (consent_name IN (0,1)),
  consent_certificate INTEGER NOT NULL DEFAULT 0 CHECK (consent_certificate IN (0,1)),
  added_by TEXT NOT NULL CHECK (length(added_by) BETWEEN 1 AND 200),
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

CREATE TABLE IF NOT EXISTS recalled_reviewer_events (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES recalled_reviewers (user_id),
  action TEXT NOT NULL CHECK (action IN ('added','activated','deactivated','updated','agreed')),
  detail TEXT CHECK (detail IS NULL OR (json_valid(detail) AND length(detail) <= 2000)),
  actor_id TEXT NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 200),
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;

-- One reviewer, one question version. A new version (owner edit) needs a new assignment.
CREATE TABLE IF NOT EXISTS recalled_review_assignments (
  id INTEGER PRIMARY KEY,
  question_version_id TEXT NOT NULL REFERENCES catalog_questions (question_version_id),
  reviewer_id TEXT NOT NULL REFERENCES recalled_reviewers (user_id),
  double_check INTEGER NOT NULL DEFAULT 0 CHECK (double_check IN (0,1)),
  assigned_by TEXT NOT NULL CHECK (length(assigned_by) BETWEEN 1 AND 200),
  assigned_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  UNIQUE (question_version_id, reviewer_id)
) STRICT;
CREATE INDEX IF NOT EXISTS recalled_review_assignments_reviewer ON recalled_review_assignments (reviewer_id, due_at);

-- The reviewer's blind answer, saved before the key is shown. One per assignment; never changed.
CREATE TABLE IF NOT EXISTS recalled_review_answers (
  assignment_id INTEGER PRIMARY KEY REFERENCES recalled_review_assignments (id),
  chosen_option_id TEXT NOT NULL CHECK (length(chosen_option_id) BETWEEN 1 AND 40),
  confidence INTEGER NOT NULL CHECK (confidence BETWEEN 1 AND 3),
  matched INTEGER NOT NULL CHECK (matched IN (0,1)),
  answered_at TEXT NOT NULL
) STRICT;

-- After a mismatch: the reviewer's verdict on the key. One per assignment; never changed.
CREATE TABLE IF NOT EXISTS recalled_review_verdicts (
  assignment_id INTEGER PRIMARY KEY REFERENCES recalled_review_answers (assignment_id),
  verdict TEXT NOT NULL CHECK (verdict IN ('reviewer_wrong','key_wrong','unsure')),
  source TEXT CHECK (source IS NULL OR length(trim(source)) BETWEEN 3 AND 300),
  comment TEXT CHECK (comment IS NULL OR length(comment) <= 1000),
  recorded_at TEXT NOT NULL,
  CHECK (verdict = 'reviewer_wrong' OR source IS NOT NULL)
) STRICT;

-- The owner's decision on a flagged version: keep the key (with a note). Editing the question instead makes a new version.
CREATE TABLE IF NOT EXISTS recalled_review_resolutions (
  id INTEGER PRIMARY KEY,
  question_version_id TEXT NOT NULL REFERENCES catalog_questions (question_version_id),
  action TEXT NOT NULL CHECK (action IN ('keep_key')),
  note TEXT NOT NULL CHECK (length(trim(note)) BETWEEN 3 AND 300),
  actor_id TEXT NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 200),
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS recalled_review_resolutions_version ON recalled_review_resolutions (question_version_id, id);

CREATE TRIGGER IF NOT EXISTS recalled_reviewer_events_no_update BEFORE UPDATE ON recalled_reviewer_events BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_reviewer_events_no_delete BEFORE DELETE ON recalled_reviewer_events BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_assignments_no_update BEFORE UPDATE ON recalled_review_assignments BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_assignments_no_delete BEFORE DELETE ON recalled_review_assignments BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_answers_no_update BEFORE UPDATE ON recalled_review_answers BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_answers_no_delete BEFORE DELETE ON recalled_review_answers BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_verdicts_no_update BEFORE UPDATE ON recalled_review_verdicts BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_verdicts_no_delete BEFORE DELETE ON recalled_review_verdicts BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_resolutions_no_update BEFORE UPDATE ON recalled_review_resolutions BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_resolutions_no_delete BEFORE DELETE ON recalled_review_resolutions BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
