# Question Bank V4.1 — bounded follow-up candidate
Base: deployed V4 PR #703, main 6b0abdd3fe512ca1ab859920039f7871345eabe8. Owner requested follow-up for the remaining unification gaps. No production or remote writes in this run.

## Operational changes
- Browse, Review and Release now read a bounded server page across original private imports via GET /nmc-preview/original-review/bank. Inputs: importId (optional exact scope), search (ID/current 240-character preview), subject, afterBatch and afterId (paired). Response original-owner-bank-v1 carries privateOnly=true, publishesToLearners=false, items, scanned, next. No more four-loaded-batch UI limit. Up to 25 candidates from at most four batches are projected through the existing exact target validator; status filtering is still page-local, so empty sparse pages can have a next cursor. Combined Recall/Original page progression never fetches the whole corpus to mobile. Previous page cursor stack survives detail close; incomplete lane read halts forward navigation. Counts are scoped page counts, not global matches. SQL searches JSON manifests; an indexed normalized discovery model is not added.
- Reviewer history defaults to All reviewed questions. Existing authenticated GET /nmc-preview/recalled-reviewers/history?reviewer=…&lane=all returns owner-reviewer-timeline-v1: at most 40 completed receipts descending by stored recordedAt, then lane and descending assignmentId. Cursor is the JSON triple [recordedAt,lane,assignmentId]. Existing single-lane contracts, review criteria and exact historical drill-down are unchanged. Numeric IDs can collide across lanes; no cross-lane join or automatic public credit. The exact historical study version inspector remains read-only, with no stale Edit shortcut. A timeline is a projection, not a new review record or approval.
- Clarify private text practice versus eligible Admin-preview subject practice. The private simulation writes no learner attempt. No image-dependent practice eligibility is added.
- The restore checker now pins the two previously separately approved V4 SQL definitions (see below), requires all explicit ledger objects, triggers and effective access views, and rejects missing, weakened or altered definitions. This is offline verification only, not new DDL.

## Installed schema reconciliation (from prior V4 deployment receipts, not a live re-audit)
The following SQL files were separately applied before #703 deployment. Do not reapply them or assign migration numbers without separate reconciliation of the actual production schema and migration ledger.
- docs/proposals/v3-4/private-owner-decisions.sql — sha256 1b627a84253c854eee613538b97153107ea299dc4c7c9d2926ff0ef3811414e3
- docs/proposals/restore/access.sql — sha256 9611947bea509fe37d04c41125c693f2072c8958c198dabe0dc154287d1e8225
The backup checker requires these after the 0025–0028 chain. A fresh verified encrypted backup of the installed V4 schema is a separate operational approval before further durable changes. Physical restore into a hosted system is not authorized.

## Closure matrix
| Area | This candidate | Remaining |
|---|---|---|
| Inventory/search | Global bounded original preview discovery and cursor | Indexed search, exact filter totals, exact-version/readiness filters and snapshot consistency under concurrent editing |
| Viewer/editor | Shared in-context shell from V4 preserved | Authenticated physical device acceptance; not all legacy entry points are migrated |
| Admin practice | Explicit private simulation vs eligible preview subject practice | Mixed collection session and secure stimulus delivery for image-dependent items; no learner evidence |
| Reviewer assignment | V4 unified roster/desk and existing lane-specific writes preserved | Bulk assignment/return parity across lanes, preview 500-item cap and selected exact-version guard for initial assign |
| Reviewer dashboard/history | Chronological owner timeline; exact lane drilldown | Reviewer-side aggregate device delivery and receipt visibility, in-progress/overdue parity |
| Owner decision | V4 private ledger and preview check unchanged | Common decision/readiness projection, correction resolution, separate clinical/rights authority |
| Media | Existing exact candidate comparison preserved | Verified nonclinical applicability procedure, original media delivery, image-backed release remain held |
| Publication | Existing text-only recalled-preview explicit gate/undo preserved | Held/original individual publication design requires separate review; release tray limit 500 and practice subject limit 800 not expanded |
| Recovery | Exact V4 schema guards in offline verifier | Production fresh backup / restore check and formal migration registry reconciliation |
| Saif | No assignments or reviewer access changed | Actual authenticated reviewer device confirmation. Any real return is separately authorized and must exclude answered, superseded or other reviewers' assignments. |

## Boundaries
No schema proposal applied, production writes, real content inspection, owner/clinical approval, release, remote push, PR or deployment. V39A HOLD, V47 paused, Corrected H, H50 sealed, C6.7 disabled, Stage A/B intact. No new database or duplicate question bank.

## Rollback / next approval
Offline: revert this focused commit on its isolated branch. No data rollback is needed. After remote approval: reverify current main, exact candidate, main-only build triggers; draft PR with fictional CI only. Named owner approval needed for merge/deployment, then verify exact deployed routes and signed-out denial plus owner/device confirmation. Separately approve the encrypted backup on the deployed verifier; no migration rerun. Keep future authority architecture and live assignment operations separate.

## Local verification
- Final npm test: 2,520 tests total; 2,471 passed, zero failed, 49 existing skips. Synthetic cases cover sparse pages, later imports, current revision projection, lane ID collision, independent receipt inspection, cross-user denial, cursor continuity and weakened schema definitions.
- npm run check: passed syntax, draft catalogue, ADR ledger, credential-pattern, private-data and portability (14 services, 352 coupling locations).
- npm run build:pages: passed, 257 files.
- Mocked Chromium content-coverage-browser-check: phone 390x844, tablet 820x1180, desktop 1440x1000, passed shared inventory, sparse original cursor and Back, timeline receipt inspection, assignment desk, shared editor and immutable image candidate. Initial browser run caught a renamed practice label expectation; corrected test and reran successfully.
- Mocked Chromium original-review-browser-check: phone 390x844, tablet 820x1180, desktop 1280x800 passed. No physical iOS Safari or real authenticated production checks; no hosted CI yet.
- Read-only original search uses JSON scan and bounds response/projected batches, not proof of indexed corpus-scale performance. Timestamp order uses the existing stored UTC event strings. No snapshot guarantee across concurrent edits; refresh if changing inventory.
