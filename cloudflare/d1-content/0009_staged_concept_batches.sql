-- ADR-193: canonical concept batches staged in D1 for Admin review. Batch files built from the
-- owner's private notes inventories must not enter the (private, GitHub Free) repository (ADR-192),
-- so they are staged here by the owner and reviewed/accepted through the existing batch route.
-- Staging creates no concept identity; acceptance still writes content_concept_batch_acceptances.
CREATE TABLE IF NOT EXISTS content_concept_staged_batches (
  batch_id TEXT NOT NULL PRIMARY KEY CHECK (length(batch_id) BETWEEN 1 AND 120 AND substr(batch_id,1,1) GLOB '[a-z0-9]' AND substr(batch_id,2) NOT GLOB '*[^a-z0-9:._-]*'),
  batch_sha256 TEXT NOT NULL CHECK (length(batch_sha256) = 64 AND batch_sha256 NOT GLOB '*[^a-f0-9]*'),
  document TEXT NOT NULL CHECK (json_valid(document)),
  staged_by TEXT NOT NULL,
  staged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
