// ADR-199: Admin-only recalled PYQ pilot. Upload checked question documents; list by subject; read one.
// Nothing here reaches learners or the published catalogue.
import { validateRecalledQuestion, RecalledQuestionError } from '../domain/recalled-question.js';
import { readRecalledDraftPractice, promoteRecalledQuestions, RecalledReleaseError, editRecalledQuestion, recalledHistory, setRecalledCheck, releaseRecalledQuestions, undoRecalledRelease, recalledReleaseQueue, recalledReleaseHistory, setExplanationClearance, readReviewerQuestion } from '../adapters/d1-recalled-release.js';
import { setImageFlag, imageFlagged, flaggedImagePaths, RecalledImageFlagError } from '../adapters/d1-recalled-image-flags.js';
import { listReviewers, reviewOverview, setReviewer, assignForReview, changeAssignment, changeAssignments, openAssignments, recalledCategories, keepKey, RecalledReviewError, DEFAULT_DUE_DAYS, listInvites, inviteReviewer, cancelInvite, closeInviteAsLinked, resolveInvites } from '../adapters/d1-recalled-review.js';
import { reviewerSubmissions } from '../adapters/d1-reviewer-submissions.js';
import { ASSET_PATH, checkImageUpload, objectKey, MAX_IMAGE_BYTES, newImagePath, sniffImageType } from '../domain/recalled-images.js';

const sha256Hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

const LABEL = (col) => `(SELECT json_extract(accepted_document,'$.label') FROM content_concept_current_identities i WHERE i.concept_id = ${col})`;

