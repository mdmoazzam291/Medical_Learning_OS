// owner-api learner administration routes on D1 + the sign-in directory (ADR-167): /dashboard,
// /access-signals, /learner-funnel, /learner-calibration (ADR-239), /learners, /learner, /learner-actions and /trace-watermark.
// Same checks, flows and error codes as the owner-api edge function. deps.signin is the sign-in
// directory; deps.storageBuckets, deps.edgeHealth and deps.workflowHealth supply the dashboard's
// external probes (Supabase Storage, the edge health URL, GitHub workflow runs).
import { accessReview } from '../domain/access-protection.js';
import { extractWatermarks, watermarkCode } from '../domain/content-watermark.js';
import { LearnerAdminError, accessSummary, dashboard, accessSignals, learnerFunnel, learnerCalibration, learnerDetail, learnerSearch, applyThrottle, applyBetaAccess, recordAuthAction } from '../adapters/d1-learner-admin.js';
import { infrastructureSnapshots } from '../adapters/d1-owner.js';

class LearnerRouteError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const fail = (status, code) => { throw new LearnerRouteError(status, code); };
export { LearnerRouteError };
const uuidValue = (value, code) => { if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) fail(400, code); return value; };
const reasonValue = (value) => { if (typeof value !== 'string' || value.trim().length < 10 || value.trim().length > 1000) fail(400, 'owner_action_reason_invalid'); return value.trim(); };
const WRITE_CODES = ['content_admin_required', 'owner_target_protected', 'owner_beta_action_invalid', 'owner_auth_action_invalid', 'owner_action_reason_invalid', 'owner_learner_not_found',
  'owner_beta_expiry_invalid', 'owner_throttle_action_invalid', 'owner_throttle_duration_invalid', 'owner_throttle_factor_invalid'];
function mapOwnerWriteError(error) {
  const message = error instanceof LearnerAdminError ? error.code : String(error?.message || '');
  for (const code of WRITE_CODES) if (message.includes(code)) fail(code === 'owner_learner_not_found' ? 404 : code === 'content_admin_required' || code === 'owner_target_protected' ? 403 : 400, code);
  fail(500, 'owner_action_write_failed');
}
const settle = async (p) => { try { return { data: await p }; } catch (error) { return { error }; } };
const unconnected = (extra = {}) => ({ status: 'unavailable', source: 'not_connected', ...extra });

