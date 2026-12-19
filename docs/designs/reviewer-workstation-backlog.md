# Reviewer workstation backlog

Proposal only. Nothing here is authorised to change a schema, an API, or the NMC Stage 1 design (draft PR 659).

## Needs new data

- A Needs-you list of questions. The desk currently receives a count.
- History rows numbered 1–N. Those rows have the option id and the text, not the option list.
- What L1–L4 mean. The code only allows those four tokens. Do not invent a legend.
- Per-question exception lists, reviewer analytics, version comparison.
- NMC coverage, objective-to-concept links, aspect links, prerequisite graphs, related-concept graphs, knowledge-graph review. Those objects are not loaded by the reviewer page or the Review Desk.

## Still presentation, not started

- Keep the Agreement text off the three-tab row without removing the agreement step.
- Spot-check open when the list is non-empty.
- Sort the roster by overdue and flagged counts. Confirm no test locks today's order first.
- Stack the AI comparison on a phone and rename "Agreed" only if the tests that lock that header are updated in the same change. The table already scrolls sideways.
- Page history if the payload grows. There is no paging field today; filtering the loaded rows is the limit.
- Wire `scripts/reviewer-workstation-browser-check.js` and `scripts/reviewer-loop3-check.js` into CI. A workflow edit needs the owner's go-ahead. Axe itself was run locally on a synthetic fixture (see the skills). That run is not a CI gate.

## Observed and left in place

- Under 900px the save bar used to cover "Can't judge" at scroll 0. That is corrected on this branch: the page scrolls inside `.reviewer-page`, and the bar is placed with `top` rather than `bottom`. A focused control is still scrolled clear. Not measured: a physical home indicator, or the keyboard covering the bar.
- Full `innerHTML` redraws remain. Focus, scroll, typed fields, a loaded image, and a failed image are kept when the assignment id does not change.
- Three layout directions (minimal clinical, productivity, data-rich) were drawn as local prototypes only. They are not in this pull request. The data-rich board refuses a Needs-you list and any percentage, because those are not in the payload.
