# MLOS Master Project Registry

Single source of truth for **what Medical Learning OS intends to build, how the parts fit, and what actually works today**.
Snapshot: **22 November 2026** (after ADR-157 and navigation PRs #531–#532). Production counts are exact `count(*)` reads from Supabase project `iyapppmeieqhflnzslao` on that date.

**Objective:** maximum durable, transferable medical mastery per unit of active learner time.

**Three views, kept separate on purpose** so a good design is never mistaken for a working product:

| View | Answers | Section |
|---|---|---|
| Execution Registry | What exists, what holds data, what is blocked | §1 |
| Architecture Registry | The canonical systems, their boundaries and dependencies | §2 |
| Vision Registry | Every idea, with a priority verdict | §3 |

Status words used everywhere:
- **Live** — built, deployed and receiving real use or data.
- **Built, idle** — deployed and tested, but no learner data flows through it yet.
- **Partial** — some of the defined scope exists in code.
- **Research** — built behind preregistered gates; not a learner feature.
- **Planned** — designed or decided, no code.
- **Not started** — no design, no code.

Rules inherited from existing decisions (do not reopen without a new ADR):
- One replayable evidence ledger feeds one learner-state authority (ADR-044, ADR-045). No feature keeps its own mastery database.
- The Digital Twin starts with observations, not mastery scores; inference activates only through preregistered evidence gates (ADR-030, ADR-049).
- Exams are versioned adapters over shared knowledge and learner state (ADR-032, ADR-034).
- AI providers execute bounded tasks; learning policy, scoring, access and publication stay outside the provider (ADR-056, ADR-057, ADR-060).
- NeuralVault separates canonical knowledge from learner annotations (ADR-028); NeuralVault is the single full-note reader (ADR-157).

---

## §0 The current bottleneck

**Nothing is published to learners.** `study_attempts` = 0, `study_sessions` = 0, `neural_canonical_note_versions` = 0, `exam_runs` = 0. 25,183 questions sit in private staging (`dataset_question_staging`), 304 matched to concepts.

Every intelligence system in §2.B consumes learner evidence. Until a first reviewed batch is published, they cannot be exercised, measured or improved. **Content Supply is therefore entry S0 and the top priority.**

---

## §1 Execution Registry

### 1.1 Learner-facing surfaces

| Surface | Page(s) | Status | Evidence |
|---|---|---|---|
| Home / Study Now card | `index.html`, `app.js` | Built, idle | Shows "Questions and notes are being prepared" (0 published) |
| Study (Medical QBank) | `medical.html` | Built, idle | Session flow, confidence in answer (ADR-157), grounded explanation |
| Library | `library.html` (11 tools) | Built, idle | Browse/discover; notes open in NeuralVault |
| NeuralVault | `vault.html` | Built, idle | 0 canonical notes, 0 annotations |
| Exams | `exam.html`, workspace sections | Built, idle | 1 rule set (`neet-pg:2026@1`), 0 runs |
| Learner workspace | `workspace.html` | Built, idle | Progress, revision, mistakes, Exam DNA, past runs, data export |
| NMC catalogue | `nmc-catalogue.html` | Partial | 399 topic groups, 2,634 references; admin + owner account only |
| Account / 2FA / Plans | `account.html`, `plans.html` | Live / Planned | Sign-in live; billing tables built, 0 offers |
| Retention checks | `retention.html` | Research | 0 participants |

### 1.2 Backend services (Supabase Edge Functions)

| Function | Status | Notes |
|---|---|---|
| study-api | Live | Practice, revision, Study Now, diagnostics, exams, vault, answer confidence |
| review-api | Live | Three review gates, rights, learner reports |
| owner-api | Live | Learners, flags, concepts, coverage, NMC preview |
| content-library-api | Live | Library snapshot, imports, relationships |
| retention-probe-api | Research | Kept separate for consent isolation |
| infrastructure-monitor | Live | Every 15 min; alert email via `alerts@medretica.com`; retry backoff (ADR-156) |
| 6 retired functions | Switched off | Return 410; listed in the dashboard only |

### 1.3 Data with real rows (22 of 87 tables)

| Area | Table | Rows |
|---|---|---|
| Concept graph | `content_concept_identity_names` | 2,447 |
| | `content_concept_draft_versions` / `content_concept_acceptances` | 1,551 / 1,543 |
| | `content_concept_identity_revisions` | 328 |
| | `content_concept_batch_acceptances` | 19 |
| Question pipeline | `dataset_question_staging` | 25,183 |
| | `dataset_question_concept_matches` | 304 |
| Review & rights | `source_rights_events` / `content_review_events` | 20 / 18 |
| | `content_reviewer_grants` | 3 |
| Monitoring | `owner_infrastructure_notification_delivery_events` | 11,279 (backed off since ADR-156) |
| Other | rule sets, flags (2), snapshots, request counters | small |

All learner tables (attempts, sessions, revision state, memory judgments, recommendations, bookmarks, annotations, exam runs) are **empty**.

---

## §2 Architecture Registry — the canonical systems

Fifteen systems. Every Vision entry (§3) maps into one of them or is a strategy workstream, not a system.

Columns: **Owns** = tables/functions it is the authority for. **Must not** = duplication it must avoid.

### A. Knowledge infrastructure

| ID | System | Status | Owns | Depends on | Must not |
|---|---|---|---|---|---|
| S0 | **Content Supply** (intake → review → publish) | Partial — pipeline built, 0 published | `content_intake_*`, `dataset_question_*`, `content_library_imports`, publish functions | S2, S3 | Publish without review gates or rights evidence |
| S1 | **Medical Knowledge Graph** (concepts, relationships, competencies, prerequisites, misconceptions) | Partial — identities live; prerequisites (1,600), misconceptions (244), confused pairs (170) are AI drafts not wired | `content_concept_*`, `medical_relationship_*`, NMC data layers | S3 | Create per-subject copies of a concept; build a second "competency graph" |
| S2 | **Content Quality & Governance** (medical, references, rights gates; provenance; source watch) | Live — gates, rights, Source Change Watch | `content_review_*`, `source_rights_events`, `owner_medical_source_observations` | — | Let AI approve or publish (ADR-060) |
| S3 | **NeuralVault** (canonical notes + personal layer) | Built, idle | `neural_*` | S0, S2 | Keep its own mastery or a second note reader (ADR-157) |

### B. Learning intelligence

| ID | System | Status | Owns | Depends on | Must not |
|---|---|---|---|---|---|
| S4 | **Learning Event Ledger** | Live (contract v2) | `study_learning_event_stream_v2`, append-only evidence tables | — | Be bypassed by any feature (ADR-044) |
| S5 | **Preparation Digital Twin** — includes the Memory component (forgetting, Memory Debt) | Built, idle — observations only; bootstrap scheduler live; FSRS shadow (ADR-024) | `study_revision_state`, `study_memory_judgments`, readiness functions | S4 | Show mastery scores before evidence gates pass (ADR-049) |
| S6 | **Mistake Intelligence** | Partial — mistake fingerprints by concept (ADR-031); misconception detection not wired | `study_mistake_evidence` | S4, S1 | Assert causes without evidence |
| S7 | **Study Now Engine** — includes study efficiency and outcome-based rewards | Built, idle (ADR-021, ADR-022) | `study_recommendation_*`, `study_schedule_decision_events` | S5, S6 | Optimise time-on-app, streaks or question volume |
| S8 | **Adaptive Teaching** | Partial — deterministic grounded explanation ≤120 words + quick recall (ADR-057, ADR-058) | post-answer teaching | S1, S3, S10 | Let a provider decide policy |
| S9 | **Transfer & Retention Validation** | Research — pairs + probes, 0 participants (ADR-070, ADR-076, ADR-080–083) | `study_retention_probe_*`, `study_transfer_pair_validations` | S4 | Run without consent or claim causality |

### C. Assessment and exams

| ID | System | Status | Owns | Depends on | Must not |
|---|---|---|---|---|---|
| S10 | **Question Intelligence / QBank** | Partial — versioned questions, key trust; no psychometrics | `content_library_question_metadata`, `question_key_verification_events` | S0, S1 | Be a flat MCQ list without concept and competency links |
| S11 | **Exam DNA / PYQ evidence** | Built, idle — 0 evidence rows (ADR-033, ADR-035) | `historical_exam_item_events`, `question_exam_evidence_events`, `exam_occurrences` | S10 | Predict before describing |
| S12 | **Exam Runtime + Adapters** (NEET-PG now; INI-CET, FMGE … as configs) — includes GT Autopsy and readiness | Built, idle — 1 rule set (ADR-032, ADR-036, ADR-054) | `exam_rule_sets`, `exam_runs`, `exam_run_*` | S10, S5 | Fork a learning platform per exam |

### D. Platform

| ID | System | Status | Owns | Depends on | Must not |
|---|---|---|---|---|---|
| S13 | **AI Layer** (provider-independent, evaluated) | Partial — provider evaluation and gates; deterministic teaching first (ADR-056–062) | teaching provider evaluation | S2 | Become authority for scoring, memory, access or publication |
| S14 | **Platform & Operations** (auth, privacy, admin console, monitoring, billing, admin plugin) | Live / billing Planned | `owner_*`, `consumer_billing_*`, `learner_privacy_*` | — | Duplicate content authority in the admin plugin (ADR-086) |

**How they connect:**
S0 publishes reviewed content into S1/S3/S10 → learners act → S4 records evidence → S5 and S6 derive state → S7 chooses the next block → S8 teaches, S10/S12 assess → new evidence returns to S4. S9 tests whether any of this produces durable, transferable learning.

---

## §3 Vision Registry — every proposed project, with a verdict

Verdicts: **Build now** · **Foundation** (needed before scale) · **Later** · **Experimental** · **Merge** (into a §2 system) · **Defer** (needs real learners first) · **Reject**.

| # | Entry | Maps to | Verdict | Why |
|---|---|---|---|---|
| 0 | Content Supply (first published batch) | S0 | **Build now** | Unblocks every other system |
| 1 | Medical Knowledge Graph | S1 | Foundation | Identities exist; wire prerequisites and misconceptions to published questions |
| 2 | Preparation Digital Twin | S5 | Foundation | Built; needs evidence |
| 3 | Memory Engine | S5 | **Merge** | Forgetting is a state of the twin, not a separate engine |
| 4 | Mistake Intelligence | S6 | Build now (after S0) | Fingerprints exist; connect the 244 misconceptions and 170 confused pairs |
| 5 | Study Now Engine | S7 | Foundation | Built |
| 6 | Adaptive Teaching Engine | S8 | Later | Deterministic version exists; extend once mistakes are observed |
| 7 | Transfer & True Mastery | S9 | Experimental | Research platform built; needs participants |
| 8 | Clinical Reasoning Engine | S8 + S12 | Later | Not started; needs cases and published content |
| 9 | Question Intelligence / QBank | S10 | Foundation | Pipeline built |
| 10 | PYQ / Exam DNA | S11 | Build now (with S0) | 19-subject PYQ packages decided 21 Nov; load as evidence objects (ADR-068) |
| 11 | NeuralVault | S3 | Foundation | Built |
| 12 | Content Quality Framework | S2 | Foundation | Live |
| 13 | Multimodal Medicine Engine | S10 + media | Later | Media tables built, 0 assets |
| 14 | Medical Image Intelligence | S10 (media) | **Merge** | Capability of multimodal, not a backend |
| 15 | Explanation & Teaching Content | S3 + S8 | **Merge** | Canonical notes + grounded explanation already cover it |
| 16 | Clinical Case Library | S10 + S1 | Later | Library "Clinical Cases" view exists; needs content |
| 17 | Learning Resource Integration | S1 + S2 | Later | References tie to concepts via provenance |
| 18 | Exam Simulation Architecture | S12 | Foundation | Built |
| 19 | NEET-PG Adapter | S12 | Foundation | Rule set live |
| 20 | INI-CET Adapter | S12 | Later | One new rule set when content exists |
| 21 | Multi-Exam Strategy | S12 | Defer | Same adapters; after India works |
| 22 | Grand Test Intelligence | S12 + S5 | **Merge** | GT Autopsy v1 exists (ADR-054) |
| 23 | Exam Readiness Assessment | S5 + S12 | **Merge** | Derived view, not a learner model |
| 24 | Competency-Based Assessment | S1 + S10 | Later | Needs competency links on questions |
| 25 | AI Architecture | S13 | Foundation | Partial |
| 26 | Universal Learning Event Ledger | S4 | Foundation | Live |
| 27 | Learner State Infrastructure | S5 | **Merge** | Same as the twin |
| 28 | Data Moat Strategy | S4 + S9 | Strategy | Starts the day learners answer published questions |
| 29 | Analytics That Act | S7 + workspace | **Merge** | Study Now and workspace already act on evidence |
| 30 | Future Capability Kernel | S14 | Foundation | Versioned contracts, portability baseline exist |
| 31 | Database & Backend Architecture | S14 | Foundation | Live; staging is 26 migrations behind |
| 32 | Offline / Local-First | S14 | Later | Device-only resume and drafts exist |
| 33 | Privacy & Security | S14 | Foundation | Live (2FA, erasure, audit) |
| 34 | MLOS Admin Plugin | S14 | Later | Authenticated command surface (ADR-086) |
| 35 | UX / Interface Design | surfaces | Foundation | Ongoing (ADR-153–155, #531–#532) |
| 36 | Personalization Across Life Stages | S5 + goals | Later | Preparation goals exist |
| 37 | Community Learning | — | Defer | Needs learners |
| 38 | Gamification for Learning | S7 | **Merge** | Reward proven retention inside Study Now feedback |
| 39 | Accessibility & Multimodal Interaction | surfaces | Foundation | Axe checks in CI |
| 40 | Study Efficiency System | S7 | **Merge** | Is Study Now's objective |
| 41 | Business Model Strategy | S14 billing | Strategy | Tables built, no offers |
| 42 | Marketplace Platform | — | Defer | Rights and review load too high pre-scale |
| 43 | Institutional Version | — | Defer | After learner product works |
| 44 | Research & Validation Platform | S9 | **Merge** | Shared capability, already built |
| 45 | Medical Education Research Network | S9 | Defer | Needs data |
| 46 | Ecosystem & API Platform | S14 | Defer | Contracts first |
| 47 | Global Expansion | S12 | Defer | Adapters after India |
| 48–55 | Strategy, gaps, failure modes, moat, future-proofing, 10×, experimentation, governance | — | **Strategy workstreams** | Govern decisions; not software |
| A1 | Medical Evidence Intelligence | S2 | **Merge** | Same as Source Change Watch (live) |
| A2 | Clinical Competency Graph | S1 | **Merge** | A layer of the one graph |
| A3 | Learning Intervention Experimentation | S9 | **Merge** | Study experiments + probes already built |
| A4 | Knowledge Update Surveillance | S2 | **Merge** | Duplicate of A1 |
| A5 | Question Psychometrics | S10 | Build after S0 | Difficulty, discrimination, quality — nothing does this today |
| A6 | Learner Safety & Wellbeing | S7 | Later | Guardrail inside Study Now |
| A7 | AI Evaluation & Reliability | S13 | Foundation | Provider evaluation exists (ADR-059–062) |
| A8 | Credential & Portfolio | — | Defer | Career stage |
| A9 | Clinical Simulation / OSCE | — | Defer | Needs cases and reasoning engine |
| A10 | Interoperability (FHIR etc.) | S14 | Defer | Institutional stage |

**Count after reconciliation:** 15 systems; 14 entries merged into them; 8 strategy workstreams; 11 deferred.

---

## §4 Priority order (dependency-aware)

1. **S0 — publish a first reviewed batch** (QBank Series 1 subset) after rehearsing on an up-to-date staging database.
2. **S11 — load PYQ packages** as evidence objects in the same pass.
3. **S1 → S6 — connect misconceptions, confused pairs and prerequisites** to published questions so mistakes can be explained.
4. **A5 — question psychometrics** once attempts exist.
5. **S9 — open retention research** to opted-in learners once there is enough evidence to compare.
6. Everything else stays at its verdict until §1 shows real data.

**Kill criterion (from the registry's governing principle):** if a simple QBank + mistake review + revision measurably beats added engines on durable retention, simplify.

---

## §5 Keeping this registry true

- Update §1 from production and the repo whenever a release lands (counts, statuses).
- A new entry needs: ID, system it maps to, verdict, and the evidence for its status.
- Changing a §2 boundary needs an ADR.
- Companion visual map: `claude/connected-map.html` in the Claude project, and the Drive folder "Medical Learning OS - Project Map".
