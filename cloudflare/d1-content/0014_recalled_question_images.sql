-- ADR-201: images for recalled questions (ADR-198/199/200). Bytes live in the private R2 bucket bound as
-- RECALLED_MEDIA, never in the repository or in D1. content_recalled_question_images records each uploaded file
-- (by the asset path used in the uploaded question documents); catalog_question_recalled_images records which
-- images each catalogue question version shows, so later versions (PR B) can change them.
CREATE TABLE IF NOT EXISTS content_recalled_question_images (
  asset_path TEXT NOT NULL PRIMARY KEY CHECK (asset_path GLOB 'assets/IMG-*' AND length(asset_path) BETWEEN 20 AND 60),
  object_key TEXT NOT NULL UNIQUE CHECK (object_key GLOB 'recalled/IMG-*'),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp','image/gif')),
  byte_size INTEGER NOT NULL CHECK (byte_size BETWEEN 1 AND 5242880),
  content_sha256 TEXT NOT NULL CHECK (length(content_sha256) = 64 AND content_sha256 NOT GLOB '*[^0-9a-f]*'),
  uploaded_by TEXT NOT NULL,
  uploaded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
) STRICT;
CREATE TABLE IF NOT EXISTS catalog_question_recalled_images (
  question_version_id TEXT NOT NULL REFERENCES catalog_questions (question_version_id),
  role TEXT NOT NULL CHECK (role IN ('prompt','explanation')),
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 19),
  asset_path TEXT NOT NULL REFERENCES content_recalled_question_images (asset_path),
  PRIMARY KEY (question_version_id, role, position)
) STRICT;
