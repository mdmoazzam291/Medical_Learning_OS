# NMC foundation design: 5-minute summary

**The decision.** Each NMC row is linked straight to the concepts it asks about, and each link says which part of the concept the row asks for (its aspect: normal, cause, mechanism, features, tests, treatment, prevention, complications, skill, law or professional). These links replace the old prose objectives as the main join. The objectives are kept read-only.

**Why.** An objective sentence often mixes several concepts and parts, so it cannot show what a row really asks, and it cannot say honestly whether MCQs can test it. A link can.

**How it behaves.**
- A concept is stored once. The subject-wise view lists a subject's rows and opens the concept card at the right aspect. The integrated view shows the concept once, with every subject where it appears.
- The aspects are the card's sections.
- Each link says whether MCQs can test it. A row that asks for a skill or a behaviour never shows complete from MCQs: that part shows as not assessed.
- Pregnancy, children, kidney disease and similar qualifiers are recorded only when they change the right answer.
- A learner has one score per concept. Wrong answers per aspect decide what is studied next.
- Each wrong option can point to the concept, aspect and misconception it tests.
- NMC changes, concept splits and merges keep full history; nothing is overwritten.

**How it was decided.** Five review rounds by two fresh blind reviewers each, against 51 stress cases from all 19 subjects. Scores out of 27: 14.5, 17.5, 17.5, 17, 17.5. The final version ties the earlier best on score but passes more cases. No critical failures in the last round.

**What is left.** Eight known gaps with recommended fixes (row status rule, re-tag history, umbrella concepts, review hours). See `open-questions.md`.

**What happens next.** Nothing is built until you approve. Then: a schema pull request, a 50-row pilot, and data conversion in batches.