export async function learnerRoutes(request, path, deps, auth, now, respond, jsonBody) {
  const { db, signin } = deps; const actor = auth.userId; const url = new URL(request.url); const method = request.method;

  if (method === 'GET' && path === '/access-signals') {
    if (url.search) fail(400, 'query_not_supported');
    let data; try { data = await accessSignals(db, signin, now); } catch { fail(503, 'owner_access_signals_unavailable'); }
    return respond(200, data);
  }
  if (method === 'POST' && path === '/trace-watermark') {
    if (url.search) fail(400, 'query_not_supported');
    const input = await jsonBody(request);
    if (Object.keys(input).some((key) => key !== 'text')) fail(400, 'invalid_fields');
    if (typeof input.text !== 'string' || input.text.length < 1 || input.text.length > 6000) fail(400, 'trace_text_invalid');
    const codes = extractWatermarks(input.text);
    if (!codes.length) return respond(200, { contractId: 'owner-watermark-trace-v1', codesFound: [], matches: [], note: 'no_mark_found_proves_nothing' });
    const salt = deps.watermarkSalt || 'medretica-watermark-v1';
    const matches = [];
    for (let page = 1; page <= 20; page += 1) {
      let users; try { users = await signin.listUserPage(page); } catch { fail(503, 'owner_trace_users_unavailable'); }
      for (const user of users) { const code = await watermarkCode(user.id, salt); if (codes.includes(code)) matches.push({ code, learnerId: user.id, email: user.email ?? null }); }
      if (users.length < 1000) break;
    }
    return respond(200, { contractId: 'owner-watermark-trace-v1', codesFound: codes, matches });
  }
  if (method === 'GET' && path === '/learner-funnel') {
    if (url.search) fail(400, 'query_not_supported');
    let data; try { data = await learnerFunnel(db, signin, now); } catch { fail(503, 'owner_learner_funnel_unavailable'); }
    return respond(200, data);
  }

  // ADR-239: calibration across learners, read-only, computed on read.
  if (method === 'GET' && path === '/learner-calibration') {
    if (url.search) fail(400, 'query_not_supported');
    let data; try { data = await learnerCalibration(db, signin, now); } catch { fail(503, 'owner_learner_calibration_unavailable'); }
    return respond(200, data);
  }

  if (method === 'GET' && path === '/dashboard') {
    if (url.search) fail(400, 'query_not_supported');
    const probe = (fn, ...args) => (fn ? fn(...args) : Promise.resolve(unconnected()));
    const [dash, storage, summary, snapshots, edge, r2Backup, r2Audit, restoreDrill, signals, owner] = await Promise.all([
      settle(dashboard(db, signin, now)), settle(deps.storageBuckets ? deps.storageBuckets() : Promise.reject(new Error('not_connected'))), settle(accessSummary(db, signin, now)),
      settle(infrastructureSnapshots(db)), probe(deps.edgeHealth), probe(deps.workflowHealth, 'supabase-r2-backup.yml'), probe(deps.workflowHealth, 'r2-storage-audit.yml'),
      probe(deps.workflowHealth, 'supabase-r2-restore-drill.yml'), settle(accessSignals(db, signin, now)), settle(signin.users([actor])),
    ]);
    const signalReview = signals.error ? null : accessReview(signals.data);
    if (dash.error || !dash.data || typeof dash.data !== 'object') fail(500, 'owner_dashboard_unavailable');
    if (summary.error) fail(500, 'owner_access_summary_unavailable');
    const buckets = storage.error ? null : (storage.data ?? []).map((b) => ({ id: String(b.id ?? b.name ?? ''), name: String(b.name ?? ''), public: b.public === true }));
    const providers = snapshots.error ? {} : (snapshots.data?.providers || {});
    const infrastructure = {
      ...(dash.data.infrastructure || {}),
      ownerApi: { status: 'healthy', version: 'owner-api-v2' },
      supabaseStorage: storage.error ? { status: 'degraded', bucketCount: null } : { status: 'healthy', bucketCount: buckets?.length ?? 0, buckets },
      cloudflare: edge,
      r2: { status: [r2Backup, r2Audit, restoreDrill].every((item) => item.status === 'healthy') ? 'healthy' : 'degraded', backup: r2Backup, storageAudit: r2Audit, restoreDrill },
      sentry: providers.sentry || { status: 'unavailable', source: 'not_connected' },
      resend: providers.resend || { status: 'unavailable', source: 'not_connected' },
    };
    return respond(200, { ...dash.data, owner: { userId: actor, email: owner.data?.[0]?.email ?? null, singleton: true }, learnerAdministration: summary.data,
      accessSignals: signalReview ? { needsReview: signalReview.needsReview, watching: signalReview.watching } : null, infrastructure });
  }

  if (method === 'GET' && path === '/learners') {
    if ([...url.searchParams.keys()].some((key) => key !== 'q')) fail(400, 'query_not_supported');
    const q = String(url.searchParams.get('q') || '').trim();
    if (q.length < 2 || q.length > 160) fail(400, 'owner_learner_search_query_invalid');
    let learners; try { learners = await learnerSearch(db, signin, q, now); } catch { fail(500, 'owner_learner_search_unavailable'); }
    return respond(200, { contractId: 'owner-admin-learner-search-v2', query: q, learners });
  }
  if (method === 'GET' && path === '/learner') {
    if ([...url.searchParams.keys()].some((key) => key !== 'id')) fail(400, 'query_not_supported');
    const learnerId = uuidValue(url.searchParams.get('id'), 'owner_learner_id_invalid');
    let data; try { data = await learnerDetail(db, signin, learnerId, now); } catch { fail(500, 'owner_learner_detail_unavailable'); }
    if (!data) fail(404, 'owner_learner_not_found');
    return respond(200, data);
  }

  if (method === 'POST' && path === '/learner-actions') {
    if (url.search) fail(400, 'query_not_supported');
    const input = await jsonBody(request);
    const allowedFields = new Set(['learnerId', 'action', 'reason', 'confirmation', 'requestId', 'betaAccessUntil', 'suspensionHours', 'throttleHours', 'throttleFactor']);
    if (Object.keys(input).some((key) => !allowedFields.has(key))) fail(400, 'invalid_fields');
    const learnerId = uuidValue(input.learnerId, 'owner_learner_id_invalid');
    const requestId = uuidValue(input.requestId, 'owner_request_id_invalid');
    const action = String(input.action || '');
    const reason = reasonValue(input.reason);
    const expected = { grant_beta: 'GRANT BETA', revoke_beta: 'REVOKE BETA', suspend: 'SUSPEND', restore: 'RESTORE', throttle: 'THROTTLE', unthrottle: 'UNTHROTTLE' };
    if (!(action in expected)) fail(400, 'owner_action_invalid');
    if (String(input.confirmation || '') !== expected[action]) fail(400, 'owner_action_confirmation_required');
    if (learnerId === actor) fail(403, 'owner_target_protected');

    if (action === 'throttle' || action === 'unthrottle') {
      const hours = action === 'throttle' ? Number(input.throttleHours) : null;
      const factor = action === 'throttle' ? Number(input.throttleFactor) : null;
      if (action === 'throttle' && (!Number.isSafeInteger(hours) || hours < 1 || hours > 2160)) fail(400, 'owner_throttle_duration_invalid');
      if (action === 'throttle' && (!Number.isSafeInteger(factor) || factor < 2 || factor > 100)) fail(400, 'owner_throttle_factor_invalid');
      if (action === 'unthrottle' && (input.throttleHours != null || input.throttleFactor != null)) fail(400, 'owner_throttle_duration_invalid');
      try { return respond(200, await applyThrottle(db, signin, { actor, learner: learnerId, action, hours, factor, reason, requestId, now })); } catch (e) { mapOwnerWriteError(e); }
    }
    if (action === 'grant_beta' || action === 'revoke_beta') {
      let betaUntil = null;
      if (action === 'grant_beta') {
        if (typeof input.betaAccessUntil !== 'string' || !Number.isFinite(Date.parse(input.betaAccessUntil))) fail(400, 'owner_beta_expiry_invalid');
        betaUntil = new Date(input.betaAccessUntil).toISOString();
      } else if (input.betaAccessUntil !== null && input.betaAccessUntil !== undefined) fail(400, 'owner_beta_expiry_invalid');
      try { return respond(200, await applyBetaAccess(db, signin, { actor, learner: learnerId, action, betaUntil, reason, requestId, now })); } catch (e) { mapOwnerWriteError(e); }
    }

    let beforeDetail; try { beforeDetail = await learnerDetail(db, signin, learnerId, now); } catch { fail(500, 'owner_learner_detail_unavailable'); }
    if (!beforeDetail) fail(404, 'owner_learner_not_found');
    const before = beforeDetail.learner || {};
    let banDuration = 'none';
    if (action === 'suspend') {
      if (!Number.isSafeInteger(input.suspensionHours) || Number(input.suspensionHours) < 1 || Number(input.suspensionHours) > 8760) fail(400, 'owner_suspension_duration_invalid');
      banDuration = `${Number(input.suspensionHours)}h`;
    } else if (input.suspensionHours !== null && input.suspensionHours !== undefined) fail(400, 'owner_suspension_duration_invalid');
    try { await signin.setBan(learnerId, banDuration); } catch { fail(500, 'owner_auth_action_failed'); }
    let afterDetail; try { afterDetail = await learnerDetail(db, signin, learnerId, now); } catch { afterDetail = null; }
    if (!afterDetail) {
      if (action === 'suspend') await signin.setBan(learnerId, 'none').catch(() => {});
      fail(500, 'owner_learner_detail_unavailable');
    }
    const afterState = afterDetail.learner || {};
    try { return respond(200, await recordAuthAction(db, signin, { actor, learner: learnerId, action, reason, requestId, before, afterState, now })); } catch (e) {
      if (action === 'suspend') await signin.setBan(learnerId, 'none').catch(() => {});
      else if (before?.bannedUntil && Date.parse(before.bannedUntil) > Date.now()) {
        const hours = Math.max(1, Math.ceil((Date.parse(before.bannedUntil) - Date.now()) / 3600000));
        await signin.setBan(learnerId, `${hours}h`).catch(() => {});
      }
      mapOwnerWriteError(e);
    }
  }
  return null;
}
