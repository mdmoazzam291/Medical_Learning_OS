// Infrastructure monitor on Cloudflare (ADR-168): runs from the content Worker's scheduled trigger
// every 15 minutes, as the Supabase pg_cron job ran supabase/functions/infrastructure-monitor.
// Same probes and alert e-mail flow, with three changes: secrets come from the Worker environment
// (not Postgres Vault); the "supabase" probe checks sign-in (auth health + a sign-in lookup),
// because after the move Supabase keeps sign-in only; a new "d1" probe applies the old
// database-size budget to the D1 database. No HTTP entry point, so no monitor key.
import { shouldAttemptDelivery } from '../domain/alert-delivery-backoff.js';
import { recordProvider, recordDelivery, failedDeliveries } from '../adapters/d1-infrastructure.js';

const GITHUB_REPO = 'mdmoazzam291/Medical_Learning_OS';
const WORKFLOWS = ['supabase-r2-backup.yml', 'r2-storage-audit.yml', 'supabase-r2-restore-drill.yml'];
const message = (error) => String(error?.message || 'probe_failed');

function fetcher(fetchImpl) {
  return async (url, init = {}, timeoutMs = 8000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { ...init, signal: controller.signal });
      let body = null; try { body = await response.json(); } catch { /* not JSON */ }
      return { response, body };
    } finally { clearTimeout(timer); }
  };
}