export async function recalledQuestionRoutes(request, sub, url, db, actor, respond, fail, jsonBody, now = new Date(), media = null, signin = null) {
  if (sub === '/recalled-images/intake' && request.method === 'POST') {
    return intakeImage({ request, url, db, actor, respond, fail, now, media });
  }
  // ADR-201: image upload (raw bytes, one file per request) and upload status. Bytes go to the private R2 bucket.
  // ADR-206: the owner's "image needs replacing" flag; blocks release of any version showing the image.
  if (sub === '/recalled-images/flag' && request.method === 'POST') {
    const body = await jsonBody(request, 4096);
    if (!body || !['assetPath,flagged', 'assetPath,flagged,note'].includes(Object.keys(body).sort().join())) fail(400, 'recalled_image_flag_invalid');
    try { return respond(200, await setImageFlag(db, { note: null, ...body, actor, now })); }
    catch (e) {
      if (e instanceof RecalledImageFlagError) fail(e.code === 'recalled_image_flag_not_found' ? 404 : 400, e.code);
      if (e?.status) throw e;
      fail(503, 'recalled_image_flag_unavailable');
    }
  }
  // ADR-207: the owner adds a new image (any of the four types). Stored by content hash; it is attached to a
  // question only by an owner edit, which makes a new Admin-preview version.
  if (sub === '/recalled-images/new' && request.method === 'POST') {
    if (!media) fail(503, 'recalled_images_storage_unavailable');
    if (url.search) fail(400, 'query_not_supported');
    if (Number(request.headers.get('content-length') || 0) > MAX_IMAGE_BYTES) fail(413, 'recalled_image_size_invalid');
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength < 1 || bytes.byteLength > MAX_IMAGE_BYTES) fail(413, 'recalled_image_size_invalid');
    const mimeType = sniffImageType(bytes);
    if (!mimeType) fail(400, 'recalled_image_type_mismatch');
    const sha = await sha256Hex(bytes);
    const assetPath = newImagePath(sha, mimeType);
    const key = objectKey(assetPath);
    let existing;
    try { existing = await db.prepare('SELECT content_sha256 sha FROM content_recalled_question_images WHERE asset_path = ?').bind(assetPath).first(); }
    catch { fail(503, 'recalled_images_unavailable'); }
    if (existing) {
      if (existing.sha !== sha) fail(409, 'recalled_image_in_use');
      return respond(200, { status: 'recalled_image_exists', assetPath, mimeType, bytes: bytes.byteLength });
    }
    try { await media.put(key, bytes, { httpMetadata: { contentType: mimeType }, customMetadata: { sha256: sha } }); }
    catch { fail(503, 'recalled_images_storage_unavailable'); }
    try {
      await db.prepare('INSERT INTO content_recalled_question_images (asset_path, object_key, mime_type, byte_size, content_sha256, uploaded_by, uploaded_at) VALUES (?,?,?,?,?,?,?)')
        .bind(assetPath, key, mimeType, bytes.byteLength, sha, actor, now.toISOString()).run();
    } catch { fail(503, 'recalled_images_unavailable'); }
    return respond(200, { status: 'recalled_image_stored', assetPath, mimeType, bytes: bytes.byteLength });
  }
  if (sub === '/recalled-images') {
    if (request.method === 'GET') {
      if (url.search) fail(400, 'query_not_supported');
      try {
        const referenced = (await db.prepare('SELECT DISTINCT asset_path AS p FROM content_recalled_question_draft_images').all()).results.map((r) => r.p);
        const have = new Set((await db.prepare('SELECT asset_path FROM content_recalled_question_images').all()).results.map((r) => r.asset_path));
        const missing = referenced.filter((p) => !have.has(p)).sort();
        return respond(200, { contractId: 'recalled-images-status-v1', referenced: referenced.length, uploaded: referenced.length - missing.length, missing: missing.slice(0, 5000), needsReplacing: await flaggedImagePaths(db) });
      } catch { fail(503, 'recalled_images_unavailable'); }
    }
    if (request.method !== 'POST') return null;
    if (!media) fail(503, 'recalled_images_storage_unavailable');
    const keys = [...url.searchParams.keys()];
    if (keys.length !== 1 || keys[0] !== 'path') fail(400, 'recalled_image_path_invalid');
    const assetPath = url.searchParams.get('path');
    if (Number(request.headers.get('content-length') || 0) > MAX_IMAGE_BYTES) fail(413, 'recalled_image_size_invalid');
    const bytes = new Uint8Array(await request.arrayBuffer());
    const anyCheck = checkImageUpload(assetPath, bytes, { anyType: true });
    if (anyCheck.error) fail(anyCheck.error === 'recalled_image_size_invalid' ? 413 : 400, anyCheck.error);
    const exact = checkImageUpload(assetPath, bytes);
    let referenced;
    try {
      referenced = await db.prepare(`SELECT 1 FROM content_recalled_question_draft_images WHERE asset_path = ?1
        UNION ALL SELECT 1 FROM catalog_question_recalled_images WHERE asset_path = ?1 LIMIT 1`).bind(assetPath).first();
    } catch { fail(503, 'recalled_images_unavailable'); }
    if (!referenced) fail(404, 'recalled_image_not_referenced');
    const sha = await sha256Hex(bytes);
    const key = objectKey(assetPath);
    // An image already shown by a promoted question version is not replaced silently (edits come with PR B).
    // ADR-206: it may be replaced once the owner has flagged it "needs replacing" and no released version shows it.
    let inUse, replacing = null;
    try {
      // Preserve bytes referenced by any historic assigned review. A reviewed
      // image correction must use a new immutable private candidate, not this legacy writer.
      const registered=await db.prepare('SELECT content_sha256 sha FROM content_recalled_question_images WHERE asset_path=?').bind(assetPath).first();
      if(registered&&registered.sha!==sha){
        const immutableMedia=await db.prepare("SELECT 1 ok FROM sqlite_master WHERE type='table' AND name='content_private_media_candidates'").first();
        if(immutableMedia)fail(409,'recalled_image_version_required');
        const previewReview=await db.prepare(`SELECT 1 ok FROM catalog_question_recalled_images c
          JOIN recalled_review_assignments a ON a.question_version_id=c.question_version_id
          WHERE c.asset_path=? LIMIT 1`).bind(assetPath).first();
        const hasHeld=await db.prepare("SELECT 1 ok FROM sqlite_master WHERE type='table' AND name='recalled_held_review_assignments'").first();
        const heldReview=hasHeld&&await db.prepare(`SELECT 1 ok FROM recalled_held_review_assignments a,json_each(a.media) m
          WHERE json_extract(m.value,'$.path')=? LIMIT 1`).bind(assetPath).first();
        if(previewReview||heldReview)fail(409,'recalled_reviewed_image_version_required');
      }

      inUse = await db.prepare(`SELECT i.content_sha256 sha FROM content_recalled_question_images i WHERE i.asset_path = ?
        AND EXISTS (SELECT 1 FROM catalog_question_recalled_images c WHERE c.asset_path = i.asset_path)`).bind(assetPath).first();
      if (inUse && inUse.sha !== sha) {
        const published = await db.prepare(`SELECT 1 FROM catalog_question_recalled_images c JOIN catalog_questions q ON q.question_version_id = c.question_version_id
          WHERE c.asset_path = ? AND q.status = 'published' LIMIT 1`).bind(assetPath).first();
        if (published || !(await imageFlagged(db, assetPath))) fail(409, 'recalled_image_in_use');
        replacing = inUse.sha;
      }
    } catch (e) { if (e?.status) throw e; fail(503, 'recalled_images_unavailable'); }
    // ADR-207: only a replacement of a flagged image may change the file type; the first upload must match.
    if (exact.error && !replacing) fail(400, exact.error);
    const checked = replacing ? anyCheck : exact;
    try { await media.put(key, bytes, { httpMetadata: { contentType: checked.mimeType }, customMetadata: { sha256: sha } }); }
    catch { fail(503, 'recalled_images_storage_unavailable'); }
    try {
      await db.prepare(`INSERT INTO content_recalled_question_images (asset_path, object_key, mime_type, byte_size, content_sha256, uploaded_by, uploaded_at) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT (asset_path) DO UPDATE SET mime_type = excluded.mime_type, byte_size = excluded.byte_size, content_sha256 = excluded.content_sha256, uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at`)
        .bind(assetPath, key, checked.mimeType, bytes.byteLength, sha, actor, now.toISOString()).run();
      if (replacing) await db.prepare("INSERT INTO content_recalled_image_flag_events (asset_path, action, previous_sha256, actor_id, recorded_at) VALUES (?, 'replaced', ?, ?, ?)")
        .bind(assetPath, replacing, actor, now.toISOString()).run();
    } catch { fail(503, 'recalled_images_unavailable'); }
    return respond(200, { status: replacing ? 'recalled_image_replaced' : 'recalled_image_stored', assetPath, bytes: bytes.byteLength, sha256: sha });
  }
  // ADR-200: promote stored questions into the learner catalogue as admin_preview (Admin only).
  if (sub === '/recalled-questions/promote') {
    if (request.method !== 'POST') return null;
    const body = await jsonBody(request, 64 * 1024);
    const keys = Object.keys(body ?? {});
    if (!body || keys.some((k) => k !== 'ids')) fail(400, 'recalled_promote_invalid');
    try {
      const r = await promoteRecalledQuestions(db, { ids: keys.length ? body.ids : null, actor, now });
      return respond(r.status === 'recalled_promote_unknown' ? 404 : 200, r);
    } catch (e) {
      if (e instanceof RecalledReleaseError) fail(e.code === 'recalled_promote_invalid' ? 400 : 409, e.code);
      if (e?.status) throw e;
      fail(503, 'recalled_promote_unavailable');
    }
  }
  // ADR-202: owner edit → next Admin-preview version (one-line reason required); version history.
  if (sub === '/recalled-questions/edit' && request.method === 'POST') {
    const body = await jsonBody(request, 128 * 1024);
    if (!body || Object.keys(body).sort().join() !== 'baseVersion,changes,questionId,reason') fail(400, 'recalled_edit_invalid');
    try { return respond(200, await editRecalledQuestion(db, { ...body, actor, now })); }
    catch (e) {
      if (e instanceof RecalledReleaseError) fail(e.code === 'recalled_edit_not_found' ? 404 : ['recalled_edit_stale', 'recalled_edit_not_editable', 'recalled_promote_catalog_invalid', 'recalled_edit_image_missing', 'recalled_edit_image_flagged'].includes(e.code) ? 409 : 400, e.code);
      if (e?.status) throw e;
      fail(503, 'recalled_edit_unavailable');
    }
  }
  // ADR-203: the signed-in Admin's own "I've checked this" mark on the current version (publishes nothing).
  if (sub === '/recalled-questions/check' && request.method === 'POST') {
    const body = await jsonBody(request, 4096);
    if (!body || Object.keys(body).sort().join() !== 'checked,questionVersionId') fail(400, 'recalled_check_invalid');
    try { return respond(200, await setRecalledCheck(db, { ...body, actor, now })); }
    catch (e) {
      if (e instanceof RecalledReleaseError) fail(e.code === 'recalled_check_not_found' ? 404 : e.code === 'recalled_check_stale' ? 409 : 400, e.code);
      if (e?.status) throw e;
      fail(503, 'recalled_check_unavailable');
    }
  }
  // ADR-220: the signed-in Admin's own clearance of a third-party or unknown explanation on the current version.
  if (sub === '/recalled-questions/explanation-clearance' && request.method === 'POST') {
    const body = await jsonBody(request, 4096);
    if (!body || !['clearance,questionVersionId', 'clearance,note,questionVersionId'].includes(Object.keys(body).sort().join())) fail(400, 'recalled_explanation_clearance_invalid');
    try { return respond(200, await setExplanationClearance(db, { ...body, actor, now })); }
    catch (e) {
      if (e instanceof RecalledReleaseError) fail(e.code === 'recalled_explanation_clearance_not_found' ? 404 : e.code === 'recalled_explanation_clearance_stale' ? 409 : 400, e.code);
      if (e?.status) throw e;
      fail(503, 'recalled_explanation_clearance_unavailable');
    }
  }
  // ADR-204: release tray. Release needs the owner's check on that exact version; undo within 10 minutes.
  if(sub==='/recalled-questions/release-history'&&request.method==='GET'){
    const keys=[...url.searchParams.keys()],after=url.searchParams.get('after');
    if(keys.length>1||(keys.length===1&&(keys[0]!=='after'||!/^[1-9][0-9]*$/.test(after)||!Number.isSafeInteger(Number(after)))))fail(400,'recalled_release_invalid');
    try{return respond(200,await recalledReleaseHistory(db,after===null?null:Number(after)));}catch(e){if(e?.status)throw e;fail(503,'recalled_release_unavailable');}
  }
  if (sub === '/recalled-questions/release-queue' && request.method === 'GET') {
    if (url.search) fail(400, 'query_not_supported');
    try { return respond(200, await recalledReleaseQueue(db, { now })); } catch (e) { if (e?.status) throw e; fail(503, 'recalled_release_unavailable'); }
  }
  if ((sub === '/recalled-questions/release' || sub === '/recalled-questions/undo-release') && request.method === 'POST') {
    const body = await jsonBody(request, 16 * 1024);
    const release = sub.endsWith('/release');
    if (!body || Object.keys(body).sort().join() !== (release ? 'confirm,questionVersionIds' : 'questionVersionId')) fail(400, 'recalled_release_invalid');
    try {
      const r = release ? await releaseRecalledQuestions(db, { ...body, actor, now }) : await undoRecalledRelease(db, { ...body, actor, now });
      return respond(r.status === 'recalled_release_refused' ? 409 : 200, r);
    } catch (e) {
      if (e instanceof RecalledReleaseError) fail(['recalled_release_invalid', 'recalled_release_confirmation_required'].includes(e.code) ? 400 : 409, e.code);
      if (e?.status) throw e;
      fail(503, 'recalled_release_unavailable');
    }
  }
  // Admin reviewer panel: read-only inspection; no attempt/review/publication mutation.
  if (sub === '/recalled-questions/reviewer' && request.method === 'GET') {
    const keys = [...url.searchParams.keys()];
    if (keys.length !== 1 || keys[0] !== 'questionVersionId') fail(400, 'recalled_reviewer_invalid');
    try { return respond(200, await readReviewerQuestion(db, { questionVersionId: url.searchParams.get('questionVersionId'), now })); }
    catch (e) { if (e instanceof RecalledReleaseError) fail(e.code === 'recalled_reviewer_not_found' ? 404 : 400, e.code); if (e?.status) throw e; fail(503, 'recalled_reviewer_unavailable'); }
  }
  if (sub === '/recalled-questions/history' && request.method === 'GET') {
    const keys = [...url.searchParams.keys()];
    if (keys.length !== 1 || keys[0] !== 'id') fail(400, 'recalled_edit_invalid');
    try { return respond(200, await recalledHistory(db, url.searchParams.get('id'))); }
    catch (e) { if (e instanceof RecalledReleaseError) fail(400, e.code); if (e?.status) throw e; fail(503, 'recalled_edit_unavailable'); }
  }
  // ADR-249: Founding Reviewers. The owner adds or turns off reviewers, assigns current Admin-preview questions
  // for review, and keeps a flagged key with a note. Reviewers themselves use study-api's /reviewer routes.
  const reviewFail = (e, unavailable) => {
    if (e instanceof RecalledReviewError) fail(e.code === 'recalled_assignment_not_found' ? 404
      : e.code === 'recalled_reviewer_invite_not_found' ? 404 : e.code === 'recalled_reviewer_invite_exists' ? 409
      : ['recalled_resolution_not_current', 'recalled_assign_no_reviewers', 'recalled_assignment_not_open', 'recalled_assignment_reviewer_had_it', 'recalled_assignment_reviewer_unavailable', 'recalled_assignment_same_reviewer'].includes(e.code) ? 409 : 400, e.code);
    if (e?.status) throw e;
    fail(503, unavailable);
  };
  if (sub === '/recalled-reviewers') {
    if (request.method === 'GET') {
      if (url.search) fail(400, 'query_not_supported');
      // ADR-251: reviewers with their progress, plus the review pipeline, overdue questions, spot-check and AI tally.
      // ADR-255: first turn any pending invite whose account now exists into a reviewer, then list the rest.
      try {
        await resolveInvites(db, signin, now);
        return respond(200, { ...(await listReviewers(db, now)), overview: await reviewOverview(db, now), invites: await listInvites(db) });
      } catch (e) { reviewFail(e, 'recalled_reviewers_unavailable'); }
    }
    if (request.method !== 'POST') return null;
    const body = await jsonBody(request, 4096);
    const allowed = ['active', 'awayUntil', 'displayName', 'email', 'level', 'pendingInvite', 'registrationNo', 'userId', 'verified'];
    if (!body || Object.keys(body).some((k) => !allowed.includes(k)) || (body.userId === undefined) === (body.email === undefined)) fail(400, 'recalled_reviewer_invalid');
    // ADR-255: pendingInvite is only for an email, only with a name, and only the owner's explicit second step.
    if (body.pendingInvite !== undefined && (body.pendingInvite !== true || body.email === undefined || Object.keys(body).some((k) => !['email', 'displayName', 'registrationNo', 'pendingInvite'].includes(k)))) fail(400, 'recalled_reviewer_invalid');
    // ADR-251: add by email. The sign-in directory must hold exactly one account with that address.
    let input = body;
    if (body.email !== undefined) {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!/^[^\s@]{1,64}@[^\s@]{1,255}$/.test(email)) fail(400, 'recalled_reviewer_invalid');
      if (!signin) fail(503, 'recalled_reviewers_unavailable');
      let users; try { users = (await signin.search(email)).users ?? []; } catch { fail(503, 'recalled_reviewers_unavailable'); }
      const exact = users.filter((u) => String(u.email ?? '').toLowerCase() === email);
      if (exact.length > 1) fail(404, 'recalled_reviewer_email_not_found');
      if (exact.length === 0) {
        if (!body.pendingInvite) fail(404, 'recalled_reviewer_email_not_found');
        try { return respond(200, await inviteReviewer(db, { email, displayName: body.displayName, registrationNo: body.registrationNo, actor, now })); } catch (e) { reviewFail(e, 'recalled_reviewers_unavailable'); }
      }
      const { email: _drop, pendingInvite: _p, ...rest } = body; input = { ...rest, userId: exact[0].id };
      try {
        const added = await setReviewer(db, { ...input, actor, now });
        await closeInviteAsLinked(db, { email, userId: exact[0].id, now });
        return respond(200, added);
      } catch (e) { reviewFail(e, 'recalled_reviewers_unavailable'); }
    }
    try { return respond(200, await setReviewer(db, { ...input, actor, now })); } catch (e) { reviewFail(e, 'recalled_reviewers_unavailable'); }
  }
  if (sub === '/recalled-reviewers/invites/cancel' && request.method === 'POST') {
    const body = await jsonBody(request, 256);
    if (!body || Object.keys(body).some((k) => k !== 'id')) fail(400, 'recalled_reviewer_invalid');
    try { return respond(200, await cancelInvite(db, { id: body.id, actor, now })); } catch (e) { reviewFail(e, 'recalled_reviewers_unavailable'); }
  }
  if (sub === '/recalled-questions/assign-review' && request.method === 'POST') {
    const body = await jsonBody(request, 8192);
    if (!body || Object.keys(body).some((k) => !['dueDays', 'filter', 'limit', 'preview', 'reviewerIds'].includes(k))) fail(400, 'recalled_assign_invalid');
    try { return respond(200, await assignForReview(db, { dueDays: body.dueDays ?? DEFAULT_DUE_DAYS, preview: body.preview ?? false, filter: body.filter ?? null, reviewerIds: body.reviewerIds ?? null, limit: body.limit ?? null, actor, now })); } catch (e) { reviewFail(e, 'recalled_assign_unavailable'); }
  }
  // ADR-254: categories after the intake check; one reviewer's open work; the same change for many assignments.
  if (sub === '/recalled-questions/categories' && request.method === 'GET') {
    if (url.search) fail(400, 'query_not_supported');
    try { return respond(200, await recalledCategories(db, now)); } catch (e) { reviewFail(e, 'recalled_categories_unavailable'); }
  }
  if (sub === '/recalled-reviewers/history' && request.method === 'GET') {
    try { return respond(200, await reviewerSubmissions(db,url)); } catch (e) { reviewFail(e, 'recalled_reviewers_unavailable'); }
  }
  if (sub === '/recalled-reviewers/open' && request.method === 'GET') {
    const keys = [...url.searchParams.keys()];
    const paged = url.searchParams.get('page') === '1';
    if (!keys.includes('reviewer') || new Set(keys).size !== keys.length || keys.some(k=>!(paged?['reviewer','page','after','subject','image']:['reviewer']).includes(k))) fail(400, 'recalled_reviewer_invalid');
    try { return respond(200, await openAssignments(db, { reviewerId: url.searchParams.get('reviewer'), page:paged, after:url.searchParams.get('after')??'', subject:url.searchParams.get('subject')??'', image:url.searchParams.get('image')??'' })); } catch (e) { reviewFail(e, 'recalled_reviewers_unavailable'); }
  }
  if (sub === '/recalled-questions/assignments' && request.method === 'POST') {
    const body = await jsonBody(request, 16384);
    if (!body || !('assignmentIds' in body) || !('action' in body) || Object.keys(body).some((k) => !['action', 'assignmentIds', 'dueDays', 'note', 'toUserId', 'reviewerId'].includes(k))) fail(400, 'recalled_assignment_change_invalid');
    try { return respond(200, await changeAssignments(db, { dueDays: null, toUserId: null, note: null, ...body, actor, now })); } catch (e) { reviewFail(e, 'recalled_assign_unavailable'); }
  }
  // ADR-252: withdraw, extend or reassign one open assignment.
  if (sub === '/recalled-questions/assignment' && request.method === 'POST') {
    const body = await jsonBody(request, 2048);
    if (!body || !('assignmentId' in body) || !('action' in body) || Object.keys(body).some((k) => !['action', 'assignmentId', 'dueDays', 'note', 'toUserId'].includes(k))) fail(400, 'recalled_assignment_change_invalid');
    try { return respond(200, await changeAssignment(db, { dueDays: null, toUserId: null, note: null, ...body, actor, now })); } catch (e) { reviewFail(e, 'recalled_assign_unavailable'); }
  }
  if (sub === '/recalled-questions/keep-key' && request.method === 'POST') {
    const body = await jsonBody(request, 2048);
    if (!body || Object.keys(body).sort().join() !== 'note,questionVersionId') fail(400, 'recalled_resolution_invalid');
    try { return respond(200, await keepKey(db, { ...body, actor, now })); } catch (e) { reviewFail(e, 'recalled_resolution_unavailable'); }
  }
  const inspectOnly = sub === '/recalled-questions/inspect';
  const heldIntake = sub === '/recalled-questions/intake' || inspectOnly;
  if (heldIntake && request.method !== 'POST') return null;
  if (!heldIntake && sub !== '/recalled-questions') return null;
  if (request.method === 'POST') {
    const body = await jsonBody(request, 3 * 1024 * 1024);
    const { questions, source } = body ?? {};
    if (!body || Object.keys(body).length !== 2 || !Array.isArray(questions) || !questions.length || questions.length > 150 || typeof source !== 'string' || !/^[a-z0-9][a-z0-9:._ -]{0,119}$/i.test(source)) fail(400, 'recalled_questions_invalid');
    let docs;
    try { docs = questions.map(validateRecalledQuestion); }
    catch (e) { if (e instanceof RecalledQuestionError) return respond(400, { error: 'recalled_questions_invalid', field: e.field }); throw e; }
    if (new Set(docs.map((d) => d.id)).size !== docs.length) fail(400, 'recalled_questions_invalid');
    if (heldIntake && docs.some(d => d.label !== 'Recalled' || d.completeness !== 'recovered_held' || d.practiceEligible || d.concepts.length || d.explanationImages.length)) fail(400, 'held_intake_required');
    if (heldIntake) {
      const paths = docs.flatMap(d => d.questionImages);
      if (paths.length > 300 || new Set(paths).size !== paths.length) fail(400, 'shared_or_excess_intake_assets');
    }
    const ids = [...new Set(docs.flatMap((d) => d.concepts.map((c) => c.conceptId)))];
    const known = new Set();
    try {
      for (let i = 0; i < ids.length; i += 90) {
        const part = ids.slice(i, i + 90);
        const res = await db.prepare(`SELECT DISTINCT concept_id FROM content_concept_identity_names WHERE concept_id IN (${part.map(() => '?').join(',')})`).bind(...part).all();
        for (const r of res.results ?? []) known.add(r.concept_id);
      }
    } catch { fail(503, 'recalled_questions_unavailable'); }
    const unknown = ids.filter((x) => !known.has(x));
    if (unknown.length) return respond(400, { error: 'recalled_questions_unknown_concepts', unknown: unknown.slice(0, 20), count: unknown.length });
    // A draft ID is immutable on this upload route. Compare normalized JSON and the
    // denormalized link/eligibility/source rows; never repair an existing record here.
    // Arrays keep their order, object-key order is not material. Preserve the first
    // staged_by/staged_at even when another Admin retries an identical payload.
    const canonical = (v) => Array.isArray(v)
      ? '[' + v.map(canonical).join(',') + ']'
      : v && typeof v === 'object'
        ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
        : JSON.stringify(v);
    const entries = docs.map(({ practiceEligible, ...stored }) => ({
      id: stored.id, subject: stored.subject, eligible: practiceEligible ? 1 : 0,
      document: JSON.stringify(stored), concepts: stored.concepts,
    }));
    // SQLite length(TEXT) counts Unicode code points, not UTF-16 units. Reject
    // oversize normalized documents before any question in this request is written.
    if (entries.some(e => Array.from(e.document).length > 60000)) return respond(400, { error: 'recalled_questions_invalid', field: 'document_length' });
    const classify = (entry, row) => {
      if (!row) throw new Error('recalled_inspection_unavailable');
      if (row.catalogued) return { status: 'conflict', reason: 'catalogue_id_exists' };
      if (!row.question_id) return { status: 'absent' };
      const linkKey = (xs) => xs.map(({ conceptId, role, fit }) => canonical({ conceptId, role, fit })).sort();
      try {
        if (row.subject === entry.subject && row.practice_eligible === entry.eligible && row.source === source
          && canonical(JSON.parse(row.document)) === canonical(JSON.parse(entry.document))
          && canonical(linkKey(JSON.parse(row.links))) === canonical(linkKey(entry.concepts))) return { status: 'unchanged' };
      } catch { /* A malformed legacy record is a conflict, never silently repaired. */ }
      return { status: 'conflict', reason: 'draft_payload_or_metadata_mismatch' };
    };
    const inspectMany = async (part) => {
      // One query gives coherent draft, catalogue and link rows per identity.
      // Bound parameters are chunked below D1's existing 90-ID convention.
      const result = await db.prepare(`WITH incoming(id) AS (VALUES ${part.map(() => '(?)').join(',')})
        SELECT i.id requested_id, EXISTS(SELECT 1 FROM catalog_questions q WHERE q.question_id = i.id) catalogued,
          d.question_id, d.subject, d.practice_eligible, d.document, d.source,
          (SELECT json_group_array(json_object('conceptId', c.concept_id, 'role', c.role, 'fit', c.fit))
             FROM content_recalled_question_concepts c WHERE c.question_id = i.id) links
        FROM incoming i LEFT JOIN content_recalled_question_drafts d ON d.question_id = i.id`).bind(...part.map((e) => e.id)).all();
      const rows = new Map((result.results ?? []).map((row) => [row.requested_id, row]));
      return part.map((entry) => classify(entry, rows.get(entry.id)));
    };
    const receipts = entries.map((e) => ({ id: e.id, status: 'not_attempted' }));
    const reply = (status, error = null) => respond(status, {
      ...(error ? { error } : { status: 'recalled_questions_staged' }),
      questions: docs.length, eligible: docs.filter((d) => d.practiceEligible).length, source, receipts,
    });
    let preflight;
    try {
      preflight = [];
      for (let i = 0; i < entries.length; i += 90) preflight.push(...await inspectMany(entries.slice(i, i + 90)));
    } catch { return reply(503, 'recalled_questions_unavailable'); }
    for (let i = 0; i < entries.length; i++) {
      if (preflight[i].status !== 'absent') receipts[i] = { id: entries[i].id, ...preflight[i] };
    }
    if (preflight.some((s) => s.status === 'conflict')) return reply(409, 'recalled_questions_conflict');
    if (inspectOnly) return respond(200, { status: 'inspected', receipts: preflight.map((r,i) => ({ id: entries[i].id, ...r })) });
    if (heldIntake) {
      // Refuse collisions before staging any record. Migration 0024 maintains these
      // indexes for both old and new Workers; no scan of draft JSON is needed.
      try {
        for (const d of docs) for (const path of d.questionImages) {
          if (await db.prepare(`SELECT 1 FROM content_recalled_question_draft_images WHERE asset_path=?1 AND question_id<>?2
            UNION ALL SELECT 1 FROM catalog_question_recalled_images WHERE asset_path=?1 LIMIT 1`).bind(path,d.id).first()
            || await imageFlagged(db,path)) return reply(409, 'shared_or_protected_intake_asset');
        }
      } catch { return reply(503, 'recalled_questions_unavailable'); }
    }
    // ADR-162: inside each atomic write batch assert neither namespace contains
    // the ID, then strictly INSERT the new draft and links. No REPLACE/DELETE;
    // a race cannot change an earlier document or attach links to another writer.
    const guard = db.prepare(`INSERT INTO mlos_batch_assertions(code, ok)
      SELECT 'recalled_import_new_id', NOT EXISTS(SELECT 1 FROM content_recalled_question_drafts WHERE question_id = ?1)
        AND NOT EXISTS(SELECT 1 FROM catalog_questions WHERE question_id = ?1)`);
    const put = db.prepare('INSERT INTO content_recalled_question_drafts (question_id, subject, practice_eligible, document, source, staged_by) VALUES (?, ?, ?, ?, ?, ?)');
    const link = db.prepare('INSERT INTO content_recalled_question_concepts (question_id, concept_id, role, fit) VALUES (?, ?, ?, ?)');
    // Migration 0024 maintains derived image rows in the draft insert transaction.
    for (let i = 0; i < entries.length; i++) {
      const d = entries[i];
      if (preflight[i].status === 'unchanged') continue;
      try {
        await db.batch([guard.bind(d.id), put.bind(d.id, d.subject, d.eligible, d.document, source, actor),
          ...d.concepts.map((c) => link.bind(d.id, c.conceptId, c.role, c.fit))]);
        receipts[i] = { id: d.id, status: 'inserted' };
      } catch {
        // A rejected batch or lost network response is ambiguous. Inspect rather
        // than retry the write: exact committed state is a safe reconciliation;
        // a conflicting or missing state stops this request for explicit retry.
        let state;
        try { [state] = await inspectMany([d]); }
        catch {
          receipts[i] = { id: d.id, status: 'unknown' };
          return reply(503, 'recalled_questions_unavailable');
        }
        if (state.status === 'unchanged') {
          receipts[i] = { id: d.id, status: 'reconciled' };
          continue;
        }
        receipts[i] = { id: d.id, ...state };
        return state.status === 'conflict' ? reply(409, 'recalled_questions_conflict') : reply(503, 'recalled_questions_unavailable');
      }
    }
    return reply(200);
  }
  if (request.method !== 'GET') return null;
  const keys = [...url.searchParams.keys()];
  if (keys.length > 1 || keys.some((k) => !['subject', 'id'].includes(k))) fail(400, 'recalled_questions_invalid');
  const id = url.searchParams.get('id'), subject = url.searchParams.get('subject');
  try {
    if (id) {
      if (!/^UPYQ-[0-9a-f]{6,34}$/.test(id)) fail(400, 'recalled_questions_invalid');
      const result = await readRecalledDraftPractice(db, { id });
      if (!result) return respond(404, { error: 'recalled_question_not_found' });
      const { row, practiceHoldReason } = result;
      const raw = JSON.parse(row.document);
      if (practiceHoldReason === 'invalid_stored_draft') return respond(200, { contractId: 'recalled-question-drafts-v1', question: { id, subject: row.subject, label: typeof raw?.label === 'string' ? raw.label : 'Recalled draft', stem: typeof raw?.stem === 'string' ? raw.stem : 'Stored draft needs repair.', options: [], concepts: [], questionImages: [], explanationImages: [], practiceEligible: false, practiceHoldReason } });
      const doc = raw;
      const labels = (await db.prepare(`SELECT rc.concept_id conceptId, ${LABEL('rc.concept_id')} label FROM content_recalled_question_concepts rc WHERE rc.question_id = ?`).bind(id).all()).results ?? [];
      const byId = new Map(labels.map((l) => [l.conceptId, l.label]));
      doc.concepts = doc.concepts.map((c) => ({ ...c, label: byId.get(c.conceptId) ?? null }));
      const primary = doc.concepts.find((c) => c.role === 'primary');
      const askedWithConcept = primary ? (await db.prepare("SELECT count(*) n FROM content_recalled_question_concepts WHERE concept_id = ? AND role = 'primary'").bind(primary.conceptId).first())?.n ?? 0 : 0;
      return respond(200, { contractId: 'recalled-question-drafts-v1', question: { ...doc, practiceEligible: practiceHoldReason === null, practiceHoldReason, askedWithConcept } });
    }
    if (subject) {
      if (subject.length > 60) fail(400, 'recalled_questions_invalid');
      const questions = await readRecalledDraftPractice(db, { subject });
      return respond(200, { contractId: 'recalled-question-drafts-v1', subject, questions });
    }
    const subjects = await readRecalledDraftPractice(db);
    return respond(200, { contractId: 'recalled-question-drafts-v1', subjects });
  } catch (e) { if (e?.status) throw e; fail(503, 'recalled_questions_unavailable'); }
}


