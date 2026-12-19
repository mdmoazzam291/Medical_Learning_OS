# Safe visual improvement loop

Use this when changing how Medretica looks or behaves on screen without changing what it is allowed to do.

## Loop

Audit the live files, not an older note. Research mechanisms, not whole layouts. Challenge the last change before adding the next one. Implement the smallest batch that removes a real defect. Test markup and, when a browser is available, the behaviour. Stop when the next step needs new data, a schema, an API, permissions, medical content, or another writer's files.

## Contracts that outrank appearance

- The reviewer answers before the key arrives. The server, not the page, withholds the key.
- Admin quality stays counts. Do not show a percentage.
- "Matched the key" is not "medically correct".
- No inline `style` attributes (`style-src 'self'`).
- Do not edit `docs/workflows/`, an ADR, or `.github/workflows/` without the owner's go-ahead.
- Do not merge or deploy from this loop.

## Lessons from the reviewer workstation

- A passing string test does not prove focus, scroll, or that a sticky bar is clear of the control.
- Same-question redraws may restore focus and scroll. A new assignment must not restore the previous control.
- Cache an image by question version, role, and position, including a failed load. A new version must still load. A known failure must not be requested again on the same question. Revoke blob URLs when the cache drops them, and bound every map that tracks loads. After an identity change the old image nodes are still mounted; copying their src into the empty cache shows the previous account's image. Ignore a completion whose generation is no longer current, and revoke the blob it created if the cache does not own that URL.
- A `disabled` Save blocks a click. The Enter handler must still refuse a second send while `busy` is set.
- A sticky panel in a single column covers the list. Put it beside the list only when the width allows, or leave it in normal flow.
- Under 900px the reviewer page itself scrolls (`.reviewer-page`). Padding the document does not clear a fixed bar at scroll 0.
- Do not put `position:fixed` inside a grid item. On a tall question Chromium keeps the used `bottom` at 0. Place the bar with `top: calc(100dvh - 4.75rem - var(--safe-bottom))` and `bottom: auto`, as a sibling of the article.
- `recalled_review_stale` and `recalled_review_closed` reload the queue and drop the choice, and the submit lock stays until that reload paints. Any other save error clears the lock and keeps the unsaved choice. Do not await history inside that reload. A hung history left the page busy, and an older history response painted over the refresh.
- Setting `--safe-bottom` after paint does not recompute a stylesheet `var()` in this Chromium. The token is `env(safe-area-inset-bottom)`. Playwright cannot set that env. Do not claim a device inset.
- A synthetic axe page needs its own `<title>`. A missing title on the fixture is not a product bug.
- WebKit was downloaded here and did not launch (`install-deps` cannot `setgroups`). Do not claim a WebKit pass.
- History can be filtered only with fields the history payload already has.
- Embed fixture data in the browser page. Variables from the Node script are not visible there.
- Measure rectangles. A prose description of a screenshot can mis-state the layout.
- Hold a submission lock until the authoritative refresh finishes. Test a duplicate click and Enter during the write and again during the refresh.
- Give each async read a generation. Ignore the response when a newer read, a disposed view, or a different user is current. An older failure must not clear a newer panel.
- Scope drafts to the authenticated id, the assignment id, and the question version. Switching user, signing out, losing reviewer access, or disposing the view drops the previous person's ratings and cache and revokes its blob URLs.
- Chrome that must stay reachable (the reviewer tabs) goes outside the scrollport. Sticky chrome inside the scroller can cover a target that was not the focused one.
- A 1px visually hidden radio is the wrong element to scroll into view. Size it to the control. If it covers the label text, set `pointer-events: none` so the text remains clickable.