export function probes({ env, db, signin, fetchImpl = fetch, clock = () => Date.now() }) {
  const fetchJson = fetcher(fetchImpl);
  const at = () => new Date(clock()).toISOString();
  return {
    async cloudflare() {
      const observedAt = at(); const started = clock();
      try {
        const { response, body } = await fetchJson(env.MLOS_CLOUDFLARE_EDGE_HEALTH_URL ?? 'https://medical-learning-os-web.medicalos.workers.dev/__edge-health', {}, 6000);
        return { provider: 'cloudflare', status: response.ok && body?.ok === true ? 'healthy' : 'degraded', source: 'edge_health', observedAt,
          metrics: { httpStatus: response.status, latencyMs: clock() - started, service: body?.service ?? null, origin: body?.origin ?? null } };
      } catch (e) { return { provider: 'cloudflare', status: 'unavailable', source: 'edge_health', observedAt, metrics: { error: message(e) } }; }
    },
    async render() {
      const observedAt = at(); const started = clock();
      try {
        const { response, body } = await fetchJson(env.MLOS_RENDER_HEALTH_URL ?? 'https://medical-learning-os-preview.onrender.com/healthz', {}, 30000);
        return { provider: 'render', status: response.ok && body?.status === 'ok' ? 'healthy' : 'degraded', source: 'healthz', observedAt,
          metrics: { httpStatus: response.status, latencyMs: clock() - started, service: body?.service ?? null } };
      } catch (e) { return { provider: 'render', status: 'unavailable', source: 'healthz', observedAt, metrics: { error: message(e) } }; }
    },
    async r2() {
      const observedAt = at(); const runs = [];
      try {
        for (const workflow of WORKFLOWS) {
          const { response, body } = await fetchJson(`https://api.github.com/repos/${GITHUB_REPO}/actions/workflows/${encodeURIComponent(workflow)}/runs?branch=main&per_page=1`, { headers: { 'user-agent': 'medical-learning-os-infra-monitor' } }, 6000);
          const run = Array.isArray(body?.workflow_runs) ? body.workflow_runs[0] : null;
          runs.push({ workflow, httpStatus: response.status, status: run?.status ?? null, conclusion: run?.conclusion ?? null, createdAt: run?.created_at ?? null, updatedAt: run?.updated_at ?? null, htmlUrl: run?.html_url ?? null });
        }
        // Restore drills can consume an existing archive; their run time is not backup freshness.
        const failed = runs.some((run) => {
          const age = clock() - Date.parse(String(run.createdAt));
          const maxDays = run.workflow === 'supabase-r2-backup.yml' ? 8 : 35;
          return run.httpStatus !== 200 || run.status !== 'completed' || run.conclusion !== 'success' || !Number.isFinite(age) || age < 0 || age > maxDays * 86400000;
        });
        return { provider: 'r2', status: failed ? 'degraded' : 'healthy', source: 'github_workflow_runs', observedAt, metrics: { workflows: runs } };
      } catch (e) { return { provider: 'r2', status: 'unavailable', source: 'github_workflow_runs', observedAt, metrics: { workflows: runs, error: message(e) } }; }
    },
    // Sign-in only after the move: Auth health and one sign-in lookup (no learner data there).
    async supabase() {
      const observedAt = at(); const started = clock();
      try {
        const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
        const [health, lookup] = await Promise.all([
          fetchJson(`${base}/auth/v1/health`, { headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY ?? '' } }, 6000).then((r) => r.response.ok, () => false),
          signin.users([]).then(() => true, () => false),
        ]);
        return { provider: 'supabase', status: health && lookup ? 'healthy' : 'degraded', source: 'signin_runtime_probe', observedAt,
          metrics: { latencyMs: clock() - started, authHealth: health ? 'ok' : 'error', signinLookup: lookup ? 'ok' : 'error' } };
      } catch (e) { return { provider: 'supabase', status: 'unavailable', source: 'signin_runtime_probe', observedAt, metrics: { error: message(e) } }; }
    },
    // The database-size budget that the Supabase probe applied to Postgres, now applied to D1.
    async d1() {
      const observedAt = at(); const started = clock();
      try {
        const result = await db.prepare('SELECT count(*) AS n FROM catalog_meta').bind().all();
        const databaseBytes = result.meta?.size_after;
        // Conservative operating budget, not a discovered plan entitlement. Override on plan changes.
        const budget = Number(env.MLOS_D1_BUDGET_BYTES ?? '500000000');
        const known = Number.isSafeInteger(databaseBytes) && databaseBytes >= 0 && Number.isSafeInteger(budget) && budget > 0;
        const ratio = known ? databaseBytes / budget : null;
        const stage = ratio === null ? 'unknown' : ratio >= 0.95 ? 'critical' : ratio >= 0.85 ? 'urgent' : ratio >= 0.75 ? 'action' : ratio >= 0.6 ? 'review' : 'normal';
        return { provider: 'd1', status: stage === 'critical' ? 'unavailable' : stage === 'normal' ? 'healthy' : 'degraded', source: 'd1_runtime_probe', observedAt,
          metrics: { latencyMs: clock() - started, databaseQuery: 'ok', databaseBytes: known ? databaseBytes : null, databaseBudgetBytes: Number.isSafeInteger(budget) && budget > 0 ? budget : null,
            databaseBudgetSource: 'configured_operating_budget', capacityStage: stage, capacityRatio: ratio } };
      } catch (e) { return { provider: 'd1', status: 'unavailable', source: 'd1_runtime_probe', observedAt, metrics: { error: message(e) } }; }
    },
    async resend() {
      const observedAt = at(); const apiKey = env.RESEND_API_KEY;
      if (!apiKey) return { provider: 'resend', status: 'configured', source: 'credential_required', observedAt, metrics: { readTelemetryConnected: false, endpoint: 'GET /usage' } };
      try {
        const { response, body } = await fetchJson('https://api.resend.com/usage', { headers: { authorization: `Bearer ${apiKey}` } }, 7000);
        if (response.status === 401 || response.status === 403) return { provider: 'resend', status: 'configured', source: 'credential_permission_required', observedAt, metrics: { readTelemetryConnected: false, httpStatus: response.status, endpoint: 'GET /usage' } };
        if (!response.ok) return { provider: 'resend', status: 'unavailable', source: 'resend_usage_api', observedAt, metrics: { httpStatus: response.status } };
        const daily = body?.emails?.daily; const monthly = body?.emails?.monthly;
        const validQuota = (q) => q && Number.isSafeInteger(q.used) && q.used >= 0 && (q.limit === null || (Number.isSafeInteger(q.limit) && q.limit >= 0));
        if (!validQuota(daily) || !validQuota(monthly)) return { provider: 'resend', status: 'unavailable', source: 'resend_usage_api', observedAt, metrics: { readTelemetryConnected: true, httpStatus: response.status, error: 'usage_response_invalid' } };
        const dailyRatio = daily.limit === null ? null : daily.limit === 0 ? 1 : daily.used / daily.limit;
        const monthlyRatio = monthly.limit === null ? null : monthly.limit === 0 ? 1 : monthly.used / monthly.limit;
        const nearLimit = (dailyRatio !== null && dailyRatio >= 0.9) || (monthlyRatio !== null && monthlyRatio >= 0.9);
        return { provider: 'resend', status: nearLimit ? 'degraded' : 'healthy', source: 'resend_usage_api', observedAt,
          metrics: { readTelemetryConnected: true, dailyUsed: daily.used, dailyLimit: daily.limit, monthlyUsed: monthly.used, monthlyLimit: monthly.limit, dailyRatio, monthlyRatio, rateLimit: body?.rate_limit ?? null } };
      } catch (e) { return { provider: 'resend', status: 'unavailable', source: 'resend_usage_api', observedAt, metrics: { readTelemetryConnected: true, error: message(e) } }; }
    },
    async sentry() {
      const observedAt = at(); const { SENTRY_AUTH_TOKEN: token, SENTRY_ORG: org, SENTRY_PROJECT: project } = env;
      if (!token || !org || !project) return { provider: 'sentry', status: 'configured', source: 'credential_required', observedAt,
        metrics: { clientSdkConfigured: true, readTelemetryConnected: false, missing: [!token ? 'auth_token' : null, !org ? 'org' : null, !project ? 'project' : null].filter(Boolean) } };
      const base = (env.SENTRY_API_BASE_URL || 'https://sentry.io').replace(/\/$/, '');
      const headers = { authorization: `Bearer ${token}` };
      try {
        const [issues, stats] = await Promise.all([
          fetchJson(`${base}/api/0/organizations/${encodeURIComponent(org)}/issues/?project=${encodeURIComponent(project)}&query=is%3Aunresolved&statsPeriod=24h&limit=25`, { headers }, 8000),
          fetchJson(`${base}/api/0/projects/${encodeURIComponent(org)}/${encodeURIComponent(project)}/stats/?stat=received&resolution=1h`, { headers }, 8000)]);
        if (!issues.response.ok || !stats.response.ok) return { provider: 'sentry', status: 'unavailable', source: 'sentry_api', observedAt, metrics: { readTelemetryConnected: true, issuesHttpStatus: issues.response.status, statsHttpStatus: stats.response.status } };
        const list = Array.isArray(issues.body) ? issues.body : []; const points = Array.isArray(stats.body) ? stats.body : [];
        const eventCount24h = points.reduce((sum, p) => sum + Number(Array.isArray(p) ? p[1] : 0), 0);
        const noisy = list.length >= 5 || eventCount24h >= 20;
        return { provider: 'sentry', status: noisy ? 'degraded' : 'healthy', source: 'sentry_api', observedAt,
          metrics: { readTelemetryConnected: true, unresolvedSampleCount: list.length, unresolvedSampleCappedAt: 25, eventCount24h, thresholds: { unresolvedIssues: 5, events24h: 20 } } };
      } catch (e) { return { provider: 'sentry', status: 'unavailable', source: 'sentry_api', observedAt, metrics: { readTelemetryConnected: true, error: message(e) } }; }
    },
  };
}

