-- ADR-255: a pending reviewer invite, for someone who has no Medretica account yet. The owner saves their email; once
-- an account with that email exists and the email is confirmed, the invite turns into a reviewer (on the person's
-- first visit to the reviewer page, or when the owner opens Admin › Reviewers). Invites are never deleted: an open
-- invite can only be closed, as linked or cancelled, and a closed one never changes again.
CREATE TABLE IF NOT EXISTS recalled_reviewer_invites (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL CHECK (email = lower(trim(email)) AND length(email) BETWEEN 3 AND 320 AND instr(email, '@') > 1),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  registration_no TEXT CHECK (registration_no IS NULL OR length(registration_no) BETWEEN 1 AND 80),
  invited_by TEXT NOT NULL CHECK (length(invited_by) BETWEEN 1 AND 200),
  invited_at TEXT NOT NULL,
  closed_at TEXT,
  closed_reason TEXT CHECK (closed_reason IS NULL OR closed_reason IN ('linked','cancelled')),
  closed_by TEXT CHECK (closed_by IS NULL OR length(closed_by) BETWEEN 1 AND 200),
  linked_user_id TEXT CHECK (linked_user_id IS NULL OR length(linked_user_id) BETWEEN 1 AND 200),
  CHECK ((closed_at IS NULL) = (closed_reason IS NULL)),
  CHECK ((closed_at IS NULL) = (closed_by IS NULL)),
  CHECK ((coalesce(closed_reason, '') = 'linked') = (linked_user_id IS NOT NULL))
) STRICT;
-- At most one open invite per email.
CREATE UNIQUE INDEX IF NOT EXISTS recalled_reviewer_invites_open_email ON recalled_reviewer_invites (email) WHERE closed_at IS NULL;

CREATE TRIGGER IF NOT EXISTS recalled_reviewer_invites_no_delete BEFORE DELETE ON recalled_reviewer_invites
BEGIN SELECT RAISE(ABORT, 'recalled_reviewer_invites_append_only'); END;
CREATE TRIGGER IF NOT EXISTS recalled_reviewer_invites_close_once BEFORE UPDATE ON recalled_reviewer_invites
WHEN OLD.closed_at IS NOT NULL OR NEW.closed_at IS NULL
  OR NEW.id IS NOT OLD.id OR NEW.email IS NOT OLD.email OR NEW.display_name IS NOT OLD.display_name
  OR NEW.registration_no IS NOT OLD.registration_no OR NEW.invited_by IS NOT OLD.invited_by OR NEW.invited_at IS NOT OLD.invited_at
BEGIN SELECT RAISE(ABORT, 'recalled_reviewer_invites_append_only'); END;
