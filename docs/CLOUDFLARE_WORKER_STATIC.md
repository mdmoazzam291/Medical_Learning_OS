# Cloudflare Worker static learner delivery

## Status

Preferred zero-cost Cloudflare delivery path for Medical Learning OS.

Important: the existing Git-connected Cloudflare Worker named `medical-learning-os` is the Supabase heartbeat Worker. It must remain rooted at `ops/cloudflare-heartbeat` and keep its cron trigger. Do not repurpose it for learner static delivery.

The learner frontend uses a separate Worker application named `medical-learning-os-web`. Cloudflare Workers Static Assets can serve matching static requests without invoking Worker code, while the Worker script remains available only for genuinely dynamic fallback routes.

## Architecture

```text
heartbeat worker
medical-learning-os.<account>.workers.dev
  root: ops/cloudflare-heartbeat
  cron: 17 0,8,16 * * *
  purpose: Supabase keep-alive only

learner web worker
medical-learning-os-web.<account>.workers.dev
  |
  +-- matching static asset --> Cloudflare Static Assets
  |                              (does not invoke Worker code)
  |
  +-- unmatched/dynamic path --> cloudflare/edge-worker.js
                                  |
                                  v
                    medical-learning-os-preview.onrender.com
```

Supabase Auth, PostgreSQL, Edge Functions, learner evidence, publication authority and R2 backup authority are unchanged.

## Repository contract

`npm run build:pages` produces the reviewed `dist-pages` bundle from the explicit public allowlist.

Root `wrangler.jsonc` must keep:

- `name: medical-learning-os-web`, distinct from the heartbeat Worker;
- `assets.directory: ./dist-pages`;
- `assets.run_worker_first: false`, so matching static requests bypass Worker execution;
- the existing Render origin as a temporary fallback for non-static dynamic routes.

`ops/cloudflare-heartbeat/wrangler.jsonc` remains the separate heartbeat configuration with:

- `name: medical-learning-os`;
- `main: worker.js`;
- cron `17 0,8,16 * * *`.

Regression tests fail if these two Worker names collide.

## Cloudflare dashboard setup

Leave the existing `medical-learning-os` heartbeat application unchanged.

Create a second Workers application connected to `mdmoazzam291/Medical_Learning_OS` with:

- application/Worker name: `medical-learning-os-web`
- production branch: `main`
- root directory: repository root / blank
- build command: `npm run build:pages`
- deploy command: `npx wrangler deploy`

Do not reuse the heartbeat root directory `/ops/cloudflare-heartbeat` for the learner web application.

No Supabase service-role key, database password, R2 secret, Resend credential or other private runtime secret is required for the static bundle.

## Release gate

### Confirm production deployment without Cloudflare sign-in — 2026-10-21

Use the existing Cloudflare GitHub checks for the **exact runtime merge commit**. In the repository, open that commit's Checks and select `Workers Builds: medical-learning-os-web`. Require `completed` / `success`, the matching commit SHA, and a production build receipt containing a Version ID. Treat a missing or running check as pending; provider results can arrive after Foundation finishes. Keep the heartbeat's `Workers Builds: medical-learning-os` receipt separate. A later documentation commit with `[skip ci]` can have no checks; compare its runtime files with the checked merge rather than claiming that documentation SHA was deployed.

