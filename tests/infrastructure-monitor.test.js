// ADR-168: the infrastructure monitor on Cloudflare. The recorder's parity with Postgres is checked
// by scripts/d1-infrastructure-parity-db-check.js; these tests run whole monitor rounds against
// fake provider responses: probes, alert e-mail, delivery evidence, backoff and the D1 budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentFixture, ADMIN } from './helpers/d1-content-fixture.js';
import { runMonitor, probes } from '../src/server/infrastructure-monitor.js';
import worker from '../cloudflare/content-worker.js';

const signin = { users: async (ids) => ids.filter((id) => id === ADMIN).map((id) => ({ id, email: 'owner@example.org' })) };
// runAt: when the fake backup run happened; tests with a fixed clock pass a time just before it.
function world({ edgeOk = true, resendStatus = 200, runAt = Date.now() - 86400000 } = {}) {
  const sent = [];
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (u.includes('__edge-health')) return edgeOk ? json({ ok: true, service: 'edge' }) : json({ ok: false }, 503);
    if (u.includes('/healthz')) return json({ status: 'ok' });
    if (u.includes('api.github.com')) return json({ workflow_runs: [{ status: 'completed', conclusion: 'success', created_at: new Date(runAt).toISOString() }] });
    if (u.includes('/auth/v1/health')) return json({ name: 'GoTrue' });
    if (u.endsWith('/usage')) return json({ emails: { daily: { used: 1, limit: 100 }, monthly: { used: 5, limit: 3000 } } });
    if (u.endsWith('/emails')) { sent.push(JSON.parse(init.body)); return resendStatus === 200 ? json({ id: `msg-${sent.length}` }) : json({ message: 'no' }, resendStatus); }
    throw new Error(`unexpected ${u}`);
  };
  return { fetchImpl, sent };
}
const env = { SUPABASE_URL: 'https://p.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'pk', RESEND_API_KEY: 're_test', MLOS_ALERT_FROM: 'alerts@example.org' };

test('two failing rounds open an alert and e-mail the owner once', async () => {
  const d1 = await contentFixture();
  const w = world({ edgeOk: false, runAt: Date.parse('2026-11-26T10:00:00.000Z') });
  let t = Date.parse('2026-11-27T10:00:00.000Z'); const clock = () => t;
  const r1 = await runMonitor({ env, db: d1, signin, fetchImpl: w.fetchImpl, clock });
  assert.deepEqual(r1.providers.map((p) => [p.provider, p.status]), [['cloudflare', 'degraded'], ['render', 'healthy'], ['r2', 'healthy'], ['supabase', 'healthy'], ['d1', 'healthy'], ['resend', 'healthy'], ['sentry', 'configured']]);
  assert.deepEqual(r1.deliveries, []);
  t += 15 * 60000;
  const r2 = await runMonitor({ env, db: d1, signin, fetchImpl: w.fetchImpl, clock });
  assert.equal(r2.deliveries.length, 1);
  assert.deepEqual([w.sent.length, w.sent[0].to, w.sent[0].subject], [1, ['owner@example.org'], '[Medical Learning OS] WARNING: cloudflare opened']);
  assert.equal(d1.raw.prepare("SELECT delivery_state FROM owner_infrastructure_notification_intents").get().delivery_state, 'sent');
  t += 15 * 60000;
  await runMonitor({ env, db: d1, signin, fetchImpl: w.fetchImpl, clock });
  assert.equal(w.sent.length, 1, 'an open alert does not repeat within 6 hours');
  const snap = d1.raw.prepare("SELECT status, metrics FROM owner_infrastructure_snapshots WHERE provider = 'd1'").get();
  assert.equal(snap.status, 'healthy');
});

test('failed e-mail is recorded and retried with backoff, then recovery is sent', async () => {
  const d1 = await contentFixture();
  const w = world({ edgeOk: false, resendStatus: 500, runAt: Date.parse('2026-11-26T10:00:00.000Z') });
  let t = Date.parse('2026-11-27T10:00:00.000Z'); const clock = () => t;
  for (let i = 0; i < 2; i += 1) { await runMonitor({ env, db: d1, signin, fetchImpl: w.fetchImpl, clock }); t += 15 * 60000; }
  assert.equal(d1.raw.prepare("SELECT count(*) n FROM owner_infrastructure_notification_delivery_events WHERE outcome = 'failed' AND error_code = 'resend_alert_http_500'").get().n, 1);
  const r = await runMonitor({ env, db: d1, signin, fetchImpl: w.fetchImpl, clock });
  assert.equal(r.deliveries.length, 1, 'retried after 15 minutes');
  t += 60000;
  const skipped = await runMonitor({ env, db: d1, signin, fetchImpl: w.fetchImpl, clock });
  assert.equal(skipped.deliveries[0].skipped, 'retry_backoff');
  const ok = world({ edgeOk: true, runAt: Date.parse('2026-11-26T10:00:00.000Z') });
  for (let i = 0; i < 2; i += 1) { t += 6 * 3600000; await runMonitor({ env, db: d1, signin, fetchImpl: ok.fetchImpl, clock }); }
  assert.ok(ok.sent.some((m) => m.subject.endsWith('cloudflare recovery')));
  assert.equal(d1.raw.prepare("SELECT state FROM owner_infrastructure_alerts WHERE provider = 'cloudflare'").get().state, 'resolved');
});

test('alerts without e-mail settings are recorded as not configured', async () => {
  const d1 = await contentFixture();
  const w = world({ edgeOk: false });
  let t = Date.now(); const clock = () => t;
  const bare = { SUPABASE_URL: env.SUPABASE_URL };
  await runMonitor({ env: bare, db: d1, signin, fetchImpl: w.fetchImpl, clock }); t += 900000;
  const r = await runMonitor({ env: bare, db: d1, signin, fetchImpl: w.fetchImpl, clock });
  assert.equal(r.deliveries[0].error, 'alert_delivery_not_configured');
  assert.equal(r.providers.find((p) => p.provider === 'resend').status, 'configured');
  assert.equal(w.sent.length, 0);
});

test('the D1 probe applies the size budget and the sign-in probe reports a broken lookup', async () => {
  const fakeDb = (size) => ({ prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ n: 1 }], meta: { size_after: size } }) }) }) });
  const run = (size, budget) => probes({ env: { MLOS_D1_BUDGET_BYTES: String(budget) }, db: fakeDb(size), signin, fetchImpl: world().fetchImpl }).d1();
  assert.deepEqual([(await run(100, 1000)).status, (await run(700, 1000)).metrics.capacityStage, (await run(900, 1000)).status, (await run(960, 1000)).status], ['healthy', 'review', 'degraded', 'unavailable']);
  assert.equal((await run(undefined, 1000)).metrics.capacityStage, 'unknown');
  const broken = await probes({ env, db: fakeDb(1), signin: { users: async () => { throw new Error('down'); } }, fetchImpl: world().fetchImpl }).supabase();
  assert.deepEqual([broken.status, broken.metrics.signinLookup, broken.metrics.authHealth], ['degraded', 'error', 'ok']);
});

test('the Worker exposes the scheduled monitor alongside fetch', () => {
  assert.equal(typeof worker.fetch, 'function');
  assert.equal(typeof worker.scheduled, 'function');
});
