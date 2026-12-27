// ADR-165: owner-api concept work on D1. Parity with Postgres is checked by
// scripts/d1-concepts-parity-db-check.js (PGlite); these tests pin production-only behaviour,
// race handling, batch size and the routes. Synthetic content and the pinned Physiology pilot batch.
import test from 'node:test';
import { sampleDoc } from './helpers/recalled-question-sample.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { contentFixture, ADMIN, OTHER } from './helpers/d1-content-fixture.js';
import { saveConceptDraft, acceptConceptDraft, acceptConceptBatch, editConceptIdentity, reviseObjectiveWording, batchRequestUuid, ConceptError } from '../src/adapters/d1-concepts.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';
import { validateBatch, batchAcceptInput } from '../src/domain/nmc-concept-batch.js';
import { md5Hex } from '../src/domain/md5.js';

const NOW = new Date('2026-11-27T07:00:00.000Z');
const ATT = 'identity-and-classification-reviewed-not-medical-or-learner-release';
const NOTES = 'Owner reviewed identity and classification for this synthetic test.';
const refused = (p, code) => assert.rejects(p, (e) => e instanceof ConceptError && e.code === code, code);
const docOf = (label, aliases = []) => ({ label, aliases, classification: { subjects: ['physiology'], systems: ['general'], organs: [], domains: ['normal-function'], tasks: ['mechanism'] }, sourceEvidence: 'Synthetic source', changeReason: 'Synthetic test' });
const draft = (o) => ({ schemaVersion: 1, requestId: crypto.randomUUID(), proposalId: null, expectedDigest: null, conceptId: null, baseDigest: null, ...o });
async function accepted(d1, label, aliases = []) {
  const s = await saveConceptDraft(d1, { actor: ADMIN, input: draft({ document: docOf(label, aliases) }), now: NOW });
  const a = await acceptConceptDraft(d1, { actor: ADMIN, input: { schemaVersion: 1, requestId: crypto.randomUUID(), proposalId: s.proposalId, revision: 1, digest: s.digest, reviewNotes: NOTES, attestation: ATT }, now: NOW });
  return a;
}

test('md5 equals node:crypto and batch request IDs follow concept_batch_request_uuid_v1', () => {
  for (const s of ['', 'abc', 'é漢🙂', 'x'.repeat(119)]) assert.equal(md5Hex(s), createHash('md5').update(s).digest('hex'));
  const h = createHash('md5').update('concept-batch|b-1|nmc-concept:00000000000000aa|save').digest('hex');
  assert.equal(batchRequestUuid('b-1', 'nmc-concept:00000000000000aa', 'save'), `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20)}`);
});

test('objective wording collapses NBSP like production (en_US.UTF-8), not like C.UTF-8', async () => {
  const d1 = await contentFixture();
  // Production, 2026-11-27: regexp_replace(' Describe'||chr(160)||'the'||chr(12288)||'x ', '\s+', ' ', 'g') = ' Describe the x '.
  const r = await reviseObjectiveWording(d1, { actor: ADMIN, now: NOW, input: { schemaVersion: 1, requestId: crypto.randomUUID(), objectiveVersionId: 'lo:test@1', baseWordingSha256: 'a'.repeat(64), wording: ' Describe the　synthetic objective ', changeReason: 'Synthetic wording check' } });
  assert.equal(r.wording, 'Describe the synthetic objective');
  assert.equal(r.wordingSha256, createHash('sha256').update('Describe the synthetic objective').digest('hex'));
  await refused(reviseObjectiveWording(d1, { actor: ADMIN, now: NOW, input: { schemaVersion: 1, requestId: crypto.randomUUID(), objectiveVersionId: 'lo:test2@1', baseWordingSha256: 'a'.repeat(64), wording: 'Describe the \u0007synthetic objective', changeReason: 'Synthetic wording check' } }), 'foundation_objective_revisions_wording_check');
});

