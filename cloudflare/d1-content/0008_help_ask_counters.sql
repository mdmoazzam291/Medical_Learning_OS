-- ADR-191: rate limits for the public help assistant. Stores only a bucket key (salted hash of the
-- requester's IP plus the hour, or the day for the global cap) and a count; never the question text.
CREATE TABLE IF NOT EXISTS mlos_help_ask_counters (
  bucket TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS mlos_help_ask_counters_expiry ON mlos_help_ask_counters (expires_at);
