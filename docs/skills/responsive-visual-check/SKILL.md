# Responsive visual check

Widths used for the reviewer workstation: 375, 393, 430, 768, 820, 844×390, 1024, 1180, 1440. Also check a short landscape height (this loop used 852×393, 320×700, and 1600×900 as well). 12px and 24px root font sizes still left the scrollport above the save bar in Chromium.

For each width record, from the browser, not from a guess:

- `scrollWidth` versus `clientWidth`.
- Whether the fixed save bar intersects the focused option, and whether the visible part of "Can't judge" intersects the bar (overlap under 1px on the tall phone fixture after the top-dock).
- Whether any descendant of `.reviewer-page` is itself a scrolling box. One scrollport. The tab row is outside it under 900px.
- Light and dark, `sage_precision` and `lavender_precision`, with and without `data-surface-style="glass"`. Glass only tints navigation. Reviewer cards stay on `--surface`.

The phone save bar uses `top: calc(100dvh - 4.75rem - var(--safe-bottom))`. Changing `--safe-bottom` from script does not move that calc in this Chromium; only the real `env(safe-area-inset-bottom)` does, and Playwright cannot set it. `interactive-widget=resizes-content` is on the reviewer viewport as a Chromium hint. Do not claim a device safe area, an on-screen keyboard, or that Safari honours that hint.

WebKit 26.0 was present under `PLAYWRIGHT_BROWSERS_PATH` on 19 Dec 2026 and failed to launch: missing `libgtk-4`, `libgstreamer`, and related libraries. `install-deps` cannot `setgroups` here. Do not claim a WebKit pass.

Playwright is not a project dependency. CI installs `playwright@1.56.1` for the `browser` job. A local run can set `PLAYWRIGHT_MODULE_URL` to the ESM `index.mjs` file URL. `NODE_PATH` does not expose the named `chromium` export.
