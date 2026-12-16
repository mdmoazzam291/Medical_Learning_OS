# NMC foundation design, Stage 1 (final, draft for owner approval)

Status: proposed design, not approved. Design only: no schema, data, Admin, migration or deploy work follows from this file until the owner approves it and a separate schema pull request is opened.
Chosen version: v4 of the design loop (see `version-history.md`). Rows are cited by NMC code only. The private NMC Foundation Contract is cited by section number only (§n); its text is not copied here.

## 0. Answers to the open points

| Open point | Decision in this design |
|---|---|
| Traditional and integrated views | Both are read-time queries over one set of row links. A concept, its card, its items and its learner estimate exist once (§6). |
| Aspect list merged with card sections | Yes. The 11 aspects are the card's step keys, in card order. |
| A 4th kind for AETCOM | No stored kind at all. The `professional` aspect carries AETCOM; the old kind stays only on the frozen objectives. |
| Where the MCQ flag lives | On each row link: `mcq_testable` yes / no, defaulted by rule, reviewer may override. Row status is worked out from it. |
| Concept × aspect table or label only | Label only. Aspect is a closed value on links, question tags, relation items and misconceptions. No concept × aspect table. |
| Qualifiers | Context = closed tags or accepted concept IDs, only when the answer changes; a note of 10 words or fewer; flags (`guideline_dependent`, `nuance_lost`, `context_gap`). The claim layer is deferred. |
| Learner tracking per aspect or per concept | One pooled estimate per concept. Right and wrong answers per concept·aspect are derived observations that choose which aspect is studied next. |
| Option-level distractor mapping | Yes: an append-only option map (option → concept, aspect, misconception). The `distractor` role becomes a view of it. |
| NMC revision history | Append-only row supersession table with a change type; links are carried forward or redrafted by change type. |
| Concept split and merge history | Split: parent becomes an umbrella; re-tags are new tag revisions. Merge: redirect resolved at read time. Nothing is overwritten. |


## 1. Plain words
- Each NMC row is linked to the concepts it asks about. Each link names the aspect the row asks for: normal, cause, mechanism, features, tests, treatment, prevention, complications, skill, law or professional.
- A concept is stored once. A subject's syllabus = its rows and their links. The integrated view = one concept with every subject's links.
- The old prose objectives are kept read-only, as history and as answers to test the linker against.
- A learner has one estimate per concept. Right and wrong answers per aspect are shown as observations and decide which aspect is studied next.
- MCQs never prove a skill, a behaviour or an attitude. A row's status is worked out from its links, so a row that asks for a skill always shows that part as not assessed.

## 2. Entities and fields

**E1. NMC row** (source, never edited) [existing files]: reference ID, subject, printed code, official text, domain string, level string, topic.

**E2. Row supersession** (new, append-only): old reference, new reference (empty if withdrawn), change type (renumbered / wording / domain-or-level / split / merge / withdrawn), NMC document and date, recorded by.

**E3. Aspect vocabulary**: 11 values in card order, code constant + CHECK.

**E4. Row links**: two new append-only tables.
- `nmc_row_link_versions`: link ID (short hash of row reference, concept or proposed label, aspect and sorted context), revision, row reference, concept (empty only with flag new_concept_needed and a proposed label), aspect, basis (named / implied), mcq_testable (yes / no; default from the rules, reviewer may override), context (E5), note (≤10 words), confidence, flags, carried_from (previous link ID, when a row change carries a link forward), run (model, prompt version, or person).
- `nmc_row_link_events`: link revision, action (source_checked, owner_verified, expert_reviewed, needs_fix, rejected, retired, published), actor and actor kind (ai / owner / expert), batch, citation. Review status = the latest event. The database refuses an AI actor recording owner_verified, expert_reviewed or published (ADR-060).
- Learner views read only links whose latest event is `published`.
- Not stored: kind (dropped, see §3), depth, risk tier. No digest chain: the append-only trigger and the event log keep history.

