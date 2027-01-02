-- Offline draft only. Depends on 0027. No backfill or publication trigger.
CREATE TABLE private_owner_decisions (
 id INTEGER PRIMARY KEY,
 lane TEXT NOT NULL CHECK(lane IN ('held','original')),
 question_id TEXT NOT NULL CHECK(length(trim(question_id)) BETWEEN 1 AND 160),
 source_ref TEXT NOT NULL CHECK(length(trim(source_ref)) BETWEEN 1 AND 160),
 source_digest TEXT NOT NULL CHECK(length(source_digest)=64 AND source_digest NOT GLOB '*[^a-f0-9]*'),
 revision INTEGER NOT NULL CHECK(revision>0),
 digest TEXT NOT NULL CHECK(length(digest)=64 AND digest NOT GLOB '*[^a-f0-9]*'),
 actor TEXT NOT NULL CHECK(length(trim(actor))>0),
 authority TEXT NOT NULL CHECK(authority='owner'),
 scope TEXT NOT NULL CHECK(scope='private_text_only'),
 recorded_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 operation_id TEXT NOT NULL UNIQUE CHECK(length(trim(operation_id)) BETWEEN 1 AND 128),
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^a-f0-9]*'),
 previous INTEGER NOT NULL CHECK(previous>=0),
 event TEXT NOT NULL CHECK(event IN ('inspect','correct','withdraw')),
 category TEXT NOT NULL DEFAULT '',
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=1200),
 CHECK(lane!='held' OR (source_ref=question_id AND (revision>1 OR digest=source_digest))),
 CHECK((event='correct' AND category IN ('key','explanation','stimulus','evidence','wording') AND length(trim(reason))>0)
   OR (event='inspect' AND category='' AND reason='')
   OR (event='withdraw' AND category='' AND previous>0 AND length(trim(reason))>0)),
 UNIQUE(lane,question_id,source_ref,source_digest,revision,digest,previous)
) STRICT, WITHOUT ROWID;
CREATE INDEX decision_head ON private_owner_decisions(lane,question_id,source_ref,source_digest,revision,digest,id);
CREATE TRIGGER decision_append BEFORE INSERT ON private_owner_decisions
WHEN NEW.id<>(SELECT coalesce(max(id),0)+1 FROM private_owner_decisions) OR EXISTS(SELECT 1 FROM private_owner_decisions WHERE id=NEW.id OR operation_id=NEW.operation_id)
 OR NEW.previous<>coalesce((SELECT max(id) FROM private_owner_decisions
   WHERE lane=NEW.lane AND question_id=NEW.question_id AND source_ref=NEW.source_ref
   AND source_digest=NEW.source_digest AND revision=NEW.revision AND digest=NEW.digest),0)
 OR (NEW.event='withdraw' AND EXISTS(SELECT 1 FROM private_owner_decisions WHERE id=NEW.previous AND event='withdraw'))
 OR NEW.revision<>coalesce((SELECT max(version) FROM content_private_question_revisions WHERE lane=NEW.lane AND question_id=NEW.question_id),1)
 OR (NEW.revision>1 AND NOT EXISTS(SELECT 1 FROM content_private_question_revisions
   WHERE lane=NEW.lane AND question_id=NEW.question_id AND source_ref=NEW.source_ref
   AND source_digest=NEW.source_digest AND version=NEW.revision AND digest=NEW.digest))
BEGIN SELECT RAISE(ABORT,'decision_conflict'); END;
CREATE TRIGGER decision_immutable BEFORE UPDATE ON private_owner_decisions BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER decision_retain BEFORE DELETE ON private_owner_decisions BEGIN SELECT RAISE(ABORT,'immutable'); END;
