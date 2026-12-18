# Reviewer workstation

The normal reviewer page is `web/reviewer.html` plus `web/reviewer-view.js`. The Admin desk is `web/reviewers-admin.js` inside Admin. Styles are the `rv-*` rules in `web/ui-foundation.css`.

## Reviewer

- One question. The stem is the heading (`h2#rv-stem`). The mismatch title is an `h3`.
- Options are keys 1–N before the key is shown. After the key, the mismatch screen uses those same numbers. History rows have no options array, so they still show the option id.
- Source fields render only after a verdict. "The key is wrong" and "Unsure" still require a source. "I was wrong" may leave it blank.
- The explanation opens with its Clear / Unclear rating inside it. The reviewer can close it; that choice survives a same-question redraw.
- Save is actually `disabled` until the answer or verdict is complete, and while a save is in flight. Capture the ids and text before the request.
- `reviewerRedrawPlan` decides restore versus a new stem. Do not point focus at the previous question after the queue advances.
- A failed image is stored as `failed` for that version, role, and position. The next redraw of the same question sets the alt text and does not call `loadImage` again.
- `recalled_review_stale` and `recalled_review_closed` call `load` and discard the choice, because that assignment is gone. Other errors stay on the form.
- Pause state the server already sends (`awayUntil`) is a status line. The date control stays in the disclosure.
- Under 900px the save bar is the sibling after `article.rv-item`, inside `.rv-card`. It is fixed with `top`, not `bottom`. `.reviewer-page` is the scrollport. At scroll 0 the visible "Can't judge" control must not intersect the bar.
- The tab row is outside that scrollport (`main.reviewer-shell` holds the heading and tabs; `.reviewer-page` holds the question). Under 900px the tabs are `position: static`. Agreement stays on screen on a long history because the tabs do not scroll away. Do not put the tabs back inside the scroller as `position: sticky`: on 19 Dec 2026 that covered Clear after Unsure (72×49 control, 13px left clear, axe `target-size`).
- The answer and verdict radios fill their labels (`inset: 0`) and use `pointer-events: none`. A 1×1 radio is the wrong scroll target. The label text must stay the click target.
- Save stays busy until `reviewerMe` and `reviewerQueue` finish, not only until the write returns. Test a second click and Enter during both stages.
- Keep a draft only for the same authenticated id, assignment id, question version, and stage. A different user drops the image cache, ratings, history, and filters.
- Same-question redraws keep source parts, the report, the unclear note and its ticks, and whether the explanation and the last answer are open.
- Shortcuts do nothing while a dialog, textarea, select, date field, or other non-radio input is active. Number keys and Enter on a radio still work when the page is not busy.
- The image cache holds at most 32 entries. A late failure must not replace a newer load of the same key. A failed image stays failed until the reviewer activates it; the alt text stays "Image could not load" and the retry words are the button's accessible name.
- Manage reserves its side column only while `.rv-manage` is open (`:has`). A late Manage response for reviewer A must not close reviewer B. A collapsed spot-check stays collapsed.

## Admin desk

- Needs you is a count. Do not invent the question list.
- The card face repeats counts, including "matched the key", and the details string stays.
- Manage sits in normal flow under 1100px and in a side column from 1100px, only while the panel is open, so a closed roster is one column. It is sticky only inside `#rv-roster` at that width. The list (`.rv-manage-list`) is the scroller, not the panel.
- Opening Manage moves focus to its heading. The assign drawer already restores its own focus.
- Spot-check lives in the Work queue section. It opens when the sample is non-empty and the reviewer has not chosen. Closing it sets that choice, and a later redraw keeps it closed.

## Checks

`node --test tests/reviewer-reliability.test.js tests/reviewer-view.test.js tests/reviewers-admin.test.js tests/admin-review-desk.test.js tests/css-health-ratchet.test.js`

`scripts/reviewer-workstation-browser-check.js` is the Chromium regression (focus after scroll, image cache, failed save, one submit through the refresh, history-filter focus, widths including 844×390, themes, Manage column only while open, the admin shell). `scripts/reviewer-loop3-check.js` adds axe, the refresh lock, and the Clear-versus-tabs measurement. Neither script is in CI until the owner allows a workflow edit. On 19 Dec 2026 both passed on Chromium. WebKit did not launch (`libgtk-4`, `libgstreamer`, and related libraries are missing; do not run `install-deps` here). A Chromium pass is not a physical iPhone pass.
