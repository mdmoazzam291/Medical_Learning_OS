# AI handoff — current state

Checked: 2026-12-13T21:00Z. Full history up to this date: [archive/AI_HANDOFF-through-2026-11-17.md](archive/AI_HANDOFF-through-2026-11-17.md) (read only when an older decision is needed). Always verify live `main`, open PRs and production before acting; this file is a snapshot.

## Owner standing instructions
- **No-git rule (from 2026-11-25) lifted for landing the NMC work** on the owner's go-ahead 2026-12-03 18:27 IST ("Ok do recommend work if safe"): commit, push and a PR only; merging and deploying still need the owner. Checkpoint `54cb4eb` on `feat/nmc-prerequisite-phase-review`; landing branch `feat/nmc-foundation-landing` merges it into `main` `1a7e9ce`. Registry @38 (3,096 objectives, 1,730 concepts). Split identities accepted in production before the 28 Nov D1 copy: Surgery 74, Paediatrics 30, Medicine/OBG/Microbiology/Psychiatry/Community 47, round-2 29, Anaesthesiology 6.
- **Nothing goes live until the owner says so** (2026-11-24 21:04 IST): no merges, deploys, migrations or production data writes; keep work on branches and keep the claude.ai Project map files updated.
- Complete the NMC foundation and necessary follow-up tasks; no private-bank question import yet.
- Faculty/clinical review is skipped by owner instruction (2026-11-17 19:29 IST). All objectives are AI-authored drafts; never describe them as clinically or faculty reviewed.
- Learner publication only on explicit owner instruction.
- Deploy via the Supabase MCP tools or, for edge functions, the manual workflow `deploy-supabase-function.yml` (ADR-140, owner 2026-11-19); do not work around environment permission checks.
- Merge only after Workers Builds and `check` pass, plus `browser` when it runs; macOS `webkit` runs monthly and on manual runs (ADR-192, owner 2026-12-05: private repository on GitHub Free). Agents never push to `main`.
- Low-risk merge rule (ADR-224, owner 2026-12-13; in force only once its pull request is merged): a pull request touching only `web/*.css`, `docs/**`, or tests and browser checks for those files may be merged by an agent after CI passes, a review comment ending "Reviewed: OK to merge" from a Claude session that did not write it, and the owner's standing approval for that brief. Not low-risk: new or changed ADRs, owner standing instructions, content contracts, continuity, product principles, `docs/workflows/`, and pull requests that only change checks. Everything else needs the owner's go-ahead naming the pull request.

