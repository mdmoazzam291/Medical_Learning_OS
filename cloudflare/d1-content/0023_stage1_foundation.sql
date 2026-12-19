-- Stage B local draft. No application wiring or data changes; apply through a migration transaction only.

CREATE TABLE s1_reference (
 id TEXT PRIMARY KEY NOT NULL CHECK (length(id) BETWEEN 1 AND 160 AND trim(id)=id),
 edition TEXT NOT NULL CHECK(length(trim(edition))>0),
 locator TEXT NOT NULL CHECK(length(trim(locator))>0),
 printed_code TEXT NOT NULL CHECK(length(trim(printed_code))>0),
 subject_id TEXT NOT NULL CHECK(subject_id IN ('anatomy','physiology','biochemistry','pathology','pharmacology','microbiology','forensic-medicine','community-medicine','medicine','surgery','obstetrics-gynaecology','pediatrics','ophthalmology','ent','orthopaedics','dermatology','psychiatry','radiology','anaesthesia')),
 source_pin TEXT NOT NULL CHECK(length(trim(source_pin))>0),
 root INTEGER NOT NULL CHECK(root IN (0,1)),
 UNIQUE(edition,locator)
) STRICT;
CREATE TABLE s1_reference_change (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(id))>0),
 op TEXT NOT NULL CHECK(op IN ('replace','split','merge','withdraw')),
 sources TEXT NOT NULL CHECK(json_valid(sources) AND json_type(sources)='array' AND json_array_length(sources) BETWEEN 1 AND 32),
 successors TEXT NOT NULL CHECK(json_valid(successors) AND json_type(successors)='array' AND json_array_length(successors)<=32),
 actor TEXT NOT NULL,
 provenance TEXT NOT NULL CHECK(length(trim(provenance))>0),
 CHECK((op='replace' AND json_array_length(sources)=1 AND json_array_length(successors)=1)
    OR (op='split' AND json_array_length(sources)=1 AND json_array_length(successors)>=2)
    OR (op='merge' AND json_array_length(sources)>=2 AND json_array_length(successors)=1)
    OR (op='withdraw' AND json_array_length(sources)=1 AND json_array_length(successors)=0))
) STRICT;
-- Derived index only, not a second editable source authority.
CREATE TABLE s1_reference_member (
 reference_id TEXT NOT NULL REFERENCES s1_reference(id),
 role TEXT NOT NULL CHECK(role IN ('source','successor')),
 change_id TEXT NOT NULL REFERENCES s1_reference_change(id),
 PRIMARY KEY(reference_id,role)
) STRICT;
CREATE TRIGGER s1_member_matches_event BEFORE INSERT ON s1_reference_member BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM s1_reference_member WHERE reference_id=NEW.reference_id AND role=NEW.role)
 OR NOT EXISTS(SELECT 1 FROM s1_reference_change e,
 json_each(CASE NEW.role WHEN 'source' THEN e.sources ELSE e.successors END) j
 WHERE e.id=NEW.change_id AND j.type='text' AND j.value=NEW.reference_id)
 THEN RAISE(ABORT,'s1_member_invalid') END;
END;
CREATE TRIGGER s1_change_index AFTER INSERT ON s1_reference_change BEGIN
 INSERT INTO s1_reference_member SELECT value,'source',NEW.id FROM json_each(NEW.sources);
 INSERT INTO s1_reference_member SELECT value,'successor',NEW.id FROM json_each(NEW.successors);
END;
CREATE VIEW s1_active_reference AS
 SELECT r.* FROM s1_reference r
 WHERE (r.root=1 OR EXISTS (SELECT 1 FROM s1_reference_member i WHERE i.reference_id=r.id AND i.role='successor'))
 AND NOT EXISTS (SELECT 1 FROM s1_reference_member i WHERE i.reference_id=r.id AND i.role='source');
CREATE TRIGGER s1_change_authority BEFORE INSERT ON s1_reference_change BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM content_admin_account WHERE singleton=1 AND admin_user_id=NEW.actor) THEN RAISE(ABORT,'s1_source_actor') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM json_each(NEW.sources) j WHERE j.type<>'text' OR NOT EXISTS(SELECT 1 FROM s1_active_reference r WHERE r.id=j.value))
 OR EXISTS(SELECT 1 FROM json_each(NEW.successors) j WHERE j.type<>'text'
 OR NOT EXISTS(SELECT 1 FROM s1_reference r WHERE r.id=j.value AND r.root=0)
 OR EXISTS(SELECT 1 FROM s1_reference_member used WHERE used.reference_id=j.value AND used.role='successor'))
 OR (SELECT count(DISTINCT value) FROM json_each(NEW.sources))<>json_array_length(NEW.sources)
 OR (SELECT count(DISTINCT value) FROM json_each(NEW.successors))<>json_array_length(NEW.successors)
 THEN RAISE(ABORT,'s1_source_change_invalid') END;
