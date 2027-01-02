# Private decisions and transfers | V4 proposal on #702

Staging rehearsal completed using fictional records. Production changes are held. No migration number reserved. See docs/AI_HANDOFF.md for current scope.

The authenticated content Admin path additionally requires aal2 and exact MLOS_DECISION_OWNER_ID. Unset configuration denies access. This tests session assurance, not age of last MFA. No client actor is accepted. GET and POST /functions/v1/owner-api/nmc-preview/question-editor/decision use current private editor source validation and a per-version event head. GET shows up to ten recent receipts. POST pins source, revision, digest, previous head and operation ID. Exact retries at the same version return the original receipt. On uncertain response refresh history before retrying. An inspection never clears outstanding corrections, rights, media, clinical, reviewer or practice holds. The existing preview path is untouched. Original image support remains held.

POST /functions/v1/owner-api/nmc-preview/question-editor/transfer uses the existing assignment planner and one atomic batch. Only one current unanswered held or original assignment can move to an eligible different reviewer. The UI proposes seven days. Recheck the old assignment, no prior answer, matching private digest and no prior replacement at commit. Preserve immutable withdrawal and assignment receipts. Reload after uncertain receipt. The transfer does not require decision storage. No bulk transfer. Same-reviewer restoration is covered by the separate restore proposal. Never fabricate a revision for reassignment.

## Validation and rollout boundary

Run node --test tests/private-question-revisions.test.js, python docs/proposals/v3-4/verify.py and node docs/proposals/v3-4/compatibility.mjs from repository root. Verify hosted D1 statement limits, large manifest scans, environment binding, owner MFA, idempotent retry, write races and private data guard before production. append.sql is a named parameter reference for SQLite tests. Runtime uses positional bindings.

On real iPhone and iPad, test with an isolated fictional batch only. Check owner login, keyboard, rotation, history disclosure, mismatched devices, correction and withdrawal, then transfer an unanswered assignment and confirm old and new queues. Test an interrupted save and an already answered item. Physical tests outstanding. Do not use existing reviewer work as fixtures.

For offline rollback, reverse the patch on a matching tree. For a future rollout, disable owner binding and revert the code, retaining immutable receipts. Never drop storage or undo actual assignments automatically. Separate owner authorization required for migrations, binding changes, merge, deployment and any live transfer.
