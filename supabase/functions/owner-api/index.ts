import { readFoundationDrafts } from './_shared/nmc-learning-foundation.js';
import { editConceptIdentity, editObjectiveWording } from './_shared/foundation-edits.js';
import { acceptConceptDraft } from './_shared/concept-acceptance.js';
import { conceptDraftRequest } from './_shared/concept-drafts.js';
import { syllabusBaselineDraftRequest } from './_shared/syllabus-baseline-drafts.js';
import { readSyllabusReviewPreflight } from './_shared/syllabus-review-preflight.js';
import { handleNmcPreview, isNmcPreviewPath } from "./_shared/nmc-preview.ts";
import { readContentCoverage } from './_shared/content-coverage.js';
import preparationCurriculum from '../../../data/preparation-curriculum.js';
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkRuntimeAccess } from "./_shared/runtime-access.ts";
import { auditCanonicalCatalog } from "../../../src/domain/catalog-integrity-audit.js";
import { buildSourceWatchReport, validateSourceSighting } from "../../../src/domain/medical-source-surveillance.js";
import { adminAssuranceForToken, strictModeFromEnv } from "../../../src/domain/admin-assurance.js";
import { auditLimit, auditTimeline, billingSummary } from "../../../src/domain/owner-records.js";
import { accessReview } from "../../../src/domain/access-protection.js";
import { extractWatermarks, watermarkCode } from "../../../src/domain/content-watermark.js";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
const publishableKey = publishableKeys.default ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const secretKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const configuredOrigins = (Deno.env.get("MLOS_ALLOWED_ORIGINS") ?? "")
  .split(",").map((value) => value.trim()).filter(Boolean);
const allowedOrigins = new Set([
  "http://127.0.0.1:3000",
  "http://localhost:3000",
  "https://medical-learning-os-preview.onrender.com",
  "https://medical-learning-os-web.medicalos.workers.dev",
  "https://feat-admin-concept-drafts-20261029-medical-learning-os-web.medicalos.workers.dev",
  "https://feat-admin-concept-acceptance-20261029-medical-learning-os-web.medicalos.workers.dev",
  "https://feat-admin-syllabus-baseline-drafts-202-medical-learning-os-web.medicalos.workers.dev",
  "https://feat-admin-syllabus-review-preflight-20-medical-learning-os-web.medicalos.workers.dev",
  ...configuredOrigins
]);
const edgeHealthUrl = Deno.env.get("MLOS_CLOUDFLARE_EDGE_HEALTH_URL") ??
  "https://medical-learning-os-web.medicalos.workers.dev/__edge-health";
const githubRepo = "mdmoazzam291/Medical_Learning_OS";

class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const fail = (status: number, code: string): never => { throw new ApiError(status, code); };

function corsHeaders(req: Request) {
  const origin = req.headers.get("origin");
  return {
    ...(origin && allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

function response(req: Request, status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

function enforceOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !allowedOrigins.has(origin)) fail(403, "origin_not_allowed");
}

function routePath(url: URL) {
  const parts = url.pathname.split("/").filter(Boolean);
  const index = parts.lastIndexOf("owner-api");
  return "/" + (index >= 0 ? parts.slice(index + 1) : parts).join("/");
}

function object(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(400, "invalid_json");
  return value as Record<string, unknown>;
}

async function jsonBody(req: Request, maxBytes = 16384) {
  const length = Number(req.headers.get("content-length") || 0);
  if (length > maxBytes) fail(413, "body_too_large");
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") || "")) fail(415, "json_required");
  const text = await req.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) fail(413, "body_too_large");
  try { return object(JSON.parse(text || "{}")); }
  catch { fail(400, "invalid_json"); }
}

function uuidValue(value: unknown, code = "invalid_uuid") {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) fail(400, code);
  return value;
}

function reasonValue(value: unknown) {
  if (typeof value !== "string" || value.trim().length < 10 || value.trim().length > 1000) fail(400, "owner_action_reason_invalid");
  return value.trim();
}

