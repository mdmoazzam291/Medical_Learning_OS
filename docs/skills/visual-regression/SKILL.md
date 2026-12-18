# Visual regression

Medretica does not store reviewer screenshots in git. The layout check writes PNGs in CI and comments on the pull request. For this workstation, `SCREENSHOT_DIR` on `scripts/reviewer-workstation-browser-check.js` writes local PNGs. Do not commit them.

A screenshot is evidence of one viewport and one fixture. It is not a user test. Compare rectangles in the same run when the question is whether two regions overlap. Prose written about an image can mis-state a side-by-side layout; trust the measured boxes. A bar that looks docked in a short-page screenshot can still cover the hint on a tall question.

String tests stay the regression net for labels the product promised to keep. A geometry assertion belongs next to an axe rule when the failure is overlap: record width, height, and how much a neighbouring bar covers. Playwright's `selectOption` does not leave the select focused; pass the focus selector yourself.

Concept prototypes for a later direction stay outside the repository. They are not a regression of the current page.
