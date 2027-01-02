# Same-reviewer access | V4 proposal on #702

Staging rehearsal completed using fictional records. Production changes are held. No migration number reserved. See docs/AI_HANDOFF.md for current scope.

## Owner workflow
In Admin, open the exact held or original question and inspect assignment evidence. For a withdrawn unanswered text assignment, expand Restore same reviewer, enter the reason and confirm the reviewer. Check refreshed assignment state and the access receipt. Existing deadlines remain unchanged, even if overdue. No other assignment is cancelled. This is renewed access to the same assignment. There is no new independent review or fresh evidence. A later withdrawal uses Withdraw restored access. Restored grants cannot be transferred directly. A review that has already received an answer cannot be restored. If the operation is interrupted, reload before considering another action.

## Deployment plan, held for approval
1. Recheck main, migration ordering, open work, active Worker versions and verified encrypted backup. Run protected restore rehearsal with historical rows loaded before installing the append guards. Local empty-schema rollback is not a production backup validation.
2. Review the two additive SQL files. First docs/proposals/v3-4/private-owner-decisions.sql, then docs/proposals/restore/access.sql. No migration number reserved. Only install after owner approval. No content backfill. Verify access and decision tables, indexes, triggers and both views against Rehearsal.txt. Confirm pre-existing counts and no foreign key violations.
3. Exercise the full candidate in isolated D1 with synthetic fixtures. Validate manifest bind limits, query cost on large lists, authenticated actor and MFA, concurrent writes, stale revisions, disabled reviewers, original/held collisions, restored deadlines and browser cache refresh. Test nightly backup and isolated recovery of both new ledgers before enabling writes.
4. Deploy compatible API and UI through the separately approved PR. Bind MLOS_DECISION_OWNER_ID to the verified owner UUID on the content Worker only after storage and authorization checks. No secrets belong in Git. The route requires an authenticated content admin, matching configured owner and aal2. Validate on real iPhone and iPad with fictional accounts. Do not use an actual assignment for a smoke test.
5. Rollback before grants by disabling new actions and reverting code. After grants, stop writes, reconcile open grants, preserve both ledgers and retain grant-aware readers. Removing the owner binding alone does not revoke open grants. Older readers will treat restored grants as withdrawn. Never delete withdrawal evidence or fabricate a new content digest. Roll forward with compatible readers if needed.

## Limits
No hosted migration, CI, physical device, real reviewer action or deployment. The 0029/0030 positions are not claimed. The current API keeps legacy media-applicability checks conservative. Reopened access is excluded from clinical authority, credit, publication and learner evidence. Preview-only reviewer workflows are unchanged.
