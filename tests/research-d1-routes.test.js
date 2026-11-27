// ADR-176: review-api's research and learner-report routes on the Worker. The functions are checked
// against Postgres by scripts/d1-retention-research-parity-db-check.js; these tests cover the routes,
// codes and the research gate's next action.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1-sqlite.js';
import { draftCatalog, ADMIN } from './helpers/d1-content-fixture.js';
import { catalogLoadStatements, runStatements } from '../src/adapters/d1-catalog.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';

const L = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-11-27T10:00:00.000Z');
const PROTOCOL = 'c'.repeat(64);
async function fixture() {
  const d1 = createD1({ guards: false });
  const base = draftCatalog('published');
  const reviews = ['medical', 'references', 'rights'].map((kind) => ({ kind, reviewerId: ADMIN, reviewedAt: '2026-11-01T00:00:00.000Z', decision: 'approved', notes: 'ok' }));
  const q0 = base.questions[0];
  const qa = { ...structuredClone(q0), questionId: `${q0.questionId}-a`, questionVersionId: `${q0.questionId}-a@1`, publishedAt: '2026-11-02T00:00:00.000Z', reviews };
  const qb = { ...structuredClone(q0), questionId: `${q0.questionId}-b`, questionVersionId: `${q0.questionId}-b@1`, stem: `${q0.stem} (transfer)`, publishedAt: '2026-11-02T00:00:00.000Z', reviews };
  await runStatements(d1, catalogLoadStatements({ ...base, questions: [qa, qb] }, { version: 4, updatedAt: '2026-11-27T00:00:00.000Z' }));
  for (const q of [qa, qb]) for (const r of reviews) d1.raw.prepare("INSERT INTO content_review_events (id, question_version_id, review_kind, reviewer_id, decision, notes, target_sha256, reviewed_at, target_type, target_id) VALUES (?, ?, ?, ?, 'approved', 'ok', ?, ?, 'question_version', ?)")
    .run(crypto.randomUUID(), q.questionVersionId, r.kind, ADMIN, 'a'.repeat(64), r.reviewedAt, q.questionVersionId);
  d1.applyGuards();
  d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(ADMIN);
  for (const k of ['medical', 'references', 'rights']) d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason) VALUES (?, ?, ?, 'test')").run(ADMIN, k, ADMIN);
  d1.raw.prepare("INSERT INTO study_retention_probe_protocols (protocol_id, protocol_version, status, protocol_body, protocol_sha256, preregistered_at) VALUES ('retention-probe-feasibility-v1', 1, 'preregistered', ?, ?, '2026-09-28T00:00:00.000Z')")
    .run(JSON.stringify({ primaryHorizon: { targetDays: 7, windowStartDays: 6, windowEndDays: 8 }, assignment: { maxTotalAssignments: 20, maxProbeAssignmentsPerLearnerPer7Days: 1, maxStudyWindowDaysFromFirstAssignment: 56 } }), PROTOCOL);
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }) };
  const call = async (method, path, body) => {
    const res = await handleContentRequest(new Request(`https://w.example/content-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
    return { status: res.status, body: await res.json() };
  };
  return { d1, call, qa, qb };
}
const validation = (qa, qb, over = {}) => ({ questionVersionA: qa.questionVersionId, questionVersionB: qb.questionVersionId, decision: 'validated', surfaceNovelty: 'moderate', constructAlignment: 'same_primary_construct',
  reasoningAlignment: 'comparable', difficultyComparability: 'comparable', cueOverlapRisk: 'low', retentionProbeComparable: true, notes: 'Same construct, different clinical surface.',
  attestationVersion: 'transfer-pair-human-validation-v1', attested: true, ...over });

test('transfer pairs: queue, validation, opt-in, authorization; the next action follows the gate', async () => {
  const { d1, call, qa, qb } = await fixture();
  const first = (await call('GET', '/transfer-pairs')).body;
  assert.deepEqual([first.contractId, first.pairs.length, first.pairs[0].validation, first.researchGate.nextAction], ['admin-transfer-pair-queue-v2', 1, null, { kind: 'human-transfer-pair-validation', priority: 'blocking', pendingCount: 1 }]);
  assert.equal(first.pairs[0].questionA.reviewPacket.reviewSummary.length, 3);
  assert.deepEqual([first.researchGate.feasibilityReport.funnel.assignmentCount, first.researchGate.activationAuthority, first.probeSchedulingEnabled], [0, false, false]);
  assert.deepEqual((await call('GET', '/transfer-pairs?x=1')).body, { error: 'query_not_supported' });

  assert.deepEqual((await call('POST', '/transfer-pairs/validate', { ...validation(qa, qb), extra: 1 })).body, { error: 'invalid_fields' });
  assert.deepEqual((await call('POST', '/transfer-pairs/validate', validation(qa, qa))).body, { error: 'distinct_question_versions_required' });
  assert.deepEqual((await call('POST', '/transfer-pairs/validate', validation(qa, qb, { notes: 'short' }))).body, { error: 'invalid_transfer_pair_notes' });
  assert.deepEqual((await call('POST', '/transfer-pairs/validate', validation(qa, qb, { attested: false }))).body, { error: 'transfer_pair_attestation_required' });
  assert.deepEqual((await call('POST', '/transfer-pairs/validate', validation(qa, qb, { constructAlignment: 'mismatch' }))), { status: 409, body: { error: 'transfer_pair_validation_gate_failed' } });
  assert.deepEqual((await call('POST', '/transfer-pairs/validate', validation(qa, { questionVersionId: 'q:none@1' }))), { status: 404, body: { error: 'transfer_pair_question_not_found' } });
  const ok = await call('POST', '/transfer-pairs/validate', validation(qb, qa));
  assert.equal(ok.status, 200);
  assert.deepEqual([ok.body.receipt.transfer_evidence_valid, ok.body.receipt.retention_probe_comparable, ok.body.receipt.validated_at, ok.body.activationAuthority], [true, true, '2026-11-27T10:00:00+00:00', false]);
  assert.deepEqual(await call('POST', '/transfer-pairs/validate', validation(qa, qb)), { status: 409, body: { error: 'transfer_pair_already_validated' } });
  const pairId = ok.body.receipt.validation_id;

  const validated = (await call('GET', '/transfer-pairs')).body;
  assert.deepEqual([validated.pairs[0].validation.id, validated.pairs[0].validation.transfer_evidence_valid, validated.researchGate.nextAction.kind], [pairId, true, 'awaiting-current-learner-opt-in']);
  const authorize = (over = {}) => call('POST', '/retention-probe/authorization', { decision: 'authorize', pairValidationId: pairId, protocolSha256: PROTOCOL, maxTotalAssignments: 5, maxAssignmentsPerLearnerPer7Days: 1,
    authorizationValidUntil: '2026-12-10T00:00:00.000Z', rationale: 'Feasibility pilot on one validated pair.', attestationVersion: 'retention-probe-activation-authorization-v1', attested: true, ...over });
  assert.deepEqual(await authorize(), { status: 409, body: { error: 'current_opted_in_learner_required' } });
  d1.raw.prepare("INSERT INTO study_retention_probe_consent_events (learner_id, protocol_id, protocol_sha256, decision, attestation_version, recorded_at) VALUES (?, 'retention-probe-feasibility-v1', ?, 'opt_in', 'retention-probe-learner-consent-v1', '2026-11-20T00:00:00.000Z')").run(L, PROTOCOL);
  assert.equal((await call('GET', '/transfer-pairs')).body.researchGate.nextAction.kind, 'retention-probe-activation-authorization');
  assert.deepEqual((await authorize({ pairValidationId: 'x' })).body, { error: 'invalid_pair_validation_id' });
  assert.deepEqual((await authorize({ maxTotalAssignments: 21 })).body, { error: 'retention_probe_assignment_cap_invalid' });
  assert.deepEqual((await authorize({ decision: 'revoke' })).body, { error: 'retention_probe_revoke_scope_invalid' });
  assert.deepEqual(await authorize({ authorizationValidUntil: '2027-03-01T00:00:00.000Z' }), { status: 400, body: { error: 'retention_probe_authorization_window_invalid' } });
  assert.deepEqual(await authorize({ protocolSha256: 'd'.repeat(64) }), { status: 409, body: { error: 'retention_probe_protocol_changed' } });
  const granted = await authorize();
  assert.deepEqual([granted.status, granted.body.decision, granted.body.authorizationValidUntil, granted.body.probeSchedulingEnabled], [200, 'authorize', '2026-12-10T00:00:00+00:00', false]);
  assert.deepEqual(await authorize(), { status: 409, body: { error: 'retention_probe_already_authorized' } });
  const gate = (await call('GET', '/transfer-pairs')).body.researchGate;
  assert.deepEqual([gate.nextAction.kind, gate.activationAuthority, gate.activationControlAvailable], ['retention-probe-scheduler-kernel-ready', true, true]);
  const revoked = await authorize({ decision: 'revoke', maxTotalAssignments: null, maxAssignmentsPerLearnerPer7Days: null, authorizationValidUntil: null });
  assert.deepEqual([revoked.status, revoked.body.decision, revoked.body.authorizationValidUntil], [200, 'revoke', null]);
});

test('learner reports: grouped queue without learner identity, triage once', async () => {
  const { d1, call, qa, qb } = await fixture();
  const report = (id, learner, target, at) => d1.raw.prepare("INSERT INTO learner_content_issue_reports (id, learner_id, concept_id, target_type, target_id, target_sha256, report_kind, details, created_at) VALUES (?, ?, 'demo:canonical-concept', 'question_version', ?, ?, 'incorrect', 'Key looks wrong', ?)")
    .run(id, learner, target, 'b'.repeat(64), at);
  const [R1, R2, R3, R4] = ['7e000000-0000-4000-8000-000000000001', '7e000000-0000-4000-8000-000000000002', '7e000000-0000-4000-8000-000000000003', '7e000000-0000-4000-8000-000000000004'];
  report(R1, L, qa.questionVersionId, '2026-11-25T00:00:00.000Z'); report(R2, '33333333-3333-4333-8333-333333333333', qa.questionVersionId, '2026-11-26T00:00:00.000Z');
  report(R3, L, qb.questionVersionId, '2026-11-24T00:00:00.000Z'); report(R4, ADMIN, qb.questionVersionId, '2026-11-24T00:00:00.000Z');
  const queue = (await call('GET', '/learner-reports')).body;
  assert.deepEqual([queue.reportCount, queue.groupCount, queue.groups.map((g) => [g.targetId, g.reportCount, g.targetState]), queue.learnerIdentityExposed],
    [3, 2, [[qa.questionVersionId, 2, 'current'], [qb.questionVersionId, 1, 'current']], false]);
  assert.ok(!JSON.stringify(queue).includes(L), 'learner ids are not exposed');
  assert.deepEqual(queue.groups[0].reports.map((r) => r.createdAt), ['2026-11-25T00:00:00+00:00', '2026-11-26T00:00:00+00:00']);
  const triage = (over = {}) => call('POST', '/learner-reports/triage', { reportIds: [R1, R2], reviewKind: 'medical', decision: 'no_canonical_issue', reasonCode: 'canonical_content_current',
    attestationVersion: 'learner-content-issue-triage-attestation-v1', attested: true, ...over });
  assert.deepEqual((await triage({ reportIds: [] })).body, { error: 'content_issue_triage_batch_size_invalid' });
  assert.deepEqual((await triage({ reportIds: ['x'] })).body, { error: 'content_issue_triage_report_invalid' });
  assert.deepEqual((await triage({ reviewKind: 'style' })).body, { error: 'invalid_review_kind' });
  assert.deepEqual((await triage({ reasonCode: 'medical_correction_required' })).body, { error: 'content_issue_triage_reason_mismatch' });
  assert.deepEqual((await triage({ reportIds: [R1, R3] })).body, { error: 'content_issue_triage_target_mismatch' });
  assert.deepEqual(await triage({ reportIds: [R4] }), { status: 403, body: { error: 'content_issue_triage_self_review_blocked' } });
  const done = await triage();
  assert.deepEqual([done.status, done.body.decisionCount, done.body.triageEvents.length, done.body.canonicalMutation], [200, 2, 2, false]);
  assert.deepEqual(await triage({ reportIds: [R2] }), { status: 409, body: { error: 'content_issue_triage_already_recorded' } });
  const after = (await call('GET', '/learner-reports')).body;
  assert.deepEqual([after.reportCount, after.groups.map((g) => g.targetId)], [1, [qb.questionVersionId]]);
});
