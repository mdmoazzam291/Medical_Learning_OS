-- ADR-252: Founding Reviewer features that need storage (follows ADR-249 and ADR-251). Append-only, like 0019.

-- A reviewer may be away until a date; nothing new is assigned to them meanwhile. Set by the reviewer or the owner.
ALTER TABLE recalled_reviewers ADD COLUMN away_until TEXT;

-- Changes to an assignment after it was made. cant_judge: the reviewer sends the question back without answering
-- (outside their knowledge). withdrawn: the owner takes it back (also used when reassigning to someone else).
-- extended: the owner moves the due date (due_at holds the new one).
CREATE TABLE IF NOT EXISTS recalled_review_assignment_events (
  id INTEGER PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES recalled_review_assignments (id),
  action TEXT NOT NULL CHECK (action IN ('cant_judge','withdrawn','extended')),
  due_at TEXT CHECK ((action = 'extended') = (due_at IS NOT NULL)),
  note TEXT CHECK (note IS NULL OR length(trim(note)) BETWEEN 1 AND 300),
  actor_id TEXT NOT NULL CHECK (length(actor_id) BETWEEN 1 AND 200),
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS recalled_review_assignment_events_assignment ON recalled_review_assignment_events (assignment_id, id);

-- When a question was first shown to its reviewer, so the owner can see answers given very fast.
CREATE TABLE IF NOT EXISTS recalled_review_views (
  assignment_id INTEGER PRIMARY KEY REFERENCES recalled_review_assignments (id),
  first_shown_at TEXT NOT NULL
) STRICT;

-- The source of a verdict in parts (the verdict keeps the joined text). One per verdict; never changed.
CREATE TABLE IF NOT EXISTS recalled_review_verdict_sources (
  assignment_id INTEGER PRIMARY KEY REFERENCES recalled_review_verdicts (assignment_id),
  work TEXT NOT NULL CHECK (length(trim(work)) BETWEEN 2 AND 160),
  edition TEXT CHECK (edition IS NULL OR length(trim(edition)) BETWEEN 1 AND 60),
  locator TEXT CHECK (locator IS NULL OR length(trim(locator)) BETWEEN 1 AND 80)
) STRICT;

-- The reviewer's one-tap rating of the explanation after answering. One per assignment; never changed.
CREATE TABLE IF NOT EXISTS recalled_review_explanation_ratings (
  assignment_id INTEGER PRIMARY KEY REFERENCES recalled_review_answers (assignment_id),
  rating TEXT NOT NULL CHECK (rating IN ('clear','unclear')),
  recorded_at TEXT NOT NULL
) STRICT;

CREATE TRIGGER IF NOT EXISTS recalled_review_assignment_events_no_update BEFORE UPDATE ON recalled_review_assignment_events BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_assignment_events_no_delete BEFORE DELETE ON recalled_review_assignment_events BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_views_no_update BEFORE UPDATE ON recalled_review_views BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_views_no_delete BEFORE DELETE ON recalled_review_views BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_verdict_sources_no_update BEFORE UPDATE ON recalled_review_verdict_sources BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_verdict_sources_no_delete BEFORE DELETE ON recalled_review_verdict_sources BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_explanation_ratings_no_update BEFORE UPDATE ON recalled_review_explanation_ratings BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_review_explanation_ratings_no_delete BEFORE DELETE ON recalled_review_explanation_ratings BEGIN SELECT RAISE(ABORT, 'recalled_review_append_only'); END;
