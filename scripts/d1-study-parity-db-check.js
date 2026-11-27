// Parity check (ADR-169): study sessions, answers, the request quota and feature entitlements.
// Postgres side = the whole repo migration chain (bodies equal to production, checked
// 2026-11-27 with comments and layout removed), so the real triggers run: the presentation
// binding, the trust stamp and the append-only guard. D1 side = src/adapters/d1-study.js.
// Each call is made on both; results, errors and the stored rows must match.
// Run: PGLITE_MODULE_URL=file://…/pglite/dist/index.js node scripts/d1-study-parity-db-check.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createD1 } from '../tests/helpers/d1-sqlite.js';
import { migratedPg } from '../tests/helpers/pg-migration-chain.js';
import { catalogLoadStatements, runStatements } from '../src/adapters/d1-catalog.js';
import { pgJsonbText } from '../src/domain/pg-jsonb.js';
import { startSession, recordAttempt, advanceSession, cancelSession, requestQuota, featureEntitlements, featureAllowed, rebuildRevisionState, recordScheduleDecision, recordRecommendationTransport, recordAnswerConfidence, mediaPrompt, adminStatus, StudyError } from '../src/adapters/d1-study.js';

const { PGlite } = await import(process.env.PGLITE_MODULE_URL || '@electric-sql/pglite');
const pg = await migratedPg(PGlite);

// ---- shared fixture: three questions, metadata, learners, flags ----
const draft = JSON.parse(await readFile(new URL('../data/content-draft.json', import.meta.url), 'utf8'));
const base = draft.questions[0];
const clone = (n) => ({ ...structuredClone(base), questionId: `${base.questionId}-${n}`, questionVersionId: `${base.questionId}-${n}@1` });
const body = { ...draft, questions: [base, clone(2), clone(3)] };
const [Q1, Q2, Q3] = body.questions.map((q) => q.questionVersionId);
const A = '0a000000-0000-4000-8000-00000000000a'; const B = '0b000000-0000-4000-8000-00000000000b';
const C = '0c000000-0000-4000-8000-00000000000c'; const ADMIN = '0d000000-0000-4000-8000-00000000000d';
const sid = (n) => `5e55${String(n).padStart(4, '0')}-0000-4000-8000-000000000000`;
const intelligence = { sourceQuestionVersionId: Q1, primaryTask: 'identify', qualifiers: ['q-a'], reasoningOperations: ['op-1'],
  derivatives: [{ representation: 'revision-cue', variantId: 'cue-1', version: 2, stem: 'Cue stem', sourceQuestionVersionId: Q1 }, { representation: 'variant', variantId: 'v-2' }, 5] };
const metadata = [
  { question_id: base.questionId, origins: [{ kind: 'platform', platformId: 'medretica-qbank-s1' }], intelligence },
  { question_id: clone(3).questionId, origins: [{ kind: 'author' }], intelligence: { sourceQuestionVersionId: 'older@0', primaryTask: 'x' } },
];

await pg.query('update public.study_catalog set body = $1, version = 7 where id = 1', [body]);
await pg.exec("set session_replication_role = replica");
for (const u of [A, B, C, ADMIN]) await pg.query('insert into auth.users(id) values ($1)', [u]);
for (const m of metadata) await pg.query("insert into public.content_library_question_metadata(question_id, origins, classification, intelligence) values ($1, $2, '{}', $3)", [m.question_id, JSON.stringify(m.origins), JSON.stringify(m.intelligence)]);
await pg.query("insert into public.content_admin_account(singleton, admin_user_id, bootstrap_source) values (true, $1, 'parity')", [ADMIN]);
await pg.query("insert into public.owner_learner_access_state(learner_id, beta_access_until, updated_by) values ($1, now() + interval '1 day', $2)", [B, ADMIN]);
await pg.query("insert into public.owner_feature_flags(feature_key, audience, description, mapped_surface) values ('all_feature','all','All','x'),('beta_feature','beta','Beta','y'),('off_feature','off','Off','z')");
await pg.exec("set session_replication_role = origin");

