import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { nextRetryDelayMs, shouldAttemptDelivery, RETRY_MAX_MS } from '../src/domain/alert-delivery-backoff.js';

const min = 60 * 1000;
test('retry delay doubles from 15 minutes and is capped at 24 hours', () => {
  assert.equal(nextRetryDelayMs(0), 0);
  assert.equal(nextRetryDelayMs(1), 15 * min);
  assert.equal(nextRetryDelayMs(2), 30 * min);
  assert.equal(nextRetryDelayMs(4), 120 * min);
  assert.equal(nextRetryDelayMs(50), RETRY_MAX_MS);
  assert.equal(nextRetryDelayMs('bad'), 0);
});

test('first attempt always runs; later attempts wait for their window', () => {
  const now = Date.parse('2026-11-22T00:00:00Z');
  assert.equal(shouldAttemptDelivery({ now }), true);
  assert.equal(shouldAttemptDelivery({ failedAttempts: 3, lastFailedAt: new Date(now - 20 * min).toISOString(), now }), false);
  assert.equal(shouldAttemptDelivery({ failedAttempts: 3, lastFailedAt: new Date(now - 59 * min).toISOString(), now }), true);
  assert.equal(shouldAttemptDelivery({ failedAttempts: 400, lastFailedAt: new Date(now - 23 * 60 * min).toISOString(), now }), false);
  assert.equal(shouldAttemptDelivery({ failedAttempts: 400, lastFailedAt: new Date(now - 24 * 60 * min).toISOString(), now }), true);
  assert.equal(shouldAttemptDelivery({ failedAttempts: 2, lastFailedAt: 'not a date', now }), true);
});

test('monitor applies the backoff before sending and records skipped retries without a delivery event', async () => {
  const monitor = await readFile(new URL('../supabase/functions/infrastructure-monitor/index.ts', import.meta.url), 'utf8');
  assert.match(monitor, /shouldAttemptDelivery\(/);
  assert.ok(monitor.indexOf('shouldAttemptDelivery(') < monitor.indexOf('sendAlertNotification(admin, intent)'));
  assert.match(monitor, /owner_infrastructure_notification_delivery_events/);
  assert.match(monitor, /retry_backoff/);
});
