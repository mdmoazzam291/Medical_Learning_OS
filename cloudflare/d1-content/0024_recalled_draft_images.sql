-- Bound Admin recalled-image reference checks: maintain the image paths named by each
-- immutable recalled draft document in an indexed table, instead of scanning every
-- draft document with json_each for each image upload or status request.
-- Apply this migration before deploying code that reads or writes the new table.
-- The draft document remains the source record; these rows are a derived index of
-- its questionImages (prompt) and explanationImages (explanation) arrays.
CREATE TABLE IF NOT EXISTS content_recalled_question_draft_images (
  question_id TEXT NOT NULL REFERENCES content_recalled_question_drafts (question_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('prompt','explanation')),
  position INTEGER NOT NULL CHECK (position >= 0),
  asset_path TEXT NOT NULL,
  PRIMARY KEY (question_id, role, position)
) STRICT;
CREATE INDEX IF NOT EXISTS content_recalled_question_draft_images_asset
  ON content_recalled_question_draft_images (asset_path);
CREATE INDEX IF NOT EXISTS catalog_question_recalled_images_asset
  ON catalog_question_recalled_images (asset_path);

-- Backfill existing drafts. Legacy documents may omit an image array, hold a
-- a scalar text value instead of an array, or contain non-text entries; only text
-- values were ever matchable asset paths, so skip the rest rather than failing.
INSERT OR IGNORE INTO content_recalled_question_draft_images (question_id, role, position, asset_path)
SELECT d.question_id, 'prompt', coalesce(j.key, 0), j.value
FROM content_recalled_question_drafts d, json_each(d.document, '$.questionImages') j
WHERE json_type(d.document, '$.questionImages') IN ('array', 'text') AND j.type = 'text';
INSERT OR IGNORE INTO content_recalled_question_draft_images (question_id, role, position, asset_path)
SELECT d.question_id, 'explanation', coalesce(j.key, 0), j.value
FROM content_recalled_question_drafts d, json_each(d.document, '$.explanationImages') j
WHERE json_type(d.document, '$.explanationImages') IN ('array', 'text') AND j.type = 'text';
