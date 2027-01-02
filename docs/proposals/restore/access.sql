-- Offline candidate. No existing row is changed.
CREATE TABLE private_review_access (
 id INTEGER PRIMARY KEY,
 lane TEXT NOT NULL CHECK(lane IN ('held','original')),
 assignment_id INTEGER NOT NULL CHECK(assignment_id>0),
 digest TEXT NOT NULL CHECK(length(digest)=64),
 action TEXT NOT NULL CHECK(action IN ('restore','close')),
 previous INTEGER NOT NULL CHECK(previous>=0),
 actor TEXT NOT NULL CHECK(length(trim(actor))>0),
 reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 400),
 recorded_at TEXT NOT NULL,
 UNIQUE(lane,assignment_id,previous)
) STRICT;
CREATE INDEX private_review_access_head ON private_review_access(lane,assignment_id,id);
CREATE TRIGGER access_append BEFORE INSERT ON private_review_access
WHEN NEW.previous<>coalesce((SELECT max(id) FROM private_review_access WHERE lane=NEW.lane AND assignment_id=NEW.assignment_id),0)
 OR NEW.action=coalesce((SELECT action FROM private_review_access WHERE id=NEW.previous),'close')
 OR (NEW.lane='held' AND NOT EXISTS(
   SELECT 1 FROM recalled_held_review_assignments a JOIN recalled_held_review_withdrawals w ON w.assignment_id=a.id
   WHERE a.id=NEW.assignment_id AND a.digest=NEW.digest AND (NEW.action='close' OR NOT EXISTS(SELECT 1 FROM recalled_held_review_answers WHERE assignment_id=a.id))))
 OR (NEW.lane='original' AND NOT EXISTS(
   SELECT 1 FROM original_draft_review_assignments a JOIN original_draft_review_events w ON w.assignment_id=a.id AND w.kind='withdraw'
   WHERE a.id=NEW.assignment_id AND a.digest=NEW.digest AND (NEW.action='close' OR NOT EXISTS(SELECT 1 FROM original_draft_review_events WHERE assignment_id=a.id AND kind IN ('answer','verdict')))))
BEGIN SELECT RAISE(ABORT,'access_conflict'); END;
CREATE TRIGGER access_no_update BEFORE UPDATE ON private_review_access BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER access_no_delete BEFORE DELETE ON private_review_access BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE VIEW effective_held_withdrawals AS SELECT w.* FROM recalled_held_review_withdrawals w
 WHERE (SELECT action FROM private_review_access WHERE lane='held' AND assignment_id=w.assignment_id ORDER BY id DESC LIMIT 1) IS NOT 'restore';
CREATE VIEW effective_original_events AS SELECT e.* FROM original_draft_review_events e
 WHERE kind<>'withdraw' OR (SELECT action FROM private_review_access WHERE lane='original' AND assignment_id=e.assignment_id ORDER BY id DESC LIMIT 1) IS NOT 'restore';
