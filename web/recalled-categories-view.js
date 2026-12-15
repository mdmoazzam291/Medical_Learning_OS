// ADR-254: recalled questions after the intake check, by category. Per subject, questions with and without a
// question image; each group opens to show practice-eligible vs held, the AI key check, guideline-dependent, task type,
// exam and year, and where review stands. Read only; assigning by category is in Admin › Reviewers.
const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const WORDS = {
  keyCheck: { agrees: 'AI agrees with the key', disagrees: 'AI disagrees with the key', explanation_contradicts_key: 'Explanation contradicts the key', cannot_judge: 'AI could not judge', none: 'No AI check' },
  taskType: { recall: 'Recall', mechanism: 'Mechanism', application: 'Application', image_interpretation: 'Image interpretation', calculation: 'Calculation', management_next_step: 'Management / next step', not_set: 'Not set' },
  review: { not_in_preview: 'Not moved to Study yet', not_assigned: 'Not assigned', with_reviewers: 'With reviewers', needs_you: 'Needs you', reviewed: 'Reviewed', released: 'Released', other: 'Other' },
};
const counts = (obj, words) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => '<li><span>' + e(words?.[k] || k) + '</span><b>' + e(n) + '</b></li>').join('');

function groupMarkup(title, g) {
  if (!g.total) return '<p class="rc-group rc-group-empty">' + e(title) + ': 0</p>';
  return '<details class="rc-group"><summary>' + e(title) + ': ' + e(g.total) + '</summary><div class="rc-grid">' +
    '<section><h5>Practice</h5><ul class="rc-counts"><li><span>In practice</span><b>' + e(g.inPractice) + '</b></li><li><span>Held out</span><b>' + e(g.heldOut) + '</b></li>' +
      '<li><span>Guideline-dependent</span><b>' + e(g.guidelineDependent) + '</b></li></ul></section>' +
    '<section><h5>Review</h5><ul class="rc-counts">' + counts(g.review, WORDS.review) + '</ul></section>' +
    '<section><h5>AI key check</h5><ul class="rc-counts">' + counts(g.keyCheck, WORDS.keyCheck) + '</ul></section>' +
    '<section><h5>Task type</h5><ul class="rc-counts">' + counts(g.taskType, WORDS.taskType) + '</ul></section>' +
    '<section><h5>Exam and year</h5><ul class="rc-counts">' + counts(g.exam) + '</ul></section></div></details>';
}

export function categoriesMarkup(state) {
  const head = '<h4>Questions by category</h4><p class="muted">After the intake check: by subject, then with or without a question image. Open a group for its breakdown. Assign a category in <a href="/web/admin.html#admin-reviewers">Admin › Reviewers</a>.</p>';
  if (state.error) return head + '<p role="alert">Could not load categories (' + e(state.error) + ').</p>';
  if (!state.data) return head + '<p class="muted" role="status">Loading categories…</p>';
  const subjects = state.data.subjects || [];
  if (!subjects.length) return head + '<p>No questions uploaded yet.</p>';
  return head + '<div class="rc-subjects">' + subjects.map((s) => '<article class="rc-subject"><h5>' + e(s.subject) + ' <span class="muted">' + e(s.total) + ' questions</span></h5>' +
    groupMarkup('With image', s.withImage) + groupMarkup('Without image', s.withoutImage) + '</article>').join('') + '</div>';
}

export function mountRecalledCategories({ root, load }) {
  let state = { data: null, error: '' };
  let live = true;
  const render = () => { if (live) root.innerHTML = categoriesMarkup(state); };
  render();
  load().then((data) => { state = { data, error: '' }; render(); }, (err) => { state = { data: null, error: err?.code || err?.message || 'error' }; render(); });
  // The Admin view switcher (content-coverage-boot.js) calls this when the view is left.
  return () => { live = false; };
}
