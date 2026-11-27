# D1 cutover plan (ADR-178)

Moves the content, study, review, owner and retention-probe APIs from Supabase Edge Functions and
Postgres to the Cloudflare content Worker and D1. Supabase keeps sign-in only (ADR-159). Nothing in
this plan runs until the owner lifts the 25 Nov hold and says "start cutover".

## Before the day (no live change)
1. Merge `feat/d1-content-db` after CI (check, browser, webkit, all D1 parity checks) passes. The
   web pages still call Supabase: `web/cloud-config.js` has `apiUrl` equal to `projectUrl`.
2. FSRS: done (owner 2026-11-27 "Add FSRS"): `ts-fsrs` 5.4.2 exact in `package.json`, loaded lazily
   by `cloudflare/content-worker.js` through `cloudflare/fsrs-lib.js`.
2a. Wire the owner-console data still passed as Worker deps: `deps.foundationData`, `deps.nmcBatch`,
   `deps.nmcPreview` (pinned GitHub data) and the dashboard probes (`deps.storageBuckets`,
   `edgeHealth`, `workflowHealth`). Without them those owner-console panels fail after the switch.
3. Media signing (`deps.signMedia`) stays unwired: production has no media. Wire it before the
   first `storage://` image is published.
4. API origin: `api.medretica.com` (owner 2026-11-27), a Custom Domain on the content Worker.

## Cutover (about 1 hour; learners see a short maintenance notice)
Each step lists its check. Any failed check: stop and roll back (below).

1. **Freeze writes.** Turn on the maintenance notice; set Supabase functions to read-only by
   pausing learner writes (owner choice: maintenance page or 503 from the functions).
2. **Create the database.** `wrangler d1 create medical-learning-os-content`; put its id in
   `wrangler.content.jsonc`.
3. **Tables.** Apply, in order: `cloudflare/d1-content/0001_content_schema.sql`, `0003_catalog.sql`,
   `0005_views.sql` (`wrangler d1 execute medical-learning-os-content --remote --file …`).
4. **Copy.** Run `ops/d1-content/copy-rehearsal.js --out d1-copy.sqlite` against production
   (read-only URL; owner decision 2026-11-27: the copy is the first cutover step, no separate
   rehearsal). Check: report has no problems; the two MedMCQA staging tables are the only
   Postgres-only tables. Load the rows into the remote database (export `d1-copy.sqlite` as SQL
   inserts and execute them; guards are not installed yet, so history is not re-judged).
5. **Guards.** Apply `0002_content_guards.sql` and `0004_review_guards.sql`. Check: both apply cleanly.
6. **Counts.** Compare row counts per table between Postgres and remote D1. Check: all equal.
7. **Deploy the Worker.** Set secrets (`wrangler secret put SUPABASE_SECRET_KEY`, `RESEND_API_KEY`,
   `MLOS_WATERMARK_SALT` with the same value as Supabase, else future watermarks change), add vars
   `MLOS_RENDER_HEALTH_URL`, `MLOS_CLOUDFLARE_EDGE_HEALTH_URL`, `MLOS_ALERT_FROM`, then
   `wrangler deploy -c wrangler.content.jsonc`. Check: `GET /content-api/me` signed out → 401, signed
   in as Admin → 200.
8. **Sign-in lookups.** Apply Supabase migration `20261127120000_signin_lookups.sql` (ADR-167). Check:
   owner learner list loads through the Worker.
9. **Switch the pages.** Set `apiUrl` in `web/cloud-config.js` to the API origin and add it to
   `connect-src` in `scripts/build-pages.js`; deploy the web pages. Check on iPhone and iPad:
   sign in, start a session, answer, Study Now, Vault, Exam simulator, Admin review queue,
   owner console.
10. **Monitor.** Set the Worker cron to `*/15 * * * *` and switch off the Supabase `pg_cron` job
    for `infrastructure-monitor` in the same change. Check: next run records a snapshot in D1.
11. **Unfreeze.** Remove the maintenance notice.

## After (a week of normal use)
- Keep the Supabase tables read-only for one week as the fallback copy.
- Then, with owner go-ahead: drop the MedMCQA staging tables (owner decision 2026-11-27) and the
  moved tables in Supabase, and delete the moved Edge Functions.

## Rollback (any step before 11, or within the week)
Set `apiUrl` back to the Supabase project URL and redeploy the pages; re-enable the Supabase cron
job. Writes made on D1 after the switch would be lost on rollback, so roll back early or copy
those rows back with the same tool in reverse (not yet written; write it only if needed).
