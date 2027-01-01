// ADR-199: Admin-only practice view for the recalled PYQ pilot. Upload checked question files, pick a subject,
// answer with a confidence rating, then see the answer and teaching notes. Attempts are not stored in this pilot.
// Learners never see how a note was made (owner rule 2026-12-11): no "AI draft" wording inside the question view.
import { reviewerPanelMarkup } from './reviewer-panel.js';
const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const para = (t) => e(t).replace(/\n+/g, '<br>');
const CONF = [['guess', 'Guess'], ['unsure', 'Unsure'], ['sure', 'Sure']];

// The pilot never renders image bytes. Defend against stale/older API responses too.
const canPracticeInPilot = q => q?.practiceEligible === true && q.questionImages?.length === 0 && q.explanationImages?.length === 0;
export function questionMarkup(q, s) {
  const canPractice = canPracticeInPilot(q);
  const answered = canPractice && Boolean(s.choice);
  const holdLabels = { images_pending: 'required image not uploaded', practice_media_not_rendered: 'required image cannot be displayed in this draft practice view', primary_concept_unsupported: 'unsupported primary concept relationship', primary_concept_missing: 'missing primary concept relationship', draft_link_mismatch: 'stored concept links disagree', draft_concept_unknown: 'unknown concept relationship', invalid_stored_draft: 'stored draft needs repair' };
  const imgs = (list) => list.length ? '<p class="rq-image-pending">' + list.length + ' image' + (list.length > 1 ? 's' : '') + ' not displayed in this practice view</p>' : '';
  const opts = q.options.map((o) => {
    const cls = !answered ? '' : o.id === q.answerKey ? ' rq-right' : o.id === s.choice ? ' rq-wrong' : '';
    return '<li><button type="button" class="rq-option' + cls + '" data-rq-choose="' + e(o.id) + '"' + (answered || !canPractice || !s.confidence ? ' disabled' : '') + ' aria-pressed="' + (answered && o.id === s.choice) + '"><b>' + e(o.id) + ')</b> ' + e(o.text) + (cls === ' rq-right' ? ' <span class="rq-mark">✓ Correct answer</span>' : cls === ' rq-wrong' ? ' <span class="rq-mark">✗ Your answer</span>' : '') + '</button></li>';
  }).join('');
  const primary = q.concepts.find((c) => c.role === 'primary');
  let out = '<article class="rq-question"><p class="rq-label">' + e(q.label) + (primary?.label ? ' · ' + e(primary.label) : '') + '</p>' +
    (canPractice ? '' : '<p class="rq-hold" role="note">Not in practice: ' + e(holdLabels[q.practiceHoldReason] || (q.questionImages.length || q.explanationImages.length ? holdLabels.practice_media_not_rendered : null) || (q.completeness !== 'complete' && q.completeness !== 'recovered' ? 'question text incomplete' : !q.answerKey ? 'no answer key' : q.enrichment?.keyCheck === 'disagrees' || q.enrichment?.keyCheck === 'explanation_contradicts_key' ? 'answer key disputed — ' + (q.enrichment.keyCheckReason || 'needs review') : 'stored practice hold; needs review')) + '</p>') +
    '<p class="rq-stem">' + para(q.stem) + '</p>' + imgs(q.questionImages) +
    '<fieldset class="rq-confidence"' + (answered || !canPractice ? ' disabled' : '') + '><legend>How sure are you?</legend>' + CONF.map(([v, t]) => '<label><input type="radio" name="rq-conf" value="' + v + '"' + (canPractice && s.confidence === v ? ' checked' : '') + '> ' + t + '</label>').join(' ') + '</fieldset>' +
    '<ol class="rq-options">' + opts + '</ol>';
  if (answered) {
    const en = q.enrichment, wrong = en?.distractors?.find((d) => d.option === s.choice);
    out += '<section class="rq-feedback" aria-live="polite"><p><strong>' + (s.choice === q.answerKey ? 'Correct' : 'Not quite') + ' — ' + e(q.answerKey) + '</strong></p>' +
      '<p class="rq-note">Recalled question — not an official paper. Answer key not verified.</p>' +
      (en?.keyPoint ? '<p class="rq-keypoint"><strong>Key point:</strong> ' + e(en.keyPoint) + '</p>' : '') +
      (en?.whyCorrect ? '<p>' + e(en.whyCorrect) + '</p>' : '') +
      (wrong?.whyWrong ? '<p><strong>Why ' + e(s.choice) + ' is wrong:</strong> ' + e(wrong.whyWrong) + '</p>' : '') +
      (en?.distractors?.length ? '<details><summary>Why the other options are wrong</summary><ul>' + en.distractors.map((d) => '<li><b>' + e(d.option) + ')</b> ' + e(d.whyWrong) + '</li>').join('') + '</ul></details>' : '') +
      (q.explanation ? '<details><summary>Full explanation</summary><p>' + para(q.explanation) + '</p>' + imgs(q.explanationImages) + '</details>' : '') +
      (primary?.label ? '<p><strong>Tests:</strong> ' + e(primary.label) + (q.askedWithConcept > 1 ? ' · asked ' + e(q.askedWithConcept) + '× in this set' : '') + '</p>' : '') +
      '</section>';
  }
  return out + '<p><button type="button" data-rq-next>Next question</button></p></article>';
}

