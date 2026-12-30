-- Bound Admin recalled-image reference checks: maintain the image paths named by each
-- immutable recalled draft document in an indexed table, instead of scanning every
-- draft document with json_each for each image upload or status request.
-- Apply this migration before deploying code that reads the new table.
-- The database maintains the index for both old and new Workers during rollout.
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

-- Install the maintenance triggers before the backfill. An old Worker can
-- still insert a draft during the rollout, and that insertion and its image
-- rows now commit together. No application-side derived-row write is needed.
CREATE TRIGGER IF NOT EXISTS recalled_draft_images_after_insert
AFTER INSERT ON content_recalled_question_drafts
BEGIN
  INSERT INTO content_recalled_question_draft_images (question_id, role, position, asset_path)
  SELECT NEW.question_id, 'prompt', coalesce(j.key, 0), j.value
  FROM json_each(NEW.document, '$.questionImages') j
  WHERE json_type(NEW.document, '$.questionImages') IN ('array', 'text') AND j.type = 'text';
  INSERT INTO content_recalled_question_draft_images (question_id, role, position, asset_path)
  SELECT NEW.question_id, 'explanation', coalesce(j.key, 0), j.value
  FROM json_each(NEW.document, '$.explanationImages') j
  WHERE json_type(NEW.document, '$.explanationImages') IN ('array', 'text') AND j.type = 'text';
END;

-- The current staging contract treats draft documents as immutable. Keep the
-- index faithful even if a supported future correction updates the document.
CREATE TRIGGER IF NOT EXISTS recalled_draft_images_after_document_update
AFTER UPDATE OF document ON content_recalled_question_drafts
WHEN OLD.document IS NOT NEW.document
BEGIN
  DELETE FROM content_recalled_question_draft_images WHERE question_id = OLD.question_id;
  INSERT INTO content_recalled_question_draft_images (question_id, role, position, asset_path)
  SELECT NEW.question_id, 'prompt', coalesce(j.key, 0), j.value
  FROM json_each(NEW.document, '$.questionImages') j
  WHERE json_type(NEW.document, '$.questionImages') IN ('array', 'text') AND j.type = 'text';
  INSERT INTO content_recalled_question_draft_images (question_id, role, position, asset_path)
  SELECT NEW.question_id, 'explanation', coalesce(j.key, 0), j.value
  FROM json_each(NEW.document, '$.explanationImages') j
  WHERE json_type(NEW.document, '$.explanationImages') IN ('array', 'text') AND j.type = 'text';
END;

-- Backfill existing drafts. Legacy documents may omit an image array, hold a
-- scalar text value instead of an array, or contain non-text entries; only text
-- values were ever matchable asset paths, so skip the rest rather than failing.
INSERT OR IGNORE INTO content_recalled_question_draft_images (question_id, role, position, asset_path)
SELECT d.question_id, 'prompt', coalesce(j.key, 0), j.value
FROM content_recalled_question_drafts d, json_each(d.document, '$.questionImages') j
WHERE json_type(d.document, '$.questionImages') IN ('array', 'text') AND j.type = 'text';
INSERT OR IGNORE INTO content_recalled_question_draft_images (question_id, role, position, asset_path)
SELECT d.question_id, 'explanation', coalesce(j.key, 0), j.value
FROM content_recalled_question_drafts d, json_each(d.document, '$.explanationImages') j
WHERE json_type(d.document, '$.explanationImages') IN ('array', 'text') AND j.type = 'text';