test('a concurrent identity edit is answered as Postgres would: stale, or replay of the same request', async () => {
  const d1 = await contentFixture();
  const a = await accepted(d1, 'Race concept');
  const edit = { schemaVersion: 1, requestId: crypto.randomUUID(), conceptId: a.conceptId, previousIdentityDigest: a.identityDigest, label: 'Race concept renamed', aliases: [], changeReason: 'Synthetic race check' };
  // Another edit lands between this request's reads and its commit.
  const real = d1.batch.bind(d1); let raced = false;
  d1.batch = async (statements) => {
    if (!raced) { raced = true; d1.batch = real; await editConceptIdentity(d1, { actor: ADMIN, now: NOW, input: { ...edit, requestId: crypto.randomUUID(), label: 'Someone else renamed it' } }); }
    return real(statements);
  };
  await refused(editConceptIdentity(d1, { actor: ADMIN, now: NOW, input: edit }), 'concept_edit_stale');
  // The same request racing itself: the loser is re-planned and returns the stored result.
  const d2 = await contentFixture(); const b = await accepted(d2, 'Replay concept');
  const same = { ...edit, conceptId: b.conceptId, previousIdentityDigest: b.identityDigest, label: 'Replay concept renamed' };
  const real2 = d2.batch.bind(d2); let first;
  d2.batch = async (statements) => { d2.batch = real2; first = await editConceptIdentity(d2, { actor: ADMIN, now: NOW, input: same }); return real2(statements); };
  assert.deepEqual(await editConceptIdentity(d2, { actor: ADMIN, now: NOW, input: same }), first);
  assert.equal(d2.raw.prepare('SELECT count(*) n FROM content_concept_identity_revisions').get().n, 1);
});

test('a name taken by a concurrent acceptance is caught by the unique name index', async () => {
  const d1 = await contentFixture();
  const s = await saveConceptDraft(d1, { actor: ADMIN, input: draft({ document: docOf('Shared name') }), now: NOW });
  const real = d1.batch.bind(d1);
  d1.batch = async (statements) => { d1.batch = real; await accepted(d1, '  SHARED   name '); return real(statements); };
  await refused(acceptConceptDraft(d1, { actor: ADMIN, now: NOW, input: { schemaVersion: 1, requestId: crypto.randomUUID(), proposalId: s.proposalId, revision: 1, digest: s.digest, reviewNotes: NOTES, attestation: ATT } }), 'concept_accept_identity_conflict');
});

test('the 181-concept Physiology pilot batch is one write with few reads, all-or-nothing, and replays', async () => {
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const input = batchAcceptInput(pilot, 'f'.repeat(64), { requestId: crypto.randomUUID(), reviewNotes: NOTES });
  const d1 = await contentFixture();
  let reads = 0; const realPrepare = d1.prepare.bind(d1); d1.prepare = (sql) => { if (/^\s*SELECT/i.test(sql)) reads += 1; return realPrepare(sql); };
  const batches = []; const realBatch = d1.batch.bind(d1); d1.batch = async (s) => { batches.push(s.length); return realBatch(s); };
  const r = await acceptConceptBatch(d1, { actor: ADMIN, input, now: NOW });
  d1.prepare = realPrepare; d1.batch = realBatch;
  assert.equal(r.items, input.items.length); assert.ok(r.items > 150);
  assert.equal(batches.length, 1); assert.ok(reads <= 12, `reads ${reads}`);
  assert.equal(d1.raw.prepare('SELECT count(*) n FROM content_concept_acceptances').get().n, r.items);
  assert.ok(d1.raw.prepare('SELECT count(*) n FROM content_concept_identity_names').get().n >= r.items);
  const replay = await acceptConceptBatch(d1, { actor: ADMIN, input, now: NOW });
  assert.deepEqual(replay.receipts, r.receipts); assert.equal(replay.acceptedAt, '2026-11-27T07:00:00+00:00');
  // A batch whose last item clashes with an earlier one leaves nothing behind.
  const d2 = await contentFixture();
  const bad = { ...input, items: [...input.items.slice(0, 20), { conceptKey: 'nmc-concept:ffffffffffffffff', document: { ...input.items[0].document } }] };
  await refused(acceptConceptBatch(d2, { actor: ADMIN, input: bad, now: NOW }), 'concept_accept_identity_conflict');
  assert.equal(d2.raw.prepare('SELECT count(*) n FROM content_concept_draft_versions').get().n, 0);
});

