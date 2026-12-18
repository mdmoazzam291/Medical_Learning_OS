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
- Cache an image by question version, role, and position. A new version must still load.
- A `disabled` Save blocks a click. The Enter handler must still refuse a second send while `busy` is set.
- A sticky panel in a single column covers the list. Put it beside the list only when the width allows, or leave it in normal flow.
- A fixed save bar will cover whatever sits at the bottom of the viewport. Scroll a focused control clear; do not claim the whole page is uncovered.
- History can be filtered only with fields the history payload already has.
- Embed fixture data in the browser page. Variables from the Node script are not visible there.
- Measure rectangles. A prose description of a screenshot can mis-state the layout.
