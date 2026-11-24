// NMC admin learner preview and concept batch acceptance (merged from the former
// nmc-admin-preview edge function). Admin-only: owner-api runs its admin, runtime-access
// and two-factor gate before any of these routes. Reads commit-pinned, checksum-verified
// data; the only write is the typed batch-accept database function.
import { validatePreviewData, parsePreviewFilters, previewPage } from "../../../../src/domain/nmc-admin-learner-preview.js";
import { validateBatch, batchSummary, parseAcceptRequest, batchAcceptInput, validateRevisionBatch, revisionSummary, revisionAcceptInput } from "../../../../src/domain/nmc-concept-batch.js";

export const DATA_URL = "https://raw.githubusercontent.com/mdmoazzam291/Medical_Learning_OS/bfd1f243d89cb9694dcdaff3f266cd2ee802a2e3/data/nmc-admin-learner-preview.json";
export const DATA_SHA256 = "911a34f2416b3219d7ea09d37c79a30912e120a11bb65b5a6e13c656ab4bb672";

export const BATCH_URL = "https://raw.githubusercontent.com/mdmoazzam291/Medical_Learning_OS/235dd578377582fe2a9111d101db2704233151ee/docs/evidence/2026-11-17-nmc-concept-subject-revisions-batch-v1.json";
export const BATCH_SHA256 = "1172a375ab96c47ca238b971b2b1340bb54b4890ae3d90e447af20bba78a8d5d";


type Fail = (status: number, code: string) => never;
const cache = new Map<string, any>();
async function pinnedJson(url: string, sha: string, validate: (x: any) => any, fail: Fail) {
  if (cache.has(url)) return cache.get(url);
  const res = await fetch(url, { headers: { "User-Agent": "medical-learning-os-owner-api-nmc-preview" } });
  if (!res.ok) fail(503, "pinned_data_unavailable");
  const bytes = new Uint8Array(await res.arrayBuffer());
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (digest !== sha) fail(503, "pinned_data_checksum_mismatch");
  let value;
  try { value = validate(JSON.parse(new TextDecoder().decode(bytes))); } catch { fail(503, "pinned_data_invalid"); }
  cache.set(url, value);
  return value;
}
// The pinned batch is either a concept batch or a subject-revision batch (kind "subject-revision").
const isRevision = (b: any) => b?.kind === "subject-revision";

export const isNmcPreviewPath = (path: string) => path === "/nmc-preview" || path.startsWith("/nmc-preview/");

export async function handleNmcPreview({ req, url, path, admin, userId, fail, respond, jsonBody, isApiError }: {
  req: Request; url: URL; path: string; admin: any; userId: string; fail: Fail;
  respond: (status: number, payload: unknown) => Response; jsonBody: (req: Request, max: number) => Promise<any>; isApiError: (e: unknown) => boolean;
}) {
  const sub = path.slice("/nmc-preview".length) || "/";
  if (sub === "/batch" && req.method === "GET") {
    const batch = await pinnedJson(BATCH_URL, BATCH_SHA256, (b: any) => isRevision(b) ? validateRevisionBatch(b) : validateBatch(b), fail);
    const table = isRevision(batch) ? "content_concept_revision_batches" : "content_concept_batch_acceptances";
    const { data: done, error } = await admin.from(table).select("batch_id,accepted_at,item_count").eq("batch_id", batch.batchId).maybeSingle();
    if (error) fail(503, "batch_state_unavailable");
    return respond(200, isRevision(batch) ? revisionSummary(batch, done) : batchSummary(batch, done));
  }
  if (sub === "/batch-accept" && req.method === "POST") {
    const batch = await pinnedJson(BATCH_URL, BATCH_SHA256, (b: any) => isRevision(b) ? validateRevisionBatch(b) : validateBatch(b), fail);
    let decision;
    try { decision = parseAcceptRequest(await jsonBody(req, 8192), batch.batchId); } catch (e) { if (isApiError(e)) throw e; fail(400, "batch_accept_invalid"); }
    const { data, error } = isRevision(batch)
      ? await admin.rpc("concept_subject_revision_batch_v1", { p_actor: userId, p_input: revisionAcceptInput(batch, BATCH_SHA256, decision!) })
      : await admin.rpc("concept_batch_accept_v1", { p_actor: userId, p_input: batchAcceptInput(batch, BATCH_SHA256, decision!) });
    if (error) {
      const code = String(error.message || "").match(/concept_[a-z_]+/)?.[0] || "batch_accept_failed";
      fail(code === "content_admin_required" ? 403 : 409, code);
    }
    return respond(200, data);
  }
  if (sub !== "/" || req.method !== "GET") fail(404, "not_found");
  let filters;
  try {
    if ([...url.searchParams.keys()].some((k) => url.searchParams.getAll(k).length !== 1)) throw new Error();
    filters = parsePreviewFilters(Object.fromEntries(url.searchParams));
  } catch { fail(400, "preview_filter_invalid"); }
  const data = await pinnedJson(DATA_URL, DATA_SHA256, validatePreviewData, fail);
  try { return respond(200, previewPage(data, filters)); } catch { fail(400, "preview_filter_invalid"); }
}
