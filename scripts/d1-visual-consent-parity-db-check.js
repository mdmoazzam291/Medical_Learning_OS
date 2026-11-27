// Parity check (ADR-174): visual interaction evidence and retention-probe consent on Postgres (the
// full repo migration chain) and on D1 (src/adapters/d1-visual-consent.js). Same calls on both;
// results, error messages and stored rows match. Clock fields are compared for presence only.
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-visual-consent-parity-db-check.js
import assert from 'node:assert/strict';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { migratedPg } from '../tests/helpers/pg-migration-chain.js';
import { recordVisualInteraction, retentionConsent, recordRetentionConsent, StudyEvidenceError } from '../src/adapters/d1-visual-consent.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = await migratedPg(PGlite);
const A = '0a000000-0000-4000-8000-00000000000a'; const B = '0b000000-0000-4000-8000-00000000000b';
const S = '5e000000-0000-4000-8000-000000000001'; const SB = '5e000000-0000-4000-8000-000000000002';
const QV = 'q:visual-1@1'; const QV2 = 'q:visual-2@1'; const MEDIA = 'm:cxr-1@1'; const MEDIA2 = 'm:cxr-2@1'; const CONCEPT = 'c:pneumothorax'; const ANN = 'a:cxr-1-apex@1';

const sha = 'd'.repeat(64);
const asset = (id) => [id, id.split('@')[0], 1, 'radiology', 'image/png', sha, 800, 600, `ref/${id}`, '{"kind":"fixture"}', 'fixture evidence', '{"state":"fixture"}'];
const assetSql = (p) => `insert into ${p}content_media_assets (media_asset_version_id, media_asset_id, version, modality, mime_type, content_sha256, width, height, delivery_ref, source, diagnosis_evidence, review) values (${p ? '$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12' : '?,?,?,?,?,?,?,?,?,?,?,?'})`;
const annotation = [ANN, 'a:cxr-1-apex', 1, MEDIA, 'bbox', '{"x":0.1,"y":0.1,"w":0.2,"h":0.2}', 'Apex', CONCEPT, 'fixture-author', '{"state":"fixture"}'];
const annSql = (p) => `insert into ${p}content_media_annotations (annotation_version_id, annotation_id, version, media_asset_version_id, kind, geometry, label, concept_id, author_id, review) values (${p ? '$1,$2,$3,$4,$5,$6,$7,$8,$9,$10' : '?,?,?,?,?,?,?,?,?,?'})`;
const links = [[QV, MEDIA, 'prompt', 0, true], [QV2, MEDIA2, 'explanation', 0, false]];
const linkSql = (p) => `insert into ${p}content_question_media_links (question_version_id, media_asset_version_id, role, display_order, blind_first_look) values (${p ? '$1,$2,$3,$4,$5' : '?,?,?,?,?'})`;
const sessions = [[S, A, JSON.stringify([QV, QV2])], [SB, B, JSON.stringify([QV])]];

await pg.exec('set session_replication_role = replica');
for (const u of [A, B]) await pg.query('insert into auth.users(id) values ($1)', [u]);
for (const m of [MEDIA, MEDIA2]) await pg.query(assetSql('public.'), asset(m));
await pg.query(annSql('public.'), annotation);
for (const l of links) await pg.query(linkSql('public.'), l);
for (const [id, l, q] of sessions) await pg.query("insert into public.study_sessions(id, learner_id, question_version_ids, question_started_at) values ($1,$2,$3,'2026-11-27T09:00:00Z')", [id, l, q]);
await pg.exec('set session_replication_role = origin');

const d1 = createD1({ guards: false });
for (const m of [MEDIA, MEDIA2]) d1.raw.prepare(assetSql('')).run(...asset(m));
d1.raw.prepare(annSql('')).run(...annotation);
for (const l of links) d1.raw.prepare(linkSql('')).run(...l.slice(0, 4), l[4] ? 1 : 0);
for (const [id, l, q] of sessions) d1.raw.prepare("INSERT INTO study_sessions (id, learner_id, question_version_ids, question_started_at) VALUES (?, ?, ?, '2026-11-27T09:00:00.000Z')").run(id, l, q);
const protocols = (await pg.query('select protocol_id, protocol_version, status, protocol_body::text body, protocol_sha256, preregistered_at from public.study_retention_probe_protocols')).rows;
for (const p of protocols) d1.raw.prepare('INSERT INTO study_retention_probe_protocols (protocol_id, protocol_version, status, protocol_body, protocol_sha256, preregistered_at) VALUES (?, ?, ?, ?, ?, ?)')
  .run(p.protocol_id, p.protocol_version, p.status, p.body, p.protocol_sha256, new Date(p.preregistered_at).toISOString());
d1.applyGuards();
assert.ok(protocols.some((p) => p.protocol_id === 'retention-probe-feasibility-v1' && p.status === 'preregistered'), 'the migrations seed the preregistered protocol');
const PROTOCOL_SHA = protocols.find((p) => p.protocol_id === 'retention-probe-feasibility-v1').protocol_sha256;

