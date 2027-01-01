-- PROPOSED ONLY. Private media comparison candidates and review applicability evidence.
-- No activation, catalogue changes, previous review updates, or learner permission.
CREATE TABLE IF NOT EXISTS content_private_media_candidates (
  seq INTEGER PRIMARY KEY,
  candidate_id TEXT NOT NULL UNIQUE CHECK(length(candidate_id)=64 AND candidate_id NOT GLOB '*[^0-9a-f]*'),
  lane TEXT NOT NULL CHECK(lane IN('held','preview')),
  question_id TEXT NOT NULL,
  version_ref TEXT NOT NULL,
  base_pin TEXT NOT NULL CHECK(length(base_pin)=64),
  role TEXT NOT NULL CHECK(role IN('prompt','explanation')),
  position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 5),
  previous_candidate_id TEXT REFERENCES content_private_media_candidates(candidate_id),
  old_sha256 TEXT NOT NULL CHECK(length(old_sha256)=64 AND old_sha256 NOT GLOB '*[^0-9a-f]*'),
  new_sha256 TEXT NOT NULL CHECK(length(new_sha256)=64 AND new_sha256 NOT GLOB '*[^0-9a-f]*' AND new_sha256<>old_sha256),
  old_mime TEXT NOT NULL CHECK(old_mime IN('image/png','image/jpeg','image/webp','image/gif')),
  new_mime TEXT NOT NULL CHECK(new_mime IN('image/png','image/jpeg','image/webp','image/gif')),
  old_size INTEGER NOT NULL CHECK(old_size BETWEEN 1 AND 5242880),
  new_size INTEGER NOT NULL CHECK(new_size BETWEEN 1 AND 5242880),
  old_authority_ref TEXT NOT NULL CHECK(length(trim(old_authority_ref)) BETWEEN 1 AND 240),
  new_authority_ref TEXT NOT NULL CHECK(length(trim(new_authority_ref)) BETWEEN 1 AND 240),
  actor TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  request_digest TEXT NOT NULL CHECK(length(request_digest)=64),
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS private_media_candidate_scope ON content_private_media_candidates(lane,question_id,version_ref,role,position,seq);
CREATE TRIGGER IF NOT EXISTS private_media_candidate_chain BEFORE INSERT ON content_private_media_candidates
WHEN NEW.previous_candidate_id IS NOT (SELECT p.candidate_id FROM content_private_media_candidates p
  WHERE p.lane=NEW.lane AND p.question_id=NEW.question_id AND p.version_ref=NEW.version_ref AND p.role=NEW.role AND p.position=NEW.position ORDER BY p.seq DESC LIMIT 1)
BEGIN SELECT RAISE(ABORT,'private_media_candidate_conflict'); END;
CREATE TRIGGER IF NOT EXISTS private_media_candidate_immutable_update BEFORE UPDATE ON content_private_media_candidates BEGIN SELECT RAISE(ABORT,'private_media_candidate_immutable'); END;
CREATE TRIGGER IF NOT EXISTS private_media_candidate_immutable_delete BEFORE DELETE ON content_private_media_candidates BEGIN SELECT RAISE(ABORT,'private_media_candidate_immutable'); END;

CREATE TABLE IF NOT EXISTS content_private_media_events (
  id INTEGER PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES content_private_media_candidates(candidate_id),
  previous_event_id INTEGER NOT NULL CHECK(previous_event_id>=0),
  kind TEXT NOT NULL CHECK(kind IN('equivalent','material','uncertain','owner_check','revoke')),
  payload TEXT NOT NULL CHECK(json_valid(payload) AND length(payload)<=4000),
  actor TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  request_digest TEXT NOT NULL CHECK(length(request_digest)=64),
  recorded_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS private_media_event_candidate ON content_private_media_events(candidate_id,id);
CREATE TRIGGER IF NOT EXISTS private_media_event_chain BEFORE INSERT ON content_private_media_events
WHEN NEW.previous_event_id<>coalesce((SELECT max(e.id) FROM content_private_media_events e WHERE e.candidate_id=NEW.candidate_id),0)
 OR NOT EXISTS(SELECT 1 FROM content_private_media_candidates c WHERE c.candidate_id=NEW.candidate_id AND NOT EXISTS(
   SELECT 1 FROM content_private_media_candidates n WHERE n.lane=c.lane AND n.question_id=c.question_id AND n.version_ref=c.version_ref AND n.role=c.role AND n.position=c.position AND n.seq>c.seq))
 OR EXISTS(SELECT 1 FROM content_private_media_events e WHERE e.candidate_id=NEW.candidate_id AND e.kind='revoke')
 OR (NEW.kind='equivalent' AND NEW.previous_event_id<>0)
 OR (NEW.kind='owner_check' AND NOT EXISTS(SELECT 1 FROM content_private_media_events e WHERE e.id=NEW.previous_event_id AND e.candidate_id=NEW.candidate_id AND e.kind='equivalent'))
BEGIN SELECT RAISE(ABORT,'private_media_event_conflict'); END;
CREATE TRIGGER IF NOT EXISTS private_media_event_immutable_update BEFORE UPDATE ON content_private_media_events BEGIN SELECT RAISE(ABORT,'private_media_event_immutable'); END;
CREATE TRIGGER IF NOT EXISTS private_media_event_immutable_delete BEFORE DELETE ON content_private_media_events BEGIN SELECT RAISE(ABORT,'private_media_event_immutable'); END;
