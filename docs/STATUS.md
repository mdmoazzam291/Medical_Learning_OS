# V4.3 local candidate — 2027-01-02
Held reviewer assignments have exact snapshot media-reference filtering with bounded pages, per-reviewer/subject selection and honest labels. Full fictional suite 2485 pass, 49 skips, zero failures; Pages build, static check and private-data guard pass. Physical/browser verification pending; no remote or production changes.

# V4.2 local candidate — 2027-01-02
Preview assignment pagination (503 fictional assignments traversed), transaction-time exact reviewer/current unanswered guard, closed/unagreed reviewer prompt-image check, safe private media/detail retry. Final tests 2,482 passing, 49 existing skips, zero failing; static/build/private-data checks passed. Browser executable unavailable; physical iOS pending. Post-V4 backup remains owner-held, no new backup or schema activity. Local only; see QBANK_V4_2_COMPLETION.md.

# Question Bank V4.1 offline candidate — 2027-01-02 14:50 UTC
Global original preview discovery in bounded pages, chronological owner reviewer receipts over all three lanes, private practice label clarification, and V4 restore schema guard. See QBANK_V4_1_COMPLETION.md. No live changes. Final local tests: 2471 passed, 49 existing skipped, zero failed; check and 257-file build passed. Fictional Chromium phone/tablet/desktop checks passed. Physical iOS and hosted CI pending.