// Dedicated create-only upload. A lost response or partial register is never repaired here.
export async function intakeImage({ request, url, db, actor, respond, fail, now, media }) {
  const path = url.searchParams.get('path'), id = url.searchParams.get('id');
  const sha = url.searchParams.get('sha256'), mode = url.searchParams.get('mode');
  if (!media || !media.get || !media.put) fail(503, 'storage_unavailable');
  if ([...url.searchParams.keys()].sort().join(',') !== 'id,mode,path,sha256' ||
      !/^UPYQ-[0-9a-f]{6,34}$/.test(id) || !/^[0-9a-f]{64}$/.test(sha) ||
      !['inspect','create'].includes(mode) || !ASSET_PATH.test(path)) fail(400,'invalid_asset');
  const key = objectKey(path);
  const inspect = async () => {
    const row = await db.prepare(`SELECT object_key, content_sha256, byte_size, mime_type
      FROM content_recalled_question_images WHERE asset_path=?`).bind(path).first();
    const obj = await media.get(key);
    if (!obj && !row) return 'absent';
    if (!obj || !row || row.object_key !== key || row.content_sha256 !== sha ||
        obj.size !== row.byte_size || obj.size > MAX_IMAGE_BYTES) fail(409,'asset_conflict_or_orphan');
    const bytes = new Uint8Array(await obj.arrayBuffer());
    if (bytes.byteLength !== row.byte_size || await sha256Hex(bytes) !== sha || checkImageUpload(path,bytes).mimeType !== row.mime_type)
      fail(409,'asset_mismatch');
    return 'unchanged';
  };
  const receipt = status => respond(200,{status,id,path,sha256:sha});
  // Bounded indexed namespace/association checks. Shared paths are a separate
  // review even if no object has been uploaded yet.
  const heldReference = async () => {
    if (await db.prepare('SELECT 1 FROM catalog_questions WHERE question_id=? LIMIT 1').bind(id).first()
        || await db.prepare('SELECT 1 FROM catalog_question_recalled_images WHERE asset_path=? LIMIT 1').bind(path).first()
        || await imageFlagged(db,path)) fail(409,'protected_asset');
    if (await db.prepare('SELECT 1 FROM content_recalled_question_draft_images WHERE asset_path=? AND question_id<>? LIMIT 1').bind(path,id).first()) fail(409,'shared_asset');
    const draft = await db.prepare('SELECT document, practice_eligible FROM content_recalled_question_drafts WHERE question_id=?').bind(id).first();
    if (!draft) return false;
    let doc;
    try { doc = validateRecalledQuestion(JSON.parse(draft.document)); } catch { fail(409,'held_reference_required'); }
    if (!doc || doc.id !== id || doc.label !== 'Recalled' || doc.completeness !== 'recovered_held' ||
        draft.practice_eligible !== 0 || doc.practiceEligible || doc.concepts.length || doc.explanationImages.length ||
        doc.questionImages.filter(p=>p===path).length !== 1 ||
        await db.prepare('SELECT 1 FROM content_recalled_question_concepts WHERE question_id=? LIMIT 1').bind(id).first() ||
        !await db.prepare("SELECT 1 FROM content_recalled_question_draft_images WHERE question_id=? AND role='prompt' AND asset_path=? LIMIT 1").bind(id,path).first()) fail(409,'held_reference_required');
    return true;
  };
  const held = await heldReference();
  const state = await inspect();
  if (!held && (mode !== 'inspect' || state !== 'absent')) fail(409,'held_reference_required');
  if (mode === 'inspect') return receipt(state);
  if (Number(request.headers.get('content-length')) > MAX_IMAGE_BYTES) fail(413,'asset_size');
  const bytes = new Uint8Array(await request.arrayBuffer());
  const checked = checkImageUpload(path,bytes);
  if (checked.error || await sha256Hex(bytes) !== sha) fail(400,'asset_mismatch');
  // Recheck authority/association after reading the request, immediately before
  // the conditional create. R2/D1 are separate systems; an exclusive intake
  // window is an external gate and an uncertain result must be reconciled.
  if (!await heldReference()) fail(409,'held_reference_required');
  if (await inspect() === 'unchanged') return receipt('unchanged');
  const stored = await media.put(key,bytes,{onlyIf:{etagDoesNotMatch:'*'},
    httpMetadata:{contentType:checked.mimeType},customMetadata:{sha256:sha}});
  if (!stored) fail(409,'asset_race');
  await db.prepare(`INSERT INTO content_recalled_question_images
    (asset_path,object_key,mime_type,byte_size,content_sha256,uploaded_by,uploaded_at)
    VALUES (?,?,?,?,?,?,?)`).bind(path,key,checked.mimeType,bytes.length,sha,actor,now.toISOString()).run();
  if (await inspect() !== 'unchanged') fail(503,'asset_unverified');
  return receipt('inserted');
}
