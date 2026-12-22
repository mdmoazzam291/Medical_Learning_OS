// Admin reviewer panel: read-only inspection must not mutate attempts/review/publication,
// and authorization is exercised through the REAL production gate
// (handleContentRequest -> authenticateContentAdmin: JWT verify -> identity ->
// runtime access -> isContentAdmin -> MFA assurance), never the deps.authenticate
// test hook, which bypasses the Admin decision.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sampleDoc } from './helpers/recalled-question-sample.js';
import { contentFixture, ADMIN, OTHER } from './helpers/d1-content-fixture.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { jwksCache } from '../src/adapters/content-worker-auth.js';
import { validateBatch } from '../src/domain/nmc-concept-batch.js';
import { reviewerPanelMarkup, mountReviewerPanel } from '../web/reviewer-panel.js';

test('reviewer panel hides key until reveal, distinguishes independent vs post-reveal choice, renders missing/malformed content safely', () => {
  const q = { questionVersionId: 'UPYQ-abc123@1', status: 'admin_preview', stem: 'Stem?',
    options: [{ optionId: 'a', text: 'One' }, { optionId: 'b', text: 'Two' }],
    answerOptionId: 'a', explanation: null, provenance: null, images: [{ role: 'prompt', position: 1 }],
    related: [{ questionVersionId: 'UPYQ-abc123@2', status: 'admin_preview', stem: 'Stem?', matchType: 'same_identity' }],
    teaching: { label: 'L', recalledIn: ['NEET-PG 2024'], keyStatus: 'recalled', keyPoint: 'KP', whyCorrect: 'WC',
      distractors: [{ option: 'b', whyWrong: 'WW' }], taskType: 'recall', explanationSource: { kind: 'owner-written' } } };
  const hidden = reviewerPanelMarkup(q, {});
  assert.ok(!hidden.includes('Stored key'), 'key hidden before reveal');
  assert.ok(!hidden.includes('KP'), 'teaching hidden before reveal');
  assert.ok(hidden.includes('Reveal stored key'));
  assert.ok(hidden.includes('not fully evaluable'), 'image-dependent content marked not fully evaluable');
  assert.ok(!hidden.includes('style='), 'no inline styles (CSP)');
  const shown = reviewerPanelMarkup(q, { choice: 'b', revealed: true, postRevealChoice: 'a' });
  assert.ok(shown.includes('Stored key: a'));
  assert.ok(shown.includes('your independent answer'));
  assert.ok(shown.includes('selected after reveal'));
  assert.ok(shown.includes('KP') && shown.includes('WC') && shown.includes('WW'), 'teaching fields displayed');
  assert.ok(shown.includes('NEET-PG 2024') && shown.includes('owner-written'), 'teaching provenance displayed');
  assert.ok(shown.includes('No stored explanation.'));
  assert.ok(shown.includes('not recorded'), 'missing provenance labelled, not invented');
  assert.ok(shown.includes('same identity'), 'related labelled same-identity/exact-stem only');
  assert.ok(reviewerPanelMarkup(null, {}).includes('malformed'));
  assert.ok(reviewerPanelMarkup({ stem: 'S', options: [] }, {}).includes('No options stored'));
});

test('reviewer panel mount: stale response cannot overwrite newer record; state resets per record', async () => {
  const root = { innerHTML: '', addEventListener() {} };
  const pending = new Map();
  const panel = mountReviewerPanel({ root, load: (id) => new Promise((res, rej) => pending.set(id, { res, rej })) });
  const first = panel.inspect('UPYQ-first@1');
  const second = panel.inspect('UPYQ-second@1');
  pending.get('UPYQ-second@1').res({ questionVersionId: 'UPYQ-second@1', status: 'admin_preview', stem: 'Second stem', options: [{ optionId: 'a', text: 'One' }], answerOptionId: 'a' });
  await second;
  assert.ok(root.innerHTML.includes('Second stem'));
  pending.get('UPYQ-first@1').res({ questionVersionId: 'UPYQ-first@1', status: 'admin_preview', stem: 'First stem', options: [{ optionId: 'a', text: 'One' }], answerOptionId: 'a' });
  await first;
  assert.ok(root.innerHTML.includes('Second stem'), 'stale first response ignored');
  assert.ok(!root.innerHTML.includes('Stored key'), 'revealed state does not carry over');
  const third = panel.inspect('UPYQ-third@1');
  pending.get('UPYQ-third@1').rej(new Error('boom'));
  await third;
  assert.ok(root.innerHTML.includes('Could not load'));
});

