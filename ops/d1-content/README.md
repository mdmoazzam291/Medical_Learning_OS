# Content database on Cloudflare D1 (step 20)

Owner decisions 2026-11-27 (ADR-159): content moves to D1, then "Move answers too" (Supabase keeps only sign-in). Local build only; nothing here is live.

- `postgres-schema-snapshot.json` — read-only capture of the 86 production tables in scope (all except dataset_*) (columns, constraints, indexes). No rows.
- `build-d1-schema.js` — generates `cloudflare/d1-content/0001_content_schema.sql`, `0002_content_guards.sql` and `worker-checks.json`. Run `node ops/d1-content/build-d1-schema.js`; `--check` verifies the committed files match.
- `worker-checks.json` — rules SQLite cannot hold: 3 regex checks, Worker duties, dropped foreign keys. Each needs Worker code and a test before the switch.
- Tests: `tests/d1-content-database.test.js` (uses `tests/helpers/d1-sqlite.js`, a node:sqlite stand-in for a D1 binding).

Refresh the snapshot only by re-running the read-only catalogue query in ADR-159's scope, then rebuild and review the diff.

Next: Worker routes and token verification, then the copy rehearsal (export, import into a test D1 database, compare row counts and checksums per table).