**E5. Context**: a list of closed tags and/or accepted concept IDs. Tags (13, proposed; owner decides): pregnancy, lactation, neonatal, paediatric, adult, elderly, renal-impairment, hepatic-impairment, immunocompromised, emergency, primary-care, community-setting, hospital-setting. A concept ID covers any other qualifier that is an accepted concept (Diabetes mellitus, Alcohol intoxication). Context is used only when it changes the correct answer. Guidance qualifiers (first-line, programme rules) are not context: they set flag guideline_dependent. Two meanings, kept apart:
- **Link context = the situations the row covers.** A row that asks for two situations gets two links (hypertension; hypertension with diabetes), because context is part of the link ID.
- **Item context = what is true of the patient in the stem** (all of it). The tagger sets it from the stem; it is never copied from a link.
- A qualifier that changes the answer but is neither a tag nor a concept (an implanted device) stays in card text and, on an item, sets flag context_gap.

**E6. Legacy objectives** (frozen): registry @38's objective file pinned by sha256 in the owner's private store (it stays out of git), plus the 207 revisions in D1, read-only. The objective-to-link map is a one-off migration report: exact / partial / lossy / unmappable per objective.

**E7. Concept** (unchanged): ID, names, aliases, hierarchy, home system, concept type, origin (nmc / exam). Part-of is aspect-free. An **umbrella** is a concept whose concept type is umbrella (contract §9). The concept's `subjects` field becomes derived from published links.

