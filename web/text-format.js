// ADR-227: safe text formatter for learning content (explanations, question stems, note tables).
// Content is untrusted plain text. Everything is escaped FIRST; structure is then added only as
// fixed tags this module writes itself. Raw HTML in content always stays visible text.

// Imported text can arrive already HTML-encoded (e.g. "&gt;200 ng/mL"); decode the basic entities
// once before escaping, as ADR-210 does for explanations.
const decodeBasicEntities = text => String(text ?? '').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }[e]));
export const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Inline: escape, then **bold**. The bold markers are matched on already-escaped text, so nothing
// inside them can become markup.
const BOLD = /\*\*([^*\n]+?)\*\*/g;
// For text that was already decoded once (ADR-228 follow-up: decode exactly once, so "&amp;lt;" shows as "&lt;").
const inline = text => escapeHtml(text).replace(BOLD, '<strong>$1</strong>');
export function formatInline(text) {
  return inline(decodeBasicEntities(text));
}

// Question stems: keep the author's line breaks (case vignettes, lab values). Phrasing content
// only, so it is valid inside <legend> and <h3>.
export function formatStem(text) {
  const lines = String(decodeBasicEntities(text)).replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().split('\n');
  return lines.map(line => inline(line.trim())).join('<br>');
}

const LIST_LINE = /^\s*(?:[-•*]|(\d+)[.)])\s+(.*)$/;
const TABLE_LINE = /^\s*\|.*\|\s*$/;
const SEPARATOR_CELL = /^\s*:?-{3,}:?\s*$/;

export function pipeCells(line) {
  return String(line).trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());
}

// A pipe table becomes a real table inside its own sideways-scrolling box, so a wide table never
// widens the page. The box is focusable so keyboard users can scroll it.
export function renderPipeTable(lines, { className = 'fmt-table', cell = formatInline } = {}) {
  const rows = lines.map(pipeCells);
  const hasHeader = rows.length > 1 && rows[1].every(cell => SEPARATOR_CELL.test(cell));
  const head = hasHeader ? rows[0] : null;
  const body = hasHeader ? rows.slice(2) : rows;
  const width = Math.max(...rows.map(r => r.length));
  const pad = r => r.concat(Array(Math.max(0, width - r.length)).fill(''));
  return '<div class="' + className + '" role="region" aria-label="Table" tabindex="0"><table>' +
    (head ? '<thead><tr>' + pad(head).map(c => '<th scope="col">' + cell(c) + '</th>').join('') + '</tr></thead>' : '') +
    '<tbody>' + body.map(r => '<tr>' + pad(r).map(c => '<td>' + cell(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
}
export const isPipeTableLine = line => TABLE_LINE.test(line);

// "Other options: Option A: … Option B: …" (on one line or several) becomes a list under
// "Other options". Needs at least two "Option X:" markers, so a sentence that mentions one option stays prose.
const OPTION_MARKER = /(^|[\s(])Option\s+([A-H])\s*:\s*/g;
function optionRun(text) {
  const marks = [...text.matchAll(OPTION_MARKER)];
  if (marks.length < 2) return null;
  const start = m => m.index + m[1].length;
  // Trim first so the end-anchored match never rescans a long run of spaces (ADR-228 follow-up).
  const lead = text.slice(0, start(marks[0])).trimEnd().replace(/(^|\s)Other\s+options?\s*:?$/i, '').trim();
  const items = marks.map((m, i) => {
    const end = i + 1 < marks.length ? start(marks[i + 1]) : text.length;
    return { letter: m[2].toUpperCase(), text: text.slice(m.index + m[0].length, end).trim() };
  });
  return { lead, items };
}
const paragraph = text => '<p>' + text.split('\n').map(line => inline(line.trim())).join('<br>') + '</p>';
function paragraphBlock(text) {
  const run = optionRun(text);
  if (!run) return paragraph(text);
  return (run.lead ? paragraph(run.lead) : '') + '<p class="fmt-options-heading"><strong>Other options</strong></p><ul class="fmt-options">' +
    run.items.map(item => '<li><strong>Option ' + item.letter + ':</strong> ' + item.text.split('\n').map(l => inline(l.trim())).join('<br>') + '</li>').join('') + '</ul>';
}

// Block text: blank lines make paragraphs; single line breaks are kept; "-", "•", "*" or "1." lines
// make lists; pipe lines make tables; option runs make the "Other options" list.
export function formatText(text) {
  const lines = String(decodeBasicEntities(text)).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (isPipeTableLine(line)) {
      const rows = [];
      while (i < lines.length && isPipeTableLine(lines[i])) rows.push(lines[i++]);
      out.push(renderPipeTable(rows, { cell: inline }));
      continue;
    }
    const list = LIST_LINE.exec(line);
    if (list) {
      const ordered = list[1] !== undefined;
      const items = [];
      while (i < lines.length) {
        const m = LIST_LINE.exec(lines[i]);
        if (!m || (m[1] !== undefined) !== ordered) break;
        items.push('<li>' + inline(m[2]) + '</li>');
        i++;
      }
      out.push(ordered ? '<ol>' + items.join('') + '</ol>' : '<ul>' + items.join('') + '</ul>');
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !isPipeTableLine(lines[i]) && !LIST_LINE.test(lines[i])) para.push(lines[i++]);
    out.push(paragraphBlock(para.join('\n')));
  }
  return '<div class="fmt-text">' + out.join('') + '</div>';
}
