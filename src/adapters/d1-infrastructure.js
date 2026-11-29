// Infrastructure alert recording on D1 (ADR-168): ports of owner_infrastructure_snapshot_upsert_v1,
// owner_infrastructure_alert_evaluate_v1 (via owner_monitor_record_provider_v1) and
// owner_monitor_record_notification_delivery_v1. Same state machine: two unhealthy probes open an
// alert, two healthy probes resolve it, "configured" is neutral, a warning that turns critical
// escalates, an open alert repeats at most every 6 hours, and each notification has a stable
// external idempotency key. Postgres serialised a provider with row locks; here each call reads,
// plans and commits one batch guarded by assertions, and is re-planned once if it lost a race.
import { parsePgJson, pgJsonbText } from '../domain/pg-jsonb.js';
import { pgJsonTimestamp } from './d1-content-admin.js';

export class InfrastructureError extends Error { constructor(code) { super(code); this.code = code; } }
const fail = (code) => { throw new InfrastructureError(code); };
class Retry extends Error {}
const asRpc = (value) => JSON.parse(pgJsonbText(value));
const stamp = (stored) => (stored == null ? null : pgJsonTimestamp(new Date(stored)));
const iso = (d) => d.toISOString();
const st = (db, sql, ...params) => db.prepare(sql).bind(...params);
const first = (db, sql, ...params) => db.prepare(sql).bind(...params).first();
const assertion = (db, code, condition, ...params) => st(db, `INSERT INTO mlos_batch_assertions (code, ok) SELECT ?, CASE WHEN ${condition} THEN 1 ELSE 0 END`, code, ...params);
const STATUSES = ['healthy', 'degraded', 'unavailable', 'configured'];
const left = (s, n) => [...s].slice(0, n).join('');
// Metrics arrive as JavaScript values; stored as Postgres would store the jsonb.
const jsonb = (v) => pgJsonbText(parsePgJson(JSON.stringify(v ?? {})));

async function commit(db, statements) {
  try { await db.batch(statements); } catch (error) {
    const m = String(error?.message ?? error);
    if (m.includes('batch_assertion_failed') || m.includes('UNIQUE constraint failed')) throw new Retry(m);
    throw error;
  }
}
async function serialised(code, attempt) {
  for (let i = 0; i < 2; i += 1) { try { return await attempt(); } catch (e) { if (!(e instanceof Retry)) throw e; } }
  fail(code);
}

function checkProvider(provider, status) {
  if (typeof provider !== 'string' || !/^[a-z0-9_-]{2,40}$/.test(provider)) fail('infra_provider_invalid');
  if (!STATUSES.includes(status)) fail('infra_status_invalid');
}

