-- ADR-253: when a reviewer rates an explanation "unclear", they say what is wrong: one or more common problems
-- (a JSON list of codes) and/or a note. The table stays append-only (0020 triggers).
ALTER TABLE recalled_review_explanation_ratings ADD COLUMN issues TEXT CHECK (issues IS NULL OR (json_valid(issues) AND json_type(issues) = 'array' AND length(issues) <= 400));
ALTER TABLE recalled_review_explanation_ratings ADD COLUMN note TEXT CHECK (note IS NULL OR length(trim(note)) BETWEEN 1 AND 1000);
