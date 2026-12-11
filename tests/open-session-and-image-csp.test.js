// Study always offers an unfinished session; recalled images (blob: URLs) are allowed by the page security policy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setup, clock, QV, L } from './helpers/study-route-fixture.js';
import { startSession } from '../src/adapters/d1-study.js';

test('GET /sessions/open returns the unfinished session or null', async () => {
  clock.at = new Date('2026-12-11T10:00:00.000Z');
  const { d1, call } = await setup();
  assert.deepEqual((await call('GET', '/sessions/open')).body, { contractId: 'study-open-session-v1', session: null });
  const sid = crypto.randomUUID();
  await startSession(d1, { learner: L, id: sid, ids: [QV], started: clock.at.toISOString(), now: clock.at });
  assert.deepEqual((await call('GET', '/sessions/open')).body.session, { sessionId: sid, position: 0, total: 1 });
  assert.equal((await call('GET', '/sessions/open?x=1')).status, 400);
  await call('POST', `/sessions/${sid}/cancel`, {});
  assert.equal((await call('GET', '/sessions/open')).body.session, null);
});

test('page security policy allows blob: images (recalled images are shown from blob URLs)', () => {
  for (const f of ['scripts/build-pages.js', 'scripts/serve.js']) {
    const csp = readFileSync(f, 'utf8').match(/img-src[^;]*/)[0];
    assert.match(csp, /img-src 'self' blob:/, f);
    assert.doesNotMatch(csp, /\*|data:|https:(\s|$)/, f + ': no wildcard image sources');
  }
});
