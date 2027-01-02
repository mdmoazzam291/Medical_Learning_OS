// Content Worker entry (step 20, ADR-159). NOT DEPLOYED: config in wrangler.content.jsonc (ADR-178);
// deployment follows docs/D1_CUTOVER_PLAN.md. The FSRS engine (ts-fsrs) loads lazily for study-api.
// Expected bindings: CONTENT_DB (D1), SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
// SUPABASE_SECRET_KEY (secret), MLOS_ALLOWED_ORIGINS, MLOS_ADMIN_MFA_STRICT, MLOS_WATERMARK_SALT
// (secret). Monitor (ADR-168): cron trigger "*/15 * * * *"; RESEND_API_KEY, MLOS_ALERT_FROM,
// SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT (secrets); MLOS_D1_BUDGET_BYTES,
// MLOS_CLOUDFLARE_EDGE_HEALTH_URL, MLOS_RENDER_HEALTH_URL (optional).
// Owner-console data (foundationData, nmcBatch, nmcPreview) comes from cloudflare/owner-data.js; the private
// NMC drafts come from the private R2 bucket FOUNDATION_DATA (ADR-244).
// Still to wire: the dashboard probes (deps.storageBuckets, edgeHealth, workflowHealth)
// and, for study-api (ADR-170), deps.signMedia (signed links for storage://mlos-media/ images;
// production has no media yet, so a missing signer only matters once images are published).
// Paths under /study-api/ and /retention-probe-api/ (ADR-175) go to the learner routes; everything else to the Admin routes.
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { handleStudyRequest, studyOriginSet } from '../src/server/study-d1-api.js';
import { handleRetentionProbeRequest } from '../src/server/retention-probe-d1-api.js';
import { ownerData } from './owner-data.js';
import { conceptWatchIndex } from '../src/domain/concept-watch.js';
import { FOUNDATION_FILES, privateJson } from './foundation-data.js';
// ADR-189/241: the Admin-only "watch out" layers are private AI drafts read from R2 on first Admin use.
let watchIndex;
const conceptWatchFor = (bucket) => async () => (watchIndex ??= conceptWatchIndex({
  misconceptions: await privateJson(bucket, FOUNDATION_FILES.misconceptions),
  confusions: await privateJson(bucket, FOUNDATION_FILES.confusions),
}));
import { jwksCache, supabaseIdentity } from '../src/adapters/content-worker-auth.js';
import { supabaseSigninDirectory } from '../src/adapters/signin-directory.js';
import { runMonitor } from '../src/server/infrastructure-monitor.js';
import { pruneFailedDeliveries } from '../src/adapters/d1-infrastructure.js';
import { handleHelpRequest } from '../src/server/help-d1-api.js';
import { workersAiGenerate } from '../src/adapters/workers-ai-help.js';
import helpFaq from '../data/help-faq.json' with { type: 'json' };

let fsrsLib;
let owner = null; // pinned owner-console data (private parts from R2, ADR-244), cached per isolate
let keyFor = null;
const signinFor = (env) => supabaseSigninDirectory({ supabaseUrl: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY });

export default {
  async fetch(request, env) {
    keyFor ??= jwksCache({ supabaseUrl: env.SUPABASE_URL });
    const identity = supabaseIdentity({ supabaseUrl: env.SUPABASE_URL, publishableKey: env.SUPABASE_PUBLISHABLE_KEY, secretKey: env.SUPABASE_SECRET_KEY });
    const segments = new URL(request.url).pathname.split('/');
    // Public help assistant (ADR-191): no sign-in, rate limited, Workers AI binding AI (optional).
    if (segments.includes('help-api')) {
      return handleHelpRequest(request, { db: env.CONTENT_DB, faq: helpFaq, allowedOrigins: studyOriginSet(env.MLOS_ALLOWED_ORIGINS),
        generate: workersAiGenerate(env.AI), salt: env.MLOS_WATERMARK_SALT, cache: globalThis.caches?.default ?? null });
    }
    if (segments.includes('retention-probe-api')) {
      return handleRetentionProbeRequest(request, { db: env.CONTENT_DB, identity, keyFor, supabaseUrl: env.SUPABASE_URL, allowedOrigins: studyOriginSet(env.MLOS_ALLOWED_ORIGINS) });
    }
    if (segments.includes('study-api')) {
      fsrsLib ??= (await import('./fsrs-lib.js')).fsrsLib;
      return handleStudyRequest(request, { db: env.CONTENT_DB, identity, keyFor, supabaseUrl: env.SUPABASE_URL,
        watermarkSalt: env.MLOS_WATERMARK_SALT, allowedOrigins: studyOriginSet(env.MLOS_ALLOWED_ORIGINS), fsrsLib, conceptWatch: conceptWatchFor(env.FOUNDATION_DATA), recalledMedia: env.RECALLED_MEDIA ?? null,
        signin: signinFor(env) }); // ADR-255: reviewer invites only (/reviewer/me)
    }
    owner ??= ownerData(env);
    return handleContentRequest(request, {
      ...owner,
      decisionOwner: env.MLOS_DECISION_OWNER_ID,
      db: env.CONTENT_DB,
      recalledMedia: env.RECALLED_MEDIA ?? null, // ADR-201 private image bucket
      identity,
      signin: signinFor(env),
      watermarkSalt: env.MLOS_WATERMARK_SALT,
      keyFor,
      supabaseUrl: env.SUPABASE_URL,
      strict: env.MLOS_ADMIN_MFA_STRICT,
      allowedOrigins: allowedOriginSet(env.MLOS_ALLOWED_ORIGINS),
    });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runMonitor({ env, db: env.CONTENT_DB, signin: signinFor(env) }).then((report) => {
      console.log(JSON.stringify({ event: 'infrastructure_monitor', providers: report.providers.map((p) => [p.provider, p.status]), deliveries: report.deliveries.length }));
    }, () => console.error(JSON.stringify({ event: 'infrastructure_monitor_failed' })))
      // ADR-158: 30-day retention of failed alert-delivery records, after the monitor run.
      .then(() => pruneFailedDeliveries(env.CONTENT_DB)).then((n) => { if (n) console.log(JSON.stringify({ event: 'alert_log_pruned', deleted: n })); },
        () => console.error(JSON.stringify({ event: 'alert_log_prune_failed' }))));
  },
};
