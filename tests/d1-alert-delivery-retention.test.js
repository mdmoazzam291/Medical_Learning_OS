// ADR-158 on D1: failed alert-delivery records older than 30 days are pruned; newer ones and 'sent' rows stay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1-sqlite.js';
import { pruneFailedDeliveries } from '../src/adapters/d1-infrastructure.js';

const day = 86400000;
function seed(d1) {
  d1.raw.exec("PRAGMA foreign_keys = OFF");
  const ins = d1.raw.prepare('INSERT INTO owner_infrastructure_notification_delivery_events (id, idempotency_key, outcome, provider_message_id, error_code, recorded_at) VALUES (?, ?, ?, NULL, ?, ?)');
  const at = (daysAgo) => new Date(Date.now() - daysAgo * day).toISOString();
  ins.run('old-failed', 'k', 'failed', 'delivery_failed', at(40));
  ins.run('old-sent', 'k', 'sent', null, at(40));
  ins.run('new-failed', 'k', 'failed', 'delivery_failed', at(5));
}
const ids = (d1) => d1.raw.prepare('SELECT id FROM owner_infrastructure_notification_delivery_events ORDER BY id').all().map((r) => r.id);

test('prune removes only failed records older than 30 days', async () => {
  const d1 = createD1(); seed(d1);
  assert.equal(await pruneFailedDeliveries(d1), 1);
  assert.deepEqual(ids(d1), ['new-failed', 'old-sent']);
  assert.equal(await pruneFailedDeliveries(d1), 0);
});

test('the trigger still refuses deleting sent or recent records and every update', () => {
  const d1 = createD1(); seed(d1);
  for (const id of ['old-sent', 'new-failed']) {
    assert.throws(() => d1.raw.prepare('DELETE FROM owner_infrastructure_notification_delivery_events WHERE id = ?').run(id), /owner_infrastructure_delivery_event_immutable/);
  }
  assert.throws(() => d1.raw.prepare("UPDATE owner_infrastructure_notification_delivery_events SET error_code = 'x' WHERE id = 'old-failed'").run(), /owner_infrastructure_delivery_event_immutable/);
});

test('the cron runs the prune after the monitor', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../cloudflare/content-worker.js', import.meta.url), 'utf8');
  assert.match(src, /\.then\(\(\) => pruneFailedDeliveries\(env\.CONTENT_DB\)\)/);
});
