# Visual audit

Read the current page, its view module, the `rv-*` or page CSS, and the tests that lock strings. Note the width where each layout changes. Separate:

- What the server sends.
- What the page shows first, second, and only on demand.
- What is colour alone, a heading that does not name the content, or a control that is not really disabled.
- What a redraw destroys: focus, scroll, typed text, an image already fetched.

Do not propose a graph, a percentage, or a list the payload does not contain. Say which file and which test would reject the change.
