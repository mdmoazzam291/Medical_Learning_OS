## Problem

## Changes and resulting behavior

## Verification

## Limitations / next task

- [ ] Updated docs/STATUS.md
- [ ] Recorded material architecture decisions
- [ ] No secrets, patient data or unlicensed content (`npm run check` includes the credential-pattern check)

## Owner authority (ADR-192)
- [ ] Opened by an agent for the owner to merge; no direct push to `main` (main deploys to production)
- [ ] No D1 migration, production data write, concept-identity change, publication or deploy without the owner's go-ahead for this change
- [ ] No AI approval: nothing is marked owner-verified, expert-reviewed or published by an AI
- [ ] No proprietary foundation data, prompts or private contract text added to the repository

## Service portability
- [ ] No new/changed provider coupling, or service register, adapter tests and export/restore/exit gaps updated
- [ ] Reviewed coupling baseline changes; no private exports or credential values committed
- [ ] `npm run check:portability` passes; any live restore/cutover claims have separate evidence
