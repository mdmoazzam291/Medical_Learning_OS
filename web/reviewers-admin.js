// ADR-250: Admin › Reviewers. Add Founding Reviewers (ADR-249), turn them on or off, mark their registration
// verified, assign new questions for review and see each reviewer's progress. Approval of their results stays in
// Admin › Questions (release tray). Owner-only routes; reviewers themselves use /web/reviewer.
const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function reviewersAdminMarkup(state) {
  const list = state.reviewers;
  const rows = !list ? '<p class="muted">Loading reviewers…</p>' : list.length
    ? '<table class="admin-table"><thead><tr><th scope="col">Reviewer</th><th scope="col">Status</th><th scope="col">Agreement</th><th scope="col">Registration</th><th scope="col">Answered</th><th scope="col">Actions</th></tr></thead><tbody>' +
      list.map((r) => '<tr><td>' + e(r.displayName) + ' <span class="muted">' + e(r.level) + '</span></td>' +
        '<td>' + (r.active ? 'Active' : 'Off') + '</td>' +
        '<td>' + (r.agreed ? 'Accepted' + (r.consentName ? ' · name may be shown' : '') : 'Not yet') + '</td>' +
        '<td>' + (r.verified ? 'Verified' : 'Not verified') + (r.registrationNo ? ' · ' + e(r.registrationNo) : '') + '</td>' +
        '<td>' + e(r.answered) + ' of ' + e(r.assigned) + '</td>' +
        '<td><button type="button" data-rv-toggle="' + e(r.userId) + '" data-active="' + (r.active ? '1' : '0') + '">' + (r.active ? 'Turn off' : 'Turn on') + '</button>' +
        (r.verified ? '' : ' <button type="button" data-rv-verify="' + e(r.userId) + '">Mark verified</button>') + '</td></tr>').join('') + '</tbody></table>'
    : '<p>No reviewers yet.</p>';
  return '<div class="section-heading"><div><h2>Reviewers</h2><p>Founding Reviewers check recalled questions blind, before you release them. You approve their results in <a href="/web/admin.html#admin-questions">Questions</a>.</p></div></div>' +
    (state.message ? '<p role="status">' + e(state.message) + '</p>' : '') +
    rows +
    '<h3>Add a reviewer</h3><p class="muted">They sign in with their own account first; copy their account ID from Learner accounts.</p>' +
    '<p><label>Account ID <input data-rv-id autocomplete="off"></label> <label>Name <input data-rv-name autocomplete="off" placeholder="Dr A"></label> <label>Registration no. (optional) <input data-rv-reg autocomplete="off"></label> <button type="button" data-rv-add>Add reviewer</button></p>' +
    '<h3>Assign questions</h3><p class="muted">Assigns current preview questions not yet assigned. Guideline-dependent ones go to every active reviewer; the rest are split evenly. Overdue questions are never released automatically.</p>' +
    '<p><label>Due in <input type="number" min="1" max="30" value="7" data-rv-due> days</label> <button type="button" data-rv-assign>Assign new questions</button></p>' +
    '<p class="muted">Send reviewers this link: <code>https://medretica.com/web/reviewer</code></p>';
}

export function mountReviewersAdmin({ root, reviewers, setReviewer, assignReview }) {
  let state = { reviewers: null, message: '', busy: false };
  const render = () => { root.innerHTML = reviewersAdminMarkup(state); };
  async function load(message = state.message) {
    try { const r = await reviewers(); state = { ...state, reviewers: Array.isArray(r?.reviewers) ? r.reviewers : [], message }; }
    catch (err) { state = { ...state, reviewers: [], message: 'Could not load reviewers (' + (err?.code || err?.message || 'error') + ').' }; }
    render();
  }
  async function act(fn, done) {
    if (state.busy) return; state.busy = true;
    try { const r = await fn(); state.busy = false; await load(done(r)); }
    catch (err) { state.busy = false; state.message = 'Not saved: ' + (err?.code || err?.message || 'error'); render(); }
  }
  const click = (ev) => {
    if (ev.target.closest('[data-rv-add]')) {
      const val = (sel) => (root.querySelector(sel)?.value || '').trim();
      const userId = val('[data-rv-id]'), displayName = val('[data-rv-name]'), registrationNo = val('[data-rv-reg]');
      if (!userId || !displayName) { state.message = 'Enter the reviewer’s account ID and name.'; return render(); }
      return act(() => setReviewer({ userId, displayName, ...(registrationNo ? { registrationNo } : {}) }), (r) => 'Added ' + r.displayName + '. Send them https://medretica.com/web/reviewer.');
    }
    const tog = ev.target.closest('[data-rv-toggle]');
    if (tog) return act(() => setReviewer({ userId: tog.getAttribute('data-rv-toggle'), active: tog.getAttribute('data-active') !== '1' }), (r) => r.displayName + (r.active ? ' turned on.' : ' turned off.'));
    const ver = ev.target.closest('[data-rv-verify]');
    if (ver) return act(() => setReviewer({ userId: ver.getAttribute('data-rv-verify'), verified: true }), (r) => r.displayName + ': registration marked verified.');
    if (ev.target.closest('[data-rv-assign]')) {
      const days = Number(root.querySelector('[data-rv-due]')?.value || 7);
      return act(() => assignReview(days), (r) => 'Assigned ' + r.questions + ' questions (' + r.doubleChecked + ' to every reviewer).');
    }
  };
  root.addEventListener('click', click);
  render(); load('');
  return () => root.removeEventListener('click', click);
}