This route confirmed production runtime merge `a0943495b2cd9e8855c3f1aa4ac5c771062cba75` without another Cloudflare sign-in: website build `4246d646-4619-4a8f-92b9-2e4293b7217f` succeeded at `2026-10-21T16:16:30Z`, version `675c93dd-5c13-4738-ac4b-2338b15c9c81`; heartbeat build `ad63aa1b-1714-4af4-90aa-530c5e1488c2` also succeeded. See the [exact commit checks](https://github.com/mdmoazzam291/Medical_Learning_OS/commit/a0943495b2cd9e8855c3f1aa4ac5c771062cba75/checks) and [Foundation run](https://github.com/mdmoazzam291/Medical_Learning_OS/actions/runs/39630231480).

This confirms the provider's deployment result. It does not replace live route/asset/authentication acceptance. Public readback previously returned403 and dashboard login returned403; those access failures are unresolved. Do not retry blocked authentication, weaken security rules or alter the production deployment merely to inspect a receipt. The existing Foundation static preview artifact below remains available for local interface inspection without Cloudflare login.

### Branch-preview investigation checkpoint — 2026-10-03

Release PR #192 merged at `c14d0dd8a10e0e5c5640c1b6f5316712a550b39d`. Both production Worker Builds checks passed. The PR head `056643d98f3d3dec7f6a48e79bcba8941d5767c6` passed Foundation checks/browser verification but failed `Workers Builds: medical-learning-os-web`, build ID `e2cd7fa2-7f55-4948-aba3-d9e6b5e753d7`. The GitHub check provides no error text or annotations. Repository static build passes; this does not establish the private Cloudflare failure cause.

The dashboard required sign-in and reported a verification error after one reload; no dashboard settings were changed. Resume by inspecting that exact failed build's first error and the learner Worker's Settings → Builds configuration. Compare root, build command, non-production command, Wrangler version and build-token permissions with the passing production run. Keep the heartbeat root/cron isolated.

The current repository has the existing Version URL model (`preview_urls: true`). Cloudflare now also supports a separate Worker Previews model. Its [branch documentation](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/) states that switching models is irreversible. Do not switch models, widen API CORS to arbitrary preview origins, disable checks or change production deployment commands as a guessed fix. Repair the observed error, rerun a branch build, and verify its check/preview URL without promoting that branch to production. Authenticated preview acceptance requires its own deliberately allowed origin.

### Development without Cloudflare dashboard login — 2026-10-04

The user authorized continuing without Cloudflare sign-in. Keep the production Worker and heartbeat integration; use GitHub Foundation checks and browser verification for branch acceptance while the provider-specific preview investigation remains open.

The Foundation `check` job preserves the allowlisted `dist-pages` output as the `learner-static-preview` artifact for one day after successful build/unit checks (best effort: a full artifact quota skips it without failing `check`). Download it from the workflow run's Artifacts section, extract it into a dedicated directory and serve that directory locally, for example:

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory ./learner-static-preview
```

Open `http://127.0.0.1:8080/`. This is a local static inspection bundle, not a hosted Cloudflare branch URL or an authenticated-production acceptance result. It contains only the existing public-surface files, with no private server/operations source or provider credentials. The dynamic MCP fallback is unavailable there. Python's basic static server does not apply Cloudflare `_headers` or `_redirects`; use the CI/browser checks for header-aware verification. A green `check` job alone is insufficient: the separate `browser` job must also pass.

The browser job runs confidence-capture checks against a freshly built bundle with its security headers on phone, tablet and desktop. External API responses are synthetic test fixtures; no real learner evidence is created. The `responsive-preview` artifact (confidence and other UX screenshots) is uploaded only when a browser check fails, kept for three days.

GitHub reinspection at `28ab19d1c10bf0c1aecdb65335f6e66c21fd85ba` confirmed both production Workers and Foundation jobs succeeded. The docs-only PR #194 head still failed the learner branch build (`8505568f-15ef-4c6a-be8f-00beccec86b5`), with zero annotations and no error text. This isolates the remaining investigation to the non-production provider path without claiming its root cause.

Before treating the learner Worker URL as canonical:

1. Existing heartbeat Worker remains deployed and its cron configuration is unchanged.
2. `medical-learning-os-web` builds `dist-pages` successfully from repository root.
3. Root, account, Study/QBank, Exam, NeuralVault and retention static routes load from the learner Worker URL.
4. Static requests do not depend on Render availability.
5. Google/email auth callbacks are allow-listed for the learner Worker origin and preserve the same Supabase learner UUID.
6. Study API authenticated reads/writes continue to reach Supabase directly.
7. `/mcp`, `/mcp-readonly` and `/.well-known/oauth-protected-resource` continue to work through the dynamic fallback until separately migrated.
8. Existing Render remains rollback/fallback until the above checks pass.

### Approved Worker Preview configuration — 2026-10-16

The owner supplied logs confirming successful static compilation followed by two separate failures: `wrangler preview` required a `previews` block, then the attempted `wrangler versions upload` alternative failed the Worker-name identity check in this branch environment. A branch Settings screenshot also confirmed its command remained independent of the previously edited Previews Base. Retrying uses the current saved build settings, as documented by Cloudflare; do not assume it retains the original settings.

The owner explicitly approved adding only `previews.vars.ORIGIN_BASE_URL` to `wrangler.jsonc`. The reserved address `https://preview-backend-disabled.invalid` intentionally keeps the edge's Preview fallback away from the existing Render origin. Top-level production fields, Worker identity, static assets, heartbeat and Cashfree config remain unchanged. Mocked regression coverage checks that a Preview fallback request targets only this address and returns 503 on fetch failure. This is a static-interface Preview with an unavailable dynamic gateway; it is not a fully functional or isolated authenticated staging environment. Existing browser-side service connections are not changed by this config.

After this feature-branch change is pushed, the owner must set the **branch's Preview command** back to `npx wrangler preview`, save it, then retry that branch's build. The current dashboard command was changed to `npx wrangler versions upload` during investigation and is not controlled by this repository. Preserve Production's `npx wrangler deploy`. Verify the new build's executed command and result; do not rename the production Worker or bypass its CI identity check. A green static build does not establish live Cashfree readiness or authenticated Preview acceptance.

References: [Worker Previews setup](https://developers.cloudflare.com/workers/previews/get-started/), [Preview configuration](https://developers.cloudflare.com/workers/previews/configuration/), [Build settings](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).