let checks = 0; let tick = Date.parse('2026-11-27T10:00:00Z');
const clock = () => new Date((tick += 1000));
const ids = []; const newId = () => ids.shift() ?? crypto.randomUUID();
const CLOCK_KEYS = /^(recordedAt|lastDecisionAt)$/;
const strip = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, CLOCK_KEYS.test(k) ? (v === null ? null : 'set') : strip(v)])) : x);
async function both(label, pgCall, d1Call) {
  let pgOut; let pgErr = null; let d1Out; let d1Err = null;
  try { pgOut = await pgCall(); } catch (e) { pgErr = e.message; }
  if (!pgErr && typeof pgOut?.consentEventId === 'string') ids.push(pgOut.consentEventId);
  try { d1Out = await d1Call(); } catch (e) { if (!(e instanceof StudyEvidenceError)) throw e; d1Err = e.code; }
  ids.length = 0;
  // Errors Postgres raises by name must be raised by the same name; casts and constraint failures by any name.
  const named = pgErr && /^(visual_|invalid_retention|retention_probe_)/.test(pgErr);
  assert.equal(d1Err === null, pgErr === null, `${label}: error (postgres: ${pgErr ?? 'ok'}, d1: ${d1Err ?? 'ok'})`);
  if (named) assert.equal(d1Err, pgErr, `${label}: error name`);
  if (!pgErr) assert.deepEqual(strip(d1Out), strip(pgOut), `${label}: result`);
  checks += 1;
  return pgOut;
}
const rpc = async (sql, params) => (await pg.query(`select ${sql} r`, params)).rows[0].r;

// ---- visual interactions ----
const event = (over = {}) => ({ schemaVersion: 1, eventName: 'media.interaction.completed', eventId: crypto.randomUUID(), learnerId: A, sessionId: S, attemptId: 'attempt-1',
  questionVersionId: QV, conceptId: CONCEPT, mediaAssetVersionId: MEDIA, taskType: 'detection', occurredAt: '2026-11-27T09:30:00.000Z', latencyMs: 4200,
  response: { selectedConceptId: CONCEPT, text: null, geometry: null }, evaluation: { outcome: 'correct', targetConceptId: CONCEPT, localizationIoU: null, matchedAnnotationVersionId: null },
  helpUsed: false, interventionRef: null, ...over });
const visual = (label, learner, ev) => both(label, () => rpc('public.study_record_visual_interaction($1,$2)', [learner, ev === undefined ? null : JSON.stringify(ev)]),
  () => recordVisualInteraction(d1, { learner, event: ev === undefined ? null : ev, now: clock() }));
const first = event();
await visual('detection', A, first);
await visual('same event again', A, first);
await visual('same id, different event', A, { ...first, latencyMs: 4300 });
await visual('same id, other learner', B, { ...first, learnerId: B, sessionId: SB });
await visual('no learner', null, event());
await visual('no event', A, undefined);
await visual('event is an array', A, [1]);
const { helpUsed, ...missing } = event();
await visual('a key is missing', A, missing);
await visual('an extra key', A, { ...event(), extra: 1 });
await visual('wrong schema version', A, event({ schemaVersion: 2 }));
await visual('schema version as text', A, event({ schemaVersion: '1' }));
await visual('schema version null', A, event({ schemaVersion: null }));
await visual('wrong event name', A, event({ eventName: 'other' }));
await visual('another learner id', A, event({ learnerId: B }));
await visual('event id not a v4 uuid', A, event({ eventId: 'abc' }));
await visual('session id upper case', A, event({ sessionId: S.toUpperCase() }));
await visual('blank attempt id', A, event({ attemptId: '   ' }));
await visual('attempt id too long', A, event({ attemptId: 'x'.repeat(241) }));
await visual('bad question id', A, event({ questionVersionId: 'bad id!' }));
await visual('bad task', A, event({ taskType: 'guessing' }));
await visual('null task', A, event({ taskType: null }));
await visual('bad timestamp', A, event({ occurredAt: 'whenever' }));
await visual('timestamp word', A, event({ occurredAt: 'yesterday' }));
await visual('null timestamp', A, event({ occurredAt: null }));
await visual('latency as text', A, event({ latencyMs: '42' }));
await visual('negative latency', A, event({ latencyMs: -1 }));
await visual('fractional latency', A, event({ latencyMs: 1.5 }));
await visual('latency over an hour', A, event({ latencyMs: 3600001 }));
await visual('help used as text', A, event({ helpUsed: 'no' }));
await visual('intervention ref', A, event({ interventionRef: 'hint:1' }));
await visual('blank intervention ref', A, event({ interventionRef: '  ' }));
await visual('intervention ref number', A, event({ interventionRef: 5 }));
await visual('response missing a key', A, event({ response: { selectedConceptId: CONCEPT, text: null } }));
await visual('evaluation not an object', A, event({ evaluation: 'correct' }));
await visual('bad outcome', A, event({ evaluation: { outcome: 'maybe', targetConceptId: CONCEPT, localizationIoU: null, matchedAnnotationVersionId: null } }));
await visual('outcome null', A, event({ evaluation: { outcome: null, targetConceptId: CONCEPT, localizationIoU: null, matchedAnnotationVersionId: null } }));
await visual('target concept differs', A, event({ evaluation: { outcome: 'correct', targetConceptId: 'c:other', localizationIoU: null, matchedAnnotationVersionId: null } }));
await visual('IoU on detection', A, event({ evaluation: { outcome: 'correct', targetConceptId: CONCEPT, localizationIoU: 0.5, matchedAnnotationVersionId: ANN } }));
const loc = (over = {}, geometry = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }) => event({ taskType: 'localization', response: { selectedConceptId: null, text: null, geometry },
  evaluation: { outcome: 'partial', targetConceptId: CONCEPT, localizationIoU: 0.62, matchedAnnotationVersionId: ANN, ...over } });