// The owner's address: the Admin ID from D1, the e-mail from the sign-in directory.
async function alertRecipient(db, signin) {
  const owner = await db.prepare('SELECT admin_user_id FROM content_admin_account WHERE singleton = 1').bind().first();
  if (!owner?.admin_user_id) throw new Error('alert_owner_unavailable');
  let users; try { users = await signin.users([owner.admin_user_id]); } catch { throw new Error('alert_owner_email_unavailable'); }
  const email = users[0]?.email;
  if (typeof email !== 'string' || !email.includes('@')) throw new Error('alert_owner_email_unavailable');
  return email;
}
async function sendAlert({ env, db, signin, fetchJson }, intent) {
  const apiKey = env.RESEND_API_KEY; const from = env.MLOS_ALERT_FROM ?? '';
  if (!apiKey || !from) throw new Error('alert_delivery_not_configured');
  const to = await alertRecipient(db, signin);
  const provider = String(intent.provider || 'provider').slice(0, 40);
  const severity = intent.severity === 'critical' ? 'CRITICAL' : 'WARNING';
  const kind = String(intent.notificationKind || 'update').slice(0, 20);
  const status = String(intent.providerStatus || 'unknown').slice(0, 20);
  const text = ['Medical Learning OS infrastructure alert', `Provider: ${provider}`, `Event: ${kind}`, `Severity: ${severity.toLowerCase()}`, `Observed status: ${status}`,
    'This message contains operational health metadata only.'].join('\n');
  const { response, body } = await fetchJson('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'Idempotency-Key': intent.idempotencyKey },
    body: JSON.stringify({ from, to: [to], subject: `[Medical Learning OS] ${severity}: ${provider} ${kind}`, text }) }, 8000);
  if (!response.ok) throw new Error(`resend_alert_http_${response.status}`);
  return typeof body?.id === 'string' ? body.id : null;
}
const deliveryErrorCode = (error) => {
  const code = error instanceof Error ? error.message : String(error?.message ?? '');
  return /^(alert_delivery_not_configured|alert_owner_unavailable|alert_owner_email_unavailable|resend_alert_http_[45][0-9]{2})$/.test(code) ? code : 'delivery_failed';
};

