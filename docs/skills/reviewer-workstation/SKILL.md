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

## Admin desk

- Needs you is a count. Do not invent the question list.
- The card face repeats counts, including "matched the key", and the details string stays.
- Manage sits in normal flow under 1100px and in a side column from 1100px, so it does not cover the roster. It is sticky only inside `#rv-roster` at that width.
- Opening Manage moves focus to its heading. The assign drawer already restores its own focus.
- Spot-check lives in the Work queue section. Open it before leaving that section; it is hidden on the Reviewers tab.

## Checks

`node --test tests/reviewer-view.test.js tests/reviewers-admin.test.js tests/admin-review-desk.test.js tests/css-health-ratchet.test.js`

`scripts/reviewer-workstation-browser-check.js` is the Chromium regression (focus, image cache, failed save, one submit, history filter, eight widths, themes, Manage). `scripts/reviewer-loop3-check.js` adds axe and the adversarial cases. Neither script is in CI until the owner allows a workflow edit.
