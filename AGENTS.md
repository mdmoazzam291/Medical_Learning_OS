# Project instructions

## Scope
Work only in Medical_Learning_OS. Do not access, copy, merge, or modify the separate NEETPG2027 project without explicit user authorization. NEET-PG is an exam adapter in this product.

## Owner authority (current; supersedes the 7 November 2026 autonomy instruction)

Agents may draft, analyse, test and open pull requests on feature branches without asking. The following need the owner's explicit go-ahead for each change (owner rules of 2026-11-24 and 2026-12-05; ADR-192):
- merging to `main` (every push to `main` deploys production through Cloudflare Workers Builds), except a low-risk pull request under the rule below (ADR-224); agents never push to `main` directly;
- D1 migrations, production data writes, concept-identity changes (create, split, merge, retire, rename) and learner publication;
- deploys, GitHub or Cloudflare settings changes, and deleting branches, data or backups.

### Low-risk merge rule (owner, 13 December 2026; ADR-224)
A pull request that changes only `web/*.css`, `docs/**`, or tests and browser checks that check the CSS or docs change in the same pull request, may be merged by an agent after all three of:
1. CI passes: `check`, `browser` and Workers Builds. A job that CI skips for the change under its own path rules (ADR-192: docs-only changes skip `check` and `browser`) counts as not failing; a failed or cancelled job blocks.
2. A Claude session other than the one that wrote the pull request posts a review comment on it that names the reviewing session and ends "Reviewed: OK to merge". An author never reviews its own pull request.
3. The owner's standing approval for that brief. A brief that says never to merge, or to merge only on the owner's go-ahead, gives none.

Everything else still needs the owner's explicit go-ahead naming the pull request: JavaScript, HTML, `sw.js`, `_headers`, CI workflows, `src/server`, `cloudflare/`, migrations, `data/`, content, sign-in and anything that deploys data. A pull request that mixes a low-risk file with any other file is not low-risk. A pull request that only changes or removes tests or browser checks is not low-risk.

These docs changes are not low-risk either and need the owner's go-ahead naming the pull request: adding or changing an ADR in `docs/DECISIONS.md` (adding an "Amended by" pointer for an ADR the owner already merged is fine), changing the owner standing instructions in `docs/AI_HANDOFF.md`, and changing `docs/CONTENT_LIBRARY_CONTRACT.md`, `docs/AI_CONTINUITY.md`, `docs/PRODUCT_PRINCIPLES.md` or anything in `docs/workflows/`. Status entries, handoff task notes, briefs and guides stay low-risk.

AI never approves: an agent never records owner verification, expert review, attestation or publication, and never describes generated material as clinically or faculty reviewed. NMC foundation layers remain AI drafts until reviewed under the owner's review rules.

## Repository privacy and the free plan (ADR-192)
- The repository is meant to be private on GitHub Free. Do not add proprietary foundation data (draft layers, prompts, private contract or registry text) to the repository; it belongs in D1, R2 or the owner's private project. Code may cite the owner's private "NMC Foundation Contract" by name without copying its text.
- The NMC foundation drafts (objective registry, Admin preview, AI-draft layers and their per-subject sources) live in the private R2 bucket `mlos-foundation-data`, pinned by `ops/private-data/nmc-foundation-manifest.json`, with a local copy in the gitignored `private-data/` (`npm run foundation-data:pull`). Edit them there, re-pin with `node scripts/foundation-data.js manifest`, upload with `npm run foundation-data:push`, and commit only the manifest. `npm run check` and the `private-data-guard` CI job fail if a draft is committed (ADR-241).
- Free private repositories have no branch rulesets and no hosted secret scanning. `npm run check` runs the credential-pattern check (`scripts/check-secrets.js`); CI's `main-audit` job flags any commit that reaches `main` without a pull request.
- Actions minutes are limited (2,000 a month; macOS counts 10x). Batch related small changes into one pull request, keep docs-only changes docs-only, and do not add scheduled or macOS jobs without the owner's go-ahead. Merge after Workers Builds and `check` pass, plus `browser` when it runs; macOS `webkit` runs monthly and on manual runs.