// ADR-249: reviewer results on a question, and the Founding Reviewers panel.
// ADR-253: what the reviewer said is wrong with an unclear explanation.
const ISSUE_TEXT = { why_key: 'why the key is right is not explained', why_not_others: 'why the other options are wrong is not explained', wrong_or_outdated: 'wrong or out of date', confusing: 'confusing or too long', missing_data: 'missing a value, image or reference' };
const unclearText = (r) => { const parts = [...(r.explanationIssues || []).map((x) => ISSUE_TEXT[x] || x), ...(r.explanationNote ? ['“' + r.explanationNote + '”'] : [])]; return parts.length ? ': ' + parts.join('; ') : ''; };
const STATE_TEXT = { pending: 'not answered yet', agrees: '✓ agrees with the key', guessed: '? matched the key while guessing', cant_judge: '↩ could not judge (sent back)', reviewer_wrong: 'answered differently, then: I was wrong', key_wrong: '✗ says the key is wrong', unsure: '? unsure', answered_differently: 'answered differently (no verdict yet)' };
export function reviewMarkup(review) {
  if (!review || !Array.isArray(review.reviews) || !review.reviews.length) return '';
  return '<ul class="rq-reviews">' + review.reviews.map((r) => '<li>' + e(r.reviewer) + ': ' + e(STATE_TEXT[r.state] || r.state) + (r.chosen && r.state !== 'agrees' && r.state !== 'guessed' ? ' (chose ' + e(r.chosen) + ')' : '') +
    (r.overdue ? ' · overdue' : '') + (r.recheck ? ' · re-check, not blind' : '') + (r.explanation === 'unclear' ? ' · ' + e('explanation unclear' + unclearText(r)) : '') +
    (r.source ? ' · source: ' + e(r.source) : '') + (r.comment ? ' · ' + e(r.comment) : '') + '</li>').join('') + '</ul>' +
    (review.kept ? '<p class="muted">You kept the key: ' + e(review.kept.note) + '</p>' : '');
}
const keepKeyMarkup = (x) => '<label>Keep the key: why? <input data-rq-keep-note="' + e(x.questionVersionId) + '" autocomplete="off"></label> <button type="button" data-rq-keep="' + e(x.questionVersionId) + '">Keep key</button>';
// ADR-204: move eligible questions into the Admin's Study screens, then release checked versions to all learners.
const RELEASE_ALL = 'RELEASE TO ALL LEARNERS';
// A current catalogue version appears once in the release desk even when the server
// reports several independent blockers. The original release/undo and override
// handlers remain unchanged; the projection never upgrades readiness.
function unifiedReleaseTrayMarkup(state){
 const q=state.queue, groups=new Map();
 const add=(rows,label,eligible=()=>true)=>{
   for(const x of Array.isArray(rows)?rows:[])if(eligible(x)){
    const existing=groups.get(x.questionVersionId)||{x,labels:[]};existing.labels.push(label);groups.set(x.questionVersionId,existing);
   }
 };
 const verifiedReview=x=>x.review?.reviewed===true||x.review?.needsYou===true;
 add(q.sourceOrDraftHeld,'Held: explanation source or draft relationship');
 add(q.imageNeedsReplacing,'Image issues');
 add(q.imageVersionHeld,'Held: image-version authority');
 add(q.needsYou,'Reviewer flag or disagreement');
 add(q.notChecked,'Owner check pending',verifiedReview);
 if(state.showLegacyOverride)add(q.notReviewed,'Not reviewed yet · exceptional key decision');
 const ready=q.ready.filter(x=>!groups.has(x.questionVersionId)), versionLink=x=>/^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/.test(x.questionVersionId)?' <a href="/web/held-review.html?preview=1&amp;questionVersionId='+encodeURIComponent(x.questionVersionId)+'&amp;from=release">Open version &amp; images</a>':' <span class="muted">Exact version unavailable</span>';
 const item=(x,extra='',link=true)=>'<li><span class="muted">'+e(x.label||'')+'</span> '+e(x.stem)+(link?versionLink(x):'')+extra+'</li>';
 const blocked=[...groups.values()].map(({x,labels})=>item(x,'<p class="muted">'+labels.map(e).join(' · ')+'</p>'+reviewMarkup(x.review)+(state.showLegacyOverride&&(x.review?.blocked||!x.review?.reviewed)?keepKeyMarkup(x):''))).join('');
 let html='<section class="rq-tray"><h4>Learner release</h4><p>'+e(q.releasedTotal)+' released to learners · '+e(ready.length)+' checked and ready · '+e(groups.size)+' distinct versions with decision or release blockers.</p>';
 if(blocked)html+='<details><summary>Release blockers and owner decisions ('+e(groups.size)+')</summary><p>Each exact version is listed once; separate source and media holds remain visible even when review is pending.</p>'+
   (q.imageVersionHeld?.length?'<p>Held: image-version authority ('+e(q.imageVersionHeld.length)+')</p>':'')+
   '<ul>'+blocked+'</ul></details>';
 if(q.undoable.length)html+='<h5>Released in the last 10 minutes</h5><ul>'+q.undoable.map(x=>item(x,' <button type="button" data-rq-undo="'+e(x.questionVersionId)+'">Undo</button>',false)).join('')+'</ul>';
 if(ready.length)html+='<h5>Checked by you — ready to release</h5><ul>'+ready.map(x=>item(x,reviewMarkup(x.review)+' <button type="button" data-rq-release="'+e(x.questionVersionId)+'">Release to all learners</button>')).join('')+'</ul>'+
   (ready.length>1&&ready.length===q.ready.length?'<label>Release all '+e(ready.length)+': type <b>'+RELEASE_ALL+'</b> <input data-rq-confirm autocomplete="off"></label> <button type="button" data-rq-release-all>Release all</button>':'');
 else html+='<p>No checked questions ready to release. Complete review and independent release checks.</p>';
 if(state.pendingRelease)html+='<p role="alert">Release “'+e(state.pendingRelease.stem)+'” to all learners? <button type="button" data-rq-release-yes>Yes, release</button> <button type="button" data-rq-release-no>Cancel</button></p>';
 return html+'</section>';
}
export function releaseTrayMarkup(state) {
  if(state.releaseOnly)return unifiedReleaseTrayMarkup(state);
  const q = state.queue, item = (x, btn) => '<li><span class="muted">' + e(x.label || '') + '</span> ' + e(x.stem) + (state.releaseOnly && /^UPYQ-[0-9a-f]{6,34}@[1-9][0-9]{0,5}$/.test(x.questionVersionId) ? ' <a href="/web/held-review.html?preview=1&amp;questionVersionId='+encodeURIComponent(x.questionVersionId)+'&amp;from=release">Open version &amp; images</a>' : state.releaseOnly?' <span class="muted">Exact version unavailable</span>':' <button type="button" class="rq-inspect" data-rq-inspect="'+e(x.questionVersionId)+'">Inspect</button>') + (btn || '') + '</li>';
  return '<section class="rq-tray"><h4>Learner release</h4>' +
    '<p>' + e(q.releasedTotal) + ' released to learners · ' + e(q.ready.length) + ' checked and ready · ' + e(q.notChecked.length) + ' not checked yet' + (Array.isArray(q.imageNeedsReplacing) && q.imageNeedsReplacing.length ? ' · ' + e(q.imageNeedsReplacing.length) + ' blocked: image needs replacing' : '') +'.</p>' +
      (state.releaseOnly ? '' : '<p><button type="button" data-rq-promote>Move new questions into my Study screens</button> <span class="muted">(Admin preview only; learners see nothing)</span></p>') +
    (Array.isArray(q.sourceOrDraftHeld) && q.sourceOrDraftHeld.length ? '<details><summary>Held: explanation source or draft relationship (' + e(q.sourceOrDraftHeld.length) + ')</summary><ul>' + q.sourceOrDraftHeld.map(x => item(x)).join('') + '</ul></details>' : '') +
    (Array.isArray(q.imageNeedsReplacing) && q.imageNeedsReplacing.length ? '<details><summary>Image issues (' + e(q.imageNeedsReplacing.length) + ')</summary><p>Inspect and compare the current registered image. No release or replacement approval is implied.</p><ul>' + q.imageNeedsReplacing.map(x=>item(x)).join('') + '</ul></details>' : '') +
    (Array.isArray(q.imageVersionHeld) && q.imageVersionHeld.length ? '<details><summary>Held: image-version authority (' + e(q.imageVersionHeld.length) + ')</summary><p>Private preview only until immutable image-version authority is available.</p><ul>' + q.imageVersionHeld.map(x => item(x)).join('') + '</ul></details>' : '') +
    (Array.isArray(q.needsYou) && q.needsYou.length ? '<h5>Needs you: reviewer flags and disagreements</h5><ul>' + q.needsYou.map((x) => item(x, reviewMarkup(x.review) +
      ((!state.releaseOnly || state.showLegacyOverride) && (x.review?.blocked || !x.review?.reviewed) ? keepKeyMarkup(x) + ' <span class="muted">or edit the question in Study</span>' : ''))).join('') + '</ul>' : '') +
    // ADR-251: release needs a finished review; the owner may keep the key with a note instead (a signed override).
    (Array.isArray(q.notReviewed) && q.notReviewed.length && (!state.releaseOnly || state.showLegacyOverride) ? '<details><summary>Not reviewed yet (' + e(q.notReviewed.length) + ')</summary><p class="muted">Assign them in <a href="/web/admin.html#admin-reviewers">Admin › Reviewers</a>. Complete reviewer review before a release decision.</p><ul>' +
      q.notReviewed.map((x) => item(x, reviewMarkup(x.review) + (state.releaseOnly && !state.showLegacyOverride ? '' : keepKeyMarkup(x)))).join('') + '</ul></details>' : '') +
    (Array.isArray(q.notChecked) && q.notChecked.length ? '<details><summary>Not checked yet (' + e(q.notChecked.length) + ')</summary><p class="muted">Inspect a record here, or answer it in Study and tap “I’ve checked this version”.</p><ul>' +
      q.notChecked.map((x) => item(x, reviewMarkup(x.review))).join('') + '</ul></details>' : '') +
    (q.undoable.length ? '<h5>Released in the last 10 minutes</h5><ul>' + q.undoable.map((x) => item(x, ' <button type="button" data-rq-undo="' + e(x.questionVersionId) + '">Undo</button>')).join('') + '</ul>' : '') +
    (q.ready.length ? '<h5>Checked by you — ready to release</h5><ul>' + q.ready.map((x) => item(x, reviewMarkup(x.review) + ' <button type="button" data-rq-release="' + e(x.questionVersionId) + '">Release to all learners</button>')).join('') + '</ul>' +
      (q.ready.length > 1 ? '<label>Release all ' + e(q.ready.length) + ': type <b>' + RELEASE_ALL + '</b> <input data-rq-confirm autocomplete="off"></label> <button type="button" data-rq-release-all>Release all</button>' : '') : '<p>No checked questions yet. Answer a question in Study and tap “I’ve checked this version”.</p>') +
    (state.pendingRelease ? '<p role="alert">Release “' + e(state.pendingRelease.stem) + '” to all learners? <button type="button" data-rq-release-yes>Yes, release</button> <button type="button" data-rq-release-no>Cancel</button></p>' : '') +
    '</section>';
}

