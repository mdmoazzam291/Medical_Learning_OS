// ADR-237: the Admin side menu, drawn from the view registry. Pure markup, so tests
// can check it without a browser. From 1280px it is a fixed 248px column; from 900
// to 1279px a rail of area icons with a toggle; below 900px the Tools sheet stays.
import { adminMenuModel } from '../src/domain/admin-view-registry.js';
import { escapeText, icon } from './navigation-view.js';

// ADR-240: an open count is part of the link text, so its accessible name reads "Overview, 3 open".
const countMarkup = count => count ? '<span class="admin-menu-count"><span class="mlos-sr-only">, </span>' + escapeText(count) + '<span class="mlos-sr-only"> open</span></span>' : '';
export function adminMenuMarkup({ current = 'overview', signals = {}, showHidden = false, email = '', gates = '', expanded = false, counts = {} } = {}) {
  const areas = adminMenuModel({ current, signals, showHidden, counts });
  const rail = areas.map(area => {
    const first = area.views[0];
    if (!first) return '';
    return '<li><a class="admin-menu-rail-link" href="' + escapeText(first.href) + '" aria-label="' + escapeText(area.label) + '"' + (area.current ? ' aria-current="true"' : '') + '>' + icon(area.icon) + '</a></li>';
  }).join('');
  const body = areas.map(area => area.views.length ? '<section class="admin-menu-area" aria-labelledby="admin-menu-area-' + area.id + '"' + (area.current ? ' data-current="true"' : '') + '>' +
    '<h2 class="admin-menu-area-title" id="admin-menu-area-' + area.id + '">' + escapeText(area.label) + '</h2><ul>' +
    area.views.map(item => '<li><a class="admin-menu-link" href="' + escapeText(item.href) + '" data-admin-menu-view="' + escapeText(item.id) + '"' + (item.current ? ' aria-current="page"' : '') + '>' + icon(item.icon) + '<span>' + escapeText(item.title) + '</span>' + countMarkup(item.count) + (item.hidden ? '<span class="admin-menu-note">Hidden</span>' : '') + '</a></li>').join('') +
    '</ul></section>' : '').join('');
  const foot = '<div class="admin-menu-foot">' +
    (email ? '<p>Signed in as <strong>' + escapeText(email) + '</strong></p>' : '') +
    (gates ? '<p>Review gates: ' + escapeText(gates) + '</p>' : '') +
    '<label class="admin-menu-hidden-toggle"><input type="checkbox" data-admin-show-hidden' + (showHidden ? ' checked' : '') + '> Show hidden views</label>' +
    '<p class="admin-menu-hint">Hidden views (Payments, Exam syllabus, Medical relationships, AI usage) appear on their own once they have data.</p></div>';
  // ADR-240: Jump to (Ctrl+K or Command+K) finds any view or a learner by email.
  const jump = '<button type="button" class="admin-menu-jump" data-admin-jump aria-keyshortcuts="Control+K Meta+K">' + icon('search') + '<span>Jump to</span><kbd aria-hidden="true">Ctrl K</kbd></button>';
  return '<button type="button" class="admin-menu-toggle" data-admin-menu-toggle aria-expanded="' + expanded + '" aria-controls="admin-menu-body" aria-label="' + (expanded ? 'Hide' : 'Show') + ' Admin views">' + icon(expanded ? 'close' : 'menu') + '</button>' +
    '<ul class="admin-menu-rail">' + rail + '</ul>' +
    '<div class="admin-menu-body" id="admin-menu-body">' + jump + body + foot + '</div>';
}