const d1 = createD1({ guards: false });
await runStatements(d1, catalogLoadStatements(body, { version: 7, updatedAt: '2026-11-27T00:00:00.000Z' }));
d1.applyGuards();
const seed = (sql, ...p) => { d1.raw.exec('PRAGMA foreign_keys = OFF;'); try { d1.raw.prepare(sql).run(...p); } finally { d1.raw.exec('PRAGMA foreign_keys = ON;'); } };
for (const m of metadata) seed("INSERT INTO content_library_question_metadata (question_id, origins, classification, intelligence) VALUES (?, ?, '{}', ?)", m.question_id, pgJsonbText(m.origins), pgJsonbText(m.intelligence));
seed("INSERT INTO content_admin_account (singleton, admin_user_id, bootstrap_source) VALUES (1, ?, 'parity')", ADMIN);
seed('INSERT INTO owner_learner_access_state (learner_id, beta_access_until, updated_by) VALUES (?, ?, ?)', B, new Date(Date.now() + 86400000).toISOString(), ADMIN);
for (const f of (await pg.query('select feature_key, audience, description, mapped_surface from public.owner_feature_flags')).rows) {
  seed('INSERT INTO owner_feature_flags (feature_key, audience, description, mapped_surface) VALUES (?, ?, ?, ?)', f.feature_key, f.audience, f.description, f.mapped_surface);
}

// ---- compare one call ----
let checks = 0;
const volatile = (k) => /^(retryAfterSeconds|createdAt|recordedAt)$/.test(k);
// IDs Postgres generates (gen_random_uuid) are handed to the D1 side, so rows compare exactly.
const ids = []; const newId = () => ids.shift() ?? crypto.randomUUID();
const takeId = (out) => { if (out && typeof out === 'object' && typeof (out.id ?? out.transportEventId) === 'string') ids.push(out.id ?? out.transportEventId); };
const norm = (v) => JSON.parse(JSON.stringify(v ?? null, (k, x) => (volatile(k) ? 'V' : x)));
async function both(label, pgCall, d1Call, check) {
  let pgOut; let pgErr = null; let d1Out; let d1Err = null;
  try { pgOut = await pgCall(); takeId(pgOut); } catch (e) { pgErr = 'raised'; pgOut = e.message; }
  try { d1Out = await d1Call(); } catch (e) { if (!(e instanceof StudyError)) throw e; d1Err = 'raised'; }
  ids.length = 0;
  assert.equal(d1Err, pgErr, `${label}: error (postgres: ${pgErr ? pgOut : 'ok'})`);
  if (!pgErr) assert.deepEqual(norm(d1Out), norm(pgOut), `${label}: result`);
  if (check && !pgErr) check(pgOut, d1Out);
  checks += 1;
  return pgOut;
}
const rpc = async (sql, params) => (await pg.query(`select ${sql} r`, params)).rows[0].r;

const start = (label, learner, id, ids) => both(label,
  () => rpc('public.study_start_session($1,$2,$3,$4)', [learner, id, JSON.stringify(ids), '2026-11-27T10:00:00Z']),
  () => startSession(d1, { learner, id, ids, started: '2026-11-27T10:00:00Z' }));
function answerInput(learner, session, position, qv, option, over = {}) {
  const event = { schemaVersion: 1, type: 'question.answered', eventId: crypto.randomUUID(), learnerId: learner, questionVersionId: qv, conceptId: 'demo', occurredAt: '2026-11-27T10:00:05.000Z', correct: option === base.answerOptionId, durationMs: 5000, ...over.event };
  const receipt = { event, selectedOptionId: option, answerOptionId: base.answerOptionId, explanation: 'e', sources: [], catalogVersion: 7, teachingDecision: null, teaching: null, presentation: 'client-value-overridden', ...over.receipt };
  return { learner, session, requestKey: over.requestKey ?? `req-${crypto.randomUUID()}`, position, option, event, receipt };
}
const answer = (label, i) => both(label,
  () => rpc('public.study_record_attempt($1,$2,$3,$4,$5,$6,$7)', [i.learner, i.session, i.requestKey, i.position, i.option, JSON.stringify(i.event), JSON.stringify(i.receipt)]),
  () => recordAttempt(d1, i));