## Active task — owner visual brief section 7: installed app (2026-12-13, Claude)
- Checked 2026-12-13T22:45Z. Section 6 merged as #626 `2297f3d`. Section 7 (ADR-233, amends ADR-229 and ADR-231, keeps ADR-212): branch `feat/visual-section-7-pwa`, PR #627. `web/manifest.webmanifest`: `shortcuts` (Study Now, Library, NeuralVault) with `web/shortcut-<study|library|vault>-<96|192>.png`, `screenshots` `web/install-narrow.png` 780×1688 and `web/install-wide.png` 1280×800, `theme_color` `#FFFFFF`, `background_color` `#FAFAF7`. `apple-mobile-web-app-status-bar-style` `default` on every manifest page except `web/account.html` (frozen). `web/pwa-register.js` close button is Lucide `x`. PNGs are drawn in CI by `scripts/pwa-assets-capture.js` into the screenshot zip's `pwa/` folder and copied into `web/` (no local SVG rasteriser). Listed in `scripts/public-surface.js`. Checks: `tests/pwa-install.test.js`; layout check ADR-233 audit.
- Exact next action: CI and screenshots → separate review → merge (owner's 16:32Z instruction) → section 8 (forms and inputs; ADR-234).
- Open: the credits page (draft #517) should list Lucide (ISC) and link `/web/LICENSE-lucide.txt` when it opens. Not verified: how iOS standalone draws the status bar with `default` and the per-appearance `theme-color` (no iPhone here). Reviewer note from #626: the first run probes storage with `getItem` only. Reviewer note from #624: the saved-attempt detail (`web/workspace-view.js:19`) still shows "Exact version: <id>". Open for the owner: the concept ID under Library's concept heading; captions and sources for recalled images.
- Next ADR number: section 8 = ADR-234.

## Earlier — owner visual brief section 6: empty states and first run (2026-12-13, Claude; #626 merged `2297f3d`)
- Checked 2026-12-13T22:40Z. Section 5 merged as #625 `bdc8d76`. Section 6 (ADR-232, amends ADR-213 and ADR-231): branch `feat/visual-section-6-empty` from `bdc8d76`. `stateBlock()` (`web/learner-states.js`) gains `level`, `compact` and `content`; used by `web/library.js`, `web/library-workspace-view.js`, `web/content-workspace-view.js` (start state with concept search; tabs hidden only on the overview with no concept), `web/content-workspace-controls.js`, `web/vault.js`, `web/nmc-catalogue.js` (no results + Clear), `web/exam.js`, `web/account.js` (not `#signedOut`), `web/workspace.js`, `web/preparation-view.js`. New `web/first-run.js` (3 screens, flag `mlos-first-run-v1`) rendered by `web/app.js` in place of the Study Now hero; goal saved with `auth.setPreparationProfile`. My Data nav row icon `data` (`src/domain/app-navigation.js`). Checks: `tests/first-run-empty-states.test.js`; layout check `home-first-run` page + ADR-232 audit; content-workspace, NMC catalogue, public-home and navigation browser checks updated.
- Open: the credits page (draft #517) should list Lucide (ISC) and link `/web/LICENSE-lucide.txt` when it opens. Section 7 (PWA): the manifest's `theme_color` is still dark green, and the install sheet's ✕ is a text glyph. Reviewer note from #624: the saved-attempt detail (`web/workspace-view.js:19`) still shows "Exact version: <id>". Open for the owner: the concept ID under Library's concept heading; captions and sources for recalled images.
- Merging (owner, 13 Dec 2026 22:02 IST): CI green and a separate Claude review comment "Reviewed: OK to merge", then the agent merges.

## Earlier — owner visual brief section 5: icons (2026-12-13, Claude; #625 merged `bdc8d76`)
- Checked 2026-12-13T21:00Z. Section 4 merged as #624 `7edc11d` (four CI runs, separate review OK). Section 5 (ADR-231, amends ADR-104, ADR-154 and ADR-215): branch `feat/visual-section-5-icons` from `7edc11d`. Files: `ops/icons/lucide/*.svg` (31) + `LICENSE` (unchanged copies of lucide-static 1.91.0), `ops/icons/build-icons.js`, generated `web/icons.js`, `web/LICENSE-lucide.txt`, `web/navigation-view.js` (`icon()` reads `ICONS`, stroke 2; My Data uses `data`), `web/navigation.css` (icon sizes 16/20/24), `scripts/public-surface.js`, `scripts/layout-browser-check.js` (ADR-231 icon audit), `tests/icons-lucide.test.js`, `tests/ui-nav-account-polish.test.js`.

## Earlier — owner visual brief section 4: typography and labels (2026-12-13, Claude; #624 merged `7edc11d`)
- Checked 2026-12-13T20:30Z. Section 3 merged as #623 `b767c94`. Section 4 (ADR-230, amends ADR-226, ADR-214, ADR-217 and ADR-225): branch `feat/visual-section-4-type` from `b767c94`. Files: learner and staff views (`web/account.js`, `app.js`, `exam.js`, `medical.js`, `vault.js`, `index.html`, `library.html`, `library.js`, `preparation-view.js`, `two-factor-view.js`, `answer-calibration-view.js`, `oauth-consent.js`, `canonical-note-reader.js`, `workspace-view.js`, `library-workspace-view.js`, `content-workspace-view.js`, Admin, Review and Owner consoles), `web/ui-foundation.css` (ADR-230 block at the end), `web/styles.css`, `web/content-workspace.css`, `scripts/layout-browser-check.js` (heading, label, digit and page-header audit), three browser checks, `tests/typography-labels.test.js` and the tests that pinned the old capitals. `account.js#signedOut` and `account.html` untouched (frozen).
- Merging as for sections 1 to 3 (owner, 13 Dec 2026 22:02 IST): CI green and a separate Claude review comment "Reviewed: OK to merge", then the agent merges.

## Earlier — owner visual brief section 3: colour, contrast and theme (2026-12-13, Claude; #623 merged `b767c94`)
- Checked 2026-12-13T19:00Z. Section 2 merged as #622 `35ba65b`. Section 3 (ADR-229, amends ADR-225, ADR-108 and ADR-228): branch `feat/visual-section-3-colour` from `35ba65b`. Files: `web/navigation.css` (lavender `--muted` and result colours), `web/appearance-boot.js` (status bar sync), 21 HTML pages plus `nmc-catalogue.html` (light/dark `theme-color`; `account.html` frozen, updated at runtime), `web/recalled-question-pilot.js` and `web/content-coverage.css` (words on right/wrong options), `web/library.css`, `web/styles.css`, `web/medical.js`, `web/exam.js`, `scripts/layout-browser-check.js` (contrast audit, dark sheets), tests.
- Merging as for sections 1 and 2 (owner, 13 Dec 2026 22:02 IST): CI green and a separate Claude review comment "Reviewed: OK to merge", then the agent merges.
- Open for the owner: captions and sources for recalled-question images need data; the concept ID under Library's concept heading (from 0b).
- Exact next action: CI (the new contrast audit may list text to fix) and screenshots → separate review → merge → section 4 (typography and labels; ADR-230). Carry over to section 4: Library Activity "Question version" column and prerequisite "Evidence: <ID>". Section 7 (PWA): the manifest's `theme_color` is still dark green.
- Section 3 merged as #623 `b767c94`.

## Earlier — owner visual brief section 2: pressed, busy and saved states (2026-12-13, Claude; #622 merged `35ba65b`)
- ADR-228: `web/feedback-states.js`, pressed/busy/saved states, 150–200ms motion behind no-preference, selected bar in Library and Vault. Merged by the agent after CI passed and a separate Claude review said OK; the review's three notes are fixed in ADR-229.

## Earlier — owner visual brief section 1: safe text formatter (2026-12-13, Claude; #621 merged `99732e3`)
- ADR-227: `web/text-format.js` for explanations, stems, note tables and Library excerpts; one `.ai-draft-badge`. Merged by the agent after CI passed and a separate Claude review said OK; the review's two notes are fixed in ADR-228.

## Earlier — owner visual brief section 0b: learner wording and Exam landscape (2026-12-13, Claude; #620 merged `5730a8a`)
- Checked 2026-12-13T17:30Z. Section 0 (ADR-225) merged as #619 `e6e4a03`. Section 0b (ADR-226, amends ADR-214, ADR-218, ADR-157 and ADR-128's wording): branch `fix/visual-section-0b-wording` from `e6e4a03`. Files: `web/exam.js`, `web/account.js`, `web/preparation-view.js`, `web/content-workspace-view.js`, `web/library-workspace-view.js`, `web/workspace-view.js`, `web/vault.js`, `web/canonical-note-reader.js`, `web/index.html`, `web/ui-foundation.css` (ADR-226 block at the end), `scripts/layout-browser-check.js` (Exam ≥3 options at 844×390; internal-terms check on every page), and the tests and browser checks that pinned the old wording.
- Merged by the agent on the owner's go-ahead (13 Dec 22:02 IST) after CI passed and a separate Claude review said OK. Open for the owner: the concept ID under Library's concept heading.

## Earlier — owner visual brief section 0: recheck fixes and plain zeros (2026-12-13, Claude; #619 merged `e6e4a03`)
- Checked 2026-12-13T16:30Z. Owner's "Medretica visual improvements brief" (13 Dec 2026, uploaded in the task thread): one PR per numbered section (0, 0b, 1 to 8), each started only after the owner merges the previous one; one writer per branch; no inline style attributes; each PR passes `npm test`, `npm run check`, CI (check, browser incl. the layout check, Workers Builds), extends the layout check, records the next ADR, updates STATUS and this file, and has the R2 screenshot comment with working links. Owner asked to do it "more precisely category wise".
- Section 0 (ADR-225, amends ADR-222, ADR-153, ADR-217 and ADR-108's lavender `--muted`): branch `fix/visual-recheck-section-0` from `main` `36fe737`. `web/ui-foundation.css` ("MLOS Digits" first in `--font`, `--font-question` removed, `--z-*` layers, Study card width, stem cap, result-label container query, Home strip), `web/navigation.css` (lavender `--muted` #5A5A5A, z-index tokens), `web/styles.css` (`#notice` z-index token), `scripts/layout-browser-check.js` (new `home-new-learner` page and ADR-225 checks), `tests/css-health-ratchet.test.js`, `tests/responsive-cards-layout.test.js`.
- Merging: this PR waits for the owner (the brief says ADR-225 needs their go-ahead), even under the 13 Dec standing approval. Open for the owner: the stem size reading in ADR-225.
- Exact next action: CI and screenshots on the PR → owner merges on an explicit go-ahead → section 0b (Exam, Account, NeuralVault, Library wording; JavaScript, so it also waits for the owner).

## Earlier — owner brief item E: low-risk merge rule (2026-12-13, Claude; #618 merged `36fe737`)
- Checked 2026-12-13T13:10Z. Owner brief (13 Dec 2026): one PR per lettered item, in order, each started only after the owner merges the previous one; one writer per branch; each change is the next ADR; never merge, deploy, run migrations or create Cloudflare resources, GitHub secrets or settings without the owner.
- Item E (ADR-224, amends AGENTS.md owner authority and ADR-192): branch `docs/low-risk-merge-rule` from `main` `5a8f8d3` (#617 merged). Docs only: `AGENTS.md`, `docs/DECISIONS.md`, `docs/STATUS.md`, this file. CI skips `check` and `browser` for docs-only changes (ADR-192); `npm test` and `npm run check` run locally.
- Open for the owner: the agent's readings listed in ADR-224 (skipped CI jobs, mixed pull requests, what counts as standing approval, `AGENTS.md` outside `docs/**`).
- Exact next action: owner reviews and merges on an explicit go-ahead. This is the last item of the 13 December brief.

## Earlier — owner brief item D: learner calibration (2026-12-13, Claude; #617 merged `5a8f8d3`)
- Checked 2026-12-13T13:00Z. Owner brief (13 Dec 2026): one PR per lettered item, in order, each started only after the owner merges the previous one; one writer per branch; no inline style attributes; each PR passes `npm test`, `npm run check` and CI (check, browser, Workers Builds); each change is the next ADR; never merge, deploy, run migrations or create Cloudflare resources, GitHub secrets or settings without the owner.
- Item D (ADR-223, amends the ADR-210 confidence wording): branch `feat/learner-calibration` from `main` `09cd650`. `src/domain/answer-calibration.js` (pure: first attempts, keys `reviewed`/`verified` only, Wilson 95%, ≥10 per level, ready at 50), `GET /answer-confidence/calibration` in `src/server/study-d1-api.js` (Worker only), `cloud.answerCalibration()`, `web/answer-calibration-view.js` (Account › Learning record and Home card), new prompt wording in `web/answer-confidence-beta.js`, CSS at the end of `web/ui-foundation.css`. Tests: `tests/answer-calibration.test.js`, route test in `tests/study-d1-routes.test.js`; layout check serves a 51-answer fixture and saves `calibration-home-<size>.png`. No migration.
- Open for the owner: whether `ai-checked` keys should count (excluded for now).
- Exact next action: CI on the PR → owner looks at Home/Account screenshots and merges on an explicit go-ahead → item E (ADR-224, docs-only AGENTS.md low-risk merge rule, effective only when the owner merges it).

## Earlier — owner brief item C: system digits in question text (2026-12-13, Claude; #616 merged `09cd650`)
- Checked 2026-12-13T11:55Z. Owner brief (13 Dec 2026): one PR per lettered item, in order, each started only after the owner merges the previous one; one writer per branch; no inline style attributes; each PR passes `npm test`, `npm run check` and CI (check, browser, Workers Builds); each change is the next ADR; never merge, deploy, run migrations or create Cloudflare resources, GitHub secrets or settings without the owner.
- Item C (ADR-222, amends ADR-153): branch `feat/question-digits-system-font` from `main` `d115abd`. `web/ui-foundation.css`: `@font-face` "MLOS Digits" (400/700, `local()` only, `unicode-range: U+0030-0039`) and `--font-question` on `.study-question`, `.study .explanation`, `.exam-question`, `.rq-stem`, `.rq-option`, `.rq-feedback`, `.review-stem`, `.review-options`. `scripts/layout-browser-check.js` checks the families and writes `sheet-study-digits.png` (owner's three examples, phone and desktop, light and dark). No migration.
- Exact next action: CI on the PR → owner looks at the study-digits sheet and merges on an explicit go-ahead → item D.
- Next ADR numbers: D = ADR-223, E = ADR-224 (ADR-221 was used on #615).
- Still queued by the owner (13 Dec, 16:17 IST), each after the previous merges: D. learner calibration (Wilson 95% interval per confidence level, first attempts, keys confirmed only, ≥10 per level, card after 50 answers; new prompt wording; amends ADR-210). E. docs-only PR: AGENTS.md low-risk merge rule (CSS, docs, their tests) with an ADR, effective only when the owner merges it. Deferred items recorded in ADR-222.

## Earlier — owner brief item B: recalled explanation source (2026-12-13, Claude; #615 merged `d115abd`)
- Item B (ADR-220, softened by the owner's ADR-221 on the same PR): `explanationSource` (missing = unknown) stored per version in `catalog_question_teaching.explanation_source`, Admin edit-sheet field and optional "Explanation rewritten" / "Permission recorded" notes (append-only). The source is information only and never blocks release (ADR-221). Migration `0018_recalled_explanation_source.sql` must be applied in production for promote, edit and release to work; whether the owner applied it was not checked by the agent.

## Earlier — owner brief item A: CI layout screenshots to Cloudflare R2 (2026-12-13, Claude; #614 merged `717fe57`)
- Owner brief (13 Dec 2026): one PR per lettered item, in order, each started only after the owner merges the previous one; one writer per branch; no inline style attributes; each PR passes `npm test`, `npm run check` and CI (check, browser, Workers Builds), adds the next ADR saying what it amends, and updates STATUS and this file. Never create Cloudflare resources, GitHub secrets or settings: ask the owner. Only item A has been given so far; later items come from the owner.
- Item A (ADR-219): branch `ci/screenshots-to-r2` from `main` `03f3452`. `scripts/publish-layout-screenshots.js` + one `browser` step in `.github/workflows/ci.yml` (after the layout check, `always()` on pull requests, `continue-on-error`) upload contact sheets and a zip to `s3://mlos-ci-screenshots/pr-<n>/<run-id>/`, presign 7-day links and keep one PR comment (marker `<!-- mlos-ci-screenshots (ADR-219) -->`). Job permissions `contents: read`, `pull-requests: write`; checkout `persist-credentials: false`. Service `r2-ci-screenshots` registered; baseline reviewed. Test: `tests/ci-screenshots-r2.test.js`.
- Owner did (13 Dec): bucket `mlos-ci-screenshots` (private, 7-day lifecycle), bucket-only token, secrets `R2_SCREENSHOTS_ACCESS_KEY_ID` and `R2_SCREENSHOTS_SECRET_ACCESS_KEY`; `CLOUDFLARE_ACCOUNT_ID` already existed. Owner still to look at GitHub Billing → Storage for what fills the quota.
- Exact next action: CI on the PR (the first run confirms the secret names: a comment with working links should appear) → owner merges on an explicit go-ahead → wait for item B from the owner.

## Earlier — responsive learner pages, step 5 of 5: Account and Exam (2026-12-12, Claude; #611 merged `5b6dfad`)
- Step 4 (ADR-217) merged as #610 `d5dc0b6` on the owner's explicit "Merge if safe and do next" after CI passed; production deploy passed.
- Step 5 (ADR-218): branch `feat/responsive-account-exam` from `d5dc0b6`. `web/account.js` wraps the menu and sections in `.account-layout` / `.account-sections`; `web/exam.js` puts the timer bar and navigator in `.exam-rail`, the "Questions" control is a button (`data-action="open-palette"`) and `paletteSheet()` renders a `<dialog class="exam-sheet">` while `state.paletteOpen` (sheet query `PALETTE_SHEET_QUERY`). CSS in the ADR-218 block at the end of `web/ui-foundation.css`.
- Tests: `tests/responsive-account-exam-layout.test.js`; layout check `accountExamShape()` and the `exam-active` page; `scripts/exam-browser-check.js` sheet checks and phone landscape.
- Exact next action: CI (check, browser incl. layout and exam checks, Workers Builds) → owner reviews and merges (only on an explicit go-ahead naming this PR). This is the last step of the responsive work.

## Earlier — responsive learner pages, step 4 of 5: Home, Library, NeuralVault, NMC Topics (2026-12-12, Claude; #610 merged `d5dc0b6`)
- Step 3 (ADR-216) merged as #609 `f904af1` on the owner's explicit "Merge if safe and move to next" after CI passed.
- Step 4 (ADR-217): branch `feat/responsive-home-library` from `f904af1`. `.card-grid` (1/2/3 columns at 600/1280px) in `web/ui-foundation.css`; Home (`web/app.js`) wraps snapshot + NeuralVault + Exams in `card-grid home-cards` and `main.home-page`; NMC `#nmc-results` grid, page 1440px from 1280px, `.nmc-topic` container query for references; Vault side by side from 1280px (`VAULT_SIDE_BY_SIDE` in `web/vault.js`), list container query; `--page-top` sticky offsets (NMC search, Library panes, Vault list, note headings).
- Tests: `tests/responsive-cards-layout.test.js`; layout check `pageShape()` per size; Vault, Vault drafts and UX journey browser checks open the concept browser below 1280px.
- Outcome: CI passed (check, browser incl. layout check, Workers Builds); merged on the owner's go-ahead.

## Earlier — responsive learner pages, step 3 of 5: Study (2026-12-12, Claude; #609 merged `f904af1`)
- Step 2 (ADR-215) merged as #608 `cb69567` on the owner's explicit "Merge if safe" after CI passed; production deploy passed.
- Step 3 (ADR-216): branch `feat/responsive-study` from `cb69567`. `web/medical.js`: `.study-question` wraps images + fieldset, `.study-check-bar` wraps Check answer, `.study-cues` wraps revision cues, form gets `study-answered`; image "Open image larger" button + tap on image opens a `<dialog class="media-viewer">`; resume skeleton/error use `study-active-page`. `web/ui-foundation.css` ADR-216 block after the ADR-213 block: 48px options, phone sticky bar (60px + safe inset above the tab bar, 0 when the tab bar is collapsed), ≥900px two-column grid `minmax(0,var(--measure))` ×2, page `max-width:min(1440px, 140ch + 12rem)`.
- Tests: `tests/study-responsive-layout.test.js`; layout check `studyShape()` per size plus an image viewer scenario at 390×844 (synthetic 4×3 PNG routed from the Supabase host).
- Outcome: CI passed (check, browser incl. layout check, Workers Builds); merged on the owner's go-ahead.

## Earlier — responsive learner pages, step 2 of 5: navigation (2026-12-12, Claude; #608 merged `cb69567`)
- Step 1 (ADR-214) merged as #607 `27fb61c` and deployed; the owner kept it live (they had meant to merge after step 2; confirm the exact PR and timing before any future merge).
- Step 2 (ADR-215): branch `feat/responsive-navigation` from `27fb61c`. `web/navigation.js` phone <600px, compact <900px; `web/navigation.css` remapped to 599.98/600/899.98/1279.98px; small tablet text-only 14px links + theme switch in the account menu; large tablet icons back with 8px header padding; short-landscape (max-height:500px) 48px icon-only top bar and offsets, placed just before the ADR-212 block. The ADR-212 glass block moved only its outer edge (701→600px); the touch-screen blur rule and its order inside are untouched. Widths below 600px in landscape keep the phone layout (documented).
- Tests and checks: unit harness default 390px + exact 599/600 switch; `scripts/navigation-browser-check.js` edges 600/900, header fit 600–1440 and slim bar at 640×360, 667×375, 844×390, 932×430; `scripts/layout-browser-check.js` asserts navigation shape per size; public/brand checks moved to 900/600.
- Outcome: CI passed (check, browser incl. layout and navigation checks, Workers Builds); merged on the owner's go-ahead.

## Earlier — responsive learner pages, step 1 of 5: layout tokens (2026-12-12, Claude; #607 merged `27fb61c`)
- Checked 2026-12-12T13:40Z. Owner request 2026-12-12 (18:06 IST): every learner page fits phone, tablet and desktop, portrait and landscape; five PRs, each started only after the owner merges the previous one; no inline `style` attributes (CSP); screenshots at 390×844, 844×390, 820×1180, 1180×820, 1366×768, 1920×1080 in each PR; check 200% zoom, visible focus, reduce motion; ADR + STATUS + handoff each step.
- Step 1 (ADR-214): branch `feat/responsive-layout-tokens` from `main` `8925536`. Four width ranges (<600, 600–899, 900–1279, ≥1280, short height ≤500) in every sheet except navigation; fluid type/spacing tokens; `100dvh`; `viewport-fit=cover` + safe-area insets; 1440px container; global reduce motion; new `scripts/layout-browser-check.js` in CI `browser` with the `layout-screenshots` artifact. `npm test` 2,041/2,041, `npm run check`, Biome pass locally (Node 24); no browser in this workspace, so layout is verified by CI.
- Next steps (each after the owner merges the previous PR): 2 navigation (`web/navigation.css`/`navigation.js` still use 700/1050px: phone portrait bottom tab bar; phone landscape slim top bar + icon-only tabs; tablet and desktop top navigation, no bottom bar); 3 Study (`web/medical.js`: sticky Check answer on phone, two columns after answering ≥900px, 48px options, zoomable images); 4 Home/Library/NeuralVault/NMC Topics (1/2/3-column card grids, container queries; list + detail ≥1280px); 5 Account (side menu ≥900px) and Exam (sticky timer/navigator; bottom sheet on phone). Add the changed pages to `scripts/layout-browser-check.js` as each step lands.
- Owner review 2026-12-12 (21:51 IST): added the phone-landscape type cap (body 16, h1 24, h2 20, stem 18px) and compact Study progress row/options in the `max-height:500px` block of `web/ui-foundation.css`; layout check asserts the caps at 844×390 and the Study stem + 2 options above the fold. The `layout-screenshots` upload fails while GitHub artifact storage is full; say so in PRs rather than pointing at the artifact.
- Carry into later steps (owner 2026-12-12): step 2 keeps ADR-212 exactly (`touch-action: manipulation` on controls; lighter glass blur on touch screens inside the glass `@supports` block, before the reduced-transparency rule) and ADR-154/155 phone nav (resume bar, area sheets); slim landscape top bar ≤48px with icon-only tabs; no bottom bar on tablet/desktop. Step 3 keeps ADR-209 result colours and ✓/✗, ADR-210 confidence chips, ADR-211 "Full explanation" collapsed under the key point, ADR-213 skeletons and error block reshaped. Never change the font (Atkinson Hyperlegible, ADR-153), how zero is drawn (owner decision open), API/database/caching (ADR-212) or the sign-in landing (frozen by its test).
- Exact next action: CI (check, browser incl. layout check, Workers Builds) → owner has screenshots checked and merges → start step 2.

## Earlier — loading skeletons, shared error block, learner wording (2026-12-12, Claude; #606 merged `8925536`)
- Checked 2026-12-12T12:10Z. Owner tasks from the Tasks page (8 tasks, one PR). #605 (ADR-212) merged `f71fe16`. Branch `feat/learner-loading-error-states`, ADR-213, no migration, no server change.
- Done: `web/learner-states.js` (skeleton + stateBlock), used on Home (`web/app.js`) and Study (`web/medical.js`, `web/medical.html`); learner wording in Study notices, completion note, image questions, confidence prompt and the Account line. Tests updated where they pinned old wording; `tests/learner-states.test.js` added. `npm test` 2,039/2,039, `npm run check`, Biome pass locally (Node 24).
- Not done here: browser checks and before/after screenshots (no browser available in this workspace: Playwright's download host is blocked and installing another Chromium build was refused). CI `browser` runs the checks.
- #606 merged as `8925536` and deployed. Left: owner checks Home and Study on phone and desktop.

## Earlier — PWA taps + load speed (2026-12-12, Claude)
- Checked 2026-12-12T09:30Z. #604 (ADR-211) merged `465c612`. Branch `perf/pwa-tap-and-load`, ADR-212, no migration. Exact next action: CI → owner merges → owner checks taps and loading in the installed app (after one reload so the new service worker activates). Open: slashed zero; full offline app shell (deferred: version-skew risk).

## Earlier — shared images + Library images (2026-12-12, Claude)
- Checked 2026-12-11T22:10Z. #600 merged `e426143` (ADR-207). Branch `fix/shared-image-and-library-images`, ADR-208, no migration. Exact next action: CI → owner merges → device check (Library card shows question image; "Also used in" note).

## Earlier — recalled image replace flag (2026-12-12, Claude)
- Checked 2026-12-11T19:40Z. #597 merged `43be457` (image CSP, open-session continue). Branch `feat/recalled-image-replace-flag` from `main`, ADR-206. Exact next action: CI → owner merges → apply 0017 (go-ahead) → owner flags third-party images and uploads replacements. #595 still needs a `/retest-suggestions` stub and rebase.

## Earlier — recalled questions in learner screens + edit/release (2026-12-11, Claude)
- Checked 2026-12-11T13:20Z. Owner: "Go A+B with additions" (16:56 IST). Branch `feat/learner-preview-recalled` from `main` `e76c3d6`. Design: `docs/designs/recalled-learner-preview-and-release.md`.
- Done (ADR-200): step 1 — migration 0013 `catalog_question_teaching`, promote route, recalled exemption in `validateCatalog` (never publishable); step 3 — answer response `recalledTeaching` + Study answer screen block; Recalled label before answering in Library and Study; step 5 "Worth reviewing" (display only); step 6 "Report a problem" (existing reports + triage; Admin may report preview questions). `npm test` 2,024/2,024, `npm run check` pass locally (Node 22). Nothing applied/run on live D1; UI not checked on devices.
- Blocker: concept retest needs an owner decision (second scheduling rule beside the per-question revision schedule; see ADR-200).
- PR #592 opened (steps 1, 3, 5, 6). Owner: CI → merge → apply 0013 → promote → device check (each needs go-ahead).
- 2026-12-11 19:50 IST (owner go-aheads "clear … artifacts if possible safely", "Ok do"): deleted 8 of 9 GitHub artifacts (previews/screenshots from finished runs and the superseded `fix/android-apk-sdk` APK; kept the `main` APK); CI uploads now `continue-on-error`, screenshots only on failure (3 days), static preview 1 day (`7eee93d`, merged up the stack).
- CI 2026-12-11T12:30Z: `check` passes every test but fails at the artifact upload (GitHub artifact storage quota; same on `main`, unrelated). `browser` failed on a timing race in `scripts/public-home-browser-check.js` (read Study before loading finished); fixed in `eb21cfd`, passes 3/3 locally with Chrome (Playwright browser download is blocked in this workspace; a local shim points Playwright at /usr/bin/google-chrome).
- Checked 2026-12-11T14:10Z. Step 7 (ADR-201) on branch `feat/recalled-question-images`, stacked on `feat/learner-preview-recalled`; PR #593 based on that branch (retarget to `main` after #592 merges). `npm test` 2,026/2,026, `npm run check` pass locally. Owner must create the private R2 bucket `mlos-recalled-media` before merging (deploy fails without it), then apply 0014 and upload images in Admin.
- Checked 2026-12-11T12:55Z (UTC). PR B started on `feat/recalled-edit-release` (stacked on #593): ADR-202 edit → new Admin-preview version + history routes, server side only. `npm test` 2,028/2,028, `npm run check` pass. No PR yet.
- Edit sheet done (Study answer screen, Admin only). ADR-203 check mark + version history (0015). Owner 19:40 IST: release rule yes → ADR-204 release/undo/tray + promote button (0016); concept retest "best possible" → ADR-205 option B (not built). `npm test` 2,029/2,029, check, two browser checks pass. PR #594 opened (base #593 branch). Exact next action: owner reviews PR #594; then concept retest B, then editing released questions (pending-version design). Step 8 still waits for the owner's device check. Browser imports from `src/domain` must be on `scripts/public-surface.js`. Each merge, migration and promote run needs the owner's go-ahead.

## Done — recalled PYQ pilot import (2026-12-11, Claude)
- #590 merged `5763f02` (ADR-198), #591 merged `e76c3d6` (ADR-199); migration 0012 applied to live D1; owner uploaded the Anaesthesia pilot (100 questions, 90 in practice).

## Earlier — recalled PYQ pilot import (2026-12-11, Claude)
- Checked 2026-12-11T09:40Z. Branch `feat/recalled-question-pilot-import` from `main` `96420a3`; ADR-199; PR for the owner. #590 (ADR-198 contract) still open: rebase whichever merges second (both append to DECISIONS/STATUS).
- Exact next action: CI → owner merges → apply 0012 to live D1 (go-ahead) → owner uploads the pilot file from Drive in Admin. Then: images in R2 (next PR).

## Earlier task — concept parent drafts in D1 (2026-12-11, Claude)
- Checked 2026-12-11T03:10Z. #587 merged (`ccaff24`), 0010 applied, 3,048 prerequisite links uploaded by the owner. #588 merged (`78e4d14`); Supabase drop migration not applied yet. Branch `feat/concept-parent-drafts`, ADR-197, PR for the owner.
- Exact next action: CI → owner merges → apply 0011 → owner uploads `Concept parent drafts v1.csv`.

## Earlier task — prerequisite drafts in D1 (2026-12-10, Claude)
- Checked 2026-12-10T15:00Z. All 20 inventory batches accepted (1,326 identities). Branch `feat/prerequisite-drafts-d1` from `main`, ADR-195, PR for the owner. `npm test` 2,012/2,012, `npm run check` pass locally.
- Exact next action: CI → owner merges → apply 0010 to live D1 (go-ahead) → owner uploads the CSV in Admin.

## Earlier task — Admin batch upload (2026-12-10, Claude)
- Checked 2026-12-10T09:45Z. #584 merged as `d7c83fd`; migration 0009 applied; pilot batch accepted (29 identities). Branch `feat/stage-batch-upload` from `d7c83fd`, ADR-194, PR for the owner. `npm test` 2,010/2,010 and `npm run check` pass locally.
- Exact next action: CI → owner merges → owner uploads the 19 v3 batch files from Drive in Admin and accepts each.

## Earlier task — staged concept batches (2026-12-09, Claude)
- Checked 2026-12-09T16:20Z. Branch `feat/staged-concept-batches` from `main` `bb67c9c`; ADR-193; PR for the owner (no merge, migration or deploy by the agent).
- Done: migration 0009 (D1 table `content_concept_staged_batches`), routes, adapter, Admin picker, tests. `npm test` and `npm run check` pass locally.
- Owner steps, each needing go-ahead: merge → apply 0009 to live D1 → stage batches (agent can run the INSERTs on go-ahead) → review and accept each batch in Admin.
- Batch files (1,403 concepts, 20 batches) live in Drive "Topic Inventories/Merged", not the repo. Remove the 63 flagged meta labels before staging (acceptance is all-or-nothing).
- Exact next action: owner reviews and merges the PR.

## Earlier task — private repository on GitHub Free (2026-12-05, Claude)
- Branch `chore/free-private-repo-hardening` from `main` `f83ff2e`; ADR-192; PR #582 for the owner to merge (no merge or deploy by the agent). First commit `f661c4d`; review fixes in the next commit.
- Verified: `npm test` and `npm run check` on Node 24 (counts in the PR); on PR #582 `check`, `browser` and Workers Builds passed. The red `snapshot / backup` is the old Supabase restore drill (stale `SUPABASE_DB_URL`), unrelated.
- Main ruleset: owner imports `Protect main` (PR required, `check` and `browser` required, no force-push or deletion) while the repository is public; GitHub Free stops enforcing it once private, and `main-audit` takes over as an alarm.
- Owner steps after merge: read the Security tab's secret alerts (free only while public), then Settings → Change visibility → Private; turn on "Automatically delete head branches"; delete Supabase secrets with the Supabase clean-up; check the Actions billing page after a week against the ADR-192 estimate.
- Exact next action: owner reviews and merges the PR.

## Completed — UI & navigation polish pass (2026-12-02, Gemini)
- Merged PRs #569–#576 into `main` (latest `5dae597`), covering global chrome cleanup (`#569`), Home & Account cleanup (`#570`), Study & Exam focus (`#571`), phone nav palette/resume/search fixes (`#572`), Account dropdown icons/email/groups/popover (`#573`), phone top bar & crumb (`#574`), phone area sheets & NeuralVault defaults (`#575`), and Account security anchor / `Exam goals` / `My Data` / `Palette` toggle / phone `Sign out` cleanup (`#576`).
- `Workers Builds: medical-learning-os-web` deployed `5dae597` cleanly to `medretica.com`. PR #576 (`59c09e2`, identical tree to `5dae597`) passed all 5 CI checks; on `main` push run `46918173951` (`5dae597`), `Workers Builds`, `check`, `webkit`, and `changes` passed while `browser (push)` failed transiently in 3s at `scripts/public-home-browser-check.js`. Daily `d1-r2-backup.yml` run `46925223096` succeeded on `5dae597`.
- Optional follow-ups not yet requested: unify `Help` & `Plans` under `SECTIONS.account` / `routeIdentity`, optional `Progress` shortcut; longer-term queue: `(a)` ZeptoMail/SES email, `(b)` Cloudflare Turnstile, `(c)` Google sign-in check.

## NMC foundation — state
- **Status: complete for the subject-competency scope (ADR-138, owner 2026-11-18).** Non-subject parts (AETCOM, Foundation Course, ECE, pandemic modules, electives/FAP/logbook) are kept separate in `data/nmc-non-subject-curriculum-deferred.json`; add only on owner decision.
- Source: NMC CBME 2024-09-12, pinned SHA-256 `aa601690…ae23c`; full text private in Drive, metadata only in the repo.
- Registry `data/nmc-learning-foundation-drafts.json` @28 on main, @30 on the review branch (2,878 objectives, 1,550 concepts): 2,865 objectives (1,532 same-concept prerequisite links; reviewState auto-checked/needs-attention), 2,866 bindings, 1,544 concepts; 2,633 of 2,634 NMC rows linked; @28 corrected 119 fallback 'mechanism' task labels after checking each against its NMC text (27 kept where the NMC row asks for mechanism/physiology/pathogenesis; decisions in `ops/nmc/fallback-task-relabels.json`, objective IDs still contain the old ':mechanism:' segment by design); prerequisite links 1,600 and confusion pairs 170 after the 2026-11-18 quality audit; clinical presentations (`data/nmc-clinical-presentations.json`, 66 → 517 concepts) and misconceptions (`data/nmc-concept-misconceptions.json`, 244, built from `ops/nmc/misconceptions/*.json`) per ADR-139, shown in the Admin learner preview (rebuilt by `ops/nmc/build-admin-learner-preview.js` after any layer change, then repin nmc-admin-preview); high-yield tiers deferred until PYQ data; PS9.2 is an official deletion and never binds.
- Source exceptions: printed codes are stored unchanged; resolutions live in `data/nmc-reference-overlay.json` (7 search aliases, 2 heading groups, 2 official replacements, 1 deletion). `validateFoundationDrafts(pack, catalogue, overlay)` requires the overlay and checks every exception binding against its overlay row. PS 2.1*: alias PS2.1 accepted for search only; the asterisk's meaning is unresolved.
- Concepts: 1,543 accepted private identities (learner catalogue has 1 concept). Subject-only revisions via `concept_subject_revision_batch_v1`; current identity = view `content_concept_current_identities`. 328 concepts revised (462 subjects added) on 2026-11-17.
- Production: owner-api v28 (2026-11-19, from `ebae810`) serves registry @28; edit routes `/concept-identity-edits`, `/foundation-objective-edits`); nmc-admin-preview v32 (@28 Admin learner preview, subject + concept browsing, from `4e6a8eb`). Migrations `concept_identity_name_index` and `admin_identity_and_objective_edits` applied 2026-11-17; name index backfilled (2,447 names, 1,543 identities); conflict check 6 ms (was ~320 ms).

## Completed — move to Cloudflare D1 (live 2026-11-28, Claude)
- Owner decisions: 2026-11-27 "move to cloudflare", "Move answers too" (ADR-159); "Start cutover" / "Merge anyway" / "deploy worker" / "Do it now" 2026-11-28; "Move monitor" 08:27 IST; "continue stepwise" 2026-11-29.
- Live since 2026-11-28 ~04:00 IST: medretica.com sends every app call to the content Worker `medical-learning-os-content` on `api.medretica.com` (`web/cloud-config.js` `apiUrl`). D1 database `medical-learning-os-content` (id 43f5aa70-a34e-47d2-a2fe-b2e1ff249ab4) holds 86 tables (content, concepts, review/audit, notes, attempts, sessions, revision, exam, vault, owner, monitor). Supabase keeps sign-in (9 accounts) and 4 lookup functions (migration `20261127120000`, applied).
- Merged: #536 `d4dd338` (D1 build + cutover workflow), #537 (apiUrl switch, ADR-180), #538 (library learner routes + review-api paths, ADR-181), #539 (owner NMC data bundled in the Worker because the repo is private, ADR-182), #540 (monitor cron, ADR-183), #541 (daily D1 backup to R2, ADR-184; also two date-dependent test fixes).
- Worker deploys only through `.github/workflows/d1-cutover.yml` stage `deploy-worker` (confirm text `start cutover`, main only). Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL2`, `SUPABASE_SECRET_KEY2` (the `2` names are the owner's; older plain-named secrets exist, values unknown). Stage `build-database` refuses a non-empty database.
- Monitor: Worker cron every 15 min writes to D1 (first run 2026-11-28 03:15 UTC); Supabase pg_cron job `mlos-owner-infrastructure-monitor-v1` paused (not deleted). R2 shows "degraded" because `supabase-r2-backup` is older than 8 days; unrelated to the move.
- Backups: `.github/workflows/d1-r2-backup.yml` daily 02:11 IST, encrypted with age, restore-checked (first run 93 tables, 19,775 rows, 1.8 MB) under R2 `d1-content/`.
- Verified: owner device checks of Library, NMC Foundation and Infrastructure Alerts after fixes; all 86 client API paths have a Worker route (static check). Not verifiable end to end: study session and exam (0 published questions).
- Known gaps: medical relationships return verification flags false; checked 2026-11-30: the Worker has no relationship create/publish route, so none can become published and false is correct. Port authoring, publish and the three verification checks together (`medical_relationship_feed_v1`, `_bindings_v1`, `_rights_v1`, `has_active_reviewer_grant` in migration `20261023091436`) when relationships are needed; the Postgres hash `medical_relationship_hash_v1` must be matched exactly or re-defined with a version bump; media signing `deps.signMedia` unwired (no stored images); `learner-experiment-api` and `nmc-admin-preview` are still deployed on Supabase but no web code calls them (folded into study-api/owner-api by ADR-156; checked 2026-11-29): delete them with the clean-up; `verify-remote-counts.js` fixed 2026-11-29 (scalar subqueries, 40 tables per query); GitHub artifact storage quota still blocks upload steps in CI (tests pass).
- 2026-11-29: #542 (handoff), #543 (Worker keeps the catalog in memory, ADR-185), #544, #545 (CI skips heavy jobs for docs-only PRs) and #546 (Workers Builds, ADR-186) merged. Counter `mlos_catalog_generation` + 21 triggers applied to live D1 via the Cloudflare connector. **The content Worker now deploys through Cloudflare Workers Builds on every push to main** (build `npm ci && npm test`, deploy `npx wrangler deploy -c wrangler.content.jsonc`, `NODE_VERSION=24`, preview builds off); first build ae303e25 succeeded 2026-11-29 ~11:25Z (version bd227553), ADR-185 cache live; api.medretica.com 401 signed out. GitHub Actions had refused jobs (billing/minutes) from ~10:30Z but ran again on the 11:20Z push to main.
- 2026-11-29 evening (owner go-aheads per PR): #550 `22b3a46` Admin-preview concepts hidden from learners' Vault on the Worker (ADR-151; #520 closed); #551 `88bd004` 30-day retention of failed alert-delivery records (ADR-187; trigger 0007 applied to live D1 before merge; first cron run deleted ~500 rows; #534 closed); #552 `5abb503` foundation page returns the 1,167 system/organ/theme tags already in D1 (ADR-188; #535 closed). Docs PRs #513, #527, #533 closed as out of date (registry kept in the claude.ai Project). All deployed by Workers Builds.
- 2026-11-29 late (owner go-aheads per PR): #554 `ca8f509` NMC tags + "Browse by body system" on the Admin foundation review (ADR-188); #555 `88b3052` Admin-only AI-draft "watch out" after a wrong answer (ADR-189; first content build failed after 8 s at clone/install, owner retried, version aa59fd4b live); #556 `8391389` clickable "Builds on" + reverse "Leads to" on the Admin concept page (ADR-190; Study Now ordering by prerequisites deliberately not done).
- 2026-11-30 triage: issues #351, #338, #326, #301 closed as out of date, #345 closed as completed (ADR-138); #300 annotated (now D1). The 'Refresh session' browser check: the 23 recent CI failures were all the 29 Nov billing block, none since the repo went public; no change made.
- Repository made **public** by the owner 2026-11-29 ~20:29 IST; GitHub Actions minutes no longer limited. A PR with a merge conflict gets no CI run: rebase first.
- Exact next action: watch that the nightly `d1-r2-backup` runs (Actions minutes on the private repo are tight; check-in scheduled 1 Dec 10:07 IST). Then owner picks (a) email past the free tier (ZeptoMail or SES), (b) Turnstile, (c) Google sign-in check.
- Lowest-cost items deferred (owner 2026-11-29 17:01 "do what is safe now, rest in handoff"):
  - Second backup copy on Backblaze B2 (10 GB free): owner creates the account and bucket and adds two GitHub secrets; then add a weekly copy step to `d1-r2-backup.yml`.
  - Around 5 Dec, with go-ahead: drop old Supabase public tables (incl. MedMCQA staging), delete the replaced Supabase functions and the paused cron job; reduce `supabase-r2-backup` to sign-in data only (or retire it if Supabase's auth export is used).
  - When learners write data: keep raw event rows 90 days, then summaries only; archive attempts older than 6 months to R2 on a Worker cron.
  - With the first published image: R2 images, Cloudflare Images resizing, wire `deps.signMedia`.
  - With real published questions: answer-free question pack cached on the device. Answer batching rejected (ADR-185); release packages and bulk publishing wait for the content import.

## Completed — simplification pass (2026-11-22, Claude)
- PR #528 squash-merged as `4764678` on owner go-ahead (01:51 IST); ADR-156. Deployed: study-api v58, owner-api v31, infrastructure-monitor v8; web via Workers Builds; migration applied (ledger `20261121205051`). Backoff verified on the 20:45Z monitor run.
- Owner actions open: delete `learner-experiment-api` and `nmc-admin-preview` in the Supabase dashboard; decide on `internal-qa-bootstrap`, `m10a-media-ingest-once`, `m10a-media-register-once`, `content-reset-once`; set `RESEND_API_KEY` + `MLOS_ALERT_FROM` for alert email.
- Deferred: single concept page (UX choice); sending answer confidence inside the answer request.

## Completed — phone navigation Version 4 (merged as #526 `20d0f14`; checked 2026-11-29)
- Branch `feat/phone-nav-v4`, stacked on `docs/adr154-merged` (#525) over `main` `c91bd87`; ADR-155; see STATUS 2026-11-21. Web pages only.
- Verified locally: npm test 1,803/1,803, check, axe, 29 Chromium browser checks. Not yet: CI, owner device check, merge.
- Exact next action: CI green → owner go-ahead → squash-merge (includes #525; close it afterwards). Later: server list of open sessions for cross-device resume; honest count badges once the learner model exposes them.

## Completed — phone tab bar, filter sheet, NMC search (2026-11-21, Claude)
- PR #524 squash-merged as `c91bd87` on owner go-ahead (03:13 IST); ADR-154; includes #523 (closed as superseded). Web pages only; Workers Builds deployed. Live check 2026-11-20T21:50Z: served navigation.css/navigation-view.js contain the tab bar, nmc-catalogue.css the sticky search.
- Not yet verified on the owner's own iPhone/iPad.

## Completed — UI type, spacing and layout (2026-11-21, Claude)
- PR #522 squash-merged as `db2d09f` on owner go-ahead (02:00 IST); ADR-153. Web pages only; Workers Builds deployed from `main`. Live check 2026-11-20T20:50Z: medretica.com pages link `ui-foundation.css`, font served as `font/woff2`, phone render uses Atkinson Hyperlegible with 16px inputs.
- Not yet verified on the owner's own iPhone/iPad.
- Follow-ups done in ADR-154 (#524). Separate: fix flaky `preparation-browser-check.js` 'Refresh session' wait (fails 5/6 locally on `9f81832`).

## Closed — MedMCQA pilot import (closed 2026-12-10 by ADR-196: will not be imported; code removed, staging tables dropped with owner go-ahead)
- Owner decisions: rights not reviewed for questions now or in future (12:43 IST); unverified keys and no exam/year source acceptable (04:40 IST); audience Admin + owner first (12:43 IST).
- PR #511 `feat/medmcqa-staging` (ADR-145): private `dataset_question_staging` table + manual `load-dataset-staging.yml`. PR #512 `feat/question-rights-waiver` (ADR-146): `owner_waived` rights status, automatic for question sources. Both: tests/check pass locally; **migrations not applied**. Both append to DECISIONS.md: rebase the second after the first merges.
- Blocked on owner go-ahead for production DDL. **2026-11-27 ledger check:** `dataset_question_staging`, `question_rights_owner_waiver` and `question_admin_preview_audience` show as applied in the production migration ledger, so "migrations not applied" above is out of date; reconcile before acting. A rolled-back trial of the #512 migration was refused by the safety check (the script lacked a final ROLLBACK, so the refusal was correct); do not retry without go-ahead.
- Workspace cannot reach `cdn.hf.co` or `datasets-server.huggingface.co`; the Drive copy (`MedMCQA for medretica/data.zip`, 55 MB) is too large for the connector, so the workflow downloads on GitHub runners.
- Next after go-ahead: merge #511 → apply staging migration → run workflow (per_subject_train 1000) → verify counts via Supabase MCP; merge #512 → rolled-back trial → apply → redeploy content-library-api. Then ADR-147 Admin-only audience for published questions (today publishing reaches every learner), NMC concept mapping, manifests (100 questions each), unverified-key handling outside mastery/FSRS.

## Completed — sub-topic hierarchy (merged as #509 `aeebeb8`; checked 2026-11-29)
- Branch `feat/concept-topic-hierarchy` from `main` `c3475d9`; ADR-144; see STATUS 2026-11-20. Verified locally: `npm test` 1,765/1,765, `npm run check` passes. Not yet: CI, merge.
- No deploy needed: preview data unchanged (hierarchy is added to it only once links exist). Web pages deploy from `main` on merge (adds breadcrumb/sub-topic markup that renders nothing while the registry is empty).
- Exact next action: wait for Workers Builds, check, browser, webkit → ask owner → merge. Then MedMCQA import planning (see STATUS).
- Owner answers 2026-11-20 04:44 IST: NMC foundation stays Admin + owner only (no learner publication); merge #508 first (done); one optional parent per concept/topic.

## Completed — NMC preview: 19-subject index + integration (2026-11-20, Claude)
- PR #508 squash-merged as `c3475d9` on owner go-ahead 04:44 IST; #507 closed. nmc-admin-preview redeployed from `c3475d9` (run 44662824259); unauthenticated → 401. Not yet verified with the owner's signed-in session.

## Completed — NMC panel on Admin's learner pages (2026-11-20, Claude)
- PR [#505](https://github.com/mdmoazzam291/Medical_Learning_OS/pull/505) (rebased onto #504; all four checks green) squash-merged as `47b3516` on owner go-ahead 00:57 IST. Web pages only (Cloudflare from `main`); live medretica.com library/nmc-catalogue/vault pages carry the slot, boot and CSS. No edge-function or database change. #503 closed (its commit is in #505).
- Audience: Admin account only (= learner `mdmoazzam291@gmail.com`). Panel appears after server Admin check; data from Admin-gated nmc-admin-preview v32, loaded only when opened. Owner viewed it on production (iPad, NMC topics page, 2026-11-20 02:25 IST).
- Owner preference: ask before deploying content changes; target Admin + that learner.

## Completed — NMC Admin learner preview: concept-wise browsing (2026-11-19, Claude)
- PR [#502](https://github.com/mdmoazzam291/Medical_Learning_OS/pull/502) (all four checks green) squash-merged as `4e6a8eb` on owner go-ahead 23:51 IST. Deployed by the ADR-140 workflow (run 44587154069, tests+check passed in the run): **nmc-admin-preview v32**; unauthenticated → 401. Web pages from `main` live on medretica.com (Workers Builds success; served `web/nmc-admin-learner-preview.js` contains the concept view).
- Audience: Admin only. The owner's learner account `mdmoazzam291@gmail.com` is the same user as the Admin account (id `9bf8f11a…`, isAdmin true), so "Admin + one learner" = that one account. No learner publication; `learnerActivation:false` unchanged.
- Owner standing preference (2026-11-19): for any content development/modification, ask each time before deploying; target = Admin + that one learner, not all learners.
- Not yet verified: the concept view with the owner's signed-in session on production.
- Left in place on purpose: 4 unaccepted private concept drafts (see STATUS); Brown-Séquard learner concept.

## Completed task — learner UX follow-ups (2026-11-19)
- PR [#486](https://github.com/mdmoazzam291/Medical_Learning_OS/pull/486) was squash-merged into `main` as `e4f6ce7c37fefab3492630196139f68b3e4631d6` on 2026-11-18 18:43 UTC.
- Post-merge workflow [#3427](https://github.com/mdmoazzam291/Medical_Learning_OS/actions/runs/44372765762) passed all three jobs: `check`, Chromium `browser`, and `webkit`.
- The follow-up documentation commit [`690c25a29d4d35ff0e4b23a49de8d0dcdaf0ba7a`](https://github.com/mdmoazzam291/Medical_Learning_OS/commit/690c25a29d4d35ff0e4b23a49de8d0dcdaf0ba7a) passed workflow [#3428](https://github.com/mdmoazzam291/Medical_Learning_OS/actions/runs/44391794239): `check`, Chromium `browser`, and `webkit` all succeeded. The current status and handoff docs are therefore CI-verified at that commit.
- Delivered: safer preparation-goal loading/save behavior; clearer memory-check and sign-in/recovery copy; restored Profile and Account & Security destinations; notification placement; learner-facing Exam Mode readiness/recovery language; matching browser-test assertions.
- Duplicate Account navigation remains unconfirmed. Do not change the shared menu speculatively. Obtain a reproducible case including page, viewport/device, signed-in state, exact visible duplicate labels, and click sequence. The existing account menu intentionally includes Profile and Account & Security as distinct destinations.
- Cloudflare PR preview deployment was confirmed by its deployment comment before merge; no independent visual inspection of production was performed in this verification.
- Separate architectural follow-up: instrument shared app-shell/client-side navigation and edge cold-start latency before implementing; preserve auth boundaries, deep links, browser history, page state, accessibility, and locked exam-session behavior.


## Completed — admin two-factor, audit log, payments (2026-11-19, Claude)
- PR #498 squash-merged as `ebae810`; ADR-141. Deployed from `main` by the ADR-140 workflow at ~14:20 UTC: owner-api v28 (run 44541103667; also ships registry @28), review-api v33, nmc-admin-preview v31, content-library-api v8. All four boot (unauthenticated request → 401).
- Next (owner): Admin → Admin Security → Set up two-factor on iPhone, then add iPad. Until then sign-in is unchanged. Set `MLOS_ADMIN_MFA_STRICT=true` only after every admin has enrolled.
- Not yet verified: a real enrolment and code prompt on production; the Audit Log and Payments panels with the owner's signed-in session.

## Completed — learner two-factor + learner journey (2026-11-19, Claude)
- PR #500 merged as `9b8b188` (ADR-142); pages live on medretica.com. Migration `20261119150000` applied 15:20 UTC (gate + funnel verified: funnel returns; the owner had 0 aal1 sessions, 1 aal2).
- Deployed 15:40 UTC from `9b8b188` by the ADR-140 workflow (owner go-ahead 21:09 IST): owner-api (run 44557249347, adds `/learner-funnel`) and content-library-api (run 44557503021, passes `mfa_required`). Both boot; signed-in study-api/review-api traffic after the migration returned 200.
- Not yet verified: the code prompt on a second device, and the Learner journey block with the owner signed in.
- Rollback: re-create `learner_runtime_access_v1` from migration `20261003153000`.

## Completed — learner access protection (2026-11-20, Claude)
- PR #504 merged as `0eb7f2b` (ADR-143). Migration `20261120090000` applied 19:25 UTC (quota RPC and signals verified in a rolled-back transaction). Deployed from `0eb7f2b` by the ADR-140 workflow (owner go-ahead 00:55 IST): study-api (run 44598343109; quotas + trace mark) and owner-api (run 44598563442; signals, throttle, trace). Both boot.
- Not yet verified: a real 429 notice, a throttle round-trip, and a trace of real marked text (no published learner questions yet).
- Owner: `MLOS_WATERMARK_SALT` was not confirmed set before deploy, so marks use the repo default; setting it later changes all future marks. Turn on Cloudflare "Block AI bots".
- Rollback: revert #504 and redeploy study-api/owner-api; quota call fails open if its function is missing.

## Active task — loading speed (2026-11-19)
- Merged: #487 webkit limit; #488 API preconnect + measurements; #489 review-api parallel auth (v32, verified with signed-in traffic); #493/#495 manual deploy workflow (ADR-140); #494 study-api parallel auth.
- study-api v55 deployed by the workflow at 10:29 UTC, files verified identical to `main`. Verified with the owner's signed-in visit (all 200; first page 0.46–0.58 s vs 1.9–2.1 s before; warm 0.18–0.29 s; warm `/me` 0.17 s). Rollback if needed = revert PR, then run the workflow. Next candidates: learner-experiment-api `/status` (1.05 s on first visit, still sequential), then re-measure medians over a few days.
- Deploy token: scoped to this project (Edge Functions read-write, Project Settings read), expires about 17 Feb 2027; owner renews it.
- Not started: local JWT verification (check signing-key type first); other functions (owner-api, content-library-api, learner-experiment-api, retention-probe-api) still sequential.

## Completed — learner UX honesty pass (2026-11-19)
- Branch `fix/learner-ux-honesty`: honest empty states, plain learner copy, compact phone Library header; catalogue source rights corrected in production (migration applied). See STATUS 2026-11-19.
- Live-site access: allowed domains now include medretica.com, *.medretica.com, *.medicalos.workers.dev and the Supabase host. Never type learner passwords into production; audit signed-in screens via real data fed to a local copy, or via the owner's signed-in Chrome.

## Active task — land the NMC foundation work (2026-12-03, Claude)
- Branch `feat/nmc-foundation-landing` from `main` `1a7e9ce` + merge of `54cb4eb` (all local NMC work 2026-11-24 to 11-27). Conflicts resolved: STATUS/handoff (both kept), `web/nmc-admin-learner-preview.js` and its test (main's clickable Builds on/Leads to kept alongside the branch's study step, tags, learning-path graph and recall prompts).
- The content Worker bundles the NMC files (`cloudflare/owner-data.js`), so merging serves registry @38 and the new preview after Workers Builds deploys; preview pin and `FOUNDATION_DATA_COMMIT` point at `54cb4eb`.
- PR #580. Exact next action: CI green → owner merges → check the Admin NMC preview (e.g. Eclampsia shows "Part of: Hypertensive disorders of pregnancy › Pre-eclampsia").

## Earlier task — NMC prerequisite phase-order review (2026-11-24, Claude)
- Branch `feat/nmc-prerequisite-phase-review` from `main` `dbd49fc`; see STATUS 2026-11-24. Data-only: 5 links reversed, 41 kept with recorded reasons, 6 foundation links added (1,606); owner-api pins registry @29 and the preview at `03a8504` (370 misconceptions, 1,701 prerequisite links, 16 depths relabelled; 2 broad concepts kept); preview now at `5f4306a` with study step, tags, 'Leads to' and the full learning path (all earlier concepts in study-step order, clickable) in the Admin concept panel (milestone 3; 1,326 concepts have a path, longest 33); topic pages list concepts in study order and the path is drawn as a step-column graph; 146 AI-draft recall prompts for key foundations shown as 'Check yourself'; misconceptions 453 (83 added for concepts with 5–9 dependents); confusion pairs 210; presentations 76; connective-tissue split proposed in ops/nmc/reviews (needs owner go-ahead, production identities); 175 objectives flagged 'check against current guidance' (rule draft); 17 prerequisite links downgraded to helpful after a strength audit; Anaesthesiology enriched (26 links, gaps 13 → 0; every concept has a misconception and recall prompt; misconceptions 478; recall prompts 176; presentations 77); owner-approved production writes: 6 Anaesthesiology split identities accepted and 13 alias edits, registry @30 (2,878 objectives, 1,550 concepts) (2026-11-25). **Repo is now private: owner-api's unauthenticated raw.githubusercontent.com fetches return 404 — production Admin NMC preview/registry fail closed until the owner chooses public repo, read token, or bundled data.** No PR yet: the GitHub connector returns 403 for create/merge and direct pushes to `main` are blocked, so the owner opens the PR.
- Exact next action: CI green → owner merges → owner-api redeploy with the ADR-140 workflow (can share one deploy with PR #535). Rebase on `main` after #535 merges (both add STATUS/handoff entries).

## Known gaps
- Confusion pairs: 210 (`data/nmc-concept-confusions.json`), AI-drafted.
- Cross-concept prerequisites: complete for all 19 subjects (1,600 links, 1,269 concepts; `data/nmc-concept-prerequisites.json`), one at a time via `ops/nmc/build-concept-prerequisites.js`. Not yet used by the app.
- After an owner identity edit, linked objectives show "changed" until re-pinned with `ops/nmc/repin-identity-digests.js`.
- Source-exception batch metadata says `subjectId: surgery` although it spans nine subjects (accepted file is checksum-pinned; reports should use `subjectIds`).
- PARSE branches `docs/parse-brand-identity-20261008` and `feat/parse-preview-brand-20261013` await manual deletion by the owner.

## Next actions
0. Exam-yield layer (Exam DNA) once the owner decides how PYQ topic frequencies are sourced (private bank still on hold).
1. Use the prerequisite graph in the app (topic page "Builds on", Study Now ordering) once learner content exists; validate links against learner data.
2. Owner: delete the two PARSE branches on GitHub.
Product rules: `docs/PRODUCT_PRINCIPLES.md`.
