// Answer-confidence capture (beta), merged from the former learner-experiment-api edge function.
// Observational self-report only: it never touches scoring, revision or recommendation state.
// study-api has already verified the learner's sign-in and runtime access before these routes run.
const confidenceValues = new Set(["guess", "unsure", "fairly_sure", "certain"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Fail = (status: number, code: string) => never;

export const isConfidenceValue = (value: unknown) => typeof value === "string" && confidenceValues.has(value);

// Records confidence for the answer just accepted in the same /sessions/:id/answer request.
// Never throws: a confidence failure must not turn a saved answer into an error.
export async function recordConfidenceWithAnswer(admin: any, learnerId: string, sessionId: string, confidence: string) {
  try {
    const { data: allowed, error: featureError } = await admin.rpc("learner_feature_allowed_v1", { p_user: learnerId, p_feature: "answer_confidence_capture" });
    if (featureError) return { saved: false, code: "feature_entitlement_unavailable" };
    if (allowed !== true) return { saved: false, code: "feature_not_enabled" };
    const { data, error } = await admin.rpc("study_record_answer_confidence_v1", { p_learner: learnerId, p_session: sessionId, p_confidence: confidence });
    if (error) return { saved: false, code: "answer_confidence_write_failed" };
    if (data?.error) return { saved: false, code: String(data.error) };
    return { saved: true, code: null };
  } catch {
    return { saved: false, code: "answer_confidence_write_failed" };
  }
}

export const isAnswerConfidencePath = (path: string) => path === "/answer-confidence" || path.startsWith("/answer-confidence/");

export async function handleAnswerConfidence({ req, url, path, admin, learnerId, fail, respond, jsonBody }: {
  req: Request; url: URL; path: string; admin: any; learnerId: string; fail: Fail;
  respond: (status: number, payload: unknown) => Response; jsonBody: (req: Request, max: number) => Promise<any>;
}) {
  const sub = path.slice("/answer-confidence".length) || "/";
  if (url.search) fail(400, "query_not_supported");

  if (req.method === "GET" && sub === "/status") {
    const { data, error } = await admin.rpc("learner_feature_allowed_v1", { p_user: learnerId, p_feature: "answer_confidence_capture" });
    if (error) fail(500, "feature_entitlement_unavailable");
    return respond(200, { contractId: "answer-confidence-feature-status-v1", featureKey: "answer_confidence_capture", enabled: data === true, authority: "server_entitlement" });
  }

  if (req.method === "GET" && sub === "/export") {
    const { data, error } = await admin.from("study_answer_confidence_events")
      .select("id,attempt_id,question_version_id,confidence,scale_id,prompt_id,recorded_at")
      .eq("learner_id", learnerId)
      .order("recorded_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) fail(500, "answer_confidence_export_failed");
    return respond(200, {
      contractId: "answer-confidence-export-v1",
      answerConfidence: (data ?? []).map((row: any) => ({
        schemaVersion: 1, type: "confidence.recorded", id: row.id, attemptId: row.attempt_id,
        questionVersionId: row.question_version_id, confidence: row.confidence, scaleId: row.scale_id,
        promptId: row.prompt_id, recordedAt: row.recorded_at,
        inferenceAuthority: false, scoringAuthority: false, recommendationAuthority: false
      }))
    });
  }

  if (req.method === "POST" && sub === "/") {
    const input = await jsonBody(req, 4096);
    if (Object.keys(input).some((key) => !["sessionId", "confidence"].includes(key)) ||
        !("sessionId" in input) || !("confidence" in input)) fail(400, "invalid_fields");
    if (typeof input.sessionId !== "string" || !UUID.test(input.sessionId)) fail(400, "invalid_session_id");
    const confidence = String(input.confidence || "");
    if (!confidenceValues.has(confidence)) fail(400, "answer_confidence_invalid");
    const { data: allowed, error: featureError } = await admin.rpc("learner_feature_allowed_v1", { p_user: learnerId, p_feature: "answer_confidence_capture" });
    if (featureError) fail(500, "feature_entitlement_unavailable");
    if (allowed !== true) fail(403, "feature_not_enabled");
    const { data, error } = await admin.rpc("study_record_answer_confidence_v1", { p_learner: learnerId, p_session: input.sessionId, p_confidence: confidence });
    if (error) fail(500, "answer_confidence_write_failed");
    if (data?.error === "session_not_found") fail(404, data.error);
    if (data?.error === "accepted_attempt_not_found") fail(409, data.error);
    if (data?.error === "conflicting_answer_confidence") fail(409, data.error);
    if (data?.error) fail(500, "answer_confidence_write_failed");
    return respond(200, data);
  }

  return fail(404, "not_found");
}
