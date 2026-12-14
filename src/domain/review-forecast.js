// ADR-236: how many of the learner's own reviews fall due on each of the next few days.
// Pure: no database, UI or provider code. The route passes the due times of the learner's own
// revision rows (published questions only) and the current time.
// Days are Asia/Kolkata calendar days, today first. A review that is already due (overdue or due
// earlier today) counts in today, because that is when the learner can do it.
// Asia/Kolkata has had no daylight saving since 1945, so a fixed +05:30 offset is exact.

export const FORECAST_CONTRACT = 'revision-forecast-v1';
export const FORECAST_TIME_ZONE = 'Asia/Kolkata';
export const FORECAST_DEFAULT_DAYS = 14;
export const FORECAST_MIN_DAYS = 1;
export const FORECAST_MAX_DAYS = 28;

const OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// The Asia/Kolkata calendar date (YYYY-MM-DD) of an instant.
export const kolkataDate = (ms) => new Date(ms + OFFSET_MS).toISOString().slice(0, 10);

// The instant an Asia/Kolkata calendar day starts.
const dayStart = (date) => Date.parse(date + 'T00:00:00.000Z') - OFFSET_MS;

export function reviewForecast(dueTimes, { now, days = FORECAST_DEFAULT_DAYS } = {}) {
  if (!Number.isInteger(days) || days < FORECAST_MIN_DAYS || days > FORECAST_MAX_DAYS) throw new RangeError('days must be a whole number from 1 to 28');
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(nowMs)) throw new RangeError('now must be a time');
  const today = kolkataDate(nowMs);
  const start = dayStart(today);
  const counts = new Array(days).fill(0);
  let overdue = 0;
  let later = 0;
  for (const value of Array.isArray(dueTimes) ? dueTimes : []) {
    const ms = value instanceof Date ? value.getTime() : Date.parse(value);
    if (!Number.isFinite(ms)) continue;
    if (ms <= nowMs) {
      counts[0] += 1;
      if (ms < start) overdue += 1;
      continue;
    }
    const index = Math.floor((ms - start) / DAY_MS);
    if (index < days) counts[index] += 1;
    else later += 1;
  }
  return {
    contractId: FORECAST_CONTRACT,
    timeZone: FORECAST_TIME_ZONE,
    generatedAt: new Date(nowMs).toISOString(),
    today,
    dayCount: days,
    total: counts.reduce((a, b) => a + b, 0),
    overdueInToday: overdue,
    laterThanWindow: later,
    days: counts.map((reviews, i) => ({ date: kolkataDate(start + i * DAY_MS), reviews })),
    schedulingAuthority: false
  };
}
