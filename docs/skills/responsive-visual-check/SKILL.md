# Responsive visual check

Widths used for the reviewer workstation: 375, 393, 430, 768, 820, 1024, 1180, 1440. Also check a short landscape height (844×390 is the owner layout check's exam case; this loop used 1024×768 and 1180×820).

For each width record, from the browser, not from a guess:

- `scrollWidth` versus `clientWidth`.
- Whether the fixed save bar intersects the focused option (overlap under 8px passed on 18 Dec 2026).
- Light and dark, `sage_precision` and `lavender_precision`, with and without `data-surface-style="glass"`. Glass only tints navigation. Reviewer cards stay on `--surface`.

On-screen keyboard and the device safe area were not simulated. `env(safe-area-inset-bottom)` and `--safe-bottom` are in the CSS. Do not claim a phone was held.

Playwright is not a project dependency. CI installs `playwright@1.56.1` for the `browser` job. A local run can set `PLAYWRIGHT_MODULE_URL`.
