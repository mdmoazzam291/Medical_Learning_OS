# Multi-agent coordination

One writer for a branch. Before editing, fetch `main` and list open pull requests.

- This loop owns `visual/reviewer-workstation-1` and draft PR 661. Do not merge it. Do not open a third implementation pull request for the same reviewer work.
- Draft PR 662 (`visual/reviewer-section-priority`) stays stacked on 661 and separate. Do not fold its commits into 661. If the owner later asks to merge, 661 goes first, then 662 is retargeted. A merge is not a deploy.
- Rebase of 662 onto a new 661 tip can conflict in the spot-check and the agreement control. Keep 661's state-aware spot-check (open when the sample is non-empty and the reviewer has not collapsed it). Keep the agreement control outside the phone scrollport. Do not drop 662's agreement link if that is still its change; move it so it does not scroll away.
- Do not push onto `design/nmc-foundation-stage1` (draft PR 659) or edit its design files.
- Do not edit a branch owned by another session (`feat/concept-retest-suggestion`, series-1, credits, dependabot).
- If `main` has moved, merge or rebase only the files this branch already touches, and stop if those files conflict.
- Record the branch, the commit, what was not run, and the next command in `docs/AI_HANDOFF.md`. Do not invent the hash of the commit that contains the handoff. Add a reviewer section. Do not rewrite unrelated workstreams.
- A low-risk CSS-only pull request is still not this one: this branch changes JavaScript. Do not edit `.github/workflows/` without the owner's go-ahead. The reviewer browser scripts stay out of CI until then.
