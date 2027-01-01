# Stress-case trace: final design (v4)

The 51 frozen stress cases, how the final design handles each, the author's verdict, and the verdict of the two blind round-5 reviewers (union of their disputes). Rows are cited by NMC code only; the stress suite itself and the trace with row wording are kept privately. "pass" in the last column means neither reviewer disputed it.

| Case | How the design handles it | Author | Round-5 reviewers |
|---|---|---|---|
| A1 PA26.5 | Rheumatic fever ·cause ·mechanism ·features (incl. morphology) ·tests (criteria) ·complications, named; Tier B | pass | pass |
| A2 MI 3.1 | Same concept, microbiology paragraphs; one card, one estimate | pass | pass |
| A3 GM3.2 | Pneumonia·cause, one link per setting the row covers (community-setting; hospital-setting; immunocompromised), context in the link ID; items carry the stem patient's context, set by the tagger | pass | partial (setting tag mixes where caught and where treated) |
| A4 GM 11.23 | DKA ·cause ·mechanism ·features ·tests ·treatment; guideline_dependent passes Tier A to card and items | pass | pass |
| A5 PE30.4 | DKA·features (recognise, mcq yes) + Urinalysis·skill (dipstick, mcq no, depth does) + Urinalysis·tests (interpret, mcq yes) + DKA·treatment (decide to refer, rule 8, mcq yes); status: knowledge covered after attempts, skill not assessed | pass | pass |
| A6 PY5.14 | A record-only row: Blood pressure·skill, Arterial pulse·skill only | pass | partial (subject progress counts a skill-only concept) |
| A7 GM 1.16 | Electrocardiogram·skill (mcq no) + ·tests (mcq yes) | pass | pass |
| A8 PE24.22 | Breaking bad news·professional, mcq no; status "not assessable by MCQ" | pass | pass |
| A9 AN 82.1 | Respectful handling of human remains·professional, mcq no; "not assessable by MCQ" | pass | pass |
| A10 MI 1.9 | Patient confidentiality·professional (+ ·law if named) | pass | pass |
| A11 DR3.3 | Psoriasis·treatment (K, mcq yes); Psoriasis·skill (S: treatment plan in practice, mcq no); ·professional (A,C); distinct aspects, no ID clash | pass | pass |
| A12 PH4.7 | Antihypertensive drugs ·mechanism ·complications; ·treatment twice: no context and context Diabetes mellitus (separate link IDs); Hypertensive emergencies·treatment; Hypertensive disorders of pregnancy·treatment; urgency → new_concept_needed | pass | partial (two links break rule 4; head concept Hypertension missing) |
| A13 PH10.9 | Prescribing in special populations·treatment, one link per population the row lists (paediatric, elderly, pregnancy, lactation, renal-impairment, hepatic-impairment) + ·skill (dose calculation, mcq no); items take the stem's context; doses Tier A on card and items | pass | partial (status is context-blind) |
| A14 OG12.2 | Anaemia in pregnancy (named concept) | pass | pass |
| A15 OG10.1 | APH named; row asks to classify → Placenta praevia and Abruptio placentae implied (accepted children one level down, reviewer confirms); related only, not counted | pass | partial (implied members never count) |
| A16 FM13.15 | Pesticide poisoning (group) named; Organophosphate and Aluminium phosphide poisoning named; carbamates, organochlorines, pyrethroids, paraquat, zinc phosphide → new_concept_needed; this row alone can trip the 10% batch stop, which asks the owner | pass | partial (head concept Poisoning·treatment missing) |
| A17 FM10.19 | Informed consent·law; context paediatric, emergency, concepts Mental disorders and Alcohol intoxication | pass | pass |
| A18 CM3.6 | Vector-borne diseases ·cause ·prevention + National Vector Borne Disease Control Programme ·prevention ·features | pass | pass |
| A19 PE31.4 | Old programme name → NTEP via alias; ·prevention ·features; guideline_dependent | pass | pass |
| A20 SU28.1 | Hernia (umbrella) named ·mechanism ·features ·tests ·treatment; the row does not ask types, so no implied member links; covered through children's evidence by roll-up; members reach Surgery through their own rows | pass | disputed (no concept has umbrella type yet) |
| A21 SU28.2 | Hernia·skill (examination, mcq no) + Hernia·features (the row asks to identify types, mcq yes); items primary-tagged to the child that is the answer, Hernia secondary; umbrella takes no direct evidence | pass | partial (identifying types should imply members) |
| A22 EN1.2 | ·mechanism on each named disease incl. Nasal polyps | pass | pass |
| A23 OP7.2 | POAG aspects | pass | pass |
| A24 OR2.11 | Femoral shaft fracture aspects; fat embolism → new_concept_needed; depth from a mixed K/KH level = knows-how | pass | partial (age groups get no context) |
| A25 RD2.1 | Domain K,C level SH: Imaging safety·skill (screening history, mcq no) + ·professional (C) + ·tests (judging suitability, mcq yes) + Radiation protection·prevention; allergy, renal function, pregnancy and implants are card content; an item with an implant in the stem sets context_gap and reuses no misconception | pass | partial (pregnancy and renal function should be context links) |
| A26 PS 5.1 | Depression·skill (assessment, mcq no) + ·treatment (manage) with context primary-care | pass | pass |
| A27 PS9.2 | The row's verb asks for knowledge, so it is a knowledge verb (rule 7): Sexual orientation and gender identity ·law ·professional (factual, mcq yes, depth knows from level K); status covered from MCQs | pass | partial (professional link mcq yes against the default) |
| A28 AS1.1 | Anaesthesiology·professional, factual, mcq yes, aspect_misfit | pass | partial (flag not defined in the closed list) |
| A29 BC14.19 | Laboratory test interpretation·tests + each named condition with a concept ·tests (Diabetes mellitus, Gout, Nephrotic syndrome …); myocardial infarction → new_concept_needed (not mapped to ACS, rule 4) | pass | pass |
| A30 BC2.2 | Enzyme kinetics·normal | pass | pass |
| A31 AN10.3 | Brachial plexus ·normal ·skill | pass | pass |
| A32 PY5.4 | Cardiac cycle·normal + Heart murmurs·mechanism | pass | partial (heart sound generation has no concept; omitted) |
| A33 PA14.1 | Iron metabolism·normal; Microcytic anaemia ·cause ·tests ·features (differential); differential asked → accepted children (IDA, Thalassaemia) implied on features, reviewer confirms. Parent drafts live in D1 and were not checked | pass | partial (status needs evidence on children; hierarchy unverified) |
| D1 | All 25 task values mapped; in-app-partial split | pass | partial (two seeding hints conflict with rules) |
| D2 | Domain and level strings both normalised (KS, SK, "K S", "K,C"); skill links from K-only rows get "shows-how (inferred)" + domain_mismatch; status from links, so every row has one | pass | pass |
| R1 | Prerequisite item per pair with a list of source→target aspect pairs; each narrowing is a new revision in E8 (history kept) | pass | partial (scheduler still uses concept-level prerequisites) |
| R2 | Default aspect order inside Pneumonia (cause before treatment); no edge | pass | pass |
| R3 | confusion:IDA:Thalassaemia item in E8 with aspect scope tests; ACD → new_concept_needed, pending pair in the staged batch | pass | pass |
| R4 | DKA misconception with context paediatric, checked one by one; on items only via the option map; reused only on items whose context includes paediatric | pass | pass |
| R5 | Part-of aspect-free | pass | pass |
| R6 | Presentation links with role + aspect; build deferred | pass | partial (presentation links have no D1 home) |
| L1 | Contradicts IDA·tests; misconception endorsed; confident error → correction + re-test; Red cell indices checked; gateway probe if vignette | pass | partial (ACD is not a concept, so confused-with cannot fire) |
| L2 | Miss lowers pooled DKA estimate; on return, mechanism served (latest miss) | pass | partial (pooled estimate can hide the mechanism gap) |
| L3 | Status from links: PE24.22 has no mcq-yes link → "not assessable by MCQ"; GM 1.16 → "knowledge covered" after attempts on ECG·tests, "skill not assessed" | pass | pass |
| X1 | Renumber → new link versions with carried_from; wording → carried forward, linker re-run, difference reviewed; domain/level → rule 7 re-run; others retired and redrafted | pass | pass |
| X2 | ACS becomes umbrella: past evidence stays in ledger and old reports, no new direct evidence; row links stay on ACS; items re-tagged by tag revisions (same question version); children unknown with weak prior; replay uses latest tags, reports pin revision | pass | partial (latest-tag replay shows inherited mastery) |
| X3 | Redirect at read time; duplicate links shown once, both histories kept; internal edge retired by an E8 event; loop check | pass | partial (merge leaves parallel edges) |
| X4 | Exam concept; aspects from tags | pass | pass |
| X5 | New inactive crosswalk entry with successor; concept untouched (rule only; crosswalk built later) | pass | pass |
| V1 | Subject view by rows; X of Y concepts; card at aspect step | pass | pass |
| V2 | IDA named in PE13.1, PE26.2, GM9.7; Pathology shows as related through PA14.1's implied link (if IDA is an accepted child of Microcytic anaemia) | pass | partial (depends on unverified hierarchy) |

Author: 51 pass. Round-5 reviewers: 36 pass / 15 partial (reviewer A) and 40 pass / 11 partial (reviewer B); the column shows the union, so it lists more partials than either reviewer alone. No case was judged a fail or a critical failure.
