-- ADR-199: recalled PYQ pilot (ADR-198), Admin only. Each question is stored as one checked JSON document
-- uploaded by the Admin, kept in D1 and never in the repository (ADR-192). Not part of the learner catalogue:
-- nothing here is published. Concept links point at accepted private concept identities.
CREATE TABLE IF NOT EXISTS content_recalled_question_drafts (
  question_id TEXT NOT NULL PRIMARY KEY CHECK (question_id GLOB 'UPYQ-[0-9a-f]*' AND length(question_id) BETWEEN 10 AND 40),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 1 AND 60),
  practice_eligible INTEGER NOT NULL CHECK (practice_eligible IN (0,1)),
  document TEXT NOT NULL CHECK (json_valid(document) AND length(document) <= 60000),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 1 AND 120),
  staged_by TEXT NOT NULL,
  staged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE INDEX IF NOT EXISTS content_recalled_question_drafts_subject ON content_recalled_question_drafts (subject, practice_eligible);
CREATE TABLE IF NOT EXISTS content_recalled_question_concepts (
  question_id TEXT NOT NULL REFERENCES content_recalled_question_drafts (question_id) ON DELETE CASCADE,
  concept_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('primary','secondary')),
  fit TEXT NOT NULL CHECK (fit IN ('exact','contains','none')),
  PRIMARY KEY (question_id, concept_id)
) STRICT;
CREATE INDEX IF NOT EXISTS content_recalled_question_concepts_concept ON content_recalled_question_concepts (concept_id, role);
