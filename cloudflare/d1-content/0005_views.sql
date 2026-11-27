-- The four Postgres views (pg_get_viewdef on production, 2026-11-27), for D1/SQLite.
-- DISTINCT ON (key) ... ORDER BY key, revision DESC becomes row_number() over the same order.
-- Identity revisions start at 2 and classification/objective revisions are unique per key, so no ties.

CREATE VIEW content_concept_current_identities AS
SELECT concept_id, accepted_document, identity_digest, identity_revision FROM (
  SELECT concept_id, accepted_document, identity_digest, identity_revision,
    row_number() OVER (PARTITION BY concept_id ORDER BY identity_revision DESC) AS rn
  FROM (
    SELECT concept_id, accepted_document, accepted_identity_digest AS identity_digest, 1 AS identity_revision
      FROM content_concept_acceptances
    UNION ALL
    SELECT concept_id, revised_document, revised_identity_digest, revision
      FROM content_concept_identity_revisions
  )
) WHERE rn = 1;

CREATE VIEW content_concept_current_classifications AS
SELECT concept_id, revision, systems, organs, themes, edited_at FROM (
  SELECT *, row_number() OVER (PARTITION BY concept_id ORDER BY revision DESC) AS rn
  FROM content_concept_classification_revisions
) WHERE rn = 1;

CREATE VIEW foundation_objective_current_wordings AS
SELECT objective_version_id, revision, wording, wording_sha256, edited_at FROM (
  SELECT *, row_number() OVER (PARTITION BY objective_version_id ORDER BY revision DESC) AS rn
  FROM foundation_objective_revisions
) WHERE rn = 1;

CREATE VIEW study_original_attempt_evidence_v1 AS
SELECT id, learner_id, request_key, session_id, "position", option_id, event, receipt, recorded_at, presentation
FROM study_attempts
WHERE presentation ->> 'representation' = 'original';