// owner_monitor_record_provider_v1: snapshot upsert, then alert evaluation, in one commit.
export async function recordProvider(db, { provider, observedAt, status, source, metrics, now = new Date(), newId = () => crypto.randomUUID() }) {
  return serialised('infra_record_conflict_retry', async () => {
    checkProvider(provider, status);
    const at = iso(now);
    const evidence = jsonb(metrics);
    const snapshot = st(db, `INSERT INTO owner_infrastructure_snapshots (provider, observed_at, status, source, metrics, refreshed_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (provider) DO UPDATE SET observed_at = excluded.observed_at, status = excluded.status, source = excluded.source, metrics = excluded.metrics, refreshed_at = excluded.refreshed_at`,
    provider, iso(new Date(observedAt)), status, left(String(source), 120), evidence, at);

    const stored = await first(db, 'SELECT * FROM owner_infrastructure_provider_state WHERE provider = ?', provider);
    const state = stored ? { ...stored } : { provider, last_status: status, consecutive_unhealthy: 0, consecutive_healthy: 0, current_alert_id: null, last_notification_at: null, last_notification_severity: null, last_notification_kind: null, updated_at: at };
    let open = await first(db, "SELECT * FROM owner_infrastructure_alerts WHERE provider = ? AND state = 'open'", provider);
    open = open ? { ...open } : null;
    const statements = [
      assertion(db, 'provider_state_unchanged', stored ? '(SELECT updated_at FROM owner_infrastructure_provider_state WHERE provider = ?) = ?' : 'NOT EXISTS (SELECT 1 FROM owner_infrastructure_provider_state WHERE provider = ? AND ? IS NULL)', provider, stored ? stored.updated_at : null),
      assertion(db, 'open_alert_unchanged', "(SELECT id FROM owner_infrastructure_alerts WHERE provider = ? AND state = 'open') IS ?", provider, open ? open.id : null),
      snapshot,
    ];
    const unhealthy = status === 'degraded' || status === 'unavailable';
    const observedSeverity = status === 'unavailable' ? 'critical' : 'warning';
    let kind = null; let alertWrite = null;

    if (status === 'configured') {
      state.last_status = status; state.updated_at = at;
    } else if (unhealthy) {
      state.consecutive_unhealthy += 1; state.consecutive_healthy = 0;
      if (state.consecutive_unhealthy >= 2) {
        if (!open) {
          open = { id: newId(), provider, state: 'open', severity: observedSeverity, status, evidence, first_seen_at: at, last_seen_at: at, resolved_at: null };
          alertWrite = st(db, 'INSERT INTO owner_infrastructure_alerts (id, provider, state, severity, status, evidence, first_seen_at, last_seen_at, resolved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)',
            open.id, provider, 'open', open.severity, status, evidence, at, at);
          kind = 'opened';
        } else {
          const effective = open.severity === 'critical' || observedSeverity === 'critical' ? 'critical' : 'warning';
          if (open.severity === 'warning' && observedSeverity === 'critical') kind = 'escalation';
          else if (state.last_notification_at == null || Date.parse(state.last_notification_at) <= now.getTime() - 6 * 3600000) kind = 'repeat';
          Object.assign(open, { severity: effective, status, evidence, last_seen_at: at });
          alertWrite = st(db, 'UPDATE owner_infrastructure_alerts SET severity = ?, status = ?, evidence = ?, last_seen_at = ? WHERE id = ?', effective, status, evidence, at, open.id);
        }
        state.current_alert_id = open.id;
      }
      state.last_status = status; state.updated_at = at;
    } else {
      state.consecutive_healthy += 1; state.consecutive_unhealthy = 0;
      if (open && state.consecutive_healthy >= 2) {
        Object.assign(open, { state: 'resolved', status: 'healthy', evidence, last_seen_at: at, resolved_at: at });
        alertWrite = st(db, "UPDATE owner_infrastructure_alerts SET state = 'resolved', status = 'healthy', evidence = ?, last_seen_at = ?, resolved_at = ? WHERE id = ?", evidence, at, at, open.id);
        kind = 'recovery'; state.current_alert_id = null;
      }
      state.last_status = status; state.updated_at = at;
    }
    if (alertWrite) statements.push(alertWrite);

    let intent = null;
    if (kind && open) {
      const key = kind === 'opened' ? `infra:${open.id}:opened` : kind === 'escalation' ? `infra:${open.id}:critical` : kind === 'recovery' ? `infra:${open.id}:recovery`
        : `infra:${open.id}:repeat:${Math.floor(now.getTime() / 1000 / 21600)}`;
      const existing = await first(db, 'SELECT * FROM owner_infrastructure_notification_intents WHERE idempotency_key = ?', key);
      if (existing) intent = existing;
      else {
        const payload = jsonb({ contractId: 'owner-infrastructure-notification-intent-v1', provider, notificationKind: kind, severity: open.severity, status, observedAt: pgJsonTimestamp(now) });
        intent = { idempotency_key: key, alert_id: open.id, provider, notification_kind: kind, severity: open.severity, provider_status: status, payload, delivery_state: 'pending', attempt_count: 0, created_at: at };
        statements.push(st(db, `INSERT INTO owner_infrastructure_notification_intents (idempotency_key, alert_id, provider, notification_kind, severity, provider_status, payload, delivery_state, attempt_count, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)`, key, open.id, provider, kind, open.severity, status, payload, at));
        Object.assign(state, { last_notification_at: at, last_notification_severity: open.severity, last_notification_kind: kind, updated_at: at });
      }
    }
    statements.push(st(db, `INSERT INTO owner_infrastructure_provider_state (provider, last_status, consecutive_unhealthy, consecutive_healthy, current_alert_id, last_notification_at, last_notification_severity, last_notification_kind, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (provider) DO UPDATE SET last_status = excluded.last_status, consecutive_unhealthy = excluded.consecutive_unhealthy,
      consecutive_healthy = excluded.consecutive_healthy, current_alert_id = excluded.current_alert_id, last_notification_at = excluded.last_notification_at,
      last_notification_severity = excluded.last_notification_severity, last_notification_kind = excluded.last_notification_kind, updated_at = excluded.updated_at`,
    provider, state.last_status, state.consecutive_unhealthy, state.consecutive_healthy, state.current_alert_id, state.last_notification_at, state.last_notification_severity, state.last_notification_kind, state.updated_at));
    // A failed or pending delivery stays retryable with the same key; no new notification.
    if (!intent) intent = await first(db, "SELECT * FROM owner_infrastructure_notification_intents WHERE provider = ? AND delivery_state IN ('pending', 'failed') ORDER BY created_at DESC LIMIT 1", provider);
    await commit(db, statements);

    const evaluation = asRpc({ contractId: 'owner-infrastructure-alert-evaluation-v2', provider, status, unhealthy,
      consecutiveUnhealthy: state.consecutive_unhealthy, consecutiveHealthy: state.consecutive_healthy,
      alert: open ? { id: open.id, state: open.state, severity: open.severity, status: open.status, firstSeenAt: stamp(open.first_seen_at), lastSeenAt: stamp(open.last_seen_at), resolvedAt: stamp(open.resolved_at) } : null,
      deliveryIntent: intent ? { idempotencyKey: intent.idempotency_key, alertId: intent.alert_id, provider: intent.provider, notificationKind: intent.notification_kind, severity: intent.severity,
        providerStatus: intent.provider_status, payload: JSON.parse(intent.payload), deliveryState: intent.delivery_state } : null });
    return asRpc({ provider, status, alert: evaluation.alert, deliveryIntent: evaluation.deliveryIntent, evaluation });
  });
}