export async function runMonitor({ env, db, signin, fetchImpl = fetch, clock = () => Date.now() }) {
  const p = probes({ env, db, signin, fetchImpl, clock });
  const results = await Promise.all([p.cloudflare(), p.render(), p.r2(), p.supabase(), p.d1(), p.resend(), p.sentry()]);
  const receipts = []; const intents = [];
  for (const r of results) {
    try {
      const data = await recordProvider(db, { ...r, now: new Date(clock()) });
      receipts.push(data);
      if (data?.deliveryIntent?.idempotencyKey) intents.push(data.deliveryIntent);
    } catch { receipts.push({ provider: r.provider, error: 'record_failed' }); }
  }
  const fetchJson = fetcher(fetchImpl); const deliveries = [];
  for (const intent of intents) {
    // Space out retries of a failing alert (15 min doubling to a 24 h ceiling) instead of every run.
    let history = null; try { history = await failedDeliveries(db, intent.idempotencyKey); } catch { /* fail open for alerts */ }
    if (history && !shouldAttemptDelivery({ ...history, now: clock() })) { deliveries.push({ idempotencyKey: intent.idempotencyKey, skipped: 'retry_backoff', failedAttempts: history.failedAttempts }); continue; }
    try {
      const providerMessageId = await sendAlert({ env, db, signin, fetchJson }, intent);
      try { deliveries.push(await recordDelivery(db, { idempotencyKey: intent.idempotencyKey, outcome: 'sent', providerMessageId, now: new Date(clock()) })); }
      catch { deliveries.push({ idempotencyKey: intent.idempotencyKey, error: 'delivery_evidence_record_failed' }); }
    } catch (error) {
      const code = deliveryErrorCode(error);
      let evidence; try { evidence = await recordDelivery(db, { idempotencyKey: intent.idempotencyKey, outcome: 'failed', errorCode: code, now: new Date(clock()) }); } catch { evidence = 'record_failed'; }
      deliveries.push({ idempotencyKey: intent.idempotencyKey, error: code, detail: code, evidence });
    }
  }
  return { contractId: 'owner-infrastructure-monitor-v2', observedAt: new Date(clock()).toISOString(), providers: results, receipts, deliveries };
}
