# Reviewer workstation

The normal reviewer page is `web/reviewer.html` plus `web/reviewer-view.js`. The Admin desk is `web/reviewers-admin.js` inside Admin. Styles are the `rv-*` rules in `web/ui-foundation.css`.

## Reviewer

- One question. The stem is the heading (`h2#rv-stem`). The mismatch title is an `h3`.
- Options are keys 1–N before the key is shown. After the key, the mismatch screen uses those same numbers. History rows have no options array, so they still show the option id.
- Source fields render only after a verdict. "The key is wrong" and "Unsure" still require a source. "I was wrong" may leave it blank.
- The explanation opens with its Clear / Unclear rating inside it. The reviewer can close it; that choice survives a same-question redraw.
- Save is actually `disabled` until the answer or verdict is complete, and while a save is in flight. Capture the ids and text before the request.
- `reviewerRedrawPlan` decides restore versus a new stem. Do not point focus at the previous question after the queue advances.
- Pause state the server already sends (`awayUntil`) is a status line. The date control stays in the disclosure.

## Admin desk

- Needs you is a count. Do not invent the question list.
- The card face repeats counts, including "matched the key", and the details string stays.
- Manage sits in normal flow under 1100px and in a side column from 1100px, so it does not cover the roster.
- Opening Manage moves focus to its heading. The assign drawer already restores its own focus.

## Checks

`node --test tests/reviewer-view.test.js tests/reviewers-admin.test.js tests/admin-review-desk.test.js`

`scripts/reviewer-workstation-browser-check.js` uses Playwright and fictional questions. It is not in CI until the owner allows a workflow edit.
