// ADR-242: the research gate and the alternate-pair review cards (moved from admin.js; they now take
// the console state as an argument, otherwise unchanged).
// ADR-243: no eyebrows in these panels (ADR-238's rule): a label that gives a status is a status
// token after its heading; a label that names a block is that block's heading.
import { statusToken } from './admin-today-view.js';

export const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function questionCard(label, q) {
  const options = Array.isArray(q?.options)
    ? q.options.map(option => '<li>' + (option?.optionId === q?.answerOptionId ? '<strong>✓ ' : '') + escape(option?.text || '') + (option?.optionId === q?.answerOptionId ? '</strong>' : '') + '</li>').join('')
    : '';
  const packet = q?.reviewPacket || {};
  const sources = Array.isArray(packet.sources)
    ? packet.sources.map(source =>
        '<li><strong>' + escape(source?.title || source?.sourceId || 'Source') + '</strong>' +
        (source?.version ? ' · ' + escape(source.version) : '') +
        (source?.rightsStatus ? ' · rights: ' + escape(source.rightsStatus) : '') + '</li>'
      ).join('')
    : '';
  const reviews = Array.isArray(packet.reviewSummary)
    ? packet.reviewSummary.map(review =>
        '<span class="badge">' + escape(review?.kind || 'review') + ': ' + escape(review?.decision || 'unknown') + '</span>'
      ).join(' ')
    : '';
  const provenance = packet?.provenance?.kind
    ? '<p class="muted">Provenance: ' + escape(packet.provenance.kind) + (packet.changeReason ? ' · ' + escape(packet.changeReason) : '') + '</p>'
    : '';
  const reviewPacket = '<div class="review-packet"><h4>Human review packet</h4>' +
    (sources ? '<ul>' + sources + '</ul>' : '<p class="muted">No source metadata attached.</p>') +
    (reviews ? '<p>' + reviews + '</p>' : '') + provenance + '</div>';
  return '<article class="source-card"><h3>' + escape(label) + '</h3><p class="muted">' + escape(q?.questionVersionId || '') + '</p><p>' + escape(q?.stem || '') + '</p><ol>' + options + '</ol><p class="muted">' + escape(q?.explanation || '') + '</p>' + reviewPacket + '</article>';
}

export function pairPanel(pair, index, state) {
  const existing = pair?.validation;
  if (existing) {
    return '<section class="panel" id="m11c-pair-' + (index + 1) + '"><div class="section-heading"><div><h2>' + escape(pair.primaryConceptId) + '</h2></div><span class="badge">Already ' + escape(existing.decision) + '</span></div>' +
      '<div class="two-column">' + questionCard('Question A', pair.questionA) + questionCard('Question B', pair.questionB) + '</div>' +
      '<p class="muted">This pair already has immutable validation evidence. Revised question versions require a new validation.</p></section>';
  }

  return '<section class="panel" id="m11c-pair-' + (index + 1) + '"><div class="section-heading"><div><h2>' + escape(pair.primaryConceptId) + '</h2></div><span class="badge">Admin only</span></div>' +
    '<div class="two-column">' + questionCard('Question A', pair.questionA) + questionCard('Question B', pair.questionB) + '</div>' +
    '<form class="transfer-pair-form" data-a="' + escape(pair.questionA.questionVersionId) + '" data-b="' + escape(pair.questionB.questionVersionId) + '">' +
      '<div class="two-column">' +
        '<label>Decision<select name="decision" required><option value="">Choose…</option><option value="validated">Validate pair</option><option value="rejected">Reject pair</option></select></label>' +
        '<label>Surface novelty<select name="surfaceNovelty" required><option value="">Choose…</option><option value="moderate">Moderate</option><option value="high">High</option><option value="low">Low</option></select></label>' +
        '<label>Construct alignment<select name="constructAlignment" required><option value="">Choose…</option><option value="same_primary_construct">Same primary construct</option><option value="related_construct">Related construct</option><option value="mismatch">Mismatch</option></select></label>' +
        '<label>Reasoning alignment<select name="reasoningAlignment" required><option value="">Choose…</option><option value="comparable">Comparable</option><option value="bounded_difference">Bounded difference</option><option value="materially_different">Materially different</option></select></label>' +
        '<label>Difficulty comparability<select name="difficultyComparability" required><option value="">Choose…</option><option value="comparable">Comparable</option><option value="bounded_difference">Bounded difference</option><option value="unknown">Unknown</option><option value="materially_different">Materially different</option></select></label>' +
        '<label>Cue-overlap risk<select name="cueOverlapRisk" required><option value="">Choose…</option><option value="low">Low</option><option value="moderate">Moderate</option><option value="high">High</option></select></label>' +
      '</div>' +
      '<label><input type="checkbox" name="retentionProbeComparable"> Also valid for the preregistered retention-probe feasibility protocol</label>' +
      '<label>Validation notes<textarea name="notes" minlength="20" maxlength="4000" required placeholder="State why the pair is or is not sufficiently novel, aligned and comparable."></textarea></label>' +
      '<label class="review-attestation"><input type="checkbox" name="attested" required> I personally inspected both exact published question versions and this judgment is my human research validation.</label>' +
      '<div class="review-actions"><button class="primary" type="submit" ' + (state.submitting ? 'disabled' : '') + '>Record immutable validation</button></div>' +
      '<p class="muted">Validation does not activate probes, change mastery, or grant Study Now authority.</p>' +
    '</form></section>';
}

