// Admin-only reviewer panel: read-only inspection. The stored key/explanation are in the
// authorized Admin response but stay hidden in the UI until the reviewer records an
// independent choice (or explicitly reveals) — UI-level anti-anchoring, not security
// isolation from the authorized reviewer. Revealing sends no request and records no
// attempt, verdict or publication change.
const e = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const para = (t) => e(t).replace(/\n+/g, '<br>');
const list = (v) => (Array.isArray(v) ? v : []);

export function reviewerPanelMarkup(q, { choice = null, revealed = false, postRevealChoice = null } = {}) {
  if (!q || typeof q !== 'object') return '<p class="reviewer-panel-error" role="alert">Record could not be displayed (malformed response).</p>';
  const options = list(q.options).filter((o) => o && (o.optionId ?? o.id) != null);
  const opts = options.length ? options.map((o) => {
    const id = o.optionId ?? o.id;
    const marks = [];
    if (revealed && id === q.answerOptionId) marks.push('✓ stored key');
    if (choice === id) marks.push('(your independent answer)');
    if (revealed && postRevealChoice === id && postRevealChoice !== choice) marks.push('(selected after reveal)');
    const pressed = (revealed ? postRevealChoice ?? choice : choice) === id;
    return `<li><button type="button" class="reviewer-option" data-reviewer-choice="${e(id)}" aria-pressed="${pressed}"><b>${e(id)})</b> ${e(o.text ?? '')}${marks.length ? ' ' + e(marks.join(' ')) : ''}</button></li>`;
  }).join('') : '<li class="reviewer-panel-error">No options stored for this record — not fully evaluable.</li>';
  const prov = q.provenance ? e(JSON.stringify(q.provenance)) : 'not recorded';
  const related = list(q.related).length
    ? `<h5>Related records (same identity or exact-stem matches only)</h5><ul>${list(q.related).map((r) => `<li>${e(r.questionVersionId)} · ${e(r.status)} · ${e(r.matchType === 'same_identity' ? 'same identity' : 'exact-stem match')} · ${e(r.stem)}</li>`).join('')}</ul>` : '';
  const images = list(q.images).length
    ? `<p class="reviewer-panel-images">Images attached (${list(q.images).map((i) => `${e(i.role)} ${e(i.position)}`).join(', ')}) — not displayed in this panel; image-dependent content is <strong>not fully evaluable</strong> here.</p>` : '<p>No images attached.</p>';
  const t = q.teaching && typeof q.teaching === 'object' ? q.teaching : null;
  const distractors = t && list(t.distractors).length
    ? `<details><summary>Why the other options are wrong</summary><ul>${list(t.distractors).map((d) => `<li><b>${e(d.option)})</b> ${e(d.whyWrong ?? '')}</li>`).join('')}</ul></details>` : '';
  const teachingMeta = t ? [
    t.recalledIn ? `<p><strong>Recalled in:</strong> ${e(Array.isArray(t.recalledIn) ? t.recalledIn.join(', ') : t.recalledIn)}</p>` : '',
    t.keyStatus ? `<p><strong>Key status:</strong> ${e(t.keyStatus)}</p>` : '',
    t.taskType ? `<p><strong>Task type:</strong> ${e(t.taskType)}</p>` : '',
    t.explanationSource ? `<p><strong>Explanation source:</strong> ${e(JSON.stringify(t.explanationSource))}</p>` : '',
  ].join('') : '<p>No stored teaching fields.</p>';
  const reveal = revealed
    ? `<section class="reviewer-reveal" aria-live="polite"><p><strong>Stored key: ${e(q.answerOptionId ?? 'not recorded')}</strong></p>
       ${choice ? `<p>Your independent answer: ${e(choice)}${postRevealChoice && postRevealChoice !== choice ? ` · selected after reveal: ${e(postRevealChoice)}` : ''}</p>` : '<p>No independent answer was recorded before reveal.</p>'}
       ${t?.keyPoint ? `<p><strong>Key point:</strong> ${e(t.keyPoint)}</p>` : ''}
       ${t?.whyCorrect ? `<p>${para(t.whyCorrect)}</p>` : ''}
       ${distractors}${teachingMeta}
       ${q.explanation ? `<details open><summary>Stored explanation</summary><p>${para(q.explanation)}</p></details>` : '<p>No stored explanation.</p>'}
       </section>`
    : `<p><button type="button" class="reviewer-reveal-button" data-reviewer-reveal>Reveal stored key &amp; explanation</button></p>`;
  return `<article class="reviewer-panel" aria-label="Admin reviewer panel">
    <p class="muted">${e(q.questionVersionId ?? 'unknown record')} · ${e(q.status ?? 'status not recorded')}${t?.label ? ' · ' + e(t.label) : ''}</p>
    <p>${para(q.stem ?? 'No stem stored — not fully evaluable.')}</p>${images}<ol class="reviewer-options">${opts}</ol>${reveal}
    <p class="muted">Provenance: ${prov}</p>${related}</article>`;
}

export function mountReviewerPanel({ root, load }) {
  let state = { q: null, choice: null, revealed: false, postRevealChoice: null, message: '' };
  let seq = 0;
  const render = () => { root.innerHTML = state.q ? reviewerPanelMarkup(state.q, state) : `<p role="status">${e(state.message)}</p>`; };
  root.addEventListener('click', (ev) => {
    const c = ev.target.closest('[data-reviewer-choice]');
    if (c) {
      const id = c.getAttribute('data-reviewer-choice');
      if (state.revealed) state.postRevealChoice = id; else state.choice = id;
      return render();
    }
    if (ev.target.closest('[data-reviewer-reveal]')) { state.revealed = true; return render(); }
  });
  return { async inspect(questionVersionId) {
    const mine = ++seq;
    state = { q: null, choice: null, revealed: false, postRevealChoice: null, message: 'Loading…' }; render();
    try {
      const q = await load(questionVersionId);
      if (mine !== seq) return; // stale response must not overwrite a newer record
      state.q = q && typeof q === 'object' ? q : null;
      if (!state.q) state.message = 'Could not load this record (malformed response).';
    } catch { if (mine === seq) state.message = 'Could not load this record.'; }
    if (mine === seq) render();
  } };
}
