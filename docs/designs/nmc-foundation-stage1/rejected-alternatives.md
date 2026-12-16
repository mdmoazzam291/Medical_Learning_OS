# Rejected alternatives and why

| Alternative | Proposed by | Why not taken |
|---|---|---|
| Keep prose objectives as the main join | status quo | Objectives mix several concepts and aspects in one sentence, cannot be counted per aspect and drift from the row. Kept frozen as history and as a test set for the linker. |
| A concept × aspect table (one row per concept per aspect, with its own content and status) | considered in the 5-AI review | About 19,000 mostly empty rows to review; aspect works as a label on links, tags and relations. Deferred, not ruled out. |
| Stored `kind` beside aspect, or a 4th kind for AETCOM | 5-AI review and implementation brief | In every stress case the old kind followed from the aspect, and item writing uses aspect. The `professional` aspect covers AETCOM. The old kind stays on frozen objectives. |
| MCQ flag yes / partial / no | implementation brief | "Partial" hid which part was testable. Splitting into a knowledge link (yes) and a skill or professional link (no) shows it exactly and drives honest row status. |
| Stored polarity or channel on each attempt | one of the five AIs | Derivable when read from the primary tag and the option map; storing it would duplicate the tagging authority. |
| A stored objective-to-link map table | v1 of this loop | Needed only once, for migration. It is a one-off report instead. |
| Links and relation layers inside the general draft store (contract Appendix C) | v1–v2 of this loop | The draft store is not approved. The chosen design uses the same versions-and-events pattern in its own tables, which can become part of the draft store if it is approved. |
| Aspect columns on the mutable prerequisite drafts table | v3 of this loop | No history on edits. Aspect scope now lives in append-only relation item versions. |
| Within-concept prerequisite edges (pneumonia cause → treatment) | linking skill v1 | The live table forbids self-edges, and a default aspect order (card order) gives the same result without data. |
| One aspect per concept plus a SNOMED code on the concept | one of the five AIs | A concept has many aspects; codes retire. A separate, later crosswalk keeps history. |
| Tier A on links | v2 of this loop | Links are tagging (Tier B). Tier A stays on the content that carries the clinical or legal claim: card paragraphs, items and misconceptions. |
| Re-tags as new "cosmetic" question versions | v3 of this loop | Contract §4 keeps cosmetic for wording fixes. Append-only tag revisions on the same question version replace it. |
| Implied member links for every member bound in the old registry | v2–v3 of this loop | Over-broad (about 760–920 pairs) and blocked new rows. Members now get implied links only when the row asks for types, members or a differential, and a reviewer confirms. |
| Showing misconceptions on items by context matching alone | v1–v3 of this loop | Fail-open risk for special populations. On items, misconceptions now come only from the reviewed option map. |
| Context tags such as first-line or india-programme | linking skill v1 | They change with guidelines, not with the patient. They set the `guideline_dependent` flag instead. |
