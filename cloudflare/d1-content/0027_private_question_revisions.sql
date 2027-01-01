-- PROPOSED ONLY: additive private revisions over frozen original imports and held recalled sources.
-- No hosted migration or learner release authorized.
CREATE TABLE IF NOT EXISTS content_private_question_revisions (
 lane TEXT NOT NULL CHECK(lane IN('held','original')),
 question_id TEXT NOT NULL,
 source_ref TEXT NOT NULL,
 source_digest TEXT NOT NULL CHECK(length(source_digest)=64),
 version INTEGER NOT NULL CHECK(version>=2),
 parent_digest TEXT NOT NULL CHECK(length(parent_digest)=64),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=200000),
 digest TEXT NOT NULL CHECK(length(digest)=64),
 request_id TEXT NOT NULL UNIQUE,
 request_json TEXT NOT NULL CHECK(json_valid(request_json)),
 actor TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL,
 show_name INTEGER NOT NULL DEFAULT 1 CHECK(show_name IN(0,1)),
 PRIMARY KEY(lane,question_id,version),
 UNIQUE(lane,question_id,digest)
) STRICT;
ALTER TABLE recalled_held_review_assignments ADD COLUMN revision_digest TEXT CHECK(revision_digest IS NULL OR length(revision_digest)=64);
CREATE TABLE IF NOT EXISTS content_question_credit_visibility_events (
 id INTEGER PRIMARY KEY,
 lane TEXT NOT NULL CHECK(lane IN('held','original','preview')),
 question_id TEXT NOT NULL,
 version_ref TEXT NOT NULL,
 show_name INTEGER NOT NULL CHECK(show_name IN(0,1)),
 actor TEXT NOT NULL,
 request_id TEXT NOT NULL UNIQUE,
 request_digest TEXT CHECK(request_digest IS NULL OR length(request_digest)=64),
 recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS content_question_credit_target ON content_question_credit_visibility_events(lane,question_id,version_ref,id);
CREATE TRIGGER IF NOT EXISTS content_private_revision_chain BEFORE INSERT ON content_private_question_revisions
WHEN NEW.version<>coalesce((SELECT max(version)+1 FROM content_private_question_revisions WHERE lane=NEW.lane AND question_id=NEW.question_id),2)
 OR (NEW.version>2 AND NOT EXISTS(SELECT 1 FROM content_private_question_revisions WHERE lane=NEW.lane AND question_id=NEW.question_id AND version=NEW.version-1 AND digest=NEW.parent_digest AND source_ref=NEW.source_ref AND source_digest=NEW.source_digest))
BEGIN SELECT RAISE(ABORT,'private_revision_conflict'); END;
CREATE TRIGGER IF NOT EXISTS content_private_revision_no_update BEFORE UPDATE ON content_private_question_revisions BEGIN SELECT RAISE(ABORT,'private_revision_immutable'); END;
CREATE TRIGGER IF NOT EXISTS content_private_revision_no_delete BEFORE DELETE ON content_private_question_revisions BEGIN SELECT RAISE(ABORT,'private_revision_immutable'); END;
CREATE TRIGGER IF NOT EXISTS content_credit_no_update BEFORE UPDATE ON content_question_credit_visibility_events BEGIN SELECT RAISE(ABORT,'credit_event_immutable'); END;
CREATE TRIGGER IF NOT EXISTS content_credit_no_delete BEFORE DELETE ON content_question_credit_visibility_events BEGIN SELECT RAISE(ABORT,'credit_event_immutable'); END;
-- Even an older writer cannot assign or save a verdict for a superseded private snapshot.
CREATE TRIGGER IF NOT EXISTS private_revision_held_assign_guard BEFORE INSERT ON recalled_held_review_assignments
WHEN EXISTS(SELECT 1 FROM content_private_question_revisions r WHERE r.lane='held' AND r.question_id=NEW.question_id AND r.version=(SELECT max(version) FROM content_private_question_revisions WHERE lane=r.lane AND question_id=r.question_id) AND (r.snapshot<>NEW.snapshot OR r.digest IS NOT NEW.revision_digest))
BEGIN SELECT RAISE(ABORT,'private_revision_stale'); END;
CREATE TRIGGER IF NOT EXISTS private_revision_held_answer_guard BEFORE INSERT ON recalled_held_review_answers
WHEN EXISTS(SELECT 1 FROM recalled_held_review_assignments a JOIN content_private_question_revisions r ON r.lane='held' AND r.question_id=a.question_id WHERE a.id=NEW.assignment_id AND r.version=(SELECT max(version) FROM content_private_question_revisions WHERE lane=r.lane AND question_id=r.question_id) AND (r.snapshot<>a.snapshot OR r.digest IS NOT a.revision_digest))
BEGIN SELECT RAISE(ABORT,'private_revision_stale'); END;
CREATE TRIGGER IF NOT EXISTS private_revision_held_verdict_guard BEFORE INSERT ON recalled_held_review_verdicts
WHEN EXISTS(SELECT 1 FROM recalled_held_review_assignments a JOIN content_private_question_revisions r ON r.lane='held' AND r.question_id=a.question_id WHERE a.id=NEW.assignment_id AND r.version=(SELECT max(version) FROM content_private_question_revisions WHERE lane=r.lane AND question_id=r.question_id) AND (r.snapshot<>a.snapshot OR r.digest IS NOT a.revision_digest))
BEGIN SELECT RAISE(ABORT,'private_revision_stale'); END;
CREATE TRIGGER IF NOT EXISTS private_revision_original_assign_guard BEFORE INSERT ON original_draft_review_assignments
WHEN EXISTS(SELECT 1 FROM content_private_question_revisions r WHERE r.lane='original' AND r.question_id=NEW.question_id AND r.version=(SELECT max(version) FROM content_private_question_revisions WHERE lane=r.lane AND question_id=r.question_id) AND (r.snapshot<>NEW.snapshot OR r.digest<>NEW.digest OR r.source_ref<>NEW.import_id))
BEGIN SELECT RAISE(ABORT,'private_revision_stale'); END;
CREATE TRIGGER IF NOT EXISTS private_revision_original_event_guard BEFORE INSERT ON original_draft_review_events
WHEN NEW.kind IN('answer','verdict') AND EXISTS(SELECT 1 FROM original_draft_review_assignments a JOIN content_private_question_revisions r ON r.lane='original' AND r.question_id=a.question_id WHERE a.id=NEW.assignment_id AND r.version=(SELECT max(version) FROM content_private_question_revisions WHERE lane=r.lane AND question_id=r.question_id) AND (r.snapshot<>a.snapshot OR r.digest<>a.digest))
BEGIN SELECT RAISE(ABORT,'private_revision_stale'); END;
-- Revised private content cannot silently enter the old publication/import pathways.
CREATE TRIGGER IF NOT EXISTS private_revision_import_release_hold BEFORE UPDATE OF status ON content_library_imports
WHEN NEW.status='published' AND EXISTS(SELECT 1 FROM content_private_question_revisions WHERE lane='original' AND source_ref=OLD.import_id)
BEGIN SELECT RAISE(ABORT,'private_revision_release_held'); END;
CREATE TRIGGER IF NOT EXISTS private_revision_catalog_hold BEFORE INSERT ON catalog_questions
WHEN EXISTS(SELECT 1 FROM content_private_question_revisions WHERE question_id=NEW.question_id)
BEGIN SELECT RAISE(ABORT,'private_revision_release_held'); END;
CREATE TRIGGER IF NOT EXISTS private_revision_held_base_guard BEFORE UPDATE ON content_recalled_question_drafts
WHEN (NEW.document<>OLD.document OR NEW.practice_eligible<>0) AND EXISTS(SELECT 1 FROM content_private_question_revisions WHERE lane='held' AND question_id=OLD.question_id)
BEGIN SELECT RAISE(ABORT,'private_revision_source_held'); END;
