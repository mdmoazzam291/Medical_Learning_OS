# Decision log

## ADR-134 — Canonical concept naming, alias and facet rules (Physiology batch v2)

Accepted owner instruction, 16 November 2026 ("If it's enough and can be modified in future… implement it"), on Claude's proposal. For canonical concepts created from any subject: (1) the label names the entity, not a subject's view of it ("Liver", not "Liver physiology"); the subject angle lives in the objective, so later subjects add objectives to the same concept. Field names that are themselves the entity (Exercise, High altitude) are allowed. (2) An alias is only another name for the same concept. Parts, members, processes, tests or diseases of a concept are never aliases, because acceptance treats aliases as identity claims and they would block later subjects. (3) Every concept carries a controlled concept type (structure, function, disorder, clinical-finding, investigation, clinical-skill, intervention, field) as the first `domains` value; broad organising concepts add `umbrella` and are not scored as mastery units until decomposed; organs go in `organs`. Stored in the existing classification facets; no schema change. A dedicated facet can be added later by migration. (4) Batch review lists identity-changing items first (reused identities, renames, splits, merges, umbrellas). Physiology batch v1 (never accepted) is superseded by v2; v1 remains in the repository and rebuilds byte-identically.

## ADR-131 — Unmapped preparation goals show published general practice, not false exam coverage

Accepted owner repair request 25 October 2026: When all selected preparation pathways lack approved requirements, the default Library goal view and newly generated Study Now sessions may use the already-published catalog as **explicitly unmapped general practice**. Learners must see that neither NEET-PG nor INI-CET exam suitability has been reviewed. Never derive approved exam requirements from PYQ origin, topics or user metadata. Keep invalid profiles fail-closed, Needed foundations without approved prerequisites empty, and restore exact-version approved scope as soon as a selected pathway has mapped requirements. This is an availability/display fallback, not content publication, clinical approval, learner-model inference or exam eligibility.


## ADR-130 — Responsive Admin destination placement

Accepted owner clarification on 24 October 2026: Master Admin itself belongs in the top master row on tablet/iPad and desktop; phone/narrow split entry remains in the avatar. This supersedes only the all-device avatar placement in ADR-129. Keep one Admin navigation entry per responsive layout, show it only after server-confirmed authority, and keep Admin tool menus and legacy Admin pins out of learner contextual menus. Wide Admin is a destination link without a tool disclosure; its existing local Tools menu stays inside Admin pages. No learner feature or authority-model change.

## ADR-129 — Admin entry and tools remain separate from learner navigation

Accepted owner direction, 24 October 2026: remove Admin from the global top navigation; change only Master Admin entry/tools and fix Admin controls leaking into other masters. Supersedes the Admin placement portion of ADR-111/113 and the earlier five-link header description.

Master Admin is a single server-authorized entry in the avatar menu. Home, Study, Library and Exams remain the global learner masters. Admin pages use a local tools trigger over their existing five groups; legacy saved Admin pins do not appear in learner menus. Other learner pins and preferences remain intact. Medical, References and Rights authority stays separate and server-enforced. The existing medical relationship destination is exposed only within Admin; in-page navigation must preserve drafts and history. This is interface isolation, not proof of a backend privilege leak or authority to publish clinical content.

## ADR-125 — One responsive website with a shared-backend PWA
**Status:** Owner-approved future direction, 21 October 2026; implementation planned.

Maintain one responsive website, strengthen its installable PWA experience, and keep the same backend across phones, tablets and desktop computers. Extend the existing learner application and operations roadmap rather than creating platform-specific learning stores. Installation, explicitly supported offline activities, incremental synchronization and safe updates require device-level acceptance; this decision is not evidence that those capabilities already work. Preserve canonical IDs, exact event/content versions, learner isolation, review authority and provider independence. Dedicated mobile packages may be evaluated later against demonstrated needs; a separate desktop application is lower priority. See the cross-device section in [ROADMAP.md](ROADMAP.md). Engineering and provider migrations remain paused outside the documentation authorized here.

## ADR-122 — One public product-information destination
**Status:** Released in PR286 on20October2026; hosted Chromium/WebKit and live menu/destination verification passed.

Explore Medretica, How it works and About pointed to different sections of one combined Services page. Keep that combined page and its deep links, but present one Explore Medretica entry in shared public navigation, using allowlisted /web/services.html from the top (hosted canonical URL /web/services). Keep Preferences separately in the public menu. Preserve signed-out Account's public header and existing form/content; authenticated workspace navigation remains unchanged.


## ADR-121 — Signed-out Account uses public navigation
**Status:** Released in PR284 on20October2026; hosted Chromium/WebKit checks and live Account verification passed.

Supersede ADR120's Account-header exclusion following the owner's report that masters remain on sign-in. Apply public navigation to every signed-out route, including sign-in and registration. Account omits header auth shortcuts because the existing form supplies those actions; preserve the form, recovery, remember-me choice, benefits and product preview without edits. Authenticated learners/admin retain full workspace navigation.


## ADR-120 — Public navigation with an unchanged default sign-in page
**Status:** Released in PR282 on20October2026; hosted check/browser/WebKit and production verification passed.

Signed-out pages outside Account use public product information and clear authentication actions. Full learning masters appear after authentication; private destinations keep explicit allowlisted return intent. Keep public Preferences and the theme toggle. Preserve Account's existing shared header, form, benefits and preview exactly; do not apply the new public-header rendering there. Static policy content remains available without JavaScript.


## ADR-119 — Open Knowledge logo follows semantic theme colours
**Status:** Owner-selected concept26; theme compatibility released in PR278 on20October2026 IST.

Supersede ADR117's three-leaf geometry with the selected M/open-page concept. Keep vector geometry colourless and shared across learner/admin/public components. CSS uses the active accent and a contrast-preserving accent/surface fold mix, with an optional local semantic override and a single-colour/forced-colours fallback. Future palettes supply the same semantic tokens and must pass actual-surface contrast checks; adding a palette does not require a new logo asset or palette-name condition. The exact vector is an implementation interpretation of the approved raster direction.

Page themes cannot propagate into browser/OS-owned saved icons or third-party Google consent branding. Refresh those shape assets separately and document their fixed/default or browser-controlled colours rather than promise in-app synchronization. Existing permanent palettes, appearance persistence, roles and provider configuration are unchanged.


## ADR-118 — Selective Account presentation and an honest persistence choice
**Status:** Owner-approved selective visual restoration and released in PR #276 on 2026-10-20 IST.

Restore the direct moon/sun switch, four account benefits and the product preview below the card. Keep one shared header and one registration/recovery entry. The owner explicitly excluded restoring the introduction's module list; keep the short cross-device sentence. Preview content remains labelled illustrative, with the notice separated from decoration.

The implementation choice for the enabled Keep me signed in control is checked-by-default durable browser storage, or unchecked same-tab session storage. Keep the existing token record and learner identity. Successful tab-only selection removes old durable credentials before authentication begins; storage failures must not silently switch a new login to durable persistence. Refresh and independent clients retain the selected mode; known existing durable sessions remain compatible with unavailable optional tab storage. Browser restore/duplicate-tab behavior follows standard sessionStorage, not a server-side expiry/revocation promise. A callback on another device/tab cannot inherit the originating tab's preference. Provider settings and callback URLs are unchanged.

## ADR-117 — Medretica is the public brand with one three-leaf vector mark
**Status:** Owner requests website update on 2026-10-19; implementation on feature branch, release pending verification.

Use Medretica, “Your Medical Learning Operating System” and the integrated-platform descriptor. Public UI no longer uses the provisional PARSE, MLOS or m. lockups. The logo follows the latest Medretica mockup’s three-leaf direction using a single theme-aware SVG; exact geometry is an implementation choice because no final vector master was recovered. Preserve learner identities, resource names, navigation and permanent Sage/Lavender palettes. See MEDRETICA_BRAND.md.

## ADR-116 — Cashfree primary, PhonePe fallback, Razorpay retired
**Status:** Accepted and merged in PR #240 on 2026-10-14; GitHub Node/browser/WebKit green. Production payments prohibited.

Consumer-only payment gateway selection is updated to Cashfree as the first sandbox and future production candidate. PhonePe remains an alternative without an active adapter or automatic provider failover. The isolated Razorpay test adapter, test and preparation note are retired from current tree, not purged from Git history. The pure Free/Pro/AI Pro entitlement model and source rights/learning loops are unchanged.

Cashfree adapter is server-only with hard-pinned sandbox hostname, explicit opt-in flags, 2025-01-01 Subscriptions API contract, UUID idempotency key requirement, input validation and exact raw-body timestamp-prefixed Base64 HMAC-SHA256 verification receipt. It issues **no** grant, has no HTTP route, does no webhook persistence and collects no money. Cashfree and PhonePe mandates are not automatically interchangeable: if the primary gateway becomes unavailable, manual provider selection and new mandate authorization may be needed. The decision does not approve public prices, KYC, checkout, production charging or institution billing. See `docs/CONSUMER_PAYMENT_GATEWAY.md`.


## ADR-115 — Consumer tiers only; fail-closed grants and test-only payment seam
**Status:** Accepted and merged 2026-10-14 in PR #238; Foundation check/Chromium/WebKit green. Charging remains disabled.

Scope is Free OS, Pro and AI Pro only. Institutional licensing, marketplace and white-label remain frozen. Domain capability definitions and proposed GST-inclusive INR price intervals are versioned independently of gateway provider IDs. Default entitlement projection is Free unless a *separate server-controlled premium release flag* is explicitly enabled and an active, trusted-server grant bound to the authenticated learner satisfies temporal validation. The domain contract is not itself an authenticated grant issuer. Admin authorization, learner content, clinical truth, evidence, mastery and review permissions remain independent of billing.

A display-only subscription comparison uses existing Sage/Lavender token palettes, current Light/Dark/optional Glass navigation styles and no checkout. Premium purchase controls are disabled. Razorpay helper is isolated, non-public and disabled by default; test keys only, exact raw-body HMAC verification and no webhook endpoint or entitlement write. A genuine payment lifecycle, user consent, feature entitlement integration and production charging require separate review and owner go-live authorization. Architecture/acceptance: `docs/CONSUMER_COMMERCIAL_PLAN.md` (`docs/RAZORPAY_SANDBOX_PREPARATION.md` was removed when Cashfree replaced Razorpay).


## ADR-114 — Tablet orientation parity and perceptible navigation Glass
**Status:** Accepted, implemented and released — 2026-10-14; PR #235.

The owner requested the same landscape-style navigation in tablet portrait and an effective Glass treatment in the main and contextual navigation. Above 700px, retain visible workspace labels and separate disclosures in both orientations. Compress decorative icons/brand spacing at narrow widths; keep 44px controls and all authorized destinations. Existing phone layout remains at 700px and below.

Glass remains an opt-in surface style using the existing selected palette. Lower near-solid navigation tint, avoid stacking opaque header/cluster paint, and frost navigation surfaces without making reading cards transparent. Paint acceptance includes gradient alpha and a real rendered-pixel blur comparison. Keep the header container unfiltered and paint its frost in a separate background layer so Account/Search descendants can sample the page backdrop. Use a stable opaque reduced-transparency/unsupported fallback. Visual acceptance uses composited Chromium and native macOS WebKit; no physical-iPad claim.

## ADR-113 — One centered tablet/desktop layout with opt-in Glass rendering
**Status:** Accepted and implemented on PR #233 — 2026-10-14; browser acceptance complete.

Owner confirmed implementation and Q2/Q3 on 2026-10-14: Glass follows whichever existing Sage/Lavender palette is selected; learning notes, questions and explanations remain opaque. The concrete implementation plan is `superpowers/plans/2026-10-14-centered-navigation-glass.md`; owner approved direct execution and Q3 responsive/persistence acceptance.

The owner selected "Centered glass navigation — Refined" as the final second Glass option controlled from Settings, and requested the same layout without glass for existing Sage Precision and Lavender Precision. Retain one centered top workspace navigation and anchored contextual page menu; no permanent tablet/desktop navigation rail. Preserve all real route/index groups and server-authorized top Master Admin, with Account utilities in the avatar. The mockup's short menu is not permission to remove features.

Settings separates existing palette and light/dark from Standard (default) / Glass (option 2) surface rendering. Standard uses existing opaque palette surfaces with no glass effects. Glass uses tint from the selected permanent palette and no white navigation panels. Lavender Glass follows the selected reference. Persist a validated device-local surface preference without clearing other choices or learning state. Preserve released phone behavior; adapt narrow tablet menus by available width.

The same DOM/route ownership and behavior apply to both surface styles. Preserve independent nested disclosures, all canonical tools, permissions, draft/session data and accessible touch/keyboard dismissal. See [final contract](FINAL_NAVIGATION_APPEARANCE.md). The branch implements the validated surface toggle and shared layout; phone behavior and palette tokens are preserved. Full Node suite after review fixes: 1,226 passing. Foundation run38485686475 passed Chromium and iPad WebKit, including Q3 rotation/persistence and all eight appearance combinations. Actual screenshots were inspected; opaque fallback cascade was exercised through CSSOM simulation. No production merge/deployment is claimed.


## ADR-110 — Checkpoint and resume are standing agent instructions
**Status:** Accepted — 2026-10-13

The owner requested persistent “push unfinished work and update its handoff” behavior without pasting instructions on every AI switch. AGENTS.md now authorizes routine, scope-limited feature-branch checkpoints and requires them at meaningful milestones and planned pauses/final responses. CLAUDE.md and GEMINI.md directly import shared instructions, handoff and continuity. Agents explicitly stage task files, preserve WIP/test failures, verify remote persistence and obey one-writer ownership. Existing publication/release gates remain.

This is a repository-loaded cooperative policy. It introduces no runtime hook, background watcher, app-switch detector, credential transfer or crash-save guarantee. Repository-aware coding tools can resume without repeated starter prompts once their workspace/access is configured; ordinary chats need their own persistent project setup. See AI_CONTINUITY.md.

## ADR-109 — Repository-owned continuity across development AI providers
**Status:** Accepted — 2026-10-12

The owner approved portable development, a Claude starter prompt and safe alternating use of ChatGPT/Codex and Claude (Q1/Q2/Q3). Keep AGENTS.md as one shared instruction source, imported by CLAUDE.md. Required engineering decisions, state and handoffs live in the repository; private ChatGPT context is supplementary. Refresh the context register and expose a concise handoff, environment guide and portable material/faculty workflow snapshots. Drive remains the existing material-governance/source/release authority.

Use one active writer per task, preserve transferred WIP on its feature branch, verify remote state before resume, serialize shared-file/migration/deployment work and merge PRs serially. Update handoff/status after work and distinguish implementation, CI, release and hosted verification. Missing account access is a recorded capability gap, not permission to invent evidence or rebuild production. This adds documentation only: no runtime changes, credentials, provider migration, automatic lock, watcher or publication authority. See AI_CONTINUITY.md.

## ADR-107 — Admin tools display isolated workspaces; Overview stays a summary
**Status:** Accepted — 2026-10-12

The owner observed that Overview and each Admin sidebar tool displayed the same complete dashboard, then approved separating tool workspaces and adding urgent counts to Overview. The top Admin master and five left-sidebar groups from ADR-106 remain. Each selected tool displays its own panels; Overview contains summary evidence and shortcuts, with separate learner-report, source-rights and critical-alert counts. Missing telemetry is unknown, not zero, and potentially overlapping issue counts are not combined into an invented total.

Existing panels remain mounted but hidden when inactive, preserving in-page drafts and results across section links, shortcuts and Back/Forward. Research projections update only their own workspace. Reload, access revalidation and navigation to separate Intake/Review pages retain their existing lifecycle; no persistent draft storage is implied. Hidden content does not grant authority: server access checks and explicit owner-write confirmations remain unchanged.

Infrastructure Alerts becomes a standalone workspace. Existing Content Snapshot and AI Usage receive sidebar destinations. Owner-data failure exposes one explicit Retry and does not trigger observer-driven retry loops. New roots may load again; detached responses cannot replace the current workspace. These are frontend changes, not clinical publication, research authorization, user-access mutation or backend deployment.

## ADR-106 — Authorized Admin is a top-level master with a grouped left sidebar
**Status:** Accepted — 2026-10-12

The owner's latest explicit instruction retains the current top Admin master and its left-side grouped tools. This supersedes only ADR-104's Account-child restriction. Home, Study, Library, Exams and Account remain learner masters; Admin appears after Account only with server-confirmed access. Its existing Overview, Content & Quality, Learners & Access, Learning & Research and System Operations groups are preserved, including the recent intake, integrity, source-watch and recovery work.

Admin section pins remain stored and usable from other masters, but are not repeated beside their identical local Admin groups. Authorization outages remain distinct from explicit denial. Shared navigation restores only catalogued Admin fragments after asynchronous sections mount or finish their layout, with fixed-header clearance. Detached owner responses must not update the current Action Inbox. These are frontend repairs, not access grants, backend migrations or content/research actions.

## ADR-105 — Navigation URL state supports browser history and touch dismissal
**Status:** Accepted — 2026-10-12

The owner requested iPad/Safari-oriented testing and fixes to navigation and subnavigation actions. Notes/Questions/Graph share filters only when moving between those representations within the same builder ownership. Standalone workspace menu entries use their explicit target URLs, preventing irrelevant category/reference filters from leaking. User view transitions create browser history entries; filter/count edits update the current entry. Back/Forward restores bounded, validated URL state from the cached published library without scoring or publication writes.

Fragments select their own Account section, requested review workspaces remain subordinate to server-provided reviewer grants, and nested active markers match the destination's relevant navigation axes. Outside taps dismiss compact search and narrow overlay drawers; wider persistent panels retain their state. WebKit touch emulation at iPad portrait, landscape and split widths is a dedicated CI gate, with physical-device coverage stated separately.

## ADR-104 — Five master destinations share one persistent navigation shell
**Status:** Accepted — 2026-10-12

The owner approved the PDF-derived navigation and subsequent refinements, then requested implementation in the main application. One top row contains the brand, Home/Study/Library/Exams/Account, global search and light/dark control. The left section panel starts as an icon rail. Nested disclosures open independently; Subject Index belongs inside Subjects & Topics. Keyboard/tap flyouts and validated pinned section shortcuts retain master ownership. Admin is a server-authorized Account child, never a sixth master.

The approved lavender light and dark palettes apply across the actual app. Shell changes preserve the learner workspace DOM and unsaved note forms. Versioned device preferences exclude auth, answers and private note drafts; blocked storage falls back to page memory. Saved filter views and canonical bookmarks are explicitly device collections.

The 19-subject module matrix, shared references and media categories are navigation taxonomy, not a clinical curriculum or proof of content coverage. Library views share canonical filters. Source-bound recall/comparison/prerequisite views use published notes and explicit relationships; no generated answers, inferred prerequisites or scoring events are created. Sequential cases, unsupported audiovisual formats and 3D models depend on reviewed content and their actual delivery contracts. Original scored practice, confidence, revision, private notes, export, exam locks and human publication gates remain server-owned.

Authenticated recent activity and exam history use bounded owner-scoped read projections. History excludes internal engineering runs without their existing authorization, returns no state/response/key maps and offers GT Autopsy only for completed runs. Exact owned run deep links reuse existing server access checks. Personal target dates are device planning preferences, not official exam dates. The static image policy permits only the application's own Supabase host in addition to self, enabling existing signed-media delivery without permitting arbitrary remote images.

## ADR-001 — Separate product repository (accepted, 2026-09-25)
Medical_Learning_OS is independent of NEETPG2027. Existing exam preparation is a use case, not a migration instruction.

## ADR-002 — Foundation before framework (accepted, 2026-09-25)
Use dependency-free JavaScript and Node's built-in test runner for the first domain module. This allows a verified starting point without choosing hosting, database or AI provider prematurely. A web framework and TypeScript remain options for M03.

## ADR-003 — Evidence before personalization (accepted, 2026-09-25)
Store versioned events and show descriptive accuracy first. Digital Twin, Memory Debt and mastery estimates remain planned until their methods and validity are established.

## ADR-004 — Source and license decisions (pending)
No license selected, no paid content imported and no AI vendor configured. Resolve software distribution and content permissions explicitly before public distribution.

## ADR-005 — Context-backed canonical content (accepted implementation choice, 2026-09-25)
Use the named Medical Learning OS project as design context and GitHub as implementation evidence. Record source topics, user decisions versus assistant proposals, and retrieval limitations in PROJECT_CONTEXT.md. Do not treat unseen Drive/XMind plans as reconciled.

Implement a minimal shared concept/source/question catalog before the UI. Subject tags are views, question versions preserve history, and provenance distinguishes original/generated content from recalled/licensed PYQs. Domain review gates model medical/reference/rights approval; authentication and actual medical review remain outside the pure functions. New versions require fresh reviews. Publishing a replacement retires the prior published version without changing its content. This supports future NeuralVault links and version-specific learning evidence without duplicating medical curricula.

## ADR-006 — Device-local M03 preview (implementation choice, 2026-09-25)
Build M03 in existing dependency-free ES modules, keeping domain transitions outside DOM/storage code. Choose IndexedDB transactions for a local learner preview and a random device-local identity; defer accounts/cloud storage selection to M04. This delivers a runnable interface without prematurely claiming production medical study readiness. The local demo is explicitly separate from medical evidence and never bypasses M02 review gates. JSON export gives an inspectable record; data restoration remains planned.

Use four functioning navigation destinations instead of filling eight slots with unimplemented systems. Countdown-first, start/resume, compact daily progress and revision priorities follow the user's visible UI preferences; those preferences arose in the older project and are adopted as bounded design guidance, not a migration of its code or data. NeuralVault and advanced scheduling are not simulated. The personal target date is editable and explicitly unofficial. No hosting provider or public deployment is introduced by M03.

## ADR-007 — Trusted local server before cloud accounts (implementation choice, 2026-09-25)
Split M04 into a verified server foundation (M04a), account/UI integration (M04b), and authenticated content review plus genuine medical-loop verification (M04c). Use Node 24 built-in SQLite for a dependency-free single-host backend; preserve provider-independent domain logic. Resolve learner identity through hashed, expiring operator-issued credentials for development. This is not a selected production identity provider or cloud architecture.

Keep M03 untouched. Do not automatically move demo results into medical evidence. The server owns eligibility, scoring, timestamps and event identity. Exact question versions, unique submission/slot constraints, transactions, replayable projections and immutable saved receipts support safe retries and restart recovery. Operator catalog import is trusted; structural review records are not authenticated clinical approval. Default catalog is empty. No paid service, deployment or unreviewed clinical content is introduced.

## ADR-008 — Isolated Free cloud project (accepted setup, 2026-09-25)
Create a dedicated `medical_learning_os` Supabase project in the user's existing Free organization, after a $0/month project cost check, rather than reusing the `NEETPG2027` database. Keep distinct project URL, Auth tenant, database, RLS policies, API keys, migrations and deployments. The creation was verified as active; it is otherwise unconfigured. Free-plan pausing and lack of automatic backups remain operational risks. This setup does not authorize migration of older app data or a production release.


## ADR-009 — External logical backup before cloud data migration (accepted, 2026-09-25)
Use a private Cloudflare R2 bucket as an independent backup destination for the dedicated Medical Learning OS Supabase project. Keep R2 public access disabled and scope its service token to Object Read & Write on only the backup bucket. GitHub Actions is the orchestration boundary; credentials remain repository secrets.

Verify transport separately before treating the system as backed up. The R2 canary round trip passed from GitHub Actions. For database backups, prefer Supabase CLI logical dumps of roles, schema and data rather than raw `pg_dump`, because the CLI applies Supabase-specific filtering for managed schemas and roles. Use the Session pooler connection string for IPv4-compatible CI access. Start manual-only, validate archive/checksum upload, complete a restore drill, and only then enable a recurring schedule and retention policy. Storage object bytes and provider configuration outside Postgres require separate backup paths if those services are later adopted.


## ADR-010 — Local application-data restore drill before paid disaster-recovery environments (accepted, 2026-09-25)
Validate backup recoverability without creating a paid Supabase branch by restoring the R2 archive into a disposable local Supabase stack in GitHub Actions. Preserve and checksum the complete logical backup, but for this local drill do not mutate local managed roles and do not replay provider-managed Auth/Storage COPY blocks, because the local stack already owns those objects and protects some internal tables/settings. Treat this as proof of recoverability for Medical Learning OS application schema/data, not proof that every Supabase-managed service can be recreated identically. Use a full isolated provider/self-hosted recovery test later when Auth, Storage or other managed services hold material production state.

## ADR-011 — Disposable local restore verification (accepted, 2026-09-25)
Validate the first existing R2 backup on a standard GitHub runner with local Supabase Postgres 17, rather than provisioning a hosted project. The user authorized included free R2 reads and Actions minutes with zero additional spending intended. The workflow receives R2 credentials only during download, no live database URL, restores original SQL as the local internal administrator, checks study data against the dump and RLS flags, and removes temporary data. Keep manual-only operation after the one-time branch trigger; do not equate this snapshot drill with complete hosted disaster recovery or guaranteed zero billing when free quotas are exhausted.

## ADR-012 — Preserve recovery while bounding backup growth (accepted implementation, 2026-09-26)
User authorized the next retention/storage step after the successful restore drill. Use a read-only retention plan retaining 30 days, the newest seven complete snapshot pairs, and the explicitly restore-tested snapshot. Unknown/incomplete objects remain retained. Avoid blanket age-based expiration because extended inactivity could otherwise erase all recovery points. No deletion is implemented.

Before upload, inventory the entire private backup bucket with bounded pagination and fail closed if incomplete. Count the incoming archive/checksum against a 7 GB stop threshold, report from 5 GB, and cap an archive at 250 MB. Force Standard storage. Share the backup concurrency group. These are conservative bucket controls, not enforcement of account-wide free allowances. Keep schedules off pending billing/frequency decisions.

## ADR-013 — Weekly development backups (accepted, 2026-09-26)
Explicit user instruction enables one weekly backup at Sunday 03:47 IST, away from the top of the hour. Reuse the verified backup pipeline and existing storage guard. Manual dispatch remains available. No automatic deletion, extra restore schedule, or billing changes are introduced. A weekly interval permits up to a week of changes since the previous successful snapshot; revisit when real learner data is used.


## ADR-014 — Authenticated review evidence before medical publication (accepted, 2026-09-26)
Persist reviewer authorization separately from immutable review decisions. `content_reviewer_grants` is current server-only authorization state; `content_review_events` is append-only audit evidence. Learner/browser roles receive no access.

Bind each decision to a database-computed SHA-256 hash of the exact question-version JSON plus all referenced source records. This prevents a review from being silently reused after the reviewed target changes. The trusted database function `record_content_review` verifies reviewer grant, review stage, source completeness and self-review rules before inserting one decision per gate/version.

Do not let review evidence directly publish content. M04c must first prove authenticated reviewer identity and review capture through a trusted `review-api`; publication remains a separate transition with its own checks.


## ADR-015 — Review events are authority; catalog review state is a transactional projection (accepted, 2026-09-26)
Do not maintain two independently mutable sources of review truth. Persist authenticated review decisions in `content_review_events` and update the question's catalog `reviews`/status in the same database transaction that records the event.

Fingerprint only the substantive review target: the question version excluding workflow metadata (`status`, `reviews`, `publishedAt`) plus all referenced source records. This lets medical, references and rights reviewers independently attest to the same target while the workflow metadata changes between decisions.

A rejection permanently blocks that question version from additional review; corrections require a new version. Three approved gates advance the catalog only to `verified`. Publication remains a separate explicit transition.


## ADR-016 — Separate review authority from publication authority (accepted, 2026-09-26)
Three authenticated review approvals make a question version `verified`; they do not make it learner-visible. Publication is a separate trusted transition.

At publish time, recompute the same substantive question/source fingerprint and require all three immutable review events to match it. Re-check source rights and version ordering, then atomically publish the target and retire the previous published version. This prevents stale reviews, changed references or reviewer actions alone from silently opening content to learners.

Keep the publication function service-only until an explicit publisher authorization model and admin surface exist.


## ADR-017 — Prove one genuine medical item before scaling content ingestion (accepted, 2026-09-26)
Use one small, clinically stable, source-grounded medical question to exercise the authenticated M04c lifecycle before importing a large QBank. The first seed is AI-generated, explicitly non-PYQ, source-linked and `in_review`; it is not learner-visible.

Preserve rights uncertainty rather than declaring a source reusable from broad assumptions. The first seed's CDC source remains `rights.status=unknown` because the agency site has public-domain defaults with exceptions and the page contains cited/adapted third-party material. Rights resolution is a real review task, and publication must remain blocked until it is cleared.

This is a validation seed, not a content-acquisition strategy. Scaling begins only after the medical, references and rights gates produce defensible evidence on a genuine item.


## ADR-018 — Review gates attest to different targets (accepted, 2026-09-26)
Replace the shared cross-gate review fingerprint with gate-specific fingerprints. Medical accuracy, reference support and usage rights are different assertions and should not invalidate each other when unrelated metadata changes.

Medical review binds to clinical question content. Reference review binds to question/source identity and version metadata while excluding rights projection. Rights review binds to provenance and complete source-rights metadata. Publication recomputes and validates all three independently.

Rights clearance becomes immutable evidence rather than a free-form mutable source field. A versioned source receives one `source_rights_events` record bound to a source fingerprint. Rights approval and publication fail closed when the event is absent, restrictive, or stale.


## ADR-019 — Reviewer authority must be auditable and time-bounded (accepted, 2026-09-26)
Do not assign review capabilities through direct table edits or durable browser role flags. Maintain a current grant projection plus immutable grant/revoke events.

Every grant records who granted it, why, and an optional expiry. Review queues and review mutations independently check active server-side grants, so revocation/expiry takes effect even in an already-open browser session.

Keep grant mutation service-only until a separate authenticated operator authorization model exists. Reviewer authorization and content review are different powers and should not share the same browser control.


## ADR-020 — Revision scheduling is a replaceable projection, not mastery (accepted, 2026-09-26)
Build M05 revision state by replaying the immutable attempt ledger per learner and exact question version. Keep schedule state rebuildable and bind every scheduling decision to an explicit algorithm/policy version.

Do not call a due date, interval, correctness streak or FSRS state “mastery.” They are scheduling signals with uncertainty, not proof of durable knowledge or transfer.

The current production event contract records binary correctness but not Again/Hard/Good/Easy. Do not silently map every correct answer to Good and incorrect answer to Again as if the richer learner judgment had been observed. Start with an explicitly provisional binary interval policy to prove the queue/persistence/workload plumbing. Later FSRS integration must either collect the evidence it needs or document and validate a deliberate mapping.

Because historical attempts remain immutable, a new scheduler can be evaluated and adopted by replaying the same evidence rather than rewriting learner history.


## ADR-021 — Study Now begins as a time-budgeted due-revision planner (accepted, 2026-09-26)
The first production Study Now policy uses learner-available time as the workload constraint rather than a fixed question quota.

The initial selector is intentionally narrow:
- only currently published items whose revision due time has arrived;
- oldest due first;
- fit items inside the declared time budget using bounded estimates from prior observed response duration plus review overhead;
- do not pull future reviews early merely to keep the learner busy;
- resume an existing open session before creating a new one.

This is not the final recommendation engine. Later versions may mix due revision, new learning, misconception repair, exam priorities and transfer exercises, but each added priority must be evidence-backed and explainable. The narrow first policy provides a measurable baseline without conflating scheduling urgency with mastery.


## ADR-022 — Study Now decisions and outcomes must be auditable evidence (accepted, 2026-09-26)
Persist every newly created Study Now recommendation as an immutable decision receipt bound atomically to the study session it creates. The receipt stores the strategy version, learner-declared time budget, selected exact question versions, candidate reasons and estimated workload.

Keep recommendation reasons categorical and explainable before considering a composite ranking model. Study Now v2 uses three explicit classes:
- `mistake-repair`: a scheduled-due item whose latest observed answer was incorrect;
- `due-revision`: other scheduled-due revision;
- `new-learning`: published content the learner has not attempted, considered after fitting due work.

Do not pull future revision early merely to consume the learner's available time. A recent mistake can be labelled for repair when due without treating immediate repetition as evidence of durable learning.

Project outcomes by joining immutable recommendation receipts to sessions and attempts. Track completion, attempted/correct counts, actual answer time and the first later retrieval of each recommended item. These are descriptive observations, not mastery and not estimates of causal treatment effect. Causal claims require controlled experiments or stronger identification designs.

This creates an evaluation loop:
learner evidence → recommendation decision → immutable receipt → learner action → later retrieval → policy evaluation.

A future policy can therefore be compared against prior policies without rewriting historical learner evidence or losing why a recommendation was made.


## ADR-023 — Collect FSRS-compatible self-report separately from correctness (accepted, 2026-09-27)
Do not mutate or reinterpret the strict binary `question.answered` event in order to adopt FSRS.

Collect an optional post-answer learner self-report on an explicit four-grade `fsrs-4-v1` scale: Again, Hard, Good and Easy. Persist it as a separate immutable judgment linked to the exact attempt.

Correctness, response time and self-reported recall difficulty are distinct observations. Preserve disagreement between them instead of coercing them into consistency. A wrong answer plus an Easy rating, or a correct answer plus Again, is potentially useful calibration/misconception evidence.

The memory rating is optional and must never block study progression or modify exam scoring. Missing ratings remain missing evidence; do not infer them from correctness.

Do not switch the production revision scheduler to FSRS merely because the event shape exists. First collect real rating coverage, measure missingness and contradictory patterns, run a shadow-policy comparison against the current scheduler, and validate delayed retrieval outcomes before allowing FSRS to control due dates.


## ADR-024 — FSRS begins as an evidence shadow, not a scheduling switch (accepted, 2026-09-27)
Before introducing FSRS scheduling authority, build a learner-scoped shadow evidence projection from immutable attempts plus explicit memory judgments.

The shadow must expose:
- rating coverage and missingness;
- rating distribution;
- exact chronological rated-review replay log;
- rating latency after answer submission;
- correctness-rating discordance;
- exact question/version identity.

Do not infer missing ratings from correctness. Do not discard discordant observations. Do not define a mastery score from FSRS state.

The live due-date policy remains `bootstrap-binary-v1`. The shadow endpoint must explicitly report that it has no scheduling authority.

Use `ts-fsrs` as the candidate implementation when a real shadow scheduler is introduced, but do not add scheduling output merely to demonstrate the library. First collect real ratings. Then instantiate the engine behind the shadow boundary, compare its proposed due dates with bootstrap and delayed retrieval outcomes, and only later consider a controlled policy experiment.

Do not hard-code a global minimum review count as scientific validation. Initial operational gates may later be introduced for safety, but promotion to production scheduling must be based on coverage, missingness, calibration/retention evidence and measured learner-time trade-offs.


## ADR-025 — FSRS shadow scheduling requires complete rated history per exact question version (accepted, 2026-09-27)
Use `ts-fsrs@5.4.2` as the pinned shadow scheduler implementation, with fuzz disabled so the same immutable history produces the same proposed schedule.

A question version is eligible for FSRS shadow scheduling only when every observed attempt for that exact version has an explicit memory rating. If an unrated exposure exists between rated reviews, do not silently omit it and pretend the remaining ratings form a complete history. Mark that question history incomplete and produce no FSRS due date for it.

The shadow response may contain proposed due dates, stability, difficulty, state and retrievability, but it has no production authority. The authoritative revision projection remains `bootstrap-binary-v1` until a later evidence-based promotion decision.

Compare shadow due dates to the live bootstrap due dates explicitly. This creates paired counterfactual policy proposals without rewriting learner history.

Do not treat FSRS difficulty, stability or retrievability as mastery. They are model state under a specific scheduler configuration.


## ADR-026 — Preserve scheduling proposals as immutable decisions before comparing policies (accepted, 2026-09-27)
A scheduler comparison must preserve what each policy actually proposed at the time, not reconstruct only the current state later.

Record each proposal as an immutable schedule-decision event linked to the exact learner attempt that forms its evidence cutoff. Store policy ID/version, config version, authoritative or shadow role, exact question version, proposed due time and policy-specific decision details.

The authoritative bootstrap proposal is recorded after each successful revision projection. An FSRS proposal is recorded only when the explicit rating history for that exact question version is complete and the rated attempt is still the latest exposure. Do not backfill missing FSRS ratings, omit intervening exposures, or let later evidence leak backward into an earlier shadow proposal.

Policy-ledger failures must not block question answering or memory-rating capture. The ledger is evaluation infrastructure, not a prerequisite for learning continuity.

For descriptive evaluation, link each decision to the first later real retrieval of the same exact question version and measure correctness, response time, and how early/late the retrieval occurred relative to the proposed due date.

These observations do not identify causal policy effects because the learner follows only one authoritative schedule. Promotion from shadow to authoritative scheduling requires a controlled experiment or another defensible identification design, not retrospective winner-picking from observational data.


## ADR-027 — Scheduler experiments must be immutable, learner-randomized and impossible to auto-start (accepted, 2026-09-27)
A future comparison between `bootstrap-binary-v1` and FSRS must not be activated by changing a feature flag or by retrospectively selecting a preferred policy.

Pre-register each experiment as an immutable, SHA-256-fingerprinted spec version containing control/treatment policy identities, allocation, eligibility contract, metric contract, guardrails, population threshold and assignment salt.

Use learner-level randomization for the first scheduler experiment. Do not alternate scheduler policies per question or per attempt within the same learner because that creates carryover, confusing schedules and ambiguous exposure.

Assignments are deterministic and immutable once created. The randomization bucket is derived from experiment ID/version, learner ID and frozen assignment salt.

An experiment may be armed only when:
- its immutable spec contains an explicit minimum eligible population;
- paired authoritative + shadow scheduling evidence satisfies that threshold;
- the expected spec hash matches;
- an explicit arm confirmation is provided.

Running requires a separate explicit confirmation after arming. The learner application has no endpoint that can perform these transitions.

The initial `scheduler-bootstrap-vs-fsrs-v1@1` spec intentionally omits the population threshold, making that version permanently non-armable. When evidence supports a threshold and finalized analysis plan, create a new immutable version rather than editing the draft.

Experiment infrastructure must not itself change scheduler authority. Authority wiring is a separate future release gate.


## ADR-028 — NeuralVault separates canonical knowledge from learner annotations (accepted, 2026-09-27)
NeuralVault must reuse the Medical Knowledge Graph's stable canonical concept identity rather than create note-specific concept copies.

Canonical notes and personal annotations have different ownership:
- canonical note versions are immutable, source-linked content that must pass content-quality/publication gates;
- personal annotations are mutable learner-owned data linked to the stable concept ID and optionally anchored to the canonical note version visible when the learner wrote the note.

A canonical content update must never silently rewrite a learner annotation. An annotation anchored to an older canonical note should remain intact and be surfaced as update-aware context.

Personal notes are subject to privacy operations, including real deletion. Canonical content retains version history.

NeuralVault must not generate medical prose merely because a concept lacks a published canonical note. An empty canonical layer is preferable to unreviewed medical content presented as authoritative.


## ADR-028 — NeuralVault search follows canonical concept identity and publication boundaries (accepted, 2026-09-27)
NeuralVault search is concept-centered rather than document-centered.

Search may match:
- canonical catalog concept label, aliases and subject tags;
- published canonical-note title/body;
- the authenticated learner's own personal annotations.

Never include draft, in-review, verified-but-unpublished, rejected or retired canonical-note prose in learner search merely because it exists in the database. Publication status is part of the search authorization boundary, not only a UI filter.

Return stable `conceptId` as the navigation identity. QBank and future Study Now links should deep-link using the exact canonical concept ID rather than copied topic names.

Personal annotations remain a distinct learner-owned layer. Search may use their text only for that learner. Canonical note updates do not rewrite annotations; instead expose anchor state explicitly as current, canonical-updated, anchor-unavailable or unanchored.

The current substring search is intentionally simple for the tiny beta corpus. Before large-scale content, replace it with an indexed search layer while preserving the same authorization and concept-identity contract.


## ADR-029 — NeuralVault handoff from Study Now occurs after retrieval and preserves the recommendation reason (accepted, 2026-09-27)
Study Now may deep-link into NeuralVault only after the learner has attempted the question and the server has recorded the answer. Do not show the canonical concept note as a pre-answer shortcut, because that would contaminate retrieval practice.

Recover the handoff reason from the immutable Study Now recommendation receipt on the server rather than browser-only state. Allow only the canonical recommendation classes `mistake-repair`, `due-revision`, and `new-learning`.

Carry the stable canonical `conceptId` plus the allowlisted reason into NeuralVault. The receiving page may explain why the learner arrived, but the handoff is contextual only: it must not mutate score, mastery, personal annotation content, revision state or scheduling.

If no immutable Study Now recommendation exists for the active session, fall back to the ordinary QBank → NeuralVault concept link with no Study Now framing.

This keeps the learning sequence explicit:
retrieval attempt → feedback → explanation of recommendation reason → canonical concept review → later re-test.


## ADR-030 — The Digital Twin starts with observations, not mastery scores (accepted, 2026-09-27)
Separate learner evidence from inferred learner state.

The first Digital Twin contract is a rebuildable, learner-scoped concept observation projection derived from immutable attempts and explicit memory judgments. It may report what happened: correctness, timing, repetition, question-version breadth, self-report coverage and signal discordance.

It must not infer mastery, forgetting, ability or confidence merely because observations exist. Those fields remain explicitly withheld until a versioned inference model has stated evidence requirements and has been validated against relevant outcomes.

Question repetition is not concept breadth. Multiple correct attempts on one exact question version are repeated retrieval evidence for that item, not independent evidence that the learner can transfer the concept to different wording, contexts or clinical presentations.

Memory self-report is complementary evidence rather than ground truth. Missing ratings remain missing, and disagreement between correctness and self-report is preserved for later calibration/misconception analysis.

Catalog labels are presentation metadata and may evolve. Historical learner evidence is keyed to stable canonical concept IDs and exact question versions rather than copied labels.

This boundary supports a future chain:
immutable observations → evidence sufficiency → versioned inference → intervention → outcome validation,
without allowing current UI pressure to create false precision.


## ADR-031 — Mistake Fingerprints classify observed error patterns, not presumed causes (accepted, 2026-09-27)
A wrong answer is an observation, not a diagnosis.

The Mistake Fingerprint may classify longitudinal facts that are directly supported by learner evidence:
- an incorrect response occurred;
- the same exact question was answered incorrectly again;
- the same distractor was selected again on that exact question;
- an explicit Good/Easy recall self-report accompanied an incorrect response;
- the first later retrieval recovered, remained incorrect, or has not yet occurred.

Do not translate those observations directly into labels such as carelessness, guessing, weak knowledge, poor attention, anxiety or failure to study. Those are possible explanations that require additional evidence and, where appropriate, explicit learner input or validated models.

Keep error episodes tied to exact immutable attempt IDs, exact question versions, selected option IDs and canonical concept IDs. This makes the fingerprint rebuildable and lets future content semantics classify distractor meaning without rewriting historical learner evidence.

A repeated distractor can become stronger misconception evidence only when the distractor itself has a reviewed semantic tag. Until then it is merely repeated selection of the same wrong option.

Recovery on a later retrieval is outcome evidence, not proof that the underlying concept is mastered. Transfer and retention remain separate questions.


## ADR-032 — Exam rules are versioned adapters, not hardcoded product behavior (accepted, 2026-09-27)
Keep exam-specific mechanics outside the canonical learner model and core medical-content model.

Represent each exam scheme as an immutable, versioned ruleset with stable `examId`, exact `ruleSetId`, sequential amendment history, effective dates, explicit source provenance and verification state.

A simulator run must pin one exact ruleset version. Never reinterpret an old exam run using today's rules.

Unknown or unverified fields remain null. Do not silently infer question counts, timing, negative marking, section locks, review behavior or carry-forward rules from previous years, coaching conventions or remembered patterns.

A ruleset becomes simulator-eligible only when:
- it is explicitly verified;
- at least one source is official;
- total questions and total duration are known;
- every section's question count and duration are known;
- scoring behavior is complete;
- navigation/locking behavior is complete.

The production exam registry may legitimately be empty. An empty verified registry is safer than a confident but stale preset.

Keep question/PYQ provenance separate from exam mechanics. M08b will normalize provenance to stable exam-occurrence identities rather than expanding the exam-rules object into another content database.


## ADR-033 — Exam occurrence identity, PYQ evidence and exam mechanics are separate objects (accepted, 2026-09-27)
Do not collapse “NEET-PG 2026 existed”, “this question appeared in NEET-PG 2026”, and “NEET-PG 2026 used these simulator rules” into one field.

Use three distinct layers:
1. exam occurrence identity: stable exam + session identity;
2. PYQ evidence: immutable, retractable claims linking exact question versions to that occurrence;
3. exam ruleset: separately versioned and independently verified operational mechanics.

A verified exam occurrence does not make a ruleset simulator-ready.

A recalled PYQ is a reconstructed item, not an exact historical question. It may use single-recall or corroborated-recall evidence, but it must never be represented as licensed/verbatim content merely because multiple people remember it.

An exact-item claim requires licensed provenance and a primary source reference. Rights review remains a separate content-governance concern.

Retractions never rewrite or delete earlier assertions. Current projections omit retracted evidence while the audit trail remains intact.

Exam DNA must later consume these evidence classes explicitly rather than assigning the same weight to recalled and licensed items.


## ADR-034 — A simulator preset represents a published ruleset, not an unconditional promise about examination-day operations (accepted, 2026-09-27)
When an examination authority publishes a concrete scheme but also reserves operational flexibility, preserve both.

For NEET-PG 2026, the NBEMS bulletin publishes a five-section A–E scheme with 36 questions and 42 minutes per section while also stating that the actual number of time-restricted sections may vary based on question count and operational feasibility.

The Medical Learning OS therefore stores the five-section structure as the verified published-scheme preset and stores the authority's operational caveat alongside it. Do not delete the caveat merely because it complicates the simulator.

A simulator run pins the exact ruleset ID and caveats used at run creation. If NBEMS later publishes an amendment, create a new ruleset version rather than mutating historical runs.

Fields that are derived rather than verbatim must be identified as such. For the current preset, no time carry-forward is derived from the fixed section timers, prohibition on early advance, and automatic transition after each allotted section time.

## ADR-035 — Exam DNA describes historical evidence before it predicts anything (accepted, 2026-09-27)
Exam DNA begins as an observation system.

It may count and group active PYQ evidence by exact question version, exam occurrence, canonical concept, subject tag and provenance stratum. It may expose breadth and sparse-evidence warnings.

It must keep licensed exact items, corroborated recalls and single recalls separate. Do not compress those evidence classes into an unexplained confidence score.

Historical frequency must not be presented as the probability that a concept will appear on a future examination. The v1 contract therefore sets `predictiveInferenceEnabled=false`.

Absence from the observed PYQ corpus is not evidence that a concept is unimportant or will not appear. Sparse corpus coverage, rights restrictions, recall bias and changing exam blueprints can all distort historical observations.

Any future predictive Exam DNA model requires a separately versioned inference layer, a defined target, historical back-testing, calibration analysis and comparison against simple baselines. Until then, the system reports evidence, not prophecy.


## ADR-036 — Exam timing locks are server-authoritative and derived from scheduled boundaries (accepted, 2026-09-27)
A browser timer is display state, not examination authority.

Every locked-section exam run pins an exact verified ruleset and absolute scheduled section boundaries at creation. Before accepting an answer or review-state mutation, the trusted simulator must first advance the run clock to the supplied authoritative time and close every elapsed section.

A late or stale client cannot extend a section. Reconnecting after several section boundaries closes all elapsed sections at their scheduled end times rather than at reconnect time.

Do not carry unused time into the next NEET-PG 2026 section. Do not permit early section advance or reopening of a closed section for the pinned published scheme.

Answer keys and correctness are absent from live run state. Scoring occurs only after run completion in the trusted layer.

## ADR-037 — Durable exam runs use immutable transitions plus an optimistic current projection (accepted, 2026-09-27)
Persist exam simulation as two complementary layers:
- an append-only transition ledger for auditability and reconstruction;
- a revisioned current-state projection for fast resume.

Every transition carries a request key, expected state revision, immutable event payload and SHA-256 transition fingerprint. Identical retries are idempotent. Reusing a request key with a different transition is an error. A stale expected revision is an explicit conflict rather than last-write-wins.

Completion is a special atomic transition that also creates exactly one immutable receipt pinned to the exact ruleset used by the run.

Browser clients do not directly mutate exam-run tables or ledgers. They act through trusted application services.

Do not start a nominal 180-question full mock unless 180 distinct eligible reviewed/published question versions can actually be assembled. Duplicating a tiny content pool to satisfy the count would create fake exam realism and corrupt subsequent analytics.


## ADR-038 — Separate exam-rule fidelity from content-mix fidelity and content capacity (accepted, 2026-09-27)
A simulator can faithfully reproduce timing, scoring and navigation while still having an unrepresentative question pool. These are different properties and must never be collapsed into one readiness label.

For every full mock, report at least:
- exact pinned ruleset identity and rule fingerprint;
- required unique question count;
- eligible unique stable-question count;
- shortage;
- assembly-policy identity;
- whether an exam-blueprint content distribution has actually been established.

Published versions of the same stable question count once toward capacity. This prevents version history from manufacturing fake inventory.

The current assembly policy may sample distinct reviewed/published questions deterministically from the available pool, but it is explicitly `unstratified-reviewed-pool` with `examBlueprintFidelity=false`.

Therefore, passing the 180-question capacity gate means only that a technically valid full-length mock can be assembled without duplicate stable items. It does not prove that the subject/topic mix mirrors NEET-PG.

Do not expose answer keys through readiness or assembly APIs. Assembly remains a trusted server operation and the browser receives only the readiness summary until a run is actually created.

## ADR-039 — Full-mock run APIs are trusted, revisioned and section-minimal (accepted, 2026-09-27)
A full-mock browser is a client of the exam state machine, not an authority over it.

Start a run only through the authenticated trusted API. The server resolves learner identity, checks the exact ruleset's capacity gate, generates the assembly seed, deterministically restores the seeded question order, creates the absolute section schedule and persists the initial run through the service-only ledger boundary. The browser cannot choose the learner, exam order, clock or answer key.

Expose only the currently open section's question content and response state. Future sections remain undisclosed through the run view, and correctness/answer keys remain absent until the run reaches trusted completion.

Answer and marked-for-review mutations require both a client request ID and expected state revision. Before accepting either mutation, synchronize the server clock so elapsed sections close at their scheduled boundaries. Identical request retries are resolved from the immutable ledger before stale-revision rejection; reusing a request ID for different intent is rejected.

A server-side completion transition derives the answer key from the pinned exact question versions, applies the pinned ruleset scoring, and atomically stores the immutable completion receipt. No client-provided correctness or score is accepted.

The assembly RPC's selected membership is not treated as sufficient ordering evidence because its returned JSON array is lexicographically aggregated. The trusted runtime reorders that selected set using the same server-generated SHA-256 seed before assigning questions to sections. Same seed means same sequence; different seeds can change sequence without changing membership.

Do not expose an early-section-advance endpoint for a ruleset that forbids early advance. Cancellation and GT Autopsy are separate later slices. The full-mock learner launch remains blocked until the content-capacity gate reaches 180 distinct eligible published questions.

## ADR-040 — Scalable content enters through service-only staging, never directly into publication (accepted, 2026-09-27)
Scaling the reviewed QBank requires a separate intake boundary before the canonical learner catalog.

Accept candidate batches into a server-only staging layer first. Staging records the exact manifest and SHA-256 fingerprint, validates structural integrity, stable IDs, exact source/concept references, answer-key integrity and exact normalized-stem duplicates, but does not make any question learner-visible.

Promotion is an explicit second transition. It revalidates against the current locked catalog and may append only:
- new canonical concepts;
- new sources whose rights state is explicitly `unknown`;
- new stable version-1 questions with empty reviews, no publication timestamp and status `in_review`.

Promotion has no publication authority. Medical, References and Rights review remain the existing immutable evidence gates, and publication remains a separate trusted transition after all three gates pass with current fingerprints.

Intake v1 deliberately accepts only `original` and `ai_generated` provenance. Recalled/licensed PYQ evidence belongs in the separate exam-occurrence/PYQ evidence ledger and must not be smuggled through bulk content intake.

Do not let reviewers become content operators merely because they hold a review grant. Intake staging/promotion remains service-role-only until a separate operator authorization model is designed. Reviewers may receive a read-only pipeline-status view so backlog pressure is visible without widening mutation authority.

Exact normalized-stem deduplication is only a mechanical first gate. It does not claim semantic near-duplicate detection, medical quality scoring or blueprint fidelity. Those require later content-quality systems and measured validation.

Use bounded batches (maximum 100 questions in v1), immutable intake events and an explicit abandon transition. This keeps failed or conflicting batches auditable without deleting history and makes throughput measurable as:
staged → promoted/in-review → gate approvals → verified → published.

## ADR-041 — AI may assist review, but only authenticated reviewers create review authority (accepted, 2026-09-27)
Content-review assistance and content-review authority are separate systems.

An AI/source preflight may summarize current source support, flag ambiguity, suggest a conservative rights classification and expose uncertainty. It must remain explicitly non-authoritative.

Preflight evidence may not:
- create or impersonate a reviewer identity;
- record a Medical, References or Rights decision;
- resolve source-rights evidence under another person's identity;
- advance content to `verified`;
- publish content;
- suppress a detected wording/source concern merely to improve throughput.

The reviewer UI may display preflight evidence next to the exact question/source target, but the reviewer must independently inspect the target and submit their own authenticated decision and notes.

If preflight finds a material wording or source problem, preserve it. Do not auto-correct an already promoted immutable question version in place. Use the normal rejection/new-version path when correction is required.

This keeps the useful loop:
AI/source checking → lower reviewer lookup cost → genuine reviewer decision → immutable evidence,
without turning AI confidence into medical truth.

## ADR-042 — Lexical overlap is a preflight signal, not semantic duplicate truth (accepted, 2026-09-27)
Before scaling candidate batches, surface suspiciously similar question stems without turning a heuristic into publication authority.

Use a deterministic token-set overlap report across:
- questions within the candidate batch;
- candidate questions versus the live catalog;
- candidate questions versus other staged batches.

The report is service-only and advisory. It may flag candidates for human/content-operator inspection, but it does not block staging or promotion by itself.

A lexical-overlap value is not:
- proof that two questions test the same concept;
- proof that two questions are medically redundant;
- a medical-quality score;
- an exam-blueprint signal;
- semantic duplicate detection.

Exact normalized-stem duplication remains a hard mechanical rejection in the intake validator. True semantic deduplication remains a later content-quality capability requiring a separately validated method.

This boundary lets the 25-question scale pilot catch obvious paraphrase clones while preserving uncertainty and avoiding an opaque similarity score as truth.

## ADR-043 — Review assist may prefill editable evidence, never the decision (accepted, 2026-09-27)
The main review bottleneck in the first real content pilot was repeated evidence entry, especially Rights review. Reduce clerical work without weakening reviewer authority.

A review-assist packet may provide:
- source-grounding summaries;
- editable draft Medical/References/Rights notes;
- editable source-policy evidence drafts;
- links to the exact source and rights-policy material.

The reviewer UI may copy those drafts into empty text fields only after an explicit click.

Review assist must never:
- choose Approved or Rejected;
- choose a source-rights outcome;
- submit either form;
- overwrite reviewer-entered text;
- create review/source-rights events;
- verify or publish content.

A prefilled note is therefore draft evidence, not a review decision. The authenticated reviewer remains responsible for inspecting the immutable question/source target, editing or discarding the draft, choosing the outcome and submitting it.

This preserves the useful automation boundary:
source-grounded preflight → lower clerical cost → independent human judgment → authenticated immutable evidence.

## ADR-044 — One replayable evidence ledger feeds one learner-state authority (accepted, 2026-09-27)

Medical Learning OS will not allow each learning subsystem to create its own authoritative mastery state.

Canonical ownership:
- canonical concepts/content/exam evidence describe the object being learned/tested;
- immutable versioned learning events describe what the learner actually did;
- the Preparation Digital Twin owns inferred learner-concept state and uncertainty as a rebuildable, versioned projection;
- Memory Engine contributes retention/forgetting estimates;
- Mistake Intelligence contributes error/misconception/confusion hypotheses with confidence;
- Study Now owns the next-action decision and its policy receipt;
- Adaptive Teaching owns intervention selection after a target is chosen;
- QBank, NeuralVault, mocks, image/clinical engines and AI are actuators/evidence producers;
- analytics is derived and cannot silently become another state authority.

Consequences:
1. No subsystem may introduce a second independent `mastery`, `weakness` or `recommended_action` truth without an explicit ADR.
2. Learner-state projections must be rebuildable from retained evidence and carry model/projection version plus uncertainty/evidence sufficiency.
3. Recommendation decisions must record enough state/policy context to be evaluated later; the recommendation itself is not evidence that the learner needed it.
4. Intervention effectiveness must be measured with later retention/transfer outcomes where feasible, not only immediate accuracy or engagement.
5. Existing `question.answered` v1 history is preserved. New event vocabulary is additive/versioned; historical events are not rewritten for naming consistency.
6. AI can assist classification, explanation, generation and teaching but cannot own durable learner state, medical truth or review authority.
7. PostgreSQL/Supabase remains the authoritative persistence boundary. Future graph/search/analytics stores are rebuildable projections unless a later ADR explicitly changes authority.
8. Database evolution is forward-only from the repository's current timestamped migrations. Old planning sketches must not renumber or replace deployed history.

This ADR does **not** authorize M07c probabilistic mastery inference before evidence-sufficiency/calibration rules and validation data exist. It also introduces no production schema change by itself; implementation remains milestone-gated.

## ADR-045 — One learner ledger means one canonical replay contract, not one giant table (accepted, 2026-09-27)
ADR-044 requires one replayable learner-history authority. Do not satisfy that requirement by prematurely collapsing every modality, policy decision and mutable application row into one generic physical table.

Introduce a versioned canonical replay surface over evidence stores that already have clear semantics. Version 1 maps:
- `question.answered` from immutable attempt receipts as `observation`;
- `memory.rating` from explicit learner self-report as `self_report`;
- `study.recommendation_generated` from Study Now recommendation receipts as `policy_decision`.

Every emitted event carries a stable event key, exact source table/id, recorded/occurred time, canonical concept/question references when available, session reference and source-specific payload.

The stream is:
- service-only;
- read-only;
- deterministically ordered by persisted record time plus event key;
- cursor-paginated;
- explicitly non-authoritative for mastery, forgetting, ability or confidence inference.

Do not force currently unmapped data into the stream merely to increase coverage. In particular:
- mutable `study_sessions` are not session events;
- mutable NeuralVault annotations are learner-owned content, not immutable learning evidence;
- scheduler decision events remain a dedicated policy-decision ledger until a canonical event-family mapping is accepted;
- raw exam-run transition events remain outside until their modality semantics are normalized.

Physical evidence stores may remain specialized. A source becomes part of the canonical learner ledger only after a versioned adapter defines its semantics, traceability and replay behavior.

Current integrity caveat: several pre-ADR evidence tables are application-append-only but do not yet have database UPDATE/DELETE guards. Do not add blanket DELETE blockers until the privacy deletion/de-identification path is defined. Source hardening and privacy purge semantics must be designed together.

## ADR-046 — Future Capability Kernel is a set of seams, not a speculative subsystem (accepted, 2026-09-28)
Medical Learning OS should maximize future optionality while minimizing present infrastructure.

The durable Learning Core remains:
- canonical medical knowledge/content;
- canonical learner evidence and replay;
- Preparation Digital Twin projections;
- Memory and Mistake systems;
- Study Now;
- Adaptive Teaching;
- QBank/NeuralVault/exam/clinical/multimodal actuators;
- analytics and validated research projections.

Technology-specific intelligence, agent, interoperability, identity, trust and cryptographic systems stay outside that core behind small semantic contracts when they earn their complexity.

The first Future Capability foundation is deliberately limited to:
- deterministic canonical serialization + digest metadata;
- a small vendor-neutral capability vocabulary;
- versioned ActionEnvelope / ActionReceipt validation.

Domain code should name stable capabilities such as `learning.study.recommend` rather than vendor/framework names.

Future actors may include humans, system services, institutions or bounded agents, but no actor gains arbitrary database-write authority. Canonical mutation must continue through authorization/policy → domain command → validation → transaction → canonical event/state → receipt.

Do not create unused provider classes merely because a future technology is imaginable. Introduce provider/runtime interfaces when a real implementation boundary exists or replacement cost is material.

Explicitly inactive today:
- commercial/frontier AI SDK dependencies;
- autonomous agent runtime, multi-agent runtime or swarms;
- MCP/A2A servers or protocol-specific internal architecture;
- blockchain/Web3/token/wallet infrastructure;
- ZK proving infrastructure;
- DID/credential-wallet infrastructure;
- production signing keys or signing service;
- post-quantum runtime/libraries.

Activation requires a concrete product, security or interoperability requirement that justifies cost, risk, operational burden and vendor dependency. Basic learning must continue if every optional provider is unavailable.

## ADR-047 — New attestable artifacts use explicit canonicalization/digest profiles; historical hashes are never rewritten (accepted, 2026-09-28)
New integrity-aware contracts may use the shared `canonical-integrity` primitive.

Current profile:
- `profileVersion=1`;
- `canonicalizationAlgorithm=JCS-RFC8785`;
- `digestAlgorithm=SHA-256`.

For supported JSON-domain values:
same logical value → same canonical bytes → same digest, independent of ordinary object property insertion order.

Digest envelopes carry the profile and algorithms with the digest. Unsupported profiles fail closed.

This does **not** migrate, recompute or reinterpret historical fingerprints already stored by content review, exam rules, intake manifests, recommendation policies, NeuralVault or other existing systems. Their historical semantics remain authoritative for those records.

Stable domain/artifact identity must remain independent of any future signature, proof or ledger witness. A later signature/proof layer may bind to a digest, but changing signing/proof technology must not change the underlying artifact identity.

No production signing key, proof system, blockchain anchor, credential system or post-quantum primitive is introduced by this ADR.

## ADR-048 — Learner evidence is append-only in normal operation but erasable through one explicit privacy transaction (accepted, 2026-09-28)
Append-only evidence and privacy rights are both invariants. Neither overrides the other.

Normal operation:
- observed learner evidence, memory self-report, Study Now recommendation receipts, scheduler decision evidence and experiment assignment evidence cannot be UPDATEd or DELETEd;
- exam transition/completion ledgers remain immutable;
- mutable application state such as sessions, revision projections, bookmarks and personal annotations remains mutable under its existing domain rules.

Privacy erasure:
- one service-only transaction may DELETE learner-scoped data across the complete registered privacy scope;
- the transaction uses a narrow transaction-local DELETE bypass that is opened only inside the erasure function and explicitly closed before receipt creation;
- UPDATE remains forbidden even during erasure;
- deletion order respects foreign-key dependencies;
- the function fails closed if any future public table with a `learner_id` column is not mapped into the current privacy scope;
- the function verifies that zero scoped rows remain before returning success.

The durable erasure receipt must not retain learner ID, learner hash/digest, subject ID or other learner-derived identifier. It stores only a random erasure receipt ID, scope/contract version, coarse reason class, total row count and completion time.

Erasure v1 deletes product data only. Supabase Auth user deletion and auth-session/token revocation are separate application/admin operations. For account closure, revoke sessions first, erase product data second, then delete the Auth user. Do not assume deleting `auth.users` first is sufficient; current foreign keys/immutable ledgers intentionally make that fail closed.

De-identification is not implemented in v1 because there is no current population-research store whose retention benefit justifies the additional privacy complexity. If de-identified research retention becomes necessary, define it separately with re-identification risk analysis and explicit retention policy.

Database evolution rule: any new learner-scoped table must update the privacy scope in the same change. A migration that introduces personal learner storage without an erasure mapping is incomplete.

## ADR-049 — Digital Twin inference activates through preregistered evidence gates, never by implementation availability (accepted, 2026-09-28)
M07c probabilistic learner-state inference must not become authoritative merely because a model can be trained or a prediction can be computed.

Every candidate model must use a locked preregistration plan before evaluation. The plan identifies:
- model/version;
- observed target contract;
- baseline comparator;
- evidence-sufficiency criteria;
- validation metrics and pass thresholds;
- claim scope (knowledge, retention, transfer);
- uncertainty/missingness/subgroup evaluation requirements.

Thresholds are **not global constants in the platform**. They are preregistered per candidate before seeing evaluation results, then evaluated deterministically. This avoids both false precision and post-hoc moving of success criteria.

The activation gate has only three outcomes:
1. `blocked` — no inferred learner-state use;
2. `shadow_only` — hidden/non-authoritative predictions may be generated for prospective validation but may not affect learner UI or Study Now;
3. `eligible_for_controlled_experiment` — a separately governed randomized/controlled policy experiment may consume the pinned model version.

The gate can never authorize general production. General production use requires a later explicit governance decision after prospective evidence. The model never owns Study Now policy authority.

Retention or transfer claims require corresponding observed outcome contracts. A model may not infer transfer from recall-only evidence merely because its internal representation supports such a score.

Prospective experiment eligibility additionally requires prospective shadow completion, preregistered prospective metrics, subgroup guardrails, rollback/monitoring plans, a pinned model version, and intervention-attribution readiness.

The gate itself introduces no learner-state table, no mastery score, no model training pipeline and no production prediction. It is a safety/validation contract only.

## ADR-050 — AI review may authorize internal testing but never production publication (accepted, 2026-09-28)

The user authorized Medical Learning OS to perform Medical, References and Rights review autonomously until enough questions exist to exercise the exam-testing path, unless the user explicitly takes review back over.

This creates a separate evidence class rather than weakening or impersonating the human-review system.

AI-test review:
- is recorded in `content_ai_test_review_events` and `content_ai_test_source_rights`;
- identifies the reviewer principal, policy, model label, notes, target/source fingerprint and timestamp;
- is immutable after recording;
- is available only through service-role trusted functions;
- may make an original/AI-generated `in_review` item eligible for **internal simulator testing** after all three AI-test gates are current and approved;
- cannot change the question to `verified` or `published`;
- cannot write human `content_review_events`;
- cannot create production `source_rights_events`;
- cannot grant itself browser or production publication authority.

Production learner content remains governed by the existing human Medical/References/Rights evidence and separate trusted publication transition.

The simulator therefore has two distinct readiness contracts:
- production readiness: human-reviewed, published content only;
- internal-test readiness: production-published content plus explicitly AI-test-reviewed content.

An internal-test-ready mock is not evidence of production content quality or exam-blueprint fidelity.

Autonomous content prioritization should target NEET-PG and INI-CET value. Verified Exam DNA/PYQ evidence has first priority when it exists. When it does not exist, use transparent heuristics such as canonical coverage gaps, prerequisite/clinical-transfer value and source-cluster efficiency, while never inventing exam frequency or PYQ provenance.


## ADR-051 — Versioned media is canonical content, not an attachment field (accepted, 2026-09-28)

The user selected breadth-first remaining content and immediate image-based radiology/pathology expansion.

Do not add arbitrary image URLs directly to question stems or create a second visual-QBank truth store. Introduce a versioned `MediaAsset` domain object and explicit question-media links.

Phase-1 assets bind exact bytes (SHA-256), dimensions, delivery reference, modality, source/provider/original identifier, copyright/licence/rights evidence, diagnosis evidence and review state. Annotations are separately versioned so corrected regions never silently rewrite prior learner interactions.

Blind-first-look is a product/content invariant: pre-answer learner payloads must not expose diagnosis evidence, source/licence metadata, review metadata or ground-truth annotations.

Start with JPEG/PNG/WebP and simple hotspot/bbox/polygon annotations. DICOM, whole-slide pathology, video and advanced imaging are deferred until measured use justifies them.

This foundation does not make an image medically verified or production publishable. Production authority remains separate from AI assistance and from the internal-test lane.


## ADR-052 — Media reuses content review authority and requires normalized image rights (accepted, 2026-09-28)

Do not create a separate medical/reference/rights authority for images. Existing question review events remain authoritative; when a question links media, each gate fingerprint expands to include the exact media material relevant to that gate.

Backward compatibility is mandatory: text-only questions keep the historical fingerprint shape exactly. Adding or changing a media link, exact image bytes, diagnosis evidence, source identity, rights metadata or linked annotation invalidates the applicable current review fingerprint rather than silently reusing old approval.

Image reuse rights must be machine-checkable. Media source records therefore carry `rightsStatus = unknown | owned | licensed | public_domain` in addition to human-readable licence/evidence text. `citation_only` is not sufficient to display/reproduce an image asset and is deliberately excluded.

Browser roles never query canonical media tables directly. Learner delivery goes through a trusted API and a narrow prompt projection that cannot expose diagnosis evidence, rights/provenance metadata or annotations before answer submission.


## ADR-052 — Internal simulator uses a separate authorization and assembly lane (accepted, 2026-09-28)

The 180-question internal simulator pool contains AI-test-reviewed content that is intentionally not production-published. Therefore the production simulator start boundary must remain published-only.

Decision:
- Keep `POST /exam-simulator/runs` on `exam_mock_readiness` + `exam_assemble_mock`.
- Add `POST /exam-simulator/test-runs` for engineering validation only.
- Authorize the test route only from server-verified Supabase Auth `app_metadata.medical_learning_os_internal_tester === true`; never use user-editable metadata.
- Mark every such run `testingOnly=true` and `productionEquivalent=false`.
- Re-check the current authorization grant on every read/mutation of a test run so revocation is effective immediately.
- A production start must not silently resume an internal-test run, and a test start must not silently adopt a production run.
- Reuse the same locked-section state machine, immutable run ledger, scoring path and safe media projection so the engineering test exercises real simulator mechanics without creating a second simulator implementation.

This is a test-access boundary, not a content publication shortcut. AI-test review remains structurally separate from human Medical/References/Rights review and cannot make learner-facing production content eligible.


## ADR-053 — Exam abandonment is a receipt-free terminal state (accepted, 2026-09-28)

A learner who intentionally exits an in-progress mock must not be represented as having completed a scored exam.

Decision:
- keep the persisted terminal status `cancelled` already supported by the exam ledger;
- represent learner-initiated exit with structured termination reason `user_abandoned`;
- close the currently open section at the trusted server timestamp and retain answers/review flags already recorded;
- set no completion timestamp and create no completion/scoring receipt;
- prohibit subsequent answer/review writes to the cancelled run;
- keep request-id idempotency and optimistic revision checks identical to other exam mutations;
- re-check internal-test authorization before allowing a testing-only run to be cancelled;
- do not let browser clients claim `operator_cancelled`; that reason is reserved for a future trusted operator boundary.

Natural timer completion wins over abandonment. Once the server clock has completed the exam, the client cannot retroactively convert it into a cancellation.

This preserves the distinction between **attempt evidence** and **exam completion evidence**, which GT Autopsy and later analytics must respect.


## ADR-054 — GT Autopsy v1 is descriptive before it is inferential (accepted, 2026-09-28)

The first GT Autopsy must use evidence the simulator actually records today rather than pretending the platform already observes active attention, confidence, calibrated item difficulty, fatigue or error causality.

V1 therefore:
- exists only for a genuinely `completed` run with an immutable scoring receipt;
- fails closed if recomputed final response totals disagree with the trusted receipt;
- reports result totals, section performance, canonical primary-concept observations and visual-question outcomes;
- reconstructs answer-change behavior from immutable `answer.set` events and reports exact score impact under the pinned scoring scheme;
- returns at most five descriptive remediation candidates based on observed incorrect/unanswered questions;
- labels those candidates as non-causal and non-inferential.

V1 must not estimate mastery, fatigue, confidence calibration, preventable lost marks or root causes. Those require new telemetry and/or validated models.

A cancelled run has no GT Autopsy because it has no completion/scoring receipt. Future partial-run analytics, if useful, must be a differently named contract rather than silently treating abandonment as a completed GT.

GT Autopsy is a read projection over canonical exam-run state/events/content. It does not own learner state. Future Digital Twin updates must consume explicitly defined exam-evidence events rather than treating an analytics report as evidence itself.


## ADR-055 — Exam Mode is a server-controlled shell, not a second exam engine (accepted, 2026-09-28)

The browser must not duplicate section-transition, timing, scoring or test-content authorization logic.

Exam Mode therefore:
- renders only the current section returned by the trusted exam API;
- allows navigation among questions inside that current section;
- has no early-next-section or reopen-closed-section command;
- derives the visible countdown from a server timestamp plus the server-scheduled section deadline, while the server remains authoritative;
- autosaves answers and review flags through revisioned, idempotent mutations;
- treats revision conflicts or expired sections by refreshing server state rather than forcing a client transition;
- uses the same signed blind-first-look media projection as the QBank;
- calls the separate test-readiness/test-start routes only for the internal engineering lane, which still requires server-side authorization;
- shows GT Autopsy only after a completed run and shows no score/autopsy after cancellation.

This keeps one exam runtime/state machine across production and engineering validation. Browser code is replaceable presentation/orchestration, not exam truth.


## ADR-056 — Intelligence providers execute bounded tasks; learning policy remains outside the provider (accepted, 2026-09-28)

M09 begins with the smallest provider boundary that protects replacement cost without turning the Learning Core into an AI framework.

Decision:
- identify work by semantic Medical Learning OS capability, not vendor/model API names;
- `learning.teaching.render` means a teaching action has already been chosen by trusted learning policy and needs bounded rendering/execution;
- bind each request to a versioned instruction set and output contract;
- pass only explicit structured input and explicit grounding references needed for the task;
- never treat provider conversation/thread memory as canonical learner state;
- require structured provider-attributed results with normalized usage/cost and error fields;
- for required-grounding tasks, returned citations must be drawn only from the grounding references supplied to that task;
- keep Study Now/Adaptive Teaching policy, medical truth, learner evidence, inferred Digital Twin state and publication authority outside the provider;
- do not add a model router, prompt database, run ledger, vendor SDK, agent runtime or fallback orchestration until an active product task and evaluation contract require them.

The v1 citation rule proves **reference containment**, not claim-level factual completeness. A provider citing an allowed source does not prove that every medical claim is supported. Grounded teaching therefore needs a separately validated output/claim contract and evaluation set before learner-facing provider execution is enabled.

Provider failure must remain fail-soft: deterministic study, scoring, revision, canonical explanations and other non-AI learning paths must continue without provider availability.


## ADR-057 — Grounded AI teaching must fail closed to canonical teaching (accepted, 2026-09-28)

A provider may render an intervention already chosen by Adaptive Teaching, but provider prose is never trusted merely because it is fluent or cites an allowed source.

Decision:
- require a capability-specific `grounded-teaching-output@1` rather than free-form tutor prose;
- bind output to the exact concept and teaching action selected upstream;
- require claim-level citations for every ready medical teaching claim;
- require misconception repair to address the exact observed learner belief through explicit correction + discriminator claims;
- impose conservative versioned verbosity ceilings so a model cannot convert a micro-remediation into an essay;
- allow explicit abstention for insufficient grounding or medical uncertainty;
- evaluate deterministically before learner delivery;
- fall back to reviewed canonical teaching content on provider absence, failure, rejection, abstention or evaluation failure;
- never expose invalid provider output as a partial success.

Reference containment is necessary but insufficient for medical correctness. A citation does not prove that the claim is supported by the cited source. Real provider activation therefore remains gated by a curated semantic medical-teaching evaluation set.

During implementation, the canonical JSON array-index validator was found to be incorrectly double-escaped. Fixing that foundational integrity bug is part of this slice because M09 contracts contain normal arrays and cannot be reliably evaluated otherwise.


## ADR-058 — Ship deterministic teaching before provider-generated teaching (accepted, 2026-09-28)

The first learner-facing use of the grounded-teaching contract is reviewed canonical content, not a live model.

Decision:
- on a server-scored incorrect answer, choose only `concise_explanation` unless stronger mistake evidence exists;
- do not infer a misconception from one wrong answer;
- reuse the exact reviewed/published explanation and canonical source identities;
- persist the teaching decision and exact structured teaching payload in the immutable answer receipt;
- render the structured block in the learner UI when valid, with legacy explanation fallback for old/non-conforming receipts;
- do not create an extra teaching block after correct answers merely to increase interaction;
- never truncate or rewrite medical content to force it under a contract limit; fail soft to the existing reviewed path instead.

This gives the future AI provider a real bounded job to improve while proving that the core teaching loop remains functional with zero AI availability.


## ADR-059 — Provider qualification requires human semantic medical evaluation (accepted, 2026-09-28)

Structured output, citation containment and schema validity are necessary but insufficient for medical tutoring.

Decision:
- maintain a curated semantic teaching evaluation set grounded in human-reviewed/published canonical content;
- include both facts that must be preserved and dangerous/incorrect claims that must not appear;
- require explicit human review of medical correctness, correction of the observed learner error and unsupported claims;
- combine deterministic grounding/verbosity checks with human semantic grounding review rather than replacing one with the other;
- make provider qualification conjunctive: one failed required dimension means the case fails;
- give bootstrap sets no production-qualification authority;
- broaden evaluation coverage across specialties, modalities and teaching actions before production provider delivery.

This prevents a fluent, well-cited but medically wrong explanation from passing merely because its JSON shape and source IDs are valid.


## ADR-060 — Provider evaluation cannot promote itself to production (accepted, 2026-09-28)

A model/provider evaluation runner is useful only if it cannot become an accidental deployment authority.

Decision:
- execute semantic teaching cases through the same provider-neutral M09a boundary used by future product calls;
- run M09b deterministic checks before any human semantic review;
- isolate provider failures per case and preview canonical fallback instead of aborting the suite;
- do not permit human pass records for a case that failed deterministic acceptance;
- bind every human semantic review to the exact evaluation-set case and provider-run reference;
- compute bootstrap verdict conjunctively, never by averaging medical failures against good cases;
- keep `productionQualified=false` even if every bootstrap case passes;
- add production qualification only in a separately versioned policy after broader specialty/modality coverage and explicit acceptance criteria are established.

This makes provider testing useful without letting the test harness become a hidden model router or deployment switch.


## ADR-058 — Broaden provider evaluation before adding a production model (accepted, 2026-09-28)

The six-case bootstrap is too narrow to justify a medical teaching provider because it is mostly one infectious-disease cluster and exercises only concise explanation.

Decision:
- preserve that bootstrap unchanged as the first human-reviewed semantic anchor;
- add a separate schema-v2 development breadth set rather than relabel AI-test content as human-reviewed gold;
- exercise every current grounded-teaching action before provider activation;
- test multiple textual task representations and specialties;
- require explicit observed-belief evidence for misconception-repair cases;
- preserve human semantic review as the authority for medical correctness, actual source support and unsupported-claim detection;
- keep all breadth-set outcomes non-authoritative for production provider qualification;
- defer visual/multimodal provider qualification until the provider input contract can carry media explicitly.

This prevents a provider from appearing safe because it performs well on a tiny homogeneous text set.


## ADR-061 — Visual performance enters the canonical evidence stream before visual inference (accepted, 2026-09-28)

M10b must not create a parallel multimodal mastery store.

Decision:
- represent a completed visual task as versioned observed evidence bound to the exact media, question and concept versions;
- distinguish detection, localization, description, interpretation and discrimination because they expose different perceptual failures;
- preserve the learner's observable response, latency and help use separately from trusted evaluation;
- allow localization overlap metrics only for localization tasks;
- project incorrect/partial/unanswered visual interactions into descriptive Mistake observations without assigning a causal error phenotype from one event;
- expose visual evidence to Study Now as a non-authoritative signal while inferred mastery remains owned by the Preparation Digital Twin after validation;
- persist through the existing canonical learner-event architecture rather than introducing a multimodal evidence database.

This keeps the multimodal loop aligned with the system rule: interaction → evidence → validated inference → policy, never interaction → invented mastery.

## ADR-062 — Human semantic review is bound to the exact provider output (accepted, 2026-09-28)

A reviewer must never approve a movable label such as a provider run ID while the actual teaching output can change underneath it.

Decision:
- new M09c provider-evaluation runs are contract v2;
- every deterministic-pass case computes a canonical JCS/RFC-8785 + SHA-256 digest over the exact evaluation case, provider attribution, provider output and citation set;
- schema-v2 human semantic reviews must carry that exact digest;
- finalization rejects stale, substituted or legacy unbound reviews for v2 runs;
- blocked/provider-error cases receive no human-review target;
- historical v1 review contracts remain parseable, but they cannot satisfy a v2 target-bound run;
- this integrity mechanism does not grant production qualification or replace human medical judgment.

This reuses the existing canonical-integrity primitive and makes the future review trail auditable without adding a signing service, blockchain, model vendor or new infrastructure.

## ADR-063 — Visual MCQ evidence enriches the canonical scored attempt; it does not create a second answer authority (accepted, 2026-09-28)

A visual single-best-answer question is still a question attempt. Its image-specific evidence should add perceptual context without splitting correctness, scheduling or mistake history into a parallel scoring system.

Decision:
- the authenticated client submits only response intent: request key, current position, option ID, exact prompt-media version, help use and optional intervention reference;
- the server derives the question, primary concept, answer key, correctness, timestamp and latency from the owned session plus canonical catalog;
- the normal immutable `question.answered` attempt remains the authoritative scored retrieval event used by revision, QBank and existing mistake evidence;
- a separate `media.interaction.completed` observation is then attached to that attempt and exact media version;
- the visual observation is explicitly non-authoritative for mastery and cannot overwrite the scored attempt;
- retry identity is anchored in the persisted attempt receipt, so changing media/help/intervention under the same request key is rejected;
- production learners may use only published visual questions; current AI-test-reviewed `in_review` content is restricted to the existing internal tester principal;
- this first route supports only deterministic detection/SBA scoring. Localization requires geometry + annotation evaluation, while free-text description/interpretation requires a separately validated semantic grading contract.

This keeps one canonical answer truth while allowing multimodal evidence to compound around it.

## ADR-064 — Visual task type is immutable review-bound content metadata (accepted, 2026-09-28)

The same image can test detection, localization, description, interpretation or discrimination. The client must never infer which cognitive task is being assessed from the presence of media.

Decision:
- store the visual interaction task as an immutable canonical content profile bound to the exact question version + prompt-media version;
- permit profile creation only while the question is `in_review`;
- include the profile in learner media prompts only as an explicit versioned descriptor;
- include the same profile inside Medical, References and Rights media review targets so changing task semantics changes the review fingerprint;
- prohibit browser-side or post-publication task reclassification;
- keep one v1 interaction profile per question version; richer multi-step visual tasks require a later versioned contract rather than overloading this field.

This makes visual-task semantics part of reviewed content, not UI behavior or analytics inference.


## ADR-065 — Source-grounded verification is demand-driven and non-authoritative (accepted, 2026-09-28)

A scalable content operation must reduce repeated source hunting without allowing an AI, parser or source packet to become medical publication authority.

Decision:
- reuse the existing canonical source identities, content intake, authenticated Medical/References/Rights review and trusted publication gate rather than creating a second content system;
- treat textbooks, guidelines, regulators, official exam authorities and PYQ evidence as versioned evidence sources attached to canonical medical concepts, never as independent knowledge trees;
- create atomic **claim candidates** only when a question/concept requires them instead of pre-extracting entire textbooks;
- bind every source-support assessment to the exact source version, structured locator and content digest;
- keep historical exam-answer evidence separate from current medical recommendations;
- use deterministic source-authority rules and routine/focused/expert routing only to prioritize human review effort;
- every source-grounded verification packet remains explicitly non-authoritative, requires the existing production human review gates and has no publication capability;
- reuse `content.source.inspect` and `content.review.propose` provider-neutral capabilities rather than adding a model-specific content engine;
- recognize `citation_only` as a resolved rights posture distinct from a license to reproduce source content;
- defer persistent claim/passage/packet tables until a controlled batch shows that evidence reuse and triage materially reduce review work enough to justify the additional data model.

This preserves the governing invariant: **automation assembles evidence; governed reviewers decide production medical content**.


## ADR-066 — Claim-first inspection precedes shared decision persistence

The References workspace may group identical canonical claim/evidence bindings, but a grouping is not a human approval and cannot approve dependent questions. The seven-question pilot demonstrates source reuse, not repeated claim reuse. Match packets to current queue concept/source versions; withhold mismatches and discard failed loads. Preserve per-question scrutiny of wording, scope, answer and explanation. Use the existing immutable human review records for question decisions. Do not add a parallel approval store before measured review-time/correction-rate evidence satisfies ADR-065.

## ADR-067 — Review workflow timing is experimental process evidence, not reviewer or publication authority (accepted, 2026-09-28)

M02c cannot justify persistent claim/passage infrastructure from source-reuse counts alone. The next decision needs observed human review effort and correction signals.

Decision:
- record workflow timing only after an authenticated human review receipt already exists;
- derive reviewer/question/gate/target identity from the immutable review event, never from browser-supplied reviewer identity;
- keep timing receipts append-only and service-only;
- measure both foreground-active time and elapsed wall time because source inspection may occur in another tab; treat them as lower/upper operational bounds rather than exact labor time;
- activate the first measurement only through an explicit reviewer-selected matched pilot: seven CO questions with claim-first References inspection versus seven ASA fasting questions using standard References review;
- classify the comparison as descriptive and non-randomized, not causal;
- use rejection rate only as a correction-needed proxy, not a reviewer-quality score;
- never use timing or workflow measurements to approve/reject content, rank reviewers, infer medical competence, alter reviewer grants or change publication eligibility;
- do not persist shared human claim approvals until the measured workflow shows a useful effort reduction without an unacceptable correction signal.

This converts ADR-065/066 from architectural intuition into a measurable go/no-go experiment while preserving human review authority.


## ADR-068 — Historical exam reconstructions are evidence objects, not learner questions (accepted, 2026-09-28)

Historical recalled PYQ evidence should not be forced into a current learner-facing question version merely because the first Exam DNA ledger was question-version keyed. Doing so can smear a current guideline/source version backward onto an older examination and create false provenance.

Decision:
- verify the exam occurrence itself from an official exam authority before attaching any recalled evidence;
- represent a non-licensed historical recall as a nonverbatim reconstructed-item evidence object, not as copied question stem/options and not as a production QBank item;
- link the reconstructed item directly to the canonical medical concepts it demonstrably tested;
- preserve recall-source URLs and source-lineage status separately from medical-truth verification;
- treat multiple websites repeating the same recall as `single_recall` unless genuinely independent recall lineage is established; source count alone never upgrades corroboration;
- keep historical reconstructed-item events append-only, retractable and service-only;
- retain the existing question-version evidence path for lawful licensed exact items and other cases where an exact canonical question version is genuinely the evidence target;
- let Exam DNA aggregate both evidence families descriptively while keeping predictive inference disabled and surfacing sparse/lineage uncertainty;
- verify historical medical plausibility against authoritative guidance applicable to the exam era without turning that guidance into proof that the recalled item itself existed.

This preserves the distinction between **what an exam appears to have tested**, **what current medical guidance says**, and **what learner-facing content should teach now**.


## ADR-069 — Delayed retrieval is observed before forgetting is inferred (accepted, 2026-09-29)

Memory, Study Now, scheduling and the Preparation Digital Twin cannot be validated from immediate correctness alone. The system needs a canonical way to connect an exposure to what happened later without prematurely converting sparse beta history into a forgetting model.

Decision:
- derive delayed-outcome observations from the existing immutable attempt, memory-rating, recommendation and schedule-decision evidence rather than creating a competing learner-history ledger;
- for each origin attempt, treat the **first later retrieval of the same exact question version** as the next same-item outcome, because later outcomes after another same-item exposure are already affected by that intervening exposure;
- preserve exact elapsed time instead of discretizing observations into a single retention label;
- report coverage at 1/7/30/90/180-day thresholds only as data availability, not as mastery or proof of retention;
- treat a later different-question attempt on the same canonical concept only as a transfer **candidate**, and preserve the number of intervening same-item retrievals;
- do not call a transfer candidate validated transfer until future item metadata establishes novelty/comparability and a preregistered protocol defines acceptable contamination;
- keep the projection service-only, read-only, rebuildable and explicitly non-causal;
- do not estimate half-life, forgetting probability, mastery or intervention effect until sufficient delayed evidence and validation rules exist;
- let missing delayed coverage remain visible and block model promotion rather than filling the gap with synthetic labels.

This creates the measurement bridge needed for M05d scheduler validation, M07c Digital Twin inference, M09 intervention evaluation and M11 research without granting any of them premature authority.


## ADR-070 — Retention probes require distinct reviewed items before activation (accepted, 2026-09-29)

A retention study becomes misleading if the platform creates its own outcome merely by resurfacing the original item early or by treating a revised version of one question as a novel probe.

Decision:
- structural retention-probe readiness is computed from the reviewed canonical catalog before any probe protocol can activate;
- a valid alternate-item opportunity requires at least two **distinct question identities** sharing the same primary canonical concept; multiple versions of one question do not count;
- an in-review alternate is visible as pending capacity but cannot enter learner research until the normal Medical, References and Rights gates are complete and the item is published;
- same-item delayed retrieval remains valid descriptive retention evidence through M11a, but M11b may not pull the original item forward merely to manufacture a research observation;
- shared primary-concept identity is necessary but not sufficient for transfer or equivalent-probe validity; novelty, comparability and contamination rules require a later preregistered protocol;
- protocol horizons, assignment logic, outcome metrics and stop criteria must be fixed before the first protocol-governed probe assignment rather than chosen after outcomes are visible;
- readiness reporting is service-only and has no scheduling, publication, mastery or experiment-start authority;
- no arbitrary population threshold is frozen before the platform has enough reviewed alternate-item content to support a defensible protocol design.

This preserves the separation between **content readiness**, **research design**, **learner scheduling**, and **inference authority**.

## ADR-071 — Gap-sized connected content, not inventory growth (accepted, 2026-09-29)

The latest user instruction asks for notes and concepts in the quantity needed for app connections and continuous testing. With 180 simulator items already available, the next gap is reuse of existing canonical concepts, not another breadth batch.

- Add two alternate-question candidates and two note candidates using existing concepts. Reuse the published anaphylaxis note without rewriting it.
- Preserve primary assessment versus secondary/context roles. A secondary link never manufactures evidence of knowledge or a valid alternate pair.
- Keep subject views unrestricted in cardinality, but require meaningful clinical mapping; a synthetic 19-tag regression test is not 19-subject medical coverage.
- Keep source, question and note review/publication independent. New WHO source rights remain unresolved.
- Add dependency-free authoring checks to existing CI; do not buy monitoring or invent learner attempts to make readiness appear green.
- This targeted pilot follows the new quantity-as-needed instruction, not the earlier 25-question minimum for autonomous simulator inventory batches. That inventory policy remains unchanged for its original scope.
- Canonical notes keep the existing single-concept storage contract. Cross-concept relationships use existing question concept roles; no speculative graph store or many-concept note migration is required here.

See `CONNECTED_LEARNING_PILOT.md`. Research activation, item comparability and the remaining authenticated Study Now acceptance gate remain separate.


## ADR-072 — Human review attestation may batch receipts, never judgments (accepted, 2026-09-29)

Per-target immutable review evidence is necessary, but forcing a human to repeat identical navigation and submission mechanics for every gate/item creates avoidable operational burden. The optimization must remove interface overhead without converting AI preflight into medical authority.

Decision:
- an authenticated reviewer may submit multiple judgments in one atomic transaction only when each exact target and each item-level decision/note are explicitly visible in that human session;
- a full-question bundle may fan one explicit reviewer attestation into separate Medical, References and Rights receipts only when the reviewer currently holds all three grants, the question has no prior review event, source-rights prerequisites are satisfied and each gate retains its own note and independently computed target hash;
- a References batch may submit seven item-level decisions/notes together, but it cannot supply or infer those decisions automatically;
- batch failure, stale targets or authorization drift must roll back the whole batch rather than leave partial approvals;
- human identity is always derived from the authenticated server-side session, never supplied by browser payload;
- review-assist/source packets may prefill editable evidence notes but cannot choose a decision, assert human inspection or publish content;
- batch/full-review shortcuts never include publication authority;
- measured experiments must not use the full three-gate shortcut inside their References arms because that would contaminate the workflow comparison.

This permits **human judgment compression** while prohibiting **human authority substitution**.


## ADR-073 — Review judgment is required; handwritten input is not (accepted, 2026-09-29)

Production medical review was becoming an operational bottleneck because the interface coupled reviewer judgment to repetitive text entry and one-target-at-a-time submission.

Decision:
- preserve Medical, References and Rights as independent production review claims;
- remove free-text entry as a requirement for ordinary question and canonical-note decisions;
- use server-generated structured audit notes with explicit decision/reason codes;
- allow one-click per-target approve/reject, select-many batches, and master approve/reject for the current gate;
- require master actions to carry an explicit human inspection attestation and exact-count confirmation;
- keep every target's immutable review event and gate-specific target fingerprint even when submission is batched;
- make batch writes atomic so target drift or one invalid target cannot leave a partially approved set;
- never grant review actions publication authority;
- preserve a tightly scoped all-three-gates shortcut only for one exact, previously unreviewed question with complete review-assist evidence, current source rights and all three reviewer grants;
- do not introduce concept review while concepts remain structural IDs/labels/tags rather than versioned medical claims;
- keep AI review assist proposal-only in production until a separately versioned qualification policy passes prospective validation;
- a future AI reviewer must use the same exact-target/fingerprint/evidence boundaries and cannot self-review content it authored.

Rationale:
the safety value comes from independent evidence-backed judgment and immutable target binding, not from typing a paragraph into every form. This reduces reviewer burden without collapsing the review authority model and creates a clean migration path toward AI-first, human-on-exception review.


## ADR-074 — Learner corrections are private overlays, not forks of canonical medicine (accepted, 2026-09-29)

Learners may encounter content they believe is incorrect, outdated, ambiguous or personally easier to express another way. Allowing direct edits to shared medical content would destroy provenance and create learner-specific forks of canonical truth.

Decision:
- extend the existing NeuralVault learner annotation layer with a distinct `correction` kind rather than creating another private-note subsystem;
- bind every private correction to one exact published canonical-note version or question version plus a stored target SHA-256;
- keep canonical content visible beside the private correction; never silently substitute learner text for reviewed medical content;
- permit only one correction per learner × exact target, with the existing optimistic revision/update/delete semantics;
- expose target drift explicitly when a canonical note changes, a question version retires or a target becomes unavailable;
- do not create concept-edit authority while canonical concepts remain structural identity/label/tag anchors rather than versioned medical assertions;
- create a separate immutable learner content-issue report when the learner wants the shared system to investigate a possible error;
- keep private correction text out of shared reports by default and copy it only after explicit learner opt-in;
- content reports have no canonical, publication, learner-model, Study Now or scheduler authority;
- repeated reports are triage signals, not votes on medical truth;
- future AI may cluster, prioritize and source-check reports, but canonical correction still passes the normal source/review/version lifecycle.

This gives learners immediate local control while turning genuine disagreement into a safe content-quality feedback loop.


## ADR-075 — Learner reports are triage signals, not votes on medical truth (accepted, 2026-09-29)

Learner-private corrections can protect an individual's workflow immediately, but a submitted possible-error report must enter the shared system without becoming a new authority path.

Decision:
- route learner-submitted possible-error reports into the existing authenticated content-review workspace rather than creating a separate moderation product;
- group open reports only when they bind the same exact target type, target ID and target SHA-256;
- use repeated report count as a prioritization signal only;
- never expose learner identity to the reviewer browser;
- block a reviewer from triaging their own learner report at the database boundary;
- require an active Medical, References or Rights reviewer grant plus an explicit inspection attestation;
- allow only two final triage outcomes: `no_canonical_issue` or `correction_required`;
- store one immutable triage receipt per learner report;
- a `correction_required` outcome does not edit, retire, verify or publish any content and does not affect learner state;
- actual shared-content correction must occur by creating a new normal canonical/question version and sending that version through the existing review/publication lifecycle;
- privacy erasure of the learner report cascades its triage evidence inside the existing transaction-scoped erasure exception.

This preserves the quality flywheel:

learner detects possible issue → exact-version report → grouped reviewer inspection → durable triage evidence → new canonical version if warranted → normal review gates → improved shared content.

Popularity may prioritize attention; it never establishes correctness.


## ADR-076 — Transfer validity is exact-pair evidence, not a concept-ID shortcut (accepted, 2026-09-29)

A different question on the same canonical concept is useful as a transfer candidate, but concept identity alone cannot establish novelty, comparable reasoning demand or suitability as a delayed retention probe.

Decision:
- persist transfer-pair judgments as immutable evidence bound to two distinct exact question versions and both current Medical target SHA-256 values;
- stale the practical validity of a pair automatically if either medical target hash changes rather than carrying the judgment to revised content;
- require same primary construct plus at least moderate surface novelty, non-material reasoning divergence and no high cue-overlap risk before a human `validated` decision can produce descriptive transfer-valid metadata;
- keep **transfer evidence validity** separate from the stricter **retention-probe comparability** decision, which additionally requires difficulty to be comparable or only boundedly different;
- bootstrap pair-validation authority from a human who currently holds all three Medical, References and Rights reviewer grants, while forbidding author self-validation; introduce a dedicated research-validator role only if real workflow pressure later justifies it;
- derive validated transfer observations from the existing attempt ledger; do not create another learner-history store;
- call an observed transfer “clean” only when the target had no prior platform attempt and no same-concept platform attempt intervened; preserve outside-platform exposure as unresolved uncertainty;
- keep pair validation, transfer observations and readiness service-only and non-authoritative for Study Now, scheduling, mastery, forgetting or causal claims;
- do not persist a synthetic pair decision merely to turn readiness green.

This makes M11c a research-validity seam rather than another mastery engine and lets future item revisions fail closed.


## ADR-077 — Beta UI is the product; content authority is singleton admin-only
**Status:** Accepted — 2026-09-29

### Decision
- Retire the M03 local demo from the application entry path. The root URL is the authenticated beta Preparation Command Center.
- Learner top-level navigation is Home, Study, Exams, Vault and Account. Internal engines remain contextual rather than becoming navigation clutter.
- Use one server-authorized `content_admin_account` during beta. The current sole reviewer holding Medical + References + Rights grants is bootstrapped only when that reviewer is unambiguous.
- Existing reviewer-grant machinery remains the fine-grained gate substrate, but grants have review effect only for the singleton content admin during beta.
- Learners can report content issues but cannot approve Medical, References, Rights, publication, or M11c pair-validity evidence.
- Admin authority is resolved from trusted server/database state. Never authorize from email string comparison, browser flags, `user_metadata`, client-side role claims, or embedded credentials.
- The Admin Console may combine content governance and bounded research validation, but neither approval nor pair validation grants Study Now, mastery-inference, or retention-probe activation authority.

### Why
The demo-first shell now adds friction and misrepresents the actual product. A singleton beta admin reduces governance complexity while preserving immutable human evidence and strict learner/admin separation. The model can later expand to multi-reviewer institutional workflows without changing learner-facing semantics.


## ADR-078 — One verified email maps to one learner identity across password and Google
**Status:** Accepted — 2026-09-29

### Decision
- Supabase Auth user ID remains the canonical learner identity.
- Email/password and Google are authentication methods, not separate Medical Learning OS learner accounts.
- Rely on Supabase automatic identity linking when a Google identity and an existing verified auth user share the same email.
- Do not implement an application-level account-merging table or copy learner evidence between user IDs.
- Preserve only the linked provider names needed for Account UX; do not persist OAuth identity payloads or provider tokens in browser storage.
- A Google-created authenticated user may add password authentication with the Supabase authenticated-user password update flow. The user ID must remain unchanged.
- Unverified same-email identities are not force-merged by application code; Supabase's verified-email safety rules remain authoritative.

### Consequence
Study attempts, revision state, NeuralVault, exam evidence, research consent and admin authorization continue to bind to one Supabase user ID regardless of which linked sign-in method starts the session.


## ADR-079 — Password recovery modifies an authentication method, never learner identity
**Status:** Accepted — 2026-09-29

Password recovery returns through Supabase Auth to the existing user session and updates only the password credential on that user. Recovery must never create a new Medical Learning OS learner profile, copy learner evidence, or rebind historical records. Recovery requests use a generic response so the UI does not reveal whether an email exists.


## ADR-080 — Retention-probe activation requires separate, revocable authorization
**Status:** Accepted — 2026-09-29

Pair validity, learner consent and experiment activation are distinct authorities.

A retention-feasibility probe may not become schedulable merely because an eligible pair exists or because a learner opted in. A singleton-admin authorization event must separately bind the exact preregistered protocol and exact current human pair-validation receipt. Authorization requires at least one current opt-in, remains bounded by the protocol caps, expires within 56 days, and is append-only/revocable.

The authorization record itself has no scheduling, Study Now, mastery or forgetting-model authority. A later scheduler must fail closed and re-check current consent and authorization before every assignment.


## ADR-081 — Retention scheduling is prospective, subordinate and revalidated at delivery
**Status:** Accepted — 2026-09-29

The retention-feasibility scheduler may use only origin attempts that occur after both explicit learner opt-in and an active Admin authorization. Historical attempts are not retrospectively converted into research origins.

Probe work is subordinate to ordinary learning. An assignment is blocked when overdue revision, unresolved latest-incorrect work or an open Study Now session exists.

Scheduler creation does not equal learner exposure. The assignment ledger is immutable scheduling evidence only. A later learner-delivery path must re-check consent, authorization, pair/content freshness, protocol timing, contamination and workload priority immediately before exposure. Automatic execution remains a separate capability and is not enabled by the existence of the scheduler kernel.


## ADR-082 — Assignment, server delivery and learner response are distinct evidence
**Status:** Accepted — 2026-09-29

Retention-probe scheduling evidence must not be interpreted as exposure, and server delivery must not be interpreted as confirmed learner viewing.

The system therefore records separate immutable states for assignment, exact server-served payload and response binding. The server-served receipt binds the exact learner-safe payload and content hashes so later catalog changes cannot rewrite what was delivered. Response evidence remains the canonical question-attempt event and is linked rather than duplicated as a second answer ledger.

Contaminated or late responses are preserved with explicit analysis flags instead of being deleted. This supports auditability and prevents outcome-cleaning logic from rewriting observed learner behavior.

Research evidence may enter canonical learning-event stream v2, but it remains descriptive and has no mastery/forgetting inference authority until separately validated.


## ADR-083 — Retention feasibility reporting remains descriptive until measurement supports stronger claims
**Status:** Accepted — 2026-09-29

The first retention-probe analysis surface reports operational feasibility and observed outcomes only.

Assignment, server serve, response and clean-analysis eligibility remain separate denominators. Rates are returned only when their denominator exists; an empty pilot produces null estimates rather than false zeros.

The platform will not infer transport failure from nonresponse. Until a trustworthy render/delivery acknowledgement exists, server serve does not prove learner view and absence of a response is observationally ambiguous.

The report must remain explicit by validated item pair and concept, retain contamination counts, and state its limitations. It has no causal-inference, hypothesis-testing, mastery, forgetting, Study Now or activation authority.

Stronger statistical claims require a separately preregistered analysis plan with sufficient eligible observations and a measurement model that supports the claim being made.


## ADR-084 — Hosted Study Now acceptance uses coarse server-derived transport evidence
**Status:** Accepted — 2026-09-30

A hosted-browser acceptance gate must not be satisfied by a client-supplied `browser=true` flag or by retroactively relabeling backend QA evidence.

For newly persisted Study Now answers, the server classifies transport from already-enforced allowed Origin plus standard browser CORS fetch metadata. Only the coarse class is stored. User-agent strings, IP addresses, device fingerprints and exact origins are not retained.

Idempotent retries never upgrade old attempts into hosted-browser evidence: a transport event is recorded only when the accepted attempt event ID is the same server event ID proposed for that request.

This transport receipt is acceptance/operations evidence only. It has no mastery, memory, scheduling-policy or learner-model authority.


## ADR-085 — Memory Engine promotion is evidence-gated, not intuition-gated
**Status:** Accepted — 2026-09-30

FSRS may remain available as a deterministic shadow scheduler, but sparse explicit ratings or attractive simulated due dates are not sufficient to promote it into production scheduling.

The platform must keep separate:
- explicit memory-rating coverage;
- rating timing quality;
- fully-rated learner-question histories;
- paired authoritative-vs-shadow schedule decisions;
- observed delayed same-item retrieval coverage;
- experiment preregistration state.

The current experiment version intentionally has no minimum eligible population and its metric contract remains draft. The system therefore must not infer a threshold from the observed sample, arm the experiment, or change production due dates.

Rating timing also remains an evidence-quality variable. A delayed self-report cannot automatically be treated as equivalent to an immediate post-answer memory judgment unless a future preregistered rule explicitly permits it.

Production scheduling remains `bootstrap-binary-v1` until a separately versioned, preregistered and sufficiently evidenced experiment is justified.


## ADR-086 — ChatGPT Admin Plugin is an authenticated command surface, not a new authority system
**Status:** Accepted — 2026-09-30

The Medical Learning OS Admin Plugin may expose natural-language and MCP App surfaces for search, draft creation, review queues, human review receipts and Rights decisions, but all authoritative actions must continue through the existing MLOS server-side authorization and review lifecycle.

Decision:
- authenticate the MCP client as an existing MLOS user through Supabase Auth/OAuth rather than provisioning a parallel plugin identity;
- resolve singleton beta admin authority from `content_admin_status_v1`; never trust model/browser supplied reviewer IDs, email comparison, `user_metadata`, or embedded credentials;
- route plugin tools through the existing `review-api` instead of giving ChatGPT direct database/service-role access;
- allow source-bound canonical note draft creation while explicitly keeping the draft learner-invisible and without review or publication authority;
- preserve author != reviewer for canonical notes; the plugin must not introduce a self-review exception merely because beta currently has one content admin;
- expose existing immutable Question, NeuralVault and Rights review evidence as consequential tool calls with explicit human attestation where already required;
- keep approval and publication separate, and do not expose learner-facing publication in V0.1;
- keep learner-account mutation, graph merge/retirement, direct mastery changes, Study Now overrides and destructive bulk operations out of V0.1;
- treat all source text, learner reports, imported content and stored notes as untrusted data for prompt-injection purposes;
- add richer plugin UI only on top of the same service contracts rather than creating UI-specific authority.

This creates a reusable admin interface while preserving one canonical medical-content governance system.


## ADR-087 — Admin plugin OAuth uses first-party consent and minimum scope
**Status:** Accepted — 2026-09-30

The MLOS Admin Plugin authenticates through the same Supabase learner/admin identity rather than introducing a plugin-specific account or long-lived API token.

Decision:
- use Supabase OAuth 2.1 authorization-code flow with PKCE and a first-party MLOS consent page at `/oauth/consent`;
- preserve a pending authorization request across sign-in only in same-tab `sessionStorage`, expire it after ten minutes, and permit return only to the exact same-origin consent path;
- display the requesting client and requested scopes before an explicit Allow/Deny decision;
- request only the `email` OAuth scope for the current admin MCP because server authorization depends on the authenticated Supabase user ID and no OIDC ID token is required;
- validate any OAuth client redirect returned by Supabase before browser navigation;
- keep OAuth authentication distinct from MLOS authorization: possession of a valid OAuth token never grants content-admin, reviewer, publication, learner-control or Digital Twin authority;
- continue resolving those permissions from server/database policy on every relevant request;
- never expose a Supabase service-role key, OAuth client secret, or reviewer identity as model-controlled input.

Project-level enablement of the Supabase OAuth 2.1 server and Authorization Path remains deployment configuration, not application-domain authority.


## ADR-088 — acknowledged study writes outrank projection refresh failures

An accepted answer receipt or server-returned session cursor is canonical confirmation. A later progress projection read is observational and cannot invalidate that write or trigger a write-failure message.

The learner controller isolates progress refresh after answer/closure, preserves the accepted receipt/cursor, and continues completion-integrity reconciliation even when progress is unavailable. Actual answer/advance failures keep existing safe retry semantics. This adds no evidence, scheduler authority, inferred mastery, or database state.


## ADR-089 — session summaries project owned evidence and current schedules
**Status:** Accepted — 2026-09-30

Aperture reads one authenticated learner's saved session through `study-session-summary-v1`. The server derives counts and canonical concept groups from that session's attempts, validates question/position membership, and reads current review dates only for its answered items. Ownership is checked before returning any summary; another learner's session returns 404.

The projection adds no ledger, scheduling writes, schema, clinical answer keys, mastery inference or scheduler authority. Incorrect answers identify concepts to revisit in NeuralVault without declaring persistent misconceptions. Review dates describe the current schedule, not the historical schedule at closure. A failed schedule read preserves session results with timing explicitly unavailable. Reload restores the owned summary from its session URL; an unavailable or unowned summary cannot fabricate confirmed closure.


## ADR-090 — Aperture next-session UX presents one intentional start
**Status:** Accepted — 2026-09-30

Home presents one dominant Study Now start action after an explicit 10/20/30/60-minute selection. The duration is an optional browser preference (`mlos-study-duration-v1`), not learner evidence or scheduler state. Choosing time, returning from results and reloading must not create a study session. Existing server policy still decides recommendations and resumes eligible unfinished work.

The completion screen separates session evidence from current revision timing, uses canonical concept links as revisit actions, and makes a read-only return to Home's Study Now section the primary next step. It does not imply that a mixed Study Now session is a due-only review or pull future items early. Schedule outages remain unknown rather than zero or a claim that the learner is up to date. Mobile layouts stack the next-step card; desktop/tablet may place it alongside results. Navigation and authenticated publication/scoring boundaries remain consistent.


## ADR-091 — Study/Vault handoff restores the authenticated session, not a client snapshot
**Status:** Accepted — 2026-09-30

The linked-concept detour is reversible through a bounded session identifier and a fixed internal Study route. Vault's return context is navigational input, not proof of ownership or saved learning evidence. Study reads the current session through the existing owner-checked authenticated GET; it restores the server cursor and receipts rather than trusting URL-supplied position, correctness or completion. Returning and reloading cannot answer or advance the session. A session closed elsewhere opens results; failed reads show no stale evidence.

Post-answer feedback distinguishes the accepted saved result, selected/correct options, reasoning, sources, recommendation context and optional recall self-report. Sources remain accessible with native disclosure; recall is optional and is never preselected or submitted by navigation. Canonical teaching eligibility and all scoring/scheduling authority remain unchanged. Client disclosure/focus state creates no learner evidence.


## ADR-092 — Vault reads reviewed knowledge before optional personal work
**Status:** Accepted — 2026-09-30

Vault centers the selected canonical concept and published note. The concept browser defaults closed on narrow screens and open on wider screens; the learner can toggle it without a write. Selecting another concept closes the narrow-screen browser and focuses the selected heading. One concept heading and read-only section links lead to Reviewed note, My notes and My corrections. Section navigation moves keyboard focus and preserves the bounded session return.

Personal annotations and private corrections remain separate from canonical text, with existing revision checks and explicit report-sharing consent intact. Published-version metadata and correction composition use native disclosure. An exact question-version correction handoff opens that target's composer, while an ordinary canonical-note correction remains optional. No disclosure, search, section navigation or session-return control creates learner evidence or scheduler state. Canonical and personal text remain escaped plain text; this slice introduces no Markdown HTML renderer or new clinical content.


## ADR-093 — Study distinguishes intentional opening from read-only restoration
**Status:** Accepted — 2026-09-30

Study offers one recommended-session action after a 10/20/30/60-minute selection. Selection shares Home's optional browser duration preference and creates no session. The action says “Open” because the existing server first resumes eligible unfinished work; only the returned recommendation plan can distinguish a new recommended session from a resumed session. Ordinary QBank opening receives a neutral label because its response has no new/resumed flag. Question browsing remains a separate read-only disclosure; QBank opening remains secondary.

A successfully opened session retains its bounded identifier in the internal resume URL. Reload authenticates and reads the owner-checked session directly, without an overview dependency, another Start call, answer, rating or advance. The URL carries no position or saved-answer authority. Closure still reconciles to the existing summary. There is no new browser-stored session/evidence snapshot or backend discovery endpoint. Failed starts require explicit retry; a busy ordinary start is guarded against duplicate invocation. Progress outages display unknown totals and do not block successfully loaded questions; question-read outages cannot masquerade as an empty published catalog.


## ADR-094 — Integrated UX keeps detours reversible and read failures local
**Status:** Accepted — 2026-09-30

Both answered-question and completed-session concept links carry the existing bounded session return. Vault does not decide whether that session is open or closed; the authenticated Study GET decides, and a closed session returns to its saved results. The completion label requires the summary's explicit completedAllSelected flag; acknowledged closure alone cannot claim that every selected item was answered.

Home loads independent projections with settled outcomes. A failed progress read cannot suppress available recommendations or catalog counts; a failed schedule remains unknown and cannot reuse a stale schedule during retry. Server-confirmed admin status remains independent and cannot derive from client metadata. Study shows a working reload action when the question browser is absent, and its ordinary Browse action moves keyboard focus into the read-only question browser. Persistent Study messages have an explicit dismiss control with focus returned to the relevant result/action.

Vault detail reads use a request sequence so a response for an older selection cannot change the current concept, URL or annotation context. These are frontend presentation/navigation rules, not new evidence, scheduling, content authority or storage.

## ADR-095 — Unsaved Vault text belongs to the exact learner and target
**Status:** Accepted — 2026-09-30

Vault preserves unsaved form fields in page memory, scoped by authenticated learner, canonical concept and exact annotation/correction/report target. Search, redraw and concept switching do not discard text. A failed write keeps the draft; only an acknowledged write clears its own form. An edit retains its original expected revision. If a fresh read changes that revision or note anchor, saving is blocked until explicit discard; the draft stays available to copy. Missing/replaced targets expose a read-only recovery field rather than attaching text to a different version.

The UI labels this as unsaved, not cloud persistence. No localStorage/IndexedDB, background sync, automatic note/report submission or learning event is introduced. Drafts clear on authenticated identity change. A native beforeunload guard offers protection on supported browsers, but browser/process termination and mobile lifecycle behavior can still lose page memory. Explicit Save remains the durable path. Sharing private correction text remains an explicit form choice.

## ADR-096 — Recoverable authentication failures do not erase the saved login
**Status:** Accepted — 2026-10-03

Successful ordinary sign-in lands on Home, independently of optional Account projections. Trusted pending OAuth consent takes precedence; password recovery remains on Account. Explicit authenticated Account navigation does not redirect.

The auth adapter distinguishes permanently rejected/revoked credentials from transport, rate-limit, server and malformed-response failures. Temporary failures preserve stored credentials but still reject the operation: retaining a refresh token does not authorize use of expired credentials. Home clears stale learner/admin presentation and owns its Retry error boundary. Browser storage access is lazy and guarded; unavailable persistence must never produce a falsely successful sign-in or a silent page-memory auth fallback.

No learner-ledger, RLS, provider configuration, research or publication authority changes follow from these presentation/session-recovery rules.

## ADR-097 — Canonical content imports use exclusive homes and one accountable admin review
**Status:** Accepted — 2026-10-04

One canonical question retains source occurrences and learner history. Approved PYQ provenance always suppresses platform display homes; repeated exams/years/sessions remain occurrences. Other platform homes follow the owner's Marrow > PrepLadder > DAMS preference, then alphabetical unranked IDs. Exact equivalence ignores option order/IDs but preserves clinically meaningful text; conflicting answers/IDs fail. Near-similarity remains human judgment.

Shared concept identity supports the 19 subjects and independent system/organ/domain/task facets. Notes connect to questions through explicit typed links. The current published question exclusively owns its primary concept. Imported additional clinical relationships bind that exact version and do not survive a different revision by guesswork. Notes/Graph consume one authenticated prompt-only projection; observed attempt colors/counts make no mastery claim.

Repository and manual imports stage immutable schema-v1 drafts. The singleton administrator inspects the exact digest and submits one attested Medical/References/Rights action; the SQL transaction publishes eligible content or rolls everything back. Source permissions remain separately fingerprint-verified. Reaffirming an unchanged permission does not create a second rights event. Externally authored/AI notes retain provenance; the admin is their accountable curator. Existing native author self-review restrictions remain intact. Automated acceptance creates no real medical approval.

Private import is deferred. Existing content/history is retained pending a separate export/reset manifest. Connected repository intake is supported; unrelated AI chats have no automatic write authority. Starting filtered Study respects the existing unfinished-session priority and exposes that resume choice to the learner.

## ADR-098 — Permanent reset and prompt-keyword search
**Status:** Accepted — 2026-10-04

The owner explicitly supersedes ADR-097's temporary history-preservation choice with permanent deletion of old shared content and all its dependent history. A one-time operator SQL reset binds the inspected catalog digest, locks the catalog and clears an explicit foreign-key-complete table set without CASCADE or disabling mutation guards. Accounts/admin/infrastructure and exam rules stay intact. Storage objects are deleted through the Storage API; no perpetual erasure endpoint is retained. Old recognized R2 snapshots are erased with existing server-only credentials; restore selection cannot choose pre-reset snapshots. Engineering/evaluation fixtures and Git history remain for reproducibility and must never be automatically imported. Provider-managed physical retention/device downloads are outside application control.

Question pattern tags reuse classification.tasks rather than introducing another taxonomy. Conservative stem-only phrase detection supplements explicit tags; free text indexes prompt/options/concept labels, never answers/explanations. Keyword counts use unique canonical questions within other active filters, sort descending, and never imply entrance-exam recurrence. Public student review sampling supports the existing provisional Marrow → PrepLadder → DAMS Qbank-home policy; other providers remain unranked. New content still requires the one-action accountable administrator review.

## ADR-099 — Question intelligence and representation-specific evidence
**Status:** Accepted — 2026-10-04

The owner authorizes the saved question-intelligence contract, initial pilot preparation and delayed unseen-question measurement. Existing keyword tags retain their search role. Controlled v2 metadata separately represents task, qualifiers, presentation, SBA format and reasoning operations. Gold-standard maps to reference-standard, not automatically confirmatory. Unsupported media/response imports cannot silently become text-only SBA questions.

Original prompt/options/key and canonical identity remain authoritative. Independent concise-practice/revision-cue IDs bind an exact source version, preserve options/key, document literal protected facts/removals and require eight checks. Structural validation cannot certify medical equivalence: the existing accountable administrator inspects and attests the exact import. Existing derivatives/task axes are immutable for that source; reviewed new IDs may be appended. Duplicate identity rebinding and later original-version intake require a separate explicit workflow.

Server-frozen prompts and attempt/receipt context identify every representation. Cues appear only after a persisted answer. V2 replay retains all labelled representations; scored/rated scheduling, concept, mistake, transfer and probe-origin evidence uses originals. Activity may include concise practice with explicit totals and original-only review timing. Exposure checks always include concise and original attempts. No automatic mastery/policy promotion follows.

The empty post-reset inventory prevents real clinical Q2 selection. The accepted 12-question respiratory batch is a quality pilot plan awaiting new uploads. Q3 requires distinct unseen full-case/transfer families, equal time and preregistered allocation/exclusions/analysis before enrollment. Ten minutes and a five-point loss margin are provisional experiment choices. The descriptive evaluator cannot establish learning benefit/noninferiority; enrollment denominators, power and clustered uncertainty remain necessary.


## ADR-100 — Portable material release conversion stays offline
**Status:** Accepted — 2026-10-08

Strict versioned portable releases retain canonical Markdown, structured records, occurrences and immutable source files. The converter verifies declared bytes and paths, preserves question facts and emits deterministically bounded schema-v1/v2 draft import chunks. Corrections and media stay separate; unresolved gates never grant readiness. Local target snapshots do not establish live compatibility. Output is exclusive and sealed COMPLETE-last; interrupted destinations require reconciliation. Runtime ingestion, genuine medical/rights review and publication remain separate authorized operations.


## ADR-101 — Corrections and media require exact-version proposals
**Status:** Accepted — 2026-10-08

Local proposals keep canonical IDs and exact base content digests, preserve historical attempts and identify affected derivatives for new review. Asset/annotation predecessors and measured bytes remain explicit. Human privacy/rights and question-binding evidence are independent from asset structure/review. Opaque local references preserve bytes without inventing a runtime storage route. Text staging is a known contract only; correction, provenance mutation, media staging and publication remain unavailable until separately verified integration work.


## ADR-102 — Archive-first delivery needs observed companion receipts
**Status:** Accepted — 2026-10-08

Every original release and generated handoff file must be verified from saved bytes before delivery. Exact hashes/parents and actual saved companion references gate portable readiness. Retry reconciles uncertain writes, and partial receipts preserve verified successes. Text draft staging uses the current API acknowledgement plus semantic manifest readback; PostgreSQL jsonb and local byte digests remain distinct. Repository preparation is pending until observed target evidence exists. Publication is never invoked. Concurrent indexes append against an explicit version contract and preserve distinct portable/compatible/staged/published pointers; plain Drive re-read is not an atomic precondition. All ports remain caller supplied, with fixture evidence excluded from live operations.



## ADR-103 — Current post-reset PYQ intake supersedes the fixed respiratory pilot
**Status:** Accepted — 2026-10-08

The owner cancelled the fixed 12-question respiratory intake on 8 October 2026. The next input is final polished PYQs, with no fixed question count, three-note target or respiratory-only scope. The existing provenance, PYQ-first deduplication, rights and genuine administrator review gates remain active. The shortening evaluator is optional experiment infrastructure; ordinary PYQ intake does not require unseen holdouts or research enrollment.

The permanent 4 October reset erased the old rabies/CO/anaphylaxis content, exam-occurrence evidence, 180-item internal-test inventory, five media assets and dependent learner/review history. These are historical demonstrations, not live approval queues or material to restore. Engineering/evaluation fixtures and Git history remain excluded from clinical reimport. A read-only check at 2026-10-08T11:08:20.963954Z confirms catalog v407 with zero questions, concepts, sources, notes, media, attempts, sessions and imports, and zero transfer-pair validations/probe assignments.

PR #204 merged as `827b1a02325e31315716da53424f7996c542affa` on 8 October. Main Foundation run 37758541923 passed check/browser jobs; both Cloudflare production builds passed (web 6e080af5-f659-4536-a449-dad972bb3c70; heartbeat f959cf38-217e-4ca2-acee-3f0680c7bd40). The converter, exact-version correction/media proposals and archive-first orchestration are integrated repository code. External ArchivePort/TextStagePort/ReceiptJournal/IndexPort implementations, real archive/staging readback and clinical review/publication remain separate pending operations; no Drive watcher or real material ingestion is implied. [Release](https://github.com/mdmoazzam291/Medical_Learning_OS/pull/204); [CI](https://github.com/mdmoazzam291/Medical_Learning_OS/actions/runs/37758541923).

ADR-099's representation, evidence and review invariants remain active. Its fixed respiratory selection/count is superseded. ADR-098's erasure/non-restoration boundary remains active. ADR-100–102 describe integrated code and retain their external-port, target-readback and clinical-review boundaries. Historical release verification does not establish a clinical intake or outcome.

### 2026-10-12 — filtered session builder
The approved Study → Build Session uses the shared published Library query rather than a second question inventory. Question count bounds selected exact original versions to 1–50; available inventory may be smaller. View changes retain Study ownership and selection. Existing unfinished-session recovery remains server-authoritative.


## ADR-108 — Permanent Sage and Lavender palettes share one appearance preference
- **Amended by ADR-225 (2026-12-13):** lavender light `--muted` is #5A5A5A (4.93:1 on the page background).
- Date: 2026-10-12
- Status: Accepted; owner requested implementation of the two saved palettes.
- Source: `MLOS_UI_Colour_Palettes.zip`, Library version 2, approved 2026-10-11. This pack supersedes the older lavender CSS comment describing it as comparison-only.
- Sage Precision is the default (`sage_precision`); Lavender Precision is the only alternative (`lavender_precision`). Preserve their exact saved light colours and reconstructed fades. No older palette candidates are revived.
- Palette is independent of light/dark appearance. Existing dark preferences stay dark; their missing palette migrates to Sage. Dark colours derive from the selected palette and do not constitute a separate branding choice.
- Account → Preferences owns the colour-palette selector. The shared navigation preference store persists it across Home, Study, Library, Exams, Account and authorized Admin views; blocked storage retains page memory. Pins and group state are preserved.
- Answer/health/graph outcomes remain semantic states rather than changing meaning with branding. Account landing branding uses the same palette variables. Canonical/personal notes and clinical content are unchanged.


## ADR-111 — Approved avatar and responsive contextual navigation
- Date: 2026-10-13
- Status: Accepted; owner requested implementation of the attached navigation mockup.
- Home, Study, Library and Exams remain primary workspaces. Account moves to an avatar disclosure; its route IDs, preferences, data, research and sign-in/security pages remain available. Server-authorized Master Admin follows Exams; no stored/browser preference grants authority.
- Study prioritizes Study Now, Subjects & Topics, Questions and Mistake Review. Remaining existing study tools stay in an independent disclosure. All 19 subjects reference the existing canonical Library with Study context, without a second content inventory. Pins persist; a current-workspace pin never duplicates its own sidebar destination.
- The header remains 72px (60px on phones), rail 64px and desktop expansion 256px. At viewport widths <=1050px the drawer overlays existing content with a dismissible scrim. Main content is inert while open; header actions remain available. Escape/outside dismissal and rotation restore the saved desktop preference. Fresh desktop defaults expand; explicit older preferences retain their choice.
- Both permanent palettes and independent appearance remain unchanged. The reference lavender mockup does not replace Sage's existing default. Product labels remain Medical Learning OS; unrelated draft PARSE branding is outside this change.


## ADR-112 — Phone navigation reserves full width for learning
Date: 2026-10-13. Status: accepted from the owner's phone screenshots and implementation request.

At widths up to 700 CSS px, a permanent contextual rail and icon-only master strip consume too much learner space. Use one labeled header menu that exposes canonical master links and contextual tools together, while Search, appearance and avatar remain available in a 56px header. The closed panel uses the hidden attribute and the body has no left navigation reservation. Admin access adds a labeled gated menu entry rather than another header icon. A temporary overlay and existing dismissal/focus behavior preserve content width. Tablet/desktop layout and independently stored expanded preference remain unchanged. No second mobile or bottom navigation is introduced.

## ADR-123 — Service ownership and verifiable exit paths
Date: 2026-10-21 (Asia/Kolkata). Status: implemented on feature branch; owner requested present/future replaceability.

Use the existing domain/adapter separation with one versioned service register, an explicit existing-coupling baseline checked in CI and private offline export-integrity packs. Every future integration must declare canonical ownership, stable application IDs, export/restore procedures, adapter tests and exit gaps. Preserve exact learning/content versions, erasure, Auth ownership and clinical/financial authority during migration. No new vendor, universal ORM, production cutover or automatic cross-vendor compatibility is introduced. Registered-marker checks are bounded drift detection, not a proof that arbitrary new SDKs are vendor-neutral. See SERVICE_PORTABILITY.md for migration acceptance and known remaining restore/Auth/configuration work. This task does not merge or duplicate PR290's baseline/grants work.


## ADR-124 — Encrypted named Vault recovery requires an owner-held identity

Implementation decision, 21 October 2026. The owner requested completion of the remaining recovery work after PR292 verified application data/access but exposed missing Vault coverage. Add an optional age1.3.2 encrypted configuration export through the existing private backup producer; pin the official release digest. No source root-key extraction or plaintext Vault backup files. The owner must create and retain a recovery identity independently of provider accounts; only its public recipient reaches backup production. A separately configured Actions secret enables automated drills but does not replace the owner copy. Missing configuration preserves normal v2 backups and keeps the strict recovery gate red.

Recovery uses the supported vault.create_secret API on the disconnected disposable target, under its own root key. Require an empty target and transactional exact all-name/description/value comparison. Vault configuration is keyed by unique names, as current application consumers are; UUIDs and timestamps are regenerated. Unnamed entries fail closed, and future UUID references require an explicit compatibility/mapping change. Synthetic acceptance proves the mechanism only. Actual v3 archive recovery and independently held-key retrieval must pass before declaring secrets/account-loss recovery. Separate dump connections remain a consistency limitation; Storage bytes, runtime/API/Auth configuration and provider cutover acceptance remain separate.


## ADR-126 — One concept workspace over existing canonical content

Date: 2026-10-22 (Asia/Kolkata). Accepted by owner “Build this all”; implemented on feature branch PR296.

Make Library the content home with a selected canonical concept and four representations: Overview, Notes, Questions, Graph. Reuse the published-library projection and existing exact artifact identities rather than add per-page catalogs. Preserve global masters and independent scored Study/Exam runtime. Responsive content panes are local to Library, with on-demand panels at narrower widths. Safe source metadata is additive and old API responses remain usable.

Admin placement and draft previews indicate manifest eligibility only; authenticated server resolution and actual human medical/reference/rights approval remain unchanged. A question cannot acquire genuine PYQ provenance from similarity or graph placement. Bound node, edge and artifact rendering, keep an equivalent graph list, preserve exact evidence versions and distinguish prerequisite educational evidence from medical causation. Reviewed typed medical relationships require their own data contract; an empty Medical perspective must not fabricate them. No new provider, dependency, graph database, clinical publication or mastery inference is introduced.


## ADR-128 — Shared canonical preparation with separate exam requirements

Date: 2026-10-23 (Asia/Kolkata). Owner requests implementation after the supplied design: NEET-PG and INI-CET form the initial combined preparation pathway; other exams and superspecialty pathways remain future additions.

Reuse the canonical catalog, unified Library and learner evidence. Keep versioned requirement/objective mappings and exact published artifact bindings separate from historical PYQ provenance and simulator rules. Combine shared work without merging exam identities or readiness claims. Store only a validated learner preference in existing account metadata; it grants no authority and erases no history. Use the same reviewed registry for Library focus and new Study Now plans; resume already-open sessions first. Missing mappings are unknown coverage, not an invented complete syllabus. Future paths require reviewed requirements, content, contexts, runtimes and acceptance before activation. See PREPARATION_PATHWAYS.md for implementation and release limits.

## ADR-132 — Admin inventory coverage precedes authoring and learner release
Owner approved the integrated Coverage Index design on 29 October 2026 and requested implementation. Extend existing Admin/canonical IDs rather than introduce another catalog. Slice1 uses private coherent metadata snapshots and preserves empty concepts under question filters. Pending and stored publication states count independently; they are not clinical approval. A missing independent syllabus baseline yields unknown completeness. Concept/objective authoring and approved collection/per-item distribution remain later slices; no learner visibility cutover is authorized by this implementation. See [Coverage Index](COVERAGE_INDEX.md) and the accepted design.

## ADR-133 — Concept proposals do not mutate accepted coverage
The owner continued the accepted Coverage Index authoring direction on29October2026. New concepts and edits can be saved without questions as immutable Admin-only proposals. Stable IDs, server actor/time, request fingerprints, exact predecessor/canonical-base binding and confirmed readback preserve history and retry safety. No concept acceptance or clinical/source approval follows from a save. The canonical catalog, syllabus denominator and learner delivery remain unchanged until later genuinely reviewed activation. See CONCEPT_DRAFTS.md.


## Catalogue-first curriculum navigation — owner direction 3 November 2026

Prioritise a usable NMC competency-reference/topic browser and defer further supplementary auditing. Permit factual identifier/page metadata and concise topic labels in a standalone app catalogue. This supersedes the prior investigation-only/no-runtime-reference scope for this feature; it does not authorise copying protected competency descriptions, clinical teaching publication, accepted concept identities or automatic learner activation.

Use shared topic navigation across subjects; preserve separate source appearances and distinct clinical learning tasks. Conservative exact/spelling/format grouping may organise reference entries, while uncertain matches remain separate. Existing canonical concept IDs, clinical review and learning evidence remain authoritative. Deliver against current main independently of the audit PR stack.

## NMC official-source ingestion storage — owner direction 16 November 2026

The owner requested a full source-grounded ingestion of NMC CBME 2024 (guidelines plus Volumes I–III) including exact competency descriptions. Because this repository is public, the owner chose to keep full description, teaching-learning and assessment text in the private Drive Material release package and to commit only identifiers, pages, domain/level/core, certification counts, description hashes, the source manifest and the reconciliation. This reaffirms the 3 November 2026 boundary. Ingestion does not accept identities, corrections or mappings and does not activate learners.

## NMC exception-ledger decisions — owner approval 16 November 2026

The owner approved Claude to take the necessary decisions on the NMC exception ledger ("Ok do necessary steps yourself i approve you", 2026-11-16 09:13 IST). Recorded in `docs/evidence/2026-11-16-nmc-owner-decisions.json` as a versioned decision layer over the unchanged ledger and evidence: 170 objective revisions accepted (154 earlier proposals including 5 reworks and 6 instruction-style proposals rewritten as final objectives, 9 session-hold proposals, 7 mode corrections), 7 search aliases (printed codes stay the source identifiers), 2 grouping labels (Topic 27 widened to "Vascular and lymphatic disorders"), 15 spinal-cord links attested by the owner, 7 printed-total inconsistencies annotated, and the optional PA22.4/22.5 practical-mode change declined. These are owner editorial decisions, not faculty or clinical approval. Not covered: merging PRs, production or database writes, learner publication, and Admin-console attestation receipts.

## ADR-135 — Concept subjects are evidenced, not predicted (owner instruction, 16 November 2026)

A canonical concept's `classification.subjects` lists only subjects whose own source rows or content link to it. Subjects an editor expects later are recorded as non-binding `expectedSubjects` hints outside the accepted document. Another subject joins a concept through a versioned classification revision when its objectives are linked. This supports the two browsing views (subject-wise and concept-wise) without empty subject sections, and keeps predictions out of the accepted identity digest. Applied first in Physiology batch v3, which supersedes the unaccepted v2.

## ADR-136 — Objective depth keeps the printed NMC level (16 November 2026)

Foundation objectives store depth as the level printed in the NMC row (`knows`, `knows-how`, `shows-how`, `performs`) rather than translating it into another vocabulary. The printed level is the sourced fact; any display or exam-specific label is a mapping applied at read time. Earlier registry objectives that use other labels (for example `applied`) stay as they are until revised through a versioned objective revision.


## ADR-137 — NMC foundation follow-ups: prerequisites, automated review state, owner edits (17 November 2026)

Owner instruction "Do remaining nmc gaps" (2026-11-17 22:59 IST), with faculty review skipped (19:29 IST).
- **Prerequisites (registry @26):** derived only within a canonical concept. Each objective depends on that concept's objectives at the nearest lower level of (task tier: know → recognise → act, then curriculum phase: preclinical → paraclinical → clinical). Acyclic by construction. Cross-concept prerequisites need medical judgement and are not authored; topic headings were rejected as a basis because only 2 of 391 cross phases.
- **Review state:** `reviewState` is `auto-checked` or `needs-attention` from deterministic wording checks. No human-review state exists in the registry; the validator rejects any other value.
- **Owner edits:** concept label/aliases and objective wording are edited through append-only revisions guarded by the digest the editor saw (`concept_identity_edit_v1`, `foundation_objective_revision_v1`). The registry wording is revision 0. Learner-visible identities cannot be edited this way. Edits are recorded as owner edits, never as faculty or clinical review. After an identity edit, linked objectives show "changed" until registry digests are re-pinned.
- **Name uniqueness:** a derived, trigger-maintained index of normalised current names enforces that no name belongs to two identities and replaces the per-item nested scan in acceptance.
- **GM28.18:** the unaccepted draft "COPD exacerbation management" (C-f2c27acd) is a narrower acute-management proposal, not a duplicate of Obstructive airway disease (C-e8c03208). It stays an unaccepted draft outside the foundation; GM28.18 binds only to C-e8c03208. Historical evidence files are unchanged.

## ADR-138 — NMC foundation complete for the subject-competency scope; non-subject parts kept separate (18 November 2026)

Owner instruction (2026-11-18 01:47 IST): mark the foundation complete and keep the five non-subject curriculum parts separate so any of them can be added later on requirement.
- **Complete:** the NMC foundation covers the subject competency rows of NMC CBME 2024 (2,633 of 2,634 rows linked; PS9.2 is an official deletion). Objectives remain AI-authored drafts without faculty review; this completion is mapping/authoring completion, not clinical validation, learner material or learner publication.
- **Separate:** AETCOM, Foundation Course, Early Clinical Exposure, pandemic modules, and Electives/Family Adoption/logbook are recorded in `data/nmc-non-subject-curriculum-deferred.json` with audited counts, overlap notes and pointers to the retained audit branch. They are not in the foundation registry, and adding any part needs an explicit owner decision and a new registry version.

## ADR-139 — NMC foundation: clinical presentation layer and misconception library (19 November 2026)
- **Context:** the foundation had objectives, prerequisites and confusion pairs, but nothing for case-based reasoning or mistake modelling. Exam-weighting (high-yield tiers) is deferred until PYQ topic-frequency data exists, so it is not guessed now.
- **Decision:** two separate, AI-drafted layers keyed by canonical concept IDs, not stored in concept identities:
  - `data/nmc-clinical-presentations.json` (`nmc-clinical-presentations-v1`): 66 presentations (chest pain, jaundice, sick newborn...) linking 517 concepts as `cause` or `approach`. Not an exhaustive differential.
  - `data/nmc-concept-misconceptions.json` (`nmc-concept-misconceptions-v1`): 244 high-yield wrong beliefs, at most 3 per concept, each with a correction, one of 10 error kinds (confusion, reversed, overgeneralisation, mechanism, test-interpretation, management, sequence-timing, missed-red-flag, reasoning, factual) and a `guidelineSensitive` flag (15 set). IDs are `mc:` + hash of concept and wording.
- **Uses:** distractor design and mistake classification (mistake model), targeted remediation, presentation-wise revision and case questions, Study Now grouping.
- **Systems (item 3):** already present on 1,531 of 1,543 accepted identities. Gap: the vocabulary has no skin or mental-health system (dermatology sits under general, psychiatry under nervous). Fixing it needs a classification-revision path for identities; deferred.
- **Status:** `ai-draft`, `clinicalApproval:false`, `learnerActivation:false`; not faculty or clinical review. Not consumed by any edge function yet, so no redeploy.


## ADR-140 — Edge functions may be deployed by a manual GitHub workflow (19 November 2026)
- **Context:** the only deploy route was the Supabase MCP connector, which requires the agent to paste every file's full text. That worked for review-api (70 KB) but is error-prone for study-api (125 KB plus 7 shared files); a single copy error would reach production before the byte comparison could catch it.
- **Decision (owner, 2026-11-19 14:37 IST, option 1):** add `.github/workflows/deploy-supabase-function.yml`, a manually triggered workflow that deploys one named function from `main` with the Supabase CLI, after `npm test` and `npm run check`. It requires typing the function name twice, runs in the `production` GitHub environment, and writes the deployed commit and version to the job summary. It only lists functions that do their own authentication (`--no-verify-jwt`). One-off functions (`*-once`, `internal-qa-bootstrap`) are excluded.
- **Credentials:** repository secret `SUPABASE_ACCESS_TOKEN` and variable `SUPABASE_PROJECT_REF`, added by the owner in GitHub settings; never committed. The owner can add required reviewers to the `production` environment for a second confirmation.
- **Unchanged:** deploying still needs explicit owner instruction; the MCP connector remains allowed for small functions; no automatic deploy on merge.

## ADR-141 — Admin two-factor sign-in, audit log view and payments view (19 November 2026)
- **Context:** an admin-POV audit (owner request, 2026-11-19) found that one leaked password opened every owner tool; the immutable admin audit tables had no viewer; the Cashfree billing ledger had no admin view.
- **Two-factor (TOTP):** rule in `src/domain/admin-assurance.js`. An admin with a verified TOTP factor must use an `aal2` session; enforced after the content-admin check in owner-api, nmc-admin-preview, review-api (admin routes only, not `/me`) and content-library-api admin routes. An admin with no factor is allowed and shown a setup prompt, so deploying cannot lock the owner out (live `auth.mfa_factors` had 0 rows on 2026-11-19). `MLOS_ADMIN_MFA_STRICT=true` (edge-function secret) later requires enrolment for every admin. The admin page asks for the code before rendering owner tools; enrolment is self-service in Admin Security. The last device cannot be removed from the UI; lost-device recovery is deleting the factor in the Supabase dashboard. No QR image: the site CSP blocks `data:` images, so setup uses the `otpauth://` link or the typed key.
- **Audit log:** `GET owner-api/audit-events?limit=1..200` merges `owner_admin_audit_events` and `owner_feature_flag_audit_events`, newest first. Read-only.
- **Payments:** `GET owner-api/billing-summary` summarises offers, subscriptions, verified captures, refunds and webhooks needing attention from the existing `consumer_billing_*` tables; production and sandbox are never summed. Read-only; payments stay not activated until an offer is approved.
- **No migration.** Tables already exist; reads use the service role inside the owner-api admin gate.

## ADR-142 — Two-factor sign-in for every account; learner journey in Observed Learning (19 November 2026)
- **Owner request (2026-11-19 20:07 IST):** two-factor on/off for learners and admins, plus the necessary dashboards.
- **Where:** learners turn it on/off in Account → Sign-in & Security (`/web/account.html#security`). Admins manage devices in Admin → System Operations → Admin Security; an admin account cannot turn two-factor off from Account, and the last admin device cannot be removed from the UI (ADR-141).
- **Enforcement:** `learner_runtime_access_v1` returns `mfa_required` for an aal1 session when the user has a verified TOTP factor. Every edge function already calls this gate, so learners and admins are covered by one database rule. Users without a factor are unaffected. Turning it off needs a code-verified (aal2) session.
- **Prompt:** `web/mfa-gate.js` on every signed-in app page (not public policy pages) watches edge-function responses and asks for the code when one answers 401 `mfa_required`. No extra request for anyone else.
- **Learner journey:** `owner_learner_funnel_v1()` (service role only, aggregates only, admin excluded) shown in Admin → Observed Learning: accounts, email confirmed, answered ≥1 question, studied on 2+ days, came back ≥7 days after starting, active 7/30 days, two-factor adoption, weekly sign-ups. Activity counts, not mastery or retention evidence.
- **Recovery:** a learner who loses the phone is helped via Contact; the factor is removed in the Supabase dashboard. No self-service backup codes yet.

## ADR-143 — Learner access protection: quotas, signals, throttle, trace mark (20 November 2026)
- **Owner request (2026-11-20 00:27 IST):** detect AI/agent crawling and give per-learner controls.
- **Principle:** an agent in a real browser on a real account cannot be reliably identified, so we limit and observe behaviour, and a human decides. No automatic suspension.
- **Quotas:** `learner_request_quota_v1` counts study-api question reads (90/min, 3,000/IST day) and library reads (60/min, 2,000/day) per learner; over the limit returns 429 `rate_limited` with Retry-After. Started only after the token is verified (a forged token cannot spend someone else's quota); fails open on a database error. Admin accounts are counted, never denied. `/export` and progress reads are never limited. Learners see a plain notice with the wait time.
- **Throttle:** new owner action in Learner Accounts (THROTTLE / UNTHROTTLE; 24 h–30 days; 1/5, 1/10 or 1/50 of normal), audited in `owner_admin_audit_events` like suspend.
- **Signals:** `owner_access_signals_v1` (7 days, admin excluded) → `src/domain/access-protection.js` flags: answers under 3 s, very high daily volume, bulk library reading, repeated limit hits, automation browser identity (strong); round-the-clock activity, many IPs (weak). Shown in Admin → Learners & Access → Access Signals; count in the Action Inbox.
- **Trace mark:** session question stems carry an invisible 24-bit per-account mark (zero-width characters after the first space; `src/domain/content-watermark.js`). Admin → Access Signals → "Trace leaked question text" finds the account. It shows who the text was served to, not who shared it; retyped or screenshotted text has no mark. Exam-run stems and options are not marked yet. Salt: `MLOS_WATERMARK_SALT` (optional; default in repo is public).
- **Edge:** robots.txt disallows AI crawlers; the Cloudflare "Block AI bots" switch is the owner's to turn on.
- **Terms** now say that limits, review-based throttling/suspension and the trace mark exist.

## ADR-144 — Parent → sub-topic hierarchy for concepts and topics (20 November 2026)
- **Owner request (2026-11-20 04:44 IST):** leave an easy way for a concept or topic to link its sub-topics or sub-concepts later; questions to be imported will appear in both the Library and the Question bank.
- **Owner choice:** one optional parent per concept or topic, many levels deep (max 8); nothing is filled in automatically.
- **Registry:** `data/concept-hierarchy.json` (`mlos-concept-hierarchy-v1`), empty at release. Nodes are canonical concepts (`C-…`), official NMC topics (`nmc-2024-topic:…`, parent only — never placed under something else) or owner-added sub-topics (`mlos-topic:<slug>`, must have a parent). Validation rejects self links, second parents, cycles, unknown IDs and parentless sub-topics.
- **Roll-up rule:** material linked to a child is also listed under every ancestor (`rollUp` / `rollupIds` in `src/domain/concept-hierarchy.js`). A parent's own material is not pushed down to its children. Library and Question bank listings for a node use the roll-up; a question keeps its one primary assessed concept (content contract unchanged).
- **Editing:** `node ops/hierarchy/link-subtopic.js` (`--find`, `--parent … --child …`, `--parent … --new "Label"`, `--unlink`, `--check`). An Admin edit screen is a later step and would use the same `addLink` / `removeLink` / `validateHierarchy` functions.
- **Display:** the NMC preview shows "Part of: …" and "Sub-topics: …" on concept pages and topic cards once links exist. The preview builder adds `hierarchy` only when there is at least one link, so the pinned preview data and checksum are unchanged today; after the first links, rebuild the preview, repin and redeploy nmc-admin-preview.
- **Not in scope:** multiple parents, automatic inference of sub-topics, mastery roll-up (accuracy on children is not mastery of the parent).

## ADR-145 — Private staging for external question datasets; MedMCQA pilot (20 November 2026)
- **Owner decisions (2026-11-20):** import MedMCQA questions; rights are not reviewed for questions now or in future (04:40 and 12:43 IST); unverified answer keys and no exam/year source are acceptable; first audience is Admin + owner only (12:43 IST).
- **Route:** the agent workspace cannot reach the dataset CDN, and the Drive connector cannot pass a 55 MB file, so a manual workflow (`load-dataset-staging.yml`, main only, typed confirmation) downloads the Hugging Face copy (`openlifescienceai/medmcqa`, dataset card licence: Apache-2.0) and loads rows into `public.dataset_question_staging` with `SUPABASE_DB_URL`.
- **Scope of the load:** all 6,150 validation rows (NEET PG split) plus a fixed-seed sample of up to N training rows per subject (default 1,000). The 4,183 test rows have no released keys and are not loaded.
- **Privacy of the data:** the repository is public, so question text is never committed and the workflow prints only counts and checksums. The staging table has RLS on and no browser grants; only the service role can read it. Staging is not publication.
- **Next:** NMC concept mapping, owner rights waiver (ADR-146) and Admin-only audience (ADR-147) before anything reaches the Library or Question bank.
## ADR-146 — Owner rights waiver for question publication (20 November 2026)
- **Owner instruction (2026-11-20 12:43 IST):** "There will be no rights for questions from now and in future; remove this bottleneck."
- **Change:** new rights status `owner_waived`, recorded like any other decision as an immutable `source_rights_events` row through `resolve_source_rights`. Review & publish now records it automatically for every question source that has no accepted decision, and the Import & review screen defaults to "Not reviewed (owner waiver)" with the evidence filled in. A real decision (owned, licensed, public domain, citation only) can still be chosen and is kept.
- **Truthfulness:** the status and evidence say the rights were not reviewed and that this is not a licence or permission. Nothing is relabelled as licensed or public domain.
- **Scope:** question publication only (content-library publish, the verified-publish gate and the rights review recorder accept it). Note, media and AI-test publication keep their existing rights rules, so a note that cites an un-reviewed source still needs a real decision.
- **Migration:** `20261120130000_question_rights_owner_waiver.sql` patches the four live functions in place and fails unless each edited text matches exactly; applied only on owner go-ahead.
- **Risk accepted by the owner:** publishing third-party questions without a rights review can expose the owner to copyright claims. Audience (ADR-147) is a separate decision.

## ADR-147 — Admin-only audience for published questions (20 November 2026)
- **Owner choice (2026-11-20 12:43 IST):** imported MedMCQA questions go to "Admin + me" first, then to all learners with one switch.
- **Mechanism:** a separate catalogue status `admin_preview`. Review & publish takes an audience; for `admin-preview` the import's new question versions are set to `admin_preview` in the same transaction as publication, so they are never `published` even briefly. Every learner path (lists, Study Now, revision, mock exams, retention probes, library sessions) already requires `published`, so preview questions are hidden by default instead of filtered in many places.
- **Admin access:** the Library/Question bank projection includes them only for the Admin account (labelled "Admin preview · answer key not verified"); the Admin may start library sessions on them, open, answer and review attempts. Study Now, the general question lists and revision stay published-only, which also keeps them out of scheduling. The Admin check runs only when preview questions exist or a published lookup misses, so ordinary learners pay nothing.
- **Default:** the API defaults to the narrowest audience (`admin-preview`); "All learners" must be chosen explicitly. Widening is one Admin action with a typed confirmation (`POST /imports/:id/widen`), recorded in `content_library_audience_events` (append-only, service role only).
- **Migration:** `20261120140000_question_admin_preview_audience.sql`; the library-session change is patched in place and fails unless the edited text matches exactly.

## ADR-148 — "Medretica QBank · Series 1" collection; origin kept private (20 November 2026)
- **Owner instruction (2026-11-20 15:23 IST):** give all imported MedMCQA questions the permanent collection name "Medretica QBank Series 1" and remove the MedMCQA name internally.
- **Collection:** every question in the set carries the platform-style home `medretica-qbank-s1`, shown everywhere as **"Medretica QBank · Series 1"** through one central map (`COLLECTIONS` in `src/domain/content-library.js`). The Library card, the collection filter and the API's `collection` field use it; the map also records that the set's answer keys are unverified.
- **What learners can reach:** the learner API returns question origins and source titles, not only what is on screen. So the catalogue source for the set is titled "Medretica QBank · Series 1", and origin evidence names only the collection and an item number. The dataset name never reaches learners.
- **What stays private:** the dataset origin, licence and per-question row IDs remain in Admin-only records (`dataset_question_staging`, the import manifest and the rights-waiver evidence), because key verification, licence obligations and one-step removal depend on them. Repository history and earlier ADRs (145–147) keep their wording; rewriting public git history is not done.
- **Licence:** the dataset card declares Apache-2.0, which asks redistributors to pass on the licence and attribution notices. Where to show that notice to learners is the owner's decision (a single credits/licences page line is the least visible option). This is not legal advice.

## ADR-149 — Attempt trust stamp and answer-key trust (20 November 2026)
- **Owner-approved strategy (2026-11-20 14:58 IST):** record every attempt permanently; decide at calculation time how much to trust it; stamp before the first learner answers Series 1.
- **Stamp:** an `after insert` trigger on `study_attempts` writes one row to `study_attempt_trust` in the same transaction, with the trust level of the exact question version at that moment: `reviewed` (normal fully reviewed content), `verified`, `ai-checked`, `key-unverified` (Medretica QBank · Series 1), `key-disputed`, or `unknown`. If trust cannot be computed the stamp says `unknown`; the learner's answer is never blocked. Attempts themselves are unchanged and immutable.
- **Key decisions:** `question_key_verification_events` (append-only, service role only) records AI checks, verification and disputes per exact question version; the latest event wins. The collection list in `question_key_trust_v1` is tested against `COLLECTIONS` in the app.
- **Privacy:** both tables are service-role only; stamps are erased with their attempt (foreign key, cascade). Learner export does not include stamps yet (system metadata; recorded gap).
- **Not yet:** derived views (mistakes, revision, Study Now, FSRS, mastery) do not filter by trust yet; that is required before Series 1 is opened to all learners. Until then only the Admin can answer Series 1 questions.
- **No backfill:** `study_attempts` was empty when this shipped (checked 2026-11-20).

## ADR-150 — Matching Series 1 questions to NMC concepts (20 November 2026)
- **Owner go-ahead (2026-11-20 16:38 IST):** 300-question test batch, matched to the most specific existing NMC concept; questions without a confident match go to review, never a guess.
- **Matcher:** `src/domain/concept-matcher.js` (`lexical-nmc-v1`), pure and tested. It searches the current concept identities (1,543 labels + 904 aliases) inside the question's own NMC subject only; stem hits weigh most, then the keyed answer and topic tag, then the explanation; longer names count as more specific; generic single words are ignored; a name contained in a stronger candidate's matched name does not compete. A question is matched only if the winner scores at least 3 and beats the runner-up by 1.5; otherwise it is `needs-review` with its top three candidates. Dental and "Unknown" are excluded.
- **Running it:** manual workflow `map-dataset-concepts.yml` (main only, typed confirmation) reads the private staging table, picks the batch (default 16 single-answer questions with explanations per subject, fixed order), writes `dataset_question_concept_matches` (service role only). Logs show counts only. Reruns keep rows that have been reviewed.
- **Next:** accuracy is measured on a random sample read through the database connection before any import; review decisions are recorded per row (`confirmed`, `corrected`, `rejected`).

## ADR-153 — One readable type system and content-first layout (21 November 2026)
- **Amended by ADR-222 (owner 2026-12-13):** question and teaching text take the digits 0-9 from a system font ("MLOS Digits"); the font is otherwise unchanged.
- **Amended by ADR-225 (2026-12-13):** every page takes the digits 0-9 from "MLOS Digits"; letters stay Atkinson.
- **Owner request (2026-11-21 00:51 and 00:58 IST):** review fonts, boxes and spacing on phone, tablet and desktop, then fix them.
- **Font:** Atkinson Hyperlegible (SIL OFL 1.1, Braille Institute), self-hosted in `web/fonts/` (latin 400/700 woff2, ~35 KB total; licence file alongside), with a system-font fallback. Chosen because it separates I/l/1 and 0/O, which matters for medical codes (GM9.8, IL-1). Georgia is no longer used; one family everywhere. No third-party font request; CSP unchanged (`default-src 'self'`).
- **Type scale:** root 16px; every `font-size` in the learner/admin sheets snapped to 12, 14, 16, 18, 22 or 28px (headings keep their `clamp()` sizes). The decorative miniature app mock-up on the sign-in page keeps its own scale. Text fields are forced to 16px so iPhone Safari does not zoom on focus.
- **Layout rules (`web/ui-foundation.css`, loaded last on every page):** 12px minimum for labels; running text capped at 70 characters; disclosures at least 44px tall; Home stats in one compact three-column row on all devices; Concept Notes controls aligned to one 44px row; side panels and the Vault index stop sticking on short (landscape phone) screens; submenu arrows recede until hovered or focused. The NMC catalogue now highlights Library › Subjects & Topics instead of Home.
- **Not done (proposed, needs owner choice):** phone bottom tab bar; moving Concept Notes filters into a bottom sheet; NMC catalogue sticky search with collapsed rows.

## ADR-154 — Phone bottom tab bar, filter sheet, sticky NMC search (21 November 2026)
- **Owner go-ahead (2026-11-21 02:07 IST):** build the three follow-ups proposed after ADR-153.
- **Bottom tab bar (phone ≤700px, signed-in):** Home, Study, Library, Exams with icon + label, current area marked (`aria-current`). Rendered by `tabBarMarkup` in `web/navigation-view.js`; the header menu still holds every section. Hidden for guests, the Admin workspace, during a locked exam section (`main.exam-active`), while the phone menu drawer is open, and in print. Body gets bottom padding so content is never covered.
- **Concept Notes filters (phone):** "Search & filters" opens as a bottom sheet over a dimmed page with a "Done" header, so notes are no longer pushed down. "Study these questions" becomes the full-width primary action. Tablets and desktops keep the inline disclosure. Browser checks now close the sheet before touching page content, as a learner would.
- **NMC catalogue:** the search form stays visible while scrolling (sticky under the header; 119px on phone, field names kept as accessible labels); compact topic rows; 44px links.

## ADR-155 — Phone navigation Version 4: area menus, resume bar, reading mode (21 November 2026)
- **Owner decision (2026-11-21 05:50 IST):** "build version 4" of the design canvas (Medretica phone navigation proposal, page "Version 4 — learner-aware").
- **Scope:** phones (≤700px), signed-in, inside Home/Study/Library/Exams. iPad, desktop, guests, Account and Admin pages are unchanged and keep the ≡ drawer.
- **Bottom tabs:** tapping another area returns to the last page used there (device-local `mlos-nav-last-v1`); tapping the current area, pressing-and-holding any tab (450 ms), or the "Area › Page ▾" chip under the header opens that area's menu sheet. The tab handler runs in the capture phase so Library's in-page view switching cannot swallow it.
- **Menu sheet:** "For <concept>" shortcuts when a canonical `concept` is in the URL (Notes, Questions, Flashcards, Graph, Compare, My notes — all honour the library `concept` filter); ★ Pinned (the existing navigation pins, shared with desktop); "Your pages" (≤4, from device-local visit counts `mlos-nav-visits-v1`, topped up from defaults); "All N pages" grouped (Library: Browse/Visual/Tools/Yours; Study: Start/Practise/Browse); "All sections & settings" opens the existing drawer, which keeps every older tool.
- **Header:** ≡ and the appearance button are hidden inside the four areas; dark mode moved into the account menu (phone only).
- **Resume bar:** shows the learner's unfinished study session from a device-local record written by the Study page (`mlos-study-resume-v1`: user id, session id, position, total, time — no question content). Keyed by learner, expires after 7 days, cleared when the session closes or its summary shows; ✕ hides it for that session. No server endpoint lists open sessions yet, so a session started on another device does not appear.
- **Reading mode:** a learner's own downward swipe/wheel tucks the header and bottom bar away and shows a small pill; scrolling up, focus entering the navigation, a hash jump or tapping the pill brings them back. Anchor/focus scrolling never collapses them. Reduced-motion disables the slide.
- **Header search:** typing shows "Do" actions (e.g. Start mistake review) and "Go to" pages above the existing content search; Enter still searches questions and notes.
- **Large stat numbers** use the system font (Atkinson's slashed zero read as a "not allowed" sign).
- **Not built (needs data):** count badges on tabs/menu rows and per-concept counts — no honest source yet; added when the learner model exposes them.

## ADR-156 — Fewer edge functions, quieter alerts, one retired stream (22 November 2026)
- **Owner request (2026-11-22 01:33–01:42 IST):** simplify the app as far as possible without weakening security, best practice or performance; "apply all".
- **`learner-experiment-api` merged into `study-api`** as `/answer-confidence`, `/answer-confidence/status`, `/answer-confidence/export` (`study-api/_shared/answer-confidence.ts`). Same server entitlement check (`learner_feature_allowed_v1`), same validation, same RPC; it now runs behind study-api's existing sign-in and runtime-access gate. Not quota-counted, as before. The confidence write still happens after the answer is accepted (one extra request per answer while the flag is on); folding it into the answer request is a later protocol change.
- **`nmc-admin-preview` merged into `owner-api`** as `/nmc-preview`, `/nmc-preview/batch`, `/nmc-preview/batch-accept` (`owner-api/_shared/nmc-preview.ts`). Pins and checksums unchanged; the routes run only after owner-api's admin, runtime-access and two-factor gate (test-enforced).
- **Alert retry backoff:** owner alert emails had never been delivered — 11,276 failed delivery events for 45 alerts, 8,019 of them `alert_delivery_not_configured` since 24 Oct 2026, because every 15-minute run retried every failing alert. Retries now double from 15 min to a 24 h ceiling (`src/domain/alert-delivery-backoff.js`); a history-read failure still attempts delivery. Delivery itself still needs `RESEND_API_KEY` and `MLOS_ALERT_FROM` configured.
- **Retired `study_learning_event_stream_v1`** (`20261122010000_retire_learning_event_stream_v1.sql`): no caller in code, scripts or database function bodies; v2 keeps every v1 family.
- **Kept, on review:** `concept-http-check.html` stays public — it is noindex, disabled off exact preview origins, and is the only way to run the signed-in acceptance checks (browser automation cannot read tokens). `retention-probe-api` stays separate (research consent isolation). `review-api` and `owner-api` stay separate (temporary per-gate grants vs owner authority). The `*_legacy_v1` database functions stay: `publish_v2 → v1 → legacy` and `study_record_attempt → attempt_legacy` are live call chains. One concept page: deferred — all four note views already share `renderCanonicalNote`, so merging pages is a UX choice, not a code saving.
- **Deploy order (not yet done, needs owner go-ahead):** deploy `study-api` and `owner-api`, then the web build, then delete the two old functions in Supabase; apply the migration; deploy `infrastructure-monitor`.

## ADR-157 — Confidence inside the answer request; NeuralVault is the single note reader (22 November 2026)
- **Owner decisions (2026-11-22 03:46 IST):** "Do it now" for sending confidence with the answer; "NeuralVault" as the one place learners read a note.
- **Confidence:** `POST study-api /sessions/:id/answer` accepts an optional `confidence` (`guess|unsure|fairly_sure|certain`; invalid values are refused before any write). It is recorded only after the attempt, scoring, revision and recommendation steps, through the same entitlement check and `study_record_answer_confidence_v1`, and never throws: the response carries `answerConfidence: {saved, code}`. One request per answer instead of two. Image-detection answers (their own endpoint) keep the separate `/answer-confidence` POST as fallback. The experiment stays observational: no authority over score, revision or Study Now.
- **NeuralVault as the single reader:** Library's Concept Notes, References and Saved views show a note card (title, section titles, "Read in NeuralVault") instead of the full body (`noteSummaryCard` in `web/canonical-note-reader.js`). Compare and Skills keep the full note because the activity needs it; Recall keeps its reveal. Removed the unused `noteMarkup` in `content-workspace-view.js`.

## ADR-159 — Content database on Cloudflare D1: schema and guards built locally (27 November 2026)
- **Owner decision (2026-11-27 05:32 IST):** "I want to move to cloudflare" (write and publish, and what learners read), then "Start step 1". Step 1 is local only: the 25 Nov hold (no commits, pushes or live changes) still applies. Numbered 159 because ADR-158 is on the held branch `feat/alert-log-retention`.
- **Scope:** 37 tables captured read-only from production on 2026-11-27 (`ops/d1-content/postgres-schema-snapshot.json`, metadata only): content_* (28), neural_* (2), medical_* (2), source_rights_events, foundation_objective_revisions, question_exam_evidence_events, question_key_verification_events, historical_exam_item_events. Stay on Supabase: auth, study_*, consumer_*, owner_*, learner_*, exam_*, study_catalog. dataset_* is out of scope while the MedMCQA import is on hold.
- **Schema is generated, not hand-written:** `ops/d1-content/build-d1-schema.js` turns the snapshot into `cloudflare/d1-content/0001_content_schema.sql` (STRICT tables; uuid/jsonb/arrays as TEXT, JSON validated; timestamps as UTC ISO text with milliseconds so text order is time order) and `0002_content_guards.sql`. `--check` fails if the files drift from the snapshot. All 172 Postgres CHECKs carry over; regexes become GLOB/length tests where exact, verified against the original regex on >1,000 generated strings. Three regexes cannot be expressed in SQLite and are Worker rules (`worker-checks.json`).
- **Guards:** the 21 append-only tables refuse UPDATE/DELETE with the same messages as Postgres; intake-batch, library-import, draft-after-acceptance and review-event guards are SQLite triggers in Postgres order. No guard is added that Postgres lacks (review events stay updatable as today).
- **Worker duties (no SQLite equivalent; listed in `worker-checks.json`):** rebuild the concept name index in the same D1 batch as an acceptance or identity revision (`identityNameStatements`); fill review target type/id; confirm a question is `in_review` in study_catalog (still on Supabase) before a review insert; take user ids only from the verified Supabase token (15 foreign keys to auth.users and to tables staying on Supabase are dropped); check Admin/reviewer grants in D1 on every route (`src/adapters/d1-content-access.js`), replacing row-level security; extend account erasure to D1 rows (reviewer grants cascaded on user deletion; neural_personal_annotations holds learner text).
- **Scope widened (owner, 2026-11-27, answer to "where should the published question list live"): "Move answers too".** Supabase keeps only sign-in. The snapshot now covers all 86 public tables except dataset_* (MedMCQA on hold): adds study_* (23, incl. study_catalog), exam_* (5), learner_* (5), owner_* (11), consumer_* (5). Reason: reviews and publishing update study_catalog in the same transaction, and 67 database functions read it, so splitting content from answers would need cross-database writes.
- **Full-scope result:** 821 columns, 391/391 CHECKs carried over (4 regexes as Worker rules), 73 indexes, 55 in-scope foreign keys. 29 append-only tables plus 17 learner-evidence tables that are deleted only by account erasure: Postgres allowed that delete through the session setting `mlos.privacy_erasure`; D1 has none, so the erasure batch opens a window row in `mlos_privacy_erasure_mode` as its first statement and closes it as its last (atomic, tested). Session presentations and transfer-pair validations keep their guards; attempt presentation/trust stamping become Worker duties.
- **Sign-in gate in the Worker (`src/adapters/content-worker-auth.js`):** the project signs tokens with ES256, so the Worker verifies signature, issuer, audience, expiry and session claim locally (keys cached 10 min) before calling Supabase for the live user (signed-out sessions, two-factor factors) and runtime access; then Admin in D1 and the ADR-141 two-factor rule, same codes as owner-api. First route: `GET /content-api/me`.
- **New limits to plan for:** D1 refuses rows over 2 MB — study_catalog (576 KB today) must be split per question before it grows, and owner coverage snapshots must stay small or move to R2. Answers now count against D1's 100,000 rows written a day on the free plan (each index adds a write).
- **Not done:** the remaining Worker routes and almost all of the 219 Postgres functions' logic (publish, retract, identity edits, review workflow, answer recording, sessions, exams), the copy rehearsal (step 2), D1 binding in wrangler.jsonc (adding it before the database exists would break Workers Builds). No live database, Worker or configuration was changed.

## ADR-160 — Published question list as rows on D1 (27 November 2026)
- **Why:** Postgres keeps the published question list (`study_catalog`) as one JSON row. D1 refuses rows over 2 MB, and the list would pass that at a few thousand questions; every review or publish also rewrote the whole row. It holds 0 questions, 1 concept and 8 sources today (2.6 KB stored), so this is the cheapest time to change it. Owner instruction 2026-11-27 06:02 IST: "Do what is necessary and do next task".
- **Layout (`cloudflare/d1-content/0003_catalog.sql`):** `catalog_meta` (schema version, catalog version that only moves forward), `catalog_concepts`, `catalog_sources`, `catalog_questions` (one row per question version), `catalog_question_concepts`, `catalog_question_sources`, each with a position so the original order is kept. Row rules mirror `validateCatalog`: version id = question id @ version, supersedes chain, publication time only on published/retired, one published version per question, one primary concept per question version.
- **Reviews are not duplicated:** the old JSON embedded a copy of each review; `record_content_review` built that copy from `content_review_events`. Rows read reviews from `content_review_events` only. The copy step checks the two agree (`catalogReviewMismatches`) and reports any drift instead of choosing one silently.
- **Readers keep the same contract:** `readCatalog` (`src/adapters/d1-catalog.js`) rebuilds `{schemaVersion, concepts, sources, questions}` exactly and runs it through the existing `validateCatalog`; a round trip of a published + draft catalog is byte-identical in tests. The 67 Postgres functions that read `study_catalog.body` are rewritten against these tables or `readCatalog` as each route moves.
- **No new guards:** Postgres had no update/delete guard on the catalog, so none is added; making question versions permanent is left as a separate proposal.

## ADR-161 — Question and note reviews on D1 (27 November 2026)
- **Owner instruction:** "Ok next" (2026-11-27 06:09 IST), continuing step 20.
- **Ported:** `record_content_review` → `recordContentReview`, `record_neural_note_review` → `recordNeuralNoteReview` (`src/adapters/d1-reviews.js`), plus their target builders `current_review_target_sha256`, `content_media_review_target`, `current_neural_note_review_target_sha256`, `current_source_fingerprint_sha256` (`src/domain/review-targets.js`). Routes `POST /content-api/reviews` and `/content-api/note-reviews` take and return the same fields and error codes as review-api.
- **Fingerprints match Postgres exactly:** `src/domain/pg-jsonb.js` reproduces `jsonb::text` (key order by byte length then bytes, ", "/": " spacing, escape_json rules) and keeps stored numeric text (1.50 stays 1.50) with its own strict parser. Checked against production Postgres (read-only): 3 edge-case values, all 7 public source fingerprints, and the medical/references/rights targets of a test question. Sorting uses ICU en-US with a byte tie-break, matching the database collation `en_US.UTF-8` (ICU) on 34 tricky ids. Postgres rewrites number forms such as `1e3` to `1000`; copied data already arrives normalised.
- **Reviewer rule corrected:** `has_active_reviewer_grant` requires the reviewer to be the content Admin and to hold an unexpired grant; `hasActiveReviewerGrant` now joins both (the step-1 version checked the grant only).
- **No row locks in D1:** the Worker checks in the Postgres order, then writes one batch (event + status + catalog version). New triggers (`0004_review_guards.sql`) re-check question status, self-review and an earlier rejection inside the write, so a change between check and write is refused and nothing is half-written (tested). Note-review status (verified/rejected/in_review) is computed in the same batch.
- **Copy order (for step 2):** tables (0001, 0003) → copied rows → guards (0002, 0004), so historical rows are not re-judged as new writes.
- **Remaining review-api routes not yet ported:** batch reviews with measurements, full question review bundle, AI-test reviews, rights resolution, workflow measurements.

## ADR-162 — Publishing on D1 (27 November 2026)
- **Owner instruction:** "Next" (2026-11-27 06:18 IST), continuing step 20.
- **Ported:** `publish_verified_content` → `publishVerifiedContent`, `publish_verified_neural_note` → `publishVerifiedNeuralNote` (`src/adapters/d1-publish.js`), with the same checks, order and messages: verified status, all sources present, rights resolved (allowed status, a rights event, fingerprint equal to the current source), exactly three approved reviews whose fingerprints equal the current targets, no newer published version. Publishing retires the previously published version (which keeps its publication time) and moves the catalog version.
- **No HTTP route:** in Postgres both functions are service-role only and no edge function calls them; the move keeps that. Learner publication still needs an explicit owner instruction.
- **Batch assertions instead of row locks:** each publish batch starts with `INSERT INTO mlos_batch_assertions … SELECT code, (condition)` (0004). A true condition stores nothing (`RAISE(IGNORE)`); a false one aborts the batch. Questions assert that the catalog version is unchanged (reviews, statuses, sources and other versions all move it) and that the rights events are the ones checked; notes also assert status, no newer published note and the three review fingerprints. On abort the Worker re-runs its checks to report the precise reason, else `publication_conflict_retry`. Tested with a change injected between check and write.
- **Not yet ported:** the bulk library publish chain (`content_library_review_publish_v2` → `_v1` → `_legacy_v1`, with `content_library_validate_legacy_v1`), audience widening and status changes.

## ADR-163 — Library imports on D1: stage, bulk publish, widen (27 November 2026)
- **Owner instruction:** "Next" (2026-11-27 06:26 IST), continuing step 20.
- **Ported:** `content_library_stage_v1` → `stageImport`; the publish chain `content_library_review_publish_v2` → `_v1` → `_legacy_v1` with `resolve_source_rights`, `record_full_question_review_bundle`, `publish_verified_content`, `neural_create_canonical_note_draft`, `neural_submit_canonical_note_for_review`, `publish_verified_neural_note` and the merge helpers → `planLibraryPublish` (`src/domain/library-publish.js`, pure) + `publishImport` (`src/adapters/d1-library.js`); `content_library_widen_audience_v1` → `widenAudience`. Routes `/content-api/imports` (list, stage, detail, publish, widen) take and return what content-library-api does; publish errors use its 409/500 list.
- **Manifest checks:** the edge function runs the JavaScript `validateImport` then Postgres `content_library_validate_v1`; the Worker runs both (`src/domain/library-manifest-pg.js` is a line-by-line port of the Postgres validator and `question_intelligence_validate_v1`), so a manifest passes only if both accept it. The stored manifest is the Postgres jsonb text and the digest is its sha256, as before.
- **One write for the whole import:** the plan runs in memory (same order of checks, same in-transaction timestamps, same catalog-version count) and is written as one D1 batch (a batch is one query against D1's per-request limit and one transaction). It starts with assertions: catalog version unchanged, import still unpublished with the same digest, and the notes of the import's concepts unchanged; otherwise `publication_conflict_retry` and nothing is written (tested). Lists are passed as one JSON value because D1 allows 100 bound values per statement.
- **Postgres behaviours kept on purpose (not fixed here):** a note whose only rights are the automatic owner_waived is refused at publish (notes need a real rights decision); rights statuses in the decision loop are read from the body copied before the loop; `source_rights_events.source_id` is unique, so re-resolving a source that already has an outdated rights event fails (`import_publication_failed`); imported note reviews are inserted directly with the curating Admin as author and reviewer.
- **Review guards narrowed (correction to ADR-161):** the database triggers now enforce only what Postgres enforced on every insert (question exists and is in review; note in review). Self-review and earlier-rejection checks stay in `recordContentReview`/`recordNeuralNoteReview`, which now re-check "no rejection yet" with an assertion inside their own write (tested). The step-161 triggers would have blocked every import with notes.
- **Text rules measured on production:** `content_library_text` treats Unicode spaces (NBSP, NEL, U+1680, U+2000–200A, U+2028/2029, U+202F, U+205F, U+3000) as spaces but not U+FEFF; the step-1 normaliser handled ASCII only and is corrected (`PG_WHITESPACE`). Lowercasing equals JavaScript's. Signature and merge output checked against Postgres.
- **admin_preview (ADR-147) supported in the question rows:** allowed status with a publication time; the catalog validator checks it like a retired version (it predates ADR-147).
- **Known difference left as it is:** the browser/edge `content-library.js` normaliser uses JavaScript `\s`, which differs from Postgres on U+FEFF and NEL; it only affects the Admin pre-check display (`duplicateTargets`), not what is stored.

## ADR-164 — Remaining review-api content routes on D1 (27 November 2026)
- **Scope:** `/queue`, `/note-queue`, `/note-drafts`, `/source-rights`, `/full-question-review`, `/structured-review-batch`, `/review-measurements` (+ `/summary`), `/reference-review-batch` (+ `/summary`), `/admin-search` and `/pipeline-status` now run on D1 (`src/adapters/d1-content-admin.js`, `d1-reviews.js`, routes in `src/server/content-d1-api.js`) with review-api's parameter checks and error codes. The study-side routes (`/learner-reports`, `/transfer-pairs`, `/retention-probe/authorization`) move with answers and sessions.
- **Reviews as read, plan, commit:** each write loads its context in a few queries, checks in the Postgres order, then commits one batch that starts with a `catalog_unchanged` assertion (notes also `note_reviews_unchanged`). A changed catalog fails with `review_conflict_retry` (409) instead of a row lock. A 500-target structured batch uses ≤20 reads and one write, inside D1's 50-queries-per-request free limit.
- **Postgres numbers reproduced:** `numeric` division uses `select_div_scale` (`src/domain/pg-numeric.js`, 11 cases checked on production); medians are `percentile_cont(0.5)` rounded half to even, as `round(double)` does (checked: 1.5→2, 2.5→2, 22.5→22). Rates are returned as the nearest JavaScript number, as the browser client already receives them.
- **Pipeline status:** the function body is byte-identical to production (md5 of `prosrc`); counts come from the question rows. Key order and the timestamp text (`…00.12+00:00`, trailing zeros removed) were measured on production and are pinned in tests.
- **Kept as in Postgres:** the `/source-rights` route still refuses `owner_waived` (only the import path sets it); one rights event per source (`source_rights_already_resolved`, 409); note-draft version races map to `neural_note_draft_conflict_retry`.
- **Stricter than before:** `/pipeline-status` and `/me` now pass the Worker's two-factor gate (ADR-141) like every other route; review-api skipped it for those two.

## ADR-165 — owner-api concept work on D1 (27 November 2026)
- **Scope:** concept drafts (save, inspect), acceptance (single and the pinned NMC batch), subject-revision batches, identity label/alias edits and NMC objective wording edits now run on D1 (`src/adapters/d1-concepts.js`), with owner-api's routes, body limits, checks and error codes (`src/server/owner-d1-routes.js`, mounted under `/owner-api/…` in the content Worker behind the same sign-in, Admin and two-factor gate). The four Postgres views are in `cloudflare/d1-content/0005_views.sql`.
- **Checked against Postgres, not only read:** `scripts/d1-concepts-parity-db-check.js` runs the repo migrations in PGlite and the D1 ports on the same 62 calls. Results (including jsonb key order), error codes and 29 stored rows in 7 tables are identical; the 16 function bodies are md5-identical to production. Added to CI next to the other concept db-checks.
- **Advisory locks replaced:** each call reads, plans in memory and commits one D1 batch, guarded by assertions (catalog version, concept metadata, latest draft revision) and unique keys (request IDs, revisions, the name index). A batch that loses a race is re-planned once from fresh state, which then answers like the serialised Postgres call (replay, stale, conflict); a second loss returns the call's stale/conflict code. The 181-concept Physiology pilot batch is one write and ≤12 reads.
- **Locale measured on production:** `\s` treats NBSP as a space (en_US.UTF-8) and `[[:cntrl:]]` is exactly U+0001–001F and U+007F–009F. PGlite runs in C.UTF-8 (NBSP is not `\s`), so the parity check avoids NBSP and a unit test pins the production result.
- **Kept as in Postgres:** an objective wording with a control character fails on the table CHECK, which owner-api reports as 503 `objective_edit_unavailable`; `/nmc-preview/batch-accept` maps errors by the `concept_…` prefix, so a non-Admin would see 409 `batch_accept_failed` (unreachable behind the gate).
- **Known differences:** timestamps are milliseconds (Postgres: microseconds), so `recordedAt`/`acceptedAt` of rows copied from Postgres lose their last three digits; `pg_column_size` limits use the canonical jsonb text size (all are above the route body limits that apply first). `concept_classification_revision_v1` has no caller and is not ported.
- **Pinned data is injected:** the foundation registry and the NMC batch/preview files come through `deps` (`foundationData`, `nmcBatch`, `nmcPreview`); the Worker entry supplies fetchers when the binding is added. `md5` is pure JavaScript (`src/domain/md5.js`), since Web Crypto has no MD5.
- **Repository drift fixed:** production migration `20261123215520_concept_classification_revisions` existed only in the ledger; it is restored byte-for-byte (md5 equal to the ledger text). Its header cites "ADR-158", which in this repo is the held alert-log-retention decision; the text is left unchanged.

## ADR-166 — owner-api routes without sign-in data on D1 (27 November 2026)
- **Scope:** `/audit-events`, `/billing-summary`, `/feature-flags` (read and set), `/infrastructure-alerts`, `/content-coverage`, `/content-integrity`, `/source-watch` (+ `/sightings`), `/syllabus-baseline-drafts`, `/syllabus-review-preflight/{id}` and `/foundation-objective-drafts` now run on D1 (`src/adapters/d1-owner.js`, `src/server/owner-d1-reports.js`), with owner-api's checks and error codes. Ports of 8 Postgres functions; the PostgREST selects return the same row shapes (`restRow`: timestamps as Postgres JSON text, jsonb and arrays parsed, booleans).
- **Checked against Postgres:** `scripts/d1-owner-parity-db-check.js` runs the exact function text from the migrations in PGlite (tables they read are created with the production column names; the owner migrations cannot run whole there because they schedule `pg_cron`/`net`/`vault` jobs). 42 calls give the same results, error codes, key order and timestamp text; stored rows are identical. Added to CI.
- **Production function text:** 8 bodies are md5-identical to the repo. `syllabus_baseline_draft_save_v1` and `syllabus_baseline_review_preflight_v1` are identical once full-line comments are removed: production received a comment-free copy of `20261117150000`. No logic difference.
- **Consistency of reports:** integrity and source watch compare the catalog stamp `readCatalog` read before the rows with the stamp after all reads (owner-api did the same with its single-row read); a change returns `…_catalog_changed_retry` (409). Coverage snapshots read rows in insertion order where Postgres used heap order without `ORDER BY`.
- **Dependency recorded:** `owner_infrastructure_alerts` and `owner_infrastructure_snapshots` are written every 15 minutes by `infrastructure-monitor` (Supabase `pg_cron` → `net.http_post`). Moving those tables means moving that writer to a Cloudflare cron trigger; not done here.
- **Not yet ported (open decision):** `/dashboard`, `/access-signals`, `/learner-funnel`, `/learners`, `/learner`, `/learner-actions` and `/trace-watermark` join learner data with `auth.users`, `auth.sessions` or `auth.mfa_factors`, which stay in Supabase. How the Worker obtains those sign-in facts needs an owner decision.

## ADR-167 — Sign-in facts through small Supabase lookups (27 November 2026)
- **Owner decision (15:46 IST):** of three options (narrow Supabase lookups, the Auth admin interface only, a periodic copy in D1), the owner chose option 1: "Small sign-in lookups in Supabase". Supabase keeps sign-in only; learner data stays in D1 and is joined in the Worker.
- **Lookups:** `supabase/migrations/20261127120000_signin_lookups.sql` adds four read-only, service-role-only functions that read only `auth.users`, `auth.sessions` and `auth.mfa_factors`: `signin_users_v1` (by ID, ≤1000), `signin_user_search_v1` (email contains / exact ID, ≤25), `signin_overview_v1` (account counts, recent sign-ups, two-factor, Asia/Kolkata weekly sign-ups; Admin IDs passed in from D1) and `signin_session_signals_v1` (sessions, distinct IPs and automation user agents per user). **Not applied:** applied only when the owner lifts the 25 Nov hold. Suspend/restore and watermark tracing keep using the Auth admin interface (bans, user pages).
- **Worker side:** `src/adapters/signin-directory.js` is the only code that reaches these (six methods, so another sign-in provider can stand in); `src/adapters/d1-learner-admin.js` and `src/server/owner-d1-learners.js` port `/dashboard`, `/access-signals`, `/learner-funnel`, `/learners`, `/learner`, `/learner-actions` (throttle, beta, suspend/restore with the ban rollback) and `/trace-watermark` with owner-api's checks, flows and error codes.
- **Checked against the original functions:** `scripts/d1-learner-admin-parity-db-check.js` builds a stand-in `auth` schema in PGlite, runs the original all-in-Postgres functions and the split design (D1 + lookups) on the same synthetic users, sessions, two-factor factors and activity (deleted, banned, admin and unconfirmed accounts; integer, text, fractional and negative durations; IST day grouping): 35 comparisons equal in values and key order, except generation times, new random IDs and `now() + hours` throttle ends. Added to CI.
- **Intended differences:** the dashboard's `databaseBytes` and `publicTableCount` now describe the D1 database (D1 result size; user tables in `sqlite_master`), not Postgres. Dashboard probes (Supabase Storage buckets, edge health, GitHub workflow runs) are injected (`deps.storageBuckets`, `deps.edgeHealth`, `deps.workflowHealth`); without them they report `unavailable`/`degraded`.
- **Checked on production (read-only):** the sign-in gate `learner_runtime_access_v1` reads only `auth.*`, so it is unaffected by moving learner tables. Nine of the ten original functions are md5-identical to the repo; `owner_admin_access_summary_v1` differs only in layout.

## ADR-168 — Infrastructure monitor on a Cloudflare cron trigger (27 November 2026)
- **What moves:** the 15-minute monitor (`supabase/functions/infrastructure-monitor`, run by Supabase `pg_cron` → `net.http_post`, schedule `*/15 * * * *` read from production) now has a Cloudflare version: `scheduled()` in `cloudflare/content-worker.js` runs `src/server/infrastructure-monitor.js`, which records results in D1 through `src/adapters/d1-infrastructure.js` (ports of `owner_infrastructure_snapshot_upsert_v1`, `owner_infrastructure_alert_evaluate_v1` via `owner_monitor_record_provider_v1`, and `owner_monitor_record_notification_delivery_v1`). Same alert rules (two unhealthy open, two healthy resolve, `configured` neutral, warning → critical escalates, 6-hour repeat, stable idempotency keys), same e-mail, same delivery backoff.
- **Checked against Postgres:** `scripts/d1-infrastructure-parity-db-check.js` runs the repo migrations in PGlite and the port over the same probe sequence (26 calls; every notification kind occurs); results and 14 stored rows in 5 tables are equal apart from times and new IDs. Production bodies match the repo in logic (evaluator identical once comment lines are removed; the two wrappers differ only in layout). Added to CI.
- **Changes on purpose:** secrets come from the Worker environment (`RESEND_API_KEY`, `MLOS_ALERT_FROM`, `SENTRY_*`), not Postgres Vault; no HTTP entry point, so no `x-mlos-monitor-key`; the `supabase` probe now checks sign-in (`/auth/v1/health` and one sign-in lookup), because the dashboard function it read moves to D1; a new `d1` probe applies the old database-size budget (`MLOS_D1_BUDGET_BYTES`, default 500 MB) to D1's reported size. The alert recipient is the Admin from D1, with the e-mail from the sign-in directory.
- **Cutover order (not done):** add the cron trigger and secrets with the D1 binding, copy the alert tables, then disable the Supabase job `mlos-owner-infrastructure-monitor-v1`, so only one monitor writes. Until then the Supabase job remains the live monitor.
- **Test double:** `tests/helpers/d1-sqlite.js` now reports `meta.size_after` (page count × page size) like D1.

## ADR-169 — Study sessions and answers on D1, checked against the full migration chain (27 November 2026)
- **What moves (functions only; study-api routes follow):** `src/adapters/d1-study.js` ports the core answer loop: `study_start_session` (with `study_open_ordinary_session_id_v1`), `study_record_attempt` (with `_legacy_v1`, the BEFORE INSERT presentation trigger `study_bind_question_presentation_v1`, and the AFTER INSERT trust stamp `study_stamp_attempt_trust_v1` / `question_key_trust_v1`), `study_advance_session`, `study_cancel_session`, `learner_request_quota_v1`, `learner_feature_entitlements_v1` and `learner_feature_allowed_v1`. They return the same objects, including the `{"error": …}` results; where Postgres raises, the port throws `study_write_failed`, the code study-api already answers for a failed call. The per-learner advisory lock becomes assertions in the same D1 batch plus one re-plan; a duplicate request seen at commit re-plans and returns the stored receipt.
- **Checked against Postgres with the real triggers:** a new fixture, `tests/helpers/pg-migration-chain.js`, runs all 121 repo migrations in PGlite (stand-ins only for platform parts: `auth.*`, `extensions.digest`, Vault, `net.http_post`, `cron.*`; three one-time production-data steps skipped by name). `scripts/d1-study-parity-db-check.js` makes 80 comparisons (calls, errors and the stored session, attempt, trust and counter rows). Added to CI.
- **Production bodies:** all 55 study-side functions (study-api, retention-probe-api, content-library-api snapshot, review-api study routes, and the triggers they fire) were compared with production by md5: 46 identical, 9 identical once comments and whitespace are removed. The repo migrations therefore stand for production for the rest of the study port.
- **Kept as is:** Postgres allows one open session per learner (`study_sessions_one_active_per_learner`), including an open retention-probe session, so starting an ordinary session while a probe session is open fails on both (a 500 for the learner). Recorded, not changed.
- **Not yet:** the study-api routes on the Worker (learner sign-in gate, session state and summary, answer route with the revision rebuild, schedule decision, recommendation transport and answer confidence), then the remaining study, exam, vault and retention-probe functions. No live change.

## ADR-170 — study-api session loop on the Worker (27 November 2026)
- **What moves:** `src/server/study-d1-api.js` serves the study-api routes a session needs, at the same paths with the same checks, status codes and bodies: the learner gate (`authenticateLearner`: the Admin gate's token, user and runtime-access checks without the Admin requirement), the request quota with 429 and `Retry-After`, `GET /features`, `/answer-confidence` (status, export, record), `GET /questions`, `POST /bookmarks`, and `/sessions` (start, state, summary, answer, next, cancel). The Worker entry sends paths under `/study-api/` there. The other study-api routes (revision, Study Now, vault, exam, diagnostics, export, memory judgments, media, visual detection, retention consent) answer 404 `route_not_found` until their step.
- **Functions added to `src/adapters/d1-study.js`:** `study_rebuild_revision_state`, `study_record_schedule_decision`, `study_record_recommendation_transport_event_v1`, `study_record_answer_confidence_v1`, `content_media_prompt` and `content_admin_status_v1`; all six bodies equal production in logic (normalised md5). The parity check now makes 134 comparisons, including the revision, decision, transport and confidence rows.
- **Casts Postgres does implicitly:** event times are cast as Postgres would for the ISO forms the server writes, plus the special words `now`, `today`, `yesterday`, `tomorrow` and `epoch`; `infinity` (no JavaScript date) and other free-form dates raise here where Postgres might accept them. Booleans accept Postgres's spellings. Times are kept to milliseconds. The server writes only ISO times, so these differences cannot occur through the routes.
- **Same behaviour kept:** an answer is saved first; the revision rebuild, schedule decision, Study Now transport and answer confidence that follow never turn a saved answer into an error (warnings are logged as before). A session ID that does not cast to a UUID is a 500 `study_read_failed`, as PostgREST makes it.
- **Media:** links of the form `storage://mlos-media/…` are signed through an injected `deps.signMedia` (not yet wired; R2 or Supabase Storage to be chosen). Production has no media, sessions or answers today (checked read-only), so nothing needs copying for this.
- **Not live:** no wrangler binding, no deploy, no change to the Supabase functions.

## ADR-171 — Learning-loop evidence and Study Now on the Worker (27 November 2026)
- **What moves:** the study-api routes `/revision/due`, `/revision/fsrs-shadow`, `/progress`, `/diagnostics/mistakes`, `/diagnostics/concepts`, `/revision/policy-evaluation`, `/study-now/start`, `/study-now/outcomes`, `/study-now/integrity` and `POST /memory-judgments`, with the same checks, codes and bodies. Their functions are in `src/adapters/d1-study-evidence.js`: `study_record_memory_judgment`, `study_start_recommendation_session`, `study_concept_evidence`, `study_mistake_evidence`, `study_fsrs_shadow_evidence`, `study_schedule_policy_outcomes`, `study_recommendation_outcomes` and `study_now_completion_integrity_v1` (all equal production in logic, checked by md5 on 27 November).
- **Checked against Postgres:** `scripts/d1-study-evidence-parity-db-check.js` writes the same history on both (a Study Now plan, wrong and right answers, memory ratings that agree and disagree with correctness, authoritative and shadow decisions, a hosted-browser answer, a later session, an unanswered plan, a variant answer, odd durations and a missing time) and compares all six projections at four points plus the stored rows: 95 comparisons match. Times written by the database clock are masked; event times compare exactly. Added to CI.
- **FSRS:** the shadow schedule builder is now `src/domain/fsrs-shadow-schedule.js` and takes the FSRS library as an argument, so the repo still has no package dependency. `scripts/fsrs-shadow-engine-check.js` runs it with ts-fsrs 5.4.2 (study-api's pinned version) installed outside the repo, as CI does for PGlite. The Worker passes `deps.fsrsLib` once ts-fsrs is bundled (cutover decision). Until then the shadow page answers 500 `fsrs_shadow_projection_failed` and a memory rating is saved without its shadow decision (logged, as study-api does when the decision fails). Production has no ratings today.
- **Study Now's preparation scope** uses the learner's saved profile; the learner gate now passes the sign-in `user_metadata` on.
- **Not live.** Remaining study-api routes: vault and content reports, export, exam simulator, media, visual detection, retention consent.

## ADR-172 — NeuralVault, content reports, activity and export on the Worker (27 November 2026)
- **What moves:** the study-api routes `/vault/search`, `/vault/concepts`, `/vault/concepts/:id`, `POST /vault/annotations`, `PATCH`/`DELETE /vault/annotations/:id`, `POST /vault/corrections`, `POST /content-reports`, `/activity`, `/exam-simulator/history`, `/attempts/:id/review` and `/export`, with the same checks, codes and bodies.
- **Writes:** `src/adapters/d1-vault.js` ports `neural_catalog_concept`, `neural_correction_target_snapshot`, `neural_create_annotation`, `neural_create_personal_correction`, `neural_report_content_issue`, `neural_update_annotation` and `neural_delete_annotation` (all equal production in logic). Raised errors keep the Postgres message, so the routes map them as study-api does. `scripts/d1-vault-parity-db-check.js`: 41 comparisons match, including the question-correction fingerprint (sha256 of the catalog question's jsonb text), which shows the rebuilt catalog question is byte-identical to Postgres's. Added to CI.
- **Shared read modules unchanged:** `learner-navigation.js` and `attempt-review.js` take a database client; `src/adapters/d1-rest-reader.js` gives them the same read chain over D1 (select, eq, order, range, maybeSingle), with rows in PostgREST form and the uuid cast error PostgREST gives. No logic was copied.
- **Kept as is:** a note on an unknown concept is a 500 `vault_write_failed` (Postgres raises rather than returning an error object).
- **Not live.** Remaining study-api routes: exam simulator, media, visual detection, retention consent.

## ADR-173 — Exam simulator and Exam DNA on the Worker (27 November 2026)
- **What moves:** the study-api routes `/exam-simulator/readiness`, `/exam-simulator/test-readiness`, `POST /exam-simulator/runs` and `/test-runs`, `/exam-simulator/runs/current`, `/exam-simulator/runs/:id`, `/answer`, `/review`, `/cancel`, `/autopsy`, and `/exam-dna`, with the same checks, codes and bodies. The exam runtime (`exam-runtime.js`: clock, answers, scoring, seeded order) and the GT autopsy (`gt-autopsy.js`) are study-api's shared modules, used unchanged.
- **Functions:** `src/adapters/d1-exam.js` ports `exam_mock_readiness`, `exam_assemble_mock`, `exam_mock_test_readiness`, `exam_assemble_test_mock` (the AI-test pool recomputes `current_review_target_sha256` with the existing review-target code), `exam_create_run`, `exam_apply_transition` (transition fingerprint = sha256 of the jsonb text, as stored) and `exam_dna_observations`. All equal production in logic. Comparisons Postgres writes with `<>` on values that can be NULL keep SQL's three-valued rule.
- **Checked against Postgres:** `scripts/d1-exam-parity-db-check.js` (full migration chain, with the seeded NEET-PG 2026 rule set plus a 3-question rule set): readiness and assembly for both pools before and after AI-test reviews, runs built with the real exam runtime (create, replay, collisions, answer, review, stale revision, cancel, completion with receipt, error cases) and Exam DNA over verified and draft occurrences, a retraction and recalled items, with four exam filters; stored runs, events and receipts compared: 70 comparisons match. Added to CI.
- **Production data (read-only check):** one verified rule set (`neet-pg:2026@1`, 180 questions), no runs, no PYQ evidence, no AI-test reviews.
- **Not live.** Remaining study-api routes: media, visual detection, retention consent.

## ADR-174 — Question media, visual detection and retention consent on the Worker (27 November 2026)
- **What moves:** the last study-api routes: `GET /media`, `POST /sessions/:id/visual-detection` and `GET`/`POST /retention-probe/consent`, with the same checks, codes and bodies. Visual detection keeps study-api's order: session and position, review readiness (published, or in review for internal testers whose latest AI-test review of each kind approved the current review target), option, prompt image, attempt, stored visual details, the server-scored visual event (`_shared/visual-detection.js`, used unchanged), revision rebuild, schedule decision and Study Now transport.
- **Functions:** `src/adapters/d1-visual-consent.js` ports `study_record_visual_interaction`, `study_retention_probe_learner_consent_v1` (null when no protocol is preregistered, so the route answers "inactive") and `record_retention_probe_learner_consent_v1`. All three equal production in logic (normalised md5 compared). Checks Postgres writes with `<>`/`not in` on values that can be NULL keep SQL's three-valued rule.
- **Checked against Postgres:** `scripts/d1-visual-consent-parity-db-check.js` (full migration chain): 55 visual events (detection, localization, retries, every validation branch, session and media mismatches) and 16 consent calls, plus the stored rows: 72 comparisons match. Added to CI.
- **Production data (read-only check):** no visual events, no consent events, no visual profiles and no retention protocol row, so production consent reads as inactive today.
- **Media signing** stays a Worker dependency (`deps.signMedia`); without it, `storage://` images answer `media_delivery_failed`. Production has no media.
- **Not live.** All study-api routes are now on the Worker. Next: retention-probe-api and the review-api study routes.

## ADR-175 — Retention-probe learner delivery on the Worker (27 November 2026)
- **What moves:** retention-probe-api's routes `GET /inbox`, `POST /start`, `POST /render`, `POST /answer`, and the feature-gated `GET /origin` and `POST /origin/start`, with the same checks, codes, error mapping and bodies (`src/server/retention-probe-d1-api.js`; the Worker sends `/retention-probe-api/` paths there).
- **Functions:** `src/adapters/d1-retention-probe.js` ports the delivery readiness, inbox, origin readiness, origin session, served, probe session, render, response binding and answer functions. All nine equal production in logic (normalised md5 compared). The served question carries no key or explanation; its fingerprint, and the served/open/render/binding fingerprints, are sha256 of the same jsonb text Postgres hashes (shared body builders in `probeBodies`).
- **One transaction in Postgres, steps here:** the answer writes the attempt, binding, revision rebuild, schedule decision and session close as the existing atomic steps, in Postgres's order. Every refusal Postgres can reach happens before the attempt is written (the attempt step refuses without writing; once a new attempt is written the binding cannot refuse), so a refused answer leaves nothing behind.
- **Checked against Postgres:** `scripts/d1-retention-probe-parity-db-check.js` (full migration chain; both sides start from the same rows, copied by the new `tests/helpers/pg-to-d1-copy.js`): readiness at four times, inbox states, origin readiness for five learners including a contaminated origin, origin sessions, serve/open/render/answer with replays, collisions and every refusal, direct bindings, stored rows, and each side's fingerprints rebuilt from its own stored values: 75 comparisons match. Added to CI.
- **Production data (read-only check):** no assignments, served events, client events, bindings, activations or validated pairs, and no retention protocol row; the `retention_origin_handoff` flag is on for all. So in production the inbox reads "none" and origin readiness "protocol-unavailable" today.
- **Not live.** Next: the review-api study routes (learner-report triage, transfer pairs, retention-probe readiness/activation/feasibility).

## ADR-176 — Retention research gate and learner-report triage on the Worker (27 November 2026)
- **What moves:** review-api's last routes: `GET /transfer-pairs` (pair queue and research gate), `POST /transfer-pairs/validate`, `POST /retention-probe/authorization`, `GET /learner-reports` and `POST /learner-reports/triage`, with the same checks, codes and bodies (`src/server/research-d1-routes.js`, reached from the content Worker's review routes after the Admin gate). Every review-api route now has a Worker version.
- **Functions:** `src/adapters/d1-retention-research.js` ports the content, protocol, pair-validation, opt-in, authorization, evidence, scheduler-candidate, scheduler and activation readiness functions, the feasibility report (null without a preregistered protocol, as the Postgres query returns no row), the pair-validation and activation writes, and report triage. All 15 functions involved equal production in logic (normalised md5 compared).
- **Checked against Postgres:** `scripts/d1-retention-research-parity-db-check.js` (full migration chain): every readiness function in several states (start, after validation, a backdated authorization making a learner a scheduler candidate, candidates outside the window, an assignment delivered and answered through the ADR-175 functions, after authorize and revoke), every refusal of the three writes, stored rows, and each side's validation and activation fingerprints rebuilt from its own values: 106 comparisons match. Added to CI. The pair fingerprint covers `validatedAt`, so values carrying it are compared per side.
- **Production data (read-only check):** no learner reports, triage events or pair validations; three reviewer grants.
- **Not live.** Next: the copy rehearsal on a test D1 database.

## ADR-177 — D1 copy rehearsal tool, dry run (27 November 2026)
- **What:** `ops/d1-content/copy-rehearsal.js` copies every table shared by Postgres and the D1 schema into a local D1 (study_catalog becomes the catalog_* rows), then checks row counts, foreign keys, that the guards install over the copied rows, and that the catalog rebuilds. It prints counts and problems only, never row contents, and opens the source read-only.
- **Dry run (in CI):** the source is the full repo migration chain: 86 tables, counts match, no problems.
- **Owner decisions (21:15 IST, "Continue 1 and drop 2"):** run the real rehearsal; the MedMCQA staging tables `dataset_question_staging` and `dataset_question_concept_matches` are dropped at cutover, not moved (the tool expects them missing from D1 and flags any other Postgres-only table). The drop itself is a production change made only during cutover.
- **Production check (read-only, metadata only):** production's public table layout (names and column types, staging tables excluded) has the same md5 as the repo migration chain (`e9f58178…`), so the dry run covers production's structure. Production holds about 20,000 rows, mostly monitor notification delivery events (11,336), concept work and request counters. Array columns (empty in production) are now copied as JSON text.
- **Data copy:** needs a database URL, which is not pasted into chats and cannot run in CI under the commit hold; the owner runs one command (STATUS 2026-11-27).
- **Not live.** Production was read for metadata only (layout and counts).

## ADR-178 — Cutover preparation: API origin setting, content Worker config, cutover plan (27 November 2026)
- **Owner decision (21:26 IST, "Option A"):** no separate production rehearsal; the real copy with `ops/d1-content/copy-rehearsal.js` is the first gated step of the cutover (the owner works only on iPhone/iPad, and the dry run plus the matching production layout cover the structure).
- **API origin:** the four browser adapters (`cloud-study`, `cloud-review`, `cloud-owner`, `cloud-retention-probe`) and three direct fetches send API calls to `apiUrl` (default `projectUrl`); sign-in stays on `projectUrl`. `web/cloud-config.js` sets `apiUrl` equal to the Supabase project, so nothing changes until cutover, when it becomes the Worker's origin (one line, plus `connect-src`). Tested in `tests/cloud-api-url.test.js`.
- **Worker config:** `wrangler.content.jsonc` (draft, not deployed): content Worker entry, `CONTENT_DB` binding with the database id set at cutover, cron empty until the Supabase monitor job is switched off, public vars only; secrets via `wrangler secret put`. No `migrations_dir`, so guards cannot be applied before the copy. The Worker's import graph (69 files) has no `node:` or package imports.
- **Plan:** `docs/D1_CUTOVER_PLAN.md` (freeze, create, tables, copy, guards, counts, deploy, sign-in lookups, switch pages, monitor, unfreeze; rollback by switching `apiUrl` back). Open before the day: ts-fsrs as a dependency for the FSRS shadow page, media signing before the first stored image, the API origin name.
- **Owner answers (22:07 IST):** API origin `api.medretica.com`; add FSRS (done: `ts-fsrs` 5.4.2 exact, the project's first dependency, with `package-lock.json`; loaded lazily from `cloudflare/fsrs-lib.js` so other paths and tests never need it); image signing wired before the first stored image; hold lifted for the D1 move (commit and push this work; merge and every live step still on go-ahead).
- **Owner-console data wired:** `cloudflare/owner-data.js` loads the same commit-pinned, SHA-256-checked GitHub files as owner-api (fail closed; pins kept equal by `tests/owner-data-pins.test.js`); owner-api's foundation reader now also fetches inside Workers. Dashboard probes stay unwired (tiles show "not connected"). `nodejs_compat` is set so that reader's Node-only branch bundles. The Worker bundles with esbuild to about 840 KB including ts-fsrs.
- **Not live.**

## ADR-179 — Cutover workflow: database build and Worker deploy as two manual stages (28 November 2026)
- **Why a workflow:** the owner has no shell, so the production copy runs in a GitHub job using repository secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_DB_URL2`, `SUPABASE_SECRET_KEY2`; optional `RESEND_API_KEY`, `MLOS_WATERMARK_SALT`). The owner's secret names carry a `2` because older secrets with the plain names already exist; their values were not read.
- **Stages** (`.github/workflows/d1-cutover.yml`, manual, main only, confirmation text `start cutover`): `build-database` creates the D1 database (refuses one that already holds tables), applies 0001/0003/0005, copies production read-only with `copy-rehearsal.js`, exports parents-first insert files (`ops/d1-content/export-inserts.js`, deferred foreign keys, `mlos_*` tables left to the guard file), loads them, applies the guards, and compares row counts per table (`verify-remote-counts.js`); `deploy-worker` writes a temporary config (database id, custom domain `api.medretica.com`), deploys, sets the Worker secrets and expects 401 from a signed-out `/content-api/me`.
- **Privacy:** only counts and table names are printed; the copy and insert files are never uploaded as artifacts (the repository is public) and are deleted at the end.
- **Not covered by the workflow (separate go-aheads):** the Supabase sign-in lookups migration, switching `apiUrl` and `connect-src`, moving the monitor cron, the maintenance freeze, dropping Supabase tables. Neither stage changes what learners see.
- **Verified locally:** dry-run copy → export → load into an empty local D1 → guards apply, 0 count mismatches (91 tables). The remote steps (wrangler, custom domain) are unproven until first run.

## ADR-180 — Cutover: app API calls switched to the content Worker (28 November 2026)
- **Owner instruction (03:20 IST, "Do it now").** `build-database` (run 46069677560: 86 tables, 19,749 source rows, 19,759 in D1 including the rebuilt catalog rows; only the count-check script failed, on D1's compound-SELECT limit, and the total was verified through the Cloudflare connector) and `deploy-worker` (run 46070551291; signed-out 401 on `api.medretica.com`) ran from `main` `d4dd338`.
- Sign-in lookups migration (`20261127120000`) applied to Supabase. Spot counts after the copy were equal in Supabase and D1, so no re-copy was needed; no learner writes during the night.
- `web/cloud-config.js` `apiUrl` → `https://api.medretica.com`; added to `connect-src`. Sign-in, `learner-experiment-api` and `nmc-admin-preview` stay on Supabase. Rollback: set `apiUrl` back to the Supabase project and redeploy pages; writes made on D1 after the switch are not copied back.
- Still on Supabase until moved: the 15-minute monitor cron. Supabase tables stay as the read-only fallback for one week.

## ADR-181 — Library routes and review-api paths on the content Worker (28 November 2026)
- Found by the owner on iPad after the switch (ADR-180): the Library and the NMC integrated view failed. Cause: content-library-api's learner routes (GET /library, POST /study) were never ported, and the Worker matched only `/content-api/…` paths, so `/functions/v1/review-api/…` and `/content-library-api/…` (imports) returned 404. Owner chose "Fix forward".
- `src/server/library-d1-api.js`: learner gate (not Admin), snapshot as `content_library_snapshot_v1` (catalog with source fingerprints, published notes, metadata, links, the learner's original-presentation observations), preparation context; POST /study starts or resumes a session, with concise-variant presentations. Medical relationships (none exist) are returned with every verification flag false until the review-grant checks are ported.
- `routePath` accepts review-api and content-library-api prefixes; review-api `GET /me` answers non-Admin learners `{isAdmin:false, reviewKinds:[]}` as before.
- Tests: `tests/library-d1-routes.test.js`.

## ADR-182 — Owner-console NMC data bundled into the content Worker (28 November 2026)
- Found by the owner on iPhone after the switch: NMC objective drafts, learner preview and concept batch failed. Cause: the repository is now private, so the pinned raw.githubusercontent.com (and jsDelivr) URLs return 404; the Worker could not load the files.
- The Worker now bundles the same nine files (about 1.5 MB compressed; bundle about 1.7 MB gzip). The pins remain; `tests/owner-data-pins.test.js` checks every bundled file hashes to its pin. Supabase owner-api has the same fetch dependency and is no longer the live path.
- **Superseded by ADR-244 (14 December 2026):** the private NMC drafts (registry, Admin preview and the two "watch out" layers) are read from the private R2 bucket `mlos-foundation-data`; the remaining files stay bundled.

## ADR-183 — Infrastructure monitor moved to the content Worker cron (28 November 2026)
- Owner "Move monitor" (08:27 IST). `wrangler.content.jsonc` cron `*/15 * * * *` runs the Worker's monitor (ADR-168), which writes to D1 — the database the Infrastructure Alerts page now reads. The Supabase `pg_cron` job `mlos-owner-infrastructure-monitor-v1` is unscheduled after the first Worker run is confirmed; the `infrastructure-monitor` function stays until the one-week cleanup.

## ADR-184 — Daily backup of the D1 content database to R2 (29 November 2026)
- Owner "continue stepwise" after the cost-steps list (04:18 IST). Since the cutover, learner and content data live in D1, which the weekly Supabase backup does not cover.
- `.github/workflows/d1-r2-backup.yml`, daily 02:11 IST and on demand: `wrangler d1 export --remote`, a restore check (the SQL loads into an empty SQLite database with at least 86 tables; counts printed, never rows), gzip, age encryption when `MLOS_RECOVERY_AGE_RECIPIENT` is set, then upload with checksum to the existing private R2 bucket under `d1-content/YYYY/MM/DD/`. Uses the existing R2 and Cloudflare secrets. D1's own Time Travel (30 days on the paid plan, 7 on free) remains the first-line point-in-time restore.

## ADR-185 — Catalog kept in Worker memory; answer batching not built (29 November 2026)
- Owner "Build it if safe" (15:53 IST) for the two learner-app cost items.
- **Built (safe):** `readCatalog()` runs on most learner requests and read every catalog and review row each time. It now keeps the rebuilt catalog in Worker memory per D1 binding, keyed by `mlos_catalog_generation` (0006: one counter row, 21 triggers on the seven tables it reads), so a warm request reads one row. A write mid-read is not cached; callers get a copy. Same effect on row reads as an R2 snapshot, with no new store and no answer keys in any readable file. Applied by the cutover workflow stage `apply-0006` (idempotent).
- **Not built:** sending answers in groups. Study mode shows whether the answer was right and the explanation immediately, which needs a request per answer; batching would remove that feedback or duplicate it on the phone (exposing keys). Exam answers already need one request each for recovery. Revisit only for side events (confidence, visual interactions) if request volume ever matters.
- **Phone cache:** not added. Learner question responses carry personal state (bookmarks, filters), so a shared cached file would need a separate public pack without keys; deferred until real published content shows it is worth it.

## ADR-186 — Content Worker deployed by Cloudflare Workers Builds (29 November 2026)
- Owner "Ok if possible and safe" (16:25 IST) to move jobs off GitHub Actions, whose free minutes ran out on the private repo.
- `wrangler.content.jsonc` now carries the real D1 id (not a secret) and the `api.medretica.com` custom domain, so it deploys as is. Workers Builds (free 3,000 build minutes a month) on the `medical-learning-os-content` Worker: build `npm ci && npm test` (1,945 unit tests; a failure stops the deploy), deploy `npx wrangler deploy -c wrangler.content.jsonc`, `NODE_VERSION=24`, production branch `main`. Worker secrets are untouched by deploys.
- Stays on GitHub: browser and WebKit checks (need full browsers), the nightly D1 backup (~1 minute a night; a Worker cron would exceed the free plan's 10 ms CPU), and the database stages of `d1-cutover.yml`. Its `deploy-worker` stage remains as a fallback.

## ADR-151 — Admin-preview concepts stay out of learners' Vault (20 November 2026; ported to the content Worker 29 November 2026)
- **Problem:** publishing a batch as Admin preview adds its NMC concepts to the shared catalogue. The Library hides them, but Vault list, search and concept detail returned every catalogue concept to every learner, against the owner rule that the NMC foundation stays Admin + owner only (2026-11-20 04:44 IST).
- **Rule:** `adminPreviewOnlyConceptIds` (`src/domain/content-library.js`): a concept linked from at least one `admin_preview` question, from no `published` question and with no published canonical note is hidden from those three routes for non-Admins (detail 404 `vault_concept_not_found`). Concepts with no question links are unchanged; widening a batch makes its concepts visible automatically. The Admin check runs only when hidden concepts exist.
- **Where:** first written for Supabase study-api (PR #520, not merged); after the move to Cloudflare it lives in `src/server/study-d1-api.js`, deployed by Workers Builds. Must be live before any batch is published as Admin preview.

## ADR-187 — 30-day retention of failed alert-delivery records on D1 (29 November 2026)
- Carries ADR-158 (PR #534, Supabase, never merged) to Cloudflare D1. Owner decision 2026-11-22 21:36 IST: keep 30 days of failed delivery attempts.
- `cloudflare/d1-content/0007_alert_delivery_retention.sql` narrows the no-delete trigger: a row may be deleted only if `outcome = 'failed'` and it is older than 30 days. `sent` rows stay permanent; UPDATE stays blocked.
- The Worker cron deletes up to 500 such rows after each 15-minute monitor run (`pruneFailedDeliveries`), within the free-plan CPU limit. On 29 Nov D1 held 11,341 failed and 58 sent rows.
- Effect on backoff: the monitor counts failed attempts per alert; after 30 days the older attempts drop out of that count, as in ADR-158.
## ADR-188 — Body-system, organ and theme tags as separate append-only revisions (24 November 2026, drafted as ADR-159 in #535; on the content Worker 29 November 2026)
- **Owner decision (2026-11-24 02:28 IST):** apply the reviewed tag proposals "if it is safe and will not affect the new NMC foundation modifications".
- **Decision:** table `content_concept_classification_revisions` (append-only, update/delete blocked) and view `content_concept_current_classifications`; each row fully replaces the `systems`, `organs` and `themes` facets of one concept. Identities, identity digests, the name index and objective wording revisions are untouched, so nothing needs re-pinning.
- **State:** 1,167 revision-1 tags were loaded into Supabase on 2026-11-24 and moved to D1 with the cutover (count checked 2026-11-29). PR #535 (Supabase migration, never merged) is superseded: on the Worker, `GET owner-api /foundation-objective-drafts` returns `classificationRevisions` beside the page. Display in the Admin preview and an Admin edit route are later changes.
- **Status:** AI editorial tagging, not medical, faculty or clinical review; `learnerActivation` unchanged.

## ADR-189 — "Watch out" after a wrong answer: misconceptions and confused concepts, Admin only (29 November 2026)
- **Owner:** "Ok do" (2026-11-29 20:59 IST) to the proposal to connect the 244 AI-drafted misconceptions and 170 confused-concept pairs to the learning loop.
- **Rule:** after a wrong answer, `POST study-api /sessions/:id/answer` adds `conceptWatch` (contract `concept-watch-v1`): up to 3 misconceptions (error + correction) and up to 3 confused concepts (with the discriminator) for the question's primary concept. Built from `data/nmc-concept-misconceptions.json` and `data/nmc-concept-confusions.json`, bundled in the content Worker (`src/domain/concept-watch.js`).
- **Audience:** Admin only, because both layers are AI drafts (`clinicalApproval:false`, `learnerActivation:false`). The study page labels it "AI draft · Admin only · Not clinically reviewed · Not a diagnosis of your error". Opening it to learners needs an owner decision.
- **Bounds:** display only. Not stored in the attempt receipt; never changes scoring, revision, Study Now, mastery or mistake records; does not claim which misconception the learner holds (that needs distractor-to-misconception links on real questions, a later step). The Admin check runs only on a wrong answer whose concept has entries.
- Image-detection answers (separate endpoint) do not get the block yet.

## ADR-190 — Prerequisite graph on the Admin concept page: clickable "Builds on" and reverse "Leads to" (29 November 2026)
- **Owner:** "Go" (2026-11-29 22:44 IST) to using the prerequisite graph.
- **Change:** the NMC Admin learner preview concept page (owner-api, view `concept`) adds `conceptId` to each "Builds on" entry whose label names exactly one concept, and a reverse list `leadsTo` (concepts that build on this one, essential first). Both render as links to the other concept page. All 1,600 AI-drafted links resolve. Computed from the bundled preview data at request time; the pinned data file is unchanged.
- **Not done, on purpose:** Study Now ordering by prerequisites. The links are AI drafts (`learnerActivation:false`) and Study Now serves learners, and there is no learner evidence to validate them yet. Revisit with published questions and an owner decision.

## ADR-191 — Help assistant: FAQ-only answers, optional Workers AI wording, human by email (30 November 2026)
- **Owner:** "Continue it" (2026-11-30 01:56 IST) to: an AI helper on the Worker that answers only from a Medretica help FAQ, a "Talk to a person" route, and guardrails (no medical answers, no study data).
- **Design:** `data/help-faq.json` (12 entries, written from the live UI on 30 Nov; no medical content) → `src/domain/help-assistant.js` matches the question to at most two entries by keywords. An optional `generate(messages)` (adapter `src/adapters/workers-ai-help.js`, Workers AI `@cf/google/gemma-4-26b-a4b-it` (the first choice, `@cf/meta/llama-3.1-8b-instruct`, had been retired: error 5028), binding `AI`) may only reword those entries; its reply is rejected (FAQ text used instead) if empty or too long, if it contains links, or other email addresses, or medical terms. Questions matching medical terms are refused before any model call. No match → "Talk to a person".
- **Route:** `POST /functions/v1/help-api/ask {question}` on the content Worker, public (people ask how to sign in), allowed origins only, 400-character limit. Rate limits in D1 `mlos_help_ask_counters` (migration 0008): 20 questions per connection per hour (salted daily hash of the IP), and 500 model calls per day in total; past the daily cap the FAQ still answers. Questions are never stored or logged.
- **Page:** `web/help.html` (linked from Contact): ask box, common-question buttons, and "Talk to a person" = email support@medretica.com. No third-party script. Crisp (free human chat) is a later, separate step once the owner creates an account; its domains then join the CSP.
- **Not used:** the helper never sees accounts or study data, and gives no medical information.
- **Diagnostic (30 Nov):** each answer carries `modelStatus` (`used`, `cached`, `no_model`, `rejected:<check>`, `error:<ErrorName>[:code]`, `daily_cap`, `not_needed`) so the reason the model was skipped is visible without logging; it never contains the question.
- **Free-tier use (30 Nov):** AI-worded answers are cached at the edge (Workers Cache API, free) for 24 hours, keyed by a SHA-256 of the normalised question, so repeated questions use no model allowance (`modelStatus: cached`). AI Gateway was considered and not used: its default gateway turns log collection on, which would keep students' questions in Cloudflare logs; the edge cache gives the saving without that.
- **Web Analytics (30 Nov):** the site CSP allows `https://static.cloudflareinsights.com` (script) and `https://cloudflareinsights.com` (beacon) so Cloudflare Web Analytics, switched on by the owner in the dashboard, can count page views and page speed without cookies or per-student tracking.

## ADR-192 — Private repository on GitHub Free: CI budget and replacement safeguards (5 December 2026)
- **Owner:** "Stay on free while maximising privacy" and "yes" to one pull request with these changes (2026-12-05 02:12 IST). This reverses the 2026-11-29 move to a public repository, which was made because private Actions minutes ran out; the owner switches visibility in GitHub settings.
- **What the free plan loses on a private repository:** branch rulesets, hosted secret scanning and push protection, and unlimited Actions minutes (2,000 Linux minutes a month; macOS minutes count 10x).
- **CI budget (`ci.yml`):** pull requests run `check` for code changes and `browser` (Linux Chromium) only when pages can be affected (`web/`, `src/`, `cloudflare/`, browser checks, package files, `ci.yml`); docs-only changes skip both. Pushes to `main` run `check` only. A weekly schedule (Monday 02:53 IST) runs `check` and `browser`; a monthly schedule (2nd, 03:11 IST) and manual runs add macOS `webkit`. Scheduled and push runs use separate concurrency groups so a merge cannot cancel a scheduled run. This replaces the 2026-11 owner rule "merge only after Workers Builds, check, browser and webkit all pass" with: merge after Workers Builds and `check` pass, plus `browser` when it runs; `webkit` monthly. Estimate, to verify on the billing page after a week [hypothesis]: about 4–5 minutes per code pull request plus about 13 when `browser` runs; scheduled runs about 75 Linux minutes a month plus about 130 for the monthly macOS run.
- **Replacement safeguards:** `main-audit` fails visibly when a commit reaches `main` without a pull request; `scripts/check-secrets.js` scans tracked files for high-confidence credential formats in `npm run check` (passed on 1,895 files; also detects service-role tokens at every base64 alignment and reports files over 8 MB it did not scan; reviewed exceptions in `ops/security/secret-scan-allowlist.json`); every action is pinned to a commit with Dependabot proposing one grouped update a month; the PR template adds owner-authority checks; `browser` runs when pages or the data files they read change; AGENTS.md replaces the 7 November autonomy clause with the current owner rules.
- **Retired:** `content-inbox.yml` (pushed uploads into the old Supabase content database). The other Supabase-only workflows (dataset staging, concept mapping, hosted staging preflight, edge-function deploy, study-api smoke) are manual-only and are removed with the Supabase clean-up, together with their tests, baseline entries and secrets.
- **Amended by ADR-219 (13 December 2026):** the `browser` job may write pull request comments (`pull-requests: write`) to link CI screenshots stored in R2; no new jobs or schedules.
- **Amended by ADR-224 (owner, 13 December 2026):** an agent may merge a low-risk pull request (only `web/*.css`, `docs/**`, or tests and browser checks for those files) after CI passes, Claude's review comment ending "Reviewed: OK to merge" and the owner's standing approval for that brief; every other merge still needs the owner's go-ahead naming the pull request.
- **Amended by ADR-244 (14 December 2026):** proprietary foundation data stays out of the repository whatever its visibility; the NMC foundation drafts live in the private R2 bucket `mlos-foundation-data`, CI runs `private-data-guard` on every event, and `foundation-data-sync.yml` seeds and checks the bucket.
- **Not covered by this change:** git history is not scanned here (read the Security tab's secret alerts before switching, while they are free); the owner deletes unused secrets, turns on automatic deletion of merged branches, and switches visibility.


## ADR-193 — Concept batches staged in D1 for Admin acceptance (9 December 2026)
- **Owner:** "Do the best possible" and "keep nmc concept" (2026-12-09 21:27 IST), then "Ok best possible" (21:37 IST) to the proposal to let Admin load the inventory concept batches; merge, migration, staging and every acceptance remain owner actions.
- **Problem:** the Admin batch route served one batch bundled from the repository. Batches built from the owner's private notes inventories (labels only) must not enter the repository (ADR-192).
- **Decision:** new D1 table `content_concept_staged_batches` (migration `0009`) holds the batch JSON with its SHA-256. `GET /owner-api/nmc-preview/staged-batches` lists them with acceptance state; `GET /nmc-preview/batch?batchId=` and `POST /nmc-preview/batch-accept` with that `batchId` load a staged batch, recompute its SHA-256 and re-run `validateBatch` before use (fail closed: `batch_digest_mismatch`, `batch_invalid`, `batch_not_found`). Without `batchId` the pinned batch is unchanged. Acceptance uses the existing `acceptConceptBatch` path, attestation and receipts; the Admin batch panel gains a batch picker.
- **Not changed:** keys stay `nmc-concept:<16 hex>`; staging creates no identity; acceptance is all-or-nothing per batch, so items to reject are removed before staging; no learner publication.

## ADR-194 — Admin uploads concept batch files for staging (10 December 2026)
- **Owner:** "B" (2026-12-10 15:00 IST), choosing an Admin upload over agent-run SQL staging after the first staged batch (Anaesthesia v3, 29 concepts) was accepted on 2026-12-10.
- **Decision:** `POST /owner-api/nmc-preview/staged-batches` with `{ batch }` validates the batch (`validateBatch`, 1–300 concepts, `learnerActivation` and `clinicalApproval` false), stores `JSON.stringify(batch)` with its SHA-256 and the Admin's id in `content_concept_staged_batches`. Same content again returns `batch_already_staged`; a different batch under the same id returns `batch_id_conflict`; an accepted id returns `batch_already_accepted`. Staging creates no identity; acceptance is unchanged (ADR-193). The Admin batch panel gains a multi-file JSON picker.
- **Why:** keeps private batch files out of the repository and out of agent transcripts, and leaves staging and acceptance in the owner's hands.

## ADR-195 — AI-draft concept prerequisites stored in D1 (10 December 2026)
- **Owner:** "A" (2026-12-10 20:07 IST), choosing to build the D1 route now over waiting for learner content.
- **Problem:** existing NMC prerequisites reach Admin through a preview file bundled from the repository; prerequisite drafts for the 1,326 notes-inventory concepts must not enter the repository (ADR-192).
- **Decision:** migration `0010` adds `content_concept_prerequisite_drafts` (prerequisite, concept, strength essential/helpful, reason, source, staged_by). `POST /owner-api/nmc-preview/prerequisite-drafts` `{ links, source }` accepts up to 5,000 links; both ids must be accepted identities, self links and cycles (with stored links) are refused, and a link with the same pair replaces the old one. `GET .../prerequisite-drafts?q=<exact concept name>` returns "Builds on" and "Leads to" for that concept. An Admin panel uploads the CSV and looks concepts up.
- **Not changed:** the bundled NMC prerequisite layer and preview; Study Now ordering; no learner exposure. Drafts stay AI drafts until reviewed.

## ADR-196 — MedMCQA will not be imported (10 December 2026)
- **Owner:** "We will not import medmcqa so delete from everywhere" (2026-12-10 21:29 IST). Supersedes ADR-145, ADR-146's question-source waiver use for MedMCQA, ADR-150's dataset mapping job and ADR-177's staging plan.
- **Decision:** remove the manual load and mapping workflows, their scripts and tests, and the Hugging Face service entry. Add Supabase migration `20261210160000_drop_dataset_staging.sql` dropping `dataset_question_staging` and `dataset_question_concept_matches` (public dataset rows only; applied with owner go-ahead). The applied creation migrations stay in history. The NMC concept matcher (ADR-150) stays for future question sources.

## ADR-197 — AI-draft concept parents stored in D1 (11 December 2026)
- **Owner:** "yes if safe" (2026-12-11 08:29 IST) to loading the parent-child drafts into Admin.
- **Decision:** migration `0011` adds `content_concept_parent_drafts` (one optional parent per concept, ADR-144). `POST /owner-api/nmc-preview/parent-drafts` `{ links: [{conceptId, parentConceptId}], source }`: both ids must be accepted identities; self links, duplicate children and parent-chain loops (with stored rows) are refused; a concept's parent is replaced on re-upload. The prerequisite lookup also returns "Part of" and "Sub-topics". The Admin Prerequisite drafts panel gains a parent CSV upload.
- **Not changed:** the bundled NMC hierarchy; no learner exposure; drafts stay AI drafts.

## ADR-198 — PYQs are labelled Recalled; no provenance or rights for PYQs (11 December 2026)
- **Owner:** "All of these questions are recalled Questions and none of that is official so label it as Recalled … remove other tag such as ed 8"; "for pyq there is no rights issue so delete it and update in contract that pyq does not require provenance or rights" (2026-12-11 09:02 and 09:08 IST).
- **Decision:** every PYQ carries `recall_status: recalled`, a "Recalled · <exam> <years>" label and an unverified-key note. Source provenance, compilation/edition/page identifiers and rights status are not stored or shown for PYQs, and rights review does not block their import. `docs/CONTENT_LIBRARY_CONTRACT.md` and `AGENTS.md` updated. Non-PYQ material keeps its provenance and rights rules.
- **Still required:** never present recalled years as official or invent exams/years; check keys and explanations before learner release.
- **Recorded risk (agent, not owner):** explanations and images in the private set come from commercial compilations; the owner accepts that risk.
- **Amended by ADR-220 (13 December 2026):** explanation text now records where it came from, and release needs a third-party or unknown explanation to be rewritten or covered by recorded permission. The question itself still needs no source.
## ADR-199 — Recalled PYQ pilot stored Admin-only in D1 (11 December 2026)
- **Owner:** "pilot Anaesthesia"; "build import PR" ("Ok do best", 2026-12-11 14:47 IST). Learners never see "AI draft" wording (owner, 2026-12-11 12:15 IST).
- **Decision:** migration 0012 adds `content_recalled_question_drafts` (one validated `mlos-recalled-question-v1` JSON document per question) and `content_recalled_question_concepts` (primary/secondary links to accepted private concept identities). Admin uploads files built locally by `ops/questions/build-recalled-batch.js`; question content never enters the repository (ADR-192). Separate from `catalog_questions`: nothing is published, and the learner catalogue (which only accepts published concepts) is untouched.
- **Practice rule:** a question is practised only if complete or cleanly recovered, keyed, and (when key-checked) the check agrees. Disputed, unjudged, held and incomplete questions stay visible to the Admin only.
- **Admin practice view:** confidence before answering, then the key, the recalled-key note, key point, why each wrong option is wrong, the original explanation, the tested concept and how often it appears in the set. Teaching notes keep `method: ai_draft` in the stored document; the question view shows no draft or AI wording.
- **Not in this change:** images (R2 storage and signed media: next PR), saved attempts, learner publication.
## ADR-200 — Recalled questions promoted to the learner catalogue as Admin preview (11 December 2026)
- **Owner:** "Go A+B with additions" (2026-12-11 16:56 IST); design `docs/designs/recalled-learner-preview-and-release.md`, PR A step 1.
- **Finding:** `readCatalogFresh` runs `validateCatalog` on every read and checks `admin_preview` rows as retired ones: all three reviews approved, at least one known source with resolved rights, PYQ exam and year. A recalled question written without these would make every catalogue read fail for all learners. Writing review events or a placeholder source would record reviews or provenance that never happened (AGENTS.md, ADR-198), so neither is done.
- **Decision:** `validateCatalog` treats a `recalled_pyq` question with no sources as a recalled question: no sources, rights or reviews are required while it is draft, Admin preview (checked as retired) or retired, and it is refused as `in_review`, `verified` or `published`. Learner release therefore stays impossible until PR B adds the owner's release step. All other questions keep every existing rule.
- **Promote:** `POST /owner-api/nmc-preview/recalled-questions/promote` `{ ids? }` (Admin; up to 100; no ids = next eligible not yet promoted). Writes `catalog_questions` version 1 as `admin_preview` with `provenance {kind:'recalled_pyq', exam, year, evidence: label}` taken from the first `recalledIn` entry (earliest year) and the document's label; no sources. Linked identities missing from `catalog_concepts` get a row from the accepted identity (label, aliases, subjects); ADR-151 keeps them Admin-only. The whole resulting catalogue is validated before one atomic D1 batch; `catalog_meta.version` is bumped. Idempotent per question id.
- **Held back:** not practice-eligible (ADR-199 rule), no primary concept, no explanation, or a question image (images are not served yet; design step 7).
- **Migration 0013:** `catalog_question_teaching` (label, every recalled exam/year, key status, key point, why correct, why each wrong option is wrong, task type, method). Served after an answer (step 3); `method` is never returned to learners.
- **Step 3 (answer screen):** the study answer response adds `recalledTeaching` (`recalled-teaching-v1`: label, recalled exams/years, key note, key point, why your choice is wrong, why the answer is right, other options) for recalled questions. It is read live from `catalog_question_teaching`, not stored in the immutable attempt receipt, so PR B edits show on replay. Learners never see method or draft wording. Confidence is already stored per attempt by `recordAnswerConfidence` (flag `answer_confidence_capture`).
- **Label before answering:** `recalledLabel(provenance)` (in `content-library.js`, which the browser loads) returns the stored "Recalled · exam year" label for ADR-200 questions only. Library cards show it in place of the PYQ exam-slug line, with "Recalled key; not verified"; the Study question header shows it in place of "MEDICAL QBANK".
- **Step 5, Worth reviewing:** when a saved pre-answer confidence is `fairly_sure` or `certain` and the answer is wrong, the answer response carries `worthReviewing: true` and Study shows "Worth reviewing". Display only: scores, revision schedule and mastery are unchanged. The Admin account already counts as beta for `answer_confidence_capture`, so no access change is needed.
- **Concept retest: not built (owner decision).** Revision today is per question version and parity-tested (wrong → 10 min, then 1, 3, 7, 14, 30 days). A different-question concept retest at 2–3 days would be a second scheduling rule beside it.
- **Step 6, Report a problem:** after answering, Study shows "Report a problem with this question" (kind + optional details), sent through the existing `POST /study-api/content-reports` into `learner_content_issue_reports` and the existing Admin triage queue. `correctionTarget`/`reportContentIssue` accept Admin-preview question versions only when the server's own Admin check passes (`includeAdminPreview`); learners keep the published-only rule. The triage queue shows Admin-preview targets as current, not superseded.
- **Not in this change:** images, concept retest, edit/release (PR B). Applying 0013 and running promote on live D1 each need the owner's go-ahead.
## ADR-201 — Recalled-question images in a private R2 bucket, served through study-api (11 December 2026)
- **Owner:** "Go A+B with additions" (2026-12-11 16:56 IST); design step 7. Builds on ADR-200 (PR #592).
- **Why not the existing media tables:** `content_media_assets` requires a clinical modality from a fixed list, diagnosis-evidence text and a review record, and `deps.signMedia` was never wired. Filling those for recalled images would record review that never happened (AGENTS.md, ADR-198). Recalled images get their own small path instead.
- **Decision:** private R2 bucket `mlos-recalled-media` (binding `RECALLED_MEDIA`), keys `recalled/IMG-<hex>.<ext>`. Migration 0014: `content_recalled_question_images` (asset path, object key, type, size, SHA-256, uploader) and `catalog_question_recalled_images` (which images each question version shows, by role and position).
- **Upload:** `POST /owner-api/nmc-preview/recalled-images?path=assets/IMG-….ext` (Admin, raw bytes, one file, ≤5 MB). The real type is read from the bytes and must match the extension; the path must be referenced by a stored recalled question. Replacing an image already shown by a promoted question with different bytes is refused (`recalled_image_in_use`); edits come with PR B. `GET` on the same path reports referenced/uploaded/missing. Admin panel: "Upload images" picker (file names unchanged).
- **Promote:** a question waits (`images_pending`) until every question and explanation image it refers to is uploaded; promotion records its images.
- **Delivery:** `GET /study-api/recalled-images?questionVersionId&role&position`, signed-in only, `Cache-Control: private`. Prompt images need a question the caller may see (Admin-preview only for the Admin); explanation images also need the caller's own attempt. The app fetches with the session token and shows blob URLs, so no public or signed links and no new secret.
- **Owner steps before merge:** create the R2 bucket `mlos-recalled-media` (private) in Cloudflare; `wrangler deploy` fails without it. Then apply 0014 and upload the images.
- **Gap:** the daily backup workflow does not copy this bucket yet; recovery = copy objects and check each against the stored SHA-256.
## ADR-202 — Owner edits of recalled questions are new Admin-preview versions (11 December 2026)
- **Owner:** "Go A+B with additions" (2026-12-11 16:56 IST); PR B items 1–2 of `docs/designs/recalled-learner-preview-and-release.md`. Stacked on ADR-200/201.
- **Decision:** `POST /owner-api/nmc-preview/recalled-questions/edit` `{ questionId, baseVersion, reason, changes }` (Admin). Editable now: stem, option texts (ids fixed), key, explanation, key point, why correct, why each wrong option is wrong, task type. Concept links, tags and images are carried over unchanged (concept links need stricter confirmation; later step).
- **Versioning:** the edit becomes version n+1 (`supersedes` n) as `admin_preview`; version n is retired, so past attempts stay tied to the version they answered. Teaching and image rows are copied forward. `baseVersion` must be the current version (`recalled_edit_stale` otherwise), so two open edit screens cannot overwrite each other. Only Admin-preview recalled questions can be edited here; released questions wait for the release flow.
- **Edit log:** the version rows are the append-only log: `author_id` is the signed-in Admin and `change_reason` the required one-line reason (10–300 characters). `GET …/recalled-questions/history?id=` lists versions newest first. No AI actor is ever recorded.
- **Key change:** a changed key resets the key status to "recalled, not verified" (the earlier AI check no longer applies), and a "why wrong" note on the new key is dropped.
- **Edit sheet (Study answer screen):** shown only when the answer response carries `recalledEdit`, which the server sends only for an Admin-preview recalled question answered by the Admin. Its values come from the catalogue, not the screen, so the invisible per-learner trace mark in the displayed stem (ADR-143) is never saved into content. Saving needs the one-line reason; the saved version shows the next time the question opens.
- **Not in this change:** release tray, undo, re-marking, hide, View as learner, "I've checked this".
## ADR-203 — Owner's "I've checked this" mark on recalled question versions (11 December 2026)
- **Owner:** "Go A+B with additions" (2026-12-11 16:56 IST), design PR B item 7. The release rule that may depend on it is not decided yet (asked 2026-12-11); this records the mark only and publishes nothing.
- **Decision:** migration 0015 `content_recalled_question_check_events` (append-only: update/delete triggers abort). `POST /owner-api/nmc-preview/recalled-questions/check` `{ questionVersionId, checked }` records the signed-in Admin's own check or its removal on the current Admin-preview recalled version only (`recalled_check_stale` otherwise); repeating the current state records nothing. The latest event is the state. An edit (ADR-202) makes a new version that starts unchecked.
- **Never by AI:** only the owner's click through the Admin-gated owner API writes it; agents never call it (AGENTS.md "AI never approves").
- **Study:** the Admin edit area shows "I've checked this version" / "Remove my check" with the time, and a Version history list (version, status, reason).
## ADR-204 — Releasing recalled questions to learners requires the owner's check on that exact version (11 December 2026)
- **Owner:** "Release rule-yes" (2026-12-11 19:40 IST), answering: may release require the owner's "I've checked this" mark on that exact version, never for disputed/incomplete questions, with typed confirmation for Release all and a 10-minute undo.
- **Decision:** `POST /owner-api/nmc-preview/recalled-questions/release` `{ questionVersionIds, confirm }`. Each version must be the current Admin-preview recalled version, carry the owner's latest check (ADR-203), and come from a practice-eligible upload (never disputed, unkeyed or incomplete). All-or-nothing: any refusal writes nothing and lists the reasons. One question needs `confirm: "release"` (the tray's one-tap sheet); several need the typed phrase `RELEASE TO ALL LEARNERS`. Released versions become `published`, so Study Now, lists and revision include them for every learner.
- **Undo:** `POST …/undo-release` `{ questionVersionId }` within 10 minutes returns it to Admin preview; attempts made meanwhile stay tied to that version. Migration 0016 `content_recalled_question_release_events` (append-only) records releases and undos with the owner as actor.
- **Validator change (supersedes ADR-200's "never publishable"):** `validateCatalog` now accepts a published recalled question without sources or review events; it still refuses review states. The owner-check gate lives in the release route, the only code path that publishes a recalled question.
- **Tray:** Admin recalled panel shows released/ready/not-checked counts, "Move new questions into my Study screens" (promote), per-question "Release to all learners" with a confirm sheet, Release all with the typed phrase, and Undo for 10 minutes.
- **Not in this change:** editing a released question (needs a pending-version design: edits now refuse released versions), re-marking past attempts after a key change, Hide from learners, View as learner.

## ADR-205 — Concept retest: a one-off suggestion, not a second schedule (11 December 2026)
- **Owner:** "Concept retest - best possible" (2026-12-11 19:40 IST), delegating the choice among A (skip), B (suggestion) and C (concept-level scheduling).
- **Decision (agent's choice under that delegation):** B. After a confident wrong answer, suggest a different question on the same concept 2–3 days later in Study Now, without changing the per-question revision schedule; shown only when the concept has another available question. Reason: tests transfer, which is the point of a concept retest, while C would add a second scheduling authority that is hard to undo once learners have data, and the pilot has few questions per concept.
- **Status:** not built yet.

## ADR-206 — "Image needs replacing" flag for recalled-question images (12 December 2026)
- **Owner:** an anaesthesia recalled question showed a commercial QBank's watermarked illustration; owner asked how to handle it and approved "Yes do best possible safely" (2026-12-12 00:48 IST) for a release-blocking flag plus replacement.
- **Decision:** the watermark is not cropped or erased; the artwork belongs to a third party. The owner flags the image in the Study answer screen (Admin only); an append-only event table (migration 0017) records flagged/cleared/replaced. Release refuses any version that shows a flagged image (`image_needs_replacing`); the tray lists those separately. A flagged image that no released version shows may be replaced by an owner upload, which records `replaced` (with the old SHA-256) and lifts the flag. Replacements must be the owner's own or openly licensed work with its credit recorded by the owner.
- **Not done:** the agent cannot judge rights; nothing is flagged automatically. Credit text for CC-BY replacements is not stored yet.
- **Extended by ADR-220 (13 December 2026):** the same release-blocking pattern now covers explanation text (`explanation_source_not_cleared`).

## ADR-207 — Recalled-question images: any type on replacement; owner adds and removes images (12 December 2026)
- **Owner:** "add gif and image … extension if possible safely to put in question or explanation" (2026-12-12 02:29 IST).
- **Decision:** JPEG, PNG, WebP and GIF stay the accepted types (GIFs animate), 5 MB each. Replacing a flagged image may change its type; it is served with the stored type, not the path's extension. The owner can add an image (new file, stored by content hash, `POST /recalled-images/new`) or remove one; either change saves a new Admin-preview version through the ADR-202 edit with an automatic one-line reason, so the previous version, attempts and the check mark history stay intact. At most 6 images each for question and explanation. A version cannot include an image that is missing or flagged "needs replacing". No migration.

## ADR-208 — Shared recalled images, image revalidation, images in Library (12 December 2026)
- **Owner:** reported that replacing one question's image changed another question's explanation image, and asked for images in Library (2026-12-12 03:12 IST).
- **Finding:** not a swap. The uploaded source reuses one file in two questions (a question image in one, an explanation image in another); replacing the file changes it everywhere, as ADR-206 stored it. The app did not say so. Separately, image responses were cached for 15 minutes per slot, so a replaced picture could keep showing the old file.
- **Decision:** the Admin image list shows "Also used in N other questions" and offers "Replace only here" (a new file and a new version of this question only, ADR-207). Image responses revalidate (`no-cache` with the content hash as ETag; 304 when unchanged). Library shows question images on recalled cards, and explanation images in a closed section only after the learner has answered (the server enforces this). No migration.

## ADR-209 — Answer screen clarity and Biome lint (12 December 2026)
- Owner asked (2026-12-12) for UI fixes and free tooling; build the interface in-house, no component library (Open Props and Basecoat rejected: the app already has its own CSS variables and no Tailwind; Web Awesome Free only if a complex widget later needs it).
- Answer screen (CSS only, `web/styles.css`): one result rule — correct option green border, tint, "✓ Correct answer"; the learner's wrong option red border, tint, "✗ Your answer" (it previously showed the green "checked" tint); other options muted with a dashed border (colour, not opacity, to keep text contrast); recalled teaching sits flat inside the explanation (no box in a box) and its repeated "Recalled · exam" label is hidden because the task tag above the question shows it. Tick and cross carry empty alt text; the words carry the meaning.
- Biome 2.6.10 lint in CI `check` (installed per run like Playwright and axe; no package dependency, no formatter). Bug-catching rules only; fails on errors, unused code is a warning. `biome.json` uses file-type patterns, not provider folder names (portability marker check). One intended `vh`/`dvh` fallback suppressed with a reason.
- Open (owner): Atkinson Hyperlegible's slashed zero in question and explanation text — keep, or use system digits there (ADR-155 already does this for large stats).

## ADR-210 — Desktop study layout fixes (12 December 2026)
- **Amended by ADR-223 (owner 2026-12-13):** the confidence prompt's wording now says what the choice is used for (the learner's calibration view).
- Owner desktop check (Windows Chrome, 2026-12-12) after ADR-209: result colours correct; found leaks of generic form rules into the study screen. `.account-page form label{margin:14px 0}` added ~28px between answer options; the global `input{width:100%;display:block}` drew each confidence radio full-width above its label. Scoped fixes in `web/styles.css`: option margin 0; confidence choices as one row of 44px chips with a visible selected and focus state; option text 1rem on screens wider than 650px.
- Explanation text imported already HTML-encoded showed "&gt;200 ng/mL". `web/medical.js` decodes the basic entities (amp, lt, gt, quot, #39, nbsp) once before escaping the Reasoning text; output stays escaped (no HTML injection). The importer should decode at intake too (not done here).

## ADR-211 — One explanation, no technical footer, decode entities at intake (12 December 2026)
- Owner request 2026-12-12 13:08 IST, after the desktop check.
- Explanation: when recalled teaching gives a key point or why-right, the long source explanation starts collapsed as "Full explanation" (`reasoningBlock` in `web/medical.js`); without teaching it still shows as "Reasoning". Nothing is removed, only collapsed.
- Footer: the "ORIGINAL QUESTION · Saved session · Server scored…" line under the question is removed. Only concise-practice questions keep the "CONCISE PRACTICE · ADAPTED FROM ORIGINAL" label; the short session line ("New recommended session" / "Continuing saved session") stays because it tells a learner they resumed. Server scoring itself is unchanged.
- Entities: `src/domain/html-entities.js` decodes basic named and numeric entities once. The recalled-question intake (`validateRecalledQuestion`) now decodes stem, options, explanation, hold reason and enrichment text before validating and staging, so new uploads store plain text. The study screen also decodes stem, options, teaching and explanation once before escaping, for questions stored before this change. Output is always escaped; no HTML is rendered from content. Released versions already in D1 are not rewritten (no data migration).

## ADR-212 — PWA tap responsiveness, load speed, and the stuck "Refreshing…" Account state (12 December 2026)
- Owner request 2026-12-12 13:57 IST: fix the flaky browser check, the tap lag in the installed app, and load speed.
- Stuck Account refresh (real bug behind the flaky "Refresh session" check): `loadCloud` in `web/account.js` drew "Refreshing…" and then, if the signed-in identity changed mid-load (another tab switching account), returned without redrawing, so the button stayed disabled for good. The newest load now settles (`settleAbandonedLoad`: loading off, redraw) on every identity bail-out. `preparation-browser-check.js` passed 8/8 locally after the fix (was 1/4).
- Caching: the static bundle sent `Cache-Control: no-store` on every file, so each page view re-downloaded all CSS and JS and Chrome could not use the back/forward cache. These are public static files; learner data comes only from the API, which keeps `no-store`. Now `no-cache` (keep a copy, revalidate every load, so deploys are seen at once), and fonts/icons `public, max-age` 30/7 days with stale-while-revalidate.
- Module loading: the build adds `<link rel="modulepreload">` for each page's static import graph (Study: 25 files, previously discovered 4 levels deep). Checked in Chrome against the built bundle: no duplicate requests, no errors. Gain on HTTP/2 not measurable locally.
- Taps: `touch-action: manipulation` on controls; on touch screens the glass header blur drops from 32px+saturate to 10px on its own layer. Service worker v2 also keeps fonts and icons on the device (cache, refresh in background); still never caches pages, code or API responses.

## ADR-213 — Loading skeletons, one error/empty block, learner wording on Home and Study (12 December 2026)
- Owner tasks 2026-12-12 (Tasks page): replace "Loading…" text with content-shaped placeholders, use one shared error/empty block (what happened + Retry + where to go), and rewrite developer wording for learners, on Study (`web/medical.js`) and Home (`web/app.js`).
- New `web/learner-states.js` (public surface): `skeleton(shape, label)` draws decorative bars shaped like the content it stands in for (`next-step`, `metrics`, `question`, `results`); with a label it is one `role="status"` region whose text is visually hidden, without one it is `aria-hidden`. `stateBlock({ kind, title, detail, retry, links })` renders what happened, an optional Retry button (`data-action`, handled by the page) and links that do not depend on the failed read. Styles in `web/ui-foundation.css`; the pulse stops under `prefers-reduced-motion`.
- Home: the Study Now card and the snapshot row show skeletons while loading; both error panels use the block (Home: Retry and Open Library, since the card above already links to Study; signed-out failure: Retry, Account or sign in again). Study: overview card, snapshot, saved-session reopening and session results show skeletons; "Study could not open", saved session, results and question-unavailable states use the block. `medical.html` shows a skeleton before the script runs. Headings and button names that browser checks rely on are kept.
- Wording: notices no longer show error codes or internal terms ("idempotency key", "canonical attempt", "server scored", "memory signal", "integrity reconciliation", "Hosted browser answer evidence"); the Study Now completion note is "Every answer is saved and scheduled." with the evidence flags kept on `data-study-now-chain` / `data-hosted-evidence` for checks. The confidence prompt no longer says "Experimental calibration signal". The Account line "Only published, reviewed question versions enter the learner path" becomes "You only study questions that have been published for learners", which also drops an implied review claim. Accuracy-is-not-mastery notes are unchanged.
- No server, data or migration change. Verified with `npm test`, `npm run check` and Biome locally; browser checks and device checks run in CI and on the owner's devices.
- Review fix (Claude, 2026-12-12): skeleton line widths are CSS classes (`skeleton-w*`), not inline `style` attributes, because the site CSP (`style-src 'self'`) blocks style attributes; the metrics row class is `skeleton-metric-row` (it clashed with the outer `skeleton-metrics` wrapper and collapsed the row). Checked at 390px and 1280px under the production CSP.

## ADR-214 — Responsive layout step 1: four width ranges, fluid type and spacing, safe areas (12 December 2026)
Owner request (12 December 2026): every learner page fits phone, tablet and desktop in portrait and landscape, in five pull requests (layout tokens, navigation, Study, Home/Library/NeuralVault/NMC Topics, Account/Exam), each started after the previous one is merged. Wide screens get more columns, not longer lines (reading text 60–75 characters). This is step 1.
- Four named width ranges replace the 18 ad-hoc widths (440–1600px) in every stylesheet except `web/navigation.css` and `web/navigation.js` (step 2 rebuilds navigation; it keeps its 700/1050px edges until then): phone <600px, small tablet 600–899px, large tablet/small laptop 900–1279px, desktop ≥1280px, plus a short-height range (max-height:500px) for phones in landscape. CSS cannot name a media query, so `web/ui-foundation.css` documents the exact values (`max-width:599.98px / 899.98px / 1279.98px`, `min-width:600px / 900px / 1280px`). Mapping: up to 800px → phone; 900–1050px → up to 899.98px; 1220–1399px → up to 1279.98px; min-width 651–801px → 600px, 1500/1600px → 1280px. The Vault concept list opens by default from 600px (`web/vault.js`, was 801px). Effect: widths 600–800px (small tablets, split screen) now get the tablet layouts instead of the phone ones; 900–1050px get the wide layouts. 820px tablets, 390px phones and 1366px+ desktops keep their range.
- Fluid tokens in `web/ui-foundation.css`: body 16→18px, h1 24→36px, h2 20→28px (clamp between 390 and 1280px); small text never below 14px (`--text-small`, which replaces every 12px size in the learner sheets; the decorative device picture on the sign-in landing keeps its tiny labels); inputs stay 16px. Spacing scale (page sides 16→40px, page top/bottom 16→28px, cards 16→28px, hero 24→44px, gaps 12→20px) applied to `main`, `.panel`, `.hero` and `.two-column`; page-specific class rules still win and are reworked in steps 3–5. `:root` font size is now 100% so a reader's own browser text size is respected.
- `100dvh` replaces every `100vh` (also 60–80vh sheets): supported by every browser the site targets, and a single value avoids the duplicate-property lint (ADR-209).
- Safe areas: every page sets `viewport-fit=cover`; `body` is padded by the left/right insets (landscape notch); the fixed header and tab bar extend their own background into the inset with a transparent border; existing bottom insets (tab bar, sheets) are unchanged.
- Page container `--container: 1440px` (was 1260px on `main` and the signed-in footer); text blocks keep `--measure: 70ch`.
- "Reduce motion" now turns off every animation, transition and smooth scroll; phones in landscape get tighter page and card padding.
- The sign-in landing (`web/account-landing.css`) is frozen by `tests/fixtures/signin-content-baseline.json`, so its own breakpoints and sizes are unchanged; only `web/account.html`'s viewport tag changed and its pinned hash was updated.
- New `scripts/layout-browser-check.js` (CI `browser` job): nine learner page states (public home, Home, Study question and answer, Library, NeuralVault, NMC Topics, Account, Exam) with a synthetic learner at 390×844, 844×390, 820×1180, 1180×820, 1366×768 and 1920×1080; fails on sideways scrolling (also at 200% zoom of 1366 and 1920 windows), invisible keyboard focus, running text wider than 76 characters, an inline style blocked by the CSP, or motion under "reduce motion". Screenshots and one contact sheet per page are uploaded as the `layout-screenshots` artifact on pull requests (3 days) when GitHub artifact storage has room; on 12 December 2026 storage was full, so the upload failed and no screenshots were published. Amended by ADR-219: contact sheets and a zip now go to the private R2 bucket `mlos-ci-screenshots` with 7-day links in one pull request comment; the artifact stays as a fallback. Browser checks that opened the Vault list at "≤800px" now use the 600px edge.
- Small labels at 14px made a section heading and its no-wrap badges too wide for a 390px Account page, so `.section-heading` now wraps and badges may wrap on phones. The navigation check's sideways-scroll assertion now names the elements that stick out.
- The new check found two style attributes that the CSP was already refusing in production: the Study progress fill and the phone "Resume study session" bar's fill never showed their width. Both now use `.progress-width-0` … `.progress-width-100` classes in 5% steps (`web/ui-foundation.css`), and `tests/csp-no-style-attributes.test.js` fails if any learner HTML or web script adds a style attribute again.
- Phone landscape (owner review, 12 December 2026): the clamp() tokens follow width only, so an 844×390 phone got near-desktop type (question stem about 24px) and only one Study option fitted below the header and progress row. In the short-height range (max-height:500px) type is now capped: body 16px, h1 24px, h2 20px (the tokens, plus the page headings that set their own size), question stem 18px (Study and Exam). The Study progress row stays on one line with smaller gaps and no task tag, options are at least 48px tall with tighter padding, and the fieldset margins shrink. The layout check fails at 844×390 if any page's body, h1, h2 or stem is above its cap, or if the Study question's stem and at least two options are not visible between the fixed top bar and any fixed bottom bar. The header keeps its height until step 2's slim landscape bar.

## ADR-215 — Responsive layout step 2: navigation for phone, tablet and desktop (12 December 2026)
Owner request (12 December 2026, step 2 of ADR-214): phone portrait keeps the bottom tab bar; phone landscape gets a slim top bar (≤48px) with icon-only tabs; tablet and desktop use top navigation with no bottom bar. ADR-212 (touch-action, the lighter glass blur on touch screens inside the glass `@supports` block before the reduced-transparency rule) and the ADR-154/155 phone behaviour (resume bar, area sheets) are kept as they are.
- `web/navigation.css` and `web/navigation.js` now use the ADR-214 ranges instead of their own 700/1050px edges: phone layout (tab bar, resume bar, area sheets, drawer) below 600px; top navigation from 600px; the "compact" drawer state below 900px. The 440px and 701–767px blocks were removed (later rules already overrode them). The 1600px edge for the inline search field stays: it is where the search box fits beside five workspaces, not a layout range.
- Small tablet (600–899px): workspace links are text only at 14px (were 12px, below the ADR-214 floor) with 4px side padding, and the appearance switch moves into the account menu (as on phones, ADR-155), so all five workspaces (four plus Master Admin) and their 44px disclosures fit from 600px wide. Measured from the Atkinson Hyperlegible font file: about 587px needed at 600px with Master Admin, bold labels.
- Large tablet (900–1279px): icons come back beside the labels, the header uses 8px padding and 4px gaps; about 870px needed at 900px with Master Admin. Desktop (≥1280px) is unchanged.
- Short screens in landscape (`max-height:500px` and landscape): one 48px top bar; workspace links show only their icon (each link already carries its `aria-label`), the 44px link and disclosure targets stay, the brand name is hidden, and the account menu, workspace menu, search, admin toolbar and page offsets follow the 48px height. Phones turned sideways are 600px or wider, so they get this bar and no tab bar. Screens narrower than 600px in landscape (old 4-inch phones) keep the phone layout with a 48px header; a top bar with five icon links, four disclosures, search and account does not fit there with 44px targets. A desktop window shorter than 500px also gets the slim bar.
- Tests: the navigation unit harness defaults to a phone width and checks the exact 599/600px switch; the navigation browser check covers header fit at 600, 620, 667, 744, 768, 820, 899, 900, 1000, 1180, 1279, 1280 and 1440px and the slim bar at 640×360, 667×375, 844×390 and 932×430 (≤48px, icon-only links with names, 44px targets, nothing off screen, no tab bar); `scripts/layout-browser-check.js` now fails when a page at phone portrait lacks the tab bar, at phone landscape lacks the slim icon-only bar, or at tablet/desktop shows a tab bar.
- Not changed: the font (ADR-153), how zero is drawn (owner decision open), API, database and caching (ADR-212), and the sign-in landing page (frozen by its test).

## ADR-216 — Responsive layout step 3: Study at every size (12 December 2026)
Owner request (12 December 2026, step 3 of ADR-214): sticky Check answer on phone; from 900px wide, after answering, question and options on the left and the explanation on the right, each no wider than 70ch; options at least 48px tall; images fit the column and open larger on tap. Kept: result colours and ✓/✗ (ADR-209), confidence chips (ADR-210), "Full explanation" collapsed under the key point (ADR-211); skeletons and the error block (ADR-213) reshaped for the new layout.
- Markup (`web/medical.js`): the question image list, recalled prompt images and the fieldset sit in one `.study-question` block; Check answer sits in its own `.study-check-bar`; revision cues sit in `.study-cues`; the form gets `study-answered` once the answer is saved. Nothing else in the answer screen moved or changed wording.
- Phone (<600px): the Check answer bar is `position:sticky`, full width with the button full width, resting on the tab bar (60px plus the home-indicator inset) and following it down when the tab bar slides away on scroll. Phones in landscape keep the button in the page flow: a sticky bar would take a sixth of a 390px-tall screen and the ADR-214 check needs the stem and two options above the fold there.
- From 900px: the form is a two-column grid, each track `minmax(0, 70ch)`. Before answering only the left column is used; after answering the explanation (outcome, teaching, sources, confidence chips, Next) fills the right column from the top. The page keeps the same width before and after answering (up to the 1440px container), so the question does not move when the explanation appears. Below 900px the explanation stays below the question.
- Options: at least 48px tall at every size (56px on phones, unchanged).
- Images: every question and explanation image is limited to its column (`max-width:100%`, height auto) and opens larger on tap of the image itself or of its "Open image larger" button (for keyboard and screen-reader users). The larger view is a modal `<dialog>` with a Close button; Escape and a tap outside the image also close it; the image fills the screen with `object-fit:contain` and allows pinch zoom. No new network request: it reuses the image already shown (including the signed-in blob URL for recalled images).
- ADR-213: the skeleton for a reopening session sits on the Study page width and is limited to the question column from 900px; the error block for a session that could not be opened is limited to the same column width.
- Tests: `tests/study-responsive-layout.test.js` covers the markup and stylesheet rules; `scripts/layout-browser-check.js` now fails when a Study option is shorter than 48px, when Check answer is not sticky and visible above the tab bar at phone portrait, when the explanation is not to the right of the question from 900px (or not below it under 900px), when either column is wider than 70ch from 900px, or when a Study image at 390×844 does not fit its column or does not open larger and close again.
- Not changed: the font (ADR-153), how zero is drawn (owner decision open), API, database and caching (ADR-212), the sign-in landing page (frozen by its test), Exam Mode (step 5).

## ADR-217 — Responsive layout step 4: Home, Library, NeuralVault and NMC Topics (12 December 2026)
- **Amended by ADR-225 (2026-12-13):** the Home snapshot is a full-width strip at every width; the cards below it form one row from 1280px.
Owner request (12 December 2026, step 4 of ADR-214): card grids 1/2/3 columns (container queries where card width matters); Library and Vault list + detail side by side from 1280px; on wide screens use the extra width for columns, never for longer text lines.
- Card grid: `.card-grid` in `web/ui-foundation.css` is one column below 600px, two from 600px and three from 1280px (ADR-214 ranges), with the `--space-gap` gap.
- Home (`web/app.js`): the learning snapshot, NeuralVault and Exams cards now sit in one `card-grid home-cards` (the old `.two-column` wrapper is gone). With two columns the snapshot takes the full row and NeuralVault and Exams sit side by side; with three columns all three share one row. `main` gets `class="home-page"`. Wording and content are unchanged.
- NMC Topics: the topic cards in `#nmc-results` use the same 1/2/3 columns; from 1280px the page widens from 1100px to the 1440px container. Each topic card is a size container, so its competency references show one column in a narrow card and two from 440px of card width. Messages that are not topic cards (no matches, Retry) take the full row.
- NeuralVault: the concept list and the note sit side by side from 1280px (they used to from 600px). Below 1280px the list is the collapsible "Browse concepts" block above the note; it starts closed and closes again when a concept is picked, as phones already did (`VAULT_SIDE_BY_SIDE` in `web/vault.js`). The list is a size container: one column, two from 520px and three from 860px of list width. The Vault, Vault drafts and UX journey browser checks open the block below 1280px instead of below 600px.
- Library: unchanged structure. The explorer, concept and context panes were already side by side from 900px (three panes from 1280px), which meets the request.
- Sticky offsets: a new `--page-top` (56px; 48px on short landscape screens; 108px/100px with the Admin toolbar) replaces fixed pixels left from the old 72px header: NMC search sticks right under the top bar (was 64px on tablet and desktop), the Library explorer/context panes and the Vault list stick 16px below it (were 88px and 18px; the Vault list could slide under the bar), and note headings and Vault jump targets scroll to 16px below it.
- Reading measure: no change; paragraphs and notes keep `--measure` (70ch), so wider pages give more columns, not longer lines.
- Tests: `tests/responsive-cards-layout.test.js` covers the markup and stylesheet rules; `scripts/layout-browser-check.js` now fails when Home or NMC Topics cards are not 1/2/3 columns at the phone/tablet/desktop widths, when the Home snapshot does not take the full row at two columns, when the first three NMC topics do not share a row at three columns, when NMC search does not stick right under the top bar, when the Vault list and note are not side by side from 1280px (or not stacked below it), or when the Library explorer and concept are not side by side from 1280px.
- Not changed: the font (ADR-153), how zero is drawn (owner decision open), API, database and caching (ADR-212), the sign-in landing page (frozen by its test), Account and Exam (step 5).

## ADR-218 — Responsive layout step 5: Account and Exam (12 December 2026)
Owner request (12 December 2026, step 5 of ADR-214): Account with the section menu at the side from 900px; Exam with the timer and question navigator always visible, and the navigator as a bottom sheet on phone.
- Account (`web/account.js`): the section menu and the sections are wrapped in `.account-layout` and `.account-sections`. From 900px the menu is a sticky column (13rem) at the side, 16px below the top bar, and the page widens from 980px to at most 78rem; below 900px it stays the row of 44px chips above the sections. The sections column is a size container: the sign-in and two-step panels share a row only from 720px of column width. Jump targets scroll to 16px below the top bar. Wording and order are unchanged.
- Exam, tablet and desktop (600px wide and taller than 500px): the timer card (mode, section, time remaining, Abandon mock) and the question navigator sit together in one sticky side column (`.exam-rail`, 15–19rem), 16px below the top bar; the column is capped at the window height less 11rem (the top bar's gap, the page's bottom padding and the footer), because a sticky column that is the tallest thing in its row ends where the row ends and scrolls away with it; past that cap the column scrolls on its own with the timer card pinned at its top. This replaces the full-width timer bar that stuck at `top:0` (under the fixed top bar) and the 240px navigator that tablets showed below the question. Navigator buttons are at least 44px.
- Exam, phone (narrower than 600px, or short in landscape): the timer bar sticks right under the top bar; the navigator is hidden from the page and opens as a modal bottom sheet (`<dialog class="exam-sheet">`) from the "Questions (n/total)" button, which is now a button instead of a jump link. The sheet is rendered only while open; focus goes to the current question; choosing a question, Close, Escape or a tap outside closes it, and focus returns to the question or the button. It closes if the window grows past phone size. In phone landscape the timer bar is one row (mode and section, time, Questions, Abandon; the "Section time remaining" and "Server authoritative" captions are hidden, the timer keeps its accessible name) and the sheet shows 12 questions per row.
- The exam question keeps a reading width (`fieldset` max `--measure`), so wide screens give the space to the side column, not to longer lines. The tab bar stays hidden during an exam (unchanged).
- No inline styles: the sheet and the rail are CSS classes and a `<dialog>`; nothing sets `element.style`.
- Tests: `tests/responsive-account-exam-layout.test.js`; `tests/ui-study-exam-focus.test.js` now checks the button and the sheet instead of the old jump link and 240px navigator. `scripts/layout-browser-check.js` adds an active-exam page (synthetic internal mock, 36 questions) and fails when the Account menu is not a sticky side column from 900px (or not above the sections below it), when the Exam timer or navigator (on a phone, its Questions button) is out of view after scrolling to the end, or when the question is wider than 70ch. `scripts/exam-browser-check.js` adds phone landscape (844×390) and checks the sheet: modal at the bottom, focus on the current question, 44px buttons, Escape and Close returning focus, choosing a question closing it.
- Not changed: the font (ADR-153), how zero is drawn (owner decision open), API, database and caching (ADR-212), the sign-in landing page (frozen by its test), exam rules, timing and scoring.

## ADR-219 — CI layout screenshots go to Cloudflare R2 (13 December 2026)
Amends ADR-214 (the `layout-screenshots` artifact is no longer the way reviewers see layouts) and ADR-192 (the `browser` job gains one write permission, `pull-requests: write`, and one external service; the CI minutes budget is unchanged).
- **Owner (13 December 2026, item A of their brief):** every pull request since #611 failed to upload screenshots with "Artifact storage quota has been hit", although this repository stores one file of about 1 MB; the GitHub limit is account-wide, so reviews could not see layouts. The owner created the private R2 bucket `mlos-ci-screenshots` with a 7-day delete lifecycle rule, an Object Read & Write API token for that bucket only, and the repository secrets `R2_SCREENSHOTS_ACCESS_KEY_ID` and `R2_SCREENSHOTS_SECRET_ACCESS_KEY` (`CLOUDFLARE_ACCOUNT_ID` already existed). The agent creates no Cloudflare resource, secret or setting.
- **Decision:** after the layout check, on pull requests only (also when the check failed), `scripts/publish-layout-screenshots.js` zips every layout screenshot and uploads the contact sheets (`sheet-<page>.png`) and `layout-screenshots.zip` to `s3://mlos-ci-screenshots/pr-<number>/<run-id>/` with the AWS CLI on the runner (`--endpoint-url https://<account-id>.r2.cloudflarestorage.com`, region `auto`, request/response checksums only when required), creates 7-day links with `aws s3 presign --expires-in 604800`, and posts them as one pull request comment marked `<!-- mlos-ci-screenshots (ADR-219) -->`. Later runs update that comment (only a comment written by `github-actions[bot]` with the marker is reused).
- **Never fails the build:** missing secrets (Dependabot and forked pull requests get empty secrets), an account ID that is not 32 hex characters, no screenshots, a zip, upload or GitHub API error each end with a `::notice` or `::warning` and exit code 0; the step is also `continue-on-error`. The GitHub artifact upload stays after it as a `continue-on-error` fallback for when storage has room.
- **Permissions:** the `browser` job now has `contents: read` and `pull-requests: write`. Its checkout uses `persist-credentials: false`, so the write-capable token is not left in `.git/config` while page code and browser checks run. The three secrets are passed only to the publish step.
- **Data:** CI images only. The layout check serves a synthetic test learner and fixture content from routed responses, never learner or production data. Presigned links work for anyone holding them until they expire and include the Cloudflare account ID in the host name; the comment is visible to repository collaborators (private repository, ADR-192).
- **Portability:** registered as service `r2-ci-screenshots` in `ops/portability/services.json` and `docs/SERVICE_PORTABILITY.md` (data: CI images; exit: delete the bucket, its token and the two secrets, and remove the step). Reviewed coupling-baseline additions: `.github/workflows/ci.yml` and `scripts/publish-layout-screenshots.js` → `r2-ci-screenshots`; the new script also matches `cloudflare` (R2 endpoint) and `github` (REST API).
- **Tests:** `tests/ci-screenshots-r2.test.js` covers the key prefix, endpoint, skip paths, comment body and reuse, and the workflow wiring (order after the layout check, `always()` on pull requests, `continue-on-error`, secrets only in that step, job permissions, no persisted credentials).
- **Not changed:** what the layout check asserts, which jobs run when, the webkit and failure-only screenshot artifacts, and the owner's billing check of what fills GitHub storage (owner step 5).

## ADR-220 — Record where each recalled explanation came from; release gate on it (13 December 2026)
- **Amended by ADR-221 (owner 2026-12-13):** the source never blocks release; the tray counts and filter are removed.
Amends ADR-198 (its recorded risk that explanations come from commercial compilations is now checked at release; the question itself still needs no source) and extends ADR-206 (the same release-blocking pattern, for explanation text instead of images).
- **Owner (13 December 2026, item B of their brief):** "the recalled-question format records where images came from (ADR-206) but not explanation text. Explanation text copied from a coaching platform is a copyright risk once learners see it."
- **Format:** `mlos-recalled-question-v1` gains an optional `explanationSource` `{ kind, name?, url?, note? }`; `kind` is `owner-written`, `ai-drafted`, `third-party` or `unknown`; `name` up to 120 characters, `url` an `https://` link up to 500, `note` up to 300, each one line. Missing or `null` is stored as `{ kind: "unknown" }`. Any other shape refuses the upload with field `explanationSource`. `docs/CONTENT_LIBRARY_CONTRACT.md` updated.
- **Storage (migration 0018, written by the agent, applied only by the owner):** `catalog_question_teaching.explanation_source` (JSON, checked kind) is stored with each question version and copied to the next version by an edit; `NULL` means unknown, which covers every version promoted before the migration. `content_recalled_explanation_clearance_events` is append-only (update and delete triggers), one row per owner mark: `explanation_rewritten`, `permission_recorded` or `withdrawn`, with an optional one-line note; the latest row for a version wins.
- **Release gate (ADR-204 route):** owner-written and AI-drafted explanations are cleared. Third-party and unknown explanations are refused with reason `explanation_source_not_cleared` unless that exact version's latest mark is "explanation rewritten" or "permission recorded". The route stays all-or-nothing. Like the check mark (ADR-203), a mark belongs to one version and does not carry over to an edit; `POST /owner-api/nmc-preview/recalled-questions/explanation-clearance` `{ questionVersionId, clearance, note? }` (clearance `explanation_rewritten`, `permission_recorded` or `null` to take it back) accepts only the current Admin-preview version. Recorded only from the signed-in Admin's own action; never by an agent or AI.
- **Already released:** stay released. The tray (`release-queue`) returns `releasedExplanationNotCleared`, and the Admin tray shows it as a warning count.
- **Admin:** the edit sheet has a "Where the explanation came from" field (source, name, link, note), saved as a new version through the ADR-202 edit (`explanationSource` is an editable field). For a third-party or unknown source, the answer screen shows the source and "Explanation rewritten" / "Permission recorded" buttons with an optional note, or "Remove mark". The tray counts versions blocked on their source, lists them separately from ready and not-checked ones (a version also blocked on an image shows under the image), and has a "Show only: explanation source not cleared" filter.
- **Learners see nothing new:** the teaching view, Library and catalogue carry no source fields. AI-drafted teaching keeps `method: ai_draft`.
- **Choices made by the agent:** a version with no explanation text is still gated (the brief's rule is literal: missing means unknown, and unknown is refused); the owner can set the source to owner-written. Links must be `https://`.
- **Tests:** `tests/recalled-explanation-source.test.js` covers each kind, the unknown default, refusals with the reason, marks and their withdrawal, per-version marks after an edit, tray counts and filter, the released-before-migration warning, that learners see no source, and the append-only table. `tests/recalled-release-flow.test.js` now uploads owner-written explanations.
- **Not changed:** ADR-198 for questions (no question source or rights), the image flag, how attempts are scored, learner screens.

## ADR-221 — The explanation source is information only; it never blocks release (13 December 2026)
- **Owner:** 2026-12-13 16:44 IST, on PR #615: no sources will be added to explanations and no faculty review; chose "Soften, then merge": keep an optional source field for Admin, remove the release block.
- **Amends ADR-220:** the release route no longer refuses `explanation_source_not_cleared`; the release tray drops the "blocked: explanation source not cleared" count, the released-warning and the filter. Unchanged from ADR-220: the optional `explanationSource` in the format (missing = `unknown`), storage with each version (migration 0018), the Admin edit-sheet field, and the optional per-version "Explanation rewritten" / "Permission recorded" note (append-only). Learners still see none of it.
- **Risk accepted by the owner:** explanation text copied from third parties can reach learners without a recorded source or permission (copyright). The recorded source, when the owner fills it, is the only trace.
- Tests: `tests/recalled-explanation-source.test.js` now proves unknown and third-party explanations release like any other and that the tray shows no source counts.

## ADR-222 — Question text draws digits from a system font, so zero is not slashed (13 December 2026)
- **Amended by ADR-225 (2026-12-13):** "MLOS Digits" is now first in `--font`, so digits are plain on every page; `--font-question` is removed.
Amends ADR-153 (Atkinson Hyperlegible stays the one family; only the digits 0-9 in question and teaching text change). Same idea as ADR-155, which already gives large stat numbers the system face.
- **Owner (13 December 2026, item C of their brief):** "The font file (Atkinson Hyperlegible) contains only a slashed zero." Choice recorded by the owner: "Zero choice: SYSTEM DIGITS (owner, 13 Dec 2026, 15:38 IST)". A slashed zero reads like a "not allowed" sign in lab values.
- **Font face (`web/ui-foundation.css`):** `@font-face` family "MLOS Digits", weights 400 and 700, `unicode-range: U+0030-0039`, built only from `local()` fonts already on the device: Arial, Helvetica Neue, Roboto, Segoe UI, Liberation Sans, DejaVu Sans (full and PostScript names). Nothing is downloaded, so CSP (`default-src 'self'`) and caching are unchanged. If no listed font exists, the face is skipped and Atkinson draws the digits as before. Letters, including O, I and l, still come from Atkinson, so ADR-153's O/0 and I/l/1 distinction holds for letters; 0 and O now differ by shape (oval digit vs. round letter) rather than by the slash.
- **Where (`--font-question: "MLOS Digits", var(--font)`):** Study question stem and options (`.study-question`), Study answer explanation and teaching (`.study .explanation`, which holds reasoning, reviewed teaching and recalled-question teaching), Exam stem and options (`.exam-question`), the recalled-question pilot (`.rq-stem`, `.rq-option`, `.rq-feedback`) and the review console's stem and options (`.review-stem`, `.review-options`). Not navigation, progress ("Question 1 of 1"), the answer outcome, stats or timers.
- **Check:** `scripts/layout-browser-check.js` opens Study with the owner's three examples ("10 ng/mL", ">200 ng/mL", "SpO2 90%") at phone (390×844) and desktop (1920×1080), light and dark, fails if the stem, an option or the explanation does not use "MLOS Digits", if the progress line or outcome does, or if no "MLOS Digits" face loads; it writes `sheet-study-digits.png`, which the ADR-219 step links on the pull request.
- **Not verified by CI:** how the zero looks on the owner's own devices (iPhone, iPad, Android, Windows, Mac). CI runs Chromium on Linux, where the face comes from Liberation Sans or DejaVu Sans; Apple devices should use Helvetica Neue, Android Roboto, Windows Arial or Segoe UI.
- **Deferred by the owner in the same brief (13 December 2026), not built:**
  - Fingerprinted file names with year-long caching: measured gain is about one round trip per page (pages load 26–45 files, re-checked in parallel); it needs an inline import map plus per-page CSP hashes. Later.
  - Offline app shell: Study cannot work offline because answers are scored by the server; wait for the planned answer-free question pack.
  - Automatically hiding reported questions: revisit when other learners join; reports go to the owner's triage for now.
  - Plain style as default: already the default; nothing to do.
- **Not changed:** the font family and sizes (ADR-153), stats (ADR-155), API, database and caching (ADR-212).

## ADR-223 — Show learners how well their confidence matches their results (13 December 2026)
Amends the ADR-210 confidence wording (the chips themselves are unchanged). Builds on the answer-confidence beta (`study_answer_confidence_events`) and ADR-149 key trust. Nothing is stored; no migration.
- **Owner (13 December 2026, item D of their brief):** every confidence choice is already saved with its attempt, and calibration is one of the four north-star measures, but learners never see it.
- **Calculation (`src/domain/answer-calibration.js`, pure):** per confidence level (Guess, Unsure, Fairly sure, Certain): answers, correct on the first try, the percentage and a 95% Wilson interval. Computed on read from saved attempts and confidence events, so it can always be rebuilt.
  - **First attempts only:** the learner's earliest attempt at each question (versions grouped by question ID; ties by attempt ID). If that first try had no confidence choice, the question never counts, even if a later try has one.
  - **Excluded keys:** a question counts only when its answer key is confirmed: the latest key-verification event for the attempted version, else the attempt's trust stamp, must be `reviewed` or `verified`. `key-disputed`, `key-unverified` (Series 1), `ai-checked` and `unknown` are left out. Reading "not confirmed" as including `ai-checked` is the agent's reading of the brief; the owner can widen it.
  - **Thresholds:** a level is shown only with at least 10 answers; the view is shown only after 50 counted answers in total. Before that, the Account record says how many more are needed.
- **API:** `GET /study-api/answer-confidence/calibration` on the Worker (`src/server/study-d1-api.js`), learner-only like the other routes; returns the summary plus `captureEnabled`. Not added to the Supabase study-api function.
- **Learner view (`web/answer-calibration-view.js`):** Account › Learning record shows "How well your confidence matches your results" with one line per shown level, e.g. "When you chose Certain, you were right 14 of 20 times (70%; likely 48–85%)."; below 50 answers it shows "Answer N more questions…". A small Home card (`CONFIDENCE`) shows the same lines once 50 answers are counted, with a link to the record. Nothing shows for a learner who has never been offered the choice and has no confidence answers. If the read fails, the section is left out and the page is otherwise unchanged.
- **Words:** "how well your confidence matches your results", never mastery, readiness or rank (tested). The confidence prompt now reads: "Optional. Used only to show how well your confidence matches your results. It never changes your score or revision timing." (was "Optional, and still being tested. It never changes your score, review timing or what Study Now suggests.").
- **Check:** unit tests cover the interval (the owner's 14 of 20 gives 48–85%), the 10 and 50 thresholds, first attempts and the key exclusions; a route test covers the endpoint and that a later key decision wins. `scripts/layout-browser-check.js` serves a 51-answer fixture and fails unless Home shows the card with 3 levels and Account's Learning record shows 3 levels; it saves `calibration-home-<size>.png`.
- **Not changed:** scoring, revision timing, Study Now, FSRS shadow and the confidence data itself. The deferred items in ADR-222 stay deferred.

## ADR-224 — Agents may merge low-risk pull requests on the owner's standing approval (13 December 2026)
Amends the owner-authority rule in AGENTS.md (owner rules of 2026-11-24 and 2026-12-05) and ADR-192, which made every merge to `main` need the owner's go-ahead for that change. Takes effect only when the owner merges the pull request that adds it.
- **Owner (13 December 2026, item E of their brief):** "Write this into AGENTS.md and as an ADR; it takes effect only when I merge it."
- **Low-risk:** a pull request that changes only `web/*.css`, `docs/**`, or tests and browser checks for those files. An agent may merge it after all three of: (1) CI passes (`check`, `browser`, Workers Builds); (2) Claude posts a review comment on the pull request ending "Reviewed: OK to merge"; (3) the owner's standing approval for that brief.
- **Everything else** still needs the owner's explicit go-ahead naming the pull request: JavaScript, HTML, `sw.js`, `_headers`, CI workflows, `src/server`, `cloudflare/`, migrations, `data/`, content, sign-in and anything that deploys data.
- **Agent's reading, for the owner to confirm or change:**
  - CI skips `check` and `browser` for docs-only changes (ADR-192), so for those a skipped job counts as not failing; a failed or cancelled job blocks.
  - Tests and browser checks are JavaScript files; they count as low-risk only when they test the CSS or docs change in the same pull request. A pull request that mixes a low-risk file with any other file is not low-risk.
  - A brief that says never to merge, or to merge only on the owner's go-ahead (as the 13 December brief does), is not standing approval.
  - `AGENTS.md` is outside `docs/**`, so changing these rules still needs the owner's go-ahead.
- **Tightened before merge (owner 2026-12-13 18:56 IST, "You fix it and merge it", on Claude's review of #618):**
  - The "Reviewed: OK to merge" comment must come from a Claude session other than the one that wrote the pull request, and must name the reviewing session; an author never reviews its own pull request.
  - Governing docs are not low-risk: adding or changing an ADR (other than an "Amended by" pointer to an owner-merged ADR), the owner standing instructions in `docs/AI_HANDOFF.md`, `docs/CONTENT_LIBRARY_CONTRACT.md`, `docs/AI_CONTINUITY.md`, `docs/PRODUCT_PRINCIPLES.md` and `docs/workflows/`. Without this an agent could merge a change to the rules agents follow.
  - Tests and browser checks count only when they check the CSS or docs change in the same pull request; a pull request that only changes or removes checks is not low-risk (now in AGENTS.md, not only here).
- **Unchanged:** agents never push to `main`; D1 migrations, production data writes, concept-identity changes, publication, deploys, GitHub or Cloudflare settings, and deleting branches, data or backups still need the owner's go-ahead for each change. "Reviewed: OK to merge" is an engineering review only, never owner verification, expert review or publication (AI never approves).
- **Deferred by the owner in the same brief, not built:** fingerprinted file names with year-long caching, an offline app shell, automatically hiding reported questions, and plain style as default (already the default). Recorded with the owner's reasons in ADR-222.

## ADR-225 — Visual recheck fixes and plain zeros everywhere (13 December 2026)
Amends ADR-222 and ADR-153 (digits on every page, not only question text), ADR-217 (Home card layout) and ADR-108's lavender `--muted` colour. Fixes ADR-216, whose Study width an older rule was overriding. Section 0 of the owner's "Medretica visual improvements brief" (13 December 2026). **Needs the owner's go-ahead to merge** (the brief says so for this ADR), whatever standing approval applies.
- **Owner:** the brief, section 0 and "Decided: plain zeros everywhere". Zero choice, owner 13 Dec 2026 (19:52 IST): "Do best", so the recommended option is taken: everywhere. The owner asked Duet to "do it more precisely category wise"; each change below is one category of section 0.
- **Plain zeros everywhere (`web/ui-foundation.css`):** `--font` now starts with "MLOS Digits" (ADR-222's `local()`-only face for 0-9), so every digit on every page comes from a system font and every letter from Atkinson Hyperlegible. `--font-question` and the ADR-222 selector list are removed. Large stats keep ADR-155's system face. The Exam timer keeps `font-variant-numeric: tabular-nums`; the layout check now fails if its digits change width.
- **Study width:** `.study{max-width:850px}` in `web/styles.css` capped the card inside the ADR-216 page, so each answered column was about 370px at 1920px. `.study-active-page .panel.study{max-width:none;margin-inline:0}` lets the card use the ADR-216 width (each column up to 70ch). The old rule stays for any other `.study` panel.
- **Progress row:** with the card at the page width, "← Study overview", "Question N of M" and the task tag span the same box as the card; the layout check fails if either edge is off by more than 1px.
- **Stem size:** from 600px wide (not on short screens, which keep ADR-214's 18px), the stem is `min(var(--text-h2), 1.375rem)`. *Agent's reading, for the owner to confirm:* the brief says "cap the stem at the h2 size", but the page h2 token already reaches 28px (1.75rem) from 1280px, the size the brief calls too large. 22px is the phone stem, the answer outcome heading and the in-card h2 size, so the stem now reads with the 16px options as one unit.
- **Result label:** the options list is a size container; from 600px, when it is narrower than 560px, "✓ Correct answer" / "✗ Your answer" go on their own line under the option text, lined up with it. Phones keep their existing own-line label.
- **Lavender contrast (`web/navigation.css`):** lavender light `--muted` #626262 → #5A5A5A: 4.93:1 on `--bg` #DBD8E9 (was 4.36), 6.44:1 on `--card`, 6.9:1 on `--surface`, 5.22:1 on `--soft`. Brief item 3 asks for at least 4.6:1; the contrast CI test is still item 3.
- **Home (amends ADR-217):** the learning snapshot spans the full row at every width and keeps its three numbers side by side with 14px labels (the ≥1280px stacked-rows rule is removed). Below it: from 1280px, Confidence, NeuralVault and Exams in one row of three, or NeuralVault and Exams in a row of two before 50 answers (`:has()` on the Confidence card); from 600px to 1279px, Confidence takes its own row and the other two share the next.
- **Code health:** named layers `--z-header` (30), `--z-toast` (35), `--z-sheet` (45), `--z-dialog` (60), with the same values as before; the header, Account notice, bottom sheet, Library filter sheet and focused skip link now use them. `tests/css-health-ratchet.test.js` fails if distinct number z-index values (22), `!important` (48) or hex colours outside custom properties (109, comments excluded) grow; lower a ceiling when the count drops. The brief's 204 hex count includes token definitions, which this test does not count.
- **Checks (`scripts/layout-browser-check.js`):** at 1366 and 1920 each answered Study column is at least 480px and "First synthetic option" stays on one line; stem at most 22px from 600px; result label under the option text in an options column under 560px; progress row aligned with the card; Home snapshot full-row with three numbers on one row and labels of at least 14px, cards below on one row from 1280px, both with Confidence (`home`) and without it (new page `home-new-learner`); the ADR-222 Study digits check now requires "MLOS Digits" on the progress line and answer outcome too; body text, the Study Now time chips and calibration lines on Home and Account, and the Exam timer use it, with fixed-width timer digits.
- **Not verified by CI:** the zero on the owner's own devices (CI is Chromium on Linux, where the digits come from Liberation Sans or DejaVu Sans); Safari's support for `:has()` and container queries inside a media query is assumed from current versions, not tested (webkit runs monthly, ADR-192).
- **Not changed:** the font family for letters (ADR-153), large stats (ADR-155), ADR-209 result colours and labels, ADR-210 chips, ADR-211 collapsed explanation, the width ranges (ADR-214), caching (ADR-212), the sign-in landing page.

## ADR-226 — Learner wording, no internal IDs, and Exam in phone landscape (13 December 2026)
Amends ADR-214 (short-height caps now cover Exam's rail and question spacing, not only Study), ADR-218 (the Exam rail at short height), ADR-157 (NeuralVault reader labels and its "On this page" outline) and ADR-128's learner wording ("share canonical knowledge"). Section 0b of the owner's "Medretica visual improvements brief" (13 December 2026). It changes JavaScript and HTML, so it **waits for the owner's go-ahead to merge** even under the 13 Dec standing approval (ADR-224).
- **Owner:** the brief, section 0b; "do it more precisely category wise" (13 Dec 2026), so each change below is one category. Only words people see change; code names that contain "canonical" stay.
- **Internal IDs (Exam):** the `questionVersionId` printed next to "QUESTION 1 OF 36" is removed for everyone. The same ID printed under each due item on Library's Revision list (`web/workspace-view.js`) is removed too, as the same problem in another place.
- **Exam wording:** "Server authoritative" under the timer → "Runs even if you go offline" (the brief's longer example wrapped to three lines in the Exam rail at 200% zoom and pushed the question navigator out of view).
- **Account wording:** "…refresh to retry the unavailable projection" → "Some of your record couldn’t load. Try again."; "Refresh session" / "Refreshing…" → "Reload" / "Reloading…"; the screen-reader announcements after a reload say "Reloaded. Your record is up to date." or "Reloaded, but part of your record is still missing. Try again later." (worded differently from the message on the page so each is found once); "share canonical knowledge" → "use the same topics and one revision history".
- **NeuralVault wording:** "CANONICAL CONCEPT" → "CONCEPT"; "CANONICAL NOTE · VERSION n" → "REVIEWED NOTE", with "Version n" moved into "Published version details"; "No reviewed canonical note is published yet." → "No reviewed note is published yet."; the concept list hides zero counts ("0 personal items" no longer shows) and says "reviewed note" instead of "canonical note published". The other learner-facing NeuralVault sentences that said "canonical" (annotation anchors, corrections, error reports, Study Now arrival notes, empty list) now say "reviewed note" or "concept"; "Report possible canonical error" → "Report a possible error in the reviewed note".
- **NeuralVault outline:** the "On this page" box shows only when a note has 3 or more headings (`renderNoteOutline`).
- **Library wording:** "Preparation focus is not available from this content API yet. Showing published knowledge." → "Showing all topics. Set your exam goals to focus this list."; "Select a concept in Explore to open its dossier." → "Pick a concept to see its notes, questions and links."; the "Canonical concept" / "Canonical knowledge" fallbacks → "Concept"; "Open the canonical note…" → "Open the reviewed note…".
- **Public home:** the separate "BETA" badge is removed; the "MEDRETICA · BETA" eyebrow stays.
- **Exam in phone landscape (`web/ui-foundation.css`):** at short height the rail puts the mode label (for example a practice or internal test mock) and the section title on one line, the question heading badge is compact, and the space around the question and between options is 6–10px. Stem stays ≤18px and option rows stay 48px (ADR-214).
- **Checks:** `scripts/layout-browser-check.js` fails at 844×390 unless the Exam stem and at least 3 options are visible without scrolling, and on every learner page if the visible text contains an internal term ("canonical", "projection", "Server authoritative", "dossier", "content API", "Refresh session") or an Exam fixture ID. Unit tests pin the new wording, the hidden zero counts and the 3-heading outline; the tests that pinned old wording are updated.
- **Not changed:** Admin and owner screens (they keep "canonical", which is their working term, including `web/review.js` "REPORTED CANONICAL NOTE VERSION"); the optional memory-check study's text; the concept ID under Library's concept heading (`web/content-workspace-view.js`), left for the owner to decide; the sign-in landing page.

## ADR-227 — Safe text formatter for learning content, and one AI-draft badge (13 December 2026)
Amends ADR-210 (explanations were one escaped paragraph after decoding entities; they now keep their structure), ADR-157 (the reviewed-note reader gains pipe tables) and ADR-211 (the collapsed "Full explanation" keeps its place and now holds formatted text). Section 1 of the owner's "Medretica visual improvements brief" (13 December 2026).
- **Owner:** the brief, section 1; "do it more precisely category wise" (13 Dec 2026). Merging: the owner wrote in the task thread on 13 Dec 2026 at 22:02 IST, "Merge after each successful check if required take help from Claude". So the agent merges each section's PR itself once CI passes and a separate Claude session has commented "Reviewed: OK to merge", JavaScript and HTML included. This applies to this brief only. It does not change AGENTS.md or ADR-224.
- **Formatter (`web/text-format.js`, new, no dependencies):** content is escaped **first**, and only tags the module writes itself are added: blank lines make paragraphs; single line breaks are kept; lines starting with `-`, `•`, `*` or `1.`/`1)` make lists; `**bold**` makes `<strong>`; pipe tables (`| a | b |`, with an optional `|---|` header row) make real tables; two or more "Option X:" markers in a paragraph make a list under "Other options". Raw HTML in content, including HTML-encoded HTML, always stays visible text. Basic entities are decoded once before escaping, as ADR-210 did.
- **Tables:** each table sits in its own box (`.fmt-table`, `role="region"`, focusable) that scrolls sideways; `width:0; min-width:100%` stops a wide table from widening a grid or flex column, so the page never scrolls sideways.
- **Study (`web/medical.js`):** Reasoning and the collapsed Full explanation use `formatText`; the question stem and revision-cue stems use `formatStem`, which keeps line breaks (case vignettes, lab values) as `<br>` and stays valid inside `<legend>`. **Exam (`web/exam.js`):** the stem uses `formatStem` too.
- **Library and NeuralVault:** reviewed notes (`web/canonical-note-reader.js`, used by both) render pipe tables with the same table renderer and the note's own inline rules; Library's note excerpts (`web/content-workspace-view.js`) use `formatText`.
- **AI-draft badge:** one style everywhere, `.ai-draft-badge` (a dashed outline, unlike the solid `.badge` used on reviewed content and the learner's own notes): the Admin "watch out" block after a wrong answer, the Admin explanation-source line when the source is an AI draft, the NMC learner preview's banner and "Concept links and misconceptions", the NMC foundation overlay summary and "Prerequisite drafts". Learners still never see an AI draft or the explanation source (the source block is inside the Admin edit sheet, which renders only when the server sends `recalledEdit`).
- **Medical images:** checked, not changed. Every Study image already has alt text and opens larger on tap, click or keyboard (ADR-216, "step 3" in the brief); media images have a caption. Recalled-question images carry no caption or source in their data, so a caption and source line needs a content change first (left for the owner).
- **Checks:** `tests/text-format.test.js` (escaping, including `<script>` and encoded HTML staying text; paragraphs, lists, bold, tables, the etomidate-style "Other options" run, stems, note tables, wiring, badge). `scripts/layout-browser-check.js`: the Study answer fixture now has a 7-column pipe table and an "Other options" run, and fails unless the table is a 3-row table inside the screen that scrolls in its own box (and is wider than its box on a phone), "Other options" is a 3-item list, the page does not scroll sideways, and the stem keeps its line break; the NeuralVault note fixture has a table that must render inside the screen.
- **Not changed:** the Atkinson font and system digits (ADR-153, ADR-222, ADR-225), ADR-209 result colours and labels, ADR-210 chips, ADR-211 collapse, ADR-212 to ADR-218, ADR-223. Recalled-teaching fields (key point, why the answer is right, per-option reasons) keep their existing one-line rendering. Left from section 0b's review for a later section: the "Question version" column in Library's Activity table and "Evidence: <ID>" in Library's prerequisite list.

## ADR-228 — Pressed, busy and saved states, short motion, and a clear selected item (13 December 2026)
Amends ADR-214 (its global "Reduce motion" switch stays and now also covers the new motion, all of which is written behind `prefers-reduced-motion: no-preference`) and ADR-213 (skeletons keep their pulse; busy buttons get their own). Builds on ADR-227 (two review follow-ups, below). Section 2 of the owner's "Medretica visual improvements brief" (13 December 2026). Merging as in ADR-227: the owner's 13 Dec 2026 instruction for this brief, after CI passes and a separate Claude session comments "Reviewed: OK to merge".
- **Pressed:** buttons, answer options, chips, tabs, nav items (header, rail, tab bar, phone sheet, workspace menu, flyout) and Library concept rows press in with `transform: scale(.98)`; only transform, opacity and background colour transition (150ms). Disabled and busy controls, options in a locked fieldset and the frozen sign-in landing do not press in.
- **Busy (`web/feedback-states.js`, new):** a button that waits for the server is `disabled` (no double submit) and `aria-busy="true"`, and its label says what is happening: Study "Check answer →" → "Checking…", "Open N min session →" / "Open QBank session →" → "Opening…" (only the one that was pressed; the other stays disabled with its own label), "Next question →" → "Loading…", Admin "Save new version" → "Saving…"; Exam "Start full mock →" → "Starting…"; Vault "Save note", "Save changes", "Save my correction", "Save private correction" → "Saving…" (only the form that was submitted; the others stay disabled with their own label) and the report button → "Sending…"; Help "Ask" → "Asking…"; Account's memory-check buttons gain `aria-busy`. Labels come back on success and on error. A busy button stays readable (opacity .85, not the faint disabled look) and shows a small dot that pulses only without "Reduce motion".
- **Saved ✓:** one confirmation, `savedConfirmation()` / `savedText()` (`.saved-confirm`, "Saved ✓" plus an optional detail), next to what was saved: Vault notes and corrections (until another save or another concept), Admin question edits ("Saved ✓ New version N. …"), and Library saved views.
- **Motion (150–200ms):** the answer feedback eases in once on the render after Check answer (`.reveal`, not on later re-renders); an opened Full explanation and Sources ease in; the phone area sheet slides up when it opens and down when the user closes it (backdrop, ×, Escape, tapping its tab again; other closes are instant); the workspace menu and rail flyout ease in. With "Reduce motion" none of these run, and the sheet appears and goes at once.
- **Selected item:** the current Vault concept, the current Library concept and the chosen Library subject have a solid 4px `--forest` bar on the leading edge as well as the soft fill (an outline in forced colours), instead of a pale fill alone.
- **ADR-227 review follow-ups:** entities are decoded exactly once (`&amp;lt;` shows as `&lt;`, no longer as `<`); the "Other options" lead text is trimmed before its end-anchored match, so a long run of spaces no longer takes quadratic time.
- **Checks:** `tests/feedback-states.test.js` (helpers, wiring on each page, the error paths that clear busy, CSS rules, every animation and transition behind no-preference and within 150–200ms, one-time reveal, sheet motion, the two follow-ups). `scripts/layout-browser-check.js` adds an interaction-states pass at 390×844: Home's Study button and Study's option, Check answer and Next press in; Check answer is disabled before a choice (and does not press), shows keyboard focus, and while the server answer is held shows "Checking…", disabled, busy cursor and pulsing dot with the options locked; the reveal eases in over 150–200ms; the selected Vault concept has its bar. The "Reduce motion" pass now also fails if the busy dot pulses, the reveal animates or a pressed transition runs on Study.
- **Not changed:** the Atkinson font and system digits (ADR-153, ADR-222, ADR-225), ADR-209 result colours and ✓/✗ labels, ADR-210 chips, ADR-211 collapse, ADR-212 to ADR-218, ADR-223, the sign-in landing. No new library. Still open from section 0b's review: the "Question version" column in Library's Activity table and "Evidence: <id>" in the prerequisite list (planned with section 4, labels).

## ADR-229 — Readable colours in every palette, a status bar that follows the theme, and right/wrong never by colour alone (13 December 2026)
Amends ADR-225 (lavender `--muted`, again), ADR-108 (lavender palette tokens) and ADR-228 (three busy-label and press details found in its review). Does not change ADR-209's result colours in the sage palette or in either dark palette.
- **Lavender text:** `--muted` goes from `#5A5A5A` to `#525252` (5.6:1 on the lavender page background `#DBD8E9`, 7.3:1 on cards). Measured against the tokens, the result colours were the real gap on lavender: correct, incorrect and due were 4.1:1 on the lavender page background. Lavender light now has its own one-step-darker versions of the same hues (`#236940`, `#A3383E`, `#795614`, 4.7:1). Sage and both dark palettes keep their ADR-209 values.
- **Status bar (`theme-color`):** every page that loads `appearance-boot.js` has a light (`#FFFFFF`) and a dark (`#213128`) `theme-color` tag with `prefers-color-scheme` media, in place of the fixed dark green. Because the learner's saved appearance, not the system setting, decides the page colours, `appearance-boot.js` then sets both tags to the header surface (`--surface`) of the saved palette and appearance once the page is parsed, and again whenever the palette or dark mode changes. `account.html` keeps its single tag because the sign-in baseline freezes that file; the script updates that tag too. `nmc-catalogue.html` gains the tags. The web app manifest's `theme_color` is left for section 7 (PWA).
- **Contrast test:** `tests/colour-contrast.test.js` resolves the tokens in `web/navigation.css` the way the cascade does (base, palette, dark, palette + dark) and fails if ink, muted, correct, incorrect, due or accent is below 4.5:1 on bg, card or surface in sage light, lavender light, sage dark or lavender dark. It also checks that the boot script's status bar colours equal each palette's `--surface`.
- **Layout check in dark mode:** `scripts/layout-browser-check.js` loads every signed-in page in sage and lavender, light and dark, at 390×844 and 1366×768. For every visible piece of text it works out the colour behind it (solid fills, see-through fills blended down, every stop of a gradient) and fails below 4.5:1 (3:1 for large text); disabled controls are exempt, as in WCAG 1.4.3. It also checks that `theme-color` equals the header surface. Dark phone screenshots go into `sheet-dark-sage` and `sheet-dark-lavender`. The signed-out landing page is not audited because its own test freezes it.
- **Not by colour alone:** Study, Exam results and Library already pair result colours with words or marks (✓ Correct answer, ✗ Your answer, "incorrect", "unanswered"). The recalled-question pilot (Content coverage) marked the right and chosen options only with a green or red border; it now adds "✓ Correct answer" and "✗ Your answer", and its borders and the Library error text use the colour tokens, so they follow dark mode.
- **ADR-228 review follow-ups:** buttons and links now ease their press over 150ms (an older `button,a{transition:background …}` rule in `styles.css` had been winning, so the press was instant); "Next question" says "Loading…" only when Next was pressed, not while an optional recall rating saves; on Exam, only the start card that was pressed says "Starting…". Every Study busy entry now names its own action (`check`, `rate`, `next`, `study-now`, `start`) and every Exam busy entry sets `busyStart`, so a label never carries over from an earlier press (found in the separate review of #623; a test checks every entry).
- **Known gap:** with the "glass" surface style at 600px and wider, the header is drawn with `--nav-tint`, not `--surface`, so the status bar colour is close to but not exactly the header colour there. Phones are unaffected.
- **Checks:** `tests/colour-contrast.test.js` (new), `tests/appearance-boot.test.js` (status bar sync and tags), `tests/recalled-question.test.js` (words on right/wrong options), `tests/feedback-states.test.js` (busy follow-ups), `tests/css-health-ratchet.test.js` (hex ceiling lowered from 109 to 106). The browser audit runs only in CI.
- **Not changed:** the Atkinson font and system digits (ADR-153, ADR-222, ADR-225), ADR-209 result colours outside lavender light, ADR-210 chips, ADR-211 collapse, ADR-212 to ADR-218, ADR-223, the sign-in landing. No new library.

## ADR-230 — Small capitals only in page headers, one h1 per page, fixed-width changing numbers, and one learner page header (13 December 2026)
Amends ADR-226 (Library labels that still showed question version IDs), ADR-214 and ADR-217 (page headers on Home, Library and NeuralVault) and ADR-225 (Library's small label style). Does not change ADR-222/225 digits, ADR-153 font, ADR-209 result colours and ✓/✗ labels, ADR-210 to ADR-218, or ADR-223.
- **Small capitals:** the source had 144 `.eyebrow` labels. 40 remain, and each one now sits directly above a page `h1` (the page header). Card labels that only repeated their heading are gone (for example "PERSONAL ANNOTATIONS", "PREPARATION GOALS", "PASSWORD RECOVERY", "CONCEPT"). Card labels that say something the heading does not (reviewed, private, descriptive only, blocking, a pair or target number, which exam pool) stay as a plain sentence-case `.card-label` line with no letter spacing: "Reviewed teaching", "Reviewed note", "My correction · private", "GT autopsy · descriptive V1", "Full exam practice", "Question 3 of 36". Staff consoles (Admin, Review, Owner) keep all their card labels in this plain form, because their tests treat them as status. Library's `.cw-eyebrow` lines lose their capitals too. The two card labels in `account.js#signedOut` stay, because the sign-in baseline test freezes that function.
- **Fixed-width digits:** timers (`[role=timer]`, `.exam-timer`), the Exam navigator and its position, Study progress, badges, owner metrics, preview stats, calibration rows, results, table cells, Vault note counts, Library counts and the resume bar use `tabular-nums`, so numbers no longer shift sideways as they change. Bold numbers and `.metrics` already did.
- **One h1, headings in order:** NeuralVault gets a page header ("NEURALVAULT", "Your concept workspace", one line) and the concept name becomes an `h2`; the empty state is an `h2`. Study and Exam in progress keep their focused layout and get a visually hidden `h1` ("Study session in progress", "Exam in progress"). Reviewed notes start at `h3` under the note title whatever level the note's own first heading uses (a note that opened with `##` used to jump from `h2` to `h4`).
- **Learner page header:** Home, Study, Exam, Library, NeuralVault and Account all open with eyebrow, `h1` and one line. Library gains "LIBRARY" and hides the whole header for guests (it used to hide the title and the next element).
- **Library context toggle:** the button no longer repeats the pane title "Related context". At 1400px and wider, where the pane shows beside the reader, it says "Hide related context" or "Show related context"; narrower, where it opens the pane in a dialog, it says "Show related context". Both texts are in the markup and CSS shows one, so the accessible name always matches.
- **Learner labels:** Library Activity drops the "Question version" ID column (the type, result and review link stay) and prerequisite paths drop "Evidence: <ID>".
- **Checks:** `tests/typography-labels.test.js` (new: label count and placement, sentence case, tabular rule, page headers, hidden h1s, toggle, no IDs), `tests/canonical-note-reader.test.js` (heading levels), and the tests that pinned the old capitals. `scripts/layout-browser-check.js` now fails a page that has other than one visible `h1`, does not start with it, skips a heading level, shows a small-capital label outside the page header, shows a changing number in proportional digits, or (for learner pages) lacks the eyebrow + `h1` + description header. `scripts/content-workspace-browser-check.js` checks the toggle text at each width. The browser checks run only in CI.
- **Not changed:** zero handling (decision brief C), the sign-in landing, the font, the colours. No new library.

## ADR-231 — One icon set: Lucide, sized 16, 20 or 24px, one stroke width, named icon-only controls (13 December 2026)
Amends ADR-104 (the hand-drawn navigation icons), ADR-154 (tab bar icon size) and ADR-215 (icon sizes in the phone landscape bar and menus). Does not change ADR-222/225 digits, ADR-153 font, ADR-209 result colours and ✓/✗ labels, ADR-210 to ADR-218 behaviour, ADR-223, or ADR-230.
- **One set:** the 31 hand-written paths in `web/navigation-view.js` (mixed styles, stroke 1.7) are replaced by 31 Lucide icons (lucide-static 1.91.0, ISC), one for each icon name the navigation rows and menus use. The SVG files are copied unchanged into `ops/icons/lucide/` with Lucide's licence; `node ops/icons/build-icons.js` turns them into `web/icons.js`, which `icon()` reads. No package is added and the icons stay inline, so they need no extra request and work offline. Every icon name keeps its meaning (for example play for Study Now, wrench for Mistake Review, stethoscope for Skills & Viva). My Data gets its own icon (database) instead of sharing Library's.
- **Drawing:** every icon uses `currentColor`, stroke width 2 on a 24-unit grid, round caps and joins, and `aria-hidden="true"`.
- **Sizes:** 20px by default (was 21, 18 or 20), 16px for pins and the small chevrons (was 14 or 16), 24px in the phone tab bar (was 22).
- **Names:** icon-only controls (landscape workspace links, search, appearance, menus, pins, close buttons) already had accessible names; a test and the layout check now enforce it.
- **Licence:** `web/LICENSE-lucide.txt` ships with the app (ISC, with Feather's MIT notice for the icons Lucide took from it), and `web/icons.js` carries a short notice. The credits page in draft #517 should list Lucide with a link to that file when it opens.
- **Checks:** `tests/icons-lucide.test.js` (new: generated module matches the SVG files, licence shipped, no icon package, every icon a navigation row or menu asks for exists (all rows, admin included, are walked), currentColor and one stroke width, no other hand-drawn icon paths, CSS sizes 16/20/24, icon-only controls named). `scripts/layout-browser-check.js` fails any page where a visible icon is not 16, 20 or 24px, has another stroke width, or sits in a control with no accessible name.
- **Not changed:** the concept graphs (`nmc-admin-learner-preview.js`, `content-workspace-view.js`) are diagrams, not icons. Text arrows (→, ←) stay text. The install sheet's ✕ in `web/pwa-register.js` is left for section 7 (PWA).

## ADR-232 — Shared empty and error states, a skippable first run, and the Library start state (13 December 2026)
Amends ADR-213 (the shared loading/empty/error shapes, first used on Home and Study only) and ADR-231 (the My Data navigation row's icon). Does not change ADR-222/225 digits, ADR-153 font, ADR-209 result colours and ✓/✗ labels, ADR-210 to ADR-218 behaviour, ADR-223 calibration, ADR-230 or the frozen sign-in landing.
- **One block everywhere:** `stateBlock()` in `web/learner-states.js` is now used for the empty and error states of Library (load error, every collection's "nothing matches", the overview), NeuralVault (no concept, no matches, no concepts, no notes, no corrections, action failed), NMC Topics (no matching topics, no matching concepts, catalogue and learning-material errors), Exams (practice unavailable, readiness unavailable) and Account (record partly unavailable, memory study unavailable, saved goals unavailable, workspace section unavailable). Its default output is unchanged. It gains `level` (h3 under a section's own h2), `compact` (a quiet placeholder inside a panel or list: no panel chrome and no live region) and `content` (markup the caller has already escaped). Every block says what happened first, then the way on (Retry, Clear, or a link).
- **NMC Topics with no results** now shows "No topics match your search." with "Clear search and filters"; paging is hidden while nothing matches (it used to show an empty list and "Page 1 of 1").
- **Library start state:** on the overview with no concept chosen, the Overview/Notes/Questions/Graph tabs and "Save this concept view" are hidden, and the state reads "Choose a concept to begin." with the concept search inside it (on a phone the explorer's own search is far down the page). Up to 8 matches show as links under it; focus stays in the search that was used. Notes, Questions and Graph still open as collection views without a concept (they show all published notes or questions, and the graph of the first concept), so the tabs stay on those views.
- **First run:** a signed-in learner with no recorded answers, no exam goal saved on the account and no earlier finish or skip on this device sees three screens in the Study Now card's place on Home: (1) exam goal, saved to the account through the existing preparation-profile API, and an optional exam date kept on this device (the same key the exam rules page reads), (2) minutes per day, which becomes the Start length on Home and in Study, (3) start the first session from published questions, or, when nothing is published, say so and link the NMC curriculum. "Skip setup" is on every screen. Reaching screen 3, finishing or skipping stores `mlos-first-run-v1` on the device and the flow never returns; a saved goal or any recorded answer also keeps it away on other devices. If any of those reads fails, or this browser cannot keep the flag, the flow is not shown. No sample data, no new API, no migration. The Home card row stays below the flow, so the calibration card (ADR-223) keeps its place.
- **My Data:** the Account › My Data navigation row now uses the `data` icon (ADR-231 gave it to the account menu only; the row still used Library's).
- **Checks:** `tests/first-run-empty-states.test.js` (new: block shape and options, the five areas use the block and not their old markup, when the first run is offered, three skippable screens with real content only, Home keeps its card row and saves through existing APIs, Library start state with and without published concepts, My Data icon). The layout check adds a `home-first-run` page and an ADR-232 audit (phone and desktop: finish and skip, goal saved to the account, chosen time used for the first session, focus moves to each screen's heading, not shown again after reload). The content-workspace browser check covers the Library start state (no tabs or save button, search inside, focus kept, choosing a match opens the concept). The NMC catalogue check covers no results and Clear. The public-home check now skips the first run for its brand-new account; the navigation check's fixture is a learner who has finished it.

## ADR-233 — Installed app: shortcuts, install screenshots, iOS status bar and light manifest colours (13 December 2026)
Amends ADR-229 (the status bar follows the appearance: the manifest's `theme_color` and `background_color` were still the dark green brand and an off-white that no palette uses) and ADR-231 (the install sheet's close button was a text ✕). Keeps ADR-212 (service worker rules: no learner page is cached, the precache list is unchanged) and does not build an offline app shell (deferred: Study needs the server to score answers). Does not change ADR-222/225 digits, ADR-153 font, ADR-209 result colours and ✓/✗ labels, ADR-210 to ADR-218 behaviour, ADR-223 calibration or the frozen sign-in landing (`web/account.html` keeps its own tags).
- **Shortcuts:** the manifest lists three app shortcuts, in this order: Study Now (`/web/medical.html`), Library (`/web/library.html?view=overview`) and NeuralVault (`/web/vault.html`), the same addresses as the navigation rows. Each has a short name, a one-line description and 96 and 192px PNG icons: the navigation row's Lucide icon (play, library, pencil) in the app icon's lime on its forest green, so a long press on the home-screen icon shows the same symbols as the app.
- **Install screenshots:** `install-narrow.png` (390×844 at 2×, `form_factor: narrow`) and `install-wide.png` (1280×800, `wide`) give Chrome's richer install sheet a picture of the signed-out home page. They show only public content: no learner, no fixture data.
- **Drawing the images:** this sandbox has no SVG rasteriser, so `scripts/pwa-assets-capture.js` draws the icons (from `web/icons.js`, the same paths as the navigation) and takes the screenshots in CI with the Playwright already installed there; the PNGs are copied from the pull request's screenshot zip (`pwa/`) into `web/`. CI redraws them on every run, so a later change can be copied the same way.
- **iOS:** every page that links the manifest (except the frozen sign-in landing) has `apple-mobile-web-app-status-bar-style` `default`, so the iOS status bar is a normal bar over the page rather than the black bar or a translucent one over the header. The per-appearance `theme-color` tags from ADR-229 are unchanged; the deprecated `apple-mobile-web-app-capable` tag is not added (the manifest's `display: standalone` already does this).
- **Manifest colours:** `theme_color` `#FFFFFF` and `background_color` `#FAFAF7`, the sage light header and page, so the splash screen and the first frame before the page's own tags load match the light appearance instead of flashing dark green.
- **Close button:** the install sheet's close button draws Lucide `x` at 24px (it keeps the name "Close").
- **Checks:** `tests/pwa-install.test.js` (new: shortcuts, addresses match the navigation, icons and screenshots exist with the declared sizes and are public files, colours, status-bar tag on every manifest page but the frozen one, no deprecated tag, Lucide close icon, service worker precache unchanged). The layout check adds an ADR-233 audit at phone size (status-bar tag, every shortcut icon and screenshot loads at its declared size, every shortcut address answers 200).

## ADR-234 — One style for form fields, error text under the field, and a shorter NeuralVault search hint (13 December 2026)
Amends ADR-213 (shared error block: a field's own error now sits under the field, not only in the page message) and ADR-229 (field borders now use the muted text colour, which is at least 4.5:1 in every palette, instead of the faint line colour). Keeps the 16px field text from ADR-153's foundation layer (no iPhone zoom). Does not change ADR-222/225 digits, ADR-153 font, ADR-209 result colours and ✓/✗ labels, ADR-210 to ADR-218 behaviour, ADR-223 calibration, the admin console (later in the brief) or the frozen sign-in landing.
- **One style:** text fields, selects, text areas and search in the learner app share one rule in `web/ui-foundation.css`: at least 44px tall (text areas 120px), 10px/12px padding, 1px border in `--muted`, 8px corners, the page background, a 2px focus ring in `--accent` 2px outside the field, a muted look when disabled, a red border (`--danger`) when invalid. The header search keeps its rounded shape and the room for its button. The rule skips checkboxes, radios and other non-text inputs, and does not reach the sign-in landing (`.account-landing-active`), the admin console (`#admin-app`, `.owner-console`) or the policy pages. The per-area copies of the old field look (NeuralVault editors, Library text area, review forms, NMC filters) now keep only their layout.
- **Error text under the field:** new `web/form-fields.js`, loaded by the navigation on every app page. A form with `data-field-errors` shows the browser's validation result as plain text under the field ("This can't be empty.", "Choose an option.", "Use at least 2 characters.") instead of the browser's bubble; the field gets `aria-invalid` and `aria-describedby` pointing to the text, focus moves to the first invalid field, and the text clears once the field is valid. Code can show its own message the same way: the two password forms on Account (recovery and add password) show "Passwords do not match." under Confirm password. Opted in: Account goals and both password forms, NeuralVault (note, correction, report and search forms), the first run, Library's concept search and NMC Topics filters. The sign-in landing's forms are not opted in.
- **Visible labels:** every learner field already had a visible label (the header search keeps its hidden label beside its button); the layout check now enforces it.
- **NeuralVault search:** the hint "Concept, alias, note, or your annotation" was cut off on desktop; it is now "Search concepts and notes". The label "Search NeuralVault" is unchanged. The header search's hint "Search concepts, questions…" was cut off on wide desktops too (the new audit found it); it is now "Search the library", as the search opens Library (its hidden label "Search all published content" is unchanged).
- **Checks:** `tests/form-fields.test.js` (new: messages, placement and linking, the shared rule and its exclusions, area rules keep only layout, which forms opt in and that the frozen ones do not, the shorter hint). The layout check adds an ADR-234 audit on every signed-in page and size (16px text, at least 44px tall, border width, style and colour, 8px corners, visible label, hint not cut off) and a NeuralVault error flow at phone and desktop (text areas at least 120px; empty note, one-letter search: message under the field, invalid, focused, cleared on edit).

## ADR-235 — One chart system, and the calibration chart on Home and Account (14 December 2026)
Owner's "data visualisation and Admin console" brief (v2, 14 December 2026), PR 1: the chart foundation and its first chart. Owner decision 1 taken as recommended (blue and orange for right and wrong in charts). Adds to ADR-223 (calibration) without changing its numbers, minimums or sentences: the chart sits above them and the sentences stay. Keeps ADR-209 (✓/✗ and the Study result colours stay as they are in Study), ADR-153 font, ADR-222/225 digits, ADR-229 palettes, ADR-230 heading order and ADR-231 icons.
- **Specs, not pictures:** `src/domain/metric-definitions.js` names every number a chart shows (label, what it counts, window, minimum, route, the words shown below the minimum); a test fails if a view asks for an id that is not there. `src/domain/chart-specs.js` turns route results into chart specs (form, title, one-sentence finding, rows with value and readout, axis, series, table rows). Specs use the route's numbers as given; nothing is recomputed in the browser. Shares that must add up use largest-remainder rounding.
- **Four forms only:** `web/charts.js` draws `dotRange` (value with a likely range), `stackedBar` (parts of a whole), `columns` (counts over days) and `funnel` (steps), as an SVG string plus an HTML table from the same rows. No dependency. The SVG is drawn at its box's measured width with `viewBox="0 0 width height"`, so text stays at 12px (axis) and 14px (labels) on a phone; height depends only on the row count, so redrawing at the real width moves nothing. Thin marks, 4px rounded data ends, 2px surface gaps between stacked parts, no number on every mark; the "Show numbers" disclosure holds the table. A chart with too little data draws nothing and shows its minimum sentence instead.
- **CSP:** no `style` attributes and no `fill="var(…)"`; marks take colour from classes in `web/ui-foundation.css`. The tooltip is placed with `element.style.setProperty`, which `style-src 'self'` allows.
- **Interaction:** `web/chart-interaction.js` (one layer for every chart). Each chart is one tab stop; arrow keys move between marks, Home and End jump to the ends, Escape closes; the readout ("70% right (likely 48–85%), Certain, 20 answers") goes into the tooltip and one polite live line as plain text. Hover shows it with a mouse, a tap shows it on touch. Rows are full-width hit strips at least 40px tall. A 14-day column chart on a 320px phone has 20px strips; they touch with no dead space and the numbers table is the equivalent control (WCAG 2.5.8 "equivalent" exception). Charts redraw on resize at most once a frame.
- **Colours:** new tokens in `web/navigation.css`: `--chart-right` `#2B6CB0` / `#5B9BE0` dark and `--chart-wrong` `#C2581F` / `#E07A3C` dark (both palettes), and a two-step single-hue pair per palette, `--chart-1`/`--chart-2` (sage `#244A3A`/`#6F9A7E`, dark `#DDE8DC`/`#7E9C86`; lavender `#493D82`/`#8F84C7`, dark `#D8CFF6`/`#8A7FB8`). Checked with the palette validator: right/wrong pass every categorical check (colour-blind separation ΔE 21.1 light, 22.5 dark; normal vision 27.6 and 26.5; at least 3:1 on the card), whereas the Study green and red are only ΔE 4.9 apart for colour-blind readers, which is why charts do not reuse them. `--chart-1`/`--chart-2` are for ordered steps only (lighter step at least 3.1:1). Unanswered is an outline in `--muted` (6.2–7.8:1), never a faint fill. Wrong segments also carry a hatch that shows in forced colours, where every mark switches to system colours and swatches keep their colour.
- **Calibration chart:** Home's Confidence card and Account's Learning record show a dot-and-range chart of share right at each confidence level (levels with fewer than 10 answers are not drawn, as before), above ADR-223's sentences. Below 50 answers nothing changes: Account shows the progress sentence and Home has no card.
- **Checks:** `tests/charts.test.js` (SVG snapshots for the four forms at five data sizes, 0, 1, just below the minimum, the minimum and ten times typical, at 320 and 720px, in `tests/fixtures/chart-snapshots.json`; refresh on purpose with `UPDATE_CHART_SNAPSHOTS=1`; geometry inside the box, hit targets, no style attributes, escaping, figure markup, token values and 3:1 contrast in all four palette blocks, CSS rules, metric ids, the 40-answer state). The layout check draws the chart on Home and Account at the six sizes (box width, 12px text, nothing past the plot, one tab stop), screenshots it in sage and lavender, light and dark, and runs a keyboard, tap and "Show numbers" audit at phone and laptop plus a 40-answer learner (CI only).
- **Not in this PR:** the brief's later charts (exam results, review forecast, Admin funnel and the Admin console layout) and owner decisions 2 to 7 and 9.

## ADR-236 — Learner charts: exam by section, reviews coming up, and the Home strip (14 December 2026)
Owner's "data visualisation and Admin console" brief (v2, 14 December 2026), PR 2. Owner decisions 2 and 4 taken as the brief recommends, pending the owner's word: D2 builds the read-only forecast route; D4 swaps "Saved attempts" on Home for "New to you". Uses ADR-235's chart system unchanged except as noted; keeps ADR-209 (Study's ✓/✗ colours), ADR-210/211 (Study answer screen), ADR-223 (calibration) and ADR-225 (Home snapshot is a full-width strip of three numbers).
- **Exam by section:** on a completed exam, above the "Where the marks went" table, one stacked bar per section in exam order: ✓ Right, ✗ Wrong, Unanswered (ADR-235 colours: blue, hatched orange, outline). The finding names the section with the most wrong answers (ties go to the earlier section). The chart has no "Show numbers" of its own because the table beside it shows the same counts and the score; the table's headers now read Right and Wrong to match the legend. No counts are printed inside segments: white text on the orange is 4.46:1, under 4.5:1.
- **Reviews coming up:** new read-only route `GET /study-api/revision/forecast?days=14` (Worker only, `src/server/study-d1-api.js`; pure count in `src/domain/review-forecast.js`). It counts this learner's own revision rows for published questions by India day (Asia/Kolkata, fixed +05:30; India has no daylight saving), today first; a review already due counts in today. `days` is 1–28 (default 14; anything else is `invalid_integer`), any other query parameter is `query_not_supported`. It writes nothing, changes no schedule (`schedulingAuthority: false`) and needs no migration. The chart is 14 columns, an empty day is a quiet baseline, there is no goal line, and only today's column carries its count (the others are in the tooltip and table). Study shows it always once the route has answered (with "No reviews are scheduled in the next 14 days." when there are none); Home shows it inside the learning snapshot only when some day has reviews. If the route fails, the panel is left out and the rest of the page works.
- **Columns renderer:** a row may set `direct: true` to print its value above the column; the plot gains 18px of headroom only when a row does. `chartFigure(spec, { numbers: false })` leaves out "Show numbers" where the page already shows a visible table.
- **Home strip (D4):** Due reviews, New to you (`unseenCount` from `/revision/due`), Reviewed questions; labels come from `src/domain/metric-definitions.js`. The line "Saved attempts show how much you have practised, not how well you know a topic." is gone. Saved attempts stay in Study's workspace and Account's Learning record ("Recorded attempts").
- **Checks:** `tests/review-forecast.test.js` (empty days, overdue in today, the 18:30 UTC day boundary, the 1–28 limit, and on the route: another learner sees none of these reviews); `tests/learner-charts.test.js` (3-section exam and 14-day forecast at five data sizes and 320/390/1440px: geometry, hit targets, today's count, placement, Home strip wording). Layout check: new `study-workspace` and `exam-result` pages at the six sizes with chart shape and screenshots, both palettes light and dark, and the contrast audit; Home's forecast at every size and none for a new learner. Exam, auth-recovery and UX-journey browser checks updated for the new chart and strip (CI only).
- **Not in this PR:** the Admin console shell and map, the Admin funnel, and owner decisions 3, 5 to 7 and 9.

## ADR-237 — Admin console shell: one view map, side menu, page header and lazy loading (14 December 2026)
Owner's "data visualisation and Admin console" brief (v2, 14 December 2026), PR 3. Merged by the agent once CI passes, on the owner's standing instruction for this brief (14 December 2026, 11:21 IST). Owner decision 9 (hidden views) taken as the brief recommends, pending the owner's word. Amends ADR-104 and ADR-154 for the Admin area only; learner navigation is unchanged.
- **One view map:** `src/domain/admin-view-registry.js` replaces the three lists that used to describe Admin (`web/admin-workspaces.js`, the Admin section in `src/domain/app-navigation.js`, and the panel lists in `web/admin-workspace-view.js`). Each view has an id, title, one-line purpose (≤120 characters), area, address, old addresses, panels and the modules it loads. Five areas keep their old ids so pins and saved preferences still work: Today (`overview`), Content (`content`), Learners (`learners`), Learning evidence (`research`), System (`operations`). Fourteen views are listed. Every old address (30 checked, including `content-import.html`, `review.html` and old hashes) opens the matching view; an unknown hash opens Overview.
- **Hidden views (decision 9):** Payments, Exam syllabus, Medical relationships and AI usage are left out of the menu until there is something to see: Payments once the records console reports a record, AI usage once the dashboard reports AI ledgers, Exam syllabus when a syllabus-drafts signal exists (none yet), Medical relationships never while no create route exists (ADR-180's known gap). "Show hidden views" in the menu foot shows them with a "Hidden" note; the choice is kept on the device only. Source watch is reached from Reviews and reports and marks it as current.
- **Side menu:** a 248px column at 1280px and wider; a 56px rail with a toggle from 900 to 1279px (the toggle opens the full menu over the page; Escape closes it); off below 900px, where the existing Tools sheet stays. The foot shows "Signed in as", the review gates and the hidden-views switch. New token `--z-admin-menu: 25`. No movement on open (no transition), so nothing needs a reduce-motion rule.
- **Page header:** the view title, its one-line purpose, "Updated <time>" from the dashboard, and one Refresh that reads the dashboard once. The "OWNER ONLY" badge and the eyebrow above the title are gone from the shell. The two-factor banner shows only on Overview and Admin security. Admin density tokens (14px text, 8px spacing, 40px rows) are set on the shell; the panels move onto them in PR 4.
- **Lazy loading:** `web/admin.html` loads only `web/admin-shell.js`, `web/navigation.js` and `web/mfa-gate.js`. The shell imports `web/admin.js` and `web/owner-console.js` with `import()`, and each view's own modules (operations, records, pair preflight, editors) through `web/admin-views.js` when that view opens. Admin-only code reached by static imports is 17.5 KB of the brief's 30 KB budget (measured by `tests/admin-shell-map.test.js`). The registry is also in the learner pages' bundle, because the shared navigation reads it.
- **Checks:** new `tests/admin-shell-map.test.js` (old-address table, five areas and 14 views, hidden-view rules, menu markup, page header, CSS block, no inline styles, load budget); navigation tests updated for the new names. Navigation browser check: Overview panels and header, the menu as column, rail and off, Feature gates from the menu, every view's panels, and the Overview phone page height as a baseline for PR 4. Layout check: Admin Overview at 390, 820, 1024 and 1440px in sage and in lavender with glass, light and dark (menu shape, no sideways scroll, one h1, no blocked inline style), contact sheet `sheet-admin.png`.
- **Not in this PR:** the content pipeline view is a placeholder until PR 4; the five NMC uploads stay where they are until PR 4 moves them to Import; panel eyebrows inside the panels, and the sign-in and two-factor screens before the console opens, keep their old look until PR 4; "Help assistant today" moves to System health in PR 5. `web/admin.js` and `web/owner-console.js` (about 75 KB) still load before Overview shows; splitting them is PR 4.

## ADR-238 — Admin pages: Today, the content pipeline board, compact stats, status tokens, sortable tables and Admin fields (14 December 2026)
Owner's "data visualisation and Admin console" brief (v2, 14 December 2026), PR 4. Merged by the agent once CI passes, on the owner's standing instruction for this brief (14 December 2026, 11:21 IST). Amends ADR-234 (form fields now include the Admin console) and ADR-237 (Overview becomes Today; the pipeline view is no longer a placeholder).
- **Today (Overview):** three parts only. "Needs you now" lists every waiting item as one link with its count: the dashboard's action items (`src/domain/admin-action-inbox.js`), concept batches staged and not accepted, and recalled questions checked and not released. With an empty fixture it says "Nothing needs you right now". While a source is still loading it says so, and a source that failed is named ("Could not check: …"); a failed source never shows as 0. "System health" is a strip of six links (database, Admin API, Cloudflare edge, R2 backups, email, error reports) with a status token each. "Platform snapshot" keeps four stats (learners, active learners, answers, questions with the content version). The old action inbox, overview and snapshot panels are gone from Overview; their tools stay in their own views.
- **Content pipeline:** `src/domain/admin-pipeline.js` (pure) builds three streams from routes that already exist, read-only: recalled questions (imported, waiting for your check, image needs replacing, checked and not released, released), concept batches (staged, accepted) and learner reports (open, closed). Each stage links to where the work is done. The stage with most items waiting is marked "Most waiting here" (the earlier stage wins a tie). The release queue lists at most 500 Admin-preview versions, so a full list shows "500+". The one server change is a count of `learner_content_issue_triage_events` in the owner dashboard (`closedLearnerReports`): one triage event closes a report (unique `report_id`). No migration.
- **Compact stats and wording:** stats show a missing value as "Not available" with a one-line reason, never a dash. Card eyebrows and capital-letter badges inside Admin panels are gone; headings and badges are in sentence case ("Content version 407", "Review permissions", "Feature gates", "Read only"). Typed confirmations (GRANT BETA and the rest) are unchanged.
- **Status tokens:** one token everywhere a status shows: a shape (circle OK, triangle Warning, square Critical, question mark Not checked) plus the word, so status never rests on colour alone; forced-colours mode keeps the shapes. A provider that is configured but not probed reads "Not checked".
- **Tables:** every simple table in the Admin console can be sorted by its column headers (buttons with `aria-sort`); numeric columns are right-aligned with tabular digits; the header row stays in view while the table scrolls inside its own box; the sort is kept in the address (`?sort=`), so a refresh or a shared link keeps it. Tables with merged cells, or marked `data-admin-sort="off"`, are left alone. Filters are not kept in the address: few Admin tables have filters, and those are tool forms.
- **Admin fields (ADR-234):** the shared field style now applies inside the Admin console; the layout check's field audit covers the Learner accounts view.
- **Load budget:** the new Today and table code loads with `web/owner-console.js`, not with the shell, so the shell's Admin-only static code stays inside the 30 KB budget.
- **Checks:** new `tests/admin-today-pipeline.test.js` (empty and full Today, still-checking and could-not-check states, health strip, status tokens, no dashes, pipeline streams, counts, bottlenecks, the 500+ cap, wording pins, the closed-reports query, table sorting); Admin console tests updated; the D1–Postgres parity check (`scripts/d1-learner-admin-parity-db-check.js`) checks the new D1-only count on its own, since the retired Supabase function will not change. Navigation browser check: Today's three parts, links, the health strip opening System health, and the phone Overview height at most half the ADR-237 baseline (3,914px at 390×844, so ≤1,957px). Layout check: the pipeline view at four sizes in both palettes, light and dark, and the Admin field audit; synthetic pipeline fixtures only.
- **Not in this PR:** the five NMC uploads move to Import, and `web/admin.js` / `web/owner-console.js` are split, in PR 6 (this PR was already large; the uploads move with the Jump to and clean-up work). The north-star line on Today needs PR 5's calibration route. The research-gate eyebrows in `web/admin.js` stay until PR 6.

## ADR-239 — Observed learning evidence, System health sections and the content-by-subject chart (14 December 2026)
Owner's "data visualisation and Admin console" brief (v2, 14 December 2026), PR 5. Merged by the agent once CI passes, on the owner's standing instruction for this brief (14 December 2026, 11:21 IST). Decision D3 (calibration across learners) taken as the brief recommends. Amends ADR-223 only in where its numbers are read (a pooled Admin view); the learner card, its rules and its wording are unchanged. Amends ADR-238 (Today gains one line).
- **Calibration across learners (D3):** new read-only route `GET /owner-api/learner-calibration` (`src/server/owner-d1-learners.js`, Admin only, no query string). It runs the ADR-223 calculation for each learner (`answerCalibration`: first attempts, answer keys `reviewed`/`verified` only, ready at 50 counted answers) and pools the ready learners (`pooledCalibration` in `src/domain/answer-calibration.js`). Admin accounts and erased accounts are left out. Below 3 contributing learners the route sends no level numbers at all, so nothing can be drawn as 0. It never sends per-learner rows or learner ids; it sends the largest learner's share of the counted answers so one heavy user is visible. The attempts SQL moved to `src/adapters/d1-calibration.js`, shared by the learner route and the Admin route, so both read the same rows. No migration; reads existing tables only.
- **Observed learning:** first "Confidence and results across learners" (the pooled dot-and-range chart, or "Not enough learners yet: N learners have 50 or more counted answers, and 3 are needed"), then three outcomes named "Not measured yet" with the reason (remembered later, right on a new question, score change per study hour), then the learner journey as a funnel chart (accounts → answered a question → studied on 2+ days → back 7+ days later) and weekly sign-ups as columns (missing weeks filled with 0, weeks start Monday in India time, this week last and labelled). Step 4's share is of the learners who started 7 or more days ago, and the chart says so. A share shows only when its step has 20 or more learners. The old funnel badges are replaced; email confirmed, active learners and two-factor stay as counts.
- **System health:** the page reads providers, open alerts, then a new panel with Backups, Free-tier use and Deploys. None of the three can be read by the server yet: the backup workflow needs a read-only GitHub token for Actions, free-tier use a read-only analytics token for the hosting account, and deploys need version details from the Worker's deploy settings (a deploy-config change that waits for the owner). Each says "Not connected" with what it needs, and shows rows only when the dashboard sends `{ status: 'connected', rows }` for it. The old "Backups and restore checks" block, which read the retired Supabase workflows, is removed from this page.
- **Today:** one line under the platform snapshot links to Observed learning: "Confidence and results: N learners, M answers" (or "not enough learners yet (N of 3)", or "not available"), then "Retention, transfer and score gain: not measured yet".
- **Content inventory:** "Questions by subject" stacked bars for the whole snapshot (published, and not yet published = waiting for review + staged), largest first, tones 1 and 2. A question counts once under each subject of its main concept (`subjectCounts` in `src/domain/content-coverage.js`); filters do not change the chart, and it says so.
- **Metrics:** eight new definitions in `src/domain/metric-definitions.js` (pooled share right with a minimum of 3 learners, four journey steps with a share minimum of 20, weekly sign-ups, published, not yet published). Nothing shows mastery, readiness, rank, percentile, streaks or time on app.
- **Checks:** `tests/admin-evidence.test.js` (pooling and its 3-learner floor, funnel denominators and the 20 rule, week filling, subject counts and chart, north star, System health "Not connected", Today's line, metrics); the route test in `tests/d1-learner-admin.test.js` (Admin and erased accounts left out, repeat attempts and disputed keys not counted, no ids in the reply, query strings refused); the learner journey test in `tests/admin-mfa-and-owner-records.test.js`. The layout check serves synthetic payloads (3 made-up learners) and checks Observed learning (three charts, three "Not measured yet", no sideways scroll) and System health (three sections, three "Not connected", panel order) in sage and lavender, light and dark, with screenshots at phone and desktop. The navigation check expects the new System health panel.
- **Undo:** one revert. No data or schema change; old links keep working.

## ADR-240 — Admin tools: Jump to, menu counts, typed confirmation, clean-up (14 December 2026)
Owner's "data visualisation and Admin console" brief (v2, 14 December 2026), PR 6. Merged by the agent once CI passes, on the owner's standing instruction for this brief (14 December 2026, 11:21 IST). Amends ADR-237 (menu and header gain Jump to; the derived `ADMIN_VIEWS` list goes) and ADR-238 (Overview and System health show open counts in the menu). Server checks are unchanged.
- **Jump to:** Ctrl+K or Command+K anywhere in the Admin workspace, the "Jump to" button at the top of the side menu, or the header button below 900px opens a dialog (`web/admin-jump.js`, loaded only when opened). It lists Admin views from the view map (every typed word must appear in the view's name, purpose or area; Payments only when it is shown) and, from three characters, learners by email through the existing read-only learner search. Arrows, Home, End and Enter work from the keyboard; Escape or a click outside closes it and puts focus back where it was. It keeps no history and writes nothing to storage. A learner opens on Learner accounts; from another Admin page the learner's ID travels once as `?learner=` and is removed from the address on arrival.
- **Menu counts:** Overview shows how many items "Needs you now" lists, and System health how many alerts are open. The count is part of the link's accessible name ("System health, 1 open") and is left out when it is 0 or cannot be read.
- **Typed confirmation:** suspend, restore, beta access and throttle forms ask the owner to type the learner's email (or the learner's ID when there is no email); a feature-gate change asks for the gate name. Matching ignores case and surrounding spaces. Until it matches, nothing is sent and the field shows "Type … exactly as shown to confirm. Nothing was changed." The page then sends the same fixed confirmation phrase the server already requires (`SUSPEND`, `SET FEATURE AUDIENCE` and so on, in `web/admin-confirm.js`), so the server check is unchanged. The reason field stays. After the change, the page shows "Recorded." with a link to the new audit log entry, the audit log reloads, and the linked row is marked and focused. A feature-gate change no longer reloads the whole page.
- **Click fix:** `web/admin.js` cancelled every click inside an element with `data-action`, and the learner action forms carry `data-action` (suspend, restore and so on), so their submit buttons did nothing. It now handles only its own four actions (`reload`, `mfa-setup`, `mfa-cancel`, `mfa-remove`). On Admin pages Ctrl+K opens only Jump to, not the header search as well.
- **Clean-up:** removed `ADMIN_VIEWS` (`web/admin-workspace-view.js`; the navigation check builds its list from the view map) and `src/domain/operational-recovery.js` with its test (nothing imported it since ADR-239 removed the old recovery block). `SECTIONS.admin` in `src/domain/app-navigation.js` stays, although the brief lists it for removal: it is built from the view map and still feeds the phone Tools sheet that decision D6 keeps. The records panels lose their unused eyebrow argument.
- **Not in this PR:** moving NMC uploads to the Import page, splitting `web/admin.js` and `web/owner-console.js`, and the research-gate labels. Each moves working screens and their tests between files; they are left for a later PR rather than mixed into this one.
- **Checks:** `tests/admin-tools-cleanup.test.js` (typed matching, phrases match the server's, check before the request, receipt link, Jump to matching and markup, no storage, menu counts, and a walk from `admin.html` and the other Admin pages that fails on any Admin module nothing imports). Console tests updated for the typed field. The navigation browser check opens Jump to with Ctrl+K, goes to System health and back, finds a synthetic learner by email, and confirms that a suspension is sent only after the email is typed (with the fixed phrase), then shows the audit link; it also checks the System health count and the dialog in sage and lavender, light and dark, with screenshots.
- **Undo:** one revert. No data or schema change; old links keep working.

## ADR-241 — NMC uploads move to the Import page (14 December 2026)
Follow-up (a) of the owner's "data visualisation and Admin console" brief (v2), left out of ADR-240. Merged by the agent once CI passes, on the owner's standing instruction for this brief (14 December 2026). Amends ADR-194, ADR-195 and ADR-197 (where their upload controls live) and ADR-237 (Import is the one place to bring content in).
- **What moves:** the three NMC foundation uploads that sat in Admin › Concept foundation: concept batch files (JSON, ADR-194), prerequisite links (CSV, ADR-195) and parent links (CSV, ADR-197). They now sit in an "NMC uploads" section on `content-import.html` (`web/admin-nmc-uploads.js`, shown by `web/admin-nmc-uploads-boot.js`). Same routes, same request bodies, same file types and the same result messages; the CSV parsers stay in `web/nmc-prerequisite-drafts.js` and are imported from there.
- **What stays:** reviewing and accepting a staged batch, the batch picker and the concept look-up stay in Concept foundation, which now links to the Import section. Recalled-question files and images stay in Questions (ADR-237 gave them their own view, and the image upload depends on that view's state: which images are missing). The NMC data files and how they are stored are unchanged; the separate NMC data privacy task is not touched.
- **Portability:** one reviewed coupling-baseline entry, `web/admin-nmc-uploads-boot.js` → `supabase`: it uses the existing sign-in adapter (`createSupabaseAuth`), exactly as `web/content-coverage-boot.js` does. No new service.
- **Who sees it:** the section is `hidden` until the server's `review-api/me` says Admin (the same read the header uses); every upload route still checks Admin on the server, unchanged.
- **Checks:** `tests/nmc-uploads-import.test.js` (markup, the three uploads reach the same stage functions with the same messages, a CSV without the columns is not sent, Concept foundation has no file inputs and links to Import, the section is shown only after the Admin read, both files in `scripts/public-surface.js`). The ADR-194 upload-control test imports from the new module. The navigation browser check finds the section with three uploads on Import in sage and lavender, light and dark (screenshots), checks Concept foundation has no file input, and sends a synthetic prerequisite CSV, checking the exact request.
- **Undo:** one revert. No data, route or schema change.

## ADR-242 — Split `admin.js` and `owner-console.js` with no change in behaviour (14 December 2026)
Follow-up (b) of the owner's "data visualisation and Admin console" brief (v2), left out of ADR-240. Merged by the agent once CI passes, on the owner's standing instruction for this brief (14 December 2026). Amends ADR-237 (the two console scripts it lazy-loads are now split into smaller modules).
- **`web/admin.js`** (34 KB → 15 KB) keeps loading, state, routing of its own screens and the event handlers. The research gate and alternate-pair review cards move to `web/admin-research-view.js` (14 KB), and the two-factor screens and the Admin security panel move to `web/admin-mfa-view.js` (6 KB). The moved functions now take the console `state` as an argument; their bodies are unchanged.
- **`web/owner-console.js`** (40 KB → 24 KB) keeps loading, state, the dashboard markup and the event handlers. Number, date and provider formatting move to `web/owner-console-format.js`; learner search results and the learner administration card move to `web/owner-learner-admin-view.js`; the content integrity and source-change reports move to `web/owner-content-checks-view.js`. These are moved unchanged; `owner-console.js` still exports the same names.
- **Checked line by line:** every line of the two old files is in one of the new files. The only differences are import and export lines, the five function signatures that gained `state`, and their call sites.
- **Loading:** all five modules are imported by `admin.js` or `owner-console.js`, which `admin-shell.js` already loads with `import()`. They are not in the static Admin closure, so the 30 KB static Admin JavaScript budget is unchanged. All five are listed in `scripts/public-surface.js`.
- **Portability:** the coupling baseline follows the moved text. `owner-console-format.js` names Cloudflare, Resend, Sentry and Supabase in the provider cards, and `admin-mfa-view.js` names the Supabase dashboard in its help line. `owner-console.js` drops Resend and Sentry. No new service.
- **Tests:** no test is removed or loosened. Tests that read the console source now read the console file together with the modules it imports. The two harnesses that run the console files provide the new modules. The Admin click-handler test now finds all four shell actions across `admin.js` and its modules, and pins that list.
- **Undo:** one revert. No data, route, schema or visible change.

## ADR-243 — Research-gate labels follow the Admin wording rule (14 December 2026)
Follow-up (c) of the owner's "data visualisation and Admin console" brief (v2), left out of ADR-240. Merged by the agent once CI passes, on the owner's standing instruction for this brief (14 December 2026). Completes ADR-238's wording pass for the research gate, which ADR-238 left until PR 6. ADR-238 removed eyebrows from Admin panels, put headings and badges in sentence case, and showed status as tokens with a shape and a word.
- **Status labels become tokens:** the eyebrow above each research-gate heading is now a status token after it, with the same words: "Action required · blocking" (critical), "Blocked by participation" (warning), "Action required · governance" (warning) and "Scheduler kernel ready · automation off" (OK). The unavailable state reads "Research readiness unavailable." with a "Not checked" token. The pair preflight's "Non-authoritative preflight" is a warning token after its heading.
- **Labels that only named the context are gone:** "Research gate" (twice), "M11C pair N" and "M11C human pair review". The headings and badges already say what the panel is.
- **Labels that named a block are now its heading:** "Feasibility evidence · descriptive only" is an `h3` and "Human review packet" an `h4`. On each question card, "Question A/B" is the `h3` and the version ID is a plain line under it.
- **Not in this PR:** the capital eyebrows on the two-factor screens shown before the console opens ("ADMIN CONSOLE · TWO-FACTOR", "ADMIN SECURITY · STEP 2 OF 2"). They are page headers, not research-gate labels.
- **Checks:** the tests that pinned the labels now pin the tokens and headings instead: `tests/admin-research-gate.test.js` (each level and word), `tests/beta-ui-architecture.test.js` (no `card-label` and no "M11C" label in the console sources), `tests/admin-pair-preflight.test.js` and `tests/admin-navigation-regressions.test.js` (unavailable state with a "Not checked" token). `scripts/browser-check.js` still finds "Feasibility evidence · descriptive only" and both "Human review packet" headings. The navigation check shows Observed learning in both palettes, light and dark.
- **Undo:** one revert. No data, route or schema change.

## ADR-244 — NMC foundation drafts move out of the repository to a private R2 bucket (14 December 2026)
Owner request (14 December 2026, 19:10 IST): the repository is public again, and the NMC foundation drafts in `data/` must stop being publicly readable; ADR-192 had kept them private only by keeping the repository private. Supersedes ADR-182 (the Worker bundled the drafts from the repository) and amends ADR-192 (proprietary foundation data now stays out of the repository whatever its visibility, and CI gains one always-on job and one workflow). ADR-240 went to #635; ADR-241 to ADR-243 are reserved for the data visualisation follow-ups (#638 is ADR-241).
- **What moved (99 files, 14 MB):** the nine draft layers in `data/` (`nmc-learning-foundation-drafts.json` objective registry, `nmc-admin-learner-preview.json`, `nmc-clinical-presentations.json`, `nmc-concept-confusions.json`, `nmc-concept-misconceptions.json`, `nmc-concept-prerequisites.json`, `nmc-concept-recall-prompts.json`, `nmc-concept-tags.json`, `nmc-objective-guideline-flags.json`) and their per-subject sources in `ops/nmc/{confusions,misconceptions,prerequisites,presentations,recall-prompts}/`. Kept, because they are not drafts: the NMC reference catalogue and overlay (the public NMC Topics page reads them), the competency source metadata and the non-subject deferral note.
- **Where:** the private R2 bucket `mlos-foundation-data` (created 14 December 2026 through the owner's Cloudflare connection; no public access), keyed by the path each file had in the repository. `ops/private-data/nmc-foundation-manifest.json` pins every file's size and SHA-256 (hashes only, no content) and names the seed commit `45cda235`, the last `main` commit that still held them. A local copy lives in the gitignored `private-data/` at the same relative paths; `npm run foundation-data:pull`, `:push` and `:verify` (`scripts/foundation-data.js`, Wrangler) move and check it.
- **Worker:** binding `FOUNDATION_DATA` in `wrangler.content.jsonc`. `cloudflare/foundation-data.js` reads an object, refuses it unless size and SHA-256 equal the pin, parses it and caches it per isolate; a failed load is not cached. Owner routes answer 503 `pinned_data_unavailable` when a file cannot load and `pinned_data_invalid` when a loaded file fails validation (as before). The Admin-only "watch out" block (ADR-189) now loads its two layers only after the Admin check, so a learner's wrong answer never touches R2; if they cannot load, the block is simply left out. Pins agree with the existing ones (`NMC_PREVIEW_PIN`, owner-api's registry pin), so production serves the same bytes as before.
- **Seeding and checks:** `.github/workflows/foundation-data-sync.yml` runs on same-repository pull requests that touch the pins or the code that reads the drafts, on pushes to `main` that change the pins, and by hand. `sync` uploads any pinned file R2 lacks from the seed commit (or fails if a pin is in neither: push it first), then reads every object back and hashes it; `data-tests` pulls the private copy and runs the whole suite with it, printing only counts and failing test names (logs are public). Because it runs on the pull request, the data is in R2 before the Worker that reads it deploys.
- **Guard:** `scripts/check-private-data.js` fails if a draft returns: a pinned path, anything under `private-data/` or the moved source folders, a file with a moved draft's name anywhere, a JSON file declaring one of the seven draft-layer contracts or the registry's `draftVersion`, or a file whose bytes hash to any pin. It runs in `npm run check` and in a new `private-data-guard` CI job on every event (docs-only pull requests skip `check`).
- **Tests:** tests and scripts that read the drafts now read `private-data/` and skip with a stated reason when it is absent. Public CI therefore passes 2,181 tests and skips 49; with the private copy all 2,230 pass (also in `data-tests`). `scripts/foundation-objective-browser-check.js` and `ops/nmc/report-completion-gaps.js` skip in public CI for the same reason; that browser check is not run anywhere else yet [gap].
- **Not removed:** the files stay in git history up to `45cda235`, in any fork or clone made before, and behind the pinned raw.githubusercontent.com / jsDelivr URLs used by the legacy Supabase owner-api (commit `54cb4eb`). Only rewriting history (and asking GitHub to purge cached views) removes them from the repository; it cannot reach forks or copies already made. Not done here (owner decision; force-push not authorised). About 550 NMC evidence files in `docs/evidence/` (36 MB, including AI draft task packets and batch drafts that the Worker and tests read) and `ops/nmc/{reviews,specs,receipts}` are still public; moving them is a separate decision.
- **Costs:** the registry and preview are parsed on the first Admin request per isolate instead of at Worker start-up (about the work the old `structuredClone` already did on that request); on the Workers Free plan's 10 ms CPU limit the first Admin NMC request after a cold start may be slow or refused once [unverified]. `CLOUDFLARE_API_TOKEN` (the deploy token) needs R2 read and write on the bucket for the workflow; a token limited to this bucket would be safer (owner). The bucket is not yet in the daily backup.
- **Undo:** revert the pull request (the Worker bundles the files again from the repository) or restore the files with `node scripts/foundation-data.js seed-from-git`.

## ADR-245 — Sentence-case labels on the Admin two-factor screens (14 December 2026)
Owner, 14 December 2026 (22:17 IST): "Fix it if safe", about the item ADR-243 left out. Merged by the agent once CI passes, on that go-ahead. Amends ADR-243 ("Not in this PR") and finishes ADR-238's sentence-case rule for Admin.
- **Change:** the two eyebrows still in capitals on the screens before the Admin console opens now match their sentence-case siblings ("Admin", "Admin security"). "ADMIN CONSOLE · TWO-FACTOR" becomes "Admin · two-factor sign-in", and "ADMIN SECURITY · STEP 2 OF 2" becomes "Admin security · step 2 of 2". Both stay directly above the page `h1`, as ADR-230 requires; nothing else changes.
- **Not changed:** learner page-header eyebrows keep their capitals (ADR-230, for example "LIBRARY"). The learner Account's two-factor "STEP 2 OF 2" (`web/two-factor-view.js`) is a learner screen and is left as it is.
- **Checks:** new `tests/admin-mfa-labels.test.js` pins the five Admin eyebrows and fails if any has two capitals in a row. `tests/typography-labels.test.js` still passes (count and placement).
- **Undo:** one revert.


## ADR-246 — Answer timing on resume, and review-found server fixes (15 December 2026)
Owner, 15 December 2026 (13:20 IST): "Fix the bugs if any", about a read-only code review by another agent. PR for the owner; merging needs the owner's go-ahead naming the pull request (`src/server`, `cloudflare/`).
- **Answer timing:** an attempt's `durationMs` is the time on that question. Resuming an open ordinary session (`startSession` in `src/adapters/d1-study.js`, and `StudyService.start` locally) now restarts the current question's timer; before, a learner who came back hours later had those hours written into the attempt event. Every answer route caps `durationMs` at one hour (`answerDurationMs` in `src/server/study-d1-api.js`; the visual route already did, the ordinary answer route did not). Attempts already stored are immutable: analysis treats durations at or near the cap, and any before this change, as possibly inflated.
- **Server hardening:** `scripts/serve.js` sends a typed 500 with the security headers and never writes headers twice (a second `writeHead` would reject the async handler and exit the process); `src/server/http-api.js` stops reading an oversized body and closes the connection, and uses `close` instead of the deprecated `aborted`; `cloudflare/edge-worker.js` gives its 503 page a CSP and tells a deploy-time origin misconfiguration (`X-MLOS-Edge-Reason: origin-config`, logged) apart from an unreachable origin.
- **Not changed:** `MLOS_ADMIN_MFA_STRICT` stays `"false"` until the owner confirms every Admin has enrolled (ADR-141). Lint, docs and config-duplication suggestions from the same review are not bugs and are left for a later decision.
- **Checks:** `tests/answer-duration.test.js`; resume tests in `tests/server-study.test.js` and `tests/d1-study.test.js`; edge reason/CSP in `tests/cloudflare-edge-proxy.test.js`.
- **Undo:** one revert.

## ADR-247 — First visit follows the device's light or dark setting (15 December 2026)
Owner, 15 December 2026 (14:56 IST): "Do 5 to 15 safely", item 9 of the 15 December UI audit. Needs the owner's go-ahead naming the pull request (JavaScript). Builds on ADR-108 (palette is independent of light/dark); light was the code default until now, not a recorded decision.
- **Change:** with no saved navigation preference, the theme is the device's `prefers-color-scheme`. `web/appearance-boot.js` applies it before first paint and `preferenceStore()` in `src/domain/app-navigation.js` starts from the same value (new `systemTheme()`), so the page never flips after loading. The store saves preferences on first load, so that first value is then remembered; the learner's own choice (the theme switch) always wins.
- **Not changed:** palette and surface style defaults; learners who already have a saved theme; the offline page (follows the device through `offline.css`).
- **Checks:** `tests/os-dark-default.test.js`; a new case in `tests/appearance-boot.test.js`. Browser checks run with a light device, so their screenshots are unchanged.
- **Undo:** one revert.

## ADR-248 — Smooth sections, a crossfading appearance switch, and steady question-image frames (15 December 2026)
Owner, 15 December 2026 (17:03 IST): "Implement u1,2,5 and rest save for future updates" (UI review round 4). Needs the owner's go-ahead naming the pull request (JavaScript and a browser-check change). The parked items are in `docs/designs/ui-backlog-round4.md`.
- **U1 collapsible sections:** `<details>` sections open and close over 200ms (`interpolate-size` + `::details-content`), only where the browser supports both and only without reduced motion; elsewhere they snap as before. Menus (`.mlos-account`, `.mlos-public-menu`), the phone filter sheet (`.cw-filter-disclosure`) and the frozen sign-in page are left out.
- **U2 appearance switch:** light/dark and palette changes from the header and account menu crossfade over 200ms with a view transition (`withViewTransition` in `web/navigation.js`), skipped with reduced motion or without browser support. The new appearance lands one frame after the click, so `scripts/public-home-browser-check.js` now waits for it.
- **U5 question images:** when the server sends an image's size, the `<img>` gets `width`/`height` so the browser reserves exactly that space; images without a size get a 4:3 frame with the image contained, so the question does not jump while it loads.
- **Checks:** `tests/ui-round4-motion-media.test.js`. All CI browser checks were run locally with Chrome: same results as `main` (known local font and avatar differences only).
- **Undo:** one revert.

## ADR-249 — Founding Reviewers check recalled questions blind inside Medretica (15 December 2026)
Owner, 15 December 2026 (18:52 IST): "Implement this" (the Founding Reviewer PR 1 brief, claude.ai Project doc `claude/founding-reviewer-pr1-brief.md`). Needs the owner's go-ahead naming the pull request; migration `0019_recalled_reviewers.sql` must be applied to production D1 before merging (owner go-ahead), or the release tray and release fail on the missing tables.
- **Who reviews:** ordinary signed-in accounts that the owner marks as reviewers in Admin → Questions (Founding Reviewers panel: account ID + name; turn on/off; mark registration verified). Not `content_reviewer_grants`, which only works for the single Admin account. Reviewers never get Admin access, never release, never edit questions and never see learner data or each other's answers.
- **Assignment:** one button assigns current Admin-preview recalled versions with no assignment yet: guideline-dependent ones (intake AI flag) to every active reviewer, the rest split evenly; due in 7 days by default (1–30). Overdue questions are shown, never released automatically.
- **Blind answering (`/web/reviewer.html`, study-api `/reviewer/*`):** first visit shows a one-page agreement (voluntary, unpaid, confidential, Medretica may use suggestions) with two consent switches (name on reviewed questions; certificate). Each question comes without its key; the server sends the key only after the answer and how-sure (1–3) are saved. On a mismatch the reviewer records "I was wrong", "The key is wrong" or "Unsure"; a source is required for the last two. Answers and verdicts are immutable; assigned reviewers may load the question's prompt images.
- **Owner approval:** the release tray shows each reviewer's result and a "Needs you" group (a flag, a disagreement, or a mismatch without a verdict). An unresolved "key is wrong" or "unsure" keeps the question out of "ready" and makes release refuse it (`review_flag_unresolved`) until the owner records "Keep key" with a note or edits the question (a new version, which drops the old assignments). Release stays owner-only (ADR-204).
- **Tables (append-only except the reviewer row):** `recalled_reviewers`, `recalled_reviewer_events`, `recalled_review_assignments`, `recalled_review_answers`, `recalled_review_verdicts`, `recalled_review_resolutions`.
- **Not in this change:** credit line on questions, monthly feedback card, certificate, contributors page, navigation link for reviewers (they use the page link), and the v7 future target (gold items, second-vendor AI check, labels V1–V4, sampling, reviewer two-factor).
- **Checks:** `tests/recalled-review.test.js`. Not checked in a browser here.
- **Undo:** one revert; the new tables can stay empty.

## ADR-250 — Reviewers get their own Admin view (15 December 2026)
Owner, 15 December 2026 (21:01 IST): "Add reviewer control in seperate navigation in admin section and move from question". Amends ADR-249. Needs the owner's go-ahead naming the pull request.
- New Admin view **Content › Reviewers** (`#admin-reviewers`, after Questions): reviewers table (status, agreement, registration, answered of assigned), Turn on/off, Mark verified, Add reviewer (account ID, name, optional registration number), Assign new questions (due 1–30 days), and the reviewer link `https://medretica.com/web/reviewer`. Code: `web/reviewers-admin.js`, mounted from `web/content-coverage-boot.js`; panel in `web/owner-console.js`; registry entry in `src/domain/admin-view-registry.js`.
- **Questions** keeps only what approval needs: each reviewer's result, "Needs you" and Keep key, plus a link to Reviewers. The add/turn-off/verify/assign controls are removed from it.
- No server or database change. Checks: `tests/reviewers-admin.test.js`; view counts updated in `tests/admin-shell-map.test.js`, `tests/app-navigation.test.js` and `scripts/navigation-browser-check.js` (14 → 15 listed views).

## ADR-251 — Founding Reviewer features: release needs a finished review (15 December 2026)
Owner, 15 December 2026 (23:31 IST): "Yes i approve and build all this" (design `reviewer-features-design-v2` in the claude.ai Project, including the release rule). Amends ADR-249, ADR-250 and the ADR-204 release rule. Needs the owner's go-ahead naming the pull request. No migration.
- **Release rule.** A recalled version is ready to release only when it is reviewed and not blocked. Reviewed = every assigned reviewer has answered and at least one agreed with confidence ("Fairly sure" or "Certain") or answered differently then said "I was wrong"; or the owner kept the key with a note (the owner's signed override, also allowed before any review). Blocked = a "key is wrong", "unsure" or a mismatch still waiting for its verdict, recorded after the owner's latest keep-key. Release refuses with `not_reviewed` or `review_flag_unresolved`. The release tray gains "Not reviewed yet" with Keep key.
- **Guessed matches.** A match saved with "Guessing" is state `guessed`: it goes to Needs you and does not count as a review.
- **Assigning.** Preview (`preview: true`) counts without writing. Non-guideline questions go to the active reviewer with the fewest open questions. A new version of a question goes to a reviewer who has not seen any version of it when there is one; otherwise it is marked a re-check (not blind). Guideline-dependent questions still go to every active reviewer.
- **Overdue** assignments are listed in Admin › Reviewers and put the question in Needs you. Nothing is released because a review is late.
- **Admin › Reviewers**: metric cards, review pipeline (not assigned, with reviewers, reviewed, needs you), a card per reviewer (answered of assigned, matched the key as counts, guessed, flagged, keys kept over their flag, overdue, last answered), add by email (exact match in the sign-in directory) or account ID in a dialog, Copy invite and Copy reminder texts for WhatsApp, assign preview, overdue list, a spot-check sample of about 1 in 10 agreements (at least one per reviewer, stable between loads), and the intake AI key check against reviewer outcomes.
- **Reviewer page** (`web/reviewer-view.js`, booted by `web/reviewer.js`): tabs To review, History, Agreement; progress; Study-style options with keys 1–9 and Enter; confidence chips; tap an image to enlarge; right and wrong with ✓/✗ and words; the three verdicts as large buttons; source suggestions from the reviewer's own earlier sources; "Report another problem" (goes into the existing content reports, ADR-200, for assigned questions only); History shows what the owner decided (waiting, key kept with note, edited, released). Reviewers see counts of their own work, not a match rate.
- **Safety.** A repeated Save returns the saved answer or verdict and never changes it. Question stems sent to reviewers carry the reviewer's invisible trace mark (ADR-143). The account menu shows "Review questions" when the reviewer page has seen a Founding Reviewer on this device. `/reviewer` redirects to `/web/reviewer`.
- Not in this ADR (need a migration, PR B): "Can't judge this", withdraw/reassign/extend, structured source, level change, away-until, time on question, explanation rating.
- Checks: `tests/reviewer-features.test.js`, `tests/reviewer-view.test.js`, `tests/reviewers-admin.test.js`, updated `tests/recalled-review.test.js`, release tests now keep the key before release; layout check pages `reviewer-answer` and `reviewer-verdict`.

## ADR-252 — Founding Reviewer features that need storage (16 December 2026)
Owner, 15 December 2026 (23:31 IST): "Yes i approve and build all this". Follows ADR-251 (stacked on its pull request). Migration `cloudflare/d1-content/0020_recalled_review_more.sql` must be applied to production D1, on the owner's go-ahead, **before** this pull request is merged; merging needs the owner's go-ahead naming it.
- Migration 0020: `recalled_reviewers.away_until`; append-only tables `recalled_review_assignment_events` (cant_judge, withdrawn, extended with due date), `recalled_review_views` (first time a question was shown), `recalled_review_verdict_sources` (work, edition, locator) and `recalled_review_explanation_ratings` (clear or unclear).
- **Can't judge this**: before answering, a reviewer may send a question back. It goes to Needs you (state `cant_judge`), does not count as a review, and the next Assign gives it to a reviewer who has not had that version.
- **Withdraw, extend, reassign** (owner, from the overdue list): only open, unanswered work on the current version. Reassign = withdraw + a new assignment to another active reviewer who has not had that version. Withdrawn work is left out of results; the extended date is the due date everywhere.
- **Source in parts**: book or guideline, edition or year, page or section; the joined text stays the verdict's source.
- **Explanation rating**: one tap after answering (also shown after a matched answer); a saved rating never changes. Unclear ratings show on the owner's result list and reviewer card.
- **Level** L1–L4 is set from the reviewer card (logged). **Away until** a date, set by the reviewer (or the owner): no new assignments until the day after.
- **Time on question**: seconds from first showing to the saved answer (server clock); the card shows the median and how many answers took under 15 seconds.
- Checks: `tests/reviewer-features-b.test.js`, additions in `tests/reviewer-view.test.js` and `tests/reviewers-admin.test.js`.

## ADR-253 — An unclear explanation needs a reason (16 December 2026)
Owner, 16 December 2026 (01:08 IST): "When reviewer looking at explanations there must be a way that the reviewer mentions whats wrong when un clear explanation". Amends ADR-252. Migration `0021_explanation_unclear_reason.sql` (two columns on `recalled_review_explanation_ratings`: `issues` JSON list, `note`) must be applied to production D1, on the owner's go-ahead, before the pull request is merged; merging needs the owner's go-ahead naming it.
- Tapping **Unclear** opens "What is wrong with the explanation?": five problems to tick (doesn't explain why the key is right; doesn't explain why the other options are wrong; wrong or out of date; confusing or too long; missing a value, image or reference) and a note. At least one tick or a note is required (`recalled_review_explanation_reason_required`). A "clear" rating carries no reason. A saved rating never changes.
- The owner sees the reason with that reviewer's result in Admin › Questions ("explanation unclear: …").
- Checks: added to `tests/reviewer-features-b.test.js` and `tests/reviewer-view.test.js`.

## ADR-254 — Withdraw open questions in bulk; questions by category (16 December 2026)
Owner, 16 December 2026 (01:20 IST): withdraw some of a reviewer's assigned questions that are not reviewed yet; after the AI intake, categorise questions by subject, then image-based and non-image, "or suggest what more to add". Amends ADR-251 and ADR-252. No migration. Same pull request as ADR-253; merging needs the owner's go-ahead naming it.
- **Bulk manage:** each reviewer card has "Manage open questions (N)": their unanswered questions on current versions, filtered by subject and image, with tick boxes and "Select all shown"; Withdraw, Give 3 more days, or Reassign to another active reviewer. Each question is changed on its own: answered ones and ones the new reviewer already had are refused and counted. Withdrawn questions leave the reviewer's list; the next Assign gives them to someone who has not had them. Routes: `GET /nmc-preview/recalled-reviewers/open?reviewer=`, `POST /nmc-preview/recalled-questions/assignments` (up to 200).
- **Categories** (Admin › Questions, "Questions by category"), from what the intake already stores: subject → with image / without image; each group shows in practice vs held out, guideline-dependent, AI key check, task type, exam and year, and review stage (not moved to Study, not assigned, with reviewers, needs you, reviewed, released). Route `GET /nmc-preview/recalled-questions/categories`.
- **Assign by category:** subject, with or without image, task type, guideline-dependent only; Preview shows the count for that category.
- Suggested but not built (need data the intake does not store): difficulty (from learner answers once released), source book or chapter, duplicate or near-duplicate questions.
- Checks: `tests/reviewer-categories.test.js`, additions in `tests/reviewers-admin.test.js`.

## ADR-255: Pending reviewer invites and a clearer Add a reviewer dialog (16 December 2026)
Owner, 16 December 2026 (15:38 IST): the five dialog fixes, and "do this also … Safely": a pending invite for someone with no Medretica account yet, linked automatically when they sign up. Amends ADR-251 (add by email). Migration `0022_recalled_reviewer_invites.sql`: apply on the owner's go-ahead before merging. The parked category extras (branch `park/recalled-categories-extras`) used this number there; they take a new one when picked up.
- **Dialog:** keeps what was typed through every redraw; the "no account" error names the email and the likely causes (spelling, a different sign-up email such as Google); editing the email clears the error; the name field says it is used in the invite message.
- **Pending invite** (`recalled_reviewer_invites`): offered only after the lookup found no account, as the owner's explicit second step ("Save as pending invite"); email only, stored lower-case, one open invite per email. "Copy sign-up message" gives a WhatsApp text with the email to sign up with. Admin › Reviewers lists "Waiting for sign-up" with copy and cancel.
- **Linking:** an invite becomes a reviewer only when an account holds exactly that email, the email is confirmed (so the person owns the mailbox) and the account is not suspended; never for the owner's own account; an existing reviewer row (for example one the owner turned off) is never turned back on. It happens on the person's first visit to the reviewer page (`/reviewer/me`, the only learner route that asks the sign-in directory, and only while an invite is open) or when the owner opens Admin › Reviewers. Until the email is confirmed the reviewer page says the invite is waiting. The reviewer row is recorded as added by the owner who invited, and the person still accepts the agreement.
- Invites are never deleted; an open invite closes once, as linked or cancelled (triggers). Adding someone directly closes their open invite as linked.
- Checks: `tests/reviewer-invites.test.js`.

## ADR-256: Assign questions to chosen reviewers, with an optional cap (16 December 2026)
Owner, 16 December 2026 (16:57 IST): choose reviewers when assigning, and merge after the checks pass. Amends ADR-251 and ADR-254 (assigning). No migration.
- **Assign to:** a tick box per active reviewer who is not on a break, all ticked by default (the old behaviour: balanced across everyone). Unticking sends this run only to the ticked reviewers; guideline-dependent questions go to every ticked reviewer.
- **At most N questions** (optional, 1–500) caps the run; the preview says how many are left for later.
- With chosen reviewers, a question never goes to a chosen reviewer who already saw an earlier version (and so its key). If none of them is left it is skipped and the preview says so. Without a choice the earlier rule stays (a re-check, marked "not blind", when nobody fresh is left).
- Each active reviewer's card has "Assign questions", which ticks only that reviewer and moves to the Assign section.
- A reviewer who is turned off, on a break or not a reviewer is refused (409); empty or malformed choices are refused (400).
- Fixed: check boxes in Admin › Reviewers were drawn full width on phones (a site-wide input rule); they are tick-sized now.
- Checks: `tests/reviewer-assign-to.test.js`.


## ADR-257 — Recalled-question staging integrity and exact-version release authority (R3 candidate, 27 December 2026)

Proposed implementation of the founder's R3 authorization; no merge, deployment, migration, import or learner publication authorized. This supersedes ADR-221's information-only release rule when separately approved and deployed; restores the exact-version ADR-220 clearance gate. Previous decisions remain historical.

- Recalled staging is insert-only. Existing catalogue IDs are protected. Exact normalized draft, source, eligibility and link agreement is a no-op preserving original metadata. Conflicts are rejected before writing when found on preflight. The existing ADR-162 batch assertion checks both ID namespaces before each strict insert and atomic link writes. Multi-question requests are not globally atomic. Receipts distinguish inserted, unchanged, reconciled, conflicts, absent, unknown and not attempted. A normalized document exceeding the existing 60,000-code-point SQL boundary refuses the request before any write.
- Promotion requires persisted eligibility and validated document/link agreement, one supported primary fit, existing image records and explanation. Never promotes fit:none. Recalled release independently requires exact-current version owner check, review and key resolution, supported draft relationship and exact-version explanation clearance; batch authority is pinned against stale races. Unknown/third-party explanation must be cleared by the owner on that version. Edits do not carry clearance, and keep-key does not imply rights or medical approval.
- Private image replacement remains an Admin-only workflow under ADR-206/207. Existing mutable asset paths cannot prove immutable exact-version media authority: image-backed recalled learner release is held (including unflagged images) until a separate versioned media authority is approved. Generic library publication/widening cannot claim reserved UPYQ identities or bypass the dedicated no-source recall release path; existing source-backed nonreserved library workflow remains separate.
- No schema change. Existing content, release history and reviews untouched. No automatic task binding, scoring, family merge, external rights approval or learner activation. Current deployment gate is HOLD; branch remains local.
