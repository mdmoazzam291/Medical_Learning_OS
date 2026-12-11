# Recalled questions in the learner screens, with edit and release (PR A + PR B)

Owner go-ahead 2026-12-11 16:56 IST ("Go A+B with additions"). Design only; builds on ADR-147 (admin_preview audience),
ADR-151 (admin-preview concepts hidden from learners), ADR-198 (PYQs are Recalled; no provenance or rights) and ADR-199
(Admin-only pilot tables). Status: not started in code. Checked against `main` `e76c3d6`.

## Goal
Content lands first in the normal learner screens of the Admin account (mdmoazzam291@gmail.com) as `admin_preview`.
The owner edits it in place and releases one item ("Release now") or many (Release tray) to all learners.

## Findings that shape the build (verified in code, 2026-12-11)
- `catalog_questions.status` already allows `admin_preview`; Library/Question bank show them only to the Admin; Study Now,
  lists and revision stay published-only (ADR-147). `catalog_questions` is versioned (`question_id@version`, `supersedes`).
- The existing publish path (`src/domain/library-publish.js`, a Postgres-parity port) requires sources, rights decisions,
  reviewer grants and a PYQ `evidence` field, and refuses media. It conflicts with ADR-198 and is parity-tested.
  Decision: do **not** route recalled questions through it. Add a separate, small release path instead.
- `catalog_question_concepts.concept_id` references `catalog_concepts` (the learner catalogue), not the private identities.
  Recalled links point at identities, so each linked identity needs a `catalog_concepts` row released as admin-preview.
  Check `adminPreviewOnlyConceptIds` (src/domain/content-library.js) for how a concept is kept admin-only.
- Answer confidence capture exists behind the feature flag `answer_confidence_capture` (study-d1-api `/answer-confidence`).
  Learner reports exist (content-d1-api). Media tables exist (`content_media_assets`, `content_question_media_links`);
  `deps.signMedia` is unwired.

## PR A — learner preview
1. Release path `POST /owner-api/nmc-preview/recalled-questions/promote` (Admin): reads eligible rows of
   `content_recalled_question_drafts`, writes `catalog_questions` version 1 with status `admin_preview`,
   `provenance = {kind:'recalled_pyq', recalledIn, keyStatus:'recalled_unverified'}`, no sources; writes concept rows
   (admin-preview) and `catalog_question_concepts`; bumps the catalogue generation. Idempotent per question id.
2. Teaching fields table (migration): `catalog_question_teaching (question_version_id PK, key_point, why_correct,
   distractors JSON, task_type, method)`. Served with the question after an answer; never shows method wording.
3. Learner answer screen: recall label, confidence before answering (turn the flag on for the Admin), key point,
   why the chosen option is wrong, other options, explanation, Tests / Builds on.
4. Attempts saved as versioned events with confidence (existing attempt tables; confirm the confidence join).
5. "Sure but wrong" shown as "Worth reviewing"; concept-level retest after 2–3 days (simple rule; prefers a different
   question on the same concept).
6. "Report a problem" on each question → existing learner reports → Admin list.
7. Images: R2 bucket path, `content_media_assets` rows, `content_question_media_links` (prompt/explanation),
   wire `deps.signMedia`. Upload tool for the 63 pilot images (private, never in the repo).
8. Retire the ADR-199 practice panel once A is verified on the owner's devices (keep the upload).

## PR B — edit and release
1. Edit sheet on learner screens (Admin only): stem, options, key, explanation, key point, why-wrong, task type, tags,
   concept links. Saves a new `catalog_questions` version (`supersedes`) as `admin_preview`; same validator as upload.
2. Required one-line reason; stored in an append-only edit log with the owner as actor ("owner edited").
3. Release tray: pending drafts with old/new diff and impact ("N attempts will be re-marked"); Release, Release all
   (typed confirmation), Discard. "Release now" and "Save and release now" per item with a one-tap sheet.
4. Undo for 10 minutes after release (restores the previous version as current); full version history kept.
5. Key change: past attempts stay tied to their version and are re-marked; learner summaries rebuilt.
6. "Hide from learners": instant, undoable (status `retired` for the current version, or a hidden flag).
7. "View as learner" toggle; "I've checked this" mark recorded by the owner (never by AI).
8. Not instant-releasable: disputed/incomplete questions, concept identity changes (stricter confirmation).
PR C (later): the same edit/release pattern for concepts, notes, prerequisite and parent links.

## Open checks — resolved 2026-12-11 (ADR-200)
- Concepts: `catalog_concepts` has no audience flag. A concept is Admin-only when every question linking it is
  `admin_preview` (`adminPreviewOnlyConceptIds`, ADR-151). Promote adds a row per missing identity from its accepted
  document (label, aliases, subjects).
- Sources: yes — `validateCatalog` (run on every catalogue read, admin_preview checked as retired) required a source,
  approved reviews and PYQ exam/year. ADR-200 adds a narrow recalled exemption that can never reach `published`;
  exam/year come from the document's first `recalledIn` entry.
- Confidence: stored per attempt by `recordAnswerConfidence` when `answer_confidence_capture` is on (step 4 needs only the flag for the Admin). Re-marking: open, PR B.

PR A steps 1, 3 and 5 (Worth reviewing) built, with the Recalled label before answering. Step 6 (Report a problem) built. Concept retest awaits an owner decision. Step 7 (images, ADR-201) built on `feat/recalled-question-images`, stacked on #592. PR B items 1–4 and 7 built (ADR-202–204, branch `feat/recalled-edit-release`). Next: concept retest B (ADR-205), editing released questions, step 8.