test('owner routes keep owner-api paths, limits and error codes', async () => {
  const d1 = await contentFixture();
  const objectives = [{ objective: { objectiveVersionId: 'lo:route@1' }, wording: 'Original registry wording for the route test' }];
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const call = (method, path, body, headers = {}) => handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t', ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }), deps);
  const err = async (res) => [res.status, (await res.json()).error];

  assert.deepEqual(await err(await call('GET', '/concept-identity-edits')), [405, 'method_not_allowed']);
  assert.deepEqual(await err(await call('POST', '/concept-identity-edits?x=1', {})), [400, 'concept_edit_invalid']);
  assert.deepEqual(await err(await call('POST', '/concept-identity-edits', 'x'.repeat(16385))), [413, 'body_too_large']);
  assert.deepEqual(await err(await call('POST', '/concept-identity-edits', {}, { 'content-type': 'text/plain' })), [415, 'json_required']);
  const created = await (await call('POST', '/concept-drafts', draft({ document: docOf('Route concept') }))).json();
  assert.equal(created.revision, 1);
  const list = await (await call('GET', '/concept-drafts')).json();
  assert.equal(list.contractId, 'admin-concept-drafts-v1'); assert.equal(list.totalDrafts, 1);
  assert.deepEqual(await err(await call('GET', '/concept-drafts?revision=1')), [400, 'concept_draft_invalid']);
  assert.deepEqual(await err(await call('GET', `/concept-drafts/${crypto.randomUUID()}`)), [404, 'concept_draft_not_found']);
  assert.deepEqual(await err(await call('POST', `/concept-drafts/${created.proposalId}`, {})), [405, 'method_not_allowed']);
  const acceptBody = { schemaVersion: 1, requestId: crypto.randomUUID(), proposalId: created.proposalId, revision: 1, digest: created.digest, reviewNotes: NOTES, attestation: ATT };
  assert.deepEqual(await err(await call('POST', '/concept-draft-accept', { ...acceptBody, proposalId: crypto.randomUUID() })), [404, 'concept_accept_not_found']);
  const acc = await (await call('POST', '/concept-draft-accept', acceptBody)).json();
  assert.equal(acc.status, 'concept_accepted');
  assert.deepEqual(await err(await call('POST', '/concept-draft-accept', { ...acceptBody, requestId: crypto.randomUUID() })), [409, 'concept_already_accepted']);
  const edit = { schemaVersion: 1, requestId: crypto.randomUUID(), conceptId: acc.conceptId, previousIdentityDigest: acc.identityDigest, label: 'Route concept renamed', aliases: ['Route alias'], changeReason: 'Synthetic route rename' };
  assert.equal((await (await call('POST', '/concept-identity-edits', edit)).json()).revision, 2);
  assert.deepEqual(await err(await call('POST', '/concept-identity-edits', { ...edit, requestId: crypto.randomUUID() })), [409, 'concept_edit_stale']);

  const objective = { schemaVersion: 1, requestId: crypto.randomUUID(), objectiveVersionId: 'lo:route@1', baseWordingSha256: createHash('sha256').update(objectives[0].wording).digest('hex'), wording: 'New wording for the route test objective', changeReason: 'Synthetic wording change' };
  assert.deepEqual(await err(await call('POST', '/foundation-objective-edits', { ...objective, objectiveVersionId: 'lo:other@1' })), [404, 'objective_edit_not_found']);
  assert.deepEqual(await err(await call('POST', '/foundation-objective-edits', { ...objective, baseWordingSha256: 'a'.repeat(64) })), [409, 'objective_edit_stale']);
  assert.equal((await (await call('POST', '/foundation-objective-edits', objective)).json()).revision, 1);
  assert.deepEqual(await err(await call('POST', '/foundation-objective-edits', { ...objective, requestId: crypto.randomUUID() })), [409, 'objective_edit_stale'], 'route compares with the latest revision');
  const unavailable = { ...deps, foundationData: async () => { throw new Error('offline'); } };
  assert.deepEqual(await err(await handleContentRequest(new Request('https://w.example/owner-api/foundation-objective-edits', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(objective) }), unavailable)), [503, 'objective_edit_unavailable']);

  let status = await (await call('GET', '/nmc-preview/batch')).json();
  assert.equal(status.acceptance, null);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/batch-accept', { batchId: 'wrong' })), [400, 'batch_accept_invalid']);
  const ok = await call('POST', '/nmc-preview/batch-accept', { batchId: pilot.batchId, requestId: crypto.randomUUID(), reviewNotes: NOTES, attested: true });
  assert.equal(ok.status, 200);
  status = await (await call('GET', '/nmc-preview/batch')).json();
  assert.equal(status.acceptance.status, 'batch_accepted');
  assert.deepEqual(await err(await call('DELETE', '/concept-drafts')), [405, 'method_not_allowed']);
  assert.deepEqual(await err(await call('GET', '/unknown-owner-route')), [404, 'not_found']);
  assert.deepEqual(await err(await handleContentRequest(new Request('https://w.example/owner-api/concept-drafts', { headers: { authorization: 'Bearer t' } }), { ...deps, authenticate: async () => ({ userId: OTHER }) })), [403, 'content_admin_required']);
});