export function pilotMarkup(state) {
  if (state.releaseOnly) return '<h3>Existing Admin-preview release gate</h3><p class="muted">Only the server-confirmed ready versions below have an existing release path. Image-backed versions remain held.</p><p role="status">'+e(state.message||'')+'</p>'+(state.allowLegacyOverride?'<p><button class="secondary" type="button" data-rq-legacy aria-expanded="'+String(state.showLegacyOverride)+'">'+(state.showLegacyOverride?'Hide':'Show')+' existing exceptional key decision tools</button></p>':'')+(state.showLegacyOverride?'<p role="note">Existing owner key decision records are not independent medical review. All other release gates remain required.</p>':'')+(state.queue?releaseTrayMarkup(state):'<p>Release readiness unavailable. No release action is available.</p>')+(state.inspected?reviewerPanelMarkup(state.inspected,state.inspectState||{}):'');
  if(state.repairOnly)return '<h3>Missing image repair</h3><p class="muted">Register missing recalled images only. Existing registered paths and reviewed versions remain protected by the server. Compare a candidate replacement from an exact Question Detail instead.</p>'+
    (state.images?'<label><input type="checkbox" data-rq-image-authority> I confirm authorized private storage of these missing image files.</label><label>Upload missing images <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-rq-images multiple></label><p>'+e(state.images.uploaded)+' of '+e(state.images.referenced)+' registered; missing list '+e(state.images.missing.length)+'</p>':'<p>Image registry status unavailable. No upload offered.</p>')+
    '<h3>Existing Admin-preview preparation</h3><p>Explicitly prepare eligible recalled drafts for Admin Study screens only. This is not review or learner release; all existing server eligibility checks remain required.</p><label><input type="checkbox" data-rq-preview-confirm> I confirm Admin-only preview preparation, not learner release.</label><button type="button" data-rq-promote>Move eligible questions into Admin Study screens</button><p role="status">'+e(state.message||'')+'</p>';
  const subjects = state.subjects || [];
  if(state.practiceOnly)return '<h3>Existing Admin-only practice</h3><p class="muted">Private, non-persistent practice for eligible text questions only. Use Question Detail to inspect media or edit an exact version. Nothing is published.</p><p role="status">'+e(state.message||'')+'</p>'+
    (subjects.length?'<p>'+subjects.map(s=>'<button type="button" class="link-button" data-rq-subject="'+e(s.subject)+'">'+e(s.subject)+'</button> ('+e(s.eligible)+' of '+e(s.total)+' in practice)').join(' · ')+'</p>':'<p>No questions uploaded yet.</p>')+
    (state.subject?'<label><input type="checkbox" data-rq-all'+(state.showAll?' checked':'')+'> Include held questions for inspection, not practice</label>':'')+(state.question?questionMarkup(state.question,state):'');
  return '<h3>Recalled questions (pilot)</h3><p>Admin only; not published. Teaching notes are internal drafts.</p>' +
    '<label>Upload question file (.json) <input type="file" accept=".json,application/json" data-rq-file multiple></label>' +
    (state.queue ? releaseTrayMarkup(state) : '') + (state.inspected ? reviewerPanelMarkup(state.inspected, state.inspectState || {}) : '') + '<p class="muted">Reviewers and assigning questions: <a href="/web/admin.html#admin-reviewers">Admin › Reviewers</a>.</p>' +
    (state.images ? '<label>Upload images (select whole unzipped folders; only needed IMG-… files are sent) <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-rq-images multiple></label>' +
      '<p>Images: ' + e(state.images.uploaded) + ' of ' + e(state.images.referenced) + ' uploaded' + (state.images.missing?.length ? ' · missing: ' + e(state.images.missing.slice(0, 5).map((p) => p.replace('assets/', '')).join(', ')) + (state.images.missing.length > 5 ? '…' : '') : '') + '</p>' : '') +
    '<p role="status">' + e(state.message || '') + '</p>' +
    (state.lastImport ? '<section class="rq-import-next" aria-label="Next steps after import"><h4>Imported — next step</h4>' +
      '<p>' + e(state.lastImport.inserted) + ' inserted · ' + e(state.lastImport.unchanged) + ' unchanged · ' + e(state.lastImport.reconciled) + ' reconciled. ' +
      'Questions are in Admin staging only; learners see nothing. Release them to Admin for further action:</p>' +
      '<p><button type="button" data-rq-promote>Release to Admin for review — move into Study screens</button> ' +
      '<button type="button" class="secondary" data-rq-held-assign-open>Make assignable to reviewer — assign all held drafts</button></p>' +
      '<p class="muted">Study screens = Admin preview only. Assign all held drafts opens Admin › Reviewers with the assign-all dialog; private review only, nothing published to learners.</p></section>' : '') +
    (state.importReceipts?.length ? '<details><summary>Import receipts (' + e(state.importReceipts.length) + ')</summary><ul>' + state.importReceipts.map(r => '<li>' + e(r.file) + ' · ' + e(r.id) + ' · ' + e(r.status) + (r.reason ? ' · ' + e(r.reason) : '') + '</li>').join('') + '</ul></details>' : '') +
    (subjects.length ? '<p>' + subjects.map((s) => '<button type="button" class="link-button" data-rq-subject="' + e(s.subject) + '">' + e(s.subject) + '</button> (' + e(s.eligible) + ' of ' + e(s.total) + ' in practice)').join(' · ') + '</p>' : '<p>No questions uploaded yet.</p>') +
    (state.subject ? '<label><input type="checkbox" data-rq-all' + (state.showAll ? ' checked' : '') + '> Include questions held out of practice</label>' : '') +
    (state.question ? questionMarkup(state.question, state) : '');
}

