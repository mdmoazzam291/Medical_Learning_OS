-- Published question list, one row per item (step 20, ADR-160). Hand-written.
-- Unique indexes below mirror rules validateCatalog already enforces on every read.
-- Replaces Postgres study_catalog (one JSON row): D1 refuses rows over 2 MB, and a
-- per-question row means a publish or review rewrites one question, not the catalog.
-- The old JSON shape is rebuilt by src/adapters/d1-catalog.js (readCatalog) and
-- checked with the existing validateCatalog, so every reader keeps the same contract.
-- Reviews are NOT stored here: they are read from content_review_events, the single
-- record that record_content_review already copied into the JSON.

CREATE TABLE catalog_meta (
  id INTEGER NOT NULL PRIMARY KEY CHECK (id = 1),
  schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
INSERT INTO catalog_meta (id) VALUES (1);
CREATE TRIGGER catalog_meta_no_delete BEFORE DELETE ON catalog_meta BEGIN SELECT RAISE(ABORT, 'catalog_meta_required'); END;
CREATE TRIGGER catalog_meta_version_forward BEFORE UPDATE ON catalog_meta WHEN NEW.version < OLD.version
BEGIN SELECT RAISE(ABORT, 'catalog_version_must_not_decrease'); END;

CREATE TABLE catalog_concepts (
  concept_id TEXT NOT NULL PRIMARY KEY CHECK (length(trim(concept_id)) >= 1),
  position INTEGER NOT NULL UNIQUE CHECK (position >= 0),
  label TEXT NOT NULL CHECK (length(trim(label)) >= 1),
  aliases TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(aliases) AND json_type(aliases) = 'array'),
  subject_tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(subject_tags) AND json_type(subject_tags) = 'array')
) STRICT;

CREATE TABLE catalog_sources (
  source_id TEXT NOT NULL PRIMARY KEY CHECK (length(trim(source_id)) >= 1),
  position INTEGER NOT NULL UNIQUE CHECK (position >= 0),
  title TEXT NOT NULL CHECK (length(trim(title)) >= 1),
  url TEXT CHECK (url IS NULL OR url GLOB 'https://*' OR url GLOB 'http://*'),
  version TEXT NOT NULL CHECK (length(trim(version)) >= 1),
  rights_status TEXT NOT NULL CHECK (rights_status IN ('unknown','owned','licensed','public_domain','citation_only','owner_waived')),
  rights_evidence TEXT NOT NULL CHECK (length(trim(rights_evidence)) >= 1)
) STRICT;

CREATE TABLE catalog_questions (
  question_version_id TEXT NOT NULL PRIMARY KEY,
  position INTEGER NOT NULL UNIQUE CHECK (position >= 0),
  question_id TEXT NOT NULL CHECK (length(trim(question_id)) >= 1),
  version INTEGER NOT NULL CHECK (version >= 1),
  supersedes TEXT REFERENCES catalog_questions (question_version_id),
  author_id TEXT NOT NULL CHECK (length(trim(author_id)) >= 1),
  change_reason TEXT NOT NULL CHECK (length(trim(change_reason)) >= 1),
  stem TEXT NOT NULL CHECK (length(trim(stem)) >= 1),
  options TEXT NOT NULL CHECK (json_valid(options) AND json_type(options) = 'array' AND json_array_length(options) >= 2),
  answer_option_id TEXT NOT NULL,
  explanation TEXT NOT NULL CHECK (length(trim(explanation)) >= 1),
  provenance TEXT NOT NULL CHECK (json_valid(provenance) AND json_type(provenance) = 'object'
    AND provenance ->> 'kind' IN ('original','ai_generated','recalled_pyq','licensed_pyq')),
  -- admin_preview (ADR-147): published to the Admin only, widened to all learners later.
  status TEXT NOT NULL CHECK (status IN ('draft','in_review','verified','published','admin_preview','retired')),
  published_at TEXT,
  CONSTRAINT catalog_question_version_id CHECK (question_version_id = question_id || '@' || version),
  CONSTRAINT catalog_question_supersedes CHECK ((version = 1 AND supersedes IS NULL) OR (version > 1 AND supersedes = question_id || '@' || (version - 1))),
  CONSTRAINT catalog_question_published_at CHECK ((status IN ('published','admin_preview') AND published_at IS NOT NULL)
    OR (status IN ('draft','in_review','verified') AND published_at IS NULL) OR status = 'retired'),
  CONSTRAINT catalog_question_version_unique UNIQUE (question_id, version)
) STRICT;
-- At most one published version per question (validateCatalog: unique published questionId).
CREATE UNIQUE INDEX catalog_one_published_version ON catalog_questions (question_id) WHERE status = 'published';
CREATE INDEX catalog_questions_status ON catalog_questions (status, question_id);
-- No update/delete triggers: Postgres had none on study_catalog. Making question versions
-- permanent is a separate proposal (ADR-160), not part of the move.

CREATE TABLE catalog_question_concepts (
  question_version_id TEXT NOT NULL REFERENCES catalog_questions (question_version_id),
  position INTEGER NOT NULL CHECK (position >= 0),
  concept_id TEXT NOT NULL REFERENCES catalog_concepts (concept_id),
  role TEXT NOT NULL CHECK (role IN ('primary','secondary','prerequisite','distractor')),
  PRIMARY KEY (question_version_id, concept_id, role),
  UNIQUE (question_version_id, position)
) STRICT;
CREATE UNIQUE INDEX catalog_one_primary_concept ON catalog_question_concepts (question_version_id) WHERE role = 'primary';
CREATE INDEX catalog_question_concepts_concept ON catalog_question_concepts (concept_id, role);

CREATE TABLE catalog_question_sources (
  question_version_id TEXT NOT NULL REFERENCES catalog_questions (question_version_id),
  position INTEGER NOT NULL CHECK (position >= 0),
  source_id TEXT NOT NULL REFERENCES catalog_sources (source_id),
  PRIMARY KEY (question_version_id, source_id),
  UNIQUE (question_version_id, position)
) STRICT;
