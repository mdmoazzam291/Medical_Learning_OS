# Accessibility verification

Prefer the existing axe job (`scripts/accessibility-browser-check.js`, axe-core 4.14.1) for signed-in and signed-out pages. The reviewer workstation check does not run axe.

Checks that matter on these pages:

- The heading text is the question, not the word "Question" (WCAG 2.4.6).
- A control that cannot be used is `disabled`, not only `aria-disabled` (WCAG 4.1.2). Keep `aria-disabled` as well where an existing test matches that string.
- State is not colour alone. The re-check chip is dashed as well as tinted (WCAG 1.4.1).
- A focused control is not fully hidden by the fixed save bar (WCAG 2.4.11). Scroll it into view when it is covered or off screen. The bar can still cover text that does not have focus.
- Visible focus uses `:focus-visible` on the option and verdict. Radios stay in the accessibility tree; the number is `aria-hidden` because the option text is the name.

Do not treat a unit test of the markup as a screen-reader pass.