const advance = (label, learner, session, position) => both(label,
  () => rpc('public.study_advance_session($1,$2,$3,$4)', [learner, session, position, '2026-11-27T10:01:00Z']),
  () => advanceSession(d1, { learner, session, position, started: '2026-11-27T10:01:00Z' }));
const cancel = (label, learner, session) => both(label,
  () => rpc('public.study_cancel_session($1,$2)', [learner, session]), () => cancelSession(d1, { learner, session }));

// ---- sessions and answers ----
const [OPT_RIGHT, OPT_WRONG] = base.options.map((o) => o.optionId);
await start('start A', A, sid(1), [Q1, Q2, Q3]);
assert.equal((await start('start A again returns the open session', A, sid(2), [Q2])).id, sid(1));
await start('start: too many questions', B, sid(90), Array.from({ length: 51 }, () => Q1));
await start('start: empty list', B, sid(91), []);
await start('start: bad session id', B, 'not-a-uuid', [Q1]);
await answer('answer: unknown session', answerInput(A, sid(99), 0, Q1, OPT_RIGHT));
await answer('answer: wrong position', answerInput(A, sid(1), 1, Q2, OPT_RIGHT));
await answer('answer: catalog changed', answerInput(A, sid(1), 0, Q1, OPT_RIGHT, { receipt: { catalogVersion: 6 } }));
await answer('answer: catalog version not an integer', answerInput(A, sid(1), 0, Q1, OPT_RIGHT, { receipt: { catalogVersion: '7.0' } }));
await answer('answer: catalog version as padded text passes the cast', answerInput(A, sid(1), 0, Q1, OPT_RIGHT, { receipt: { catalogVersion: ' 7 ' }, event: { learnerId: B } }));
await answer('answer: wrong question', answerInput(A, sid(1), 0, Q2, OPT_RIGHT));
await answer('answer: wrong type', answerInput(A, sid(1), 0, Q1, OPT_RIGHT, { event: { type: 'question.viewed' } }));
await answer('answer: schemaVersion 1.0', answerInput(A, sid(1), 0, Q1, OPT_RIGHT, { event: { schemaVersion: 1.5 } }));
const mismatch = answerInput(A, sid(1), 0, Q1, OPT_RIGHT); mismatch.receipt.event = { ...mismatch.event, correct: false };
await answer('answer: receipt event differs', mismatch);
const optionMismatch = answerInput(A, sid(1), 0, Q1, OPT_RIGHT); optionMismatch.receipt.selectedOptionId = OPT_WRONG;
await answer('answer: receipt option differs', optionMismatch);
await answer('answer: bad event id', answerInput(A, sid(1), 0, Q1, OPT_RIGHT, { event: { eventId: 'nope' } }));
await answer('answer: option fails the column check', answerInput(A, sid(1), 0, Q1, 'bad option!'));
const first = answerInput(A, sid(1), 0, Q1, OPT_RIGHT);
first.receipt.event = { ...first.event, durationMs: 5000 }; // same value; jsonb compares numerically
const firstReceipt = await answer('answer Q1 (metadata, revision cue, key-unverified)', first);
assert.deepEqual(firstReceipt.receipt.revisionCues, [{ variantId: 'cue-1', version: 2, stem: 'Cue stem' }]);
await answer('answer: idempotent retry', first);
await answer('answer: conflicting retry', { ...first, option: OPT_WRONG });
await answer('answer: slot already answered', answerInput(A, sid(1), 0, Q1, OPT_WRONG));
await advance('advance: not found', A, sid(99), 0);
await advance('advance: stale', A, sid(1), 4);
await advance('advance 0', A, sid(1), 0);
await advance('advance 0 again (idempotent)', A, sid(1), 0);
await advance('advance 1 before an answer', A, sid(1), 1);
await answer('answer Q2 with an upper-case event id', answerInput(A, sid(1), 1, Q2, OPT_WRONG, { event: { eventId: crypto.randomUUID().toUpperCase() } }));
await advance('advance 1', A, sid(1), 1);
const verification = ['verified', 'admin', 'parity check'];
await pg.query('insert into public.question_key_verification_events(question_version_id, level, actor_kind, evidence) values ($1,$2,$3,$4)', [Q3, ...verification]);
seed('INSERT INTO question_key_verification_events (question_version_id, level, actor_kind, evidence) VALUES (?, ?, ?, ?)', Q3, ...verification);
await answer('answer Q3 (verification event, stale intelligence)', answerInput(A, sid(1), 2, Q3, OPT_RIGHT));
await advance('advance 2 closes the session', A, sid(1), 2);
await answer('answer on a closed session', answerInput(A, sid(1), 2, Q3, OPT_RIGHT));
await advance('advance 2 after closing', A, sid(1), 2);
await start('start A after closing', A, sid(3), [Q2, Q1]);
await cancel('cancel', A, sid(3));
await cancel('cancel again', A, sid(3));
await cancel('cancel: unknown', A, sid(98));
await cancel("cancel: another learner's session", B, sid(3));

