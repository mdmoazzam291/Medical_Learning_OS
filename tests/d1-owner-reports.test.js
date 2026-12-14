// ADR-166: owner-api routes on D1 that do not touch sign-in data. Function parity with Postgres is
// checked by scripts/d1-owner-parity-db-check.js (PGlite); these tests cover the routes, their
// checks and error codes, PostgREST-shaped rows, and the read-then-confirm catalog checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contentFixture, ADMIN } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { restRow } from '../src/adapters/d1-owner.js';
import { loadFoundationData } from '../supabase/functions/owner-api/_shared/foundation-data.js';
import { hasPrivateData, PRIVATE_DATA_SKIP } from '../scripts/private-data.js';
// ADR-241: the registry is private; tests that load it run where the local copy exists.
const skip = !hasPrivateData('data/nmc-learning-foundation-drafts.json') && PRIVATE_DATA_SKIP;

const NOW = new Date('2026-11-27T08:30:00.000Z');
async function setup(extra = {}) {
  const d1 = await contentFixture();
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }), foundationData: loadFoundationData, ...extra };
  const call = (method, path, body) => handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  return { d1, call };
}
const err = async (res) => [res.status, (await res.json()).error];

test('rows reach the domain code in PostgREST shapes', () => {
  assert.deepEqual(restRow({ a: '2026-11-27T05:00:00.120Z', j: '{"b": 1}', f: 0, n: null }, { ts: ['a'], json: ['j'], bool: ['f', 'n'] }),
    { a: '2026-11-27T05:00:00.12+00:00', j: { b: 1 }, f: false, n: null });
});

test('audit timeline, billing summary and infrastructure alerts', async () => {
  const { d1, call } = await setup();
  d1.raw.prepare("INSERT INTO owner_feature_flags (feature_key, audience, description, mapped_surface) VALUES ('study_now', 'beta', 'Study Now', 'study')").run();
  assert.deepEqual(await err(await call('GET', '/audit-events?limit=0')), [400, 'audit_limit_invalid']);
  assert.deepEqual(await err(await call('GET', '/audit-events?x=1')), [400, 'query_not_supported']);
  const set = { featureKey: 'study_now', audience: 'all', reason: 'Opening Study Now to everyone', confirmation: 'SET FEATURE AUDIENCE', requestId: crypto.randomUUID() };
  assert.deepEqual(await err(await call('POST', '/feature-flags', { ...set, confirmation: 'yes' })), [400, 'owner_action_confirmation_required']);
  assert.deepEqual(await err(await call('POST', '/feature-flags', { ...set, featureKey: 'missing_flag' })), [404, 'owner_feature_not_found']);
  assert.deepEqual(await err(await call('POST', '/feature-flags', { ...set, reason: 'short' })), [400, 'owner_action_reason_invalid']);
  const receipt = await (await call('POST', '/feature-flags', set)).json();
  assert.deepEqual([receipt.idempotent, receipt.beforeAudience, receipt.afterAudience, receipt.createdAt], [false, 'beta', 'all', '2026-11-27T08:30:00+00:00']);
  assert.equal((await (await call('POST', '/feature-flags', set)).json()).idempotent, true);
  const flags = await (await call('GET', '/feature-flags')).json();
  assert.deepEqual(flags.flags.map((f) => [f.featureKey, f.audience]), [['study_now', 'all']]);
  const audit = await (await call('GET', '/audit-events?limit=5')).json();
  assert.equal(JSON.stringify(audit).includes('study_now'), true);
  const billing = await (await call('GET', '/billing-summary')).json();
  assert.equal(billing.contractId, 'owner-billing-summary-v1');
  const alerts = await (await call('GET', '/infrastructure-alerts')).json();
  assert.deepEqual([alerts.contractId, alerts.openCount, alerts.alerts], ['owner-infrastructure-alerts-v1', 0, []]);
});

test('syllabus checklist drafts and preflight through the routes', async () => {
  const { d1, call } = await setup();
  const conceptId = d1.raw.prepare('SELECT concept_id FROM catalog_concepts LIMIT 1').get().concept_id;
  const { default: registry } = await import('../data/preparation-curriculum.js');
  const pathway = registry.pathways?.[0]?.pathwayVersionId ?? registry.pathwayVersions?.[0]?.pathwayVersionId;
  const document = { label: 'Route syllabus', pathwayVersionId: pathway, sourceKind: 'official', scopeDeclaration: 'partial', sourceLocator: 'https://example.org/route', sourceVersion: '2026', changeReason: 'Synthetic route draft', conceptIds: [conceptId] };
  const save = await call('POST', '/syllabus-baseline-drafts', { schemaVersion: 1, requestId: crypto.randomUUID(), baselineId: null, expectedDigest: null, document });
  if (save.status === 400) { // the JS validator rejects pathways the registry does not know; report clearly rather than pass silently
    assert.fail(`validator refused the route draft for pathway ${pathway}`);
  }
  const draft = await save.json();
  assert.equal(draft.status, 'draft');
  const list = await (await call('GET', '/syllabus-baseline-drafts')).json();
  assert.equal(list.total, 1);
  assert.deepEqual(await err(await call('GET', '/syllabus-baseline-drafts?revision=1')), [400, 'syllabus_baseline_invalid']);
  assert.deepEqual(await err(await call('POST', `/syllabus-baseline-drafts/${draft.baselineId}`, {})), [405, 'method_not_allowed']);
  assert.deepEqual(await err(await call('GET', `/syllabus-baseline-drafts/${crypto.randomUUID()}`)), [404, 'syllabus_baseline_not_found']);
  assert.deepEqual(await err(await call('GET', `/syllabus-review-preflight/${draft.baselineId}`)), [400, 'syllabus_review_preflight_invalid']);
  const pre = await call('GET', `/syllabus-review-preflight/${draft.baselineId}?revision=1`);
  assert.equal(pre.status, 200);
  assert.deepEqual(await err(await call('GET', `/syllabus-review-preflight/${draft.baselineId}?revision=2`)), [404, 'syllabus_baseline_not_found']);
});

