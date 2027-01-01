// Step 20 (ADR-159): sign-in gate and first route of the content Worker.
// Uses a locally generated ES256 key and fake Supabase calls; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1-sqlite.js';
import { verifySupabaseJwt, authenticateContentAdmin, authenticateLearner, jwksCache, AuthFailure } from '../src/adapters/content-worker-auth.js';
import { handleContentRequest, allowedOriginSet } from '../src/server/content-d1-api.js';

const SUPABASE = 'https://example-project.supabase.co';
const ADMIN = '11111111-1111-4111-8111-111111111111';
const OTHER = '33333333-3333-4333-8333-333333333333';
const SESSION = '66666666-6666-4666-8666-666666666666';
const NOW = 1_800_000_000;

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const otherPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const publicJwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'ES256' };

async function sign(claims, { key = pair.privateKey, kid = 'k1', alg = 'ES256' } = {}) {
  const head = b64url(JSON.stringify({ alg, kid, typ: 'JWT' }));
  const body = b64url(JSON.stringify(claims));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(new Uint8Array(sig))}`;
}
const claims = (over = {}) => ({ iss: `${SUPABASE}/auth/v1`, aud: 'authenticated', role: 'authenticated', sub: ADMIN, session_id: SESSION, exp: NOW + 600, aal: 'aal1', ...over });

function fakeJwksFetch() {
  let calls = 0;
  const fetchImpl = async (url) => { calls += 1; assert.equal(url, `${SUPABASE}/auth/v1/.well-known/jwks.json`); return new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 }); };
  return { fetchImpl, get calls() { return calls; } };
}

function fakeIdentity({ user = { id: ADMIN, factors: [] }, access = { allowed: true } } = {}) {
  const seen = [];
  return { seen, getUser: async (t) => { seen.push(['user', t]); if (user instanceof Error) throw user; return user; }, runtimeAccess: async (u, s) => { seen.push(['access', u, s]); return access; } };
}

function adminDb() {
  const d1 = createD1();
  d1.raw.prepare("INSERT INTO content_admin_account (admin_user_id, bootstrap_source) VALUES (?, 'test')").run(ADMIN);
  d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason) VALUES (?, 'medical', ?, 'test')").run(ADMIN, ADMIN);
  d1.raw.prepare("INSERT INTO content_reviewer_grants (reviewer_id, review_kind, granted_by, reason, expires_at) VALUES (?, 'rights', ?, 'test', '2020-01-01T00:00:00.000Z')").run(ADMIN, ADMIN);
  return d1;
}

test('local token check accepts a valid Supabase token and refuses forged, expired or foreign ones', async () => {
  const jwks = fakeJwksFetch();
  const keyFor = jwksCache({ supabaseUrl: SUPABASE, fetchImpl: jwks.fetchImpl });
  const opts = { supabaseUrl: SUPABASE, keyFor, nowSeconds: NOW };
  assert.equal((await verifySupabaseJwt(await sign(claims()), opts)).sub, ADMIN);
  const fail = async (token, code) => assert.rejects(verifySupabaseJwt(token, opts), (e) => e instanceof AuthFailure && e.code === code);
  await fail(await sign(claims(), { key: otherPair.privateKey }), 'unauthorized');
  await fail(await sign(claims({ exp: NOW - 1 })), 'token_expired');
  await fail(await sign(claims({ iss: 'https://evil.supabase.co/auth/v1' })), 'unauthorized');
  await fail(await sign(claims({ role: 'anon' })), 'unauthorized');
  await fail(await sign(claims({ session_id: undefined })), 'session_claim_missing');
  await fail(await sign(claims(), { alg: 'HS256' }), 'unauthorized');
  await fail(await sign(claims(), { kid: 'unknown' }), 'unauthorized');
  await fail('not.a.jwt', 'unauthorized');
  const [h, , s] = (await sign(claims())).split('.');
  await fail(`${h}.${b64url(JSON.stringify(claims({ sub: OTHER })))}.${s}`, 'unauthorized');
  assert.equal(jwks.calls, 2, 'keys are cached; an unknown kid triggers one refresh');
});

test('Admin gate follows owner-api: user, runtime access, Admin, two-factor', async () => {
  const keyFor = jwksCache({ supabaseUrl: SUPABASE, fetchImpl: fakeJwksFetch().fetchImpl });
  const db = adminDb();
  const run = async (identity, tokenClaims = claims(), strict = '') => authenticateContentAdmin({ authorization: `Bearer ${await sign(tokenClaims)}`, db, identity, supabaseUrl: SUPABASE, keyFor, strict, nowSeconds: NOW });
  const ok = await run(fakeIdentity());
  assert.equal(ok.userId, ADMIN);
  assert.equal(ok.enrollmentRecommended, true);
  const refused = async (p, status, code) => assert.rejects(p, (e) => e.status === status && e.code === code);
  await refused(authenticateContentAdmin({ authorization: 'Basic x', db, identity: fakeIdentity(), supabaseUrl: SUPABASE, keyFor, nowSeconds: NOW }), 401, 'unauthorized');
  await refused(run(fakeIdentity({ user: new AuthFailure(401, 'unauthorized') })), 401, 'unauthorized');
  await refused(run(fakeIdentity({ user: { id: OTHER, factors: [] } })), 401, 'unauthorized');
  await refused(run(fakeIdentity({ access: { allowed: false, reason: 'account_suspended' } })), 403, 'account_suspended');
  await refused(run(fakeIdentity({ access: { allowed: false, reason: 'learner_throttled' } })), 401, 'learner_throttled');
  await refused(run(fakeIdentity({ user: { id: OTHER, factors: [] } }), claims({ sub: OTHER })), 403, 'content_admin_required');
  const enrolled = { id: ADMIN, factors: [{ id: 'f1', status: 'verified', factor_type: 'totp' }] };
  await refused(run(fakeIdentity({ user: enrolled })), 403, 'admin_mfa_required');
  assert.equal((await run(fakeIdentity({ user: enrolled }), claims({ aal: 'aal2' }))).aal, 'aal2');
  await refused(run(fakeIdentity(), claims(), 'true'), 403, 'admin_mfa_enrollment_required');
});

test('GET /me returns Admin status and only active reviewer grants', async () => {
  const deps = { db: adminDb(), identity: fakeIdentity(), keyFor: jwksCache({ supabaseUrl: SUPABASE, fetchImpl: fakeJwksFetch().fetchImpl }), supabaseUrl: SUPABASE, strict: '', allowedOrigins: allowedOriginSet('https://medretica.com'), now: () => new Date(NOW * 1000) };
  const token = await sign(claims());
  const res = await handleContentRequest(new Request('https://content.example/content-api/me', { headers: { authorization: `Bearer ${token}`, origin: 'https://medretica.com' } }), deps);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), 'https://medretica.com');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { userId: ADMIN, isAdmin: true, aal: 'aal1', enrollmentRecommended: true, reviewKinds: ['medical'] });
  const noAuth = await handleContentRequest(new Request('https://content.example/content-api/me'), deps);
  assert.equal(noAuth.status, 401);
  const badOrigin = await handleContentRequest(new Request('https://content.example/content-api/me', { headers: { authorization: `Bearer ${token}`, origin: 'https://evil.example' } }), deps);
  assert.equal(badOrigin.status, 403);
  assert.equal((await badOrigin.json()).error, 'origin_not_allowed');
  const unknown = await handleContentRequest(new Request('https://content.example/content-api/nope', { headers: { authorization: `Bearer ${token}` } }), deps);
  assert.equal(unknown.status, 404);
});

test('the Worker entry never passes the test-only authenticate hook', async () => {
  const { readFileSync } = await import('node:fs');
  const entry = readFileSync('cloudflare/content-worker.js', 'utf8');
  assert.doesNotMatch(entry, /authenticate\s*:/);
});

test('the learner gate (ADR-170): same checks as study-api, no Admin requirement', async () => {
  const keyFor = jwksCache({ supabaseUrl: SUPABASE, fetchImpl: fakeJwksFetch().fetchImpl });
  const run = async (identity, tokenClaims = claims({ sub: OTHER })) => authenticateLearner({ authorization: `Bearer ${await sign(tokenClaims)}`, identity, supabaseUrl: SUPABASE, keyFor, nowSeconds: NOW });
  const refused = async (p, status, code) => assert.rejects(p, (e) => e.status === status && e.code === code);
  const learner = { id: OTHER, factors: [] };
  assert.deepEqual(await run(fakeIdentity({ user: learner })), { userId: OTHER, internalExamTester: false, userMetadata: {} });
  assert.equal((await run(fakeIdentity({ user: { ...learner, app_metadata: { medical_learning_os_internal_tester: true } } }))).internalExamTester, true);
  await refused(authenticateLearner({ authorization: 'Basic x', identity: fakeIdentity(), supabaseUrl: SUPABASE, keyFor, nowSeconds: NOW }), 401, 'unauthorized');
  await refused(run(fakeIdentity({ user: { id: ADMIN } })), 401, 'unauthorized'); // token subject and user differ
  await refused(run(fakeIdentity({ user: learner, access: { allowed: false, reason: 'account_suspended' } })), 403, 'account_suspended');
  await refused(run(fakeIdentity({ user: learner, access: { allowed: false, reason: 'mfa_required' } })), 401, 'mfa_required');
  await refused(run(fakeIdentity({ user: learner, access: null })), 401, 'runtime_access_denied');
  await refused(run(fakeIdentity({ user: learner }), claims({ sub: OTHER, exp: NOW - 1 })), 401, 'token_expired');
});

test('held owner routes require real Admin authentication, including enrolled MFA; reviewer routes are scoped', async () => {
  const { readFileSync } = await import('node:fs');
  const { handleStudyRequest, studyOriginSet } = await import('../src/server/study-d1-api.js');
  const db = adminDb();
  db.raw.exec(readFileSync('cloudflare/d1-content/0025_held_draft_reviews.sql', 'utf8'));
  const id = 'UPYQ-000001';
  const doc = { format: 'mlos-recalled-question-v1', id, subject: 'Fictional', label: 'Recalled', recalledIn: [{exam:'Synthetic',years:[2020]}], stem:'Fictional stem', options:[{id:'a',text:'A'},{id:'b',text:'B'}], answerKey:'a', explanation:'Fictional explanation', questionImages:[], explanationImages:[], completeness:'recovered_held', holdReason:'Synthetic', concepts:[] };
  db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES(?,?,0,?,?,?)').run(id,doc.subject,JSON.stringify(doc),'fictional',ADMIN);
  db.raw.prepare('INSERT INTO recalled_reviewers(user_id,display_name,agreed_at,added_by) VALUES(?,?,?,?)').run(OTHER,'Fictional reviewer',new Date(NOW*1000).toISOString(),ADMIN);
  const keyFor = jwksCache({ supabaseUrl: SUPABASE, fetchImpl: fakeJwksFetch().fetchImpl });
  const origin = 'https://medretica.com';
  const deps = {db, keyFor, supabaseUrl:SUPABASE, strict:'true', allowedOrigins:allowedOriginSet(origin), now:()=>new Date(NOW*1000)};
  const owner = async (path, body, actor, aal = 'aal2') => {
    const identity = fakeIdentity({user:{id:actor,factors:[{id:'f1',status:'verified',factor_type:'totp'}]}});
    const headers = {'content-type':'application/json',origin};
    if (actor) headers.authorization = 'Bearer '+await sign(claims({sub:actor,aal}));
    return handleContentRequest(new Request('https://content.example/functions/v1/owner-api/nmc-preview/held-review/'+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),{...deps,identity});
  };
  assert.equal((await owner('list',null,null)).status,401);
  assert.equal((await owner('list',null,OTHER)).status,403);
  assert.equal((await owner('list',null,ADMIN,'aal1')).status,403);
  const mediaPath='owner-media?id='+id+'&digest='+'a'.repeat(64)+'&role=prompt&position=0';
  assert.equal((await owner(mediaPath,null,null)).status,401);
  assert.equal((await owner(mediaPath,null,OTHER)).status,403);
  assert.equal((await owner(mediaPath,null,ADMIN,'aal1')).status,403);
  assert.equal((await owner(mediaPath,null,ADMIN)).status,409);

  const list = await owner('list',null,ADMIN);
  assert.equal(list.status,200);
  assert.equal(list.headers.get('cache-control'),'no-store');
  assert.equal((await list.json()).items[0].id,id);
  const payload = {ids:[id],reviewerId:OTHER,confirm:true,dueDays:7};
  assert.equal((await owner('assign',payload,OTHER)).status,403);
  assert.equal((await owner('assign',payload,ADMIN,'aal1')).status,403);
  assert.equal((await owner('assign-preview',{subject:null,reviewerId:OTHER},OTHER)).status,403);
  assert.equal((await owner('assign-preview',{subject:null,reviewerId:OTHER},ADMIN,'aal1')).status,403);
  const preview = await owner('assign-preview',{subject:null,reviewerId:OTHER},ADMIN);
  assert.equal(preview.status,200);assert.equal((await preview.json()).total,1);
  assert.equal((await owner('assign-all',{subject:null,reviewerId:OTHER,dueDays:7,confirm:true,after:''},OTHER)).status,403);
  const assigned = await owner('assign',payload,ADMIN);
  assert.equal(assigned.status,200);
  const a = (await assigned.json()).receipts[0].assignmentId;
  const review = async (path, actor, body) => {
    const headers={'content-type':'application/json',origin};
    if(actor) headers.authorization='Bearer '+await sign(claims({sub:actor}));
    return handleStudyRequest(new Request('https://content.example/functions/v1/study-api/reviewer/held/'+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),{...deps,allowedOrigins:studyOriginSet(origin),identity:fakeIdentity({user:{id:actor,factors:[]}})});
  };
  assert.equal((await review('detail?assignmentId='+a,null)).status,401);
  assert.equal((await review('detail?assignmentId='+a,ADMIN)).status,403);
  const blind=await review('detail?assignmentId='+a,OTHER);
  assert.equal(blind.status,200);
  assert.equal(blind.headers.get('cache-control'),'no-store');
  const b=await blind.json();
  assert.equal('recalledKey' in b,false);
  assert.equal('explanation' in b,false);
  const answered=await review('answer',OTHER,{assignmentId:a,optionId:'a',confidence:3,note:null});
  assert.equal(answered.status,200);
  assert.equal((await answered.json()).recalledKey,'a');
  assert.equal((await review('verdict',OTHER,{assignmentId:a,verdict:'no_concern',note:'Fictional check',evidence:null})).status,200);
  assert.equal((await owner('withdraw',{assignmentId:a,reason:'Synthetic'},ADMIN)).status,200);
  assert.equal((await review('detail?assignmentId='+a,OTHER)).status,404);
  // Per-reviewer stats ride the same Admin+MFA owner gate; denials leak no stats.
  const statsReq = async (actor, aal = 'aal2', route='recalled-reviewers') => {
    const headers = {origin};
    if (actor) headers.authorization = 'Bearer ' + await sign(claims({sub:actor,aal}));
    return handleContentRequest(new Request('https://content.example/functions/v1/owner-api/nmc-preview/'+route,{headers}),
      {...deps, identity: fakeIdentity({user:{id:actor,factors:[{id:'f1',status:'verified',factor_type:'totp'}]}})});
  };
  for (const [actor,aal,status] of [[null,'aal2',401],[OTHER,'aal2',403],[ADMIN,'aal1',403]]) {
    const denied = await statsReq(actor,aal);
    assert.equal(denied.status,status);
    assert.doesNotMatch(await denied.text(), /stats|Fictional reviewer/);
  }
  const historyRoute='recalled-reviewers/history?reviewer='+OTHER+'&lane=held';
  for (const [actor,aal,status] of [[null,'aal2',401],[OTHER,'aal2',403],[ADMIN,'aal1',403]]) {
    const denied = await statsReq(actor,aal,historyRoute);
    assert.equal(denied.status,status);assert.doesNotMatch(await denied.text(), /items|Fictional stem/);
  }
  const receiptRoute=historyRoute+'&assignment='+a;
  for(const [actor,aal,status] of [[null,'aal2',401],[OTHER,'aal2',403],[ADMIN,'aal1',403]]){
   const denied=await statsReq(actor,aal,receiptRoute);assert.equal(denied.status,status);assert.doesNotMatch(await denied.text(),/Fictional stem|Fictional explanation/);
  }
  const exact=await statsReq(ADMIN,'aal2',receiptRoute);assert.equal(exact.status,200);assert.equal(exact.headers.get('cache-control'),'no-store');assert.equal((await exact.json()).contractId,'owner-reviewer-receipt-v1');
  const history=await statsReq(ADMIN,'aal2',historyRoute);
  assert.equal(history.status,200);assert.equal(history.headers.get('cache-control'),'no-store');
  assert.equal((await history.json()).contractId,'owner-reviewer-submissions-v1');
  const stats = await statsReq(ADMIN);
  assert.equal(stats.status,200);
  assert.equal(stats.headers.get('cache-control'),'no-store');
  const reviewer = (await stats.json()).reviewers.find(x=>x.userId===OTHER);
  assert.equal(reviewer.stats.held.withdrawn,1);
  assert.equal(reviewer.stats.totals.assigned,0);
  assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
  assert.equal(db.raw.prepare('SELECT practice_eligible FROM content_recalled_question_drafts WHERE question_id=?').get(id).practice_eligible,0);
});

test('original draft review routes require Admin MFA and allow only assigned reviewer to reveal proposed key after answer',async()=>{
 const {readFileSync}=await import('node:fs');
 const {stageImport}=await import('../src/adapters/d1-library.js');
 const {parsePgJson}=await import('../src/domain/pg-jsonb.js');
 const {handleStudyRequest,studyOriginSet}=await import('../src/server/study-d1-api.js');
 const db=adminDb(); db.raw.exec(readFileSync('cloudflare/d1-content/0026_original_draft_reviews.sql','utf8'));
 const id='original-fictional-http',importId='original-fictional-batch',classification={subjects:['anatomy'],systems:[],organs:[],domains:[],tasks:[]};
 const receipt=await stageImport(db,parsePgJson(JSON.stringify({schemaVersion:1,importId,concepts:[],sources:[{sourceId:'fixture-source',title:'Fixture',url:null,version:'v1',evidence:'Fictional'}],questions:[{questionId:id,stem:'Fictional stem',options:[{optionId:'A',text:'One'},{optionId:'B',text:'Two'}],answerOptionId:'A',explanation:'Proposed fictional explanation',conceptLinks:[{conceptId:'fixture-concept',role:'primary'}],sourceIds:['fixture-source'],origins:[],classification}],notes:[],noteQuestionLinks:[]})),null);
 db.raw.prepare('INSERT INTO recalled_reviewers(user_id,display_name,agreed_at,added_by) VALUES(?,?,?,?)').run(OTHER,'Fictional reviewer',new Date(NOW*1000).toISOString(),ADMIN);
 const origin='https://medretica.com',keyFor=jwksCache({supabaseUrl:SUPABASE,fetchImpl:fakeJwksFetch().fetchImpl});
 const deps={db,keyFor,supabaseUrl:SUPABASE,strict:'true',allowedOrigins:allowedOriginSet(origin),now:()=>new Date(NOW*1000)};
 const request=async(path,actor,body,aal='aal2',owner=true)=>{
   const headers={'content-type':'application/json',origin};if(actor)headers.authorization='Bearer '+await sign(claims({sub:actor,aal}));
   const req=new Request('https://content.example/functions/v1/'+(owner?'owner-api/nmc-preview/original-review/':'study-api/reviewer/original/')+path,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});
   const d={...deps,identity:fakeIdentity({user:{id:actor,factors:owner?[{id:'f1',status:'verified',factor_type:'totp'}]:[]}})};
   return owner?handleContentRequest(req,d):handleStudyRequest(req,{...d,allowedOrigins:studyOriginSet(origin)});
 };
 const assign={importId,digest:receipt.digest,ids:[id],reviewerId:OTHER,confirm:true,dueDays:7};
 assert.equal((await request('batches',null)).status,401);
 assert.equal((await request('assign',OTHER,assign)).status,403);
 assert.equal((await request('assign',ADMIN,assign,'aal1')).status,403);
 const assigned=await request('assign',ADMIN,assign);assert.equal(assigned.status,200);const a=(await assigned.json()).receipts[0].assignmentId;
 const read=async(actor)=>request('detail?assignmentId='+a,actor,null,'aal1',false);
 assert.equal((await read(null)).status,401);assert.equal((await read(ADMIN)).status,403);
 const res=await read(OTHER);assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
 const blind=await res.json();assert.ok(!('proposedKey' in blind)&&!('sources' in blind)&&!('explanation' in blind));
 assert.equal((await request('verdict',OTHER,{assignmentId:a,verdict:'no_concern',note:'Fictional',evidence:null},'aal1',false)).status,409);
 const after=await request('answer',OTHER,{assignmentId:a,optionId:'A',confidence:2,note:null},'aal1',false);
 assert.equal(after.status,200);assert.equal((await after.json()).proposedKey,'A');
 assert.equal((await request('withdraw',ADMIN,{assignmentId:a,reason:'Fixture'})).status,200);
 assert.equal((await read(OTHER)).status,404);
 assert.equal(db.raw.prepare('SELECT status FROM content_library_imports').get().status,'draft');
 assert.equal(db.raw.prepare('SELECT count(*) n FROM catalog_questions').get().n,0);
});

test('unified private editor is behind real signed Admin/MFA authority and never returns public data',async()=>{
 const {readFileSync}=await import('node:fs'),db=adminDb();
 for(const file of ['0025_held_draft_reviews.sql','0026_original_draft_reviews.sql','0027_private_question_revisions.sql'])db.raw.exec(readFileSync('cloudflare/d1-content/'+file,'utf8'));
 const id='UPYQ-000001',doc={format:'mlos-recalled-question-v1',id,subject:'Fictional',label:'Recalled',recalledIn:[{exam:'Synthetic',years:[2020]}],stem:'Fictional stem',options:[{id:'a',text:'A'},{id:'b',text:'B'}],answerKey:'a',explanation:'Synthetic',questionImages:[],explanationImages:[],completeness:'recovered_held',holdReason:'Fixture',concepts:[]};
 db.raw.prepare('INSERT INTO content_recalled_question_drafts(question_id,subject,practice_eligible,document,source,staged_by) VALUES(?,?,0,?,?,?)').run(id,doc.subject,JSON.stringify(doc),'fixture',ADMIN);
 const keyFor=jwksCache({supabaseUrl:SUPABASE,fetchImpl:fakeJwksFetch().fetchImpl}),deps={db,keyFor,supabaseUrl:SUPABASE,strict:'true',allowedOrigins:allowedOriginSet(''),now:()=>new Date(NOW*1000)};
 const route='/functions/v1/owner-api/nmc-preview/question-editor';
 const call=async(actor,aal='aal2',body=null)=>{
  const headers={'content-type':'application/json'};if(actor)headers.authorization='Bearer '+await sign(claims({sub:actor,aal}));
  return handleContentRequest(new Request('https://example.invalid'+route+(body?'':'?lane=held&questionId='+id),{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),{...deps,identity:fakeIdentity({user:{id:actor,factors:[{id:'f1',status:'verified',factor_type:'totp'}]}})});
 };
 for(const [actor,aal,expected] of [[null,'aal2',401],[OTHER,'aal2',403],[ADMIN,'aal1',403]]){
  const x=await call(actor,aal);assert.equal(x.status,expected);assert.doesNotMatch(await x.text(),/Fictional stem|answerKey/);
 }
 const res=await call(ADMIN),v=await res.json();assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');
 const req={lane:'held',questionId:id,importId:null,baseDigest:v.digest,changes:{stem:'New synthetic wording'},reason:'Change synthetic wording',requestId:'fixture-request',confirmPrivateUse:true,showReviewerName:false};
 assert.equal((await call(OTHER,'aal2',req)).status,403);
 const saved=await call(ADMIN,'aal2',req);assert.equal(saved.status,200);assert.equal((await saved.json()).publishesToLearners,false);
});

test('private media candidate routes enforce actual owner MFA and no schema bypass',async()=>{
 const db=adminDb(),keyFor=jwksCache({supabaseUrl:SUPABASE,fetchImpl:fakeJwksFetch().fetchImpl}),origin='https://medretica.com';
 const query='lane=held&questionId=UPYQ-000001&versionRef='+'a'.repeat(64)+'&role=prompt&position=0';
 const call=async(actor,aal='aal2',suffix='/list?'+query,body=undefined)=>{
  const headers={'content-type':'application/json',origin};
  if(actor)headers.authorization='Bearer '+await sign(claims({sub:actor,aal}));
  return handleContentRequest(new Request('https://content.example/functions/v1/owner-api/nmc-preview/question-media'+suffix,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)}),
    {db,keyFor,supabaseUrl:SUPABASE,strict:'true',allowedOrigins:allowedOriginSet(origin),now:()=>new Date(NOW*1000),identity:fakeIdentity({user:{id:actor,factors:[{id:'f1',status:'verified',factor_type:'totp'}]}})});
 };
 assert.equal((await call(null)).status,401);
 assert.equal((await call(OTHER)).status,403);
 assert.equal((await call(ADMIN,'aal1')).status,403);
 const held=await call(ADMIN);assert.equal(held.status,503);
 assert.equal((await held.json()).error,'private_media_migration_required');
 assert.equal((await call(ADMIN,'aal2','/list?'+query+'&assetPath=arbitrary')).status,400);
 assert.equal((await call(ADMIN,'aal2','/stage',{input:{},bytesBase64:'!'})).status,400);
});