**E8. Relation and learning layers: review store**: two new append-only tables on Appendix C's versions-and-events pattern, so that drafts move out of repo JSON into D1 (ADR-192 direction, contract §18).
- `layer_item_versions`: item ID (deterministic: `prereq:<A>:<B>`, `confusion:<A>:<B>` with A < B, `misconception:<id>`, `prompt:<id>`), revision, layer (prerequisite / confusion / misconception / recall-prompt), aspect scope (prerequisite: list of source-aspect → target-aspect pairs, empty = concept-wide; confusion: list of aspects; misconception and prompt: one aspect or none), context (E5), strength or kind where the layer has one, payload (the item's existing JSON), run.
- `layer_item_events`: same actions and the same AI refusal as E4's events.
- Subject ≠ object for edges; one item per pair, so the loop check and transitive reduction stay concept-level. The live `content_concept_prerequisite_drafts` table is the import source and is left unchanged. If the owner approves Appendix C (§20 decision 15), these are its versions and events tables.
- The publication register (`medical_relationship_versions`) carries aspect scope inside its existing assertion JSON; no new columns.

**E9. Question tags**: `catalog_question_concepts` gains aspect (required on primary and gateway), context (primary only) and tag_revision, and becomes append-only (UPDATE/DELETE-abort trigger). A re-tag is a new tag revision on the same question version, not a new question version, so §4's meaning of cosmetic stays as it is. Views read the latest tag revision and re-derive on replay (§13); reports pin the revision they used. The `gateway` role is added to the role CHECK in the same migration (the table is rebuilt while still empty). Recalled-PYQ tags (`content_recalled_question_concepts`) follow the same rules before any of them reach learners, so there is one tagging authority (§18).

**E10. Option map** (new, append-only): question version, tag revision, option key, concept (optional), aspect (optional), misconception (optional). Part of the tagging authority; the `distractor` role is a read-time view of it. Needed because the tag table's key (question version, concept, role) cannot hold two options on one concept.

**E11. Evidence**: unchanged ledger attempt. Nothing derived is stored. Non-MCQ evidence tables stay deferred.

**E12. SNOMED**: a crosswalk built later; the rule now is only that a retired code gets a new inactive crosswalk entry with its successor and the concept is untouched.

**Count**: 6 new tables (E2, E4 ×2, E8 ×2, E10), 1 rebuilt (E9, empty today), 1 later (SNOMED). No nullable columns on mutable tables.

## 3. Derived values (not stored)
- **kind**: not kept. Each of the three old kinds follows from aspect in every stress case, and item writing uses aspect. The old kind stays on the frozen objectives. A 4th kind for AETCOM is not needed: the professional aspect carries it.
- **depth**: from the row's level tokens, after normalising domain and level strings alike ("KS", "SK", "K S", "K,C" → separate tokens; "K/H" → KH; stray characters stripped). Knowledge links: KH, else K, else knows-how. Skill and professional links: P → does, SH → shows-how; if the row has no SH or P (a K-only row that rule 7 gave a skill link), "shows-how (inferred)" with flag domain_mismatch. Empty strings are listed in the batch report.
- **risk tier**: links are Tier B (tagging, §15): published only from batches that passed the Tier B plan with an expert as the checker. Tier A stays on what carries the clinical or legal claim: card paragraphs, items and misconceptions. A link's guideline_dependent flag passes down to them and subscribes the concept to Source Change Watch.
- **lens of an item**: contract §11's rule, unchanged.
- **row status**: §5.

## 4. Linking rules
1. Draft from official text; reconcile with old bindings after; never silently overwrite a reviewed binding.
2. Split by aspect, not by verb.
3. Link the most specific accepted concept the row names. A qualifier that is itself an accepted concept becomes the linked concept when the row is about it (anaemia in pregnancy), or context when it only changes the answer (hypertension with diabetes).
4. A named topic with no concept → a link with empty concept, proposed label, flag new_concept_needed, even when a broader concept exists (myocardial infarction is not linked as acute coronary syndrome). New concepts go through the staged-batch route (owner go-ahead). Shown as "not yet mapped" and counted as uncovered. If more than 10% of a batch's links need a new concept, the batch stops and the owner is asked.
5. A group named → a named link on the group. Members get implied links only when the row asks about the group's types, members or differential diagnosis, the member is an accepted child one level down, and a reviewer confirms the list in the batch. Implied links give members their NMC source and show as "related"; they never count toward progress.
6. "Differentiate A from B" → a link on each named concept on the compared aspect, note "compare with B", confusion-pair candidate.
7. Domain and verb check: an S token, or a perform / examine / demonstrate / counsel verb, or level SH or P → at least one skill link (performed clinical act, including writing a prescription or calculating a dose) or professional link (communication, attitude), mcq no. "Demonstrate knowledge or understanding of" is a knowledge verb, not a skill verb. An A or C token → a professional link. If the domain says K only but the verb or level says otherwise, add the link and flag domain_mismatch.
8. Skill rows get knowledge links (mcq yes) only for parts the row asks to know: recognise or identify, interpret, and decide (manage, refer); flag skill_split. A pure "record" or "perform" row gets none. A test performed is linked to the test's concept when it exists (dipstick → Urinalysis·skill).
9. AETCOM content: aspect professional, mcq no unless purely factual (then mcq yes).
10. Aspect boundaries (skill v1 table) plus: features includes pathological morphology and differential diagnosis; diagnostic criteria → tests; a programme's objectives, strategies and targets → prevention, its components → features; how a sign is produced → the sign's concept on mechanism; referral and disposition → treatment; choosing an imaging test or judging suitability for it → tests.
11. An old printed name links the current concept through its alias.
12. Rows with no old objective are drafted from text.
13. Seeding: all 25 legacy task values map to an aspect hint (procedural-skill, identification, drawing → skill; ethics-communication-safety → professional; etiology, risk-factor → cause; mechanism, pathway-tracing → mechanism; anatomical-reasoning → normal; investigation-selection, interpretation, quantitative-reasoning → tests; clinical-feature, classification, differential, diagnosis, localization, comparison, pattern-recognition → features; treatment-selection, drug-safety, emergency-priority → treatment; prevention-screening → prevention; complication → complications; recall → none). An `in-app-partial` objective yields a knowledge link (mcq yes) and a skill or professional link (mcq no). Hints seed drafts; the row text decides.

## 5. Learner side
- Atomic record unchanged; everything else derived when read (§13).
- Each attempt supports (right) or contradicts (wrong) the primary concept·aspect; the gateway probe after a miss separates recognition from the asked fact (§13).
- Derived observations from the option map: misconception endorsed; confused with concept B.
- One pooled estimate per concept (§22.2) from all attempts. Umbrellas take no new direct evidence: items are primary-tagged to a child, and an umbrella's estimate is the roll-up of its children (§5).
- **Aspect served when Study Now picks the concept** (§22.1 picks the concept): (1) an aspect with a confident error not yet re-tested; (2) the aspect of the most recent miss; (3) the earliest aspect in card order not answered correctly since the concept was last due. If the chosen aspect has no published item, the next aspect in this order is used.
- Calibration (§22.5) and transfer (§22.6) unchanged.
- **Row status, from the row's published links**:
  - every link mcq yes → "covered" when each linked concept has evidence; "retained now" refers to the concepts, and says so;
  - some links mcq no → the mcq-yes part shows "knowledge covered" only after at least one attempt on each of its concept·aspects; each mcq-no link shows "<skill / professional> not assessed";
  - no mcq-yes link → "not assessable by MCQ".
  Domain tokens only feed rule 7; they never decide status directly.
- Items may be primary-tagged on skill or professional aspects only through an mcq-yes (factual) link.

## 6. Views
- **Traditional (subject-wise, default)**: subject → rows in NMC order → each row's links → card opened at the link's aspect step, filtered to that subject's paragraphs. Progress = "X of Y concepts" (named links only; a named umbrella counts through its children), each concept once; row status shown per row.
- **Integrated**: the concept once, every step, "Appears in" = subjects with named links (row codes), then "related" subjects (implied links).
- **Card**: step keys = the 11 aspects (contract §11's 6 become 11). Paragraphs that apply only in a context carry that context and show under a labelled sub-heading ("In pregnancy"). For `explains` links the stored `section` must equal the primary tag's aspect (validator); `contrasts` and `prerequisite` keep their own sections.
- Nothing stored per view.

## 7. Relations and misconceptions
- Prerequisites, learn-together, confusion pairs: concept-level by default; aspect scope set only where the dependency is aspect-specific; set by review on named cases now, in bulk only after the value test.
- Within a concept: default aspect order; no edges.
- **Misconceptions, fail closed**:
  - On an item, feedback shows only misconceptions mapped to that item's options in the option map; they are reviewed with the item (Tier A).
  - On a card, a misconception shows only after its review event, and only under the context it applies to (empty context = everyone).
  - Before any misconception is reused on another item, its context must be a subset of the item's context. A misconception with empty context is not reused on an item whose context has a special-population tag (pregnancy, lactation, neonatal, paediatric, elderly, renal-impairment, hepatic-impairment, immunocompromised) unless its review named that tag. An item with context_gap reuses none.
  - Checked one by one: kinds management, test-interpretation, missed-red-flag, sequence-timing, guideline-sensitive; any on treatment, tests or prevention; any whose correction names a drug, dose or procedure; any that names a population (about 880). The rest: AI pre-check proposes context, then Tier B batch sampling.
- Part-of aspect-free. Presentations: draft links with role, plus aspect.

## 8. Change history
- **Row revised (E2)**: renumbered → new link versions on the new reference with carried_from; wording → links carried forward and the linker re-run on the new text, the difference sent to review; domain-or-level → carried forward and rule 7 re-run; split, merge, withdrawn → old links retired by event, new ones drafted and reviewed. Reports name the NMC version.
- **Concept split** (§5): the parent becomes an umbrella. Its past evidence stays in the ledger and in old reports; it takes no new direct evidence. Its row links stay on it (named); children get implied links only under rule 5. Items are re-tagged to children by new tag revisions; children start unknown with the weak prior; replay re-derives views from the latest tags, and reports pin their revision.
- **Concept merge** (§5): redirect; everything resolves through the redirect at read time. Links that become duplicates show once; both histories are kept, on purpose. An edge between the two merged concepts is retired by an event in E8; the loop check runs.
- **SNOMED code retired**: E12.
- **Exam-only concept** (§12): origin exam, no NMC link; aspects from question tags.

## 9. Migration (additive, reversible)
1. Create E2, E4, E8 and E10; rebuild `catalog_question_concepts` (empty) with aspect, context, tag_revision, gateway and the trigger; check its concept foreign key against the concept table actually used before the first tag. Rollback: drop the new tables and restore the old table definition; nothing with data changes.
2. Import prerequisite, confusion, misconception and recall-prompt drafts into E8 as revision 1 (status ai_draft); the repo JSON and the live prerequisite drafts stay as they are until the owner retires them.
3. Pilot: 50 rows (all 19 subjects), linked by the updated skill, double-blind checked; representability thresholds; nuance_lost share ≤20%.
4. Seed all 2,634 rows in batches of ≤60 rows (estimate 6,000–7,000 named links); review; publish.
5. Objectives stay frozen; the migration report maps each to links.
6. Prerequisite aspects in bulk: value test once about 30 tagged items exist.

## 10. Review load (estimate)
Owner: disagreements and low confidence, 1,000–1,600 links (8–13 h); Tier B owner pass on about 44 link batches (15–25 h); misconceptions about 880 one by one (5 h) plus sampled batches; implied links (1 h). About 29–44 owner hours.
Expert (PG resident or faculty) as Tier B checker: 50 links per batch × about 44 batches at about 20 s each ≈ 12 h, recalibrated after three batches (§15).

## 11. Deferred
Claim layer; non-MCQ evidence tables; PYQ yield per aspect; concept × aspect table; the SNOMED crosswalk; the presentation table.

## 12. Contract changes needed (for the ADR)
§3 and §5 (links, not objectives, are the source; umbrella evidence after a split); §8 (aspect scope on relation items; E8 review store); §10.1 and §10.2 (progress by named links, Appears in from links, `subjects` derived); §11 (11 step keys; option map in the tagging authority; context sub-headings; section validator); §13 (aspect selection; tag revisions; "wrong answer contradicts the primary concept·aspect" alongside the gateway probe); §14 (fields move to links; kind dropped; depth derived; mcq yes/no); §15 (links Tier B with expert checker; Tier A on content; context review); §18 (option map and recalled-PYQ tags under the one authority; layers in D1); Appendix C (E8 is its versions and events tables, scoped to relation and learning layers).

## 13. Known gaps (from the last review round, not yet fixed)
These were found by the round-5 reviewers after the loop's five-round limit. They are not patched into the design above, because a change made now would not be independently reviewed. Each has a recommended answer in `open-questions.md`.
1. **Row status counts evidence unevenly and ignores context.** Recommended rule: a link has evidence when an attempt exists on its concept·aspect (or an accepted child's, for a group link) whose item context includes the link's context; a row is covered when every mcq-yes link has evidence.
2. **Tag replay can show inherited mastery after a split** (contract §5). Recommended: each tag revision gets an effective-from time; an attempt is read with the tag revision in force when it was made, so a re-tag applies forward only.
3. **No concept carries concept type `umbrella` today**, so umbrella rules have no data yet. Recommended: the owner marks umbrella concepts during migration; group links roll up child evidence for row status and progress only, not for the learner estimate.
4. **Linker rules applied unevenly in a few traces** (PH4.7, FM13.15, OR2.11, PY5.4). Recommended: link the head concept first; one context link per situation the row names; drug facets fixed (mechanism and kinetics → mechanism, uses → treatment, adverse effects → complications); a closed flag list; these rows go into the pilot gold set.
5. **Review hours are probably under-costed.** One reviewer estimates 70–110 owner hours plus expert time once failed Tier B batches and Tier A misconception checks are counted. Recommended: time the first 3 batches and 20 Tier A items, then re-plan (§15); add a batches record so samples are auditable.
6. **Graph operations on aspect-scoped edges.** Transitive reduction and the scheduler's prerequisite spill-over are concept-level; merges can leave parallel edges. Recommended: reduce only along concept-wide chains; on merge, retire the weaker parallel edge by an event and re-run the loop check.
7. **Schema detail for the tag rebuild.** The primary key and the one-primary index must include `tag_revision`, and the existing generated-catalogue triggers must be kept. The item lens must come from the item's linked rows, since objectives are frozen.
8. **Some relations still have no D1 home** (part-of, presentation links, guideline flags). Recommended: add them as further `layer` values in E8, no new table.
