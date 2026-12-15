// ADR-254: recalled questions after the intake check, by category. Per subject, questions with and without a
// question image; each group opens to show practice-eligible vs held, the AI key check, guideline-dependent, task type,
// exam and year, and where review stands. Read only; assigning by category is in Admin › Reviewers.
const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const WORDS = {
  keyCheck: { agrees: 'AI agrees with the key', disagrees: 'AI disagrees with the key', explanation_contradicts_key: 'Explanation contradicts the key', cannot_judge: 'AI could not judge', none: 'No AI check' },
  taskType: { recall: 'Recall', mechanism: 'Mechanism', application: 'Application', image_interpretation: 'Image interpretation', calculation: 'Calculation', management_next_step: 'Management / next step', not_set: 'Not set' },
  difficulty: { easy: 'Easy (75% or more right)', medium: 'Medium (40–74% right)', hard: 'Hard (under 40% right)', not_enough: 'Released, too few answers yet', not_released: 'Not released yet' },
  source: { not_set: 'Not set at intake' },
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
    '<section><h5>Exam and year</h5><ul class="rc-counts">' + counts(g.exam) + '</ul></section>' +
    '<section><h5>Difficulty (learners’ first answers)</h5><ul class="rc-counts">' + counts(g.difficulty, WORDS.difficulty) + '</ul></section>' +
    '<section><h5>Source book and chapter</h5><ul class="rc-counts">' + counts(g.source, WORDS.source) + '</ul></section></div></details>';
}

export function categoriesMarkup(state) {
  const head = '<h4>Questions by category</h4><p class="muted">After the intake check: by subject, then with or without a question image. Open a group for its breakdown. Assign a category in <a href="/web/admin.html#admin-reviewers">Admin › Reviewers</a>.</p>';
  if (state.error) return head + '<p role="alert">Could not load categories (' + e(state.error) + ').</p>';
  if (!state.data) return head + '<p class="muted" role="status">Loading categories…</p>';
  const subjects = state.data.subjects || [];
  if (!subjects.length) return head + '<p>No questions uploaded yet.</p>';
  const exams = (r) => (r.recalledIn || []).map((x) => x.exam + ' ' + (x.years || []).join(', ')).join('; ');
  const side = (x) => '<div><p class="muted">' + e(x.label) + (exams(x) ? ' · ' + e(exams(x)) : '') + ' · ' + e(WORDS.review[x.status] || x.status) + '</p><p>' + e(x.stem) + '</p></div>';
  const similar = state.data.similar || [];
  const sim = '<details class="rc-similar"><summary>Possibly the same question (' + e(similar.length) + ')</summary>' +
    '<p class="muted">Questions in the same subject whose wording mostly matches. Often the same question recalled in two years, which is worth knowing; sometimes typed twice. You decide; nothing is changed here.</p>' +
    (similar.length ? '<ul class="rc-pairs">' + similar.map((p) => '<li><p><b>' + e(Math.round(p.stemSimilarity * 100)) + '% same wording</b>' +
      (p.optionSimilarity === null ? '' : ' · options ' + e(Math.round(p.optionSimilarity * 100)) + '% same') + ' · ' + e(p.subject) + '</p><div class="rc-pair">' + side(p.first) + side(p.second) + '</div></li>').join('') + '</ul>'
      : '<p>None found.</p>') + '</details>';
  const note = '<p class="muted">Difficulty appears once at least ' + e(state.data.difficultyMinLearners ?? 20) + ' learners have answered a released question, from their first answers only. It describes these questions for Medretica learners so far, not the exam.</p>';
  return head + note + sim + '<div class="rc-subjects">' + subjects.map((s) => '<article class="rc-subject"><h5>' + e(s.subject) + ' <span class="muted">' + e(s.total) + ' questions</span></h5>' +
    groupMarkup('With image', s.withImage) + groupMarkup('Without image', s.withoutImage) + '</article>').join('') + '</div>';
}

export function mountRecalledCategories({ root, load }) {
  let state = { data: null, error: '' };
  const render = () => { root.innerHTML = categoriesMarkup(state); };
  render();
  load().then((data) => { state = { data, error: '' }; render(); }, (err) => { state = { data: null, error: err?.code || err?.message || 'error' }; render(); });
}
