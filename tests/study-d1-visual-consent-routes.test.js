// ADR-174: the last study-api routes on the Worker — question media, server-scored visual detection
// and retention-probe consent. The two writes are checked against Postgres by
// scripts/d1-visual-consent-parity-db-check.js; these tests cover the routes, codes and shapes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, clock, QV, L } from './helpers/study-route-fixture.js';
import { draftCatalog } from './helpers/d1-content-fixture.js';
import { questionReviewSha256, mediaReviewTarget } from '../src/domain/review-targets.js';
import { loadMediaLinks } from '../src/adapters/d1-reviews.js';

const MEDIA = 'demo:cxr@1';
const q0 = draftCatalog('published').questions[0];
const wrong = q0.options.find((o) => o.optionId !== q0.answerOptionId).optionId;
function addMedia(d1, { rights = 'owned', role = 'prompt' } = {}) {
  d1.raw.prepare(`INSERT INTO content_media_assets (media_asset_version_id, media_asset_id, version, modality, mime_type, content_sha256, width, height, delivery_ref, source, diagnosis_evidence, review)
    VALUES (?, 'demo:cxr', 1, 'radiology', 'image/png', ?, 800, 600, 'https://media.example/cxr.png', ?, 'Fixture evidence', '{"state":"fixture"}')`).run(MEDIA, 'd'.repeat(64), JSON.stringify({ rightsStatus: rights }));
  d1.raw.prepare('INSERT INTO content_question_media_links (question_version_id, media_asset_version_id, role, display_order, blind_first_look) VALUES (?, ?, ?, 0, 1)').run(QV, MEDIA, role);
  d1.raw.prepare("INSERT INTO content_visual_interaction_profiles (question_version_id, media_asset_version_id, task_type) VALUES (?, ?, 'detection')").run(QV, MEDIA);
}
const visual = (over = {}) => ({ requestId: 'req-visual-1', position: 0, optionId: q0.answerOptionId, mediaAssetVersionId: MEDIA, helpUsed: false, ...over });