await visual('localization', A, loc());
await visual('localization without geometry', A, loc({}, null));
await visual('localization geometry is a list', A, loc({}, [1, 2]));
await visual('IoU as text', A, loc({ localizationIoU: '0.5' }));
await visual('IoU above 1', A, loc({ localizationIoU: 1.5 }));
await visual('IoU without annotation', A, loc({ matchedAnnotationVersionId: null }));
await visual('localization without IoU', A, loc({ localizationIoU: null, matchedAnnotationVersionId: null }));
await visual('unknown annotation', A, loc({ matchedAnnotationVersionId: 'a:none@1' }));
await visual('annotation for another concept', A, event({ conceptId: 'c:other', evaluation: { outcome: 'correct', targetConceptId: 'c:other', localizationIoU: null, matchedAnnotationVersionId: ANN } }));
await visual('annotation on detection', A, event({ evaluation: { outcome: 'incorrect', targetConceptId: CONCEPT, localizationIoU: null, matchedAnnotationVersionId: ANN } }));
await visual('question not in the session', A, event({ questionVersionId: 'q:elsewhere@1' }));
await visual("another learner's session", A, event({ sessionId: SB }));
await visual('unknown session', A, event({ sessionId: '5e000000-0000-4000-8000-0000000000ff' }));
await visual('media is not a prompt', A, event({ questionVersionId: QV2, mediaAssetVersionId: MEDIA2 }));
await visual('media not linked', A, event({ mediaAssetVersionId: MEDIA2 }));
await visual('B in own session', B, event({ learnerId: B, sessionId: SB, taskType: 'description' }));

// ---- retention-probe consent ----
const status = (label, learner) => both(label, () => rpc('public.study_retention_probe_learner_consent_v1($1)', [learner]), () => retentionConsent(d1, { learner }));
const decide = (label, learner, decision, protocolSha = PROTOCOL_SHA, attestation = 'retention-probe-learner-consent-v1') => both(label,
  () => rpc('public.record_retention_probe_learner_consent_v1($1,$2,$3,$4)', [learner, decision, protocolSha, attestation]),
  () => recordRetentionConsent(d1, { learner, decision, protocolSha256: protocolSha, attestationVersion: attestation, now: clock(), newId }));
await status('consent: not decided', A);
await decide('opt in', A, 'opt_in');
await status('consent: opted in', A);
await decide('opt in again keeps the event', A, 'opt_in');
await decide('withdraw', A, 'withdraw');
await status('consent: withdrawn', A);
await decide('opt in once more', A, 'opt_in');
await status('consent: opted in again', A);
await decide('bad decision', A, 'maybe');
await decide('null decision', A, null);
await decide('bad attestation', A, 'opt_in', PROTOCOL_SHA, 'v0');
await decide('null attestation', B, 'opt_in', PROTOCOL_SHA, null);
await decide('protocol changed', A, 'opt_in', 'e'.repeat(64));
await decide('null protocol hash', B, 'withdraw', null);
await status('consent: B', B);
await status('consent: no learner', null);

const cmp = async (label, pgSql, d1Sql) => { assert.deepEqual(d1.raw.prepare(d1Sql).all().map((r) => ({ ...r })), (await pg.query(pgSql)).rows, label); checks += 1; };
// 'yesterday' resolves against each side's own clock, so that row's time is left out.
await cmp('visual events', "select id::text, learner_id::text, session_id::text, interaction_attempt_id, question_version_id, concept_id, media_asset_version_id, task_type, case when event->>'occurredAt' = 'yesterday' then null else to_char(occurred_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"') end occurred_at, event::text from public.study_visual_interaction_events order by id",
  "SELECT id, learner_id, session_id, interaction_attempt_id, question_version_id, concept_id, media_asset_version_id, task_type, CASE WHEN json_extract(event, '$.occurredAt') = 'yesterday' THEN NULL ELSE occurred_at END AS occurred_at, event FROM study_visual_interaction_events ORDER BY id");
await cmp('consent events', 'select id::text, learner_id::text, protocol_id, protocol_sha256, decision, attestation_version from public.study_retention_probe_consent_events order by id',
  'SELECT id, learner_id, protocol_id, protocol_sha256, decision, attestation_version FROM study_retention_probe_consent_events ORDER BY id');
console.log(`d1 visual and consent parity: ${checks} comparisons match`);