test('ADR-193: staged concept batches are listed, digest-checked and accepted by batch id', async () => {
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const call = (method, path, body) => handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  const err = async (res) => [res.status, (await res.json()).error];
  const concepts = ['Synthetic staged concept one', 'Synthetic staged concept two'].map((label, i) => ({ conceptKey: 'nmc-concept:' + String(i).padStart(16, 'a'), existingConceptId: null, document: docOf(label), linkedCodes: [], reviewFlags: [] }));
  const staged = { schemaVersion: 1, batchId: 'nmc-inventory-test-concepts-v1-p1-20261209', subjectId: 'physiology', counts: { concepts: 2, newConcepts: 2, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  const text = JSON.stringify(staged); const sha = createHash('sha256').update(text).digest('hex');
  await d1.prepare('INSERT INTO content_concept_staged_batches (batch_id, batch_sha256, document, staged_by) VALUES (?, ?, ?, ?)').bind(staged.batchId, sha, text, ADMIN).run();
  await d1.prepare('INSERT INTO content_concept_staged_batches (batch_id, batch_sha256, document, staged_by) VALUES (?, ?, ?, ?)').bind('nmc-inventory-tampered-v1', 'a'.repeat(64), text, ADMIN).run();

  const list = await (await call('GET', '/nmc-preview/staged-batches')).json();
  assert.deepEqual(list.batches.map((b) => b.batchId), ['nmc-inventory-tampered-v1', staged.batchId]);
  assert.deepEqual(await err(await call('GET', '/nmc-preview/staged-batches?x=1')), [400, 'batch_invalid']);
  assert.equal((await (await call('GET', '/nmc-preview/batch')).json()).batchId, pilot.batchId, 'pinned batch stays the default');
  const one = await (await call('GET', `/nmc-preview/batch?batchId=${staged.batchId}`)).json();
  assert.equal(one.batchId, staged.batchId); assert.equal(one.concepts.length, 2); assert.equal(one.acceptance, null);
  assert.deepEqual(await err(await call('GET', '/nmc-preview/batch?batchId=nmc-missing')), [404, 'batch_not_found']);
  assert.deepEqual(await err(await call('GET', '/nmc-preview/batch?batchId=nmc-inventory-tampered-v1')), [409, 'batch_digest_mismatch']);
  assert.deepEqual(await err(await call('GET', '/nmc-preview/batch?batchId=BAD')), [400, 'batch_invalid']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/batch-accept', { batchId: 'nmc-missing', requestId: crypto.randomUUID(), reviewNotes: NOTES, attested: true })), [400, 'batch_accept_invalid']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/batch-accept', { batchId: staged.batchId, requestId: crypto.randomUUID(), reviewNotes: NOTES, attested: false })), [400, 'batch_accept_invalid']);
  const ok = await (await call('POST', '/nmc-preview/batch-accept', { batchId: staged.batchId, requestId: crypto.randomUUID(), reviewNotes: NOTES, attested: true })).json();
  assert.equal(ok.status, 'batch_accepted'); assert.equal(ok.items, 2);
  assert.equal((await (await call('GET', `/nmc-preview/batch?batchId=${staged.batchId}`)).json()).acceptance.status, 'batch_accepted');
  const after = await (await call('GET', '/nmc-preview/staged-batches')).json();
  assert.equal(after.batches.find((b) => b.batchId === staged.batchId).items, 2);
  assert.equal((await (await call('GET', '/nmc-preview/batch')).json()).acceptance, null, 'pinned batch untouched');
});