test('media: prompt media for a question in reach; codes for the rest', async () => {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const { d1, call } = await setup();
  addMedia(d1);
  const r = await call('GET', `/media?questionVersionId=${encodeURIComponent(QV)}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { contractId: 'content-media-prompt-v1', questionVersionId: QV,
    media: [{ mediaAssetVersionId: MEDIA, modality: 'radiology', mimeType: 'image/png', width: 800, height: 600, deliveryRef: 'https://media.example/cxr.png', blindFirstLook: true }],
    visualInteraction: { schemaVersion: 1, taskType: 'detection', mediaAssetVersionId: MEDIA } });
  assert.deepEqual((await call('GET', '/media')).body, { error: 'question_version_required' });
  assert.deepEqual((await call('GET', `/media?questionVersionId=${QV}&x=1`)).body, { error: 'query_not_supported' });
  assert.deepEqual((await call('GET', '/media?questionVersionId=bad%20id')).body, { error: 'invalid_identifier' });
  assert.deepEqual((await call('GET', '/media?questionVersionId=demo:none@1')).body, { error: 'question_not_available' });
});

test('media: storage refs need the signer; without one delivery fails', async () => {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const { d1, call } = await setup();
  addMedia(d1);
  d1.raw.prepare("INSERT INTO content_media_assets (media_asset_version_id, media_asset_id, version, modality, mime_type, content_sha256, width, height, delivery_ref, source, diagnosis_evidence, review) VALUES ('demo:ct@1', 'demo:ct', 1, 'radiology', 'image/png', ?, 10, 10, 'storage://mlos-media/ct.png', '{}', 'x', '{}')").run('e'.repeat(64));
  d1.raw.prepare("INSERT INTO content_question_media_links (question_version_id, media_asset_version_id, role, display_order, blind_first_look) VALUES (?, 'demo:ct@1', 'prompt', 1, 0)").run(QV);
  assert.deepEqual((await call('GET', `/media?questionVersionId=${QV}`)).body, { error: 'media_delivery_failed' });
  const signed = await setup({ extra: { signMedia: async (path, seconds) => `https://signed.example/${path}?ttl=${seconds}` } });
  addMedia(signed.d1);
  signed.d1.raw.prepare("INSERT INTO content_media_assets (media_asset_version_id, media_asset_id, version, modality, mime_type, content_sha256, width, height, delivery_ref, source, diagnosis_evidence, review) VALUES ('demo:ct@1', 'demo:ct', 1, 'radiology', 'image/png', ?, 10, 10, 'storage://mlos-media/ct.png', '{}', 'x', '{}')").run('e'.repeat(64));
  signed.d1.raw.prepare("INSERT INTO content_question_media_links (question_version_id, media_asset_version_id, role, display_order, blind_first_look) VALUES (?, 'demo:ct@1', 'prompt', 1, 0)").run(QV);
  const r = await signed.call('GET', `/media?questionVersionId=${QV}`);
  assert.deepEqual(r.body.media.map((m) => m.deliveryRef), ['https://media.example/cxr.png', 'https://signed.example/ct.png?ttl=900']);
});

test('visual detection: scored on the server, recorded once, retried safely', async () => {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const { d1, call } = await setup();
  addMedia(d1);
  const session = (await call('POST', '/sessions', {})).body;
  assert.equal(session.position, 0);
  clock.at = new Date('2026-11-27T10:00:07.000Z');
  const path = `/sessions/${session.sessionId}/visual-detection`;
  assert.deepEqual((await call('POST', path, { ...visual(), extra: 1 })).body, { error: 'invalid_fields' });
  assert.deepEqual((await call('POST', path, visual({ helpUsed: 'no' }))).body, { error: 'invalid_help_used' });
  assert.deepEqual((await call('POST', path, visual({ position: 1 }))).body, { error: 'stale_session' });
  assert.deepEqual((await call('POST', path, visual({ optionId: 'none' }))).body, { error: 'invalid_option' });
  assert.deepEqual((await call('POST', path, visual({ mediaAssetVersionId: 'demo:other@1' }))).body, { error: 'visual_media_not_in_prompt' });
  assert.deepEqual((await call('POST', `/sessions/${crypto.randomUUID()}/visual-detection`, visual())).body, { error: 'session_not_found' });
  const r = await call('POST', path, visual({ interventionRef: 'hint:1' }));
  assert.equal(r.status, 200);
  const b = r.body;
  assert.deepEqual([b.contractId, b.serverScored, b.taskType, b.authoritativeForMastery, b.internalTestContent], ['server-scored-visual-detection-v1', true, 'detection', false, false]);
  assert.deepEqual([b.attemptReceipt.event.correct, b.attemptReceipt.event.durationMs, b.attemptReceipt.visualDetection.interventionRef], [true, 7000, 'hint:1']);
  assert.deepEqual([b.visualReceipt.contractId, b.visualReceipt.taskType, b.visualReceipt.mediaAssetVersionId, b.visualReceipt.questionVersionId],
    ['study-visual-interaction-receipt-v1', 'detection', MEDIA, QV]);
  assert.equal(b.visualReceipt.eventId, b.attemptReceipt.visualDetection.eventId);
  const stored = d1.raw.prepare('SELECT task_type, interaction_attempt_id, event FROM study_visual_interaction_events').all();
  assert.equal(stored.length, 1);
  const ev = JSON.parse(stored[0].event);
  assert.deepEqual([stored[0].task_type, stored[0].interaction_attempt_id, ev.evaluation.outcome, ev.helpUsed, ev.latencyMs], ['detection', b.attemptReceipt.event.eventId, 'correct', false, 7000]);
  // Same request again: the stored attempt and visual event come back unchanged.
  const again = await call('POST', path, visual({ interventionRef: 'hint:1' }));
  assert.deepEqual(again.body, b);
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM study_visual_interaction_events').get().n, 1);
  // Same request key, different visual details: refused.
  assert.deepEqual((await call('POST', path, visual({ helpUsed: true, interventionRef: 'hint:1' }))).body, { error: 'visual_request_key_collision' });
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM study_attempts').get().n, 1);
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM study_revision_state WHERE learner_id = ?').get(L).n, 1);
});

test('visual detection: a wrong answer is scored incorrect; a non-prompt image is refused', async () => {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const { d1, call } = await setup();
  addMedia(d1, { role: 'explanation' });
  const session = (await call('POST', '/sessions', {})).body;
  assert.deepEqual((await call('POST', `/sessions/${session.sessionId}/visual-detection`, visual())).body, { error: 'visual_media_not_in_prompt' });
  d1.raw.prepare("INSERT INTO content_question_media_links (question_version_id, media_asset_version_id, role, display_order, blind_first_look) VALUES (?, ?, 'prompt', 0, 0)").run(QV, MEDIA);
  const r = (await call('POST', `/sessions/${session.sessionId}/visual-detection`, visual({ optionId: wrong }))).body;
  assert.equal(r.attemptReceipt.event.correct, false);
  assert.equal(JSON.parse(d1.raw.prepare('SELECT event FROM study_visual_interaction_events').get().event).evaluation.outcome, 'incorrect');
});

test('visual detection: in-review questions only for internal testers with current AI-test reviews', async () => {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const sessionId = '5e000000-0000-4000-8000-000000000001';
  const prepare = async (tester) => {
    const f = await setup({ status: 'in_review', extra: { authenticate: async () => ({ userId: L, internalExamTester: tester }) } });
    addMedia(f.d1);
    f.d1.raw.prepare("INSERT INTO study_sessions (id, learner_id, question_version_ids, question_started_at) VALUES (?, ?, ?, '2026-11-27T09:59:00.000Z')").run(sessionId, L, JSON.stringify([QV]));
    return f;
  };
  const learnerOnly = await prepare(false);
  assert.deepEqual((await learnerOnly.call('POST', `/sessions/${sessionId}/visual-detection`, visual())).body, { error: 'visual_question_not_review_ready' });

  const tester = await prepare(true);
  const path = `/sessions/${sessionId}/visual-detection`;
  assert.deepEqual((await tester.call('POST', path, visual())).body, { error: 'visual_question_not_review_ready' }); // no AI-test reviews yet
  const body = draftCatalog('in_review');
  const q = body.questions[0];
  const links = await loadMediaLinks(tester.d1, QV);
  for (const [i, kind] of ['medical', 'references', 'rights'].entries()) {
    const target = kind === 'references' ? 'f'.repeat(64) : await questionReviewSha256(q, body.sources, mediaReviewTarget(links, kind), kind);
    tester.d1.raw.prepare("INSERT INTO content_ai_test_review_events (question_version_id, review_kind, decision, reviewer_principal, notes, target_sha256, reviewed_at) VALUES (?, ?, 'approved', 'ai-test', 'ok', ?, ?)")
      .run(QV, kind, target, `2026-11-26T0${i}:00:00.000Z`);
  }
  // The references review approved an older target: still not ready.
  assert.deepEqual((await tester.call('POST', path, visual())).body, { error: 'visual_question_not_review_ready' });
  const ready = await prepare(true);
  for (const kind of ['medical', 'references', 'rights']) {
    ready.d1.raw.prepare("INSERT INTO content_ai_test_review_events (question_version_id, review_kind, decision, reviewer_principal, notes, target_sha256) VALUES (?, ?, 'approved', 'ai-test', 'ok', ?)")
      .run(QV, kind, await questionReviewSha256(q, body.sources, mediaReviewTarget(await loadMediaLinks(ready.d1, QV), kind), kind));
  }
  const r = await ready.call('POST', path, visual());
  assert.equal(r.status, 200);
  assert.equal(r.body.internalTestContent, true);
});

test('retention-probe consent: status, opt in, withdraw, and the request checks', async () => {
  clock.at = new Date('2026-11-27T10:00:00.000Z');
  const { d1, call } = await setup();
  const inactive = await call('GET', '/retention-probe/consent');
  assert.deepEqual(inactive.body, { contractId: 'retention-probe-learner-consent-v1', availability: 'inactive', reason: 'no_preregistered_protocol', protocol: null, decision: 'not_decided',
    optedIn: false, lastDecisionAt: null, consentEventId: null, activationAuthority: false, probeSchedulingEnabled: false, masteryInferenceAuthority: false });
  const sha = 'c'.repeat(64);
  const decide = (over = {}) => call('POST', '/retention-probe/consent', { decision: 'opt_in', protocolSha256: sha, attestationVersion: 'retention-probe-learner-consent-v1', attested: true, ...over });
  assert.deepEqual((await decide()).body, { error: 'retention_probe_protocol_unavailable' });
  d1.raw.prepare("INSERT INTO study_retention_probe_protocols (protocol_id, protocol_version, status, protocol_body, protocol_sha256, preregistered_at) VALUES ('retention-probe-feasibility-v1', 1, 'preregistered', ?, ?, '2026-09-28T00:00:00.000Z')")
    .run(JSON.stringify({ primaryHorizon: { targetDays: 7, windowStartDays: 6, windowEndDays: 9 }, assignment: { maxProbeAssignmentsPerLearnerPer7Days: 2, maxTotalAssignments: 40, mayDisplaceDueOrMistakeRepairWork: false } }), sha);
  const before = (await call('GET', '/retention-probe/consent')).body;
  assert.deepEqual([before.decision, before.optedIn, before.protocol.targetDays, before.protocol.maxTotalAssignments, before.protocol.preregisteredAt], ['not_decided', false, 7, 40, '2026-09-28T00:00:00+00:00']);
  assert.deepEqual((await call('GET', '/retention-probe/consent?x=1')).body, { error: 'query_not_supported' });
  assert.deepEqual((await decide({ extra: 1 })).body, { error: 'invalid_fields' });
  assert.deepEqual((await decide({ decision: 'maybe' })).body, { error: 'invalid_retention_probe_consent_decision' });
  assert.deepEqual((await decide({ protocolSha256: 'abc' })).body, { error: 'invalid_retention_probe_protocol_hash' });
  assert.deepEqual((await decide({ attested: false })).body, { error: 'retention_probe_consent_attestation_required' });
  assert.deepEqual((await decide({ protocolSha256: 'e'.repeat(64) })).status, 409);
  const opted = await decide();
  assert.deepEqual([opted.status, opted.body.contractId, opted.body.decision, opted.body.optedIn, opted.body.recordedAt], [200, 'retention-probe-learner-consent-receipt-v1', 'opt_in', true, '2026-11-27T10:00:00+00:00']);
  assert.equal((await decide()).body.consentEventId, opted.body.consentEventId); // same decision again: same event
  clock.at = new Date('2026-11-27T10:01:00.000Z');
  const withdrawn = await decide({ decision: 'withdraw' });
  assert.notEqual(withdrawn.body.consentEventId, opted.body.consentEventId);
  const after = (await call('GET', '/retention-probe/consent')).body;
  assert.deepEqual([after.decision, after.optedIn, after.consentEventId, after.lastDecisionAt, after.probeSchedulingEnabled], ['withdraw', false, withdrawn.body.consentEventId, '2026-11-27T10:01:00+00:00', false]);
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM study_retention_probe_consent_events').get().n, 2);
});
