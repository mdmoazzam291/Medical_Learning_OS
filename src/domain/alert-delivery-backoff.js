// Retry spacing for owner infrastructure alert emails. Pure; no I/O.
// The monitor runs every 15 minutes. Without spacing, a failing alert was retried on every run
// (11,276 failed delivery events for 45 alerts by 2026-11-21, mostly "alert_delivery_not_configured").
// Delays double from 15 minutes up to a 24-hour ceiling, so a broken channel is still retried daily.
export const RETRY_BASE_MS = 15 * 60 * 1000;
export const RETRY_MAX_MS = 24 * 60 * 60 * 1000;

export function nextRetryDelayMs(failedAttempts) {
  const n = Math.max(0, Math.floor(Number(failedAttempts) || 0));
  if (n === 0) return 0;
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.min(n - 1, 20));
}

export function shouldAttemptDelivery({ failedAttempts = 0, lastFailedAt = null, now = Date.now() } = {}) {
  if (!failedAttempts || !lastFailedAt) return true;
  const last = new Date(lastFailedAt).getTime();
  if (!Number.isFinite(last)) return true;
  // 1 minute of slack so a run that starts a little early is not skipped for a whole cycle.
  return now - last + 60 * 1000 >= nextRetryDelayMs(failedAttempts);
}
