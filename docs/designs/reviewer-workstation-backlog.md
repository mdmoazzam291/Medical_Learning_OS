# Reviewer workstation backlog

Proposal only. Nothing here is authorised to change a schema, an API, or the NMC Stage 1 design (draft PR 659).

## Needs new data

- A Needs-you list of questions. The desk currently receives a count.
- History rows numbered 1–N. Those rows have the option id and the text, not the option list.
- What L1–L4 mean. The code only allows those four tokens. Do not invent a legend.
- Per-question exception lists, reviewer analytics, version comparison.
- NMC coverage, objective-to-concept links, aspect links, prerequisite graphs, related-concept graphs, knowledge-graph review. Those objects are not loaded by the reviewer page or the Review Desk.

## Still presentation, not started

- Sort the roster by overdue and flagged counts. Confirm no test locks today's order first.
- The intake comparison is a seven-column table. It already scrolls sideways. Stacking it with `display:block` would drop the table semantics, so it stays a table. Renaming "Agreed" still needs the tests that lock that header updated in the same change.
- Page history if the payload grows. There is no paging field today; filtering the loaded rows is the limit.
- Wire `scripts/reviewer-workstation-browser-check.js` and `scripts/reviewer-loop3-check.js` into CI. A workflow edit needs the owner's go-ahead. Axe itself was run locally on a synthetic fixture (see the skills). That run is not a CI gate.

## Done as presentation

- The saved agreement is no longer a third tab. To review and History stay. "Your agreement" is a text button. The first-visit agreement step is unchanged.
- Spot-check is open when the sample has rows, and closed when it is empty.

## Observed and left in place

- Under 900px the save bar used to cover "Can't judge" at scroll 0. That is corrected on this branch: the page scrolls inside `.reviewer-page`, and the bar is placed with `top` rather than `bottom`. A focused control is still scrolled clear. Not measured: a physical home indicator, or the keyboard covering the bar.
- Full `innerHTML` redraws remain. Focus, scroll, typed fields, a loaded image, and a failed image are kept when the assignment id does not change.
- Three layout directions (minimal clinical, productivity, data-rich) were drawn as local prototypes only. They are not in this pull request. The data-rich board refuses a Needs-you list and any percentage, because those are not in the payload.