## Admin watermark appearance only • 2027-01-02
Branch ux/admin-sage-themes from 463bb054 (#701). The Question Bank intake panel has a collapsed pair of static light/dark illustration samples. The current label tracks the existing root appearance. No upload or permission reads, branding application, new preference, API, data writes or learner changes. Remaining watermark work deferred. Two targeted Node tests and JS syntax passed locally. Check appearance changes and wrapping on iPhone and iPad before release. No merge authorized.

## Light Sage presentation pilot (2027-01-02)

Branch ux/light-sage-presentation, based on main at 64e3b539 (#699). Opt-in Library note decoration only. No live authority provider, real branding, deployment or publication. Preserve source credits and the existing trace layer. A trusted host must independently verify exact-version, role and source permission. Other placements are synthetic fixtures only.
Nine focused tests passed in a partial checkout, including malformed permissions and duplicate prevention. Full CI and physical Safari checks remain pending. Next owner check is iPhone/iPad preview, then review the permission source before any live wiring. Keep the PR draft. No merge authorized.

## 2027-01-01 — Admin Question Bank V2 simplification (offline only)

- Read-only Browse + targeted missing-registration, unassigned and decision shortcuts; Review owns private assignment and reviewer team; Imports owns primary validated intake and narrowly separated repair/preview tools. Release decisions are deduped by exact version and current private reviews only. Existing legacy non-persistent Admin text practice remains behind advanced disclosure.
- Current exact preview detail resolves only an actual current Admin-preview version; held/original direct detail uses existing owner reads and full editor. Historical private receipt drill-down uses immutable assignments and exact digest; no historical media bytes exposed. Existing release, source/rights, medical review, version, media and learner gates unchanged. External QBank stays validation-only pending its own supported review workflow.
- Local branch only. Exact code full suite: 2419 passed, 49 existing skips, 0 failures. Final static/credential/private-data/portability check and 239-file bundle build passed; no remote change. Synthetic browser fixture prepared, local Chromium binary missing.

## 2027-01-01 — Reviewer history media display (offline correction)

- Reproduced missing question/explanation media: the Admin history inspector discarded the image references, proposed key and explanation returned by the exact-version read. It now displays the full private inspection in the selected receipt, with authenticated, current-version/slot-scoped images and explicit missing/stale image notices. The existing media verification and release holds remain unchanged. No schema or hosted data change.
- Local synthetic tests 2,411 passed, 49 existing skipped, zero failures after correcting a hard-coded radius token. Check/build passed; browser regression added for phone/tablet/desktop, local Chromium executable unavailable (exit 127). Browser CI and actual owner iOS verification still required.
- Additional pre-merge check: catalogue permits 20 media slots per role; existing protected preview-media endpoint serves only positions 0–5. Larger records now retain their text and mark unsupported slots unavailable instead of rejecting the whole inspector. New regression passed. No endpoint expansion.
- Follow-up audit: Browse advanced legacy tools duplicate intake/assignment and subject browsing; Review has two work queues grouped by authority lane; Release has a partial inspector plus full version editor and private work-queue duplication. A unified full question inspector and action routing are recommended, not implemented here. External intake is separate from the original-only listing; do not relabel third-party content as original. Preserve exact historical receipts, version-specific review, and publication gates.

## 2027-01-01 — Single Question Bank Admin menu (candidate)

## 2027-01-01 — D1 backup verifier compatibility
- Backup #38 failed appropriately on an outdated expected held-review schema after 0027. Proposed verifier reconstructs all exact 0025–0027 objects and, when checked into main, 0028; no production migration or backup retry until separately reviewed.

One Admin Content entry replaces the three duplicate navigation labels. Browse, Review and Imports remain internal tabs; old review/import URLs remain usable, and the established other-content uploader is linked from Imports. Existing private assignment, publication and learner gates remain unchanged. Local 2,375 tests passed, 49 skipped; check/build passed. Actual new browser checks pending hosted CI (local Chromium unavailable).

## 2027-01-01 — Explore v2.1 Final production replacement (local candidate, not pushed)

- Branch `feat/explore-v21-final` from main `b79ee63` (PR #683). Owner authorised replacing the live Explore page and merging if safe; this step is local implementation only — no push, PR, merge or deploy yet.
- `web/explore.html/css/js` keep the Gen-Z particle page, honest beta disclosures, exact footer, canonical/indexable head, `/web/account.html` CTAs, site icon and Pause/reduced-motion. Added: 19-subject MBBS atlas (Pre-clinical 3, Para-clinical 5, Clinical 11) with phase filters, search, Concept → Question → Explanation → Your note → Due review detail path, prev/next, explored tracker, NEET-PG/INI-CET lens toggle and arrow-key navigation; modules section (Study Now, QBank, Exams, NeuralVault, Progress) mapped to that path; review-gate strip (reviewed pool still building, empty shown empty, educational use only, not a clinical service).
- Visitor Practice 5: new anonymous `GET /public/visitor-practice` in `src/server/content-d1-api.js`, before the Admin gate. Published questions only (`status = 'published'` via `catalog_questions_status`), primary concept/subject join, ranked by approved review count then `published_at`, bounded at 50 candidates, shuffled to 5, sanitised fields only (stem/options/key/explanation/concept/subject/provenance kind+exam+year), options/key validated, `Cache-Control: public, max-age=60, stale-while-revalidate=300`, `Vary: Origin`, existing allowed-origins CORS, in-memory 60/min per-IP rate limit (429). Held/Admin-preview/draft/in-review/verified/retired rows can never be returned. The page shows honest empty slots when fewer than five published questions exist or the fetch fails; there is no seed/sample question.
- Verification: focused explore + visitor-practice tests pass; full `npm test` 2,367 pass / 0 fail / 49 skipped. `npm run check` passed (syntax, draft catalog, decision ledger, credential pattern, private-data, service portability). Browser viewport audit unverified locally (no Playwright/Chromium); CI browser job remains. No migration, no content or learner-record change, no publication.

## 2027-01-01 — Unified Questions workspace (candidate)

Admin Questions gains separate recalled and first-party original tabs, read-only private batch inventory and review progress, search/subject/state filters, and exact-record review desk links. It does not change approval authority, stored content or learner visibility. No migration needed. Candidate remains subject to exact-head CI and explicit owner merge authorization.

# Status

## 2027-01-01 — Unified Question Bank workspace v2 (candidate)

Shared Browse, Review and Imports navigation; bounded recalled and exact original batch views, scope-safe private assignment drawer, separately reported original reviewer workload and existing validated import engine. Existing release and source authority gates are unchanged. No schema or data changes.


## 2027-01-01 — Private original Question Bank review (proposed implementation)

- User requested private review of first-party original drafts without catalogue promotion. Isolated base `5922d06fc7fae0be0c23a6dd6d6d46b6258acb6f`; branch `feat/original-draft-review`. No actual content or reviewer identities in repository, no production mutation.
- Existing Admin/MFA content Worker and Founding Reviewer session gates are reused. Original library imports stay in `draft`; only original-origin (empty origins) records are selectable, with exact import digest, immutable per-item snapshot and existing reviewer account. Recalled source identities, platform/third-party imports, catalogue collisions and competing import IDs fail closed. No automatic rights, medical, assessment or publication decision.
- Proposed additive migration 0026 creates two private ledger tables (assignments and append-only answer/verdict/withdrawal events), two indexes and four immutability triggers. No mutation of 0025 or earlier tables. The UI adds original mode to the same private desk/linked reviewer page; the proposed key and source details are withheld until that reviewer's answer is stored. Scope is selected exact items, up to 25 per request; explicit private assignment consent.
- Fictional validation: focused adapter + actual signed-token HTTP tests, recovery replay and prior recalled regression pass; role-specific and snapshot guards; full repository suite and build performed; phone/tablet/desktop synthetic browser exercises actual original-review UI with mocked endpoints. Not real clinical review, private-data leak probe, physical Safari, real D1 concurrency, production restore or reviewer assignment. The current Admin combined recalled stats continue to cover recalled lanes only; original review has separate private queue and evidence.
- Rollout gate: exact reviewed candidate and CI, a current encrypted backup + recovery bookmark, approval to apply only migration 0026 (schema objects and empty ledgers verified), then separately approved merge and automatic Worker deployment. Read-only post-check: existing imports, recalled records, catalogue and prior review history unchanged; original lanes private; no actual reviewer assignment or learner release. Verify restore schema/digest and authorized reviewer custody before actual assignment. Rollback: restore previous Worker builds without dropping ledger or altering existing imports. New tables remain private on rollback; retention/erasure handling is a separate operational obligation.

Current state and recent entries. Entries up to 2026-11-17 are archived in [archive/STATUS-through-2026-11-17.md](archive/STATUS-through-2026-11-17.md) (unchanged). Add new entries at the top of "Recent".

## Current state — 2026-11-19
- NMC foundation complete for the subject-competency scope (ADR-138): registry @28, Admin learner preview browses by subject and by concept (2026-11-19).
- NMC foundation source accounting (2026-11-17): registry @24, 2,865 draft objectives on 1,544 concepts, 2,633/2,634 NMC rows linked (PS9.2 deleted officially). No clinical or faculty review (owner skipped it); no learner activation; no question import.
- Concepts: 1,543 accepted private identities; subject revisions supported and applied to 328 concepts.
- Syllabus checklist functions read current identities (migration `20261117150000`).

## Recent

### 2026-12-31 — Per-reviewer assigned/reviewed/pending stats in Admin
- Admin › Reviewers cards previously showed Study-preview work only (e.g. 1 of 90 answered), excluding held-draft assignments entirely. `listReviewers` now also returns grouped held-ledger stats (migration 0025 tables, fail-soft when absent) and combined totals: assigned, answered, matched key, assessed (verdicts by type), pending (awaiting answer / awaiting verdict), overdue, last activity, and per-subject breakdowns for both Study preview and held drafts. Definitions are shown in plain labels on each card; denominators reconcile (assigned not withdrawn; Study closed broken out). Grouped D1 queries only, no draft-document scans; same Admin+MFA owner gate, no assignment or learner-publication change.

### 2026-12-31 — Assign all held drafts button in Admin Reviewers (local, not pushed)
- Owner found no assign-all action in Admin: Reviewers only had Assign questions (preview pool) plus a link to held-review. Added a prominent **Assign all held drafts** button next to Assign questions in Admin › Reviewers, opening a dialog in Admin itself: reviewer selector (defaults to Dr Md Moazzam when present), subject filter (blank = all subjects), due days, Preview count (total/already/remaining by subject), explicit private-review authorisation, then chunked resumable idempotent assign-all reusing the held-review owner routes and snapshot/lock guard. Private only; learners see nothing; existing Assign questions unchanged; no migration.
- Post-import: question upload previously ended at a summary/receipts with the promote button buried in the release tray. Added an "Imported — next step" panel with counts and two clear actions: **Release to Admin for review — move into Study screens** (existing promote, Admin preview only) and **Make assignable to reviewer — assign all held drafts** (opens Admin › Reviewers assign-all dialog via one-time flag). Manifest import receipt now also links to Admin reviewer assignment / held assign-all. No learner publication.
- Prepared locally only; no push/merge/deploy/production assignment in this step.

### 2026-12-31 — Select-all mid-run guard (PR #678 review fix)
- CodeRabbit flagged that changing subject/reviewer/due controls during a select-all run could redirect later chunks to a reviewer never previewed, because each chunk re-read live controls. Fixed: previewed subject/reviewer/due days are snapshotted and frozen at run start (`web/held-assign-all-run.js`, registered in public surface), every chunk body and receipt is checked against that snapshot, and subject/reviewer/due/authorisation/select-all/preview/assign/filter controls are locked during the run. Regression tests simulate changing every control mid-run and a mismatched-reviewer receipt. Private only; no learner publication, no migration change.

### 2026-12-31 — Select-all held drafts for private reviewer assignment (local, not pushed)
- Owner asked to make every held question available to assign to a reviewer. PR #677 held-review had only per-question selection capped at 25; this adds select-all in the current subject filter (blank = all subjects) with preview total/already-assigned/remaining by subject, reviewer + due days + explicit private-review authorisation, and chunked server assignment (100/request, cursor, resumable, idempotent). Catalogue and practice-eligible drafts are excluded; unavailable/withdrawn drafts are skipped and reported; nothing is published to learners and per-question assignment is unchanged.
- No schema/migration change (uses migration 0025 ledger; rollout still gated on 0025 application/merge decisions for #677 surface). Focused held/auth tests pass; full `npm test` 2,335 pass / 0 fail / 49 skipped; `npm run check` pass. Browser surface not verified locally (Playwright unavailable); hosted CI pending after push approval.

### 2026-12-31 — PR #677 UI compatibility follow-up
- Corrected the dedicated review page to use the existing early appearance boot, adjacent API preconnect and dual theme-color metadata, including mobile viewport convention. The preceding full hosted suite had 2,332 passes, 2 failures (the exact two UI conventions), 49 skips; signed-token Admin/MFA/reviewer tests and all three ledger tests passed. All three targeted UI regression checks now pass locally. Full exact-head rerun required.
- Scheduled pre-migration D1 backup run 52877340385 succeeded (SQL export, disposable restore count 126 tables / 26,584 rows, upload at 06:47 IST). This is not a post-0025 recovery test or independent confirmation of current media inventory. Production schema check confirmed four new tables absent. No production mutation, deployment or merge.

### 2026-12-31 — PR #677 safety follow-up (not merged)
- Initial hosted check failed on two unregistered, reviewed integration markers. Registered only the new D1 migration and existing Auth adapter use, with explicit backup/restore/retention gaps; no checker weakening. Whole-D1 backup exports all tables, but real migration/restore and R2 byte parity remain unverified.
- Added signed-token endpoint tests (hosted run pending) and stale reviewer-view suppression; 3/3 local fictional ledger tests passed, including SQL replay, exact evidence, FK integrity and withdrawal preservation. No production migration, merge, deployment or writes. Keep private review separate from catalogue and learner access.

### 2026-12-31 — Private held-draft review (proposed, not deployed)
- Latest read-only production baseline reported 4,851 uploaded drafts, 4,761 held and 90 existing Admin-preview questions, zero published. New owner-only pagination and separate private reviewer assignments do not promote drafts or change eligibility. Existing catalogue review remains separate.
- Additive migration 0025 creates immutable assignment snapshots, blind answers, review evidence and withdrawal events. Exact reviewer authorization and media SHA-256 checks fail closed. Assignments require explicit selection (maximum 25) and active, agreed reviewer. No automatic assignments.
- Two focused fictional SQLite tests passed, including no catalogue or draft mutations, reviewer isolation, duplicate receipts, revocation, stale snapshots, media roles and byte mismatch. Full hosted CI, endpoint authorization tests, physical mobile UI, backup/restore/retention coverage and rollout preflight remain pending. No production writes, migration or deployment.

### 2026-12-30 — Private quick intake (PR #675, pending CI/rollout)
- Reconciled with main after PR #676 (`8fe3b76`), which deployed migration 0024 and the indexed draft image reference lookup. Production parity at that checkpoint was 1,291/1,291 reference rows, zero missing or extra; no content intake performed by the engineering change.
- Quick intake adds exact-ID inspection and a separate strict held-only staging route: Recalled/recovered_held, no practice eligibility, concepts, or explanation images. Image path checks use migration 0024 indexes; shared, flagged, catalogue-bound, mismatched or orphaned assets stop the operation. Original bytes are SHA-256 checked and R2 creation is conditional; D1 registration is insert-only. Exact matching objects and drafts are no-ops.
- No automatic write retries or cleanup; D1 and R2 are separate systems and ambiguous outcomes require read-only reconciliation. An exclusive intake window, authenticated Admin, quota headroom, original source/role evidence, R2 contract validation and inventory/release audits remain independent operational gates. No learner activation, publication, schema/config change, or protected hold clearance in this PR.
- Focused local tests with synthetic fixtures: 12 passed (including migration 0024 integration). Full exact-head CI and deployed contract verification remain pending.

## 2026-12-30 — Bound recalled image reference scan (feature branch, not merged)
- Admin image upload/status no longer scans every recalled draft document: migration `0024_recalled_draft_images.sql` adds an indexed derived draft-image table with backfill, an asset-path index on catalogue images, and database triggers maintain image references atomically with each draft insert or document correction, including inserts by the old Worker during rollout. Referenced semantics stay draft-document OR catalogue; first uploads, replacement guards and status counts are preserved in fictional SQLite tests.
- Migration is not applied and the branch is not merged or deployed. Before rollout, verify a recoverable backup/bookmark, stop concurrent intake, apply `0024` before deploying the code, and check the derived index by exact two-way comparison against source documents. Triggers are installed before backfill and maintain old-Worker inserts during the migration window. Keep intake paused until deployment and read-only parity verification finish. Never use a count alone as parity evidence.

## 2026-12-29 — Bound recalled draft practice read cost (isolated branch)
- The private Admin summary projection avoids the unused current-identity label view and skips correlated validation lookups for held rows; list inspection preserves labels and reasons, detail is unchanged. Stored holds, eligibility rules, publication and all learner state remain unchanged.
- Four fictional SQLite tests pass; synthetic original/candidate output parity passed. Full CI and independent review pending. No migration or production deployment from this branch.

## 2026-12-27 — R3E recalled draft practice safeguards (draft PR #673)
- The Admin draft list, detail and subject counts now derive practice readiness without changing stored intake flags, draft documents, review history or catalogue state. A supported primary relationship, consistent links, valid stored document, complete/key-supported record and usable stimulus are required. Image-bearing drafts stay inspectable but not answerable in this legacy pilot (it renders no image bytes); image-backed catalogue release remains independently held. Missing explanation is still a separate promotion/teaching issue, not a new draft-only key-practice condition.
- Held records remain available via the existing include-held control; answering and feedback are disabled. Superseded async subject/detail requests cannot restore a stale displayed question. No migration or automatic promotion.
- Fictional regressions reproduce the prior unsafe pool and cross-subject response; 74/74 focused checks passed locally. Hosted CI on the updated draft is required. Full archive scale, actual D1/R2 behavior and physical Safari remain unverified. Counts use bounded 250-row reads and existing subject listing remains capped at 800.
- PR #673 stays draft; no merge, deploy, import, publication or activation without owner approval.

## 2026-12-27 — R3 recalled intake integrity (local candidate only)
- Base main 69bcf41e835ebb385f7fe915b6f65e6be5c8fc85; branch fix/recalled-import-integrity-r3. No remote push, PR, merge, deployment, data or schema changes. R2 archive 189/189 checksums reproduced.
- 59/59 focused tests, 12/12 R2 standalone guard tests, historical failure retained. R2 supplemental 3/3 and HTTP boundary 18/18; npm run check PASS. Source-only broad suite 2,096 passed / 64 failed / 28 skipped (2,188); omitted fixture dependencies and one unrelated assertion remain. Build blocked by omitted data; browser hardware unavailable. Additional local evidence in private R3 package. Exact-version source gate restored in proposed ADR-257; image-backed release held. Deployment gate HOLD.

## 2026-12-27 — Explore Medretica design comparison lab (`/web/explore.html`)
- Branch `feat/explore-medretica-lab` from `main` `bab76ae`. Not merged or deployed to production (HTML/JS/CSS changes require the owner's explicit go-ahead naming the PR).
- Added a standalone, `noindex` live comparison page at `web/explore.html` (`web/explore.css`, `web/explore.js`, registered in `scripts/public-surface.js`, omitted from `sitemap.xml` and global navigation; `web/services.html` left untouched).
- Preserves all approved `web/services.html` copy and disclosures verbatim, uses canonical `/web/medretica-mark.svg` and `/web/medretica-fold.svg` CSS masks plus shared Lucide icons from `web/icons.js`, and provides live toggles for 3 palettes (`Obsidian`, `Cobalt Atlas`, `Sage`) × Dark/Light, `Pause motion`, and 3 interactive 3D motion options (`1. Glass Depth`, `2. Scroll Stage`, `3. 3D Book` zero-dependency Canvas demo).
- Hardened for strict CSP (`style-src 'self'`, zero inline `<script>`/`<style>`/`style=`/`data:` URIs, zero `!important`, zero literal `z-index`, zero hex outside tokens, `content-visibility: auto`, `prefers-reduced-motion`, `forced-colors`). Fixed CSS comment stripping in `tests/explore-page.test.js` and caught/fixed `.exp-hidden` cascade order (`.exp-root .exp-hidden`) plus single-line desktop `.exp-mode-note` pill alignment during visual inspection.
- Verified: full `npm test` (2,287 pass, 0 fail, 49 skipped) and `npm run check` (pass) before the 2-line CSS polish; re-ran `tests/explore-page.test.js`, `tests/css-health-ratchet.test.js`, and `tests/csp-no-style-attributes.test.js` (5/5 pass) plus live strict-CSP Chromium verification against `scripts/serve.js` (0 CSP violations, 0 console/page errors, 0 bad responses, 0 horizontal overflow at 1280/768/390/360px, all 3 3D modes, palettes, Dark/Light, tabs, FAQ, mobile menu `Escape`, reduced-motion badge visibility, and forced colors). Not run: WebKit/Safari, real phone hardware, screen readers, and deployed Cloudflare Workers preview URL until the PR builds.

## 2026-12-26 — Public and signed-out page audit fixes (Group 1)
- Branch `fix/public-pages-audit` from `main` `d5f71cb`. Merged as #667 (`bab76ae`).
- Locked down `web/content-import.html` when signed out (`#stage-fieldset` starts disabled, enables only after `/imports` succeeds, shows sign-in note); added favicons to `web/content-import.html` and `web/concept-http-check.html`.
- Fixed `web/reviewer-view.js` signed-out **Sign in** link (`.button` → `.primary.action-link`).
- Added `<meta name="robots" content="noindex">` to `admin`, `review`, `content-import`, `retention`, `retention-origin`, `oauth-consent`, and `offline`; extended `robots.txt` disallow rules; extracted shared `scripts/not-found-page.js` and emitted `404.html` in `scripts/build-pages.js` (updated `tests/cloudflare-pages-build.test.js`).
- Finished `web/nmc-catalogue.html` (footer, meta description, `color-scheme`, canonical/OG, manifest, status-bar tag, `pwa-register.js`) and styled the `?view=integrated` signed-out state as a `.panel.guest-card`.
- Raised shared public header targets (`brand`, `Explore Medretica`, theme toggle, menu button) and `offline.css` `.retry` to ≥44×44px; cleaned up signed-out wording (`review.js`, `retention.js`, `plans.html`, `services.html`, `guest-view.js`); added `og:title`/`og:description`/`og:site_name` across policy pages, `help`, `plans`, and `nmc-catalogue`; added `color-scheme`/`description` on `library.html` and `description` on `workspace.html`; added `help`, `plans`, and `nmc-catalogue` to `sitemap.xml` (updated `tests/search-discovery.test.js`).
- Verified: full `npm test` (2,281 pass, 0 fail, 49 skipped before adding the 5-test regression suite `tests/public-pages-audit-fixes.test.js`, which passed 5/5), `npm run check` (passed after making `scripts/not-found-page.js` comment provider-neutral), and local Chromium checks at 1280×800 and 390×844 across all 12 modified checks (all pass; 0 overflow; 0 favicon 404s). Left untouched per owner locks/decisions: frozen `account.html` baseline, public header menu items, Android APK copy/link, and Render mention in `privacy.html`.

## 2026-12-19 — Stage B additive foundation schema (local draft)
- Stage 1 foundation design is closed. The isolated draft adds reviewed exact-task mapping and source history without changing old readers or records.
- No migration, merge, deployment, ingestion or activation. Draft review is held until non-main preview deployment is excluded or separately authorized.
- [Permanent architectural evolution](ARCHITECTURAL_EVOLUTION.md) records versioned amendment rules; [schema ADR draft](designs/stage-b-additive-foundation-schema.md) is not adopted.


## 2026-12-19 — Reviewer phone reading-area regression (draft candidate)
- Owner recording confirms the question scrolls in a small window. Branch `fix/reviewer-phone-reading-space`, code `5e81644`, base `a1feb8f`: reviewer title/tabs/agreement now scroll in the existing port, Save dock stays accessible, inactive stages no longer reserve Save space. 8 reviewer-view tests pass; new full-chrome browser regression not run because Chromium executable is missing. Await reviewer-specific browser and physical iPhone verification. No merge/deploy or Stage A/B change.
- CI run 50439683137: generic browser job passed, full test job failed only the old tab-placement assertion; corrected it without dropping the non-sticky safety check. 26/26 targeted tests now pass locally; fresh full CI pending.

## 2026-12-19 — Reviewer sections: agreement off the tab row (draft #662)
- Rebased onto `main` `f192214` after #661's squash merge. Agreement commit `e578476` on `visual/reviewer-section-priority`. Not merged, not deployed. The diff from `main` is only the agreement control. To review and History are the only tabs. Your agreement is a button outside the phone scrollport. Spot-check and the save lock stay as they are on `main`. Draft #659 was not touched.
- Verified on this rebase: `npm test` 2,262 pass, 0 fail, 49 skipped; `npm run check`; both Chromium reviewer scripts (loop3 axe 23 states, 0 serious or critical). Not verified: WebKit, a screen reader, a physical phone.

## 2026-12-19 — Reviewer reliability closure (draft #661)
- Code commit `20153c3` on `visual/reviewer-workstation-1` (draft PR #661, not merged, not deployed). A previous account's image still in the DOM is not copied back into the cache. Clearing revokes blob URLs, and a late load after that clear cannot refill it. A stale or closed assignment stays locked until the replacement queue paints. History does not hold that lock, and an older history cannot replace a newer one. Counts stay counts. The key stays hidden until the answer is saved.
- Verified locally: `npm test` 2,262 pass, 0 fail, 49 skipped; `npm run check`; Chromium workstation script and loop3 (axe 23 states, 0 serious or critical). Not verified: WebKit (missing GTK, GStreamer, and related libraries), a screen reader, a physical phone, the on-screen keyboard, a device safe-area inset. The browser scripts are not in CI. Draft #662 stays stacked and separate.

## 2026-12-19 — Reviewer reliability and state isolation (draft #661)
- Code commit `c84dfd8` on `visual/reviewer-workstation-1` (draft PR #661, not merged, not deployed). Saves stay locked until the queue refresh finishes. Drafts stay with the same user, assignment, and question version. A stale Manage response cannot close a newer panel. Under 900px the tab row sits outside the scrollport, so it cannot cover Clear and Agreement stays reachable. Counts stay counts. The key stays hidden until the answer is saved.
- Verified locally: `npm test` 2,253 pass, 0 fail, 49 skipped; `npm run check`; Chromium workstation script and loop3 (axe 23 states, 0 serious or critical). Not verified: WebKit (missing GTK and GStreamer libraries), a screen reader, a physical phone, the on-screen keyboard, a device safe-area inset. The browser scripts are not in CI.

## 2026-12-18 — Reviewer workstation, phone bar clear (draft #661)
- Code commit `200860b` on `visual/reviewer-workstation-1` (draft PR #661, not merged, not deployed). Under 900px the question scrolls inside the page and the save bar is placed with `top`, so Can't judge is not under the bar at scroll 0. A failed image is not requested again. A stale or closed assignment reloads the queue. Other save errors keep the unsaved choice. Counts stay counts.
- Verified locally after those files: `npm test` 2,244 pass, 0 fail, 49 skipped; `npm run check`; reviewer-view and CSS-health tests; a synthetic Chromium check at eight widths and both palettes; axe on 23 synthetic reviewer and desk states, 0 serious or critical. Not verified: WebKit, a screen reader, a physical phone, the on-screen keyboard, a device safe-area inset. The new browser script is not in CI.

## 2026-12-18 — Reviewer workstation, interaction pass (draft #661)
- Code commit `94cd1d4` on `visual/reviewer-workstation-1` (draft PR #661, not merged, not deployed). Same-question redraws keep focus, scroll, typed text and a loaded image. A new question moves to the stem. Save cannot be sent twice while the request is in flight. History filters use fields the history payload already has. Manage no longer covers the roster on a phone. Counts stay counts; the card face says "matched the key".
- Verified locally: reviewer, desk and CSS-health tests passed; a synthetic Chromium check passed at eight widths and both palettes in light and dark. Not verified: full `npm test`, axe, a signed-in device, the on-screen keyboard. The new browser script is not in CI.

## 2026-12-16 — Admin Review Desk (feature branch)
- Code commit `d68cc03` on `feat/admin-review-desk`. Queue-first reviewer workspace, responsive overdue detail and assignment panel, preserved blind-review and approval rules. Not merged or deployed.

## 2026-12-16 — Assign to chosen reviewers (ADR-256, Claude)
- Owner go-ahead 16:57 IST (merge after checks). "Assign to" tick boxes, optional "At most N questions", "Assign questions" on each reviewer card; edited questions skip chosen reviewers who saw the key. Tick boxes in Admin › Reviewers no longer full width on phones. No migration.
## 2026-12-16 — Pending reviewer invites, clearer Add a reviewer dialog (ADR-255, Claude)
- Owner go-ahead 15:38 IST. Dialog keeps typed values, names the email and causes, clears the error on edit; "Save as pending invite" and "Copy sign-up message"; "Waiting for sign-up" list with cancel. Invites link to a reviewer once an account with that confirmed email exists (reviewer page visit or Admin › Reviewers). Migration 0022 applied to production D1; merged as #656 `decdfba` and deployed.
- Verified locally: `npm test` 2,231 pass, `npm run check`, Biome (no new warnings). Not verified: a real sign-up and confirmation in production.
## 2026-12-16 — Reviewer invite wording (Claude)
- Owner "Impliment this" (12:32 IST): the Admin › Reviewers "Copy invite" message no longer suggests creating an account (a reviewer can only be added once their account exists), says "thank you for agreeing to review", walks through the page with its own button labels (how sure, Can't judge this, verdicts with source, explanation rating, Report another problem, Taking a break?), asks not to share questions and points to WhatsApp for help. Test checks each label exists on the reviewer page. No ADR, no migration.
## 2026-12-16 — Reviewer follow-ups merged (Claude)
- #652 merged as `36f785d` (ADR-253, ADR-254); migration 0021 applied first. A CI-found error on leaving Admin › Reviewers was fixed before the merge. Category extras parked on `park/recalled-categories-extras`.
## 2026-12-16 — Category extras parked (Claude)
- Owner "Keep it for future": difficulty, source book and possible duplicates moved off PR #652 to branch `park/recalled-categories-extras` (tests passed there). #652 keeps ADR-253 and ADR-254.
## 2026-12-16 — Bulk withdraw and question categories (ADR-254, Claude)
- Owner's request (01:20 IST). Added to PR #652: "Manage open questions" on each reviewer card (filter, select, withdraw, give more days, reassign); "Questions by category" in Admin › Questions (subject → with/without image, with breakdowns); assign by category. No migration. `npm test` 2,224 pass, 0 fail; `npm run check` and Biome pass.
## 2026-12-16 — Unclear explanation needs a reason (ADR-253, Claude)
- Owner's request (01:08 IST). On `feat/explanation-unclear-reason` from `main` `bb4e30a`: "Unclear" asks what is wrong (five problems to tick and/or a note); the owner sees it in Admin › Questions. Migration `0021_explanation_unclear_reason.sql` not applied. Owner (01:09 IST): keep one open PR and add further edits to it before merging. `npm test` 2,220 pass, 0 fail; `npm run check` and Biome pass.
## 2026-12-16 — Founding Reviewer features PR B: migration 0020 (ADR-252, Claude)
- On `feat/reviewer-features-b`, stacked on `feat/reviewer-features` (#650): can't judge, withdraw/extend/reassign, source in parts, explanation rating, level, away-until, time on question. Migration `0020_recalled_review_more.sql` applied to production D1 on the owner's go-ahead (16 Dec, 00:24 IST) after #650 merged and before #651; verified 4 tables, 8 triggers, 1 index and column `away_until`.
- Verified locally: `npm test` 2,218 pass, 0 fail; `npm run check`; Biome lint; layout check with local Chrome 158: reviewer pages pass (other failures are the known Chrome-build hint widths). Not verified: real devices, production.
## 2026-12-15 — Founding Reviewer features and release rule (ADR-251, Claude)
- Owner's "Yes i approve and build all this" (23:31 IST). On `feat/reviewer-features` from `main` `dd70b55`: release needs a finished review (or keep key with a note); guessed matches go to Needs you; assign preview, load balancing and edited versions to an unseen reviewer; overdue list; Admin › Reviewers redesign (metrics, pipeline, cards, add by email, copy invite/reminder, spot-check, AI vs reviewers); reviewer page redesign (tabs, history with owner decisions, keys 1–9, image zoom, report another problem, source suggestions, trace mark); account-menu link; `/reviewer` redirect. No migration.
- Verified locally: `npm test` and `npm run check` pass; Biome lint passes; layout check run with local Chrome 158: reviewer pages pass except the search-hint width that fails on every page in this Chrome build. Not verified: real devices, production.
- Next: PR B (migration 0020) on a branch stacked on this one.
## 2026-12-15 — Admin › Reviewers view (ADR-250, Claude)
- Owner's request (21:01 IST). On `feat/admin-reviewers-view` from `main` `a29f906`: reviewer controls moved from Questions into a new Content › Reviewers view; Questions keeps reviewer results, "Needs you" and Keep key. Migration 0019 (ADR-249) was applied to production D1 at 20:45 IST on the owner's go-ahead (6 tables, 2 indexes, 10 triggers verified). `npm test` 2,205 pass / 49 skip / 0 fail and `npm run check` pass (Node 22). Not checked in a browser here.
## 2026-12-15 — Founding Reviewers: blind review inside Medretica (ADR-249, Claude)
- Owner's "Implement this" (18:52 IST). On `feat/founding-reviewers` from `main` `3d410ab`: migration `0019_recalled_reviewers.sql` (not applied), adapter `src/adapters/d1-recalled-review.js`, owner routes (`/nmc-preview/recalled-reviewers`, `/recalled-questions/assign-review`, `/recalled-questions/keep-key`), study-api `/reviewer/me|queue|agree|answer|verdict`, release block `review_flag_unresolved`, release-tray reviewer results and "Needs you", Founding Reviewers panel, new page `web/reviewer.html`. `npm test` 2,202 pass / 49 skip / 0 fail, `npm run check` and Biome 2.6.10 lint pass (Node 22 here). Not checked in a browser; not merged, migrated or deployed (needs the owner's go-ahead).
## 2026-12-15 — UI round 4: smooth sections, crossfading appearance switch, steady image frames (ADR-248, Claude)
- Owner's "Implement u1,2,5 and rest save for future updates" (17:03 IST). On `feat/ui-motion-media` from `main` `cb14bd1`: collapsible sections animate (not menus, not the frozen sign-in page; reduced motion and older browsers snap as before); the light/dark and palette switch crossfades over 200ms; question images reserve their space while loading. Parked items with priorities: `docs/designs/ui-backlog-round4.md`. `npm test` and `npm run check` pass on Node 24; all CI browser checks run locally with Chrome match `main` (known local font and avatar differences). Not merged (needs the owner's go-ahead).
## 2026-12-15 — UI audit polish, CSS part (items 5–8, 10–14; Claude)
- Owner's "Do 5 to 15 safely" (14:56 IST). On `polish/ui-audit-css` from `main` `6885092` (CSS, tests and docs only; no ADR): corner scale `--radius-sm/md/lg` per palette (Sage keeps 8/10/12px exactly; Lavender 10/12/16px) on shared components; Study start page joins Home, Vault and Exam on the 1,440px container and policies use `--container-reading`; global z-index values moved to named layers with unchanged numbers; `--text-h3`/`--text-h4` for component headings (same sizes); `text-wrap` balance/pretty; `::selection` in palette colours; button hover only on hover-capable devices; `prefers-contrast: more` strengthens lines and secondary text; a print stylesheet for learner pages. Not taken: #13 (larger fields on desktop) and palette corners on form fields, because ADR-234 fixes fields at 16px text and 8px corners in every palette (CI `browser` failed on the first push for exactly this; fixed in the second). Not changed: the frozen sign-in page (#15 blur), the offline page (already follows OS dark mode), the two theme-colour tags (behaviour already correct), Library workspace width (1,800px on purpose) and Admin Review width. New `tests/ui-audit-polish.test.js`. All 31 CI browser checks were run locally with Chrome before the second push: results match `main` (the field-hint widths in the layout check and the avatar alignment in the navigation check differ in this Chrome build on `main` too). `npm test` 2,194 pass / 49 skipped / 0 fail, `npm run check` and Biome pass on Node 24. #9 (first visit follows OS dark mode) is a separate JavaScript PR.
## 2026-12-15 — UI audit fixes: contrast, concept graph, dead CSS (Claude)
- Owner's "Ok do it" (14:20 IST) for items 1–4 of a static UI audit, checked against `1aaaa87`. On `fix/ui-contrast-graph-dead-css` (CSS, a test and docs only; no ADR): the Exam "current question" outline and the global focus ring move from `#88a940` (2.58:1) to `var(--accent)` / `var(--forest)`; the "review" marker and its legend use `var(--due)`; the Library concept graph uses palette tokens (outlines were 1.27:1 in dark mode); the unreachable `[data-theme=dark]` block in `web/styles.css` and the phone-header declarations the 56px block already overrides are removed, and the phone flyout sits 10px under the 56px header. New `tests/ui-contrast-graph-dead-css.test.js` computes 3:1 for the markers in all four palette/theme pairs. `npm test` 2,189 pass / 49 skipped / 0 fail, `npm run check` pass on Node 24. Not checked in a browser here (CI `browser` and screenshots do that).
## 2026-12-15 — Answer timing on resume and review-found server fixes (ADR-246, Claude)
- Owner's "Fix the bugs if any" (13:20 IST) after a read-only review by another agent, checked claim by claim against `d7afb2f`. On `fix/review-bugs` from `d7afb2f`: resuming an open session restarts the question timer and every answer route caps `durationMs` at one hour (the ordinary D1 answer route had no cap); typed 500 in `scripts/serve.js`; oversized bodies stop being read in `src/server/http-api.js`; edge 503 gets a CSP and an `origin-config` reason; two broken Razorpay doc links fixed. `npm test` 2,185 pass / 49 skipped / 0 fail and `npm run check` and Biome 2.6.10 lint pass on Node 24. Not merged or deployed (needs the owner's go-ahead). Strict Admin MFA left off until the owner confirms enrolment.
## 2026-12-14 — Admin two-factor labels in sentence case (ADR-245, Claude)
- Owner's "Fix it if safe" (22:17 IST): on `fix/admin-mfa-eyebrows` from `ada2cb7`, the two capital eyebrows on the Admin two-factor screens now read "Admin · two-factor sign-in" and "Admin security · step 2 of 2", matching the other Admin labels. Text only. New `tests/admin-mfa-labels.test.js`; `npm test` (2,182 pass, 49 skip without the private NMC copy) and `npm run check` pass locally.
## 2026-12-14 — Research-gate labels follow the Admin wording rule (ADR-243, Claude)
- Merged as #640 `fb1a59f` after check, browser and Workers Builds passed. This completes the data visualisation brief and its three follow-ups (ADR-235 to ADR-243).
- Follow-up (c) of the data visualisation brief, on `feat/research-gate-labels` (from `6832bc4`, after #639 merged). Eyebrows in the research gate and pair preflight become status tokens after the headings (same words), context-only labels ("Research gate", "M11C pair N") go, and block labels become headings. The tests that pinned the labels now pin the tokens and headings.
- Checks: `npm test` (2,181 pass, 49 skip without the private NMC copy) and `npm run check` pass locally (Node 22); `scripts/browser-check.js` and the navigation check passed locally with Chrome.
## 2026-12-14 — Admin console files split, no change in behaviour (ADR-242, Claude)
- Merged as #639 `6832bc4` after check, browser and Workers Builds passed (agent merge on the owner's standing instruction for this brief).
- Follow-up (b) of the data visualisation brief, on `refactor/split-admin-consoles` (from `083b74f`, after #638 merged). `web/admin.js` 34→15 KB, with `admin-research-view.js` and `admin-mfa-view.js`; `web/owner-console.js` 40→24 KB, with `owner-console-format.js`, `owner-learner-admin-view.js` and `owner-content-checks-view.js`. A line-by-line comparison shows only import/export lines, five signatures that gained `state`, and their call sites differ. All five new files are public; the static Admin budget is unchanged (they load with the lazy console scripts).
- Checks: source tests read each console with the modules it imports; the harnesses provide the modules. `npm test` and `npm run check` pass locally (Node 22); the navigation, content-coverage, foundation-objective and concept-drafts browser checks were run locally with Chrome.
## 2026-12-14 — NMC foundation drafts moved out of the public repository to private R2 (ADR-244, Claude)
- Owner request (19:10 IST): the repository is public, so the NMC foundation drafts must stop being publicly readable. Branch `chore/nmc-drafts-private-r2` from `45cda235`. 99 files removed from git (the nine draft layers in `data/` and their per-subject sources in `ops/nmc/{confusions,misconceptions,prerequisites,presentations,recall-prompts}/`); store of record is the private R2 bucket `mlos-foundation-data` (created today), pinned by `ops/private-data/nmc-foundation-manifest.json`; local copy in the gitignored `private-data/` (`npm run foundation-data:pull`).
- Worker reads the registry, Admin preview and "watch out" layers from R2 (binding `FOUNDATION_DATA`) and refuses bytes that differ from the pins; "watch out" now loads only for an Admin. `foundation-data-sync.yml` seeds R2 from the seed commit and runs all tests with the private copy (counts only); `private-data-guard` (every CI event) and `npm run check` fail if a draft returns under any path, name or renamed copy.
- Checks (after merging `main` `083b74f`): `npm test` with the private copy 2,230/2,230; without it 2,181 pass and 49 skip with a stated reason; `npm run check` passes (Node 22). New tests: `tests/check-private-data.test.js`, `tests/foundation-data-script.test.js`, extended `tests/owner-data-pins.test.js` and `tests/concept-watch.test.js`.
- Not removed: git history up to `45cda235`, forks and clones, and the legacy pinned raw.githubusercontent.com URLs still expose the files; only a history rewrite would remove them from this repository (not done). `docs/evidence/` NMC packets (about 550 files) and `ops/nmc/{reviews,specs,receipts}` remain public. `scripts/foundation-objective-browser-check.js` now skips in public CI.
## 2026-12-14 — NMC uploads move to the Import page (ADR-241, Claude)
- Merged as #638 `083b74f` after check, browser and Workers Builds passed (agent merge on the owner's standing instruction for this brief).
- Follow-up (a) of the data visualisation brief, on `feat/nmc-uploads-import` (from `main` after #635 and #637). The concept batch (JSON), prerequisite (CSV) and parent (CSV) uploads move from Admin › Concept foundation to a new "NMC uploads" section on Import, shown only after the server confirms Admin. Same routes, bodies and messages; review and acceptance stay in Concept foundation, which links to Import. Recalled-question uploads stay in Questions. No NMC data or storage change.
- Checks: new `tests/nmc-uploads-import.test.js`; navigation browser check covers the section in both palettes, light and dark, and one synthetic CSV upload. `npm test` and `npm run check` pass locally (Node 22); the navigation check passed locally with Chrome.
## 2026-12-14 — Admin tools: Jump to, menu counts, typed confirmation, clean-up (ADR-240, Claude)
- Merged as #635 `ee950a0` after check, browser and Workers Builds passed on `eb744ed` (agent merge on the owner's standing instruction for this brief). Follow-ups next, one PR each: NMC uploads to Import (ADR-241), split of `admin.js` / `owner-console.js` (ADR-242), research-gate labels (ADR-243).
- Data visualisation brief (v2), PR 6, on `feat/admin-tools-cleanup` (from `45cda235`, after #634 merged). Jump to (Ctrl+K or Command+K, or a menu button) finds any Admin view or a learner by email; Overview and System health show open counts in the menu; suspend, restore, beta, throttle and feature-gate changes need the learner's email or the gate name typed, then link to the new audit log entry. Removed `ADMIN_VIEWS` and `src/domain/operational-recovery.js`. `SECTIONS.admin` kept (it feeds the phone Tools sheet).
- Checks: new `tests/admin-tools-cleanup.test.js`; `npm test` (2,213) and `npm run check` pass locally (Node 22). The navigation browser check covers Jump to by keyboard and the typed suspension (CI only; no browser in this workspace).
- CI fixes: Ctrl+K on Admin opened the header search as well as Jump to; and the learner action forms never submitted, because `web/admin.js` cancelled any click inside an element with `data-action` (the forms carry one). Both fixed; the navigation browser check passed locally with Chrome after the second fix.
- Not done: NMC uploads to Import, splitting `admin.js` / `owner-console.js`, research-gate labels. Backups, free-tier use and deploys still need the owner's two read-only tokens.
## 2026-12-14 — Observed learning evidence and System health sections (ADR-239, Claude)
- Data visualisation brief (v2), PR 5, on `feat/learning-evidence-health` (from `733650bf`, after #633 merged). New read-only `GET /owner-api/learner-calibration`: ADR-223 per learner, pooled across ready learners, nothing shown below 3 learners, Admin and erased accounts left out (D3 as recommended). Observed learning shows the pooled calibration chart, three outcomes "Not measured yet", the learner journey funnel and weekly sign-ups. System health adds Backups, Free-tier use and Deploys, each "Not connected" with what it needs (two read-only tokens and a deploy-config change, all the owner's). Today gains one line linking to Observed learning. Content inventory gains "Questions by subject".
- Checks: `tests/admin-evidence.test.js` and an extended route test; `npm test` and `npm run check` pass locally (Node 22). Layout check covers the two pages in both palettes, light and dark (CI only; no browser in this workspace).
- Not done: reading backups, free-tier use and deploys (needs the tokens and deploy settings above). PR 6 next: Jump to, menu counts, typed confirmation, clean-up, NMC uploads to Import, splitting `admin.js` / `owner-console.js`.
## 2026-12-14 — Admin pages: Today, content pipeline, compact stats, sortable tables (ADR-238, Claude)
- Data visualisation brief (v2), PR 4, on `feat/admin-pages` (from `88864c7`, after #631 merged). Overview is now Today: "Needs you now" (every item a link with its count; "Nothing needs you right now" when empty; failed sources named, never 0), a System health strip with status tokens, and a four-stat Platform snapshot. New Content pipeline board (recalled questions, concept batches, learner reports) from existing read-only routes, with the bottleneck stage marked; one new count (`closedLearnerReports`) in the owner dashboard, no migration. Wording pass (sentence case, no eyebrows, "Not available" instead of dashes), status tokens with shape and word, sortable Admin tables with the sort kept in the address, ADR-234 fields in Admin.
- Checks: new `tests/admin-today-pipeline.test.js`; Admin console tests updated; `npm test` and `npm run check` pass locally (Node 22). Navigation browser check asserts the phone Overview height at most 1,957px; layout check adds the pipeline view and the Admin field audit (CI only; no browser in this workspace).
- Moved to PR 6: NMC uploads to Import and the split of `admin.js` / `owner-console.js`.

## 2026-12-14 — CI can run on a self-hosted runner (Claude)
- GitHub stopped starting Actions jobs on 14 Dec ("recent account payments have failed or your spending limit needs to be increased"), most likely because the private repository's 2,000 free minutes ran out. The owner chose to run CI on their own computer as a self-hosted runner (minutes on self-hosted runners are not charged).
- `.github/workflows/ci.yml`: `changes`, `main-audit`, `check` and `browser` now run on `${{ vars.MLOS_CI_RUNNER || <the old machine> }}`. With the repository variable `MLOS_CI_RUNNER` unset nothing changes; set to `self-hosted` the four jobs go to the owner's runner. `webkit` stays on `macos-latest` (monthly and manual only). No other workflow changes.
- Runner needs: Node 22 or 24 available to `actions/setup-node`, bash, and for `browser` the Playwright system libraries (`install --with-deps` uses sudo on Linux). The screenshot upload step (ADR-219) also needs the AWS CLI; without it that step fails and is skipped (`continue-on-error`), so screenshots go missing but the job's result is unchanged.
- Not verified: no job has run on a self-hosted runner yet (Actions is blocked, and this change is a workflow file, so it needs the owner's go-ahead naming the PR to merge).

## 2026-12-14 — Admin console shell: view map, side menu, page header, lazy loading (ADR-237, Claude)
- Data visualisation brief (v2), PR 3, on `feat/admin-shell-map` (from `dc7b1ae`, after #630 merged). One Admin view map (`src/domain/admin-view-registry.js`) in five areas with 14 listed views and four hidden until there is data; every old Admin address still opens its view. Side menu (column ≥1280px, rail 900–1279px, Tools sheet below), page header with purpose, "Updated" and one Refresh; no OWNER ONLY badge. `admin.html` now loads only the shell; Admin modules load per view (static Admin-only code 17.5 KB of 30 KB).
- Checks: new `tests/admin-shell-map.test.js`; navigation tests updated; `npm test` and `npm run check` pass locally (Node 22). Navigation browser check covers the menu at three widths and every view's panels; layout check adds Admin Overview in sage and lavender with glass, light and dark (CI only; no browser in this workspace).

## 2026-12-14 — Learner charts: exam by section, reviews coming up, Home strip (ADR-236, Claude)
- Data visualisation brief (v2), PR 2, on `feat/learner-charts-exam-forecast` (from `7da861b`, after #629 merged). Exam result: stacked bar per section above the section table (table headers now Right/Wrong). New read-only route `GET /revision/forecast?days=1–28` (India days, overdue counted in today, own reviews only, no migration) with `cloud.forecast()`; reviews-coming-up chart on Study always and on Home only when reviews are scheduled. Home strip: Due reviews, New to you, Reviewed questions; the saved-attempts line is removed. Owner decisions D2 and D4 taken as the brief recommends.
- Checks: new `tests/review-forecast.test.js` and `tests/learner-charts.test.js`; `npm test` and `npm run check` pass locally (Node 22). Layout check adds `study-workspace` and `exam-result` pages; exam, auth-recovery and UX-journey browser checks updated (CI only; no browser in this workspace).

## 2026-12-14 — One chart system; calibration chart on Home and Account (ADR-235, Claude)
- Data visualisation brief (v2), PR 1, on `feat/charts-foundation-calibration` (from `6850e9d`). New metric list (`src/domain/metric-definitions.js`), chart specs (`src/domain/chart-specs.js`), one SVG renderer with four forms (`web/charts.js`) and one keyboard, pointer and tap layer (`web/chart-interaction.js`); chart colour tokens in both palettes (blue and orange for right and wrong, checked for colour blindness), forced-colours rules. Home's Confidence card and Account's Learning record show share right with its likely range per confidence level above ADR-223's sentences; below 50 answers nothing changes.
- Checks: new `tests/charts.test.js` with SVG snapshots (`tests/fixtures/chart-snapshots.json`); `npm test` and `npm run check` pass locally (Node 22). Layout check: chart at six sizes, both palettes light and dark, keyboard/tap audit, 40-answer state (CI only; no browser in this workspace).

## 2026-12-13 — One style for form fields, error text under the field (ADR-234, Claude)
- Visual brief section 8 (the last) on `feat/visual-section-8-forms` (from `9b82de3`). Text fields, selects, text areas and search share one look (44px, muted border, 8px corners, accent focus ring, red border when invalid) in `web/ui-foundation.css`; new `web/form-fields.js` shows validation errors as text under the field on opted-in forms (Account goals and passwords, NeuralVault, first run, Library concept search, NMC filters). NeuralVault's search hint is now "Search concepts and notes" and the header search's "Search the library" (both were cut off on desktop). Sign-in landing, admin console and policy pages unchanged.
- Checks: new `tests/form-fields.test.js`; layout check ADR-234 field audit on every page and size and a NeuralVault error flow (CI only).

## 2026-12-13 — Installed app: shortcuts, install screenshots, iOS status bar (ADR-233, Claude)
- Merged as #627 `9b82de3`. Visual brief section 7 on `feat/visual-section-7-pwa` (from `2297f3d`). The manifest gains three shortcuts (Study Now, Library, NeuralVault, with the navigation's Lucide icons) and phone and wide install screenshots of the signed-out home page; `theme_color`/`background_color` are the light sage header and page; every manifest page but the frozen sign-in landing has the iOS status-bar tag; the install sheet's ✕ is Lucide `x`. Service worker rules (ADR-212) unchanged; no offline shell.
- Checks: new `tests/pwa-install.test.js`; layout check ADR-233 audit; icons and screenshots drawn in CI by `scripts/pwa-assets-capture.js` (CI only).

## 2026-12-13 — Shared empty and error states, first run on Home, Library start state (ADR-232, Claude)
- Merged as #626 `2297f3d`. Visual brief section 6 on `feat/visual-section-6-empty` (from `bdc8d76`). One empty/error block (what happened, then the way on) in Library, NeuralVault, NMC Topics, Exams and Account; NMC Topics with no results offers "Clear search and filters". Library hides its tabs and save button until a concept is chosen and puts the concept search in the start state. A new learner gets three skippable screens on Home (exam goal and date, minutes a day, start the first session) that never return once done or skipped; the Home card row, including the calibration slot, stays. My Data nav row uses the `data` icon.
- Checks: new `tests/first-run-empty-states.test.js`; layout check adds the first-run page and audit (phone and desktop); content-workspace, NMC catalogue, public-home and navigation browser checks updated (CI only).

## 2026-12-13 — One icon set: Lucide at 16, 20 or 24px (ADR-231, Claude)
- Merged as #625 `bdc8d76`. Visual brief section 5 on `feat/visual-section-5-icons` (from `7edc11d`). The hand-drawn navigation icons are replaced by 31 Lucide icons (ISC), copied as files into `ops/icons/lucide/` and built into `web/icons.js` (no package). One stroke width, `currentColor`, sizes 16, 20 or 24px; My Data gets its own icon. Lucide's licence ships as `web/LICENSE-lucide.txt`; the credits page (#517) should list it.
- Checks: new `tests/icons-lucide.test.js`; layout check fails icons at other sizes or stroke widths and icon-only controls without a name (CI only).

## 2026-12-13 — Small capitals only in page headers, one h1, fixed-width numbers (ADR-230, Claude)
- Merged as #624 `7edc11d`. Visual brief section 4 on `feat/visual-section-4-type` (from `b767c94`). Small-capital labels go from 144 to 40, all directly above a page title; labels that carry meaning (reviewed, private, descriptive) stay as plain sentence-case lines. Timers, counts, scores and progress use fixed-width digits. NeuralVault and Library get the shared page header (eyebrow, title, one line), the concept name becomes a subheading, Study and Exam in progress get a hidden page title, and note headings no longer skip a level. Library's toggle says "Hide related context" / "Show related context"; Library labels no longer show question version IDs.
- Checks: new `tests/typography-labels.test.js`; layout check audits headings, label placement, digits and the learner page header on every page and size (CI only).

## 2026-12-13 — Readable colours in every palette, status bar follows the theme (ADR-229, Claude; merged as #623 `b767c94`)
- Visual brief section 3 on `feat/visual-section-3-colour` (from `35ba65b`). Lavender grey text and lavender result colours are darker (all palettes now ≥4.5:1 for text on page, card and surface); the phone status bar follows the header in sage, lavender, light and dark instead of fixed dark green; recalled-question options say "✓ Correct answer" / "✗ Your answer" as well as showing a coloured border. Also fixes three details from the ADR-228 review (press now eases, "Loading…" and "Starting…" only on the pressed button).
- Checks: new token contrast test; layout check audits text contrast on every signed-in page in both palettes, light and dark, and adds dark screenshot sheets (CI only).

## 2026-12-13 — Pressed, busy and saved states, short motion, clear selected item (ADR-228, Claude; merged as #622 `35ba65b`)
- Visual brief section 2 on `feat/visual-section-2-feedback` (from `99732e3`). Every tap answers: buttons, options, chips, tabs and nav items press in; buttons that wait for the server say "Checking…", "Opening…", "Saving…", "Starting…" or "Asking…", are disabled and `aria-busy`, and come back on error; one "Saved ✓" confirmation in Vault, Admin question edits and Library views; the answer reveal, opened explanations, the phone sheet and menus move for 150–200ms, and not at all with "Reduce motion"; the selected Vault and Library item has a solid bar. ADR-227 review follow-ups fixed (single entity decode, no slow match on long spaces).
- Checks: `npm test`, `npm run check`, Biome; layout check gains an interaction-states pass and a wider "Reduce motion" pass (CI only).

## 2026-12-13 — Safe text formatter for learning content, one AI-draft badge (ADR-227, Claude; merged as #621 `99732e3`)
- Section 1 of the owner's visual brief, one PR. New `web/text-format.js` escapes first, then keeps structure: paragraphs, line breaks, lists, bold, pipe tables (scrolling sideways inside their own box) and "Other options" lists. Used for Study explanations and stems, Exam stems, Library note excerpts, and tables in reviewed notes in Library and NeuralVault. One dashed AI-draft badge on every Admin AI draft.
- Merged by the agent once CI passes and a separate Claude review says OK (owner, 13 Dec 22:02 IST). Open for the owner: a caption and source for recalled-question images need data that does not exist yet.
## 2026-12-13 — Learner wording, no internal IDs, Exam in phone landscape (ADR-226, Claude)
- Section 0b of the owner's visual brief, one PR. Exam no longer shows the question's internal ID and explains the server timer in plain words; Account, NeuralVault and Library use learner words instead of "canonical", "projection", "dossier" and "content API"; NeuralVault hides zero counts and shows "On this page" only for notes with 3+ headings; the public home keeps one BETA label; Exam at 844×390 shows the stem and at least 3 options.
- Merged as #620 `5730a8a` on the owner's go-ahead (13 Dec 22:02 IST) after a separate Claude review. Open for the owner: whether to hide the concept ID under Library's concept heading.
## 2026-12-13 — Visual recheck fixes and plain zeros everywhere (ADR-225, Claude)
- Section 0 of the owner's visual brief, one PR. Every digit on every page now comes from a system font (no slashed zero), letters stay Atkinson. Study's answered columns use the full ADR-216 width (an old 850px cap is scoped out), the stem is capped at 22px from 600px, result labels move under the option text in columns under 560px, and the progress row lines up with the card. Lavender muted text is 4.93:1 on the page background. Home's snapshot is a full-width strip of three numbers with the cards below it in one row. Named z-index layers and a ratchet test stop z-index, `!important` and hex colours from growing.
- Waits for the owner's go-ahead to merge (ADR-225 amends ADR-222 and ADR-153). Open for the owner: the stem size reading (22px, not the 28px page h2 token).
## 2026-12-13 — Agents may merge low-risk pull requests on the owner's standing approval (ADR-224, Claude)
- Owner brief item E, docs only. AGENTS.md gains a low-risk merge rule: a pull request that changes only `web/*.css`, `docs/**`, or tests and browser checks for those files may be merged by an agent after CI passes, Claude's review comment ending "Reviewed: OK to merge" and the owner's standing approval for that brief. Everything else still needs the owner's go-ahead naming the pull request.
- Takes effect only when the owner merges it. The agent's readings (skipped CI jobs, mixed pull requests, what counts as standing approval) are listed in ADR-224 for the owner to confirm.
## 2026-12-13 — Learners see how well their confidence matches their results (ADR-223, Claude)
- Per confidence level, from first attempts on questions with a confirmed answer key: right N of M times, the percentage and a 95% Wilson range. Shown in Account › Learning record and as a small Home card once 50 answers count; a level needs 10 answers. Computed on read; nothing stored, no migration.
- Confidence prompt wording changed (amends ADR-210). Scoring, revision timing and Study Now unchanged.
- Not checked against production data; whether `ai-checked` keys should count is left to the owner.
## 2026-12-13 — Question text draws digits from a system font (ADR-222, Claude)
- Owner brief item C, owner chose SYSTEM DIGITS. `@font-face` "MLOS Digits" from `local()` system fonts, `unicode-range: U+0030-0039`, used only for question stems, options, teaching and explanation text (Study, Exam, recalled-question pilot, review console); navigation, progress, stats and timers keep their fonts. No download, CSP unchanged.
- Branch `feat/question-digits-system-font` from `main` `d115abd` (#615 merged). Layout check screenshots "10 ng/mL", ">200 ng/mL" and "SpO2 90%" in Study on phone and desktop, light and dark (`sheet-study-digits`). Not seen on the owner's own devices.

## 2026-12-13 — Explanation source is information only (ADR-221, Claude)
- On PR #615 (ADR-220): owner chose to keep the optional source field but never block release. Gate, tray counts and filter removed; tests updated. Migration 0018 still needed (the column and the optional note table).

## 2026-12-13 — Recalled explanations record their source; release gate on it (ADR-220, Claude)
- Owner brief item B. Each recalled question version now stores where its explanation text came from (`owner-written`, `ai-drafted`, `third-party` or `unknown`; optional name, https link, note). An upload without the field stores `unknown`. The question itself still needs no source (ADR-198).
- Branch `feat/recalled-explanation-source` from `main` `717fe57` (#614 merged). Migration `0018_recalled_explanation_source.sql` is written, **not applied**: it adds `catalog_question_teaching.explanation_source` and the append-only `content_recalled_explanation_clearance_events`. Owner applies it before merging, or the deployed promote, edit and release routes fail on the missing column.
- Release (ADR-204 route) refuses a third-party or unknown explanation with `explanation_source_not_cleared` unless that exact version is marked "explanation rewritten" or "permission recorded". Released questions stay released; the Admin tray shows a warning count, a blocked count and a "Show only: explanation source not cleared" filter. Edit sheet has the source field; the answer screen has the two mark buttons. Learners see nothing new.
- New `tests/recalled-explanation-source.test.js`; `tests/recalled-release-flow.test.js` now uploads owner-written explanations.
## 2026-12-13 — CI layout screenshots go to Cloudflare R2 (ADR-219, Claude; #614 merged `717fe57`)
- Owner brief item A. Every pull request since #611 failed to upload `layout-screenshots` ("Artifact storage quota has been hit"; the GitHub limit is account-wide). The owner created the private bucket `mlos-ci-screenshots` (7-day delete rule), a bucket-only Object Read & Write token and the secrets `R2_SCREENSHOTS_ACCESS_KEY_ID` / `R2_SCREENSHOTS_SECRET_ACCESS_KEY`.
- Branch `ci/screenshots-to-r2` from `main` `03f3452`. New `scripts/publish-layout-screenshots.js`, run in the CI `browser` job after the layout check on pull requests: uploads the contact sheets and a zip of all screenshots to `pr-<number>/<run-id>/`, presigns 7-day links and keeps one pull request comment up to date. Skips with a notice when secrets are absent or anything fails; never fails the build. The artifact upload stays as a `continue-on-error` fallback. `browser` job: `pull-requests: write`, checkout without persisted credentials.
- Registered as service `r2-ci-screenshots` (services.json, SERVICE_PORTABILITY.md, reviewed coupling baseline). New `tests/ci-screenshots-r2.test.js`. A simulated run with a stub AWS CLI and a local GitHub API posted, then updated, one comment; `aws s3 presign` argument parsing checked with AWS CLI 1.46 offline. The real upload, presigned links and secret names are verified by this pull request's own CI run.
## 2026-12-13 — 404 page header lines up with its text (Claude)
- Checked on the live site after #612: the 404 page's logo mark was missing (the page did not load `web/navigation.css`, which draws it), leaving an empty gap, and its header used the 1100 px header width while the text uses 860 px.
- `scripts/serve.js`: the 404 page now loads `navigation.css` like the policy pages and has the body class `not-found-page`. `web/public-policies.css`: `.not-found-page .policy-header{max-width:860px}`, so the logo and heading share one left edge. Other policy pages are unchanged.
- `tests/serve-not-found.test.js` asserts both. `npm test` and `npm run check` pass.

## 2026-12-13 — Fixes from the signed-in site review (Claude)
- Owner asked to implement the 13 December review change list safely. Branch `claude/apply-review-fixes` from `main` `5b6dfad`; only changes that need no owner decision and touch no file in open PRs #595 or #517.
- Study answer screen: the options fieldset can shrink (`min-width:0`), so options no longer run under the explanation from 900px (seen live at 1366px); ADR-216's 900px two-column layout is kept. Answered, unpicked options keep a solid edge (fade by colour only, ADR-209).
- Home: from 1280px the snapshot keeps its third of the three-column row (ADR-217) and stacks its numbers as rows instead of three squeezed columns; card headings at 700; phone gap between stacked Study now buttons; Home eyebrow hidden on phones.
- Navigation: the shell is inserted after "Skip to content", so the skip link is the first Tab stop, and it sits above the fixed header when focused; menu chevrons are hidden from screen readers (`content:'›' / ''`).
- NeuralVault shows "Loading concepts…" and "(…)" instead of an empty Vault while the index loads; Vault and Exams use the shared container width; Exams drops the "M08" badge and the learner's email from its heading.
- `scripts/serve.js`: unknown addresses get an HTML 404 page (Content-Type, CSP, no inline style) instead of a bare body the browser downloaded.
- Held, not changed: phone tabs returning to the last page and the resume bar (both ADR-155 decisions), stat numbers' system font (ADR-155), study time options, footer caution, area colours, Study screen items (wait on #595), sitemap/og:image/manifest (wait on #517).
- Tests: `tests/review-fixes-dec13.test.js`, `tests/serve-not-found.test.js`, updated `tests/responsive-cards-layout.test.js` and `tests/study-responsive-layout.test.js`. `npm test` 2,063/2,063 and `npm run check` pass locally (Node 22). The six-size layout browser check could not run here (no browser download allowed); it runs in CI on a pull request.
## 2026-12-12 — Responsive layout step 5: Account and Exam (ADR-218, Claude)
- Step 4 merged as #610 (`d5dc0b6`) on the owner's explicit go-ahead ("Merge if safe and do next", after CI passed); production Workers Builds passed. Branch `feat/responsive-account-exam` from `d5dc0b6`. Account: section menu in a sticky side column from 900px, chips below that. Exam: timer card and question navigator in one sticky side column on tablet and desktop; on phones a sticky timer bar and a bottom-sheet navigator opened from "Questions". `npm test` 2,057/2,057, `npm run check`, Biome pass locally (Node 24). Browser checks run in CI only (no local browser).
## 2026-12-12 — Responsive layout step 4: Home, Library, NeuralVault, NMC Topics (ADR-217, Claude)
- Step 3 merged as #609 (`f904af1`) on the owner's explicit go-ahead ("Merge if safe and move to next", after CI passed). Branch `feat/responsive-home-library` from `f904af1`. Home and NMC Topics cards in 1/2/3-column grids; NMC topic references and the Vault concept list follow their own width (container queries); Vault list and note side by side from 1280px, collapsible list above the note below that; sticky panels use `--page-top`. `npm test` 2,054/2,054, `npm run check`, Biome pass locally (Node 24). Browser checks run in CI only (no local browser).
## 2026-12-12 — Responsive layout step 3: Study (ADR-216, Claude)
- Step 2 merged as #608 (`cb69567`) on the owner's explicit go-ahead ("Merge if safe", after CI passed) and deployed (production Workers Builds passed). Branch `feat/responsive-study` from `cb69567`. Study: sticky full-width Check answer above the tab bar on phones (in-flow on phone landscape); from 900px a two-column answer screen (question left, explanation right, each ≤70ch, same page width before and after answering); options ≥48px; question and explanation images fit their column and open larger in a modal viewer (tap the image or "Open image larger"; Close, Escape or tap outside). ADR-209/210/211 kept; ADR-213 skeleton and error block follow the question column. New `tests/study-responsive-layout.test.js`; `scripts/layout-browser-check.js` asserts option height, sticky Check answer, column placement and width, and the image viewer. `npm test` 2,049/2,049, `npm run check`, Biome pass locally (Node 24); no local browser, so layout is verified in CI.
## 2026-12-12 — Responsive layout step 2: navigation (ADR-215, Claude)
- Step 1 merged as #607 (`27fb61c`) on the owner's word and deployed (production Workers Builds passed); the owner chose to keep it live. Branch `feat/responsive-navigation` from `27fb61c`. Navigation now uses the ADR-214 ranges: phone layout below 600px, top bar from 600px; 14px text-only links and the appearance switch in the account menu on small tablets; icons return from 900px; a 48px icon-only top bar on short landscape screens, no tab bar there or on tablet/desktop. ADR-212 rules and ADR-154/155 phone behaviour unchanged. `npm test` 2,044/2,044, `npm run check`, Biome pass locally (Node 24). No browser in this workspace: header fit, the slim bar and the layout check's navigation assertions are verified by CI only.
## 2026-12-12 — Responsive layout step 1: layout tokens (ADR-214, Claude)
- Branch `feat/responsive-layout-tokens` from `main` `8925536` (#606 merged). Four width ranges, fluid type and spacing, `100dvh`, safe areas, 1440px container, reduce motion; new six-size layout check with screenshots in CI. `npm test` 2,041/2,041, `npm run check`, Biome pass locally (Node 24). Browser and layout checks run in CI only (no browser in this workspace). Steps 2–5 (navigation, Study, Home/Library/Vault/NMC, Account/Exam) follow after the owner merges each step.
- Owner review 2026-12-12: phone landscape (max-height:500px) now caps type (body 16px, h1 24px, h2 20px, question stem 18px) and tightens the Study progress row; the layout check asserts the caps on every page at 844×390 and that the Study stem plus two options are visible without scrolling. CI `layout-screenshots` could not upload (GitHub artifact storage full), so the PR carries no screenshots; the owner is having them checked separately.
## 2026-12-12 — Loading skeletons, shared error block, learner wording (ADR-213, Claude)
- Branch `feat/learner-loading-error-states` from `main` `f71fe16` (#605 merged). Home and Study: content-shaped skeletons, one error/empty block with Retry and links, developer wording rewritten, no error codes in notices. `npm test` 2,039/2,039, `npm run check`, Biome pass locally. Browser checks not run locally (no browser in this workspace); not yet seen on the owner's devices.
## 2026-12-12 — PWA taps, load speed, stuck Account refresh (ADR-212, Claude)
- Branch `perf/pwa-tap-and-load`. #604 (ADR-211) merged `465c612` and deployed. `npm test` 2,036/2,036, `npm run check`, Biome, preparation browser check 8/8, built-bundle Chrome check pass. Not yet measured on the owner's iPhone/iPad.
## 2026-12-12 — One explanation, no technical footer, entities decoded at intake (ADR-211, Claude)
- Branch `fix/explanation-and-intake-entities`. #603 (ADR-210) merged `eac3e64` on owner go-ahead and deployed. `npm test` 2,036/2,036 (new `tests/html-entities.test.js`), `npm run check`, Biome pass locally. Not yet checked on the owner's screen.
## 2026-12-12 — Desktop study layout fixes (ADR-210, Claude)
- Branch `fix/desktop-study-layout`. #602 (ADR-209) merged as `05c6b70` on owner go-ahead and deployed. Owner desktop check found option gaps, broken confidence radios and "&gt;" in explanations; fixed. Desktop (1366px) before/after render checked with a static copy; not yet on the owner's screen.
## 2026-12-12 — Answer screen clarity + Biome lint (ADR-209, Claude)
- Branch `fix/answer-screen-clarity-biome`. CSS-only answer-screen fixes; Biome lint step in CI `check`. `npm test` 2,034/2,034, `npm run check`, Biome (errors) pass locally. Before/after phone render checked with a static copy of the answer markup in Chrome; not yet checked on the owner's devices or the live signed-in flow.
- Next: CI → owner merges → device check of a wrong answer on iPhone/iPad; owner decides the slashed-zero question.
## 2026-12-12 — Shared images, revalidation, Library images (ADR-208, Claude)
- Branch `fix/shared-image-and-library-images`. `npm test` 2,034/2,034, `npm run check`, six browser checks pass locally. Library image rendering not exercised by a browser fixture; not checked on devices.
## 2026-12-12 — Recalled images: any type, add and remove (ADR-207, Claude)
- Branch `feat/recalled-image-add-any-type`. `npm test` 2,033/2,033, `npm run check`, six browser checks pass locally. Fixed during review: an unqualified column in a new flag lookup (now guarded). No migration. Not checked on devices.
## 2026-12-12 — Recalled image "needs replacing" flag (ADR-206, Claude)
- Branch `feat/recalled-image-replace-flag`. Migration 0017 (not applied), flag route, release block, replacement upload, Admin buttons on the answer screen, tray count. `npm test` 2,032/2,032 and `npm run check` pass locally. Not checked on devices.
- Next: owner merges → apply 0017 → flag watermarked images → upload replacements.
## 2026-12-11 — Recalled questions: owner edit as new version (ADR-202, Claude)
- Branch `feat/recalled-edit-release`, stacked on `feat/recalled-question-images` (#593). PR B items 1–2, server side.
- Added: `src/domain/recalled-edit.js`; edit and history routes; tests `tests/recalled-edit.test.js`. `npm test` 2,028/2,028, `npm run check` pass.
- Edit sheet on the Study answer screen (Admin only, server-decided; catalogue values so no trace mark is saved). Hardened a step-3 test that could pass without its attempt row. `npm test` 2,028/2,028, `npm run check` and the public-home browser check (local Chrome, 2/2) pass.
- ADR-203: owner's "I've checked this" mark (migration 0015, append-only) and version history in the Study Admin area. `npm test` 2,028/2,028, `npm run check`, public-home browser check pass.
- ADR-204 release to all learners (owner check required, confirmations, 10-minute undo; migration 0016) and Admin tray with promote button. ADR-205 records concept retest option B (not built). `npm test` 2,029/2,029, `npm run check`, public-home and content-coverage browser checks pass.
- Not done: edit of released questions, re-marking, hide, View as learner, concept retest; nothing seen on a device.

## 2026-12-11 — Recalled-question images (ADR-201, Claude)
- Branch `feat/recalled-question-images`, stacked on `feat/learner-preview-recalled` (#592). Design step 7.
- Added: migration 0014; `src/domain/recalled-images.js`; Admin image upload + status routes and panel picker; promote waits for images and records them; `GET /study-api/recalled-images` (signed-in, attempt needed for explanation images); Study shows question and explanation images from blob URLs; R2 binding `RECALLED_MEDIA` in `wrangler.content.jsonc`; services.json records the store.
- Verified locally: `npm test` 2,026/2,026, `npm run check` pass. Not done: bucket not created; 0014 not applied; images not uploaded; no device check; bucket not in the daily backup.

## 2026-12-11 — Recalled questions: promote to Admin preview (ADR-200, Claude)
- Branch `feat/learner-preview-recalled` (from `main` `e76c3d6`). PR A step 1 of the recalled learner-preview design.
- Added: migration 0013 `catalog_question_teaching`; `src/domain/recalled-release.js`; `src/adapters/d1-recalled-release.js`; route `POST /owner-api/nmc-preview/recalled-questions/promote`; narrow recalled exemption in `validateCatalog` (never publishable); tests `tests/recalled-release.test.js`.
- Verified locally (Node 22.23; CI uses 24): `npm test` 2,018/2,018, `npm run check` pass.
- Step 3: answer response carries `recalledTeaching`; Study answer screen shows it above the reasoning (`web/medical.js`, `web/styles.css`). `npm test` 2,020/2,020, `npm run check` pass.
- Pre-answer label: Library cards and Study header show "Recalled · exam year" (`recalledLabel`). `npm test` 2,021/2,021, `npm run check` pass.
- Step 5 (part): "Worth reviewing" for confident wrong answers (display only). `npm test` 2,023/2,023, `npm run check` pass.
- Step 6: "Report a problem" on the Study answer screen → existing learner reports and Admin triage (Admin may report preview questions). `npm test` 2,024/2,024, `npm run check` pass.
- Not done: migration 0013 not applied; promote not run; screens not checked on devices; concept retest (awaiting owner decision); steps 7–8.


### 2026-12-05 — Private repository on GitHub Free: CI budget and safeguards (ADR-192, Claude)
- Owner: stay on Free while maximising privacy; one PR with the changes below (02:12 IST).
- `ci.yml`: PRs run `check` (code changes) and Linux `browser` (page-affecting changes only); pushes to `main` run `check` plus `main-audit` (flags commits that bypass a PR); a weekly schedule runs `check` and `browser`; monthly and manual runs add macOS `webkit`.
- New `scripts/check-secrets.js` in `npm run check` (passed on 1,895 tracked files) with tests; all actions pinned to commits; `.github/dependabot.yml` (monthly, grouped); PR template owner-authority checks; AGENTS.md owner-authority and privacy rules replace the 7 Nov autonomy clause; `content-inbox.yml` retired (inbox README and content contract marked). PR #582: `check`, `browser` and Workers Builds green; the red `snapshot / backup` is the old Supabase restore drill failing on a stale database password, unrelated.
- Not done here (owner): switch visibility, read the Security tab's secret alerts first, delete unused Supabase secrets, turn on automatic deletion of merged branches. Remaining Supabase-only workflows go with the Supabase clean-up.

### 2026-12-03 — NMC foundation work landed on a branch (owner go-ahead 18:27 IST)
- All local NMC work from 24–27 Nov committed as `54cb4eb` on `feat/nmc-prerequisite-phase-review` and merged into `feat/nmc-foundation-landing` from `main` `1a7e9ce`: registry @38 (3,096 objectives, 1,730 concepts), 186 split concepts, enrichment layers, 232 sub-concept links. Four conflicts resolved (docs and the Admin preview page/test: both sides kept).
- The content Worker bundles these files, so the Admin NMC preview updates once the PR is merged and Workers Builds deploys. Pins in `cloudflare/owner-data.js`, owner-api `nmc-preview.ts` and `FOUNDATION_DATA_COMMIT` point at `54cb4eb`.
- Not done: merge and deploy (owner). All content is AI-drafted; not clinically or faculty reviewed.

### 2026-12-02 — UI & navigation polish pass (#569–#576, Gemini)
- Merged PRs #569–#576 into `main` (latest `5dae597`), deployed to `medretica.com` via Workers Builds:
  - `#569` (`67caf16`): global chrome cleanup (hide duplicate in-page navs, compact signed-in footer, home copy).
  - `#570` (`b8cb890`): Home & Account cleanup (deduplicate Due reviews, group Account security panels, collapse governance).
  - `#571` (`d6e7323`): Study & Exam focus (compact QBank progress strip, tighter phone options, question-first mobile Exam Mode).
  - `#572` (`ba90d08`): phone nav palette token fixes, clean-URL `/web/medical` resume guard, and *"Set exam goals"* / *"Open NeuralVault"* search actions.
  - `#573` (`2662c7a`): Account dropdown distinct SVG icons, `userEmail` header, 3-group layout, `224px` popover, `OFF`/`ON` Dark mode pill.
  - `#574` (`aa63dea`): hide legacy Exam Mode back link on `body.mlos-app`, centered `Search…` pill, `44px` `.mlos-crumb button`.
  - `#575` (`3596780`): flat phone area lists (`<= 5` pages), NeuralVault in `DEFAULT_YOURS.library`, compact `Search · All sections` sheet footer.
  - `#576` (`5dae597`): fix Account `Sign-in & Security` anchor (`#sign-in-methods`), surface `Exam goals` (`#preparation-profile`) and `My Data`, add `Palette [SAGE / LAVENDER]` toggle, tone down duplicate desktop `Sign out` and hide on phone.
- Verification: PR #576 (`59c09e2`, identical tree to `5dae597`) passed all 5 CI checks (`Workers Builds`, `check`, `browser`, `webkit`, `changes`); on `main` push (`5dae597`, run `46918173951`), `Workers Builds`, `check`, `webkit`, and `changes` passed while `browser (push)` hit a transient 3s failure at `scripts/public-home-browser-check.js`. Local `npm run check` and 24/24 navigation/guest tests pass.
- Next: merge this docs/handoff update to `main` (triggering a fresh `Foundation checks` run on `main`), or re-run failed `browser (push)` job `46918173951`.

### 2026-11-27 — D1 step 1: cutover preparation (ADR-178, Claude)
- Owner chose Option A: the production copy is the first cutover step (no separate rehearsal).
- API calls now use `apiUrl` (same as the Supabase project until cutover); draft `wrangler.content.jsonc`; cutover plan in `docs/D1_CUTOVER_PLAN.md`.
- Verified locally: `npm test` 1,939/1,939, `npm run check`. Uncommitted (owner hold); backed up to Drive.
- Owner 22:07 IST: API origin `api.medretica.com`; FSRS added (`ts-fsrs` 5.4.2, first dependency, lockfile); hold lifted for the D1 move. Owner adding GitHub secrets (Cloudflare token/account, Supabase DB URL/secret key).
- Pushed as draft PR #536; owner-console data wired (`cloudflare/owner-data.js`); Worker bundles (~840 KB). Verified locally: `npm test` 1,942/1,942, `npm run check`.
- Next: CI green; cutover workflow; merge on go-ahead.

## 2026-12-11 — Recalled PYQ pilot import (ADR-199, Claude)
- Migration 0012 (two D1 tables), `/owner-api/nmc-preview/recalled-questions` (POST upload, GET subjects / subject list / one question), Admin "Recalled questions (pilot)" practice panel, local builder script, tests. `npm test` 2,015/2,015 and `npm run check` pass locally.
- Pilot data (private, in Drive): Anaesthesia 100 questions from V25, 90 in practice (3 keys disputed, 3 unjudged, 4 incomplete). Images not shown yet (next PR).
- Next: owner merges → apply 0012 (go-ahead) → owner uploads `recalled-anaesthesia-01.json` in Admin → practise 3–4 days.
## 2026-12-11 — Recalled PYQ policy (ADR-198, Claude)
- Contract and AGENTS updated: PYQs labelled Recalled; no provenance or rights for PYQs. Private V24 file (5,285 recalled questions) built outside the repo in Drive. Docs-only change.

## 2026-12-11 — Concept parent drafts in D1 (ADR-197, Claude)
- Branch `feat/concept-parent-drafts`: migration 0011 (not applied), upload route, Part of / Sub-topics in the lookup, Admin parent CSV upload, tests. `npm test` 2,010/2,010 and `npm run check` pass locally. Data: `Concept parent drafts v1.csv` in Drive (223 links). #588 (MedMCQA removal) merged as `78e4d14`.

## 2026-12-10 — MedMCQA removed (ADR-196, Claude)
- Owner decision: no MedMCQA import. Branch `chore/remove-medmcqa`: workflows, scripts, tests and Hugging Face service entry removed; Supabase drop migration added (not applied). `npm test` 2,009/2,009 and `npm run check` pass locally.

## 2026-12-10 — Prerequisite drafts in D1 (ADR-195, Claude)
- Branch `feat/prerequisite-drafts-d1`: migration 0010 (not applied), upload/read routes, Admin panel, tests. `npm test` 2,012/2,012 and `npm run check` pass locally. Data (outside the repo): `Concept prerequisite drafts v2.csv` in Drive (3,048 links for the 1,326 inventory concepts, checked by fresh agents with planted wrong links). Not yet: CI, merge, migration, owner upload.

## 2026-12-10 — Admin batch upload (ADR-194, Claude)
- First inventory batch accepted by the owner in production: `nmc-inventory-anaesthesia-concepts-v3-p1-20261209`, 29 identities (2026-12-10 09:27Z). Branch `feat/stage-batch-upload` from `main` `d7c83fd`: upload route, adapter, Admin file picker, tests. `npm test` 2,010/2,010 and `npm run check` pass locally. Not yet: CI, merge, owner upload of the remaining 19 batches (1,300 concepts, Drive "Topic Inventories/Merged").

## 2026-12-09 — Staged concept batches for Admin acceptance (ADR-193, Claude)
- Branch `feat/staged-concept-batches` from `main` `bb67c9c`. Migration `cloudflare/d1-content/0009_staged_concept_batches.sql` (not applied), staged-batch routes in `src/server/owner-d1-routes.js`, adapter `stagedConceptBatches()`, batch picker in `web/nmc-concept-batch-review.js`.
- Verified locally: `npm test` (route test for list, digest check, missing/tampered/invalid ids, accept by id; picker escaping) and `npm run check`. Not yet: CI, owner merge, migration, staging, browser check of the picker.
- Data (outside the repo): 20 inventory batches, 1,403 concepts, in Drive "Topic Inventories/Merged" (`Inventory concept batches v2.zip`); 63 meta/vague labels to be removed before staging.

## 2026-11-29 — Cloudflare D1 live; daily D1 backup (ADR-180–184, Claude)
- Live 28 Nov: app API on api.medretica.com (Worker + D1, 86 tables); Supabase keeps sign-in. Fixes after owner device checks: library routes and review-api paths (ADR-181), owner NMC data bundled (ADR-182). Monitor moved to the Worker cron, Supabase job paused (ADR-183). Daily encrypted D1 backup to R2 with restore check, first run passed (ADR-184).
- Verification: npm test 1,944/1,944, npm run check; CI tests pass, only artifact uploads fail (GitHub storage quota).
- Next: owner picks email/Turnstile/Google sign-in; Supabase clean-up after ~5 Dec with go-ahead.

## 2026-11-28 — D1 cutover workflow (ADR-179, Claude)
- Added `.github/workflows/d1-cutover.yml` (stages `build-database`, `deploy-worker`), `ops/d1-content/export-inserts.js`, `ops/d1-content/verify-remote-counts.js`; baseline entries reviewed. Dry run copy → export → local load → guards: 0 mismatches. `npm test` 1,942/1,942, `npm run check` pass.
- Limitation: remote wrangler steps and the custom domain are unproven until the first run. Nothing live.
- Next: CI on PR #536, owner go-ahead to merge, run `build-database` then `deploy-worker`.

## 2026-11-27 — D1 step 1: copy rehearsal tool, dry run (ADR-177, Claude)
- `ops/d1-content/copy-rehearsal.js`: copies all shared tables into a local D1 and checks counts, foreign keys, guards and the catalog. Dry run on the repo migration chain: 86 tables, no problems (added to CI).
- Verified locally: the dry run, `npm run check`. Uncommitted (owner hold); backed up to Drive.
- Owner (21:15 IST): run the real rehearsal; drop the MedMCQA staging tables at cutover. Production layout equals the repo chain (md5 match); arrays now copied as JSON text.
- Owner chose to fold the production copy into the cutover (ADR-178).

## 2026-11-27 — D1 step 1: retention research gate and learner-report triage (ADR-176, Claude)
- Ported review-api's last routes (transfer pairs, pair validation, retention-probe authorization, learner reports and triage); functions in `src/adapters/d1-retention-research.js`, routes in `src/server/research-d1-routes.js`. Every review-api and study-api route now has a Worker version.
- Parity check `scripts/d1-retention-research-parity-db-check.js`: 106 comparisons match (added to CI), including a scheduler candidate and a delivered, answered probe in the feasibility report. Route tests in `tests/research-d1-routes.test.js`.
- Verified locally: `npm test` 1,934/1,934, `npm run check`, the new parity check. Uncommitted (owner hold); backed up to Drive.
- Next: the copy rehearsal on a test D1 database.

## 2026-11-27 — D1 step 1: retention-probe learner delivery (ADR-175, Claude)
- Ported retention-probe-api (inbox, start, render, answer, origin readiness and origin session) to the Worker; functions in `src/adapters/d1-retention-probe.js`, routes in `src/server/retention-probe-d1-api.js`.
- Parity check `scripts/d1-retention-probe-parity-db-check.js`: 75 comparisons match (added to CI); new helper `tests/helpers/pg-to-d1-copy.js` copies Postgres rows into D1's storage form (reusable for the copy rehearsal). Route tests in `tests/retention-probe-d1-routes.test.js`.
- Verified locally: `npm test` 1,932/1,932, `npm run check`, the new parity check. Uncommitted (owner hold); backed up to Drive.
- Next: the review-api study routes; then the copy rehearsal on a test D1 database.

## 2026-11-27 — D1 step 1: question media, visual detection and retention consent (ADR-174, Claude)
- Ported the last study-api routes: question media, server-scored visual detection, retention-probe consent; functions in `src/adapters/d1-visual-consent.js`. Every study-api route now has a Worker version.
- Parity check `scripts/d1-visual-consent-parity-db-check.js`: 72 comparisons match (added to CI). Route tests in `tests/study-d1-visual-consent-routes.test.js`.
- Verified locally: `npm test` 1,930/1,930, `npm run check`, the new parity check. Uncommitted (owner hold); backed up to Drive.
- Next: retention-probe-api and the review-api study routes; then the copy rehearsal on a test D1 database.

## 2026-11-27 — D1 step 1: exam simulator and Exam DNA (ADR-173, Claude)
- Ported the exam simulator (readiness, runs, answer/review/cancel, clock completion, autopsy, internal test runs) and Exam DNA routes; functions in `src/adapters/d1-exam.js`; shared exam runtime and GT autopsy reused unchanged.
- Parity check `scripts/d1-exam-parity-db-check.js`: 70 comparisons match (added to CI).
- Verified locally: `npm test` 1,924/1,924, `npm run check`, the exam parity check. Uncommitted (owner hold); backed up to Drive.
- Next: media, visual detection and retention consent; then retention-probe-api and the review-api study routes.

## 2026-11-27 — D1 step 1: NeuralVault, content reports, activity and export (ADR-172, Claude)
- Ported the vault (search, concepts, notes, corrections), content reports, activity, exam history, attempt review and export routes; vault writes in `src/adapters/d1-vault.js`.
- Parity check `scripts/d1-vault-parity-db-check.js`: 41 comparisons match (added to CI). Shared read modules reused through `src/adapters/d1-rest-reader.js`.
- Verified locally: `npm test` 1,921/1,921, `npm run check`, the vault parity check. Uncommitted (owner hold); backed up to Drive.
- Next: the exam simulator; then media, visual detection and retention consent.

## 2026-11-27 — D1 step 1: learning-loop evidence and Study Now (ADR-171, Claude)
- Ported the revision, FSRS shadow, progress, diagnostics, policy evaluation, Study Now and memory-rating routes, and their eight database functions (`src/adapters/d1-study-evidence.js`).
- New parity check `scripts/d1-study-evidence-parity-db-check.js`: 95 comparisons match; FSRS builder checked with the real ts-fsrs 5.4.2 (`scripts/fsrs-shadow-engine-check.js`). Both added to CI.
- Bundling ts-fsrs into the Worker is a cutover decision; until then the FSRS shadow page answers 500 and ratings are saved without a shadow decision.
- Verified locally: `npm test` 1,918/1,918, `npm run check`, both study parity checks, the FSRS engine check. Uncommitted (owner hold); backed up to Drive.
- Next: vault, content reports and export; then the exam simulator; then media, visual detection and retention consent.

## 2026-11-27 — D1 step 1: study-api session loop on the Worker (ADR-170, Claude)
- New `src/server/study-d1-api.js`: learner gate, quota (429), features, answer confidence, question list, bookmarks and the session loop (start, state, summary, answer, next, cancel); the Worker sends `/study-api/` paths there.
- Ported six more functions (revision rebuild, schedule decision, Study Now transport, answer confidence, media prompt, Admin status); all equal production in logic. Parity check now 134 comparisons, all matching.
- Verified locally: `npm test` 1,911/1,911, `npm run check`, the study parity check. Uncommitted (owner hold); backed up to Drive.
- Open: media signing (`deps.signMedia`, R2 or Supabase Storage); production has no media yet.
- Next: the remaining study-api routes (revision, Study Now, memory judgments, vault, diagnostics, export, exam), then retention-probe-api and the review-api study routes.

## 2026-11-27 — D1 step 1: study sessions and answers (ADR-169, Claude)
- Ported the core answer loop to D1 (`src/adapters/d1-study.js`): start, answer (with the presentation binding and trust stamp), next, cancel, the request quota and feature entitlements.
- New Postgres fixture: the whole repo migration chain runs in PGlite (`tests/helpers/pg-migration-chain.js`); parity check `scripts/d1-study-parity-db-check.js`: 80 comparisons match, added to CI.
- Production comparison (read-only): 55 study-side function bodies; 46 identical, 9 identical apart from comments and whitespace.
- Verified locally: `npm test` 1,904/1,904, `npm run check`, the new parity check. Uncommitted (owner hold); backed up to Drive.
- Next: the study-api routes on the Worker with the revision rebuild, schedule decision, recommendation transport and answer confidence.

## 2026-11-27 — D1 content database, step 1 (local only, Claude)
- Owner: "I want to move to cloudflare", "Start step 1". Branch `feat/d1-content-db` from `main` `dbd49fc`, **not committed or pushed** (25 Nov hold); **not yet backed up** (the claude.ai Project is out of room; a compressed patch waits in the workspace at `/home/claude/local-changes-d1-content.patch.b64.txt`). ADR-159.
- Built: generated D1 schema for 37 tables (172/172 CHECKs, 26 indexes, 14 in-scope foreign keys), 21 append-only tables plus 5 guard triggers, Worker-side rules (name index refresh, review target fill, 3 regexes, timestamp/row conversion for the copy), Admin/reviewer access checks.
- Verified locally: npm test 1,826/1,826 (16 new), npm run check passes (portability baseline: 5 reviewed D1 paths; services.json records D1 as planned).
- Later the same morning: owner chose "Move answers too" (Supabase keeps only sign-in). Schema widened to 86 tables (391/391 CHECKs, 73 indexes, 46 protected tables incl. 17 erasable learner-evidence tables); Worker sign-in gate (local ES256 check + Supabase user/runtime access + Admin + two-factor) and `GET /content-api/me`. npm test 1,831/1,831, check passes.
- 06:02 IST ("Do what is necessary and do next task"): backups moved to Google Drive (Medical Learning OS / Engineering backups (uncommitted code)), verified byte-for-byte; the claude.ai Project is over its knowledge limit (4.2M of 2.0M) and refuses new files. Published question list split into rows (ADR-160): 6 new tests, round trip identical. npm test 1,837/1,837, check passes.
- 06:09 IST ("Ok next"): question and note reviews ported (ADR-161); fingerprints verified equal to production Postgres; reviewer-grant check corrected to require the Admin. npm test 1,845/1,845, check passes.
- 06:18 IST ("Next"): question and note publishing ported (ADR-162) with batch assertions in place of row locks. npm test 1,851/1,851, check passes.
- 06:26 IST ("Next"): library imports ported (ADR-163): stage, bulk publish as one batch, widen, routes; Postgres validator ported; text normaliser corrected to the measured Postgres whitespace rules; review guards narrowed to what Postgres enforced. npm test 1,863/1,863, check passes.
- 08:43 IST ("Next"): remaining review-api content routes ported (ADR-164): queues, note drafts, source rights, full-question review, structured and references batches, review measurements and summaries, admin search, pipeline status. Postgres numeric division and half-even medians reproduced; pipeline status body, key order and timestamp text checked against production. npm test 1,875/1,875, check passes.
- 13:03 IST ("Next"): owner-api concept work ported (ADR-165): drafts, acceptance, NMC batch acceptance, subject revisions, identity edits, objective wording edits, the four views; parity with Postgres checked in PGlite (62 calls, 29 stored rows identical); production-only migration `concept_classification_revisions` restored to the repo. npm test 1,881/1,881, check passes, all concept db-checks pass.
- Observed 2026-11-27 in the production migration ledger: `dataset_question_staging`, `question_rights_owner_waiver` and `question_admin_preview_audience` are applied (the MedMCQA handoff entry saying "not applied" is out of date); 9 ledger entries from Sep–Oct (e.g. `owner_operations_v2_repo_alignment`) have no repo file of that name.
- 13:29 IST ("Next"): owner-api routes without sign-in data ported (ADR-166): audit, billing, feature flags, infrastructure alerts, content coverage and integrity, source watch, syllabus drafts and preflight, foundation drafts; parity with Postgres checked in PGlite (42 calls). npm test 1,887/1,887, check passes, both parity checks and the existing db-checks pass.
- 15:46 IST: owner chose "small sign-in lookups in Supabase" (ADR-167). Learner administration ported: dashboard, access signals, learner funnel, learner search/detail, throttle, beta, suspend/restore, watermark trace; four read-only lookups in migration `20261127120000_signin_lookups.sql` (not applied); parity with the original Postgres functions checked in PGlite (35 comparisons). npm test 1,893/1,893, check passes, all three D1 parity checks pass.
- 16:01 IST ("Next"): infrastructure monitor ported to a Cloudflare cron trigger writing D1 (ADR-168); alert recorder parity with Postgres checked in PGlite (26 calls, every notification kind). npm test 1,898/1,898, check passes, all four D1 parity checks pass.
- Not done: study-side routes (learner reports, transfer pairs, retention probe, the AI-test review routes in study-api) with answers, sessions and exams; copy rehearsal; wrangler binding. Nothing live changed.
### 2026-11-27 — Concept hierarchy extended to existing concepts (local only)
- Owner 03:48 IST "Do best possible". 106 more curated parent → sub-concept links among existing (non-split) concepts, making 232 links under 98 parents, up to 3 levels (e.g. Anaemia → Microcytic anaemia → Iron deficiency anaemia; Cancer → Head and neck cancer → Oral cancer; Poisoning → Pesticide poisoning → Organophosphate poisoning). Candidates came from name containment plus known umbrellas, each checked by hand. Anatomy-in-name matches (Kidney → Chronic kidney disease), aspects (Death → Time since death) and different meanings (Stroke → Heat stroke; microbiological vs female sterilisation) were rejected. Builder: `/home/claude/scripts/hierarchy_round2.mjs` (workspace only).
- Official NMC topics stay top-level (ADR-144 unchanged): only about 5 groups of shared-stem topics exist among 399 (e.g. six "Clinical forensic medicine – …"), too few to justify changing the rule, validator and subject-page layout.
- Preview rebuilt and repinned; `tests/concept-hierarchy.test.js` updated to 232 links. Tests 1,816/1,816; check passes. Not deployed; AI drafts.

### 2026-11-26 — Concept hierarchy filled for split concepts (local only)
- Owner request 22:36 IST ("If this could help improve our project add it"), after the competency-codes sheet showed only one topic level. The sheet itself adds no sub-topics. Grouping official NMC topics under new parents was not done: ADR-144 keeps official topics as top-level parents only.
- `data/concept-hierarchy.json` (ADR-144, was empty): 126 parent → sub-concept links under 61 parents, AI-curated "kind of" pairs among the owner-accepted split concepts (e.g. Leukaemias → AML/CML/CLL; Hypertensive disorders of pregnancy → Pre-eclampsia → Eclampsia/HELLP; Congenital heart disease → six lesions). Anatomy, skill and examination prerequisites were not used as parents, because material on a child rolls up to its parent. Builder: `/home/claude/scripts/hierarchy_splits.mjs` (workspace only); `node ops/hierarchy/link-subtopic.js --check` passes.
- Preview rebuilt with `hierarchy` (concept pages show "Part of" and "Sub-topics"); preview sha repinned in owner-api `nmc-preview.ts`. `tests/concept-hierarchy.test.js` now checks the shipped 126 links and runs the synthetic case on a copy without them. Tests and check pass. Not deployed; AI drafts, not faculty reviewed.

### 2026-11-26 — NMC competency-codes sheet cross-checked (local only)
- Owner-supplied "Updated New MBBS Curriculum Competency Codes" (spreadsheet printed to PDF, 13 Oct 2025, unofficial) checked against the pinned 2024 catalogue: about 2,620 of 2,631 codes and the topic labels match; one topic level only, no sub-topics; out of date (no October 2024 correction) and missing 7 FM rows. Details: `docs/evidence/2026-11-26-nmc-competency-codes-sheet-crosscheck.md`.
- Added the sheet as corroboration in the evidence text of overlay aliases BC14.1, PA29.1, MI8.3 and OR2.9; overlay sha repinned in owner-api `foundation-data.js`. No codes, bindings or objectives changed.

### 2026-11-26 — Round-2 cross-subject splits accepted in production (owner go-ahead 05:16 IST "Do A")
- Production write via `concept_batch_accept_v1` at 2026-11-25T23:50:51Z, learnerPublished false: batch `nmc-cross-subject-concepts-round2-splits-v1-20261126`, 29 private identities (AML, CML, CLL; osteosarcoma, Ewing sarcoma, giant cell tumour, osteochondroma; club foot, DDH, scoliosis; axial spondyloarthritis, lumbar disc prolapse, cervical spondylosis; scrub typhus, chikungunya; organophosphate, aluminium phosphide, paracetamol and opioid poisoning; Wilson and Menkes disease; ascites, oesophageal varices; retinal detachment, hypertensive retinopathy; soil-transmitted helminthiasis, giardiasis; alcohol and tobacco use disorders). Name check clean after dropping the alias "Hookworm infection" (existing concept). Pairs digest `38f429b1…1ec4` matched; receipts `ops/nmc/receipts/round2-splits-v1-concept-ids.txt`; spec `ops/nmc/specs/round2_splits_v1.py`; bindings `docs/evidence/2026-11-26-nmc-round2-splits-objective-bindings-v1.json`.
- Registry @38: 3,096 objectives, 3,097 bindings, 1,730 concepts; evidence `docs/evidence/2026-11-26-nmc-prerequisites-and-review-v38.json`; owner-api pack and preview shas updated.
- Enrichment: 42 links (`ops/nmc/reviews/2026-11-26-round2-splits-links.json`; 2,907 total, no loops; alcohol use disorder → alcohol-related liver disease dropped as a loop), 57 misconceptions (1,847), 29 recall prompts (1,786), tags for all 29, 19 confusion pairs (1,252), 37 presentation links (1,676). Builder script kept at `/home/claude/scripts/round2_layers.py` (workspace only).
- Not done: git commit, merge, owner-api deploy. Tests 1,816/1,816; check passes.

### 2026-11-26 — 47 split concepts accepted in production (owner go-ahead 05:00 IST)
- Production writes via `concept_batch_accept_v1`, 2026-11-25T23:30–23:33Z, learnerPublished false: Psychiatry 4, Community Medicine 4, OBG 9, Microbiology 10, Medicine 20 (batches `nmc-*-concepts-splits-v1-20261126`; receipts in `ops/nmc/receipts/*-splits-v1-concept-ids.txt`; bindings `docs/evidence/2026-11-26-nmc-*-splits-objective-bindings-v1.json`).
- Registry @33–@37 (one version per batch): 3,054 objectives, 3,055 bindings, 1,701 concepts; evidence `docs/evidence/2026-11-26-nmc-prerequisites-and-review-v37.json`; owner-api pack sha updated.
- Enrichment: 79 links (`ops/nmc/reviews/2026-11-26-recheck-splits-links.json`; 2,865 total, no loops; CIN → cervical cancer dropped as a loop), 47 misconceptions (1,790), 47 recall prompts (1,757), tags for all 47, 37 confusion pairs (1,233), 46 presentation links (1,639). Every concept in every subject has all five layers. Programme and guideline items marked check against current guidance.
- Not done: git commit, merge, owner-api deploy. Tests 1,816/1,816; check passes.

### 2026-11-26 — Second-layer enrichment for key foundations; five split proposals prepared (local only)
- 53 second misconceptions (`ops/nmc/misconceptions/key-foundations-2.json`; 1,743 total) and 53 second recall prompts (`ops/nmc/recall-prompts/key-foundations-2.json`; 1,710 total) for the 53 concepts with 8+ dependents. Four planned items duplicated existing wording and were replaced.
- 3 presentation links (femoral hernia, fistula-in-ano → lump or swelling; hypospadias → urinary retention or incontinence); 1,593 links.
- Split proposals prepared (the first production acceptance call at 04:50 IST was blocked by the permission check; accepted later, see the next entry): Medicine 20 concepts (`ops/nmc/specs/medicine_splits_v1.py`), OBG 9, Microbiology 10, Psychiatry 4, Community Medicine 4 (draft batches `docs/evidence/2026-11-26-nmc-*-splits-concept-batch-v1.json`, `PROPOSED_ONLY = True`). Production name check for all 47 labels and their aliases found no clashes. Enrichment for them is not yet drafted.
- Tests 1,816/1,816; check passes.

### 2026-11-26 — Paediatrics splits accepted in production (owner go-ahead 04:20 IST)
- Production write: batch `nmc-pediatrics-concepts-splits-v1-20261125` accepted 2026-11-25T22:52:43Z via `concept_batch_accept_v1` (30 identities, learnerPublished false; batch sha `deb1738d…4d48`, receipt pairs digest `f5afc667…6626`; receipts in `ops/nmc/receipts/paediatrics-splits-v1-concept-ids.txt`). Production name check before acceptance found no clashes; the alias "ASD" was dropped from Atrial septal defect as ambiguous with autism spectrum disorder.
- Local: 32 objectives bound (`docs/evidence/2026-11-26-nmc-paediatrics-splits-objective-bindings-v1.json`); registry @32 (2,994 objectives, 2,995 bindings, 1,654 concepts; evidence `docs/evidence/2026-11-26-nmc-prerequisites-and-review-v32.json`); owner-api foundation pack sha updated to `80563aac…8b6e`.
- Enrichment applied from the 2026-11-25 proposal: 61 links (2,786 total, no loops), 30 misconceptions, 30 recall prompts, 28 confusion pairs, 45 presentation links, tags for all 30. Every concept still has all five layers.
- Not done: git commit, merge, owner-api deploy (owner's no-git instruction; private-repo fetch also blocks the live preview). Tests 1,816/1,816; check passes.

### 2026-11-26 — Cross-subject link clean-up and confusion-pair coverage (local only, not committed)
- 49 prerequisite links (`ops/nmc/reviews/2026-11-26-subject-gap-cleanup.json`; 2,725 links, no loops) for the 42 concepts listed under a finished subject that linked only to other subjects (Pathology 11, Paediatrics 11, Pharmacology 8, Medicine 6, Anatomy 3, OBG 3). Every concept in every subject now links inside each subject it belongs to.
- 141 confusion pairs (`ops/nmc/confusions/pairs.json`; 1,168 total) for the 197 concepts without one (Anatomy 147, Medicine 35, Anaesthesiology 11, Paediatrics 3, Surgery 1). **All 1,624 concepts are now in at least one confusion pair.** Many anatomy pairs contrast neighbouring regions or structure vs histology/clinical condition rather than classic look-alikes.
- Preview rebuilt; tests 1,816/1,816; check passes. AI drafts, not reviewed.

### 2026-11-26 — Radiology and Psychiatry enrichment (local only, not committed)
- 20 prerequisite links (`ops/nmc/reviews/2026-11-26-radiology-links.json`, `…-psychiatry-links.json`; 2,676 links, no loops): every Radiology (18) and Psychiatry (16) concept now links inside its subject.
- 16 misconceptions and 22 recall prompts (`ops/nmc/misconceptions/radiology-psychiatry.json`, `ops/nmc/recall-prompts/radiology-psychiatry.json`): **every one of the 1,624 concepts now has at least one misconception (1,660 total) and one recall prompt (1,627 total).** Contrast preparation and breast imaging age marked check against current guidance.
- Tags for 9 concepts (all concepts in every subject now tagged); 7 presentation links (1,545 links); 17 confusion pairs (1,027 total). Test pins updated (misconceptions 1,660; prompts 1,627/1,624). AI drafts, not reviewed. Tests 1,816/1,816; check passes.
- Remaining gaps across all subjects: 42 concepts listed under a finished subject that link only to other subjects (Pathology 11, Paediatrics 11, Pharmacology 8, Medicine 6, Anatomy 3, OBG 3); concepts without a confusion pair (Anatomy 147, Medicine 35, Anaesthesiology 11, Paediatrics 3, Surgery 1); concepts without a presentation are mostly basic-science, method or legal concepts and are left on purpose.

### 2026-11-26 — Microbiology enrichment (local only, not committed)
- 17 prerequisite links (`ops/nmc/reviews/2026-11-26-microbiology-links.json`; 2,656 links, no loops): every one of the 72 Microbiology concepts now links inside the subject (gaps 8 → 0).
- 14 misconceptions (`ops/nmc/misconceptions/microbiology-3.json`; 1,644 total) and 22 recall prompts (`ops/nmc/recall-prompts/microbiology-3.json`; 1,605 prompts on 1,602 concepts): every Microbiology concept has at least one of each; PPE donning/doffing order marked check against current guidance.
- Tags for 7 immunology concepts; 8 presentation links (1,540 links); 22 confusion pairs (1,010 total): every Microbiology concept has a pair. 29 lab-method and infection-control concepts have no presentation on purpose. Test pins updated (misconceptions 1,644; prompts 1,605/1,602). AI drafts, not reviewed. Tests 1,816/1,816; check passes.

### 2026-11-26 — Dermatology enrichment (local only, not committed)
- 14 prerequisite links (`ops/nmc/reviews/2026-11-26-dermatology-links.json`; 2,639 links, no loops; dermatophytosis → KOH mount dropped because the reverse link exists): every one of the 33 Dermatology concepts now links inside the subject (gaps 10 → 0).
- 18 misconceptions (`ops/nmc/misconceptions/dermatology-2.json`; 1,630 total) and 24 recall prompts (`ops/nmc/recall-prompts/dermatology-2.json`; 1,583 prompts on 1,580 concepts): every Dermatology concept has at least one of each; lepra reaction management and syndromic STI treatment marked check against current guidance.
- Tag for genital warts; 7 presentation links (1,533 links); 14 confusion pairs (988 total): every Dermatology concept has a pair. Test pins updated (misconceptions 1,630; prompts 1,583/1,580). AI drafts, not reviewed. Tests 1,816/1,816; check passes.

### 2026-11-26 — Community Medicine enrichment (local only, not committed)
- 16 prerequisite links (`ops/nmc/reviews/2026-11-26-community-links.json`; 2,625 links, no loops; MCH → safe motherhood and child survival dropped because the reverse paths exist): every one of the 98 Community Medicine concepts now links inside the subject (gaps 8 → 0).
- 57 misconceptions (`ops/nmc/misconceptions/community-a/-b.json`; 1,612 total) and 69 recall prompts (`ops/nmc/recall-prompts/community-a/-b.json`; 1,559 prompts on 1,556 concepts): every Community Medicine concept has at least one of each; programme, policy, scheme, population-norm, SDG and law items marked check against current guidance.
- Tags for 4 concepts; 23 presentation links (1,526 links); 50 confusion pairs (974 total): every Community Medicine concept has a pair. Most programme, method and policy concepts have no presentation on purpose. Test pins updated (misconceptions 1,612; prompts 1,559/1,556). AI drafts, not reviewed. Tests 1,816/1,816; check passes.

### 2026-11-26 — Forensic Medicine enrichment (local only, not committed)
- 33 prerequisite links (`ops/nmc/reviews/2026-11-26-forensic-links.json`; 2,609 links, no loops): every one of the 118 Forensic Medicine concepts now links inside the subject (gaps 16 → 0).
- 72 misconceptions (`ops/nmc/misconceptions/forensic-a/-b.json`; 1,555 total) and 81 recall prompts (`ops/nmc/recall-prompts/forensic-a/-b.json`; 1,490 prompts on 1,487 concepts): every Forensic concept has at least one of each. Legal items (BNS/BNSS/BSA replacing IPC/CrPC/Evidence Act from 1 July 2024, grievous hurt, custodial death, surrogacy, euthanasia, Mental Healthcare Act, NDPS, consumer law, drink-driving limit) are marked check against current guidance; section numbers deliberately not stated.
- Tags for 9 concepts; 25 presentation links (1,503 links); 54 confusion pairs (924 total): every Forensic concept has a pair. 59 legal and procedural concepts have no presentation on purpose. Test pins updated (misconceptions 1,555; prompts 1,490/1,487). AI drafts, not clinically or legally reviewed. Tests 1,816/1,816; check passes.

### 2026-11-26 — Ophthalmology enrichment (local only, not committed)
- 40 prerequisite links (`ops/nmc/reviews/2026-11-26-ophthalmology-links.json`; 2,576 links, no loops; eye banking → keratoplasty dropped because the reverse link already exists): every one of the 52 Ophthalmology concepts now links inside the subject (gaps 20 → 0).
- 39 misconceptions (`ops/nmc/misconceptions/ophthalmology-2.json`; 1,483 total) and 46 recall prompts (`ops/nmc/recall-prompts/ophthalmology-2.json`; 1,409 prompts on 1,406 concepts): every Ophthalmology concept has at least one of each; trachoma SAFE, eye donation, blindness definition and causes marked check against current guidance.
- Tags for 45 concepts; 22 presentation links (1,478 links); 25 confusion pairs (870 total): every Ophthalmology concept has a pair. Test pins updated (misconceptions 1,483; prompts 1,409/1,406). AI drafts, not clinically reviewed. Tests 1,816/1,816; check passes.

### 2026-11-26 — Orthopaedics enrichment (local only, not committed)
- 51 prerequisite links (`ops/nmc/reviews/2026-11-26-orthopaedics-links.json`; 2,536 links, no loops; osteomyelitis → septic arthritis dropped because it made a loop): every one of the 40 Orthopaedics concepts now links inside the subject (gaps 34 → 0).
- 22 misconceptions (`ops/nmc/misconceptions/orthopaedics-2.json`; 1,444 total) and 25 recall prompts (`ops/nmc/recall-prompts/orthopaedics-2.json`; 1,363 prompts on 1,360 concepts): every Orthopaedics concept has at least one of each; Ottawa ankle rules, back-pain imaging and primary survey marked check against current guidance.
- Tags for 19 concepts; 5 presentation links (1,456 links); 19 confusion pairs (845 total): every Orthopaedics concept has a pair. Test pins updated (misconceptions 1,444; prompts 1,363/1,360). AI drafts, not clinically reviewed. Tests 1,816/1,816; check passes.

### 2026-11-26 — ENT enrichment (local only, not committed)
- 66 prerequisite links (`ops/nmc/reviews/2026-11-26-ent-links.json`; 2,485 links, no loops): every one of the 63 ENT concepts now links inside the subject (gaps 36 → 0).
- 45 misconceptions (`ops/nmc/misconceptions/ent-2.json`; 1,422 total) and 48 recall prompts (`ops/nmc/recall-prompts/ent-2.json`; 1,338 prompts on 1,335 concepts): every ENT concept has at least one of each; tonsillectomy criteria and the deafness programme marked check against current guidance.
- Tags for 35 concepts (`proposedLocal`); 19 presentation links (1,451 links); 34 confusion pairs (826 total): every ENT concept now has a pair. 5 process concepts (instruments, history, consent) have no presentation on purpose. Test pins updated (misconceptions 1,422; prompts 1,338/1,335). AI drafts, not clinically reviewed. Tests 1,816/1,816; check passes.

### 2026-11-26 — Biochemistry enrichment (local only, not committed)
- 32 prerequisite links (`ops/nmc/reviews/2026-11-26-biochemistry-links.json`; 2,419 links, no loops): every one of the 102 Biochemistry concepts now links inside the subject (gaps 16 → 0).
- 42 misconceptions (`ops/nmc/misconceptions/biochemistry-3.json`; 1,377 total) and 52 recall prompts (`ops/nmc/recall-prompts/biochemistry-3.json`; 1,290 prompts on 1,287 concepts): every Biochemistry concept has at least one of each; OGTT and HbA1c items marked check against current guidance.
- Tags for the last 5 untagged concepts; 40 presentation links (1,432 links); 48 confusion pairs (792 total): every Biochemistry concept now has a pair. 44 pathway and method concepts have no presentation on purpose. Test pins updated (misconceptions 1,377; prompts 1,290/1,287). AI drafts, not clinically reviewed. Tests 1,816/1,816; check passes.

### 2026-11-26 — Physiology enrichment (local only, not committed)
- 30 prerequisite links (`ops/nmc/reviews/2026-11-26-physiology-links.json`; 2,387 links, no loops): every one of the 183 Physiology concepts now links inside the subject (gaps 13 → 0).
- 65 misconceptions (`ops/nmc/misconceptions/physiology-a.json`; 1,335 total) and 89 recall prompts (`ops/nmc/recall-prompts/physiology-a.json`; 1,238 prompts on 1,235 concepts): every Physiology concept has at least one of each; 5 marked check against current guidance (metabolic syndrome criteria, brain death criteria, sedentary behaviour).
- Tags for 31 concepts (`proposedLocal`); 67 presentation links (physiology as the approach to presentations; 1,392 links); 80 confusion pairs (744 total): every Physiology concept now has a pair. 75 basic-science concepts have no presentation on purpose. Test pins updated (misconceptions 1,335; prompts 1,238/1,235). AI drafts, not clinically reviewed. Tests 1,816/1,816; check passes.

### 2026-11-26 — Anatomy enrichment (local only, not committed)
- 55 prerequisite links (`ops/nmc/reviews/2026-11-26-anatomy-links.json`; 2,357 links, no loops): every Anatomy concept now links inside the subject (gaps 39 → 0).
- 179 misconceptions (`ops/nmc/misconceptions/anatomy-a/-b/-c.json`; 1,270 total) and 203 recall prompts (`ops/nmc/recall-prompts/anatomy-a/-b/-c.json`; 1,149 prompts on 1,146 concepts): every Anatomy concept has at least one of each; prenatal screening prompt marked check against current guidance.
- Tags for 38 concepts (`proposedLocal`); 52 presentation links (nerve injuries and cord lesions → limb weakness and numbness, fractures and dislocations → limb injury, ENT/eye anatomy → their presentations; 1,325 links); 33 confusion pairs (664 total), e.g. radial vs axillary nerve injury, CVS vs amniocentesis, lumbar vs sacral plexus. Test pins updated (misconceptions 1,270; prompts 1,149/1,146). AI drafts, not clinically reviewed. Tests 1,816/1,816; check passes.

### 2026-11-25 — Pharmacology enrichment (local only, not committed)
- 63 prerequisite links (`ops/nmc/reviews/2026-11-25-pharmacology-links.json`; 2,302 links, no loops): every one of the 101 Pharmacology concepts now links inside the subject (gaps 60 → 0).
- 47 misconceptions (`ops/nmc/misconceptions/pharmacology-2.json`; 1,091 total) and 67 recall prompts (`ops/nmc/recall-prompts/pharmacology-2.json`; 946 total): every Pharmacology concept has at least one of each; 26 items marked check against current guidance (anaphylaxis adrenaline, septic shock vasopressor, Schedule H, leprosy MDT, filariasis MDA, PvPI and others).
- Tags for 13 untagged concepts (`proposedLocal`); 26 presentation links (drugs as the approach to presentations; 1,289 links); 52 confusion pairs (631 total): every Pharmacology concept now has a pair. 52 regulatory and general concepts are left without a presentation on purpose. Test pins updated (misconceptions 1,091; prompts 946/943). AI drafts, not clinically reviewed. Tests 1,816/1,816; check passes.

### 2026-11-25 — Pathology enrichment (local only, not committed)
- 53 prerequisite links (`ops/nmc/reviews/2026-11-25-pathology-links.json`; 2,239 links, no loops): every one of the 195 Pathology concepts now links inside the subject (gaps 52 → 0).
- 71 misconceptions (`ops/nmc/misconceptions/pathology-3.json`; 1,044 total) and 98 recall prompts (`ops/nmc/recall-prompts/pathology-3.json`; 879 total): every Pathology concept has at least one of each.
- Tags for 47 untagged concepts (`proposedLocal`); 49 presentation links (1,266 links, 826 concepts); 58 confusion pairs (579 total): every Pathology concept now has a pair. 30 general-pathology concepts (cell injury, inflammation, neoplasia principles, lab methods) are left without a presentation on purpose. Test pins updated (misconceptions 1,044; prompts 879/876). AI drafts, not clinically reviewed. Tests 1,816/1,816; check passes.

### 2026-11-25 — Obstetrics & Gynaecology enrichment (local only, not committed)
- 42 prerequisite links (`ops/nmc/reviews/2026-11-25-obgyn-links.json`; 2,186 links, no loops): every one of the 103 OBG concepts now links inside the subject (gaps 29 → 0).
- 69 misconceptions (`ops/nmc/misconceptions/obgyn-1.json`; 973 total) and 79 recall prompts (`ops/nmc/recall-prompts/obgyn-1.json`; 781 total): every OBG concept has at least one of each; 31 items marked check against current guidance (ANC contacts, anti-D, DIPSI, AMTSL, MgSO4, screening ages, PCPNDT and others).
- Tags for 8 untagged concepts (`proposedLocal`); 32 presentation links plus two new presentations, "Problems in labour or leaking fluid" and "Reduced fetal movements or small-for-dates" (79 presentations, 1,217 links); 52 confusion pairs (521 total). Left without a presentation: 16 process concepts; without a pair: 2. Test pins updated (misconceptions 973; prompts 781/778; presentations 79). AI drafts, not clinically reviewed. Tests 1,816/1,816; check passes.

### 2026-11-25 — Paediatrics splits proposed (local only, not committed; not applied)
- **Proposed, not applied:** 30 new Paediatrics concepts under existing umbrellas (`ops/nmc/specs/paediatrics_splits_v1.py`, PROPOSED_ONLY): bilirubin encephalopathy, biliary atresia, hyaline membrane disease, transient tachypnoea, meconium aspiration, NEC, ROP, congenital diaphragmatic hernia, abdominal wall defects, VSD, ASD, PDA, coarctation, tetralogy of Fallot, TGA, bronchiolitis, empyema, measles, mumps, rubella, pertussis, diphtheria, tetanus, hereditary spherocytosis, G6PD deficiency, SMA, congenital hypothyroidism, CAH, coeliac disease, cystic fibrosis. 32 objectives on 17 PE codes. A read-only production name check found no clashes (2026-11-25 22:25 IST).
- Enrichment drafted in `ops/nmc/reviews/2026-11-25-paediatrics-splits-enrichment-proposed.json`: 62 links (no loops), 30 misconceptions, 30 recall prompts, 28 pairs, presentation links. Applies only after owner go-ahead (production identities).
- Applied locally: 11 cross-subject links (`ops/nmc/reviews/2026-11-25-paediatrics-cross-links.json`; 2,144 links), e.g. proteinuria → nephrotic syndrome, haemolytic anaemia → thalassaemia and sickle cell disease, neonatal surgical conditions → TOF and anorectal malformations, Rh isoimmunisation → neonatal jaundice. Tests 1,816/1,816; check passes.

### 2026-11-25 — Paediatrics enrichment (local only, not committed)
- 104 prerequisite links between existing Paediatrics concepts (`ops/nmc/reviews/2026-11-25-paediatrics-links.json`; 2,133 links, no loops): every one of the 176 Paediatrics concepts now links inside the subject (gaps 78 → 0). Acute hepatitis → Liver function tests dropped (would loop).
- Also 7 in-subject links for Surgery split concepts (`ops/nmc/reviews/2026-11-25-surgery-splits-links-2.json`) and a local tag for Oesophageal cancer.
- Then: 107 misconceptions (`ops/nmc/misconceptions/paediatrics-1.json`, `-2.json`; 904 total) and 129 recall prompts (`ops/nmc/recall-prompts/paediatrics-1.json`, `-2.json`; 702 total), so every Paediatrics concept has one of each; 47 items marked check against current guidance (vaccine schedules, IMNCI, ORS/zinc, SAM, resuscitation, TB regimens and others). Tags for the 36 untagged concepts (`proposedLocal`), 87 presentation links (1,153 links, 752 concepts; fever kept under the 40-link limit), 87 confusion pairs (469 total). Left without a presentation: 13 process concepts; without a pair: 3. AI drafts, not clinically reviewed. Test pins updated (misconceptions 904; prompts 702/699). Tests 1,816/1,816; check passes.

### 2026-11-25 — General Surgery splits applied (owner go-ahead 21:50 IST; local files not committed)
- **Production write (owner-approved, "Apply the surgery splits and move to next subject"):** batch `nmc-surgery-concepts-splits-v1-20261125` accepted at 2026-11-25T16:24:52Z via `concept_batch_accept_v1`: 74 private identities (hernias, anorectal, hepatobiliary, trauma, skin and swellings, breast, neck, paediatric surgery and others). Receipt pairs digest `a476d7aa…da26a` matched; receipts in `ops/nmc/receipts/surgery-splits-v1-concept-ids.txt`. All learnerPublished false. A name check before acceptance found 3 clashes: "Oesophageal cancer" already exists (reused; SU28.6 binds to it), "Chronic pancreatitis" is an alias of Pancreatitis (no new concept; its misconception and recall prompt attach to Pancreatitis) and the alias "ARM" clashed with the concept Arm (dropped).
- The database stores the sha256 of the batch file as accepted (`907ad6c8…3febc`). Afterwards SU24.1 was removed from the file's scopeCodes (its only concept was dropped); concepts, documents and objectives are identical. Both shas are recorded in `docs/evidence/2026-11-25-nmc-surgery-splits-objective-bindings-v1.json`.
- Registry @31: 84 objectives bound (2,962 objectives, 2,963 bindings, 1,624 concepts); existing rows unchanged (checked); no identity repins needed. Oesophageal cancer's production identity still lists only Pathology as subject (a subject revision would add Surgery; not done).
- Enrichment applied: 95 links (2,022 links, no loops), 76 misconceptions (797), 76 recall prompts (573), 60 confusion pairs (383), 96 presentation links (1,073), tags for the 74 new concepts in `proposedLocal`. Guideline flags rebuilt (178 objectives).
- owner-api pins: pack sha and preview sha updated; `FOUNDATION_DATA_COMMIT` and the preview URL commit must be set to the commit that finally contains this data. Tests 1,816/1,816; check passes. Nothing deployed.

### 2026-11-25 — General Surgery enrichment (local only, not committed)
- 70 prerequisite links between existing Surgery concepts (`ops/nmc/reviews/2026-11-25-surgery-links.json`; 1,895 links; no loops): every one of the 116 Surgery concepts now links inside the subject (gaps 47 → 0).
- 99 misconceptions (`ops/nmc/misconceptions/surgery-1.json`, `surgery-2.json`; total 721, 7 new guideline-sensitive) and 94 recall prompts (`ops/nmc/recall-prompts/surgery-1.json`, `surgery-2.json`; 497 prompts, 495 concepts; 11 marked check against current guidance): every Surgery concept has at least one of each.
- Tags for the 16 untagged Surgery concepts (`proposedLocal`); 48 presentation links (977 links, 629 concepts); 56 confusion pairs (323 total). 20 process concepts (audit, ethics, sterilisation, organ donation) are left without a presentation link on purpose. AI drafts, not clinically reviewed.
- 13 cross-subject links from Surgery umbrellas to existing disease concepts (`ops/nmc/reviews/2026-11-25-surgery-cross-links.json`; 1,908 links), e.g. stomach disorders → gastric carcinoma, bowel → colorectal carcinoma and Hirschsprung disease, biliary → cholecystitis and pancreatic carcinoma, arterial disease → aneurysms, head injury → spinal injuries. Pancreatitis → pancreatic carcinoma dropped (would create a loop).
- **Proposed, not applied:** 16 new Surgery concepts under existing umbrellas (`ops/nmc/specs/surgery_splits_v1.py`, marked PROPOSED_ONLY): oesophageal carcinoma, pyloric stenosis, intestinal obstruction, intussusception, volvulus, haemorrhoids, anal fissure, fistula-in-ano, pilonidal sinus, liver abscess, hydatid disease, cholangiocarcinoma, diabetic foot, abdominal trauma, skin grafts and flaps, hypertrophic scars and keloids. Their links (23), misconceptions (16), recall prompts (16), pairs (11) and presentation links are drafted in `ops/nmc/reviews/2026-11-25-surgery-splits-enrichment-proposed.json`. Needs owner go-ahead: it creates production concept identities.
- Second pass (16:30 IST): 16 more cross-subject links (`ops/nmc/reviews/2026-11-25-surgery-cross-links-2.json`; 1,924 links), e.g. IBD, gallstones, inguinal canal, femoral triangle, lymphomas, melanoma/BCC/SCC, Cushing syndrome, psoas abscess, electrical injuries, tracheostomy, GORD. The proposal grows to 48 new concepts (batch 2 adds 32: hernia types, skin swellings and ulcers, necrotising fasciitis, gas gangrene, perforated ulcer, achalasia, CBD stones, chronic pancreatitis, pseudocyst, Meckel, diverticular disease, rectal prolapse, paediatric anomalies, Buerger disease, mesenteric ischaemia, neck cysts, thyroidectomy, phaeochromocytoma, breast abscess, pneumothorax, haemothorax, flail chest), each with links (60 total, no loops), a misconception, a recall prompt, pairs (27) and presentation links. Still proposed only.
- Third pass (16:45 IST): 3 more cross-subject links (`ops/nmc/reviews/2026-11-25-surgery-cross-links-3.json`; 1,927 links: renal tumours → Wilms tumour, benign breast disease → phyllodes tumour, ischioanal fossa → anorectal disorders). The proposal grows to 76 new concepts (batch 3 adds 28: extradural and subdural haematoma, compartment syndrome, acute limb ischaemia, inhalation injury, urological trauma, haemangioma, neurofibroma, ganglion, furuncle/carbuncle, oral premalignant lesions, pleomorphic adenoma, sialolithiasis, solitary thyroid nodule, fibroadenoma, fibrocystic change, nipple discharge, Paget disease of the nipple, gastric outlet obstruction, hiatus hernia, short bowel syndrome, appendicular mass, anal canal carcinoma, choledochal cyst, acute cholangitis, obstructive jaundice, testicular torsion, epididymo-orchitis). Proposal totals: 97 links (no loops), 76 misconceptions, 76 recall prompts, 45 pairs. Still proposed only.
- Test pins updated (misconceptions 721; prompts 497/495); preview rebuilt and owner-api preview sha updated. Tests 1,816/1,816; check passes.

### 2026-11-25 — General Medicine enrichment (local only, not committed)
- 78 prerequisite links between existing Medicine concepts (`ops/nmc/reviews/2026-11-25-medicine-links.json`; 1,825 links): every one of the 231 Medicine concepts now links inside the subject (gaps 68 → 0). Two candidate links dropped (one would create a cycle, one was weak).
- 138 misconceptions (`ops/nmc/misconceptions/medicine-1.json`, `medicine-2.json`; total 622, 39 guideline-sensitive): every Medicine concept now has at least one.
- 221 recall prompts (`ops/nmc/recall-prompts/medicine-1.json` to `medicine-3.json`; 47 marked check against current guidance): every Medicine concept now has one (403 prompts, 401 concepts). AI drafts, not clinically reviewed. Preview rebuilt, owner-api preview sha updated. Tests 1,816/1,816; check passes.
- Tags for the 49 untagged Medicine concepts (in `proposedLocal`, not production); 81 presentation links (929 links, 597 concepts); 53 confusion pairs (267 total), e.g. viral vs drug-induced hepatitis, IRIS vs HIV progression, dengue vs scrub typhus, tumour markers vs screening, fever vs heat stroke. Every Medicine concept is now tagged; 49 drug, procedure, programme and ethics concepts are left without a presentation link and 74 without a natural confusion partner on purpose. Tests 1,816/1,816; check passes.

### 2026-11-25 — Anaesthesiology tags and presentation links (local only, not committed)
- `data/nmc-concept-tags.json` gains a `proposedLocal` block (10 concepts: the 6 splits, BLS, ALS, Pain, Pain management); production tags untouched; the preview builder uses it only where production has no tags. Apply in production later with `concept_classification_revision_v1`.
- 11 presentation links added (77 presentations, 848 links, 550 concepts): advanced airway in trauma, stridor and arrest; neuraxial and anaesthetic agents in post-operative problems; pain in chest and back pain and headache.
- owner-api preview sha updated; the preview URL's commit must be set to the commit that finally contains this data. Tests 1,816/1,816; check passes.

### 2026-11-25 — Anaesthesiology splits, pairs and aliases (owner go-ahead 04:46 IST)
- **Production writes (owner-approved):** batch `nmc-anaesthesia-concepts-splits-v1-20261125` accepted at 2026-11-24T23:19:06Z via `concept_batch_accept_v1` (6 private identities: Spinal anaesthesia, Epidural anaesthesia, Peripheral nerve blocks, Intravenous anaesthetic agents, Inhalational anaesthetic agents, Advanced airway management; pairs digest `1e0a3052…b650` matched; receipts in `ops/nmc/receipts/anaesthesia-splits-v1-concept-ids.txt`). 13 alias edits via `concept_identity_edit_v1` (e.g. CPR, ACLS, PACU, Capnography, Pulse oximetry, IV cannulation); exported identities in `docs/evidence/2026-11-25-nmc-anaesthesia-alias-edits-identities.json`. All learnerPublished false.
- Registry @30: 13 objectives on the new concepts plus AS5.4 on Local anaesthetics (2,878 objectives, 1,550 concepts); existing rows unchanged (checked); 51 identity digests repinned. Broad concepts kept as umbrellas.
- Layers: 20 links (1,747), 4 confusion pairs incl. spinal vs epidural (214), 6 misconceptions (484), 6 recall prompts (182), guideline flags 177. owner-api pins registry and preview at `93bcfb6`. Not deployed; production fetch still blocked by the private repo.
- Tests 1,816/1,816; check passes.

### 2026-11-25 — Anaesthesiology enrichment; repository is now private
- Anaesthesiology linkage: 26 prerequisite links added between existing concepts (`ops/nmc/reviews/2026-11-25-anaesthesiology-links.json`), so every one of its 26 concepts now links inside the subject (gaps 13 → 0). 18 misconceptions (`ops/nmc/misconceptions/anaesthesiology.json`; total 471) and 14 recall prompts (`ops/nmc/recall-prompts/anaesthesiology.json`; total 160) cover exam points the AS rows do not name: malignant hyperthermia, ASA class, fasting, difficult airway, capnography, LA toxicity, PDPH, suxamethonium hyperkalaemia, fluids. Concept splits (regional, general anaesthetics, airway) still need owner go-ahead. Preview pinned at `9d2aabb`.
- **Found:** the GitHub repository is now private (API reports visibility private). owner-api fetches the registry and preview from raw.githubusercontent.com without credentials, so in production those fetches now get 404 and the Admin NMC preview and foundation registry fail closed. Not fixed (no-live rule). Options: make the repo public again, give owner-api a read-only token, or bundle the data into the function at deploy time. The served-bytes check for this pin could not run for the same reason.
- Follow-up: every Anaesthesiology concept now has at least one misconception and one recall prompt (misconceptions 478, recall prompts 176; BLS and ALS prompts guideline-flagged), and a new presentation 'Problems after surgery and anaesthesia' (77 presentations). Preview pinned at `c284747`.
- Tests 1,816/1,816; check passes. Not live.

### 2026-11-25 — Prerequisite strength review
- Audit: 861 of 1,054 concepts with essential prerequisites have exactly one, none has more than 4, median essential ancestors is 1 (max 23, Coronary revascularisation), so essential is not too strict overall.
- 17 links downgraded essential → helpful (`ops/nmc/reviews/2026-11-25-prerequisite-strength.json`; 'downgrade' decision added to `ops/nmc/apply-prerequisite-review.js`): one cause among several (e.g. alcohol and viral hepatitis → cirrhosis, gallstones → pancreatitis, embolism → ischaemia) or context only. Essential 1,262 → 1,245. Preview repinned at `5393c55`.
- Tests 1,816/1,816; check passes. Not live.

### 2026-11-25 — Guideline flags on objectives (rule draft)
- New layer `data/nmc-objective-guideline-flags.json` (contract nmc-objective-guideline-flags-v1, status rule-draft): 175 objectives whose answers depend on changing documents — national programme or guidance 55, law or regulation 52, dose or regimen 34, staging 22, criteria or cut-off 19. Keyword rules in `ops/nmc/build-objective-guideline-flags.js` (staging excluded for anatomy/physiology/biochemistry; Hilton's law excluded). Admin objective lines show 'Check against current guidance' with the reasons. Preview repinned at `1823be7`.
- Keyword rules miss objectives that need current guidance without naming it, and flag on wording only. Tests 1,816/1,816; check passes. Not live.

### 2026-11-25 — Clinical presentations extended; connective tissue split proposed
- 10 presentations added (66 → 76; 825 links, 538 concepts): constipation, heartburn and indigestion, high or low blood sugar, numbness and tingling, facial weakness, mouth lesions, urinary retention or incontinence, pelvic pain, tiredness, burns. Preview repinned at `27524dd`.
- 'Connective tissue disorders' split prepared, not applied: `ops/nmc/reviews/2026-11-25-connective-tissue-split.json` (Heritable connective tissue disorders ← BC6.2; Systemic autoimmune rheumatic diseases ← GM7.7, GM7.17). Needs owner go-ahead because it changes production concept identities.
- Prerequisite strength: every link is already weighted (1,262 essential, 439 helpful); an audit of whether 74% essential is too strict is open.
- Tests 1,815/1,815; check passes. Not live.

### 2026-11-25 — Confusion pairs extended (AI draft)
- 40 pairs added to `ops/nmc/confusions/pairs.json` (170 → 210; 362 concepts): e.g. iron deficiency vs thalassaemia trait, IBD vs intestinal TB, appendicitis vs ectopic pregnancy, UMN vs LMN facial palsy, basal vs squamous cell carcinoma, snakebite vs scorpion sting, kala-azar vs malaria. 25 proposed pairs already existed and were deduplicated by the builder. Preview repinned at `dbc3abb`.
- Tests 1,815/1,815; check passes. Not live.

### 2026-11-25 — Misconceptions for the next tier (AI draft)
- 83 misconceptions added (`ops/nmc/misconceptions/tier-2.json`), one for every concept with 5–9 dependent concepts that had none; total 370 → 453 (21 guideline-sensitive). Preview rebuilt and repinned at `115f151`.
- Tests 1,815/1,815; check passes. Not live.

### 2026-11-25 — Recall prompts for key foundations (AI draft)
- New layer `data/nmc-concept-recall-prompts.json` (contract nmc-concept-recall-prompts-v1, ai-draft, no clinical approval, no learner activation): 146 prompts, one per concept with 10+ dependent concepts; built from `ops/nmc/recall-prompts/*.json` by `ops/nmc/build-concept-recall-prompts.js`; 1 marked guideline-sensitive (glycaemic tests). Shown in the Admin concept panel as 'Check yourself' with hidden key points. Preview repinned at `bfd1f24`.
- Not a mastery measure; nothing scores answers yet. Tests pass; check passes. Not live.

### 2026-11-25 — Admin concept panel: learning-path graph
- 'Full learning path' now opens with an SVG graph (one column per study step, arrows from each prerequisite to what it supports, current concept highlighted; scrolls sideways on phones), above the clickable list. Path entries carry `from` ids (within the path only). No script, labels escaped. Preview data unchanged.
- Tests 1,814/1,814; check passes; phone-width render checked locally (Dysplasia, 6 concepts). Not live (no-live rule).

### 2026-11-25 — Admin topic pages: concepts in study order
- Each topic's concepts are sorted by study step (unstepped last), and a 'Study order' line lists them as clickable steps (e.g. Physiology › Haematology: 1 Blood composition → 1 Blood groups → 2 Haematocrit …). Objectives stay in NMC order. Web + domain only; preview data unchanged, no repin.
- Tests 1,813/1,813; check passes. Not live (no-live rule).

### 2026-11-24 (later) — Admin concept panel: full learning path
- Collapsible 'Full learning path': every earlier concept (transitively) in study-step order, each clickable; the concept itself is highlighted. 1,326 concepts have a path (median 3, longest 33). Preview data now carries conceptId on Builds on / Leads to; repinned at `5f4306a`.
- Tests 1,812/1,812; check passes. Not live: owner-api redeploy waits for the owner (no-live rule).

### 2026-11-24 — NMC prerequisites: phase-order review (Claude)
- The map's new quality check found 46 links whose prerequisite is first taught in a later MBBS phase than the concept that needs it. All 46 were reviewed (`ops/nmc/reviews/2026-11-24-prerequisite-phase-order.json`): 5 reversed because they pointed the wrong way (Cardiovascular examination before Heart murmurs and JVP; Leprosy before Slit-skin smear; Maternal and child health before Maternal mortality; Apoptosis before Cell injury); 41 kept with a reason (21 spiral teaching, 12 earlier teaching not yet linked, 6 timetable, 1 AETCOM, 1 ambiguous label, Connective tissue disorders).
- Applied by `ops/nmc/apply-prerequisite-review.js`: links stay 1,600, validator confirms no cycles. Admin preview rebuilt; owner-api preview pin moved to `364139d` (checksum `4ee63b66…`, served bytes verified).
- Verified locally: npm test 1,810/1,810, npm run check. Not yet: CI, merge, owner-api deploy (ask owner).
- Follow-up done the same night: 6 links give Lens, Stomach, Spleen and Lower limb venous system their Phase 1 foundations (Eyeball, Optics of the eye, Abdominal viscera, Lymphoid organs, Lower limb regional anatomy); 1,606 links, no cycles; preview pin moved to `a984c35` (`31bf2067…`, served bytes verified). The other four (Haematopoiesis, Growth and development, Immune system, Bilirubin metabolism) are first taught in Phase 2 by NMC itself, so they stay as spiral teaching. Open: whether to split 'Connective tissue disorders'.
- 24 Nov afternoon: 106 AI-drafted misconceptions added (244 → 350), one for every concept that 10 or more others build on and had none (`ops/nmc/misconceptions/foundations.json`; 3 guideline-sensitive). Preview pin moved to `ae24a86` (`3550ecd0…`, served bytes verified). npm test 1,810/1,810, npm run check pass. Also in production: objective MI 6.2 (encephalitis) rewritten as wording revision 207.
- 24 Nov afternoon: 95 AI-drafted prerequisite links put 95 isolated concepts on learning paths (1,606 → 1,701; `ops/nmc/reviews/2026-11-24-prerequisite-off-path.json`); no cycles. Preview pin moved to `2a5dfb3cf0852890ffe5e04144bb6454a7375ddf`.
- Then: second phase-order review reversed 10 of the new links (skill-before-disease); 20 more misconceptions for concepts that became key foundations (350 → 370). Preview pin `ee9da0f`.
- Evening (owner: 'Complete this'): registry @29 replaces the 16 legacy 'applied' depths with printed NMC levels (15 knows-how, 1 shows-how; `ops/nmc/depth-relabels-2026-11-24.json`); owner-api pins registry and preview at `03a8504`. The 2 broad concepts (Obesity 23 rows, HIV infection 16) were reviewed and kept (`ops/nmc/reviews/2026-11-24-broad-concepts.json`): each is one NMC topic, mastery is per objective, and splitting would change concept and objective IDs.
- Milestone 3 (Admin first): the Admin concept panel now shows study step, system/organ/theme tags and 'Leads to' (preview data: leadsTo 688, step 1,532, tags 1,167 from `data/nmc-concept-tags.json`). Preview pin `4b5fff5`. Owner 21:04 IST: nothing goes live until the owner says so.
- PR #535's decision renumbered ADR-158 → ADR-159 because PR #534 already uses ADR-158. Direct pushes to `main` are blocked for the agent; the owner merges both PRs.

### 2026-11-22 — Navigation merges (owner "Go", 12:17 IST)
- Exams › GT Autopsy merged into Past Runs: completed runs open their GT Autopsy; old `section=autopsy` links still show completed runs only.
- Home › Published Material removed (identical to Library › Concept Notes).
- Library › Atlas moved under Media Library as "Anatomy atlas"; `view=atlas` still works and highlights Media Library.
- Not merged: Prerequisite Paths into Knowledge Graph — nesting would make Graph a folder (one extra tap) and the graph's learning view is concept-centred, not the whole-library list.
- Tests 1,810 pass; navigation, UX journey, content workspace, library, exam and public navigation browser checks pass locally.

### 2026-11-22 — Navigation fixes after deep recheck
- Study › Study Now now opens the Study Now card (`/web/medical.html`) instead of jumping past it to the question browser; same for the header search action "Start Study Now".
- Library › My Notes renamed NeuralVault (the single full-note reader, ADR-157); Concept Notes described as "Browse notes"; phone concept shortcut "Read note" opens NeuralVault directly (replaces separate Notes and My notes, 6 → 5 shortcuts).
- Tests 1,809 pass; navigation, public navigation, UX journey, study entry, vault and content-workspace browser checks pass locally.

### 2026-11-22 — Confidence with the answer; NeuralVault single reader (ADR-157)
- Branch `feat/confidence-in-answer-and-vault-reader`. Tests 1,809 pass; check passes; confidence, library, content-workspace, references, vault, navigation, study-entry and correction browser checks pass locally (Chromium). Needs study-api deploy + web build.

### 2026-11-22 — Simplification pass (ADR-156), deployed
- Merged as #528 (`4764678`). Deployed from main by the deploy workflow on owner go-ahead (2026-11-22 01:51 IST): study-api v58, owner-api v31, infrastructure-monitor v8; web rebuilt by Workers Builds. New routes answer 401 unauthenticated.
- Alert backoff verified: the 20:45 UTC monitor run completed (snapshots updated) and recorded no failed delivery events (previously 3 per run). Alert email still needs `RESEND_API_KEY` and `MLOS_ALERT_FROM`.
- Migration applied: provider ledger `20261121205051 retire_learning_event_stream_v1` = repository `20261122010000_retire_learning_event_stream_v1.sql`; v1 gone, v2 present.
- Owner action pending: delete `learner-experiment-api` and `nmc-admin-preview` in the Supabase dashboard (no longer called). Also still deployed but absent from the repo: `internal-qa-bootstrap`, `m10a-media-ingest-once`, `m10a-media-register-once`, `content-reset-once` — owner decision.

### 2026-11-21 — Phone navigation Version 4 (ADR-155), branch `feat/phone-nav-v4`
- Owner chose Version 4 of the navigation design canvas (05:50 IST). Web pages only; no database or edge-function change.
- New: `src/domain/phone-navigation.js` (menu model, your-pages, concept shortcuts, search suggestions, resume record), `web/phone-navigation.js` (DOM), `web/study-resume.js` (Study page writes the device-local resume record), styles in `web/navigation.css`.
- Verified locally: `npm test` 1,803/1,803 (new `tests/phone-navigation.test.js`); `npm run check`; axe WCAG 2.2 (120 audits); all 29 Chromium browser checks incl. headless navigation check (updated for the hidden ≡, focus return to the area chip and dark mode in the account menu); phone walkthrough (menu, last-page return, hold-to-open, pin, resume bar, reading mode, search hints, account dark mode) with no page errors; 120-page capture: no errors, no horizontal scroll.
- Limits: resume bar only knows sessions started on this device; no count badges yet; not checked on the owner's devices; WebKit runs in CI.

### 2026-11-21 — Phone tab bar, filter sheet, sticky NMC search (ADR-154), branch `feat/phone-tabbar-filters-catalogue`
- Owner go-ahead 02:07 IST for the three ADR-153 follow-ups. Web pages only.
- Verified locally: `npm test` 1,796/1,796 (new `tests/phone-tabbar.test.js`); `npm run check`; axe WCAG 2.2 audit (120 audits) passes after forcing full opacity on tab labels; 28 Chromium browser checks incl. headless navigation check. `library-browser-check.js` and `navigation-browser-check.js` updated to close the phone filter sheet before page interactions.
- Not run locally: WebKit, headed navigation check (CI). Not checked on the owner's devices.
- Merged as `c91bd87` (#524) on owner go-ahead 03:13 IST and live on medretica.com; #523 closed as included.

### 2026-11-21 — UI type, spacing and layout pass (ADR-153), branch `fix/ui-type-spacing-layout`
- Owner asked for a phone/tablet/desktop review of fonts, boxes and spacing, then "Fix it".
- Measured before/after on 20 pages × 6 viewports (phone and tablet in both orientations, laptop, wide; signed-out and synthetic signed-in): text under 12px 918 → 250 (all remaining instances are the decorative sign-in mock-up), undersized tap targets 372 → 195 (remaining are inline sentence/footer links, exempt under WCAG 2.5.8), longest estimated line 187 → 112 characters, no horizontal scrolling, no page errors.
- Changes: self-hosted Atkinson Hyperlegible; six-step type scale; 16px text fields (stops iPhone zoom); `web/ui-foundation.css`; NMC catalogue navigation highlight; sign-in content baseline hashes updated for the new stylesheet link and snapped sizes (`tests/fixtures/signin-content-baseline.json`).
- Verified locally: `npm test` 1,793/1,793; `npm run check`; axe WCAG 2.2 audit (120 audits, Chromium) passes; 28 Chromium browser checks pass. Not run locally: WebKit jobs and the headed navigation check (CI covers them). Not yet checked on the owner's real iPhone/iPad.
- Merged as `db2d09f` (#522) on owner go-ahead 02:00 IST and live on medretica.com (stylesheet and font served; phone render confirmed). Next: owner choice on the bottom tab bar, filter sheet and NMC catalogue redesign.

### 2026-11-20 — #508 merged and deployed; sub-topic hierarchy (ADR-144)
- Owner (04:44 IST) asked whether the NMC foundation is on the learner side. Answer: Admin account only (= learner `mdmoazzam291@gmail.com`); `learnerActivation:false`. Owner chose to keep it that way for now.
- On owner go-ahead, PR #508 (19-subject index, "Also taught in …") squash-merged as `c3475d9`; #507 closed (included). nmc-admin-preview redeployed from `c3475d9` by the ADR-140 workflow (run 44662824259; tests and check passed in the run); unauthenticated request → 401.
- Branch `feat/concept-topic-hierarchy`: parent → sub-topic links for concepts and topics (ADR-144). Registry `data/concept-hierarchy.json` (empty), domain `src/domain/concept-hierarchy.js`, CLI `ops/hierarchy/link-subtopic.js`, preview breadcrumb/sub-topics, tests `tests/concept-hierarchy.test.js`. Preview data unchanged (same checksum; no redeploy needed for this change). `npm test` 1,765/1,765; `npm run check` passes.
- Next: MedMCQA import (owner decisions 04:40 IST: rights paused, unverified keys and no source acceptable) — questions link to NMC concepts, appear in Library and Question bank via roll-up, answers kept out of mastery/FSRS evidence until keys are verified.

### 2026-11-20 — NMC preview: 19-subject view with textbook-style integration
- Owner request (02:31 IST): browse like conventional books — a subject's topics, each with the other subjects that teach the same thing.
- Browse by Subject now opens on a 19-subject index in NMC document/phase order (Phase 1 Anatomy, Physiology, Biochemistry → Phase III Part II), each card with topics, concepts, objectives and concepts shared with other subjects. Each topic in a subject shows an **"Also taught in …"** box: per shared concept, the other subjects' objectives (expandable, with NMC code links), labelled "Linked by shared concept (AI-mapped), not NMC's own integration list" — the 2024 metadata holds no integration table. Admin console and the Admin-only learner-page panel both get it.
- Domain: `previewPage` adds `subjectIndex` (no-filter Subject view) and `topics[].integration`; `NMC_SUBJECT_ORDER` is tested against `data/nmc-competency-source-metadata.json`. Preview data unchanged (@28, same checksum). **nmc-admin-preview must be redeployed** for the server part; web pages deploy from `main`.
- Verification: `npm test` 1,760/1,760; `npm run check` passed; local Playwright/Chrome at 390/820/1180/1440 px: index (Anatomy first) → Anatomy → integration box → expand → concept → Back to Anatomy; no overflow/console errors; earlier overlay scenarios re-run green.

### 2026-11-20 — NMC foundation panel on learner pages, Admin account only
- Owner request (00:35 IST): show the NMC foundation in the Admin account's own Library / NMC topics / Vault, not to other learners (option 1 of three; recall cards and single-account publication not chosen).
- New `web/nmc-admin-overlay.js` (+ boot, CSS): a collapsed "NMC foundation · Admin preview (AI draft)" panel in Library and NMC topics (full subject/concept browser) and Vault (opens on the selected concept). Rendered only after the server confirms Admin (`review.me()`, same check as the Admin menu); data from the Admin-gated `nmc-admin-preview` (403 for others), loaded only when the panel is opened. No publication, no study/question or catalogue writes; `learnerActivation:false` unchanged. Study Now/Exams unchanged (NMC has no questions).
- `mountLearnerPreview` gains optional `initial` (auto-load; on focus/pageshow reload only if the signed-in user changed, hide on sign-out). Admin console behaviour unchanged. Coupling baseline: `web/nmc-admin-overlay-boot.js` uses the existing Supabase auth adapter (reviewed).
- Verification: `npm test` 1,754/1,754; `npm run check` passed. Local Playwright/Chrome: signed-out → no access check, nothing shown; non-admin → one access check, no preview request, nothing shown; Admin at 390/820/1180/1440 px → closed panel, no load until opened, concept index → HIV infection, focus keeps the page, sign-out hides data, no overflow/console errors; Vault → selected concept, switching concept remounts; real library/nmc-catalogue/vault pages as a guest → slot hidden, no errors. Admin console preview re-checked at four sizes.
- Not yet: CI, merge, production check with the owner's session. Deploy = web pages only (Cloudflare from `main`); no edge-function or database change.

### 2026-11-20 — Learner access protection (ADR-143)
- Per-learner request quotas (study-api), Throttle/Unthrottle actions, Access Signals panel + Action Inbox item, invisible trace mark on session question stems with an admin trace tool, AI-crawler robots.txt, Terms update.
- Verified: npm test 1,755 pass; npm run check pass. Migration applied and study-api/owner-api deployed 2026-11-20 (~19:30 UTC). Not yet: live signed-in check.

### 2026-11-19 — NMC Admin learner preview: concept-wise browsing; full-coverage audit
- Admin learner preview (`nmc-admin-preview`) now browses two ways, per the subject-wise/concept-wise decision: **Subject** (unchanged; search now also matches concept names, and each objective's concept name opens that concept) and **Concept (across subjects)**: an index of all 1,544 concepts (filter by subject or name/exact NMC code) and a concept page listing only the subjects that link to it, objectives grouped by subject with topic, and the AI-draft concept layers. Read-only; `learnerActivation:false` and the Admin-only banner on every view.
- Preview data unchanged (registry @28, checksum `2d056482…0787`); no re-pin needed. Only function code changed: **nmc-admin-preview must be redeployed** (ADR-140 workflow) for production to show the concept view.
- Coverage audit (repo + live DB, read-only): preview = 2,865/2,865 registry objectives, 19/19 subjects, 1,544 concepts (1,543 accepted identities + learner concept Brown-Séquard), all 1,600 prerequisite links, 170 confusion pairs, 244 misconceptions, 66 presentations (759 links); 2,633/2,634 NMC rows bound (PS9.2 official deletion). DB: 1,543 acceptances, 0 accepted without draft; 4 unaccepted private drafts (engineering test draft C-dd9b3a6e; deferred COPD/asthma respiratory drafts C-89191b5c, C-305ac1fc, C-f2c27acd) are not in the preview and were left in place (immutable audit records, never learner-visible). Nothing deleted. `foundation_objective_revisions` = 0 (no owner objective edits yet).
- Verification: `npm test` 1,751/1,751; `npm run check` passed (local Node 22; CI uses 24). Local Playwright/Chrome run with real data at 390, 820×1180, 1180×820, 1440 px: concept index → HIV infection (8 subjects) → back; subject list → concept link → back to the same subject; no horizontal overflow, no console errors, link targets 28 px. Not verified: production after redeploy with the owner's session.

### 2026-11-19 — Two-factor for learners; learner journey dashboard (ADR-142)
- Account → Sign-in & Security: turn two-factor on/off (admins: status only, managed in Admin Security). Code prompt on every signed-in app page. Server gate in `learner_runtime_access_v1` (migration `20261119150000`).
- Admin → Observed Learning gains a "Learner journey" block from `owner_learner_funnel_v1` (owner-api `/learner-funnel`).
- Verified: npm test 1,747 pass; npm run check pass. Owner enrolled a verified TOTP factor before this change (1 factor in production).

### 2026-11-19 — Admin two-factor sign-in, audit log and payments views (ADR-141)
- Admin-POV audit: the owner console (18 views) lacked two-factor sign-in, a viewer for the immutable admin audit tables, and a payments view.
- Added TOTP two-factor for admins (server-enforced in owner-api, nmc-admin-preview, review-api admin routes and content-library-api admin routes; admin page code prompt; self-service setup in Admin Security). Added read-only Admin Audit Log and Payments panels with owner-api `/audit-events` and `/billing-summary`.
- Merged (#498, `ebae810`) and deployed by the ADR-140 workflow: owner-api v28 (also registry @28), review-api v33, nmc-admin-preview v31, content-library-api v8; all boot. Until the owner enrols a device nothing changes for sign-in.
- Verified: npm test 1,744 pass; npm run check pass. Live DB checked: audit and billing tables exist; 0 MFA factors. Not verified: browser flows on phone/tablet (CI browser jobs run on the PR); a real TOTP enrolment against production Auth.

### 2026-11-19 — Learner UX honesty pass and source-rights correction
- Audit (local app, phone size, fed the real production learner state via `content_library_snapshot_v1` for a test learner): no crashes or overflow; learners see 0 concepts, 0 questions, 0 notes.
- Home and Study now say "Questions and notes are being prepared" with links to the NMC curriculum and exam goals, instead of "Your scheduled reviews are up to date". Dead-end links hidden when empty (Start due reviews, past-paper browse).
- Plain-language rewrite of internal phrases (capacity gate, mastery inference, server-generated autopsy, preregistered gates, blueprint fidelity). Tests keep the same no-mastery/no-fidelity guarantees with new wording.
- Library on phones hides the repeated intro and generic welcome on section pages.
- Production data fix (migration `20261119120000_correct_catalog_source_rights`, applied): recall compilation `SRC-be6ce72162b7a18d92bf` public_domain → unknown; AHA aortic slide set and GeneReviews OTC → citation_only. US federal sources unchanged.
- Verified: npm test 1,735 pass; npm run check pass; study-entry, ux-journey, exam, retention, library and main browser checks pass locally.

### 2026-11-19 — Chromium CI time limit 20 → 30 minutes
- The Chromium `browser` job was cancelled at 20 minutes on a docs-only PR (#496); no test failed. Its last 14 runs took 10–19 minutes, so the limit had no headroom.

### 2026-11-19 — study-api: auth and runtime-access checks run in parallel (deployed v55, verified)
- Same pattern as review-api v32: `learner_runtime_access_v1` starts alongside `getUser` using the token's unverified `sub`; its result is used only if `getUser` returns the same user id. Route reads are unchanged.
- Live study-api v54 was checked file-by-file against `main` before this change (identical, including `data/preparation-curriculum.js` and `src/domain/preparation-pathways.js`).
- Merged as #494 (`5afe257`); deployed by the ADR-140 workflow (run 44506033130, commit `b4ad40f`) as study-api v55 at 10:29 UTC. All 11 deployed files verified byte-identical to `main` (including `data/` and `src/` imports). Verified with the owner's signed-in visit at 10:39 UTC: every review-api v32 and study-api v55 request returned 200 (no 5xx). First page: progress/questions/revision/readiness 455–581 ms (were 1.9–2.1 s in the morning's first visit); second page: 182–292 ms; warm `/me` 174 ms (median 491 ms before). Single visit, so treat as indicative, not a measured median.
### 2026-11-19 — Manual GitHub workflow for edge-function deploys (ADR-140)
- Added `.github/workflows/deploy-supabase-function.yml`: owner-triggered, `main` only, confirmation by retyping the function name, tests and checks first, `production` environment, deployed commit and version in the job summary. Owner added the secret and variable (scoped token: this project only, Edge Functions read-write, Project Settings read, 90-day expiry ≈ 17 Feb 2027). First run (44503071142, study-api) stopped safely at the CLI's confirmation prompt with nothing changed; `--yes` added.

### 2026-11-19 — review-api: auth checks run in parallel (deployed v32)
- `review-api` now starts `getUser`, `learner_runtime_access_v1` and (for `GET /me`) `content_admin_status_v1` at the same time, using the token's unverified `sub` only to start reads. Results are used only after `getUser` verifies the token and returns the same user id; otherwise the old sequential path runs. The early admin-status query is wrapped in `Promise.resolve` so the lazy Supabase query runs once.
- Trade-off: a request with a forged or expired token now also triggers one cheap runtime-access read (and, for `/me`, one admin-status read) before being rejected with 401.
- Deployed via Supabase MCP as review-api v32 at 2026-11-19 07:12 UTC (previous v31 matched `main` exactly). Deployed files verified byte-identical to the repo. Not yet verified with signed-in traffic: the workspace cannot reach the API, and no requests had arrived when checked. Rollback: redeploy `supabase/functions/review-api/` from `origin/main` before this branch.
- Verified 2026-11-19 08:18 UTC with the owner's signed-in iPhone session: two `/me` calls returned 200; no 5xx since deploy. Logs show `/auth/v1/user`, `learner_runtime_access_v1` and `content_admin_status_v1` starting together (08:18:38.709–.714) and finishing in ~0.55 s total. Those two calls still took ~3.0 s because they were the first run of the new version: ~2.4 s passed before the function's first outbound call (one-time load after deploy; the reported `boot_time` was 32 ms). A warm `/me` timing is still to be measured.
- Same visit, study-api v54 (unchanged, sequential): progress/questions/revision 1.9–2.1 s, with `getUser` ~0.59 s then runtime access ~1.0 s before route work. A warm study-api request in the same visit took 217 ms (getUser 21 ms, runtime access 51 ms), so first calls on new connections dominate.
- Expected effect: `/me` drops from about three sequential round-trips (median ~0.5 s) to roughly the auth-server call alone. Re-measure with the STATUS 2026-11-19 log queries.

### 2026-11-19 — NMC foundation: presentations and misconceptions (ADR-139)
- Admin learner preview now shows these layers per concept (builds on, confused with, misconceptions, presentations) in each topic.
- Clinical presentation layer: 66 presentations → 517 concepts (759 links, cause/approach). Misconception library: 244 high-yield wrong beliefs with corrections and error kinds (15 guideline-sensitive). Both AI drafts, Admin-only data, no redeploy needed.
- System tags already on 1,531/1,543 identities; skin and mental-health systems missing from the vocabulary (deferred). High-yield tiers wait for PYQ data.

### 2026-11-19 — API preconnect; server latency measured
- Pages now open the API connection early (`web/api-preconnect.js`, loaded right after `appearance-boot.js` on all 21 pages; one reviewed `supabase` coupling entry; test pins it to `cloudConfig.projectUrl`). Verified in Chromium on exam, account and privacy pages with no console errors.
- Measured from existing production logs (last 24 h, no new learner data collected): learner function boot time averages about 35 ms (max about 220 ms), so cold starts are not the main cost. Every authenticated request first calls `/auth/v1/user` (median 398 ms, p90 823 ms), then `learner_runtime_access_v1` (median 116 ms, p90 578 ms), then its own query, all in sequence. Slowest routes: `review-api/me` (median 491 ms, p90 1,421 ms), `study-api/progress`, `/questions`, `/revision/due`, `/exam-simulator/readiness` (medians 570–680 ms, p90 about 1.5 s).
- `learner_runtime_access_v1` already rejects deleted users, suspended users and inactive sessions from the database. Proposed next step (not done; auth-boundary change, needs owner approval): run the three checks in parallel, and verify the token signature locally instead of calling `/auth/v1/user` if the project uses asymmetric signing keys.

### 2026-11-19 — webkit CI time limit
- Main run on `b319576` failed: webkit was cancelled at 15 minutes (check and browser passed). Cause: PR #483 added the accessibility audit to both browser jobs but raised only Chromium's limit. Webkit limit raised to 25 minutes on `fix/webkit-ci-timeout`.

### 2026-11-19 — Learner UX follow-ups merged (PR #486)
- PR [#486](https://github.com/mdmoazzam291/Medical_Learning_OS/pull/486) was squash-merged into `main` as `e4f6ce7c37fefab3492630196139f68b3e4631d6` on 2026-11-18 18:43 UTC. The PR head was `8f8728b0365263fbdfcedc8751b27987f94492fd`.
- Post-merge GitHub Actions workflow [#3427](https://github.com/mdmoazzam291/Medical_Learning_OS/actions/runs/44372765762) completed successfully on the merge commit: `check`, `browser` (Chromium), and `webkit` all passed.
- Included: learner-facing memory-check and sign-in/recovery copy; preparation-goal profile loading timeout/retry and save guard; restored Profile and Account & Security destinations; notification placement; learner-facing Exam Mode readiness and recovery copy; updated browser assertions.
- Navigation: the reported duplicate Account navigation is **not yet reproduced**. Current source renders Profile, Preferences, Plans, Account & Security, and Sign out in the signed-in account menu; Profile and Account & Security are distinct destinations/anchors within the account experience. Existing unit/browser checks verify expected menu entries, but do not establish the user's reported duplicate. Do not remove either destination or change shared navigation without a concrete page, viewport, auth state, and reproduction sequence.
- Cloudflare PR preview build/deployment was reported successful before merge. This session verified the GitHub post-merge workflow; it did not independently perform a visual inspection of the live production site.
- Documentation follow-up commit [`690c25a29d4d35ff0e4b23a49de8d0dcdaf0ba7a`](https://github.com/mdmoazzam291/Medical_Learning_OS/commit/690c25a29d4d35ff0e4b23a49de8d0dcdaf0ba7a) also passed workflow [#3428](https://github.com/mdmoazzam291/Medical_Learning_OS/actions/runs/44391794239): `check`, Chromium `browser`, and `webkit` all completed successfully. This verifies the updated status and handoff documentation commit.
- Deferred separately: shared client-side navigation/app shell and instrumented edge cold-start latency. Do not fold these into the Account navigation investigation.

### 2026-11-18 — Learner loading: fewer requests, no false consent error
- Investigated owner's phone recording (12:37–12:44 IST) against production function logs: no learner call failed. Slowness = 5–6 API calls per page load (0.3–2 s each, ~2 s on cold start), CORS preflights, full page reload on every section switch, and a duplicate `review-api/me` per page.
- `src/adapters/cloud-review.js`: concurrent `me()` calls for the same session share one in-flight request (no caching after it settles; separate sessions never share). Removes one request per page load. Tests in `tests/cloud-review.test.js`.
- `web/account.js`: the retention card showed "Consent status is unavailable… Retry account data" while the consent call was still loading; it now shows "Checking pilot status…" and keeps the error only for real failures.
- `web/exam.js`: production and internal-test readiness checks now run in parallel (the internal check's 403 for non-testers is expected and still handled as "not allowed").
- Not changed: CORS max-age is already 86400 s (Safari caps preflight caching). Remaining latency comes from edge-function cold starts and full-page navigation; a shared app shell/client-side navigation would be the structural fix.
- Verified: `npm test` (1,729 pass), `npm run check`; exam, main browser, navigation and auth-recovery browser checks pass.

### 2026-11-18 — Fix palette flash (sage → lavender) on every page load
- Owner-reported (phone screen recording): pages flashed the default sage palette before switching to the saved lavender. Cause: `web/navigation.js` (a deferred module) set `data-palette`/`data-appearance`/`data-surface-style` only after first paint.
- Fix: new classic `web/appearance-boot.js` loaded first in `<head>` of all 21 navigation pages applies the saved `mlos-navigation-v1` theme, palette and surface style before first paint (same validation/defaults as `validatePreferences`). Added to the static allowlist in `scripts/public-surface.js`.
- Verified: browser probe showed first-paint palette was unset (default sage) before the fix and the saved lavender/dark after it on Home, Study, Exam, Library and Account; new `tests/appearance-boot.test.js`; full `npm test` (1,727 pass), `npm run check`, brand (48 cases), public-policies and navigation browser checks. Updated the policy-page script expectation and the reviewed sign-in HTML hash for this intentional change.

### 2026-11-18 — Accessibility audit extended to signed-in learner states and WebKit
- `scripts/accessibility-browser-check.js` now runs two passes per engine: 17 signed-out pages plus 13 signed-in learner pages (Home/Study Now, Account, Study, Today, Library and concept notes, NeuralVault list and a concept with its canonical note, Exam, Retention, Review, NMC catalogue, Plans) at four viewports = 120 audits.
- Signed-in pass uses a synthetic non-admin session and synthetic GET fixtures (reusing `tests/fixtures/preparation-fixture.js`); any non-GET request or page script error fails the run. Other external origins are blocked.
- Runs in Chromium (browser job) and WebKit (macOS webkit job, iPad-closest engine). Per-engine JSON reports are uploaded with the screenshot artifacts.
- Coupling baseline: added the reviewed test-only `supabase` marker for this script (synthetic session key and stubbed API origin, same pattern as the library/vault checks; no SDK or real calls).
- Limits: the Today workspace renders its "Workspace unavailable" fallback under the generic fixtures (still audited, but not its populated state); admin pages are not audited.
- First run (Chromium and WebKit agreed): one serious finding on every signed-in page at phone width — WCAG 2.5.3 Label in Name. The phone menu button shows the current master (e.g. "Study") but was named "Expand navigation", so voice-control commands using the visible word failed. Fixed in `web/navigation-view.js`: the phone button is now named "<Master>: expand/collapse navigation"; the desktop rail keeps "Expand/Collapse navigation". Updated `tests/navigation-view.test.js` and the phone selectors in `scripts/navigation-browser-check.js`.
- Verified locally: `npm test` (1,724 pass), `npm run check`, navigation browser check (172 nested leaves, touch, history, pins) and the two-pass audit plumbing.
- CI: audit passes in Chromium and WebKit (120 audits each, 0 violations). The Chromium job hit its 15-minute limit on one run (install step took 6.5 min; audit adds ~1.5 min to an ~11-minute job), so its timeout is raised to 20 minutes.

### 2026-11-18 — Automated accessibility audit (axe-core, WCAG 2.2 A/AA)
- New `scripts/accessibility-browser-check.js`: audits 17 learner-facing/public pages at phone (390), tablet portrait (820), tablet landscape (1180) and desktop (1440) with axe-core 4.14.1 in the Chromium CI job. External requests blocked; `bypassCSP` is used only so the test can inject axe (production CSP unchanged).
- Gate (`scripts/accessibility-gate.js`, tests in `tests/accessibility-gate.test.js`): serious/critical violations fail CI unless recorded with a reason in `ops/accessibility/baseline.json` (empty; never auto-refresh). Moderate/minor are advisory. JSON report is uploaded with the screenshots artifact.
- Scope limits: signed-out/public render states only; signed-in learner states, admin pages and WebKit are not yet audited. axe catches roughly a third to half of WCAG issues; it does not replace manual review.
- First CI run (axe 4.14.1, 68 audits): no moderate/minor findings; one serious `color-contrast` failure on `/web/account.html` at tablet portrait and landscape. Root cause was a layout bug: at <=1220px the shrunken phone illustration's tab bar overlapped the dark "Start today's plan" button, putting muted text on dark green. Fixed in `web/account-landing.css`: the tab bar now has its own opaque background and divider, and the illustration's spacing is tightened at <=1220px so the full mock screen fits. Desktop unchanged. The sign-in content guard hash (`tests/fixtures/signin-content-baseline.json`) was updated for this intentional, reviewed CSS change.
- Verified locally: full `npm test` (1,724 pass) and `npm run check`; brand, public-policies, public-home and auth-recovery browser checks pass; tablet/desktop screenshots inspected. Baseline remains empty.

### 2026-11-18 — Confusion pairs ("commonly confused with")
- `data/nmc-concept-confusions.json` (new): 173 AI-drafted undirected pairs across 324 concepts, each with the key discriminator (e.g. nephrotic vs nephritic, DKA vs HHS, open- vs angle-closure glaucoma, hanging vs strangulation). Validated by `src/domain/nmc-concept-confusions.js`; source `ops/nmc/confusions/pairs.json`; builder `ops/nmc/build-concept-confusions.js`.
- Purpose: misconception detection (a wrong answer that picks the confused concept) and compare cards. Not faculty-reviewed; not yet used by the app.

### 2026-11-18 — Cross-concept prerequisites complete (all 19 subjects)
- Added preclinical/paraclinical internal links: Physiology 133, Biochemistry 71, Pathology 105, Pharmacology 68, Microbiology 32, Anatomy 119 (incl. clinical anatomy and embryology chains). Total 1,600 links (1,234 essential); 1,269 of 1,544 concepts have at least one prerequisite. The remaining 275 are structures, laws, programmes or skills without a real prerequisite.
- The cycle check caught one cross-batch contradiction (Antimicrobial resistance vs Antimicrobial chemotherapy); kept chemotherapy → resistance.
- AI-drafted; not faculty-reviewed; not yet used by the app.

### 2026-11-18 — Cross-concept prerequisites: all clinical and paraclinical subjects
- Added Community Medicine 67, Forensic Medicine 61, ENT 52, Ophthalmology 49, Orthopaedics 45, Dermatology 35, Psychiatry 15, Anaesthesia 19, Radiology 17 links. Total 1,072 links (817 essential) across 771 concepts; acyclic; none over the review mark. Remaining: links inside preclinical subjects (Anatomy, Physiology, Biochemistry) and leftover paraclinical internals. AI-drafted; not used by the app yet.

### 2026-11-18 — Cross-concept prerequisites: Surgery, Paediatrics, OBG
- Added 137 Surgery, 134 Paediatrics and 100 OBG links (`ops/nmc/prerequisites/*.json`). Total 712 links (557 essential) across 479 concepts; acyclic, none over the 6-link review mark. Concepts already linked by an earlier subject keep their links. Unlinked remainders are structures, skills or programme topics without a real prerequisite. AI-drafted; not used by the app yet.

### 2026-11-18 — Cross-concept prerequisites: Medicine
- `data/nmc-concept-prerequisites.json` (new, separate from the objective registry): 341 AI-drafted "understand A before B" links for Medicine (271 essential, 70 helpful), covering 215 concepts; 16 Medicine concepts have no real prerequisite (skills, ethics, imaging) and are left unlinked. Direct prerequisites only; no cap per concept, more than 6 flagged (none).
- Validated by `src/domain/nmc-concept-prerequisites.js` (known concepts, no duplicates/self links, acyclic). Source list: `ops/nmc/prerequisites/medicine.json`; builder `ops/nmc/build-concept-prerequisites.js` adds subjects one at a time.
- Not yet shown in the app; not faculty-reviewed.

### 2026-11-18 — NMC foundation marked complete (subject-competency scope)
- Owner decision (ADR-138): foundation complete for the 2,633 live subject competency rows; AI-drafted objectives, no faculty review, no learner material.
- The five non-subject parts are kept separate in `data/nmc-non-subject-curriculum-deferred.json` (counts, overlap, recommendation, pointer to the retained audit branch `feat/nmc-support-cohort-reconciliation-20261103` @ `5524c5a`). AETCOM is the first candidate if ever needed.
- Production: nmc-admin-preview v30 on registry @28 with concept layers; owner-api v27 still on @27 (repo pins @28; redeploy pending, deferred to save usage).

### 2026-11-18 — Registry @28: quality-audit fixes
- Seeded audit (60 objectives, 60 prerequisite links, 20 confusion pairs): wording and NMC row matches sound; one systematic issue — 146 clinical-phase objectives carried the classifier's fallback 'mechanism' label.
- Owner rule: keep 'mechanism' only where the NMC competency text asks for it. Checked each against the official NMC 2024 text: 27 kept, 119 relabelled (treatment-selection 39, procedural-skill 16, ethics 10, prevention 10, others). Wording, IDs and bindings unchanged; same-concept prerequisites recomputed (1,532).
- Radial nerve injury ← Humerus fractures reversed (helpful); Abdominal examination → Abdominal pain in children now helpful; 3 general-vs-specific confusion pairs removed (170 left).
- Evidence: `docs/evidence/2026-11-18-nmc-fallback-task-relabels-v1.json`, `...-prerequisites-and-review-v3.json`. AI-authored; not faculty or clinical review.

### 2026-11-18 — Registry @27: duplicate wordings resolved; identity re-pin script
- The 8 @26 duplicate-wording findings are rewritten (GM9.8, GM14.1, GM14.2 split into their two skills; MI4.2/MI4.3 name their own condition). No IDs removed; all 2,865 objectives auto-checked. Evidence: `docs/evidence/2026-11-18-nmc-duplicate-wording-fixes-v1.json`, `...-prerequisites-and-review-v2.json`.
- `ops/nmc/repin-identity-digests.js <export.json> --write <n>` re-pins registry digests to current identities after owner label/alias edits (SQL export query in the script header).

### 2026-11-17 — NMC gaps closed: prerequisites, review state, owner edits, acceptance speed, GM28.18
- Registry @26 (PR #471): 1,549 same-concept prerequisite links on 1,015 objectives (know → recognise → act, then preclinical → paraclinical → clinical; acyclic). Cross-concept prerequisites not authored. `reviewState` from deterministic wording checks: 2,857 auto-checked, 8 needs-attention (duplicate wording). Evidence: `docs/evidence/2026-11-17-nmc-prerequisites-and-review-v1.json`.
- Acceptance speed: name-conflict check was ~320 ms per item at 1,543 identities (nested scan). New trigger-maintained `content_concept_identity_names` index (unique per name; reads current identities). Local check: 200-item batch over 302 identities in 373 ms.
- Owner edit path: `concept_identity_edit_v1` (label/aliases; append-only, digest-guarded, learner-visible refused) and `foundation_objective_revision_v1` (wording; registry = revision 0). owner-api `POST /concept-identity-edits` and `/foundation-objective-edits`; Admin foundation panel has Edit wording / Edit concept name. Owner edits are not faculty review.
- GM28.18: draft "COPD exacerbation management" is a narrower unaccepted proposal, not a duplicate; no change (ADR-137).
- Verification: `npm test` 1,714 pass; `npm run check`; `scripts/concept-identity-edits-db-check.js` on local PostgreSQL 16; PRs #471/#472 merged with all four checks green.
- Production: both migrations applied; name index backfilled (2,447 names); conflict check 6 ms in production (was ~320 ms). owner-api v26 and nmc-admin-preview v27 deployed. Not yet exercised with an authenticated Admin request from this session.

### 2026-11-17 — Deploys, open-PR inventory, product principles
- Deployed owner-api v25 (registry @25, overlay-checked validation) and nmc-admin-preview v26 (@25 Admin learner preview). PR #468 merged after all four checks passed.
- `docs/PR_INVENTORY-2026-11-17.md`: 76 open PRs grouped; owner approved closing 75 (PARSE rebrand dropped). `tests/account-oauth-redirect.test.js` restored from #229 as a regression guard.
- `docs/PRODUCT_PRINCIPLES.md`: durable design rules (exam yield ≠ forgetting, competence vs session state, no early RL/bandits, measure transfer, no learning-style labels).

### 2026-11-17 — Registry @25: learning metadata; full Admin learner preview
- `src/domain/nmc-learning-metadata.js` + `ops/nmc/apply-learning-metadata.js` (deterministic, AI-authored rules; evidence `docs/evidence/2026-11-17-nmc-learning-metadata-v1.json` lists every change). Objective IDs and wording unchanged.
- Task: the 1,875 objectives tagged `mechanism` re-tagged to the question-intelligence vocabulary by the earliest-mentioned focus (747 remain mechanism; e.g. etiology 158, differential 155, interpretation 160, treatment-selection 75). New `taskFacets` lists every task an objective names (1,613 one, 833 two or more).
- Context: population `children` (256, Paediatrics rows) and `women` (146, OG rows); jurisdiction `india` for Forensic and Community Medicine (317); others `not-specified`.
- New `assessability`: in-app 2,012; in-app-partial 799 (shows-how or procedural); offline-only 54 (performs). Validator requires both fields from @25.
- Admin learner preview rebuilt from the registry: all 2,865 objectives with task and assessability; a subject or search is required before listing; banner states AI-drafted, not faculty-reviewed.

### 2026-11-17 — Overlay-checked registry validation; history archived
- `validateFoundationDrafts` and `foundationDraftPage` now require the reference overlay; each exception binding must match its overlay row (search alias or topic group for resolved codes/headings, official replacement for amendment rows); deleted rows never bind. Negative tests cover a missing overlay, a missing row, a wrong kind, a forged basis, a deleted row and a standard row claiming an exception basis. owner-api loads the overlay as a seventh pinned data file (pin commit `bbccf9c`); owner-api is not yet redeployed — the deployed v24 still serves the CI-validated @24 data and will be redeployed with registry @25.
- PS 2.1* overlay note corrected: printed form kept; PS2.1 is a search-only alias; asterisk meaning unresolved.
- STATUS.md and AI_HANDOFF.md history moved unchanged to `docs/archive/`; both files now hold current state only. PROJECT_CONTEXT.md reconciliation date updated.

## 2027-01-01 — Unified Release Desk (offline candidate)
- Shared Release tab and private review decision lane; current verified owner media inspection/local comparison; legacy text-only exact-version release and read-only release event history reused. Original/held revised release and image authority remain blocked. No production operations or new migration. Local code commit 09bf66ac655d4e2b4290676cc538588dd0424b43. Full suite 2391 pass/49 skipped/0 fail, focused final 38 pass; browser unavailable locally; hosted browser validation remains required.

## 2027-01-01 — Release Desk immutable private media continuation
- Offline code commit 86eca350bf26f3c9f81039dc752c68980f2fe5bd, proposed 0028 only. Immutable private old/new media candidate, explicit source-reference claims, exact media/held review evidence and request/version guards, provisional nonclinical applicability, fresh private owner check and revocation. Image-backed learner release, original/held publication and 0027 holds unchanged. All reviewed legacy path overwrites blocked; 0028 prospective registered-path immutability. Full fictional suite 2407 pass/49 skip/0 fail; browser unavailable locally. No hosted writes. Draft PR and synthetic CI require owner go-ahead; migration and merge separate.