END;
CREATE TABLE s1_link (
 link_id TEXT NOT NULL CHECK(length(link_id) BETWEEN 1 AND 160 AND trim(link_id)=link_id),
 revision INTEGER NOT NULL CHECK(revision>=1),
 reference_id TEXT NOT NULL REFERENCES s1_reference(id),
 concept_id TEXT NOT NULL REFERENCES catalog_concepts(concept_id),
 aspect TEXT NOT NULL CHECK(aspect IN ('normal','cause','mechanism','features','tests','treatment','prevention','complications','skill','law','professional')),
 task_code TEXT NOT NULL CHECK(length(task_code) BETWEEN 1 AND 96 AND task_code NOT GLOB '*[^a-z0-9_-]*' AND task_code GLOB '[a-z]*' AND task_code<>'unknown' AND instr(task_code,char(0))=0),
 -- ASCII slugs never need JSON escapes. Reject alternate byte spellings and raw NUL before forming task_id.
 context TEXT NOT NULL CHECK(length(context)<=768 AND instr(context,char(92))=0 AND instr(context,char(0))=0 AND json_valid(context) AND json_type(context)='array' AND json_array_length(context)<=16 AND context=json(context)),
 channel TEXT NOT NULL CHECK(channel IN ('mcq','observed')),
 basis TEXT NOT NULL CHECK(basis IN ('named','implied')),
 author TEXT NOT NULL CHECK(length(trim(author))>0),
 provenance TEXT NOT NULL CHECK(length(trim(provenance))>0),
 task_id TEXT GENERATED ALWAYS AS (json_array(concept_id,aspect,task_code,json(context),channel)) VIRTUAL,
 PRIMARY KEY(link_id,revision)
) STRICT;
CREATE INDEX s1_reference_subject ON s1_reference(subject_id,id);
CREATE INDEX s1_link_ref ON s1_link(reference_id,link_id,revision);
CREATE INDEX s1_link_concept ON s1_link(concept_id,link_id,revision);
CREATE INDEX s1_link_task ON s1_link(task_id,link_id,revision);
CREATE TRIGGER s1_link_shape BEFORE INSERT ON s1_link BEGIN
 SELECT CASE WHEN NEW.revision<>coalesce((SELECT max(revision) FROM s1_link WHERE link_id=NEW.link_id),0)+1
 OR EXISTS(SELECT 1 FROM s1_link WHERE link_id=NEW.link_id AND revision=1 AND reference_id<>NEW.reference_id)
 THEN RAISE(ABORT,'s1_link_revision') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM json_each(NEW.context) a
 WHERE a.type<>'text' OR length(a.value) NOT BETWEEN 1 AND 48 OR a.value GLOB '*[^a-z0-9_-]*' OR a.value='unknown'
 OR EXISTS(SELECT 1 FROM json_each(NEW.context) b WHERE b.key=a.key+1 AND a.value>=b.value COLLATE BINARY))
 THEN RAISE(ABORT,'s1_context_invalid') END;
END;
CREATE TABLE s1_link_event (
 link_id TEXT NOT NULL,
 generation INTEGER NOT NULL CHECK(generation>=1),
 revision INTEGER NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('publish','withdraw')),
 actor TEXT NOT NULL,
 attestation TEXT NOT NULL CHECK(length(trim(attestation))>0),
 recorded_at TEXT NOT NULL CHECK(length(trim(recorded_at))>0),
 FOREIGN KEY(link_id,revision) REFERENCES s1_link(link_id,revision),
 PRIMARY KEY(link_id,generation)
) STRICT;
CREATE VIEW s1_active_link AS
 SELECT l.*,r.subject_id,e.generation
 FROM s1_link l JOIN s1_active_reference r ON r.id=l.reference_id
 JOIN s1_link_event e ON e.link_id=l.link_id AND e.revision=l.revision
 AND e.generation=(SELECT max(v.generation) FROM s1_link_event v WHERE v.link_id=l.link_id)
 WHERE e.action='publish';
