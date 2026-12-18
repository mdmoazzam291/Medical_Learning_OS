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
- Run axe on `/web/reviewer` and Admin › Reviewers, then wire `scripts/reviewer-workstation-browser-check.js` into CI. A workflow edit needs the owner's go-ahead.

## Observed and left in place

- The fixed save bar can cover the "Can't judge" hint until the reviewer scrolls. A focused option is scrolled clear (measured). Making the hint always visible would need a shorter page or a shorter bar, not a new API.
- Full `innerHTML` redraws remain. Focus, scroll, typed fields, and already-loaded images are now kept when the assignment id does not change.