// ADR-201: uploadImage(assetPath, file) and imageStatus() are optional; without them the image controls are hidden.
export function mountRecalledPilot({ root, releaseOnly = false, repairOnly = false, practiceOnly = false, load, stage, uploadImage = null, imageStatus = null, queue = null, promote = null, release = null, undo = null, keepKey = null, inspect = null, random = Math.random }) {
  let inspectSeq = 0, practiceSeq = 0;
  let state = { releaseOnly, repairOnly, practiceOnly, allowLegacyOverride:releaseOnly&&!!keepKey, showLegacyOverride:false, images: null, queue: null, pendingRelease: null, busy: false, subjects: [], subject: null, list: [], question: null, confidence: null, choice: null, showAll: false, message: '', inspected: null, inspectState: { choice: null, revealed: false, postRevealChoice: null } }, disposed = false;
  const render = () => { if (!disposed) root.innerHTML = pilotMarkup(state); };
  async function refresh() {
    try { if (!releaseOnly && !repairOnly) state.subjects = (await load({})).subjects; } catch (err) { state.message = 'Could not load (' + (err?.code || err?.message || 'error') + ').'; }
    if (imageStatus) { try { const im = await imageStatus(); state.images = im && Number.isInteger(im.referenced) && Array.isArray(im.missing) ? im : null; } catch { state.images = null; } }
    // Show the tray only for a well-formed reply; an outage or an older server leaves it hidden instead of breaking the page.
    if (queue) { try { const q = await queue(); state.queue = q && ['ready', 'notChecked', 'undoable'].every((k) => Array.isArray(q[k])) ? q : null; } catch { state.queue = null; } }
    render();
  }
  const errText = (err) => err?.code === 'recalled_release_refused' ? 'Some were not ready: check, review, source, draft relationship or image authority may be held. The list is refreshed.' : (err?.code || err?.message || 'error');
  async function act(fn, done) {
    if (state.busy) return; state.busy = true; state.message = 'Working…'; render();
    try { state.message = done(await fn()); } catch (err) { state.message = 'Not done: ' + errText(err); }
    state.busy = false; state.pendingRelease = null; await refresh();
  }
  async function uploadImages(picked) {
    // Upload only images a stored question still needs, so a whole unzipped folder can be selected at once.
    // If the missing list is incomplete, fall back to uploading every picked file.
    const im = state.images, need = im && Array.isArray(im.missing) && im.missing.length === im.referenced - im.uploaded ? new Set(im.missing.map((p) => p.replace(/^assets\//, ''))) : null;
    const files = need ? picked.filter((f) => need.has(f.name)) : picked;
    const skipped = picked.length - files.length;
    if(repairOnly&&!root.querySelector('[data-rq-image-authority]')?.checked){state.message='Confirm private storage authority for these missing images first.';return render();}
    if(repairOnly&&!need){state.message='Complete missing-image registry is unavailable. Stop and reconcile before uploading.';return render();}
    if (!files.length) { state.message = 'None of the ' + picked.length + ' selected files are needed' + (im && im.uploaded === im.referenced ? ' (all images are uploaded).' : '. Check the file names.'); return render(); }
    let stored = 0; const failed = [];
    for (const f of files) {
      state.message = 'Uploading ' + f.name + '…'; render();
      try { await uploadImage('assets/' + f.name, f); stored++; } catch (err) { failed.push(f.name + ' (' + (['recalled_reviewed_image_version_required','recalled_image_version_required'].includes(err?.code)?'Existing image is protected. Compare and save a private version in Release Desk.':(err?.code || err?.message || 'error')) + ')'); }
    }
    state.message = 'Stored ' + stored + ' image' + (stored === 1 ? '' : 's') + '.' + (skipped ? ' Skipped ' + skipped + ' not needed.' : '') + (failed.length ? ' Not stored: ' + failed.slice(0, 5).join(', ') + (failed.length > 5 ? '…' : '') : '');
    await refresh();
  }
  async function next() {
    const mine = ++practiceSeq, subject = state.subject;
    const pool = state.list.filter((x) => state.showAll || x.eligible === true);
    state = { ...state, question: null, confidence: null, choice: null, message: 'Loading…' };
    if (!pool.length) { state.message = 'No questions to show.'; return render(); }
    render();
    const pick = pool[Math.floor(random() * pool.length)];
    try {
      const question = (await load({ id: pick.id })).question;
      if (mine !== practiceSeq || disposed) return;
      if (question?.id !== pick.id || question.subject !== subject) throw new Error('Practice record mismatch');
      if (!state.showAll && !canPracticeInPilot(question)) {
        state.list = state.list.map(x => x.id === pick.id ? { ...x, eligible: false } : x);
        state.message = 'Practice status changed. Reselect the subject or include held questions to inspect.';
      } else state = { ...state, question, message: '' };
    } catch (err) {
      if (mine !== practiceSeq || disposed) return;
      state.message = 'Could not load the question (' + (err?.code || err?.message || 'error') + ').';
    }
    render();
  }
  async function pickSubject(subject) {
    const mine = ++practiceSeq;
    state = { ...state, subject, list: [], question: null, confidence: null, choice: null, message: 'Loading…' }; render();
    try {
      const result = await load({ subject });
      if (mine !== practiceSeq || disposed) return;
      state.list = result.questions;
    } catch (err) {
      if (mine !== practiceSeq || disposed) return;
      state.message = 'Could not load (' + (err?.code || err?.message || 'error') + ').'; return render();
    }
    await next();
  }
  async function upload(files) {
    if (state.busy) return;
    state.busy = true;
    let inserted = 0, unchanged = 0, reconciled = 0, legacy = 0, file = '';
    state.importReceipts = [];
    const countReceipts = (r) => {
      if (!Array.isArray(r?.receipts)) { legacy += r?.questions || 0; return; }
      state.importReceipts.push(...r.receipts.map(x => ({file, id:x.id, status:x.status, reason:x.reason})));
      inserted += r.receipts.filter(x => x.status === 'inserted').length;
      unchanged += r.receipts.filter(x => x.status === 'unchanged').length;
      reconciled += r.receipts.filter(x => x.status === 'reconciled').length;
    };
    const summary = () => inserted + ' inserted · ' + unchanged + ' unchanged · ' + reconciled + ' reconciled' + (legacy ? ' · ' + legacy + ' legacy receipts (not independently reconciled)' : '') + '. Admin staging only.';
    try {
      for (const f of files) {
        file = f.name;
        state.message = 'Uploading ' + f.name + '…'; render();
        const r = await stage(JSON.parse(await f.text()), f.name.replace(/[^a-z0-9:._ -]/gi, '').slice(0, 120) || 'upload');
        countReceipts(r);
      }
      state.message = summary();
    } catch (err) {
      countReceipts(err?.body);
      state.message = summary() + ' Stopped: ' + (err?.code || err?.message || 'error') + '. Reconcile the exact original file before retrying; do not overwrite existing records.';
    }
    state.lastImport = { inserted, unchanged, reconciled };
    state.busy = false;
    await refresh();
  }
  const click = (ev) => {
    if (ev.target.closest('[data-rq-held-assign-open]')) {
      try { sessionStorage.setItem('mlos-open-held-assign', '1'); } catch {}
      location.href = '/web/admin.html#admin-reviewers';
      return;
    }
    const s = ev.target.closest('[data-rq-subject]'); if (s) return pickSubject(s.getAttribute('data-rq-subject'));
    const c = ev.target.closest('[data-rq-choose]'); if (c && canPracticeInPilot(state.question) && state.confidence && !state.choice) { state.choice = c.getAttribute('data-rq-choose'); return render(); }
    if (ev.target.closest('[data-rq-next]')) return next();
    if (ev.target.closest('[data-rq-legacy]') && state.allowLegacyOverride) {state.showLegacyOverride=!state.showLegacyOverride;return render();}
    if (ev.target.closest('[data-rq-promote]') && promote) { if(repairOnly&&!root.querySelector('[data-rq-preview-confirm]')?.checked){state.message='Confirm Admin-only preview preparation first.';return render();}return act(promote, (r) => 'Moved ' + r.promoted.length + ' into your Study screens' + (r.skipped.length ? '; ' + r.skipped.length + ' waiting (' + [...new Set(r.skipped.map((x) => x.reason))].join(', ') + ')' : '') + '.');}
    const rel = ev.target.closest('[data-rq-release]');
    if (rel && release) { const id = rel.getAttribute('data-rq-release'); state.pendingRelease = { id, stem: state.queue.ready.find((x) => x.questionVersionId === id)?.stem || id }; return render(); }
    if (ev.target.closest('[data-rq-release-no]')) { state.pendingRelease = null; return render(); }
    if (ev.target.closest('[data-rq-release-yes]') && state.pendingRelease) { const id = state.pendingRelease.id; return act(() => release([id], 'release'), () => 'Released to all learners. You can undo for 10 minutes.'); }
    if (ev.target.closest('[data-rq-release-all]') && release) {
      const typed = root.querySelector('[data-rq-confirm]')?.value || '';
      if (typed !== RELEASE_ALL) { state.message = 'Type ' + RELEASE_ALL + ' exactly to release all.'; return render(); }
      const ids = state.queue.ready.map((x) => x.questionVersionId);
      return act(() => release(ids, RELEASE_ALL), (r) => 'Released ' + r.released.length + ' to all learners. You can undo each for 10 minutes.');
    }
    const insp = ev.target.closest('[data-rq-inspect]');
    if (insp && inspect) { const id = insp.getAttribute('data-rq-inspect'); const mine = ++inspectSeq; state.inspected = null; state.inspectState = { choice: null, revealed: false, postRevealChoice: null }; state.message = 'Loading record…'; render();
      return inspect(id).then((q) => { if (mine !== inspectSeq || disposed) return; state.inspected = q && typeof q === 'object' ? q : null; state.message = state.inspected ? '' : 'Could not load record: malformed response.'; render(); }).catch((err) => { if (mine !== inspectSeq || disposed) return; state.message = 'Could not load record: ' + errText(err); render(); }); }
    const rc = ev.target.closest('[data-reviewer-choice]'); if (rc) { const id = rc.getAttribute('data-reviewer-choice'); state.inspectState = state.inspectState.revealed ? { ...state.inspectState, postRevealChoice: id } : { ...state.inspectState, choice: id }; return render(); }
    if (ev.target.closest('[data-reviewer-reveal]')) { state.inspectState = { ...state.inspectState, revealed: true }; return render(); }
    const keep = ev.target.closest('[data-rq-keep]');
    if (keep && keepKey) {
      const id = keep.getAttribute('data-rq-keep'), note = (root.querySelector('[data-rq-keep-note="' + CSS.escape(id) + '"]')?.value || '').trim();
      if (note.length < 3) { state.message = 'Write why you keep the key (at least 3 characters).'; return render(); }
      return act(() => keepKey(id, note), () => 'Key kept (counts as reviewed). Release still requires every independent gate.');
    }
    const u = ev.target.closest('[data-rq-undo]');
    if (u && undo) return act(() => undo(u.getAttribute('data-rq-undo')), () => 'Undone: back to Admin preview.');
  };
  const change = (ev) => {
    if (!repairOnly && stage && ev.target.matches('[data-rq-file]') && ev.target.files?.length) return upload([...ev.target.files]);
    if (ev.target.matches('[data-rq-images]') && ev.target.files?.length && uploadImage) return uploadImages([...ev.target.files]);
    if (ev.target.name === 'rq-conf' && canPracticeInPilot(state.question)) { state.confidence = ev.target.value; return render(); }
    if (ev.target.matches('[data-rq-all]')) { state.showAll = ev.target.checked; if (!state.question || (!state.showAll && !canPracticeInPilot(state.question))) return next(); return render(); }
  };
  root.addEventListener('click', click); root.addEventListener('change', change); refresh();
  return () => { disposed = true; root.removeEventListener('click', click); root.removeEventListener('change', change); };
}
