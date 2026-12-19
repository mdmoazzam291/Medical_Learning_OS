# Accessibility verification

Prefer the existing axe job (`scripts/accessibility-browser-check.js`, axe-core 4.14.1) for signed-in and signed-out pages.

`scripts/reviewer-loop3-check.js` runs the same axe-core and the same WCAG tags (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) on synthetic reviewer and Admin Review Desk states. It uses an empty baseline and does not edit `ops/accessibility/baseline.json`. It is not in CI. It is not a screen-reader pass. On 19 Dec 2026, Chromium reported 23 states, 0 serious or critical, 0 advisories. `web/reviewer.html` already has "Review questions · Medretica".

Checks that matter on these pages:

- The heading text is the question, not the word "Question" (WCAG 2.4.6).
- A control that cannot be used is `disabled`, not only `aria-disabled` (WCAG 4.1.2). Keep `aria-disabled` as well where an existing test matches that string.
- State is not colour alone. The re-check chip is dashed as well as tinted (WCAG 1.4.1).
- A focused control is not fully hidden by the fixed save bar (WCAG 2.4.11). Scroll it into view when it is covered, clipped by the scrollport, or off screen. Measure the rectangle after the scroll, not before it. Under 900px the scrollport is `.reviewer-page`, and the bar is placed with `top` so the hint is clear at scroll 0.
- A 44px control can still fail target size (WCAG 2.5.8) when another layer leaves a sliver. On 19 Dec the sticky tab row left Clear at 72×13px after Unsure. Chrome that must stay visible belongs outside the scrollport. Assert the unobscured box, and keep the axe rule.
- History-filter focus is restored with an explicit selector. A select change in Playwright does not leave that select as `document.activeElement`.
- Visible focus uses `:focus-visible` on the option and verdict. Radios fill the label and stay in the accessibility tree; the number is `aria-hidden` because the option text is the name. `pointer-events: none` on those radios lets the label text receive the click.

Do not treat a unit test of the markup, or this axe run, as a VoiceOver or TalkBack pass. No screen-reader tool was available in the sandbox.
