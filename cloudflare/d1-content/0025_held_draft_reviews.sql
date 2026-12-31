-- Private held draft review: deliberately independent of catalogue versions and learner evidence.
-- Additive only; no existing question, eligibility, reviewer or learner mutation.
CREATE INDEX IF NOT EXISTS content_recalled_question_drafts_subject_id
  ON content_recalled_question_drafts(subject, question_id);
CREATE TABLE IF NOT EXISTS recalled_held_review_assignments (
  id INTEGER PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES content_recalled_question_drafts(question_id),
  reviewer_id TEXT NOT NULL REFERENCES recalled_reviewers(user_id),
  snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=60000),
  media TEXT NOT NULL CHECK(json_valid(media) AND json_type(media)='array' AND length(media)<=24000),
  digest TEXT NOT NULL CHECK(length(digest)=64),
  assigned_by TEXT NOT NULL,
  assigned_at TEXT NOT NULL,
  due_at TEXT NOT NULL,
  UNIQUE(question_id, reviewer_id, digest)
) STRICT;
CREATE INDEX IF NOT EXISTS recalled_held_review_assignment_reviewer ON recalled_held_review_assignments(reviewer_id,id);
CREATE INDEX IF NOT EXISTS recalled_held_review_assignment_question ON recalled_held_review_assignments(question_id,id);
CREATE TABLE IF NOT EXISTS recalled_held_review_answers (
  assignment_id INTEGER PRIMARY KEY REFERENCES recalled_held_review_assignments(id),
  option_id TEXT,
  confidence INTEGER CHECK(confidence BETWEEN 1 AND 3),
  note TEXT CHECK(note IS NULL OR length(note)<=2000),
  answered_at TEXT NOT NULL,
  CHECK((option_id IS NULL AND confidence IS NULL AND note IS NOT NULL AND length(trim(note))>0) OR (option_id IS NOT NULL AND confidence IS NOT NULL))
) STRICT;
CREATE TABLE IF NOT EXISTS recalled_held_review_verdicts (
  assignment_id INTEGER PRIMARY KEY REFERENCES recalled_held_review_answers(assignment_id),
  verdict TEXT NOT NULL CHECK(verdict IN ('no_concern','concern','cannot_verify')),
  note TEXT NOT NULL CHECK(length(trim(note)) BETWEEN 1 AND 2000),
  evidence TEXT CHECK(evidence IS NULL OR length(trim(evidence)) BETWEEN 1 AND 500),
  recorded_at TEXT NOT NULL,
  CHECK(verdict<>'concern' OR evidence IS NOT NULL)
) STRICT;
CREATE TABLE IF NOT EXISTS recalled_held_review_withdrawals (
  assignment_id INTEGER PRIMARY KEY REFERENCES recalled_held_review_assignments(id),
  actor TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 400),
  recorded_at TEXT NOT NULL
) STRICT;
CREATE TRIGGER IF NOT EXISTS recalled_held_review_assignments_no_update BEFORE UPDATE ON recalled_held_review_assignments
BEGIN SELECT RAISE(ABORT, 'held_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_held_review_assignments_no_delete BEFORE DELETE ON recalled_held_review_assignments
BEGIN SELECT RAISE(ABORT, 'held_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_held_review_answers_no_update BEFORE UPDATE ON recalled_held_review_answers
BEGIN SELECT RAISE(ABORT, 'held_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_held_review_answers_no_delete BEFORE DELETE ON recalled_held_review_answers
BEGIN SELECT RAISE(ABORT, 'held_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_held_review_verdicts_no_update BEFORE UPDATE ON recalled_held_review_verdicts
BEGIN SELECT RAISE(ABORT, 'held_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_held_review_verdicts_no_delete BEFORE DELETE ON recalled_held_review_verdicts
BEGIN SELECT RAISE(ABORT, 'held_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_held_review_withdrawals_no_update BEFORE UPDATE ON recalled_held_review_withdrawals
BEGIN SELECT RAISE(ABORT, 'held_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_held_review_withdrawals_no_delete BEFORE DELETE ON recalled_held_review_withdrawals
BEGIN SELECT RAISE(ABORT, 'held_review_append_only'); END;
