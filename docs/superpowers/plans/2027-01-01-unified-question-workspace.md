# Unified Admin Questions Implementation Plan

Goal: put existing recalled and first-party draft inventories in one Admin Questions workspace without duplicating storage or release rules.

- Existing recalled category and management panels remain unchanged beneath a Recalled PYQs toggle.
- Original QBank uses the existing Admin-only batch and list contracts; load only a chosen batch, show live entry counts, filter by subject, assignment state and ID/preview text, paginate the loaded list. Unavailable records remain visible. Batch IDs are provenance, not medical flags; technical assignability is not approval.
- Direct per-record and per-batch review links reuse the existing exact-digest and explicit confirmation workflow. Exact ID focus never submits an assignment; no new approval, publication or learner authority.
- Test malformed/mismatched responses, stale results, unknown state, category selection, mobile navigation, no automatic writes, and existing review flow. No schema changes, production data access or imported question content in git.
- Run focused tests, full suite, check, build, synthetic browser. Review privacy and branch triggers before any draft PR; merge and deployment require explicitly named owner approval.
