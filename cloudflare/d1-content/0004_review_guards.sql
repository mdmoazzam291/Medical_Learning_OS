-- Review guards that need the catalog rows (step 20, ADR-161/163). Hand-written.

-- Only what Postgres enforced on every insert path (its content_review_current_status_guard
-- trigger): the question exists in the catalog and is in review. Self-review and an earlier
-- rejection were checked only inside record_content_review / record_neural_note_review; the bulk
-- library publish inserts note reviews directly (author = reviewer), so those checks stay in
-- the Worker functions, re-checked inside their own batch by an assertion.
CREATE TRIGGER content_review_question_guard BEFORE INSERT ON content_review_events
WHEN NEW.target_type = 'question_version'
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM catalog_questions WHERE question_version_id = NEW.question_version_id)
      THEN RAISE(ABORT, 'unknown_question_version')
    WHEN (SELECT status FROM catalog_questions WHERE question_version_id = NEW.question_version_id) IS NOT 'in_review'
      THEN RAISE(ABORT, 'question_not_in_review')
  END;
END;

-- Batch assertions (ADR-162). D1 has no row locks, so a write batch starts with
-- INSERT INTO mlos_batch_assertions (code, ok) SELECT '<code>', (<condition>);
-- a true condition stores nothing (IGNORE); a false one aborts the whole batch.
-- The Worker then re-runs its checks to report the precise reason.
CREATE TABLE mlos_batch_assertions (code TEXT NOT NULL, ok INTEGER) STRICT;
CREATE TRIGGER mlos_batch_assertion_pass BEFORE INSERT ON mlos_batch_assertions WHEN NEW.ok = 1
BEGIN SELECT RAISE(IGNORE); END;
CREATE TRIGGER mlos_batch_assertion_fail BEFORE INSERT ON mlos_batch_assertions WHEN NEW.ok IS NOT 1
BEGIN SELECT RAISE(ABORT, 'batch_assertion_failed'); END;
