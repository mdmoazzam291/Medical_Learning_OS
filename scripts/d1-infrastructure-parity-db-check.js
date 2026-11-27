// Parity check (ADR-168): the infrastructure alert recorder on Postgres (the repo migrations;
// production bodies are identical in logic — the evaluator once comment lines are removed, the
// two wrappers apart from layout) against its D1 port, over the same sequence of probe results:
// open, escalation, quiet repeats, the 6-hour repeat, neutral "configured", recovery, a second
// alert, delivery failures and success, and invalid input. Times and new IDs are volatile.
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-infrastructure-parity-db-check.js
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { recordProvider, recordDelivery, failedDeliveries, InfrastructureError } from '../src/adapters/d1-infrastructure.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = new PGlite();
const migrations = new URL('../supabase/migrations/', import.meta.url);
const files = await readdir(migrations);
const text = async (suffix) => readFile(new URL(files.find((x) => x.endsWith(suffix)), migrations), 'utf8');
const v2 = await text('_owner_operations_v2.sql'); const v3 = await text('_owner_operations_v3.sql');
await pg.exec('create role anon; create role authenticated; create role service_role bypassrls;');
await pg.exec(v2.match(/create table if not exists public\.owner_infrastructure_snapshots[\s\S]*?\n\);/)[0]);
await pg.exec(v3.match(/create table if not exists public\.owner_infrastructure_alerts[\s\S]*?\n\);/)[0]);
for (const m of v3.matchAll(/create (?:unique )?index[^;]*owner_infrastructure_alerts[^;]*;/gi)) await pg.exec(m[0]);
await pg.exec(v2.match(/create or replace function public\.owner_infrastructure_snapshot_upsert_v1\([\s\S]*?\$function\$;/)[0]);
await pg.exec(await text('_infrastructure_alert_delivery.sql'));

const d1 = createD1();
const VOLATILE = /^(firstSeenAt|lastSeenAt|resolvedAt|observedAt|sentAt|recordedAt|eventId)$/;
const norm = (v) => JSON.parse(JSON.stringify(v, (k, x) => (VOLATILE.test(k) && x ? 'T' : x)));
let checks = 0; const alertIds = [];
const newId = () => alertIds.shift() ?? crypto.randomUUID();
async function provider(label, p, status, metrics = { probe: label }) {
  const observedAt = new Date().toISOString();
  let pgOut; let pgErr; let d1Out; let d1Err;
  try { pgOut = (await pg.query('select public.owner_monitor_record_provider_v1($1,$2,$3,$4,$5) r', [p, observedAt, status, 'parity', metrics])).rows[0].r; } catch (e) { pgErr = e.message; }
  if (pgOut?.alert && pgOut.evaluation.deliveryIntent?.notificationKind === 'opened') alertIds.push(pgOut.alert.id);
  try { d1Out = await recordProvider(d1, { provider: p, observedAt, status, source: 'parity', metrics, newId }); } catch (e) { if (!(e instanceof InfrastructureError)) throw e; d1Err = e.code; }
  assert.equal(d1Err, pgErr, `${label}: error`);
  if (!pgErr) assert.equal(JSON.stringify(norm(d1Out)), JSON.stringify(norm(pgOut)), `${label}: result`);
  checks += 1;
  return pgOut;
}
async function delivery(label, key, outcome, messageId = null, code = null) {
  let pgOut; let pgErr; let d1Out; let d1Err;
  try { pgOut = (await pg.query('select public.owner_monitor_record_notification_delivery_v1($1,$2,$3,$4) r', [key, outcome, messageId, code])).rows[0].r; } catch (e) { pgErr = e.message; }
  try { d1Out = await recordDelivery(d1, { idempotencyKey: key, outcome, providerMessageId: messageId, errorCode: code }); } catch (e) { if (!(e instanceof InfrastructureError)) throw e; d1Err = e.code; }
  assert.equal(d1Err, pgErr, `${label}: error`);
  if (!pgErr) assert.equal(JSON.stringify(norm(d1Out)), JSON.stringify(norm(pgOut)), `${label}: result`);
  checks += 1;
}
// Moves "last notification" back in time on both sides (the 6-hour repeat rule).
async function age(p, hours) {
  const t = new Date(Date.now() - hours * 3600000).toISOString();
  await pg.query('update public.owner_infrastructure_provider_state set last_notification_at=$2 where provider=$1', [p, t]);
  d1.raw.prepare('UPDATE owner_infrastructure_provider_state SET last_notification_at = ? WHERE provider = ?').run(t, p);
}

await provider('bad provider', 'X!', 'healthy');
await provider('bad status', 'edge', 'broken');
await provider('first healthy', 'edge', 'healthy');
await provider('first degraded (no alert yet)', 'edge', 'degraded', { httpStatus: 503, latencyMs: 812 });
const opened = await provider('second degraded opens a warning', 'edge', 'degraded', { httpStatus: 503, nested: { a: [1, 2.5, 'x'] } });
assert.equal(opened.deliveryIntent.notificationKind, 'opened');
await provider('configured is neutral', 'edge', 'configured');
await provider('unavailable escalates', 'edge', 'unavailable', { error: 'timeout' });
await provider('still unavailable: no repeat yet, pending intent returned', 'edge', 'unavailable');
const key = opened.deliveryIntent.idempotencyKey;
await delivery('bad outcome', key, 'lost');
await delivery('sent with error code', key, 'sent', 'm1', 'oops');
await delivery('unknown intent', 'infra:none:opened', 'failed');
await delivery('delivery failed', key, 'failed', null, '');
await delivery('delivery failed again', key, 'failed', null, 'resend_alert_http_500');
const fd = await failedDeliveries(d1, key);
const pgFd = (await pg.query("select count(*)::int n from public.owner_infrastructure_notification_delivery_events where idempotency_key=$1 and outcome='failed'", [key])).rows[0].n;
assert.equal(fd.failedAttempts, pgFd); checks += 1;
await delivery('delivery sent', key, 'sent', 'x'.repeat(250));
await delivery('sent again is idempotent', key, 'failed', null, 'late');
await age('edge', 7);
await provider('six hours later: repeat', 'edge', 'unavailable');
await provider('repeat within the same window is reused', 'edge', 'unavailable');
await provider('healthy once (still open)', 'edge', 'healthy');
await provider('degraded resets healthy streak', 'edge', 'degraded');
await provider('healthy 1', 'edge', 'healthy');
await provider('healthy 2 resolves', 'edge', 'healthy', { ok: true });
await provider('healthy 3', 'edge', 'healthy');
await provider('new provider degraded', 'mail', 'degraded');
await provider('new provider degraded opens', 'mail', 'degraded');
await provider('other provider unaffected', 'edge', 'healthy');

// Stored rows (volatile times and generated IDs left out).
const TABLES = {
  owner_infrastructure_provider_state: ['provider', 'last_status', 'consecutive_unhealthy', 'consecutive_healthy', 'current_alert_id', 'last_notification_severity', 'last_notification_kind'],
  owner_infrastructure_alerts: ['id', 'provider', 'state', 'severity', 'status', 'evidence'],
  owner_infrastructure_notification_intents: ['idempotency_key', 'alert_id', 'provider', 'notification_kind', 'severity', 'provider_status', 'delivery_state', 'attempt_count'],
  owner_infrastructure_notification_delivery_events: ['idempotency_key', 'outcome', 'provider_message_id', 'error_code'],
  owner_infrastructure_snapshots: ['provider', 'status', 'source', 'metrics'],
};
let rows = 0;
for (const [table, cols] of Object.entries(TABLES)) {
  const order = cols.map((c) => `${c}::text collate "C"`).join(', ');
  const pgRows = (await pg.query(`select ${cols.map((c) => `${c}::text as ${c}`).join(', ')} from public.${table} order by ${order}`)).rows.map((r) => ({ ...r }));
  const d1Rows = d1.raw.prepare(`SELECT ${cols.map((c) => `CAST(${c} AS TEXT) AS ${c}`).join(', ')} FROM ${table} ORDER BY ${cols.join(', ')}`).all().map((r) => ({ ...r }));
  assert.deepEqual(d1Rows, pgRows, `${table}: stored rows`);
  rows += pgRows.length;
}
const payloads = (await pg.query('select payload - \'observedAt\' p from public.owner_infrastructure_notification_intents order by idempotency_key collate "C"')).rows.map((r) => JSON.stringify(r.p));
const d1Payloads = d1.raw.prepare('SELECT payload FROM owner_infrastructure_notification_intents ORDER BY idempotency_key').all().map((r) => { const p = JSON.parse(r.payload); delete p.observedAt; return JSON.stringify(p); });
assert.deepEqual(d1Payloads, payloads, 'intent payloads');
// The sequence must have reached every branch, or the comparison proves little.
const kinds = d1.raw.prepare('SELECT notification_kind AS k, count(*) AS n FROM owner_infrastructure_notification_intents GROUP BY 1 ORDER BY 1').all().map((r) => `${r.k}:${r.n}`);
assert.deepEqual(kinds, ['escalation:1', 'opened:2', 'recovery:1', 'repeat:1'], 'every notification kind occurred');
assert.deepEqual(d1.raw.prepare('SELECT state, severity FROM owner_infrastructure_alerts ORDER BY provider').all().map((r) => `${r.state}/${r.severity}`), ['resolved/critical', 'open/warning']);
console.log(`D1 infrastructure parity passed: ${checks} calls and ${rows} stored rows across ${Object.keys(TABLES).length} tables equal Postgres (alert lifecycle, intents, deliveries).`);