// owner_monitor_record_notification_delivery_v1
export async function recordDelivery(db, { idempotencyKey, outcome, providerMessageId = null, errorCode = null, now = new Date(), newId = () => crypto.randomUUID() }) {
  return serialised('infra_delivery_conflict_retry', async () => {
    if (!['sent', 'failed'].includes(outcome)) fail('infra_notification_outcome_invalid');
    if (outcome === 'sent' && errorCode != null) fail('infra_notification_sent_error_invalid');
    const intent = await first(db, 'SELECT * FROM owner_infrastructure_notification_intents WHERE idempotency_key = ?', idempotencyKey);
    if (!intent) fail('infra_notification_intent_not_found');
    if (intent.delivery_state === 'sent') {
      return asRpc({ contractId: 'owner-infrastructure-notification-delivery-receipt-v1', idempotencyKey, idempotent: true, deliveryState: 'sent', sentAt: stamp(intent.sent_at) });
    }
    const id = newId(); const at = iso(now);
    const message = left(providerMessageId ?? '', 200) || null;
    const code = outcome === 'failed' ? left(errorCode || 'delivery_failed', 120) : null;
    await commit(db, [
      assertion(db, 'intent_unchanged', '(SELECT attempt_count FROM owner_infrastructure_notification_intents WHERE idempotency_key = ?) = ?', idempotencyKey, intent.attempt_count),
      st(db, 'INSERT INTO owner_infrastructure_notification_delivery_events (id, idempotency_key, outcome, provider_message_id, error_code, recorded_at) VALUES (?, ?, ?, ?, ?, ?)', id, idempotencyKey, outcome, message, code, at),
      st(db, 'UPDATE owner_infrastructure_notification_intents SET delivery_state = ?, attempt_count = attempt_count + 1, last_attempt_at = ?, sent_at = CASE WHEN ? = \'sent\' THEN ? ELSE sent_at END WHERE idempotency_key = ?',
        outcome, at, outcome, at, idempotencyKey)]);
    return asRpc({ contractId: 'owner-infrastructure-notification-delivery-receipt-v1', eventId: id, idempotencyKey, idempotent: false, deliveryState: outcome, attemptCount: intent.attempt_count + 1, recordedAt: stamp(at) });
  });
}

// The monitor's backoff read: number of failed attempts and the latest failure time for a key.
export async function failedDeliveries(db, idempotencyKey) {
  const r = await first(db, "SELECT count(*) AS n, max(recorded_at) AS last FROM owner_infrastructure_notification_delivery_events WHERE idempotency_key = ? AND outcome = 'failed'", idempotencyKey);
  return { failedAttempts: r.n, lastFailedAt: stamp(r.last) };
}

// ADR-158: delete failed delivery records older than 30 days, a bounded batch per cron run (D1 CPU limit).
// The database trigger independently refuses anything newer or any 'sent' row.
export async function pruneFailedDeliveries(db, { now = new Date(), keepDays = 30, limit = 500 } = {}) {
  const cutoff = new Date(now.getTime() - Math.max(30, keepDays) * 86400000).toISOString();
  const r = await db.prepare("DELETE FROM owner_infrastructure_notification_delivery_events WHERE id IN (SELECT id FROM owner_infrastructure_notification_delivery_events WHERE outcome = 'failed' AND recorded_at < ? ORDER BY recorded_at LIMIT ?)")
    .bind(cutoff, limit).run();
  return r.meta?.changes ?? 0;
}
