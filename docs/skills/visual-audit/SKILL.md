# Visual audit

Read the current page, its view module, the `rv-*` or page CSS, and the tests that lock strings. Note the width where each layout changes. Separate:

- What the server sends.
- What the page shows first, second, and only on demand.
- What is colour alone, a heading that does not name the content, or a control that is not really disabled.
- What a redraw destroys: focus, scroll, typed text, an open disclosure, an image already fetched.
- What belongs to this person only: ratings, history filters, and the image cache must not survive a different authenticated id, a signed-out session, or a lost reviewer flag. Blob URLs must be revoked. An image src still in the DOM after that change is not a cache hit.

After the page scrolls to a lower control, measure targets above it. A sticky bar can leave a sliver of a control that still has a 44px layout box.

Do not propose a graph, a percentage, or a list the payload does not contain. Say which file and which test would reject the change.