CREATE VIEW s1_eligible_task AS
 SELECT DISTINCT subject_id,task_id,concept_id,aspect,task_code,context,channel
 FROM s1_active_link WHERE basis='named' AND channel='mcq';
CREATE TRIGGER s1_link_publish BEFORE INSERT ON s1_link_event WHEN NEW.action='publish' BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM s1_link l JOIN s1_active_reference r ON r.id=l.reference_id
 WHERE l.link_id=NEW.link_id AND l.revision=NEW.revision
 AND NOT EXISTS(SELECT 1 FROM s1_active_link x WHERE x.reference_id=l.reference_id AND x.task_id=l.task_id AND x.basis=l.basis AND x.link_id<>l.link_id))
 THEN RAISE(ABORT,'s1_link_ineligible_or_duplicate') END;
END;
CREATE TABLE s1_binding (
 question_version_id TEXT NOT NULL REFERENCES catalog_questions(question_version_id),
 revision INTEGER NOT NULL CHECK(revision>=1),
 link_id TEXT NOT NULL,
 link_revision INTEGER NOT NULL,
 scoring_key TEXT NOT NULL CHECK(length(trim(scoring_key))>0),
 scoring_rule TEXT NOT NULL CHECK(scoring_rule='single-option-v1'),
 item_material TEXT NOT NULL CHECK(length(item_material)<=65536 AND json_valid(item_material) AND json_type(item_material)='array' AND json_array_length(item_material)=3),
 author TEXT NOT NULL CHECK(length(trim(author))>0),
 FOREIGN KEY(link_id,link_revision) REFERENCES s1_link(link_id,revision),
 PRIMARY KEY(question_version_id,revision)
) STRICT;
CREATE INDEX s1_binding_link ON s1_binding(link_id,link_revision);
CREATE TRIGGER s1_binding_revision BEFORE INSERT ON s1_binding BEGIN
 SELECT CASE WHEN NEW.revision<>coalesce((SELECT max(revision) FROM s1_binding WHERE question_version_id=NEW.question_version_id),0)+1
 THEN RAISE(ABORT,'s1_binding_revision') END;
END;
CREATE TABLE s1_binding_event (
 question_version_id TEXT NOT NULL,
 generation INTEGER NOT NULL CHECK(generation>=1),
 revision INTEGER NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('publish','withdraw')),
 actor TEXT NOT NULL,
 attestation TEXT NOT NULL CHECK(length(trim(attestation))>0),
 recorded_at TEXT NOT NULL CHECK(length(trim(recorded_at))>0),
 FOREIGN KEY(question_version_id,revision) REFERENCES s1_binding(question_version_id,revision),
 PRIMARY KEY(question_version_id,generation)
) STRICT;
CREATE VIEW s1_binding_candidates AS
 SELECT b.question_version_id,b.revision,b.link_id,b.link_revision,b.scoring_rule,l.task_id,l.concept_id
 FROM s1_binding b JOIN s1_active_link l ON l.link_id=b.link_id AND l.revision=b.link_revision
 JOIN catalog_questions q ON q.question_version_id=b.question_version_id
 JOIN catalog_question_concepts m ON m.question_version_id=q.question_version_id AND m.role='primary' AND m.concept_id=l.concept_id
 WHERE l.basis='named' AND l.channel='mcq' AND q.status='published' AND q.answer_option_id=b.scoring_key
 AND q.provenance ->> 'kind'='original'
 AND b.item_material=json_array(q.stem,json(q.options),q.answer_option_id)
 AND (SELECT count(*) FROM content_review_events e WHERE e.question_version_id=q.question_version_id AND e.target_type='question_version' AND e.decision='approved')=3
 AND NOT EXISTS(SELECT 1 FROM content_question_media_links x WHERE x.question_version_id=q.question_version_id)
 AND NOT EXISTS(SELECT 1 FROM content_visual_interaction_profiles x WHERE x.question_version_id=q.question_version_id)
 AND EXISTS(SELECT 1 FROM catalog_question_sources s WHERE s.question_version_id=q.question_version_id)
 AND NOT EXISTS(SELECT 1 FROM catalog_question_sources s JOIN catalog_sources r ON r.source_id=s.source_id
 WHERE s.question_version_id=q.question_version_id AND r.rights_status NOT IN ('owned','licensed','public_domain'));