async function externalJson(url: string, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const result = await fetch(url, {
      headers: { "User-Agent": "medical-learning-os-owner-api" },
      signal: controller.signal
    });
    let payload: any = null;
    try { payload = await result.json(); } catch {}
    if (!result.ok) throw new Error(`http_${result.status}`);
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

async function cloudflareHealth() {
  try {
    const started = Date.now();
    const payload = await externalJson(edgeHealthUrl, 4500);
    return {
      status: payload?.ok === true ? "healthy" : "degraded",
      observedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
      service: String(payload?.service || "medical-learning-os-edge"),
      origin: String(payload?.origin || "")
    };
  } catch (error) {
    return { status: "unavailable", observedAt: new Date().toISOString(), error: String((error as Error)?.message || "probe_failed") };
  }
}

async function workflowHealth(file: string) {
  const url = `https://api.github.com/repos/${githubRepo}/actions/workflows/${encodeURIComponent(file)}/runs?per_page=1`;
  try {
    const payload = await externalJson(url, 4500);
    const run = Array.isArray(payload?.workflow_runs) ? payload.workflow_runs[0] : null;
    if (!run) return { status: "unavailable", workflow: file, observedAt: new Date().toISOString(), reason: "no_runs" };
    const good = run.status === "completed" && run.conclusion === "success";
    return {
      status: good ? "healthy" : run.status === "in_progress" || run.status === "queued" ? "configured" : "degraded",
      workflow: file,
      runStatus: run.status,
      conclusion: run.conclusion,
      runNumber: run.run_number,
      createdAt: run.created_at,
      updatedAt: run.updated_at,
      htmlUrl: run.html_url
    };
  } catch (error) {
    return { status: "unavailable", workflow: file, observedAt: new Date().toISOString(), error: String((error as Error)?.message || "probe_failed") };
  }
}

function mapOwnerWriteError(error: any): never {
  const message = String(error?.message || "");
  for (const code of [
    "content_admin_required",
    "owner_target_protected",
    "owner_beta_action_invalid",
    "owner_auth_action_invalid",
    "owner_action_reason_invalid",
    "owner_learner_not_found",
    "owner_beta_expiry_invalid",
    "owner_throttle_action_invalid",
    "owner_throttle_duration_invalid",
    "owner_throttle_factor_invalid"
  ]) {
    if (message.includes(code)) fail(code === "owner_learner_not_found" ? 404 : code === "content_admin_required" || code === "owner_target_protected" ? 403 : 400, code);
  }
  fail(500, "owner_action_write_failed");
}

Deno.serve(async (req: Request) => {
  try {
    enforceOrigin(req);
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
    if (!supabaseUrl || !publishableKey || !secretKey) fail(500, "server_configuration_error");
    if (!["GET", "POST"].includes(req.method)) fail(405, "method_not_allowed");

    const authorization = req.headers.get("authorization") || "";
    if (!authorization.startsWith("Bearer ")) fail(401, "unauthorized");
    const token = authorization.slice(7);

    const userClient = createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } }
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user?.id) fail(401, "unauthorized");

    const admin = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const runtimeAccess = await checkRuntimeAccess(admin, token, authData.user.id);
    if (runtimeAccess?.reason === "account_suspended") fail(403, "account_suspended");
    if (runtimeAccess?.allowed !== true) fail(401, String(runtimeAccess?.reason || "runtime_access_denied"));
    const { data: access, error: accessError } = await admin.rpc("content_admin_status_v1", {
      p_user: authData.user.id
    });
    if (accessError) fail(500, "owner_authz_unavailable");
    if (!access || typeof access !== "object" || (access as any).isAdmin !== true) fail(403, "content_admin_required");
    const assurance = adminAssuranceForToken({ token, user: authData.user, strict: strictModeFromEnv(Deno.env.get("MLOS_ADMIN_MFA_STRICT")) });
    if (!assurance.allowed) fail(assurance.status, assurance.code as string);

    const url = new URL(req.url);
    const path = routePath(url);

    if (isNmcPreviewPath(path)) {
      return await handleNmcPreview({ req, url, path, admin, userId: authData.user.id, fail,
        respond: (status, payload) => response(req, status, payload), jsonBody,
        isApiError: (e) => e instanceof ApiError });
    }

    if (req.method === "GET" && path === "/audit-events") {
      for (const key of url.searchParams.keys()) if (key !== "limit") fail(400, "query_not_supported");
      let limit = 50;
      try { limit = auditLimit(url.searchParams.get("limit")); } catch { fail(400, "audit_limit_invalid"); }
      const [learnerEvents, featureEvents] = await Promise.all([
        admin.from("owner_admin_audit_events")
          .select("id,admin_user_id,learner_id,action,reason,before_state,after_state,created_at")
          .order("created_at", { ascending: false }).limit(limit),
        admin.from("owner_feature_flag_audit_events")
          .select("id,admin_user_id,feature_key,before_audience,after_audience,reason,created_at")
          .order("created_at", { ascending: false }).limit(limit)
      ]);
      if (learnerEvents.error || featureEvents.error) fail(503, "owner_audit_unavailable");
      return response(req, 200, auditTimeline({ learnerEvents: learnerEvents.data, featureEvents: featureEvents.data, limit }));
    }

    if (req.method === "GET" && path === "/access-signals") {
      if (url.search) fail(400, "query_not_supported");
      const { data, error } = await admin.rpc("owner_access_signals_v1");
      if (error || !data || (data as any).contractId !== "owner-access-signals-v1") fail(503, "owner_access_signals_unavailable");
      return response(req, 200, data);
    }

    if (req.method === "POST" && path === "/trace-watermark") {
      if (url.search) fail(400, "query_not_supported");
      const input = await jsonBody(req);
      if (Object.keys(input).some((key) => key !== "text")) fail(400, "invalid_fields");
      if (typeof input.text !== "string" || input.text.length < 1 || input.text.length > 6000) fail(400, "trace_text_invalid");
      const codes = extractWatermarks(input.text);
      if (!codes.length) return response(req, 200, { contractId: "owner-watermark-trace-v1", codesFound: [], matches: [], note: "no_mark_found_proves_nothing" });
      const salt = Deno.env.get("MLOS_WATERMARK_SALT") || "medretica-watermark-v1";
      const matches: Array<{ code: string; learnerId: string; email: string | null }> = [];
      for (let page = 1; page <= 20; page += 1) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) fail(503, "owner_trace_users_unavailable");
        const users = data?.users ?? [];
        for (const user of users) {
          const code = await watermarkCode(user.id, salt);
          if (codes.includes(code)) matches.push({ code, learnerId: user.id, email: user.email ?? null });
        }
        if (users.length < 1000) break;
      }
      return response(req, 200, { contractId: "owner-watermark-trace-v1", codesFound: codes, matches });
    }

    if (req.method === "GET" && path === "/learner-funnel") {
      if (url.search) fail(400, "query_not_supported");
      const { data, error } = await admin.rpc("owner_learner_funnel_v1");
      if (error || !data || (data as any).contractId !== "owner-learner-funnel-v1") fail(503, "owner_learner_funnel_unavailable");
      return response(req, 200, data);
    }

    if (req.method === "GET" && path === "/billing-summary") {
      if (url.search) fail(400, "query_not_supported");
      const reads = await Promise.all([
        admin.from("consumer_billing_offers").select("offer_id,status"),
        admin.from("consumer_billing_subscriptions").select("environment,lifecycle_status").limit(10000),
        admin.from("consumer_billing_payments")
          .select("payment_id,subscription_id,environment,payment_status,amount_minor,recorded_at,provider_verified_at")
          .order("recorded_at", { ascending: false }).limit(5000),
        admin.from("consumer_billing_webhook_inbox").select("environment,processing_status")
          .in("processing_status", ["unprocessed", "needs_review"]).limit(5000)
      ]);
      const missing = reads.find((read: any) => read.error && ["42P01", "PGRST205"].includes(String(read.error.code)));
      if (missing) return response(req, 200, { contractId: "owner-billing-summary-v1", activation: "not_installed" });
      if (reads.some((read: any) => read.error)) fail(503, "owner_billing_unavailable");
      const [offers, subscriptions, payments, inbox] = reads.map((read: any) => read.data ?? []);
      return response(req, 200, billingSummary({ offers, subscriptions, payments, inbox }));
    }

    if (req.method === "GET" && path === "/dashboard") {
      if (url.search) fail(400, "query_not_supported");
      const [dashboardResult, storage, accessSummaryResult, snapshotsResult, edge, r2Backup, r2Audit, restoreDrill, signalsResult] = await Promise.all([
        admin.rpc("owner_admin_dashboard_v1"),
        admin.storage.listBuckets(),
        admin.rpc("owner_admin_access_summary_v1"),
        admin.rpc("owner_infrastructure_snapshots_v1"),
        cloudflareHealth(),
        workflowHealth("supabase-r2-backup.yml"),
        workflowHealth("r2-storage-audit.yml"),
        workflowHealth("supabase-r2-restore-drill.yml"),
        admin.rpc("owner_access_signals_v1")
      ]);
      const signalReview = signalsResult.error ? null : accessReview(signalsResult.data);
      if (dashboardResult.error || !dashboardResult.data || typeof dashboardResult.data !== "object") fail(500, "owner_dashboard_unavailable");
      if (accessSummaryResult.error) fail(500, "owner_access_summary_unavailable");
      const buckets = storage.error ? null : (storage.data ?? []).map((bucket: any) => ({
        id: String(bucket.id ?? bucket.name ?? ""),
        name: String(bucket.name ?? ""),
        public: bucket.public === true
      }));
      const providerSnapshots = snapshotsResult.error ? {} : ((snapshotsResult.data as any)?.providers || {});
      const infrastructure = {
        ...((dashboardResult.data as any).infrastructure || {}),
        ownerApi: { status: "healthy", version: "owner-api-v2" },
        supabaseStorage: storage.error
          ? { status: "degraded", bucketCount: null }
          : { status: "healthy", bucketCount: buckets?.length ?? 0, buckets },
        cloudflare: edge,
        r2: { status: [r2Backup, r2Audit, restoreDrill].every((item: any) => item.status === "healthy") ? "healthy" : "degraded", backup: r2Backup, storageAudit: r2Audit, restoreDrill },
        sentry: providerSnapshots.sentry || { status: "unavailable", source: "not_connected" },
        resend: providerSnapshots.resend || { status: "unavailable", source: "not_connected" }
      };
      return response(req, 200, {
        ...(dashboardResult.data as Record<string, unknown>),
        owner: { userId: authData.user.id, email: authData.user.email ?? null, singleton: true },
        learnerAdministration: accessSummaryResult.data,
        accessSignals: signalReview ? { needsReview: signalReview.needsReview, watching: signalReview.watching } : null,
        infrastructure
      });
    }

    if (path === "/foundation-objective-drafts") {
      try {
        return response(req, 200, await readFoundationDrafts({admin, actor: authData.user.id, method: req.method, params: url.searchParams}));
      } catch (error) {
        const problem=error as {status?: number; code?: string};
        fail(problem.status || 503, problem.code || "foundation_drafts_unavailable");
      }
    }

    if (path === "/concept-identity-edits" || path === "/foundation-objective-edits") {
      try {
        const handler = path === "/concept-identity-edits" ? editConceptIdentity : editObjectiveWording;
        return response(req, 200, await handler({ admin, actor: authData.user.id, method: req.method, params: url.searchParams,
          input: req.method === "POST" ? await jsonBody(req, 16384) : undefined }));
      } catch (error) {
        const problem = error as { status?: number; code?: string };
        fail(problem.status || 503, problem.code || "foundation_edit_unavailable");
      }
    }

    if (path.startsWith("/syllabus-review-preflight/")) {
      const match=/^\/syllabus-review-preflight\/([a-fA-F0-9-]{36})$/.exec(path);
      if (!match) fail(404, "not_found");
      try {
        return response(req, 200, await readSyllabusReviewPreflight({
          admin, actor: authData.user.id, method: req.method, params: url.searchParams, baselineId: match[1]
        }));
      } catch (error) {
        const problem=error as { status?: number; code?: string };
        fail(problem.status || 503, problem.code || "syllabus_review_preflight_unavailable");
      }
    }

    if (path === "/syllabus-baseline-drafts" || path.startsWith("/syllabus-baseline-drafts/")) {
      const match=/^\/syllabus-baseline-drafts(?:\/([a-fA-F0-9-]{36}))?$/.exec(path);
      if(!match)fail(404,"not_found");
      try {
        return response(req,200,await syllabusBaselineDraftRequest({admin,actor:authData.user.id,
          method:req.method,params:url.searchParams,baselineId:match[1]||null,
          input:req.method==="POST"?await jsonBody(req,200000):undefined}));
      } catch(error) {
        const problem=error as {status?:number;code?:string};
        fail(problem.status||503,problem.code||"syllabus_baseline_unavailable");
      }
    }

    if (path === "/concept-draft-accept") {
      try {
        return response(req, 200, await acceptConceptDraft({ admin, actor: authData.user.id,
          method: req.method, params: url.searchParams,
          input: req.method === "POST" ? await jsonBody(req, 8192) : undefined }));
      } catch (error) {
        const problem = error as { status?: number; code?: string };
        fail(problem.status || 503, problem.code || "concept_accept_unavailable");
      }
    }

    if (path === "/concept-drafts" || path.startsWith("/concept-drafts/")) {
      const match = /^\/concept-drafts(?:\/([a-fA-F0-9-]{36}))?$/.exec(path);
      if (!match) fail(404, "not_found");
      try {
        return response(req, 200, await conceptDraftRequest({ admin, actor: authData.user.id,
          method: req.method, params: url.searchParams, proposalId: match[1] || null,
          input: req.method === "POST" ? await jsonBody(req, 262144) : undefined }));
      } catch (error) {
        const problem = error as { status?: number; code?: string };
        fail(problem.status || 503, problem.code || "concept_draft_unavailable");
      }
    }

    if (req.method === "GET" && path === "/content-coverage") {
      try {
        return response(req, 200, await readContentCoverage({ admin, actor: authData.user.id,
          params: url.searchParams, registryVersion: preparationCurriculum.registryVersion }));
      } catch (error) {
        const problem = error as { status?: number; code?: string };
        fail(problem.status || 503, problem.code || "coverage_snapshot_unavailable");
      }
    }

    if (req.method === "GET" && path === "/content-integrity") {
      if (url.search) fail(400, "query_not_supported");
      // Service-role reads occur only after server-verified singleton Admin + runtime access.
      // Never return stems, answer keys, learner data, or raw source documents.
      const cap = 1000;
      const bounded = async (table: string, columns: string) => {
        const { data, error, count } = await admin.from(table).select(columns, { count: "exact" }).range(0, cap - 1);
        if (error) fail(503, "integrity_read_unavailable");
        if (!Number.isSafeInteger(count) || count < 0 || count > cap || !Array.isArray(data) || data.length !== count) {
          fail(503, "integrity_snapshot_incomplete");
        }
        return data;
      };
      const catalogResult = await admin.from("study_catalog").select("version,body,updated_at").eq("id", 1).single();
      if (catalogResult.error || !catalogResult.data?.body) fail(503, "integrity_catalog_unavailable");
      const first = catalogResult.data;
      // Prevent a heavy catalog blob from exhausting an edge worker. No partial "healthy" report.
      if (JSON.stringify(first.body).length > 8_000_000) fail(503, "integrity_snapshot_too_large");
      const [notes, links, questionMetadata, conceptMetadata] = await Promise.all([
        bounded("neural_canonical_note_versions", "id,concept_id,status,source_ids,supersedes_id"),
        bounded("content_library_note_question_links", "note_version_id,question_id,relation"),
        bounded("content_library_question_metadata", "question_id,origins,concept_links_version_id"),
        bounded("content_library_concept_metadata", "concept_id")
      ]);
      const confirmation = await admin.from("study_catalog").select("version,updated_at").eq("id", 1).single();
      if (confirmation.error || !confirmation.data ||
        confirmation.data.version !== first.version || confirmation.data.updated_at !== first.updated_at) {
        fail(409, "integrity_catalog_changed_retry");
      }
      let audit;
      try {
        audit = auditCanonicalCatalog({
          catalog: first.body, notes, links, questionMetadata, conceptMetadata,
          catalogVersion: Number(first.version)
        });
      } catch {
        fail(503, "integrity_snapshot_invalid");
      }
      return response(req, 200, { ...audit, observedAt: new Date().toISOString() });
    }

    if ((req.method === "GET" && path === "/source-watch") ||
        (req.method === "POST" && path === "/source-watch/sightings")) {
      if (url.search) fail(400, "query_not_supported");
      const readCatalog = async () => {
        const { data, error } = await admin.from("study_catalog")
          .select("version,body,updated_at").eq("id", 1).single();
        if (error || !data?.body || !Array.isArray(data.body.sources) ||
          data.body.sources.length > 1000 || JSON.stringify(data.body).length > 8_000_000) {
          fail(503, "source_watch_catalog_unavailable");
        }
        return data;
      };
      const catalog = await readCatalog();
      if (req.method === "GET") {
        // All source-watch readings are owner-authorized, capped and read-only.
        const [notesResponse, observationsResponse] = await Promise.all([
          admin.from("neural_canonical_note_versions")
            .select("id,status,source_ids", { count: "exact" }).range(0, 999),
          admin.from("owner_medical_source_observations")
            .select("id,source_id,cited_version,observed_version,kind,evidence_url,evidence_note,recorded_at", { count: "exact" })
            .order("recorded_at", { ascending: false }).range(0, 999)
        ]);
        for (const result of [notesResponse, observationsResponse]) {
          if (result.error || !Number.isSafeInteger(result.count) ||
            result.count > 1000 || !Array.isArray(result.data) ||
            result.data.length !== result.count) fail(503, "source_watch_snapshot_incomplete");
        }
        const after = await admin.from("study_catalog")
          .select("version,updated_at").eq("id", 1).single();
        if (after.error || !after.data ||
          after.data.version !== catalog.version || after.data.updated_at !== catalog.updated_at) {
          fail(409, "source_watch_catalog_changed_retry");
        }
        let projected;
        try {
          projected = buildSourceWatchReport({
            catalog: catalog.body,
            notes: notesResponse.data, observations: observationsResponse.data,
            catalogVersion: Number(catalog.version)
          });
        } catch {
          fail(503, "source_watch_projection_unavailable");
        }
        return response(req, 200, { ...projected, asOf: new Date().toISOString() });
      }
      const input = await jsonBody(req, 10000);
      if (!Number.isSafeInteger(Number(catalog.version)) ||
        input.catalogVersion !== Number(catalog.version)) fail(409, "source_watch_stale_catalog");
      let row;
      try { row = validateSourceSighting(input, catalog.body.sources); }
      catch { fail(400, "source_watch_sighting_invalid"); }
      const prepared = { ...row, recorded_by: authData.user.id };
      const inserted = await admin.from("owner_medical_source_observations")
        .insert(prepared).select("id,request_id,recorded_at").single();
      if (inserted.error) {
        if (inserted.error.code !== "23505") fail(503, "source_watch_write_unavailable");
        const old = await admin.from("owner_medical_source_observations")
          .select("id,request_id,recorded_at,recorded_by,source_id,kind,cited_version,observed_version,evidence_url,evidence_note,catalog_version")
          .eq("request_id", row.request_id).single();
        if (old.error || !old.data) fail(409, "source_watch_request_conflict");
        if (old.data.recorded_by !== authData.user.id ||
          Object.entries(row).some(([key,value]) => old.data[key] !== value)) {
          fail(409, "source_watch_request_conflict");
        }
        return response(req, 200, {
          contractId: "owner-medical-source-sighting-receipt-v1",
          observationId: old.data.id, recordedAt: old.data.recorded_at,
          reusedExisting: true, clinicalApprovalGranted: false
        });
      }
      return response(req, 200, {
        contractId: "owner-medical-source-sighting-receipt-v1",
        observationId: inserted.data.id, recordedAt: inserted.data.recorded_at,
        reusedExisting: false, clinicalApprovalGranted: false
      });
    }

    if (req.method === "GET" && path === "/learners") {
      if ([...url.searchParams.keys()].some((key) => key !== "q")) fail(400, "query_not_supported");
      const q = String(url.searchParams.get("q") || "").trim();
      if (q.length < 2 || q.length > 160) fail(400, "owner_learner_search_query_invalid");
      const { data, error } = await admin.rpc("owner_admin_learner_search_v1", { p_query: q });
      if (error) fail(500, "owner_learner_search_unavailable");
      const learners = Array.isArray((data as any)?.learners) ? (data as any).learners : [];
      const enriched = await Promise.all(learners.map(async (learner: any) => {
        const detail = await admin.rpc("owner_admin_learner_detail_v1", { p_learner: learner.id });
        return detail.error || !detail.data ? learner : { ...learner, ...(detail.data as any).learner };
      }));
      return response(req, 200, { contractId: "owner-admin-learner-search-v2", query: q, learners: enriched });
    }

    if (req.method === "GET" && path === "/learner") {
      if ([...url.searchParams.keys()].some((key) => key !== "id")) fail(400, "query_not_supported");
      const learnerId = uuidValue(url.searchParams.get("id"), "owner_learner_id_invalid");
      const { data, error } = await admin.rpc("owner_admin_learner_detail_v1", { p_learner: learnerId });
      if (error) fail(500, "owner_learner_detail_unavailable");
      if (!data) fail(404, "owner_learner_not_found");
      return response(req, 200, data);
    }

    if (req.method === "GET" && path === "/feature-flags") {
      if (url.search) fail(400, "query_not_supported");
      const { data, error } = await admin.rpc("owner_feature_flags_v1");
      if (error) fail(500, "owner_feature_flags_unavailable");
      return response(req, 200, data);
    }

    if (req.method === "POST" && path === "/feature-flags") {
      if (url.search) fail(400, "query_not_supported");
      const input = await jsonBody(req);
      const allowedFields = new Set(["featureKey","audience","reason","confirmation","requestId"]);
      if (Object.keys(input).some((key) => !allowedFields.has(key))) fail(400, "invalid_fields");
      const featureKey = String(input.featureKey || "");
      if (!/^[a-z][a-z0-9_]{2,63}$/.test(featureKey)) fail(400, "owner_feature_key_invalid");
      const audience = String(input.audience || "");
      if (!["all","beta","off"].includes(audience)) fail(400, "owner_feature_audience_invalid");
      const reason = reasonValue(input.reason);
      const requestId = uuidValue(input.requestId, "owner_request_id_invalid");
      if (String(input.confirmation || "") !== "SET FEATURE AUDIENCE") fail(400, "owner_action_confirmation_required");
      const { data, error } = await admin.rpc("owner_admin_set_feature_flag_v1", {
        p_actor: authData.user.id,
        p_feature: featureKey,
        p_audience: audience,
        p_reason: reason,
        p_request_id: requestId
      });
      if (error) {
        const message = String(error.message || "");
        if (message.includes("owner_feature_not_found")) fail(404, "owner_feature_not_found");
        if (message.includes("owner_feature_audience_invalid")) fail(400, "owner_feature_audience_invalid");
        if (message.includes("owner_action_reason_invalid")) fail(400, "owner_action_reason_invalid");
        if (message.includes("content_admin_required")) fail(403, "content_admin_required");
        fail(500, "owner_feature_flag_write_failed");
      }
      return response(req, 200, data);
    }

    if (req.method === "GET" && path === "/infrastructure-alerts") {
      if (url.search) fail(400, "query_not_supported");
      const { data, error } = await admin.rpc("owner_infrastructure_alerts_v1");
      if (error) fail(500, "owner_infrastructure_alerts_unavailable");
      return response(req, 200, data);
    }

    if (req.method === "POST" && path === "/learner-actions") {
      if (url.search) fail(400, "query_not_supported");
      const input = await jsonBody(req);
      const allowedFields = new Set(["learnerId","action","reason","confirmation","requestId","betaAccessUntil","suspensionHours","throttleHours","throttleFactor"]);
      if (Object.keys(input).some((key) => !allowedFields.has(key))) fail(400, "invalid_fields");
      const learnerId = uuidValue(input.learnerId, "owner_learner_id_invalid");
      const requestId = uuidValue(input.requestId, "owner_request_id_invalid");
      const action = String(input.action || "");
      const reason = reasonValue(input.reason);
      const expectedConfirmations: Record<string, string> = {
        grant_beta: "GRANT BETA",
        revoke_beta: "REVOKE BETA",
        suspend: "SUSPEND",
        restore: "RESTORE",
        throttle: "THROTTLE",
        unthrottle: "UNTHROTTLE"
      };
      if (!(action in expectedConfirmations)) fail(400, "owner_action_invalid");
      if (String(input.confirmation || "") !== expectedConfirmations[action]) fail(400, "owner_action_confirmation_required");
      if (learnerId === authData.user.id) fail(403, "owner_target_protected");

      if (action === "throttle" || action === "unthrottle") {
        const hours = action === "throttle" ? Number(input.throttleHours) : null;
        const factor = action === "throttle" ? Number(input.throttleFactor) : null;
        if (action === "throttle" && (!Number.isSafeInteger(hours) || (hours as number) < 1 || (hours as number) > 2160)) fail(400, "owner_throttle_duration_invalid");
        if (action === "throttle" && (!Number.isSafeInteger(factor) || (factor as number) < 2 || (factor as number) > 100)) fail(400, "owner_throttle_factor_invalid");
        if (action === "unthrottle" && (input.throttleHours != null || input.throttleFactor != null)) fail(400, "owner_throttle_duration_invalid");
        const { data, error } = await admin.rpc("owner_admin_apply_throttle_v1", {
          p_actor: authData.user.id, p_learner: learnerId, p_action: action,
          p_hours: hours, p_factor: factor, p_reason: reason, p_request_id: requestId
        });
        if (error) mapOwnerWriteError(error);
        return response(req, 200, data);
      }

      if (action === "grant_beta" || action === "revoke_beta") {
        let betaUntil: string | null = null;
        if (action === "grant_beta") {
          if (typeof input.betaAccessUntil !== "string" || !Number.isFinite(Date.parse(input.betaAccessUntil))) fail(400, "owner_beta_expiry_invalid");
          betaUntil = new Date(input.betaAccessUntil).toISOString();
        } else if (input.betaAccessUntil !== null && input.betaAccessUntil !== undefined) {
          fail(400, "owner_beta_expiry_invalid");
        }
        const { data, error } = await admin.rpc("owner_admin_apply_beta_access_v1", {
          p_actor: authData.user.id,
          p_learner: learnerId,
          p_action: action,
          p_beta_until: betaUntil,
          p_reason: reason,
          p_request_id: requestId
        });
        if (error) mapOwnerWriteError(error);
        return response(req, 200, data);
      }

      const detailBefore = await admin.rpc("owner_admin_learner_detail_v1", { p_learner: learnerId });
      if (detailBefore.error) fail(500, "owner_learner_detail_unavailable");
      if (!detailBefore.data) fail(404, "owner_learner_not_found");
      const before = (detailBefore.data as any).learner || {};

      let banDuration = "none";
      if (action === "suspend") {
        if (!Number.isSafeInteger(input.suspensionHours) || Number(input.suspensionHours) < 1 || Number(input.suspensionHours) > 8760) fail(400, "owner_suspension_duration_invalid");
        banDuration = `${Number(input.suspensionHours)}h`;
      } else if (input.suspensionHours !== null && input.suspensionHours !== undefined) {
        fail(400, "owner_suspension_duration_invalid");
      }

      const { error: authWriteError } = await admin.auth.admin.updateUserById(learnerId, { ban_duration: banDuration });
      if (authWriteError) fail(500, "owner_auth_action_failed");

      const detailAfter = await admin.rpc("owner_admin_learner_detail_v1", { p_learner: learnerId });
      if (detailAfter.error || !detailAfter.data) {
        if (action === "suspend") await admin.auth.admin.updateUserById(learnerId, { ban_duration: "none" });
        fail(500, "owner_learner_detail_unavailable");
      }
      const after = (detailAfter.data as any).learner || {};

      const audit = await admin.rpc("owner_admin_record_auth_action_v1", {
        p_actor: authData.user.id,
        p_learner: learnerId,
        p_action: action,
        p_reason: reason,
        p_request_id: requestId,
        p_before: before,
        p_after: after
      });
      if (audit.error) {
        if (action === "suspend") {
          await admin.auth.admin.updateUserById(learnerId, { ban_duration: "none" });
        } else if (before?.bannedUntil && Date.parse(before.bannedUntil) > Date.now()) {
          const hours = Math.max(1, Math.ceil((Date.parse(before.bannedUntil) - Date.now()) / 3600000));
          await admin.auth.admin.updateUserById(learnerId, { ban_duration: `${hours}h` });
        }
        mapOwnerWriteError(audit.error);
      }
      return response(req, 200, audit.data);
    }

    fail(404, "not_found");
  } catch (error) {
    if (error instanceof ApiError) return response(req, error.status, { error: error.code });
    console.error(JSON.stringify({ event: "owner_api_unhandled", code: "internal_error" }));
    return response(req, 500, { error: "internal_error" });
  }
});
