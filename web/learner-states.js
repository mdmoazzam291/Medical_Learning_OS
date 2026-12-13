// ADR-213: one shape for "still loading" and one for "something went wrong / nothing here yet"
// on learner screens (Home and Study first). Pure string builders: no DOM, no network.

const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Widths are classes, not inline styles: the site CSP (style-src 'self') blocks style attributes.
const line = (width, extra = '') => '<span class="skeleton-line skeleton-w' + parseInt(width, 10) + (extra ? ' ' + extra : '') + '"></span>';
const SHAPES = {
  // A "next step" card: eyebrow, heading, two lines of reason, one action button.
  'next-step': () => line('28%', 'skeleton-eyebrow') + line('70%', 'skeleton-heading') + line('92%') + line('64%') + '<span class="skeleton-button"></span>',
  // The three-number snapshot row (due reviews, attempts, questions).
  metrics: () => '<span class="skeleton-metric-row">' + [0, 1, 2].map(() => '<span>' + line('40%', 'skeleton-number') + line('70%') + '</span>').join('') + '</span>',
  // A saved session reopening: progress line, question stem, four options.
  question: () => line('35%', 'skeleton-eyebrow') + line('96%', 'skeleton-heading') + line('80%') + [0, 1, 2, 3].map(() => '<span class="skeleton-option"></span>').join(''),
  // Session results: three numbers and two lines.
  results: () => '<span class="skeleton-metric-row">' + [0, 1, 2].map(() => '<span>' + line('40%', 'skeleton-number') + line('70%') + '</span>').join('') + '</span>' + line('85%') + line('55%')
};

// label is read to screen readers (and stays in innerText for tests); the shapes are decorative.
// Without a label the skeleton is purely decorative (use it beside one that has a label).
export function skeleton(shape, label = '') {
  const draw = SHAPES[shape] || SHAPES['next-step'];
  const shapes = '<span class="skeleton-shapes" aria-hidden="true">' + draw() + '</span>';
  return label
    ? '<div class="skeleton skeleton-' + escape(shape) + '" data-skeleton role="status" aria-busy="true"><span class="mlos-sr-only">' + escape(label) + '</span>' + shapes + '</div>'
    : '<div class="skeleton skeleton-' + escape(shape) + '" data-skeleton aria-hidden="true">' + shapes + '</div>';
}

// What happened + Retry + where to go, in that order.
// retry: { action, label, disabled? } renders a button with data-action (the page's click handler does the work).
// links: [{ href, label }] give a way out that does not depend on the failed read.
// ADR-232 (shared by Library, NeuralVault, NMC Topics, Exams and Account):
// level: heading level, 2 (default) or 3 when the block sits under a page section's own h2.
// compact: a quiet placeholder inside an existing panel or list (no panel chrome, no live region).
// content: extra markup the caller has already escaped (for example a search form inside an empty state).
export function stateBlock({ kind = 'error', title, detail, retry = null, links = [], className = '', level = 2, compact = false, content = '' } = {}) {
  const actions = (retry ? '<button class="secondary" type="button" data-action="' + escape(retry.action) + '"' + (retry.disabled ? ' disabled' : '') + '>' + escape(retry.label) + '</button>' : '') +
    links.map(link => '<a class="text-button" href="' + escape(link.href) + '">' + escape(link.label) + '</a>').join('');
  const tone = 'state-block-' + (kind === 'empty' ? 'empty' : 'error');
  const extra = className ? ' ' + escape(className) : '';
  const rest = (detail ? '<p>' + escape(detail) + '</p>' : '') + (content || '') + (actions ? '<div class="state-block-actions">' + actions + '</div>' : '');
  if (compact) return '<div class="state-block state-block-compact ' + tone + extra + '"><p class="state-block-title">' + escape(title) + '</p>' + rest + '</div>';
  const h = level === 3 ? 'h3' : 'h2';
  return '<section class="panel state-block ' + tone + extra + '" role="status">' +
    '<' + h + '>' + escape(title) + '</' + h + '>' + rest + '</section>';
}
