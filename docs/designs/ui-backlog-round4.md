# UI backlog — round 4 (parked, 15 December 2026)

Source: a static UI review by another agent, checked against `main` `cb14bd1` on 15 Dec 2026. The owner asked for U1, U2 and U5 now (ADR-248) and for the rest to be kept for later. Nothing below is approved for building; each item needs the owner's go-ahead. Priority labels follow the project rules (build now / later / experimental / reject).

## Experimental (the one item tied to learning)
- **M1 Focus mode for Study and Exam.** `body[data-focus]`, saved in the navigation preferences: the header shrinks to a small bar, the rail and tab bar hide, the question sits at `--measure` in the middle. [Hypothesis] fewer distractions raise attention per study hour. Cheapest test: the owner uses it for a week of real study before learners see it. Needs new layout-check cases per device class.

## Later
- **Phone area sheet → `<dialog>`.** `web/phone-navigation.js` (around line 115) builds the area sheet as a plain `div` with its own focus and Escape handling. A `<dialog>` gives the top layer, focus trap and `::backdrop`; then `@starting-style` can animate it. Maintenance gain only. (The review called this the "exam sheet"; the Exam navigator is already a `<dialog>` since ADR-218.)
- **U10 `interactive-widget=resizes-content`** in the viewport meta. Android only (the on-screen keyboard resizes the page so the NeuralVault editor's buttons stay visible); iPhone and iPad ignore it. Touches every HTML page.
- **U4 heading that shrinks on scroll and a 2px scroll-progress line** (`animation-timeline: view()/scroll()`), behind `@supports` and reduced motion. Check ADR-230 (page header rules) first.
- **U6 layouts by input device** (`pointer:fine` tighter rows, `pointer:coarse` scroll-snap). Conflicts with ADR-214 (layouts follow width); needs a design decision.
- **U7 compact rows view in the Library** (`?view=rows`, on the existing view switch). Worth it once the Library holds a lot of content.
- **U8 `grid-template-areas`** for Vault, Exam, Admin and the content workspace; **U9 container style queries**; **`@layer` / `@scope`** for splitting `web/styles.css`. Code tidy-ups with no visible change; do them together in a planned stylesheet clean-up.
- **`@property` colour tokens.** Not needed for U2 (the view transition snapshots the page). If ever added, check the `color-mix()` tokens and the `prefers-contrast: more` block (UI audit #12) still resolve.

## Not now (rejected for this stage)
- **U3 page-to-page "morph" transitions** (cross-document view transitions). Showpiece; large timing impact on every browser check.
- **M2 drag-to-reorder dashboard.** Depends on a dashboard redesign that does not exist.
- **M3 sticky sign-up bar on public pages.** Marketing before there is content to sell.

## Watch list (browser support)
`masonry` grid rows, `env(keyboard-inset-height)`, `text-box-trim`, `position-try-fallbacks`.

## Also recorded from the 15 Dec UI audit
- **#13 larger form fields on desktop** was not taken: ADR-234 fixes fields at 16px text and 8px corners in every palette. Revisit only by amending ADR-234.