// A session with a chosen presentation (Study Now variants).
await start('start B', B, sid(4), [Q1]);
const presentation = { [Q1]: { representation: 'variant', variantId: 'v-9', variantVersion: 1, stem: 'Variant stem', options: [] } };
await pg.query('update public.study_sessions set question_presentations = $2 where id = $1', [sid(4), JSON.stringify(presentation)]);
d1.raw.prepare('UPDATE study_sessions SET question_presentations = ? WHERE id = ?').run(pgJsonbText(presentation), sid(4)); // jsonb columns hold jsonb text
await answer('answer with a session presentation', answerInput(B, sid(4), 0, Q1, OPT_RIGHT));

// An open retention-probe session is not returned as the learner's ordinary session.
await start('start C', C, sid(5), [Q1]);
const probe = [crypto.randomUUID(), C, crypto.randomUUID(), crypto.randomUUID(), sid(5), 'session_opened', 'a'.repeat(64), 'probe-req', '2026-11-27T10:00:00Z', 'b'.repeat(64)];
await pg.exec('set session_replication_role = replica');
await pg.query('insert into public.study_retention_probe_client_events(client_event_id, learner_id, served_event_id, assignment_id, session_id, event_type, learner_question_sha256, request_key, occurred_at, event_sha256) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', probe);
await pg.exec('set session_replication_role = origin');
seed('INSERT INTO study_retention_probe_client_events (client_event_id, learner_id, served_event_id, assignment_id, session_id, event_type, learner_question_sha256, request_key, occurred_at, event_sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...probe);
// Postgres allows one open session per learner (study_sessions_one_active_per_learner), probe or not,
// so the probe session is skipped by the lookup but the insert still fails, on both sides.
assert.match(await start('start C while a probe session is open', C, sid(6), [Q2]), /study_sessions_one_active_per_learner/);

// ---- stored rows ----
const pgRows = async (sql) => (await pg.query(sql)).rows;
const d1Rows = (sql) => d1.raw.prepare(sql).all().map((r) => ({ ...r }));
assert.deepEqual(
  d1Rows('SELECT id, learner_id, position, closed, question_version_ids AS ids, question_presentations AS p FROM study_sessions ORDER BY id').map((r) => ({ ...r, closed: r.closed === 1 })),
  (await pgRows('select id::text, learner_id::text, position, closed, question_version_ids::text ids, question_presentations::text p from public.study_sessions order by id')), 'sessions');
assert.deepEqual(
  d1Rows('SELECT id, learner_id, request_key, session_id, position, option_id, event, receipt, presentation FROM study_attempts ORDER BY id'),
  (await pgRows('select id::text, learner_id::text, request_key, session_id::text, position, option_id, event::text, receipt::text, presentation::text from public.study_attempts order by id')), 'attempts');
assert.deepEqual(
  d1Rows('SELECT attempt_id, learner_id, question_version_id, trust_level, basis, policy_id FROM study_attempt_trust ORDER BY attempt_id'),
  (await pgRows('select attempt_id::text, learner_id::text, question_version_id, trust_level, basis, policy_id from public.study_attempt_trust order by attempt_id')), 'trust');
assert.deepEqual(d1Rows('SELECT trust_level FROM study_attempt_trust ORDER BY stamped_at, attempt_id').map((r) => r.trust_level).sort(), ['key-unverified', 'key-unverified', 'reviewed', 'verified']); // Q1 twice (A and B), Q2, Q3
checks += 4;


// ---- ADR-170: revision state, schedule decisions, Study Now transport, confidence, media ----
const D = '0f000000-0000-4000-8000-00000000000f'; const E = '0e100000-0000-4000-8000-0000000000e1';
await pg.exec('set session_replication_role = replica');
for (const u of [D, E]) await pg.query('insert into auth.users(id) values ($1)', [u]);
await pg.exec('set session_replication_role = origin');
const rebuild = (label, learner, qv = null) => both(label, () => rpc('public.study_rebuild_revision_state($1,$2)', [learner, qv]), () => rebuildRevisionState(d1, { learner, questionVersionId: qv }));
await rebuild('rebuild A (all questions)', A);
await rebuild('rebuild A (one question)', A, Q1);
await rebuild('rebuild: bad question id', A, 'bad id!');
await rebuild('rebuild: no learner', null);
await rebuild('rebuild B (variant presentation only: nothing projected)', B);
// Two answers on Q1 with different concepts cannot be projected.
await start('start D', D, sid(7), [Q1, Q1, Q2]);
await answer('D answer 1', answerInput(D, sid(7), 0, Q1, OPT_WRONG, { event: { occurredAt: '2026-11-27T09:00:00.000Z', conceptId: 'c-1' } }));
await rebuild('rebuild D after one wrong answer', D);
await advance('D advance 0', D, sid(7), 0);
await answer('D answer 2 (other concept)', answerInput(D, sid(7), 1, Q1, OPT_RIGHT, { event: { occurredAt: '2026-11-27 09:30:00+05:30', conceptId: 'c-2' } }));
await rebuild('rebuild D: concept conflict', D);
await rebuild('rebuild D, Q2 only (no evidence)', D, Q2);
await advance('D advance 1', D, sid(7), 1);
await answer('D answer 3 (bad time)', answerInput(D, sid(7), 2, Q2, OPT_RIGHT, { event: { occurredAt: 'yesterday' } })); // a Postgres special word
await rebuild("rebuild D, Q2 only ('yesterday' casts)", D, Q2);
await advance('D advance 2 closes', D, sid(7), 2);
await start('start D again', D, sid(9), [Q2]);
await answer('D answer with a time that does not cast', answerInput(D, sid(9), 0, Q2, OPT_RIGHT, { event: { occurredAt: 'not a time' } }));
await rebuild('rebuild D, Q2 only (time does not cast)', D, Q2);
await rebuild('rebuild D, Q1 only (still the concept conflict)', D, Q1);

// Schedule decisions on A's first answer.
const attemptId = first.event.eventId;
const decision = (label, over = {}) => { const i = { learner: A, attempt: attemptId, policyId: 'bootstrap-binary-v1', policyVersion: 1, role: 'authoritative', configVersion: 'bootstrap-binary-v1@1', proposedDueAt: '2026-11-28T10:00:05.000Z', decision: { attempts: 1, ratio: 0.5 }, ...over };
  return both(label, () => rpc('public.study_record_schedule_decision($1,$2,$3,$4,$5,$6,$7,$8)', [i.learner, i.attempt, i.policyId, i.policyVersion, i.role, i.configVersion, i.proposedDueAt, JSON.stringify(i.decision)]),
    () => recordScheduleDecision(d1, { ...i, newId })); };
await decision('schedule decision');
await decision('schedule decision replay (same time written differently)', { proposedDueAt: '2026-11-28T15:30:05+05:30', decision: { ratio: 0.50, attempts: 1 } });
await decision('schedule decision conflict', { proposedDueAt: '2026-11-29T10:00:05.000Z' });
await decision('schedule decision shadow, other config', { role: 'shadow', configVersion: 'fsrs-6@1' });
await decision('schedule decision: unknown attempt', { attempt: crypto.randomUUID() });
await decision('schedule decision: bad role', { role: 'primary' });
await decision('schedule decision: decision not an object', { decision: [1] });
await decision('schedule decision: bad policy version', { policyVersion: 0 });
const variantAttempt = (await pg.query("select id::text from public.study_attempts where presentation->>'representation' <> 'original'")).rows[0].id;
await decision('schedule decision: variant answers are not evidence', { learner: B, attempt: variantAttempt });

// Study Now transport: a recommendation event for E's session.
await start('start E', E, sid(8), [Q1, Q2]);
const plan = { selected: [{ questionVersionId: Q1, reason: 'new-learning' }], strategy: 'due-then-new-v2' };
const recId = crypto.randomUUID();
await pg.query("insert into public.study_recommendation_events(id, learner_id, session_id, strategy, available_minutes, plan) values ($1,$2,$3,'due-then-new-v2',15,$4)", [recId, E, sid(8), JSON.stringify(plan)]);
seed("INSERT INTO study_recommendation_events (id, learner_id, session_id, strategy, available_minutes, plan) VALUES (?, ?, ?, 'due-then-new-v2', 15, ?)", recId, E, sid(8), pgJsonbText(plan));
const eAnswer = answerInput(E, sid(8), 0, Q1, OPT_RIGHT);
await answer('E answer Q1', eAnswer);
const transport = (label, learner, session, attempt, kind = 'hosted-browser-cors') => both(label,
  () => rpc('public.study_record_recommendation_transport_event_v1($1,$2,$3,$4)', [learner, session, attempt, kind]),
  () => recordRecommendationTransport(d1, { learner, session, attempt, transportKind: kind, newId }));
await transport('transport recorded', E, sid(8), eAnswer.event.eventId);
await transport('transport replay', E, sid(8), eAnswer.event.eventId);
await transport('transport: other kind conflicts', E, sid(8), eAnswer.event.eventId, 'authenticated-api');
await transport('transport: bad kind', E, sid(8), eAnswer.event.eventId, 'carrier-pigeon');
await transport('transport: not a Study Now session', A, sid(1), attemptId);
await transport('transport: attempt not in the session', E, sid(8), attemptId);
await advance('E advance 0', E, sid(8), 0);
const eSecond = answerInput(E, sid(8), 1, Q2, OPT_RIGHT);
await answer('E answer Q2', eSecond);
await transport('transport: answer was not recommended', E, sid(8), eSecond.event.eventId);

// Answer confidence for the answer at the session's current position.
const confidence = (label, learner, session, value) => both(label, () => rpc('public.study_record_answer_confidence_v1($1,$2,$3)', [learner, session, value]),
  () => recordAnswerConfidence(d1, { learner, session, confidence: value, newId }));
await confidence('confidence recorded', E, sid(8), 'fairly_sure');
await confidence('confidence replay', E, sid(8), 'fairly_sure');
await confidence('confidence conflict', E, sid(8), 'certain');
await confidence('confidence: bad value', E, sid(8), 'sure');
await confidence('confidence: unknown session', E, sid(97), 'guess');
await confidence('confidence: no answer at the position', A, sid(3), 'guess');

// Media for a prompt and Admin status.
const assets = [['img:b@1', 'img:b', 2], ['img:a@1', 'img:a', 2], ['img:c@1', 'img:c', 1]];
await pg.exec('set session_replication_role = replica');
for (const [v, id, order] of assets) {
  await pg.query("insert into public.content_media_assets(media_asset_version_id, media_asset_id, version, modality, mime_type, content_sha256, width, height, delivery_ref, source, diagnosis_evidence, review) values ($1,$2,1,'radiology','image/png',$3,10,20,$4,'{}','evidence','{}')", [v, id, 'c'.repeat(64), `storage://mlos-media/${id}.png`]);
  await pg.query("insert into public.content_question_media_links(question_version_id, media_asset_version_id, role, display_order, blind_first_look) values ($1,$2,'prompt',$3,$4)", [Q1, v, order, order === 1]);
}
await pg.query("insert into public.content_question_media_links(question_version_id, media_asset_version_id, role, display_order, blind_first_look) values ($1,'img:a@1','explanation',0,false)", [Q1]);
await pg.query("insert into public.content_visual_interaction_profiles(question_version_id, media_asset_version_id, task_type) values ($1,'img:c@1','detection')", [Q1]);
await pg.query("insert into public.content_reviewer_grants(reviewer_id, review_kind, granted_by, reason, expires_at) values ($1,'rights',$1,'parity',null),($1,'medical',$1,'parity',null),($1,'references',$1,'parity',now() - interval '1 day')", [ADMIN]);
await pg.exec('set session_replication_role = origin');
for (const [v, id, order] of assets) {
  seed("INSERT INTO content_media_assets (media_asset_version_id, media_asset_id, version, modality, mime_type, content_sha256, width, height, delivery_ref, source, diagnosis_evidence, review) VALUES (?, ?, 1, 'radiology', 'image/png', ?, 10, 20, ?, '{}', 'evidence', '{}')", v, id, 'c'.repeat(64), `storage://mlos-media/${id}.png`);
  seed("INSERT INTO content_question_media_links (question_version_id, media_asset_version_id, role, display_order, blind_first_look) VALUES (?, ?, 'prompt', ?, ?)", Q1, v, order, order === 1 ? 1 : 0);
}
seed("INSERT INTO content_question_media_links (question_version_id, media_asset_version_id, role, display_order, blind_first_look) VALUES (?, 'img:a@1', 'explanation', 0, 0)", Q1);
seed("INSERT INTO content_visual_interaction_profiles (question_version_id, media_asset_version_id, task_type) VALUES (?, 'img:c@1', 'detection')", Q1);
for (const [kind, exp] of [['rights', null], ['medical', null], ['references', new Date(Date.now() - 86400000).toISOString()]]) seed('INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason, expires_at) VALUES (?, ?, ?, ?, ?)', ADMIN, kind, ADMIN, 'parity', exp);
for (const qv of [Q1, Q2]) await both(`media prompt ${qv}`, () => rpc('public.content_media_prompt($1)', [qv]), () => mediaPrompt(d1, qv));
for (const user of [ADMIN, A]) await both(`admin status ${user}`, () => rpc('public.content_admin_status_v1($1)', [user]), () => adminStatus(d1, { user }));

const tsCols = (r, cols) => ({ ...r, ...Object.fromEntries(cols.map((c) => [c, r[c] == null ? null : new Date(r[c]).toISOString()])) });
assert.deepEqual(
  d1Rows('SELECT learner_id, question_version_id, concept_id, attempts, correct, incorrect, consecutive_correct, latest_correct, first_attempt_at, last_attempt_at, last_duration_ms, policy_id, policy_version, due_at, projection_version, evidence_event_count, evidence_last_event_id FROM study_revision_state ORDER BY learner_id, question_version_id')
    .map((r) => ({ ...r, latest_correct: r.latest_correct === 1 })),
  (await pgRows('select learner_id::text, question_version_id, concept_id, attempts, correct, incorrect, consecutive_correct, latest_correct, first_attempt_at, last_attempt_at, last_duration_ms::int, policy_id, policy_version, due_at, projection_version, evidence_event_count, evidence_last_event_id::text from public.study_revision_state order by learner_id, question_version_id'))
    .map((r) => tsCols(r, ['first_attempt_at', 'last_attempt_at', 'due_at'])), 'revision state');
assert.deepEqual(
  d1Rows('SELECT id, learner_id, attempt_id, question_version_id, policy_id, policy_version, role, config_version, evidence_cutoff_at, proposed_due_at, decision FROM study_schedule_decision_events ORDER BY id'),
  (await pgRows('select id::text, learner_id::text, attempt_id::text, question_version_id, policy_id, policy_version, role, config_version, evidence_cutoff_at, proposed_due_at, decision::text from public.study_schedule_decision_events order by id'))
    .map((r) => tsCols(r, ['evidence_cutoff_at', 'proposed_due_at'])), 'schedule decisions');
assert.deepEqual(
  d1Rows('SELECT id, learner_id, recommendation_id, session_id, attempt_id, event_kind, transport_kind FROM study_recommendation_transport_events ORDER BY id'),
  await pgRows('select id::text, learner_id::text, recommendation_id::text, session_id::text, attempt_id::text, event_kind, transport_kind from public.study_recommendation_transport_events order by id'), 'transport');
assert.deepEqual(
  d1Rows('SELECT id, learner_id, attempt_id, question_version_id, confidence, scale_id, prompt_id FROM study_answer_confidence_events ORDER BY id'),
  await pgRows('select id::text, learner_id::text, attempt_id::text, question_version_id, confidence, scale_id, prompt_id from public.study_answer_confidence_events order by id'), 'confidence');
checks += 4;

// ---- request quota ----
const quota = (label, user, bucket) => both(label, () => rpc('public.learner_request_quota_v1($1,$2)', [user, bucket]), () => requestQuota(d1, { user, bucket, random: () => 1 }),
  (p, d) => { if ('retryAfterSeconds' in p) assert.ok(Math.abs(p.retryAfterSeconds - d.retryAfterSeconds) <= 2, `${label}: retry ${p.retryAfterSeconds} vs ${d.retryAfterSeconds}`); });
await quota('quota: bad bucket', A, 'exam');
await quota('quota: first question', A, 'question');
await quota('quota: library', B, 'library');
const throttle = [A, 45, 'Parity check throttle reason', ADMIN];
await pg.query("insert into public.learner_throttles(learner_id, limit_factor, throttled_until, reason, set_by) values ($1,$2,now() + interval '1 hour',$3,$4)", throttle);
seed('INSERT INTO learner_throttles (learner_id, limit_factor, throttled_until, reason, set_by) VALUES (?, ?, ?, ?, ?)', A, 45, new Date(Date.now() + 3600000).toISOString(), throttle[2], ADMIN);
await quota('quota: throttled, second (limit 2)', A, 'question');
await quota('quota: throttled, denied', A, 'question');
await quota('quota: throttled, denied again', A, 'question');
for (let i = 0; i < 3; i += 1) await quota(`quota: admin is never limited ${i}`, ADMIN, 'question');
assert.deepEqual(
  d1Rows('SELECT learner_id, bucket, window_kind, allowed_count, denied_count FROM learner_request_counters ORDER BY learner_id, bucket, window_kind'),
  await pgRows('select learner_id::text, bucket, window_kind, allowed_count, denied_count from public.learner_request_counters order by learner_id, bucket, window_kind'), 'counters');
checks += 1;

// ---- feature entitlements ----
for (const [who, user] of [['learner', A], ['beta learner', B], ['owner', ADMIN], ['unknown', '0e000000-0000-4000-8000-00000000000e']]) {
  await both(`entitlements: ${who}`, () => rpc('public.learner_feature_entitlements_v1($1)', [user]), () => featureEntitlements(d1, { user }));
  for (const feature of ['all_feature', 'beta_feature', 'off_feature', 'answer_confidence_capture', 'missing_feature']) {
    await both(`allowed: ${who} ${feature}`, () => rpc('public.learner_feature_allowed_v1($1,$2)', [user, feature]), () => featureAllowed(d1, { user, feature }));
  }
}

// The append-only guard holds on both.
await assert.rejects(pg.query('update public.study_attempts set option_id = $1', [OPT_WRONG]), /learner_evidence_is_append_only/);
assert.throws(() => d1.raw.prepare('UPDATE study_attempts SET option_id = ?').run(OPT_WRONG), /learner_evidence_is_append_only/);
checks += 1;
console.log(`d1 study parity: ${checks} comparisons match`);