export function gateStatus(label, ok) {
  return '<div><strong>' + (ok ? '✓' : '○') + '</strong><span>' + escape(label) + '</span></div>';
}

export function researchGatePanel(state) {
  const gate = state.researchGate;
  if (!gate) {
    return '<section class="panel" id="research-gate"><div class="section-heading"><div><h2>Research readiness unavailable.</h2>' + statusToken('unknown', 'Not checked') + '</div></div><p class="muted">No activation control is exposed when canonical readiness cannot be loaded.</p></section>';
  }

  const readiness = gate.activationReadiness?.readiness || {};
  const next = gate.nextAction || {};
  const blockers = Array.isArray(readiness.blockingReasons) ? readiness.blockingReasons : [];
  const metrics =
    '<div class="metrics">' +
      gateStatus('Published alternate pair', readiness.hasPublishedAlternateItemPair === true) +
      gateStatus('Protocol preregistered', readiness.protocolPreregistered === true) +
      gateStatus('Human-validated comparable pair', readiness.validatedPairMetadataAvailable === true) +
      gateStatus('Learner opt-in path', readiness.learnerOptInPathAvailable === true) +
    '</div>';

  let action;
  const authorizationReadiness = gate.activationReadiness?.activationAuthorizationReadiness || {};
  const authorizationState = authorizationReadiness?.readiness || {};
  const protocol = gate.activationReadiness?.protocol || {};
  const protocolAssignment = protocol?.protocol?.assignment || {};
  const currentAuthorization = authorizationReadiness?.currentAuthorization || null;

  if (next.kind === 'human-transfer-pair-validation') {
    action = '<div class="section-heading"><div><h2>Human pair validation is the next research gate.</h2>' + statusToken('critical', 'Action required · blocking') + '</div><span class="badge">1st priority</span></div>' +
      '<p>' + escape(next.pendingCount || 0) + ' published alternate pair review is waiting for the content admin. This judgment must come from direct human inspection of both exact versions.</p>' +
      '<p><a class="primary action-link" href="#m11c-pair-1">Review the blocking pair ↓</a></p>';
  } else if (next.kind === 'awaiting-current-learner-opt-in') {
    action = '<div class="section-heading"><div><h2>At least one learner must currently opt in before authorization.</h2>' + statusToken('warning', 'Blocked by participation') + '</div><span class="badge">0 participants</span></div>' +
      '<p>The consent feature exists, but authorization is intentionally impossible with no active participant. Learners opt in from Account; no admin may opt them in.</p>';
  } else if (next.kind === 'retention-probe-activation-authorization') {
    const pairValidationId = String(authorizationReadiness?.recommendedPairValidationId || '');
    const protocolSha256 = String(protocol?.protocolSha256 || '');
    const maxTotal = Number(protocolAssignment?.maxTotalAssignments || 20);
    const maxPerLearner = Number(protocolAssignment?.maxProbeAssignmentsPerLearnerPer7Days || 1);
    action = '<div class="section-heading"><div><h2>Issue a bounded feasibility authorization.</h2>' + statusToken('warning', 'Action required · governance') + '</div><span class="badge">Admin attestation</span></div>' +
      '<p>This creates an immutable authorization record only. It does not schedule a probe.</p>' +
      '<form class="activation-authorization-form" data-pair-validation-id="' + escape(pairValidationId) + '" data-protocol-sha256="' + escape(protocolSha256) + '" data-max-per-learner="' + escape(maxPerLearner) + '">' +
        '<label>Total assignment cap<input name="maxTotalAssignments" type="number" min="1" max="' + escape(maxTotal) + '" value="1" required></label>' +
        '<label>Authorization valid until<input name="authorizationValidUntil" type="datetime-local" required></label>' +
        '<label>Rationale<textarea name="rationale" minlength="20" maxlength="4000" required placeholder="Why is this bounded feasibility authorization justified now?"></textarea></label>' +
        '<label class="review-attestation"><input type="checkbox" name="attested" required> I authorize only this exact protocol + validated pair within the stated cap. I understand scheduling remains disabled.</label>' +
        '<button class="primary" type="submit" ' + (state.submitting ? 'disabled' : '') + '>Record bounded authorization</button>' +
      '</form>';
  } else if (next.kind === 'retention-probe-scheduler-kernel-ready') {
    const eligible = Number(gate.schedulerReadiness?.eligibleCandidateCount ?? next.pendingCount ?? 0);
    action = '<div class="section-heading"><div><h2>Eligibility can be computed atomically, but nothing is delivered automatically.</h2>' + statusToken('ok', 'Scheduler kernel ready · automation off') + '</div><span class="badge">' + escape(eligible) + ' eligible now</span></div>' +
      '<p>The kernel re-checks consent, exact pair/content validity, authorization, the day 6–8 window, prior target exposure, same-concept contamination, overdue/mistake-repair work and open study sessions before creating any assignment.</p>' +
      '<p class="muted">There is no cron trigger, no Admin “run scheduler” button and no learner delivery surface yet.</p>' +
      (authorizationState?.canRevoke === true && currentAuthorization
        ? '<form class="activation-revoke-form" data-pair-validation-id="' + escape(currentAuthorization.pairValidationId || '') + '" data-protocol-sha256="' + escape(protocol?.protocolSha256 || '') + '">' +
            '<label>Revocation rationale<textarea name="rationale" minlength="20" maxlength="4000" required></textarea></label>' +
            '<label class="review-attestation"><input type="checkbox" name="attested" required> Revoke this feasibility authorization immediately.</label>' +
            '<button class="secondary" type="submit" ' + (state.submitting ? 'disabled' : '') + '>Revoke authorization</button>' +
          '</form>'
        : '');
  } else {
    action = '<div class="section-heading"><div><h2>No executable research action is available.</h2></div><span class="badge">Fail closed</span></div>';
  }

  const blockerText = blockers.length
    ? '<p class="muted">Canonical blockers: ' + blockers.map(escape).join(' · ') + '</p>'
    : '<p class="muted">Canonical readiness reports no listed blockers, but activation remains disabled unless a separately governed authorization exists.</p>';

  const report = gate.feasibilityReport || {};
  const funnel = report.funnel || {};
  const primary = report.primaryOutcome || {};
  const feasibility = report.contractId
    ? '<div class="review-packet"><h3>Feasibility evidence · descriptive only</h3>' +
        '<div class="metrics">' +
          gateStatus('Assigned ' + Number(funnel.assignmentCount || 0), Number(funnel.assignmentCount || 0) > 0) +
          gateStatus('Server served ' + Number(funnel.serverServedCount || 0), Number(funnel.serverServedCount || 0) > 0) +
          gateStatus('Responses ' + Number(funnel.responseCount || 0), Number(funnel.responseCount || 0) > 0) +
          gateStatus('Clean responses ' + Number(funnel.cleanResponseCount || 0), Number(funnel.cleanResponseCount || 0) > 0) +
        '</div>' +
        '<p class="muted">Clean accuracy: ' + (typeof primary.cleanAccuracy === 'number' ? escape((primary.cleanAccuracy * 100).toFixed(1) + '%') : 'not estimable yet') +
        ' · No causal inference · No hypothesis testing · No mastery/forgetting fitting.</p>' +
      '</div>'
    : '';

  return '<section class="panel" id="research-gate">' + action + metrics + blockerText + feasibility +
    '<p class="muted">Activation authority: none · probe scheduling: disabled · Study Now authority: unchanged.</p></section>';
}

export function researchWorkspace(state) {
  const pairPanels = state.pairs.length
    ? state.pairs.map((pair, index) => pairPanel(pair, index, state)).join('')
    : '<section class="panel"><h2>No published alternate pairs awaiting display.</h2><p class="muted">M11c validation appears here only when two distinct published question identities share a primary concept.</p></section>';
  const loading = state.loading ? '<section class="panel"><p>Loading admin evidence…</p></section>' : '';
  const error = state.error ? '<section class="panel"><h2>Admin data unavailable</h2><p>' + escape(state.error) + '</p><button class="secondary" data-action="reload">Retry</button></section>' : '';

  return (!state.loading && !state.error ? researchGatePanel(state) : '') + loading + error + (!state.loading && !state.error ? pairPanels : '');
}
