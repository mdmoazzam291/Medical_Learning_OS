// ADR-199: Admin-only practice view for the recalled PYQ pilot. Upload checked question files, pick a subject,
// answer with a confidence rating, then see the answer and teaching notes. Attempts are not stored in this pilot.
// Learners never see how a note was made (owner rule 2026-12-11): no "AI draft" wording inside the question view.
const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const para = (t) => e(t).replace(/\n+/g, '<br>');
const CONF = [['guess', 'Guess'], ['unsure', 'Unsure'], ['sure', 'Sure']];

export function questionMarkup(q, s) {
  const answered = Boolean(s.choice);
  const imgs = (list) => list.length ? '<p class="rq-image-pending">' + list.length + ' image' + (list.length > 1 ? 's' : '') + ' not uploaded yet</p>' : '';
  const opts = q.options.map((o) => {
    const cls = !answered ? '' : o.id === q.answerKey ? ' rq-right' : o.id === s.choice ? ' rq-wrong' : '';
    return '<li><button type="button" class="rq-option' + cls + '" data-rq-choose="' + e(o.id) + '"' + (answered || !s.confidence ? ' disabled' : '') + ' aria-pressed="' + (o.id === s.choice) + '"><b>' + e(o.id) + ')</b> ' + e(o.text) + (cls === ' rq-right' ? ' <span class="rq-mark">✓ Correct answer</span>' : cls === ' rq-wrong' ? ' <span class="rq-mark">✗ Your answer</span>' : '') + '</button></li>';
  }).join('');
  const primary = q.concepts.find((c) => c.role === 'primary');
  let out = '<article class="rq-question"><p class="rq-label">' + e(q.label) + (primary?.label ? ' · ' + e(primary.label) : '') + '</p>' +
    (q.practiceEligible ? '' : '<p class="rq-hold" role="note">Not in practice: ' + e(q.completeness !== 'complete' && q.completeness !== 'recovered' ? 'question text incomplete' : !q.answerKey ? 'no answer key' : 'answer key disputed — ' + (q.enrichment?.keyCheckReason || 'needs your decision')) + '</p>') +
    '<p class="rq-stem">' + para(q.stem) + '</p>' + imgs(q.questionImages) +
    '<fieldset class="rq-confidence"' + (answered ? ' disabled' : '') + '><legend>How sure are you?</legend>' + CONF.map(([v, t]) => '<label><input type="radio" name="rq-conf" value="' + v + '"' + (s.confidence === v ? ' checked' : '') + '> ' + t + '</label>').join(' ') + '</fieldset>' +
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
const STATE_TEXT = { pending: 'not answered yet', agrees: '✓ agrees with the key', reviewer_wrong: 'answered differently, then: I was wrong', key_wrong: '✗ says the key is wrong', unsure: '? unsure', answered_differently: 'answered differently (no verdict yet)' };
export function reviewMarkup(review) {
  if (!review || !Array.isArray(review.reviews) || !review.reviews.length) return '';
  return '<ul class="rq-reviews">' + review.reviews.map((r) => '<li>' + e(r.reviewer) + ': ' + e(STATE_TEXT[r.state] || r.state) + (r.chosen && r.state !== 'agrees' ? ' (chose ' + e(r.chosen) + ')' : '') +
    (r.source ? ' · source: ' + e(r.source) : '') + (r.comment ? ' · ' + e(r.comment) : '') + '</li>').join('') + '</ul>' +
    (review.kept ? '<p class="muted">You kept the key: ' + e(review.kept.note) + '</p>' : '');
}
export function reviewersMarkup(state) {
  const list = state.reviewers;
  if (!list) return '';
  return '<section class="rq-reviewers"><h4>Founding Reviewers</h4>' +
    (list.length ? '<ul>' + list.map((r) => '<li>' + e(r.displayName) + ' · ' + e(r.level) + ' · ' + (r.active ? 'active' : 'off') + ' · ' + (r.agreed ? 'agreement accepted' : 'agreement not accepted yet') +
      ' · ' + (r.verified ? 'registration verified' : 'registration not verified') + ' · ' + e(r.answered) + ' of ' + e(r.assigned) + ' answered ' +
      '<button type="button" data-rq-reviewer-toggle="' + e(r.userId) + '" data-active="' + (r.active ? '1' : '0') + '">' + (r.active ? 'Turn off' : 'Turn on') + '</button>' +
      (r.verified ? '' : ' <button type="button" data-rq-reviewer-verify="' + e(r.userId) + '">Mark registration verified</button>') + '</li>').join('') + '</ul>' : '<p>No reviewers yet.</p>') +
    '<p><label>Account ID <input data-rq-reviewer-id autocomplete="off" placeholder="from Learner accounts"></label> <label>Name <input data-rq-reviewer-name autocomplete="off" placeholder="Dr A"></label> <button type="button" data-rq-reviewer-add>Add reviewer</button></p>' +
    '<p><label>Due in <input type="number" min="1" max="30" value="7" data-rq-due> days</label> <button type="button" data-rq-assign>Assign new questions for review</button> <span class="muted">(guideline-dependent ones go to every reviewer; the rest are split)</span></p>' +
    '<p class="muted">Reviewers sign in with their own account and open /web/reviewer.html. They never see the key before answering, and they cannot release.</p></section>';
}

// ADR-204: move eligible questions into the Admin's Study screens, then release checked versions to all learners.
const RELEASE_ALL = 'RELEASE TO ALL LEARNERS';
export function releaseTrayMarkup(state) {
  const q = state.queue, item = (x, btn) => '<li><span class="muted">' + e(x.label || '') + '</span> ' + e(x.stem) + (btn || '') + '</li>';
  return '<section class="rq-tray"><h4>Learner release</h4>' +
    '<p>' + e(q.releasedTotal) + ' released to learners · ' + e(q.ready.length) + ' checked and ready · ' + e(q.notChecked.length) + ' not checked yet' + (Array.isArray(q.imageNeedsReplacing) && q.imageNeedsReplacing.length ? ' · ' + e(q.imageNeedsReplacing.length) + ' blocked: image needs replacing' : '') +'.</p>' +
      '<p><button type="button" data-rq-promote>Move new questions into my Study screens</button> <span class="muted">(Admin preview only; learners see nothing)</span></p>' +
    (Array.isArray(q.needsYou) && q.needsYou.length ? '<h5>Needs you: reviewer flags and disagreements</h5><ul>' + q.needsYou.map((x) => item(x, reviewMarkup(x.review) +
      (x.review?.blocked ? '<label>Keep the key: why? <input data-rq-keep-note="' + e(x.questionVersionId) + '" autocomplete="off"></label> <button type="button" data-rq-keep="' + e(x.questionVersionId) + '">Keep key</button> <span class="muted">or edit the question in Study</span>' : ''))).join('') + '</ul>' : '') +
    (q.undoable.length ? '<h5>Released in the last 10 minutes</h5><ul>' + q.undoable.map((x) => item(x, ' <button type="button" data-rq-undo="' + e(x.questionVersionId) + '">Undo</button>')).join('') + '</ul>' : '') +
    (q.ready.length ? '<h5>Checked by you — ready to release</h5><ul>' + q.ready.map((x) => item(x, reviewMarkup(x.review) + ' <button type="button" data-rq-release="' + e(x.questionVersionId) + '">Release to all learners</button>')).join('') + '</ul>' +
      (q.ready.length > 1 ? '<label>Release all ' + e(q.ready.length) + ': type <b>' + RELEASE_ALL + '</b> <input data-rq-confirm autocomplete="off"></label> <button type="button" data-rq-release-all>Release all</button>' : '') : '<p>No checked questions yet. Answer a question in Study and tap “I’ve checked this version”.</p>') +
    (state.pendingRelease ? '<p role="alert">Release “' + e(state.pendingRelease.stem) + '” to all learners? <button type="button" data-rq-release-yes>Yes, release</button> <button type="button" data-rq-release-no>Cancel</button></p>' : '') +
    '</section>';
}

export function pilotMarkup(state) {
  const subjects = state.subjects || [];
  return '<h3>Recalled questions (pilot)</h3><p>Admin only; not published. Teaching notes are internal drafts.</p>' +
    '<label>Upload question file (.json) <input type="file" accept=".json,application/json" data-rq-file multiple></label>' +
    (state.queue ? releaseTrayMarkup(state) : '') + reviewersMarkup(state) +
    (state.images ? '<label>Upload images (select whole unzipped folders; only needed IMG-… files are sent) <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-rq-images multiple></label>' +
      '<p>Images: ' + e(state.images.uploaded) + ' of ' + e(state.images.referenced) + ' uploaded' + (state.images.missing?.length ? ' · missing: ' + e(state.images.missing.slice(0, 5).map((p) => p.replace('assets/', '')).join(', ')) + (state.images.missing.length > 5 ? '…' : '') : '') + '</p>' : '') +
    '<p role="status">' + e(state.message || '') + '</p>' +
    (subjects.length ? '<p>' + subjects.map((s) => '<button type="button" class="link-button" data-rq-subject="' + e(s.subject) + '">' + e(s.subject) + '</button> (' + e(s.eligible) + ' of ' + e(s.total) + ' in practice)').join(' · ') + '</p>' : '<p>No questions uploaded yet.</p>') +
    (state.subject ? '<label><input type="checkbox" data-rq-all' + (state.showAll ? ' checked' : '') + '> Include questions held out of practice</label>' : '') +
    (state.question ? questionMarkup(state.question, state) : '');
}

// ADR-201: uploadImage(assetPath, file) and imageStatus() are optional; without them the image controls are hidden.
export function mountRecalledPilot({ root, load, stage, uploadImage = null, imageStatus = null, queue = null, promote = null, release = null, undo = null, reviewers = null, setReviewer = null, assignReview = null, keepKey = null, random = Math.random }) {
  let state = { reviewers: null, images: null, queue: null, pendingRelease: null, busy: false, subjects: [], subject: null, list: [], question: null, confidence: null, choice: null, showAll: false, message: '' }, disposed = false;
  const render = () => { if (!disposed) root.innerHTML = pilotMarkup(state); };
  async function refresh() {
    try { state.subjects = (await load({})).subjects; } catch (err) { state.message = 'Could not load (' + (err?.code || err?.message || 'error') + ').'; }
    if (imageStatus) { try { const im = await imageStatus(); state.images = im && Number.isInteger(im.referenced) && Array.isArray(im.missing) ? im : null; } catch { state.images = null; } }
    // Show the tray only for a well-formed reply; an outage or an older server leaves it hidden instead of breaking the page.
    if (reviewers) { try { const r = await reviewers(); state.reviewers = Array.isArray(r?.reviewers) ? r.reviewers : null; } catch { state.reviewers = null; } }
    if (queue) { try { const q = await queue(); state.queue = q && ['ready', 'notChecked', 'undoable'].every((k) => Array.isArray(q[k])) ? q : null; } catch { state.queue = null; } }
    render();
  }
  const errText = (err) => err?.code === 'recalled_release_refused' ? 'Some were not ready (check each version; a reviewer flag needs Keep key or an edit). The list is refreshed.' : (err?.code || err?.message || 'error');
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
    if (!files.length) { state.message = 'None of the ' + picked.length + ' selected files are needed' + (im && im.uploaded === im.referenced ? ' (all images are uploaded).' : '. Check the file names.'); return render(); }
    let stored = 0; const failed = [];
    for (const f of files) {
      state.message = 'Uploading ' + f.name + '…'; render();
      try { await uploadImage('assets/' + f.name, f); stored++; } catch (err) { failed.push(f.name + ' (' + (err?.code || err?.message || 'error') + ')'); }
    }
    state.message = 'Stored ' + stored + ' image' + (stored === 1 ? '' : 's') + '.' + (skipped ? ' Skipped ' + skipped + ' not needed.' : '') + (failed.length ? ' Not stored: ' + failed.slice(0, 5).join(', ') + (failed.length > 5 ? '…' : '') : '');
    await refresh();
  }
  async function next() {
    const pool = state.list.filter((x) => state.showAll || x.eligible);
    if (!pool.length) { state.question = null; state.message = 'No questions to show.'; return render(); }
    const pick = pool[Math.floor(random() * pool.length)];
    try { state = { ...state, question: (await load({ id: pick.id })).question, confidence: null, choice: null, message: '' }; }
    catch (err) { state.message = 'Could not load the question (' + (err?.code || err?.message || 'error') + ').'; }
    render();
  }
  async function pickSubject(subject) {
    state = { ...state, subject, message: 'Loading…' }; render();
    try { state.list = (await load({ subject })).questions; } catch (err) { state.message = 'Could not load (' + (err?.code || err?.message || 'error') + ').'; return render(); }
    await next();
  }
  async function upload(files) {
    let stored = 0, eligible = 0;
    try {
      for (const f of files) {
        state.message = 'Uploading ' + f.name + '…'; render();
        const r = await stage(JSON.parse(await f.text()), f.name.replace(/[^a-z0-9:._ -]/gi, '').slice(0, 120) || 'upload');
        stored += r.questions; eligible += r.eligible;
      }
      state.message = 'Stored ' + stored + ' questions (' + eligible + ' in practice).';
    } catch (err) { state.message = 'Not stored: ' + (err?.code || err?.message || 'error') + (err?.body?.field ? ' (' + err.body.field + ')' : '') + (err?.body?.count ? ' (' + err.body.count + ' unknown concepts)' : ''); }
    await refresh();
  }
  const click = (ev) => {
    const s = ev.target.closest('[data-rq-subject]'); if (s) return pickSubject(s.getAttribute('data-rq-subject'));
    const c = ev.target.closest('[data-rq-choose]'); if (c && state.confidence && !state.choice) { state.choice = c.getAttribute('data-rq-choose'); return render(); }
    if (ev.target.closest('[data-rq-next]')) return next();
    if (ev.target.closest('[data-rq-promote]') && promote) return act(promote, (r) => 'Moved ' + r.promoted.length + ' into your Study screens' + (r.skipped.length ? '; ' + r.skipped.length + ' waiting (' + [...new Set(r.skipped.map((x) => x.reason))].join(', ') + ')' : '') + '.');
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
    if (ev.target.closest('[data-rq-reviewer-add]') && setReviewer) {
      const userId = (root.querySelector('[data-rq-reviewer-id]')?.value || '').trim(), displayName = (root.querySelector('[data-rq-reviewer-name]')?.value || '').trim();
      if (!userId || !displayName) { state.message = 'Enter the reviewer’s account ID and name.'; return render(); }
      return act(() => setReviewer({ userId, displayName }), (r) => 'Added ' + r.displayName + '. Ask them to open /web/reviewer.html and accept the agreement.');
    }
    const tog = ev.target.closest('[data-rq-reviewer-toggle]');
    if (tog && setReviewer) return act(() => setReviewer({ userId: tog.getAttribute('data-rq-reviewer-toggle'), active: tog.getAttribute('data-active') !== '1' }), (r) => r.displayName + (r.active ? ' turned on.' : ' turned off.'));
    const ver = ev.target.closest('[data-rq-reviewer-verify]');
    if (ver && setReviewer) return act(() => setReviewer({ userId: ver.getAttribute('data-rq-reviewer-verify'), verified: true }), (r) => r.displayName + ': registration marked verified.');
    if (ev.target.closest('[data-rq-assign]') && assignReview) {
      const days = Number(root.querySelector('[data-rq-due]')?.value || 7);
      return act(() => assignReview(days), (r) => 'Assigned ' + r.questions + ' questions (' + r.doubleChecked + ' to every reviewer).');
    }
    const keep = ev.target.closest('[data-rq-keep]');
    if (keep && keepKey) {
      const id = keep.getAttribute('data-rq-keep'), note = (root.querySelector('[data-rq-keep-note="' + CSS.escape(id) + '"]')?.value || '').trim();
      if (note.length < 3) { state.message = 'Write why you keep the key (at least 3 characters).'; return render(); }
      return act(() => keepKey(id, note), () => 'Key kept. The question can be released once you have checked it.');
    }
    const u = ev.target.closest('[data-rq-undo]');
    if (u && undo) return act(() => undo(u.getAttribute('data-rq-undo')), () => 'Undone: back to Admin preview.');
  };
  const change = (ev) => {
    if (ev.target.matches('[data-rq-file]') && ev.target.files?.length) return upload([...ev.target.files]);
    if (ev.target.matches('[data-rq-images]') && ev.target.files?.length && uploadImage) return uploadImages([...ev.target.files]);
    if (ev.target.name === 'rq-conf') { state.confidence = ev.target.value; return render(); }
    if (ev.target.matches('[data-rq-all]')) { state.showAll = ev.target.checked; return render(); }
  };
  root.addEventListener('click', click); root.addEventListener('change', change); refresh();
  return () => { disposed = true; root.removeEventListener('click', click); root.removeEventListener('change', change); };
}
