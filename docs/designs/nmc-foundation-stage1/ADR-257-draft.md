# Draft ADR-257: Row links with aspects replace prose objectives as the NMC foundation join (proposed)

Status: **draft for owner review. Not added to `docs/DECISIONS.md`.** Adding it there needs the owner's go-ahead naming this pull request.
Date: 16 December 2026.

## Context
NMC CBME rows (2,634) are joined to concepts today through about 3,100 prose objectives with source bindings. A 5-AI review proposed keeping a closed list of aspects as a qualifier instead of a concept × aspect table. A five-round design loop tested that against 51 stress cases covering all 19 subjects.

## Decision (proposed)
1. Each NMC row links to the concepts it asks about, one link per row + concept + aspect (+ context). Links are append-only, reviewed through events, and published before learners see them. An AI cannot record owner or expert verification or publication.
2. Aspect is a closed list of 11 values that are also the card's step keys. There is no concept × aspect table and no stored kind.
3. The MCQ flag (yes / no) lives on the link; a row's status is worked out from its links, so a skill or professional link always shows as not assessed by MCQ.
4. Context is a closed tag list or accepted concept IDs, used only when the answer changes. Link context (situations the row covers) and item context (the patient in the stem) are kept apart.
5. One learner estimate per concept; per-aspect results are derived observations that choose the next aspect.
6. Option-level distractor mapping in an append-only option map; question tags gain aspect, context and append-only tag revisions.
7. Row supersession and concept split and merge keep full history; prose objectives are frozen.
8. Relation and learning-layer drafts (prerequisites, confusion pairs, misconceptions, recall prompts) move into append-only versions and events tables with aspect scope.

## Consequences
- Six new tables and one rebuild of an empty table; all additive and reversible.
- Links are Tier B: published in batches that pass the Tier B sampling plan with an expert as the checker.
- Known gaps (design-final.md §13) must be settled before the schema pull request.
- Supersedes, once approved: the objective as the source binding for concepts; the three-value kind on new work; the MCQ yes/partial/no flag; the six card step keys.

## Not decided here
Schema details, the pilot, data conversion and Admin screens follow in separate pull requests after approval.