CREATE VIEW s1_active_binding AS
 SELECT b.*,e.generation
 FROM s1_binding_candidates b JOIN s1_binding_event e ON e.question_version_id=b.question_version_id AND e.revision=b.revision
 AND e.generation=(SELECT max(v.generation) FROM s1_binding_event v WHERE v.question_version_id=b.question_version_id)
 WHERE e.action='publish';
CREATE TRIGGER s1_binding_publish BEFORE INSERT ON s1_binding_event WHEN NEW.action='publish' BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM s1_binding_candidates b WHERE b.question_version_id=NEW.question_version_id AND b.revision=NEW.revision)
 THEN RAISE(ABORT,'s1_binding_ineligible') END;
END;

CREATE TRIGGER s1_link_transition BEFORE INSERT ON s1_link_event BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM content_admin_account WHERE singleton=1 AND admin_user_id=NEW.actor)
 OR (NEW.action='publish' AND EXISTS(SELECT 1 FROM s1_link WHERE link_id=NEW.link_id AND revision=NEW.revision AND author=NEW.actor))
 THEN RAISE(ABORT,'s1_review_actor') END;
 SELECT CASE WHEN NEW.generation<>coalesce((SELECT max(generation) FROM s1_link_event WHERE link_id=NEW.link_id),0)+1
 OR (NEW.action='publish' AND NEW.revision<=coalesce((SELECT max(revision) FROM s1_link_event WHERE link_id=NEW.link_id),0))
 OR (NEW.action='withdraw' AND NOT EXISTS(SELECT 1 FROM s1_link_event p WHERE link_id=NEW.link_id AND generation=NEW.generation-1 AND revision=NEW.revision AND action='publish'))
 THEN RAISE(ABORT,'s1_lifecycle_conflict') END;
END;

CREATE TRIGGER s1_binding_transition BEFORE INSERT ON s1_binding_event BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM content_admin_account WHERE singleton=1 AND admin_user_id=NEW.actor)
 OR (NEW.action='publish' AND EXISTS(SELECT 1 FROM s1_binding WHERE question_version_id=NEW.question_version_id AND revision=NEW.revision AND author=NEW.actor))
 THEN RAISE(ABORT,'s1_review_actor') END;
 SELECT CASE WHEN NEW.generation<>coalesce((SELECT max(generation) FROM s1_binding_event WHERE question_version_id=NEW.question_version_id),0)+1
 OR (NEW.action='publish' AND NEW.revision<=coalesce((SELECT max(revision) FROM s1_binding_event WHERE question_version_id=NEW.question_version_id),0))
 OR (NEW.action='withdraw' AND NOT EXISTS(SELECT 1 FROM s1_binding_event p WHERE question_version_id=NEW.question_version_id AND generation=NEW.generation-1 AND revision=NEW.revision AND action='publish'))
 THEN RAISE(ABORT,'s1_lifecycle_conflict') END;
END;

CREATE TRIGGER s1_reference_no_update BEFORE UPDATE ON s1_reference
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_reference_no_delete BEFORE DELETE ON s1_reference
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_reference_change_no_update BEFORE UPDATE ON s1_reference_change
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_reference_change_no_delete BEFORE DELETE ON s1_reference_change
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_reference_member_no_update BEFORE UPDATE ON s1_reference_member
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_reference_member_no_delete BEFORE DELETE ON s1_reference_member
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_link_no_update BEFORE UPDATE ON s1_link
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_link_no_delete BEFORE DELETE ON s1_link
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_link_event_no_update BEFORE UPDATE ON s1_link_event
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_link_event_no_delete BEFORE DELETE ON s1_link_event
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_binding_no_update BEFORE UPDATE ON s1_binding
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_binding_no_delete BEFORE DELETE ON s1_binding
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_binding_event_no_update BEFORE UPDATE ON s1_binding_event
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_binding_event_no_delete BEFORE DELETE ON s1_binding_event
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_reference_no_replace BEFORE INSERT ON s1_reference
WHEN EXISTS(SELECT 1 FROM s1_reference WHERE id=NEW.id OR (edition=NEW.edition AND locator=NEW.locator))
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;

CREATE TRIGGER s1_reference_change_no_replace BEFORE INSERT ON s1_reference_change
WHEN EXISTS(SELECT 1 FROM s1_reference_change WHERE id=NEW.id)
BEGIN SELECT RAISE(ABORT,'s1_append_only'); END;