## Automatic checkpoints and resume
The owner authorizes routine checkpoint commits/pushes of this task's non-sensitive engineering work to its feature branch without asking again or requiring a pasted handoff prompt. This does not authorize production publication, clinical ingestion, destructive changes or unrelated files.
- At task start, read docs/AI_HANDOFF.md and verify remote main, task branch/head and open PRs. Resume recorded work rather than restarting it; honor active ownership.
- After each meaningful implementation milestone, before a lengthy external wait, before a planned pause/context compaction/provider switch, and before the final response, update the handoff and persist changed work. Do not create empty checkpoints for read-only exchanges.
- Record objective, owner, branch/base, actual code commit, relevant PR, completed/unfinished work, verification/failures, blockers and exact next action. Include a checked-at time. A handoff-only commit may follow the referenced code commit; do not invent a self-referential final hash.
- Review the diff and explicitly stage only this task's engineering files and handoff. Exclude credentials, local environments, patient data, unapproved source material and unrelated user changes. Use a focused WIP checkpoint when incomplete; retain failed/unrun test states rather than claiming completion.
- Push to the owned feature branch using available authorized GitHub tools or git. Verify the remote head or PR before saying work is saved. Update STATUS.md for material milestones; DECISIONS.md only for material decisions. Do not auto-merge WIP or force-push another writer's work.
- If a push fails or write access is unavailable, keep local work, report the exact unsaved scope and blocker, and leave a resumable checkpoint when an authorized route exists. Never imply that another AI can access an unpublished local copy.
- Incoming agents reread current repository instructions and the handoff without asking the owner to paste them. One active writer per task; stop outgoing remote jobs before transferring ownership.
This is an agent-followed standing instruction, not a background watcher or crash-safe autosave hook. Unexpected termination may prevent a final checkpoint; checkpoints at milestones limit the lost-work window. Plain chats without repository context cannot load these instructions automatically.

## Start each task
For any uploaded questions, PYQs, platform Qbanks, notes, books or concepts, read `docs/CONTENT_LIBRARY_CONTRACT.md` first. Preserve explicit user provenance for non-PYQ material, exclusive PYQ/platform homes and connected canonical identities. PYQs are labelled Recalled and need no source provenance or rights review (ADR-198). Stage uploads through the authenticated admin intake (the `content/inbox/` workflow is retired: it wrote to the old Supabase content database, ADR-192); never publish on the agent's behalf. Private imports are deferred. The owner-authorized 2026-10-04 permanent reset is complete in the live database; never reimport erased catalog/test seed material or restore pre-reset backups. Read `ops/content-reset/README.md` for remaining-copy scope. Preserve new question-pattern keywords in `classification.tasks`; read the keyword search section of the contract.
Read README.md, docs/AI_CONTINUITY.md, docs/AI_HANDOFF.md, docs/PROJECT_CONTEXT.md, the latest docs/STATUS.md entries, docs/ROADMAP.md and relevant architecture/data contracts. Inspect current main, open PRs and task ownership; resume the named active branch for transferred work. Use repository records for implementation truth and accepted decisions, independent of the development AI. The ChatGPT project named “medical learning os” is optional supplementary context when accessible, never a prerequisite. If an unrecorded decision would change the task, retrieve an owner-provided source or record the gap before making a conflicting choice. Separate direct user decisions from prior assistant proposals and state retrieval limits. Inspect the actual implementation before claiming a feature exists. Chat ideas are proposals until recorded and implemented. Read docs/workflows/ for portable material/faculty procedures; verify current Drive governance before external writes.

## Provider portability (all future work)
Read `docs/SERVICE_PORTABILITY.md` and `ops/portability/services.json` before adding/changing infrastructure, external SDKs, cloud bindings or persistent data stores. Keep application IDs, exact content/evidence versions and learning logic independent of providers; isolate integrations in tested adapters. Record data ownership, export/restore, private configuration provisioning and exit gaps for every new service. Update the reviewed coupling baseline only after inspecting additions/removals; never auto-refresh it just to pass CI. Run `npm run check:portability` (also included in `npm run check`). Unknown vendors and computed dependencies require explicit review beyond marker checks. A backup/checksum pass is not a restore or cross-provider acceptance result. Preserve erasure, privacy, review authority and billing consent during migrations. No actual provider cutover or source deletion is authorized by this standing design rule.

## Implementation
- Build the smallest complete learning loop before advanced personalization.
- Give each concept a canonical ID; reference it across subjects, questions, notes and exams.
- Keep domain logic independent of UI, database and AI providers.
- Preserve versioned learning events; derived summaries must be rebuildable and retries idempotent.
- Do not present accuracy as mastery, predicted rank, or validated retention.
- Never invent PYQ provenance, guideline citations, clinical verification or user data.
- Keep secrets and patient-identifying information out of code, fixtures and logs.
- Add dependencies only for an actual implementation need; preserve lockfiles when introduced.
- Keep medical content review and user annotations separate from generated drafts.
- Follow local instructions and user authorization; never mark planned work complete prematurely.

## Finish each task
Run npm test and npm run check for domain changes. For UI changes, verify the actual phone/tablet/desktop flows and persistence. Record what changed, verification, limitations and the next task in docs/STATUS.md. Record material design decisions in docs/DECISIONS.md. Update docs/AI_HANDOFF.md with branch/head, ownership, verification, unfinished work, blockers and the exact next action before switching providers or finishing. Stop outgoing remote tasks before transferring the same branch; one active writer per task. Use focused commits and feature branches after initial setup.
