// ADR-236: reviews coming up. The pure count (src/domain/review-forecast.js) and the read-only
// route GET /revision/forecast (src/server/study-d1-api.js): empty days, overdue reviews counted in
// today, the Asia/Kolkata day boundary, the 1–28 limit and that a learner sees only their own reviews.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewForecast, kolkataDate, FORECAST_CONTRACT } from '../src/domain/review-forecast.js';
import { setup, clock } from './helpers/study-route-fixture.js';

const NOW = new Date('2026-12-14T06:00:00.000Z'); // 11:30 IST on 14 Dec

test('forecast: one entry per India day, today first, empty days kept as zero', () => {
  const f = reviewForecast([], { now: NOW });
  assert.equal(f.contractId, FORECAST_CONTRACT);
  assert.equal(f.dayCount, 14);
  assert.equal(f.days.length, 14);
  assert.equal(f.days[0].date, '2026-12-14');
  assert.equal(f.days[13].date, '2026-12-27');
  assert.ok(f.days.every((d) => d.reviews === 0));
  assert.equal(f.total, 0);
  assert.equal(f.schedulingAuthority, false);
});

test('forecast: overdue reviews count in today, later ones fall outside the window', () => {
  const dues = ['2026-12-10T00:00:00Z', '2026-12-14T01:00:00Z', '2026-12-14T20:00:00Z', '2026-12-16T03:00:00Z', '2027-01-30T00:00:00Z', 'not a date'];
  const f = reviewForecast(dues, { now: NOW });
  assert.deepEqual(f.days.slice(0, 4).map((d) => d.reviews), [2, 1, 1, 0]);
  assert.equal(f.overdueInToday, 1, 'only the one due before today began');
  assert.equal(f.total, 4);
  assert.equal(f.laterThanWindow, 1);
});

test('forecast: the day turns at midnight India time (18:30 UTC)', () => {
  assert.equal(kolkataDate(Date.parse('2026-12-14T18:29:59Z')), '2026-12-14');
  assert.equal(kolkataDate(Date.parse('2026-12-14T18:30:00Z')), '2026-12-15');
  const due = ['2026-12-14T18:45:00Z'];
  assert.deepEqual(reviewForecast(due, { now: new Date('2026-12-14T18:29:59Z') }).days.slice(0, 2).map((d) => d.reviews), [0, 1]);
  assert.deepEqual(reviewForecast(due, { now: new Date('2026-12-14T18:30:00Z') }).days.slice(0, 2).map((d) => d.reviews), [1, 0]);
});

test('forecast: days is limited to 1–28', () => {
  assert.equal(reviewForecast([], { now: NOW, days: 1 }).days.length, 1);
  assert.equal(reviewForecast([], { now: NOW, days: 28 }).days.length, 28);
  for (const days of [0, 29, 1.5, -1, Number.NaN]) assert.throws(() => reviewForecast([], { now: NOW, days }), RangeError);
});

test('route: GET /revision/forecast counts this learner\'s own reviews by India day', async () => {
  const saved = clock.at;
  try {
    const { call, deps } = await setup();
    clock.at = new Date('2026-11-27T10:00:00.000Z');
    const sid = (await call('POST', '/sessions', {})).body.sessionId;
    assert.equal((await call('POST', `/sessions/${sid}/answer`, { requestId: 'f1', position: 0, optionId: 'same-id' })).status, 200);
    // Right answer at 10:00:42 UTC on 27 Nov: due 10:00:42 UTC on 28 Nov (15:30 IST).
    const f = await call('GET', '/revision/forecast');
    assert.equal(f.status, 200);
    assert.deepEqual([f.body.dayCount, f.body.today, f.body.total, f.body.days[0].reviews, f.body.days[1].reviews], [14, '2026-11-27', 1, 0, 1]);
    assert.equal((await call('GET', '/revision/forecast?days=7')).body.days.length, 7);
    assert.deepEqual((await call('GET', '/revision/forecast?days=0')).body, { error: 'invalid_integer' });
    assert.deepEqual((await call('GET', '/revision/forecast?days=29')).body, { error: 'invalid_integer' });
    assert.deepEqual((await call('GET', '/revision/forecast?x=1')).body, { error: 'query_not_supported' });
    // Kolkata boundary: one second before midnight IST the review is tomorrow; at midnight it is today.
    clock.at = new Date('2026-11-27T18:29:59.000Z');
    assert.deepEqual((await call('GET', '/revision/forecast')).body.days.slice(0, 2).map((d) => d.reviews), [0, 1]);
    clock.at = new Date('2026-11-27T18:30:00.000Z');
    const midnight = (await call('GET', '/revision/forecast')).body;
    assert.deepEqual([midnight.today, midnight.days[0].reviews, midnight.overdueInToday], ['2026-11-28', 1, 0]);
    // Overdue: two days later it counts in today.
    clock.at = new Date('2026-11-30T05:00:00.000Z');
    const late = (await call('GET', '/revision/forecast')).body;
    assert.deepEqual([late.days[0].reviews, late.overdueInToday, late.total], [1, 1, 1]);
    // Another learner sees none of it.
    deps.authenticate = async () => ({ userId: '33333333-3333-4333-8333-333333333333' });
    const other = (await call('GET', '/revision/forecast')).body;
    assert.deepEqual([other.total, other.days.every((d) => d.reviews === 0)], [0, true]);
  } finally {
    clock.at = saved;
  }
});