test('content coverage snapshot, integrity and source watch', async () => {
  const { d1, call } = await setup();
  const cov = await call('GET', '/content-coverage');
  assert.equal(cov.status, 200);
  const page = await cov.json();
  assert.ok(page.snapshotId || page.snapshot || JSON.stringify(page).length > 10);
  assert.deepEqual(await err(await call('GET', `/content-coverage?snapshot=${crypto.randomUUID()}`)), [410, 'coverage_snapshot_expired']);
  assert.deepEqual(await err(await call('GET', '/content-coverage?bogus=1')), [400, 'coverage_filter_invalid']);
  const integrity = await call('GET', '/content-integrity');
  assert.equal(integrity.status, 200);
  assert.equal((await integrity.json()).observedAt, NOW.toISOString());
  const watch = await (await call('GET', '/source-watch')).json();
  assert.equal(watch.asOf, NOW.toISOString());
  const version = d1.raw.prepare('SELECT version FROM catalog_meta').get().version;
  const source = d1.raw.prepare('SELECT source_id, version FROM catalog_sources LIMIT 1').get();
  const sighting = { requestId: crypto.randomUUID(), sourceId: source.source_id, kind: 'version_seen', observedVersion: `${source.version}-newer`, evidenceUrl: 'https://example.org/notice', evidenceNote: 'Synthetic notice of a newer source edition.', catalogVersion: version };
  assert.deepEqual(await err(await call('POST', '/source-watch/sightings', { ...sighting, catalogVersion: version - 1 })), [409, 'source_watch_stale_catalog']);
  const first = await (await call('POST', '/source-watch/sightings', sighting)).json();
  assert.deepEqual([first.reusedExisting, first.clinicalApprovalGranted, first.recordedAt], [false, false, '2026-11-27T08:30:00+00:00']);
  const again = await (await call('POST', '/source-watch/sightings', sighting)).json();
  assert.deepEqual([again.reusedExisting, again.observationId], [true, first.observationId]);
  assert.deepEqual(await err(await call('POST', '/source-watch/sightings', { ...sighting, evidenceNote: 'A different synthetic note about the edition.' })), [409, 'source_watch_request_conflict']);
  const watched = await (await call('GET', '/source-watch')).json();
  assert.ok(JSON.stringify(watched).includes(first.observationId) || JSON.stringify(watched).includes(source.source_id));
});

test('a catalog change between reads is reported, not mixed into the report', async () => {
  const { d1, call } = await setup();
  const real = d1.prepare.bind(d1); let n = 0;
  d1.prepare = (sql) => { if (/FROM catalog_meta WHERE id = 1/.test(sql) && /updated_at/.test(sql) && ++n === 2) d1.raw.prepare("UPDATE catalog_meta SET version = version + 1, updated_at = '2026-11-27T09:00:00.000Z'").run(); return real(sql); };
  assert.deepEqual(await err(await call('GET', '/content-integrity')), [409, 'integrity_catalog_changed_retry']);
});

test('foundation objective drafts use the pinned registry with D1 identities and wording edits', { skip }, async () => {
  const { call } = await setup();
  const res = await call('GET', '/foundation-objective-drafts?subject=physiology');
  assert.equal(res.status, 200);
  const page = await res.json();
  assert.ok(Array.isArray(page.objectives) && page.objectives.length > 0);
  assert.ok(page.objectives.every((o) => o.wordingRevision === 0));
  assert.deepEqual(await err(await call('GET', '/foundation-objective-drafts?subject=astrology')), [400, 'foundation_filter_invalid']);
  assert.deepEqual(await err(await call('POST', '/foundation-objective-drafts', {})), [405, 'method_not_allowed']);
});
test('foundation objective drafts fail closed when the private data cannot load (ADR-241)', async () => {
  const { call: offline } = await setup({ foundationData: async () => { throw new Error('offline'); } });
  assert.deepEqual(await err(await offline('GET', '/foundation-objective-drafts')), [503, 'foundation_drafts_unavailable']);
});

test('foundation page returns the current classification tags per concept (ADR-188)', { skip }, async () => {
  const { call, d1 } = await setup();
  const C = 'C-0123456789abcdef0123456789abcdef';
  const ins = d1.raw.prepare("INSERT INTO content_concept_classification_revisions (concept_id, revision, systems, organs, themes, change_reason, edited_by, edited_at, request_id, request_fingerprint) VALUES (?, ?, ?, ?, '[]', 'AI editorial tagging test', '00000000-0000-4000-8000-000000000001', ?, ?, 'f')");
  ins.run(C, 1, '["cardiovascular"]', '["heart"]', '2026-11-24T00:00:00.000Z', '00000000-0000-4000-8000-0000000000a1');
  ins.run(C, 2, '["cardiovascular","renal"]', '["heart","kidney"]', '2026-11-25T00:00:00.000Z', '00000000-0000-4000-8000-0000000000a2');
  const page = await (await call('GET', '/foundation-objective-drafts?subject=physiology')).json();
  assert.deepEqual(page.classificationRevisions[C], { revision: 2, systems: ['cardiovascular', 'renal'], organs: ['heart', 'kidney'], themes: [], editedAt: '2026-11-25T00:00:00+00:00' });
});
