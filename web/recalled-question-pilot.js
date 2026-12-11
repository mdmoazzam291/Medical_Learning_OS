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
    return '<li><button type="button" class="rq-option' + cls + '" data-rq-choose="' + e(o.id) + '"' + (answered || !s.confidence ? ' disabled' : '') + ' aria-pressed="' + (o.id === s.choice) + '"><b>' + e(o.id) + ')</b> ' + e(o.text) + '</button></li>';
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

export function pilotMarkup(state) {
  const subjects = state.subjects || [];
  return '<h3>Recalled questions (pilot)</h3><p>Admin only; not published. Teaching notes are internal drafts.</p>' +
    '<label>Upload question file (.json) <input type="file" accept=".json,application/json" data-rq-file multiple></label>' +
    (state.images ? '<label>Upload images (IMG-….jpeg etc., file names unchanged) <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-rq-images multiple></label>' +
      '<p>Images: ' + e(state.images.uploaded) + ' of ' + e(state.images.referenced) + ' uploaded' + (state.images.missing?.length ? ' · missing: ' + e(state.images.missing.slice(0, 5).map((p) => p.replace('assets/', '')).join(', ')) + (state.images.missing.length > 5 ? '…' : '') : '') + '</p>' : '') +
    '<p role="status">' + e(state.message || '') + '</p>' +
    (subjects.length ? '<p>' + subjects.map((s) => '<button type="button" class="link-button" data-rq-subject="' + e(s.subject) + '">' + e(s.subject) + '</button> (' + e(s.eligible) + ' of ' + e(s.total) + ' in practice)').join(' · ') + '</p>' : '<p>No questions uploaded yet.</p>') +
    (state.subject ? '<label><input type="checkbox" data-rq-all' + (state.showAll ? ' checked' : '') + '> Include questions held out of practice</label>' : '') +
    (state.question ? questionMarkup(state.question, state) : '');
}

// ADR-201: uploadImage(assetPath, file) and imageStatus() are optional; without them the image controls are hidden.
export function mountRecalledPilot({ root, load, stage, uploadImage = null, imageStatus = null, random = Math.random }) {
  let state = { images: null, subjects: [], subject: null, list: [], question: null, confidence: null, choice: null, showAll: false, message: '' }, disposed = false;
  const render = () => { if (!disposed) root.innerHTML = pilotMarkup(state); };
  async function refresh() {
    try { state.subjects = (await load({})).subjects; } catch (err) { state.message = 'Could not load (' + (err?.code || err?.message || 'error') + ').'; }
    if (imageStatus) { try { state.images = await imageStatus(); } catch { state.images = null; } }
    render();
  }
  async function uploadImages(files) {
    let stored = 0; const failed = [];
    for (const f of files) {
      state.message = 'Uploading ' + f.name + '…'; render();
      try { await uploadImage('assets/' + f.name, f); stored++; } catch (err) { failed.push(f.name + ' (' + (err?.code || err?.message || 'error') + ')'); }
    }
    state.message = 'Stored ' + stored + ' image' + (stored === 1 ? '' : 's') + '.' + (failed.length ? ' Not stored: ' + failed.slice(0, 5).join(', ') + (failed.length > 5 ? '…' : '') : '');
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