const SUPABASE = 'https://example-project.supabase.co';
const SESSION = '66666666-6666-4666-8666-666666666666';
const NOW = Math.floor(Date.parse('2026-12-22T12:00:00.000Z') / 1000);
const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'ES256' };
async function sign(sub, aal = 'aal2') {
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: 'k1', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: `${SUPABASE}/auth/v1`, aud: 'authenticated', role: 'authenticated', sub, session_id: SESSION, exp: NOW + 3600, aal }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}

test('admin reviewer route: real authorization gate, key/explanation for Admin only, mutates nothing', async () => {
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const users = new Map(); // token -> identity user, mirroring Supabase getUser
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => new Date(NOW * 1000),
    identity: { getUser: async (t) => users.get(t) ?? { id: OTHER, factors: [] }, runtimeAccess: async () => ({ allowed: true }) },
    keyFor: jwksCache({ supabaseUrl: SUPABASE, fetchImpl: async () => new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 }) }),
    supabaseUrl: SUPABASE, strict: '',
    foundationData: async () => ({ pack: { objectives: [] } }),
    nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const call = async (token, method, path, body) => {
    const r = await handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`,
      { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body) }), deps);
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  const adminToken = await sign(ADMIN);
  users.set(adminToken, { id: ADMIN, factors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }] });
  const concepts = [{ conceptKey: 'nmc-concept:' + '0'.padStart(16, 'a'), existingConceptId: null,
    document: { label: 'Reviewer concept', aliases: [], classification: { subjects: ['anaesthesia'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' }, linkedCodes: [], reviewFlags: [] }];
  const batch = { schemaVersion: 1, batchId: 'admin-reviewer-panel-v1', subjectId: 'physiology', counts: { concepts: 1, newConcepts: 1, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await call(adminToken, 'POST', '/nmc-preview/staged-batches', { batch });
  const [a] = (await call(adminToken, 'POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: 'Owner reviewed identity and classification for this synthetic test.', attested: true })).body.receipts.map((r) => r.conceptId);
  const q1 = sampleDoc({ explanationSource: { kind: 'owner-written' }, questionImages: [], concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: null }] });
  await call(adminToken, 'POST', '/nmc-preview/recalled-questions', { source: 'pilot v1', questions: [q1] });
  await call(adminToken, 'POST', '/nmc-preview/recalled-questions/promote', {});
  const v1 = q1.id + '@1';
  const path = `/nmc-preview/recalled-questions/reviewer?questionVersionId=${encodeURIComponent(v1)}`;
  // Snapshot every table: inspection/reveal must change no attempts, progress/mastery,
  // scheduling, seen history, eligibility, review events, publication or mappings.
  const snapshot = () => Object.fromEntries(
    d1.raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
      .map(({ name }) => [name, d1.raw.prepare(`SELECT count(*) n FROM "${name}"`).get().n]));
  const before = snapshot();
  const statusBefore = d1.raw.prepare('SELECT status, published_at FROM catalog_questions WHERE question_version_id = ?').get(v1);

  const ok = await call(adminToken, 'GET', path);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.answerOptionId, 'a');
  assert.equal(ok.body.explanation, 'Synthetic explanation.');
  assert.equal(ok.body.status, 'admin_preview');
  assert.equal(ok.headers.get('cache-control'), 'no-store', 'protected content is no-store');

  const denied = async (token, status, label) => {
    const r = await call(token, 'GET', path);
    assert.equal(r.status, status, `${label}: got ${r.status} ${JSON.stringify(r.body)}`);
    const text = JSON.stringify(r.body);
    assert.ok(!text.includes('Synthetic explanation') && !text.includes('answerOptionId'), `${label}: no protected data in denied response`);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  };
  await denied(null, 401, 'unauthenticated');
  const otherToken = await sign(OTHER);
  users.set(otherToken, { id: OTHER, factors: [] });
  await denied(otherToken, 403, 'authenticated non-Admin');
  const weakToken = await sign(ADMIN, 'aal1'); // verified TOTP enrolled but aal1: insufficient assurance
  users.set(weakToken, { id: ADMIN, factors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }] });
  await denied(weakToken, 403, 'Admin insufficient assurance (admin_mfa_required)');

  assert.deepEqual(snapshot(), before, 'inspection creates no attempt/progress/review/publication/mapping change in any table');
  assert.deepEqual(d1.raw.prepare('SELECT status, published_at FROM catalog_questions WHERE question_version_id = ?').get(v1), statusBefore);

  const missing = await call(adminToken, 'GET', '/nmc-preview/recalled-questions/reviewer?questionVersionId=UPYQ-000000@1');
  assert.equal(missing.status, 404);

  // Revoked Admin: removing the Admin row must immediately deny the same token.
  d1.raw.prepare('DELETE FROM content_reviewer_grants WHERE reviewer_id = ?').run(ADMIN);
  d1.raw.prepare('DELETE FROM content_admin_account WHERE admin_user_id = ?').run(ADMIN);
  await denied(adminToken, 403, 'revoked Admin');
});

test('production pilot wiring: Inspect invokes reviewer loader, independent choice then reveal, stale ignored, no mutation calls', async () => {
  const { mountRecalledPilot } = await import('../web/recalled-question-pilot.js');
  const handlers = {};
  const root = { innerHTML: '', addEventListener: (n, f) => { handlers[n] = f; }, removeEventListener() {}, querySelector: () => null };
  const calls = [];
  const pending = new Map();
  const queueItem = (id) => ({ questionVersionId: id, label: 'NEET-PG', stem: 'Stem ' + id, review: null });
  const dispose = mountRecalledPilot({ root,
    load: async () => ({ subjects: [] }), stage: async () => { calls.push('stage'); },
    queue: async () => ({ releasedTotal: 0, ready: [], notChecked: [queueItem('UPYQ-one@1'), queueItem('UPYQ-two@1')], needsYou: [], notReviewed: [], undoable: [] }),
    inspect: (id) => { calls.push('inspect:' + id); return new Promise((res) => pending.set(id, res)); },
    release: async () => calls.push('release'), keepKey: async () => calls.push('keepKey') });
  await new Promise((r) => setImmediate(r));
  assert.ok(root.innerHTML.includes('data-rq-inspect="UPYQ-one@1"'), 'Inspect control rendered in tray');
  assert.ok(!root.innerHTML.includes('style='), 'no inline styles (CSP)');
  const click = (attrs) => handlers.click({ target: { closest: (sel) => attrs[sel] ? { getAttribute: () => attrs[sel] } : null } });
  click({ '[data-rq-inspect]': 'UPYQ-one@1' });
  click({ '[data-rq-inspect]': 'UPYQ-two@1' });
  const record = (id) => ({ questionVersionId: id, status: 'admin_preview', stem: 'Full stem ' + id,
    options: [{ optionId: 'a', text: 'One' }, { optionId: 'b', text: 'Two' }], answerOptionId: 'a',
    explanation: 'Expl ' + id, provenance: { source: 'synthetic' }, images: [], related: [], teaching: null });
  pending.get('UPYQ-two@1')(record('UPYQ-two@1'));
  await new Promise((r) => setImmediate(r));
  assert.ok(root.innerHTML.includes('Full stem UPYQ-two@1'));
  pending.get('UPYQ-one@1')(record('UPYQ-one@1'));
  await new Promise((r) => setImmediate(r));
  assert.ok(root.innerHTML.includes('Full stem UPYQ-two@1'), 'stale inspect response ignored');
  click({ '[data-reviewer-choice]': 'b' });
  assert.ok(!root.innerHTML.includes('Stored key'), 'key hidden after independent choice');
  click({ '[data-reviewer-reveal]': '1' });
  assert.ok(root.innerHTML.includes('Stored key: a') && root.innerHTML.includes('Expl UPYQ-two@1'));
  assert.deepEqual(calls, ['inspect:UPYQ-one@1', 'inspect:UPYQ-two@1'], 'inspection/reveal made no stage/release/keepKey mutation calls');
  dispose();
});
