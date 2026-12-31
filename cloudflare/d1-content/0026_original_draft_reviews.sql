-- Candidate additive original-draft ledger; no production application.
CREATE TABLE IF NOT EXISTS original_draft_review_assignments (
 id INTEGER PRIMARY KEY,
 import_id TEXT NOT NULL REFERENCES content_library_imports(import_id),
 import_digest TEXT NOT NULL CHECK(length(import_digest)=64),
 question_id TEXT NOT NULL,
 reviewer_id TEXT NOT NULL REFERENCES recalled_reviewers(user_id),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=200000),
 digest TEXT NOT NULL CHECK(length(digest)=64),
 assigned_by TEXT NOT NULL,
 assigned_at TEXT NOT NULL,
 due_at TEXT NOT NULL,
 UNIQUE(import_id,question_id,reviewer_id,import_digest,digest)
) STRICT;
CREATE INDEX IF NOT EXISTS original_draft_review_reviewer ON original_draft_review_assignments(reviewer_id,id);
CREATE INDEX IF NOT EXISTS original_draft_review_target ON original_draft_review_assignments(import_id,question_id,id);
CREATE TABLE IF NOT EXISTS original_draft_review_events (
 assignment_id INTEGER NOT NULL REFERENCES original_draft_review_assignments(id),
 kind TEXT NOT NULL CHECK(kind IN('answer','verdict','withdraw')),
 payload TEXT NOT NULL CHECK(json_valid(payload) AND json_type(payload)='object' AND length(payload)<=5000),
 actor TEXT NOT NULL,
 recorded_at TEXT NOT NULL,
 PRIMARY KEY(assignment_id,kind)
) STRICT;
CREATE TRIGGER IF NOT EXISTS original_draft_review_assignment_no_update BEFORE UPDATE ON original_draft_review_assignments BEGIN SELECT RAISE(ABORT,'original_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS original_draft_review_assignment_no_delete BEFORE DELETE ON original_draft_review_assignments BEGIN SELECT RAISE(ABORT,'original_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS original_draft_review_event_no_update BEFORE UPDATE ON original_draft_review_events BEGIN SELECT RAISE(ABORT,'original_review_append_only'); END;
CREATE TRIGGER IF NOT EXISTS original_draft_review_event_no_delete BEFORE DELETE ON original_draft_review_events BEGIN SELECT RAISE(ABORT,'original_review_append_only'); END;