test('ADR-194: Admin stages a batch by upload; idempotent, conflict-safe, then acceptable', async () => {
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const call = (method, path, body) => handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  const err = async (res) => [res.status, (await res.json()).error];
  const concepts = ['Uploaded concept one', 'Uploaded concept two'].map((label, i) => ({ conceptKey: 'nmc-concept:' + String(i).padStart(16, 'b'), existingConceptId: null, document: docOf(label), linkedCodes: [], reviewFlags: [] }));
  const batch = { schemaVersion: 1, batchId: 'nmc-inventory-upload-v1', subjectId: 'physiology', counts: { concepts: 2, newConcepts: 2, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  const first = await call('POST', '/nmc-preview/staged-batches', { batch });
  assert.equal(first.status, 201); const r1 = await first.json(); assert.equal(r1.status, 'batch_staged'); assert.equal(r1.concepts, 2);
  assert.equal((await (await call('POST', '/nmc-preview/staged-batches', { batch })).json()).status, 'batch_already_staged');
  assert.deepEqual(await err(await call('POST', '/nmc-preview/staged-batches', { batch: { ...batch, concepts: concepts.slice(0, 1), counts: { ...batch.counts, concepts: 1, newConcepts: 1 } } })), [409, 'batch_id_conflict']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/staged-batches', { batch: { ...batch, batchId: 'x2', learnerActivation: true } })), [400, 'batch_invalid']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/staged-batches', { batch, extra: 1 })), [400, 'batch_invalid']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/staged-batches', { batch: { nope: 1 } })), [400, 'batch_invalid']);
  const got = await (await call('GET', `/nmc-preview/batch?batchId=${batch.batchId}`)).json();
  assert.equal(got.batchId, batch.batchId);
  const ok = await (await call('POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: NOTES, attested: true })).json();
  assert.equal(ok.status, 'batch_accepted');
  assert.deepEqual(await err(await call('POST', '/nmc-preview/staged-batches', { batch })), [409, 'batch_already_accepted']);
});

test('ADR-195: prerequisite drafts upload validates ids, refuses cycles, and reads per concept', async () => {
  const d1 = await contentFixture();
  const pilot = validateBatch(JSON.parse(readFileSync('docs/evidence/2026-11-16-nmc-physiology-concept-batch-v3.json', 'utf8')));
  const deps = { db: d1, allowedOrigins: allowedOriginSet(''), now: () => NOW, authenticate: async () => ({ userId: ADMIN, aal: 'aal2', enrollmentRecommended: false }),
    foundationData: async () => ({ pack: { objectives: [] } }), nmcBatch: async () => ({ batch: pilot, sha256: 'f'.repeat(64), isRevision: false }) };
  const call = (method, path, body) => handleContentRequest(new Request(`https://w.example/functions/v1/owner-api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body) }), deps);
  const err = async (res) => [res.status, (await res.json()).error];
  const concepts = ['Prereq alpha', 'Prereq beta', 'Prereq gamma'].map((label, i) => ({ conceptKey: 'nmc-concept:' + String(i).padStart(16, 'c'), existingConceptId: null, document: docOf(label), linkedCodes: [], reviewFlags: [] }));
  const batch = { schemaVersion: 1, batchId: 'nmc-prereq-test-v1', subjectId: 'physiology', counts: { concepts: 3, newConcepts: 3, reusedAcceptedIdentities: 0, objectives: 0 }, learnerActivation: false, clinicalApproval: false, concepts, objectives: [] };
  await call('POST', '/nmc-preview/staged-batches', { batch });
  const acc = await (await call('POST', '/nmc-preview/batch-accept', { batchId: batch.batchId, requestId: crypto.randomUUID(), reviewNotes: NOTES, attested: true })).json();
  const [a, b, c] = acc.receipts.map((r) => r.conceptId);
  assert.ok(a && b && c);
  const ok = await (await call('POST', '/nmc-preview/prerequisite-drafts', { source: 'test v1', links: [
    { prerequisiteConceptId: a, conceptId: b, strength: 'essential', reason: 'Alpha first.' },
    { prerequisiteConceptId: b, conceptId: c, strength: 'helpful', reason: 'Beta then gamma.' }] })).json();
  assert.equal(ok.status, 'prerequisites_staged'); assert.equal(ok.links, 2);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/prerequisite-drafts', { source: 'x', links: [{ prerequisiteConceptId: c, conceptId: a, strength: 'helpful', reason: 'Loop.' }] })), [409, 'prerequisites_cycle']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/prerequisite-drafts', { source: 'x', links: [{ prerequisiteConceptId: a, conceptId: 'C-00000000-0000-4000-8000-000000000000', strength: 'helpful', reason: 'Unknown.' }] })), [400, 'prerequisites_unknown_concepts']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/prerequisite-drafts', { source: 'x', links: [{ prerequisiteConceptId: a, conceptId: a, strength: 'helpful', reason: 'Self.' }] })), [400, 'prerequisites_invalid']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/prerequisite-drafts', { source: 'x', links: [{ prerequisiteConceptId: a, conceptId: b, strength: 'maybe', reason: 'Bad.' }] })), [400, 'prerequisites_invalid']);
  const view = await (await call('GET', '/nmc-preview/prerequisite-drafts?q=prereq%20beta')).json();
  assert.equal(view.total, 2); assert.equal(view.concept.label, 'Prereq beta');
  assert.deepEqual(view.concept.after.map((x) => x.label), ['Prereq alpha']); assert.deepEqual(view.concept.leadsTo.map((x) => x.label), ['Prereq gamma']);
  assert.equal((await (await call('GET', '/nmc-preview/prerequisite-drafts?q=nothing')).json()).concept, null);
  assert.equal((await (await call('POST', '/nmc-preview/prerequisite-drafts', { source: 'test v2', links: [{ prerequisiteConceptId: a, conceptId: b, strength: 'helpful', reason: 'Re-upload replaces.' }] })).json()).links, 1);
  assert.equal((await (await call('GET', '/nmc-preview/prerequisite-drafts')).json()).total, 2);
  // ADR-197 parents
  assert.equal((await (await call('POST', '/nmc-preview/parent-drafts', { source: 'p v1', links: [{ conceptId: b, parentConceptId: a }, { conceptId: c, parentConceptId: b }] })).json()).links, 2);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/parent-drafts', { source: 'x', links: [{ conceptId: a, parentConceptId: c }] })), [409, 'parents_cycle']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/parent-drafts', { source: 'x', links: [{ conceptId: a, parentConceptId: a }] })), [400, 'parents_invalid']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/parent-drafts', { source: 'x', links: [{ conceptId: a, parentConceptId: 'C-00000000-0000-4000-8000-000000000000' }] })), [400, 'parents_unknown_concepts']);
  const pv = (await (await call('GET', '/nmc-preview/prerequisite-drafts?q=prereq%20beta')).json()).concept;
  assert.equal(pv.parent.label, 'Prereq alpha'); assert.deepEqual(pv.children.map((x) => x.label), ['Prereq gamma']);
  assert.equal((await (await call('POST', '/nmc-preview/parent-drafts', { source: 'p v2', links: [{ conceptId: c, parentConceptId: a }] })).json()).links, 1);
  assert.deepEqual((await (await call('GET', '/nmc-preview/prerequisite-drafts?q=prereq%20alpha')).json()).concept.children.map((x) => x.label).sort(), ['Prereq beta', 'Prereq gamma']);
  // ADR-199 recalled question pilot
  const q1 = sampleDoc({ questionImages: [], concepts: [{ conceptId: a, role: 'primary', fit: 'exact', testedPoint: 'x' }, { conceptId: b, role: 'secondary', fit: 'contains', testedPoint: null }] });
  const q2 = sampleDoc({ id: 'UPYQ-1111111111aaaaaaaaaa', concepts: [{ conceptId: a, role: 'primary', fit: 'contains', testedPoint: null }], enrichment: { ...q1.enrichment, keyCheck: 'disagrees', keyCheckReason: 'Two options true.' } });
  const up = await (await call('POST', '/nmc-preview/recalled-questions', { source: 'pilot v1', questions: [q1, q2] })).json();
  assert.deepEqual([up.questions, up.eligible], [2, 1]);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/recalled-questions', { source: 'x', questions: [{ ...q1, label: 'Official 2021' }] })), [400, 'recalled_questions_invalid']);
  assert.deepEqual(await err(await call('POST', '/nmc-preview/recalled-questions', { source: 'x', questions: [sampleDoc({ concepts: [{ conceptId: 'C-00000000-0000-4000-8000-000000000000', role: 'primary', fit: 'exact', testedPoint: null }] })] })), [400, 'recalled_questions_unknown_concepts']);
  assert.deepEqual((await (await call('GET', '/nmc-preview/recalled-questions')).json()).subjects, [{ subject: 'Anaesthesia', total: 2, eligible: 1 }]);
  const listed = (await (await call('GET', '/nmc-preview/recalled-questions?subject=Anaesthesia')).json()).questions;
  assert.deepEqual(listed.map((x) => [x.eligible, x.concept]), [[true, 'Prereq alpha'], [false, 'Prereq alpha']]);
  const one = (await (await call('GET', '/nmc-preview/recalled-questions?id=' + q1.id)).json()).question;
  assert.equal(one.askedWithConcept, 2); assert.equal(one.concepts.find((x) => x.role === 'secondary').label, 'Prereq beta'); assert.equal(one.practiceEligible, true);
  // ADR-257: changed content/source for an existing recalled ID is a conflict,
  // not the older destructive replace behavior. Original link rows remain intact.
  const conflict = await call('POST', '/nmc-preview/recalled-questions', { source: 'pilot v2', questions: [{ ...q1, concepts: [{ conceptId: b, role: 'primary', fit: 'exact', testedPoint: null }] }] });
  assert.deepEqual(await err(conflict), [409, 'recalled_questions_conflict']);
  const preserved = (await (await call('GET', '/nmc-preview/recalled-questions?id=' + q1.id)).json()).question;
  assert.equal(preserved.concepts.length, 2);
  assert.equal(preserved.concepts.find(x => x.role === 'primary').label, 'Prereq alpha');
  assert.equal((await call('GET', '/nmc-preview/recalled-questions?id=UPYQ-ffffffffffffffffffff')).status, 404);
});
