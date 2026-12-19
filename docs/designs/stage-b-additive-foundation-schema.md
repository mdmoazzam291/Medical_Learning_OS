# ADR draft: Stage B additive foundation schema

Status: proposed implementation, not applied or approved for merge or rollout. Stage 1 foundation design v1.0 is the accepted design baseline, subject to controlled amendments. This draft introduces no runtime reader or writer, D1 binding, workflow or operating dependency.

## Decision proposed
Keep the existing NMC inventory and canonical catalogue. Add seven Stage B tables: source appearances, source change events, indexed event membership, exact demand links and their lifecycle events, question-to-task bindings and their separate lifecycle events. The applied migration trail is unchanged. See the draft SQL for exact identifiers and constraints.

A stable placement ID and revision carry scoped NMC provenance. A task ID is the canonical tuple of concept ID, aspect, controlled task, reviewed context and evidence channel. More than one placement can describe a task, and more than one distinct task can belong to a concept. Count shared tasks once across conventional subject and integrated concept projections. Only reviewed named MCQ links enter the MCQ denominator. Do not infer clinical performance, mastery or family novelty. Existing objectives, lessons, classifications, readers, attempts, exam records and learner data are not modified.

Source split/merge/withdrawal records remain intact. Indexed membership is generated in the same statement, removing the prior per-reference scan of all unrelated changes. Lifecycle versions do not fall back to an older publication following withdrawal. Item bindings compare bounded private semantic material, so even a same-version stem/options/key edit can suspend structural eligibility. Projected reads do not return this material. An old binding or a restored current row is not a valid assessment-delivery token. Prospective delivery enforcement remains separately gated.

## Task identity correction (PR #664)
The insertion constraints reject equivalent escaped JSON spellings, raw NULs in context, and embedded NULs in task codes. Context remains a compact JSON array of sorted, unique, restricted ASCII tags. Existing valid identities, limits, task key formula, and subject placements are unchanged. Distinct contexts and evidence channels remain distinct. Consumers must count distinct task IDs after filtering the scope, not sum subject totals.

The pre-correction regressions reproduced both the context alias and the embedded-NUL task-code bug. The original SQL and reproductions are retained privately. Corrected draft SQL SHA-256: `fe525137ed6ba17336dd793765799fa93df8f3a90dc2ef4bfabddff03abefd47`. Hosted D1 rehearsal and delivery authority are separate gates.

## Deferred extension points
- Recalled PYQs and multiple exam appearances: retain canonical item/version identity; link reviewed appearances through existing exam evidence rather than forking tasks or attempts. Keep the current narrow admission policy until each provenance and scoring path is reviewed.
- Images, audio, video and interactive items: later versioned material manifest should include reviewed asset identities and any format-dependent response rules. Current draft excludes multimedia binding, not catalogue storage.
- Multiple-correct or partial credit: new reviewed scoring contract and versioned response shape, not overloaded single-option keys. An applied constraint changes only through a subsequent safe migration.
- Additional accepted concepts: reconcile the existing Admin and catalogue identity projection before admission; no second identity registry.
- Non-MCQ evidence: preserve exact task and evidence-channel identity; future externally observed performance, simulation, retention and transfer require their own validated criteria, never inferred from MCQs. Do not add duplicate learner models.
- Both presentations remain read-time projections; do not couple UI routes or system classification to evidence identity. Task/context vocabulary normalization and historically reproducible cross-object snapshots require later review.

## Before merge and separate migration approval
A draft PR is not authority to merge or operate. Require independent diff review, green applicable CI, explicit owner merge approval, and a fresh check of base/migration number and deployment effects. Missing runtime, scope and credential authority are not solved by a green schema test.

Before applying: separate owner approval naming target and exact immutable SQL checksum; verify actual migration ledger and database identity; rehearse with fictional legacy-shaped data in an approved environment; prove additive compatibility, quota headroom, error rollback and recovery; capture an authorized backup/recovery checkpoint without exporting learner data; verify standard owner roles; leave new routes, writers and readers disabled. Plan rollback by selecting the legacy path and preserving revision history; use a later corrective migration, not modification of applied SQL. Actual staging/hosted D1 behavior and row accounting remain separate evidence.

## Portability record
The sole coupling-baseline addition acknowledges the new SQL under the existing Cloudflare D1 path. It does not add a binding, service, credential, permission or runtime dependency. The migration uses SQLite tables, indexes, JSON and triggers; retain canonical IDs and snapshots outside provider-specific routing. Future export/restore testing must include the new history and validate derived membership before any actual rollout.
