// Admin-only reviewer panel: read-only inspection. The stored key/explanation stay hidden until
// the reviewer records an independent choice (or explicitly reveals), and revealing sends no
// request and records no attempt, verdict or publication change.
const e = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const para = (t) => e(t).replace(/\n+/g, '<br>');

export function reviewerPanelMarkup(q, { choice = null, revealed = false } = {}) {
  if (!q) return '';
  const opts = (q.options || []).map((o) => {
    const id = o.optionId ?? o.id;
    const mark = revealed && id === q.answerOptionId ? ' ✓ stored key' : choice === id ? ' (your independent answer)' : '';
    return `<li><button type="button" data-reviewer-choice="${e(id)}" aria-pressed="${choice === id}" style="min-height:44px;width:100%;text-align:left"><b>${e(id)})</b> ${e(o.text)}${e(mark)}</button></li>`;
  }).join('');
  const prov = q.provenance ? e(JSON.stringify(q.provenance)) : 'not recorded';
  const related = (q.related || []).length
    ? `<h5>Related / possible duplicates</h5><ul>${q.related.map((r) => `<li>${e(r.questionVersionId)} · ${e(r.status)} · ${e(r.stem)}</li>`).join('')}</ul>` : '';
  const images = (q.images || []).length
    ? `<p>Images: ${q.images.map((i) => `${e(i.role)} ${e(i.position)}`).join(', ')}</p>` : '<p>No images attached.</p>';
  const reveal = revealed
    ? `<section aria-live="polite"><p><strong>Stored key: ${e(q.answerOptionId ?? 'not recorded')}</strong></p>
       ${q.teaching?.keyPoint ? `<p><strong>Key point:</strong> ${e(q.teaching.keyPoint)}</p>` : ''}
       ${q.teaching?.whyCorrect ? `<p>${e(q.teaching.whyCorrect)}</p>` : ''}
       ${q.explanation ? `<details open><summary>Stored explanation</summary><p>${para(q.explanation)}</p></details>` : '<p>No stored explanation.</p>'}
       </section>`
    : `<p><button type="button" data-reviewer-reveal style="min-height:44px">Reveal stored key &amp; explanation</button></p>`;
  return `<article class="reviewer-panel" aria-label="Admin reviewer panel">
    <p class="muted">${e(q.questionVersionId)} · ${e(q.status)}${q.teaching?.label ? ' · ' + e(q.teaching.label) : ''}</p>
    <p>${para(q.stem)}</p>${images}<ol>${opts}</ol>${reveal}
    <p class="muted">Provenance: ${prov}</p>${related}</article>`;
}

export function mountReviewerPanel({ root, load }) {
  let state = { q: null, choice: null, revealed: false, message: '' };
  const render = () => { root.innerHTML = state.q ? reviewerPanelMarkup(state.q, state) : `<p role="status">${e(state.message)}</p>`; };
  root.addEventListener('click', (ev) => {
    const c = ev.target.closest('[data-reviewer-choice]');
    if (c) { state.choice = c.getAttribute('data-reviewer-choice'); return render(); }
    if (ev.target.closest('[data-reviewer-reveal]')) { state.revealed = true; return render(); }
  });
  return { async inspect(questionVersionId) {
    state = { q: null, choice: null, revealed: false, message: 'Loading…' }; render();
    try { state.q = await load(questionVersionId); } catch { state.message = 'Could not load this record.'; }
    render();
  } };
}
