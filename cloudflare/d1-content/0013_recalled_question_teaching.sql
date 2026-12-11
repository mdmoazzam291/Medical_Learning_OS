-- ADR-200: teaching fields for recalled questions promoted into the learner catalogue as admin_preview.
-- One row per question version. Shown to the learner only after an answer. `method` records how the fields
-- were made (ai_draft); learners never see it. recalled_in keeps every recalled exam and year from the upload.
CREATE TABLE IF NOT EXISTS catalog_question_teaching (
  question_version_id TEXT NOT NULL PRIMARY KEY REFERENCES catalog_questions (question_version_id),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 160 AND label GLOB 'Recalled*'),
  recalled_in TEXT NOT NULL CHECK (json_valid(recalled_in) AND json_type(recalled_in) = 'array' AND json_array_length(recalled_in) >= 1),
  key_status TEXT NOT NULL CHECK (key_status IN ('recalled_unverified','ai_check_agrees')),
  key_point TEXT CHECK (key_point IS NULL OR length(key_point) <= 300),
  why_correct TEXT CHECK (why_correct IS NULL OR length(why_correct) <= 500),
  distractors TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(distractors) AND json_type(distractors) = 'array'),
  task_type TEXT CHECK (task_type IS NULL OR task_type IN ('recall','mechanism','application','image_interpretation','calculation','management_next_step')),
  method TEXT CHECK (method IS NULL OR method = 'ai_draft'),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
