# Multi-agent coordination

One writer for a branch. Before editing, fetch `main` and list open pull requests.

- This loop owns `visual/reviewer-workstation-1` and draft PR 661. Do not merge it.
- Do not push onto `design/nmc-foundation-stage1` (draft PR 659) or edit its design files.
- Do not edit a branch owned by another session (`feat/concept-retest-suggestion`, series-1, credits, dependabot).
- If `main` has moved, merge or rebase only the files this branch already touches, and stop if those files conflict.
- Record the branch, the commit, what was not run, and the next command in `docs/AI_HANDOFF.md`. Do not invent the hash of the commit that contains the handoff.
- A low-risk CSS-only pull request is still not this one: this branch changes JavaScript.
