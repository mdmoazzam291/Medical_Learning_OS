// ADR-235: the one chart renderer. Turns a spec from src/domain/chart-specs.js into an SVG string
// and an HTML table string, so the picture and the numbers always come from the same rows.
// Four forms only: dotRange, stackedBar, columns, funnel. No dependency.
// CSP (style-src 'self'): no style attributes and no fill="var(…)"; colours come from classes in
// web/ui-foundation.css and shapes use geometry attributes only.
// The SVG is drawn at the box's measured width with viewBox 0 0 width height (one unit = one CSS
// pixel), so text never shrinks on a phone; web/chart-interaction.js re-draws it on resize.

export const CHART_MIN_WIDTH = 200;
export const DEFAULT_CHART_WIDTH = 320;
const ROW = 40; // row height: also the hit target height (≥24px, WCAG 2.5.8)
const BAR = 24; // bar thickness (at most 24px)
const GAP = 2; // surface gap between stacked segments and touching columns
const RADIUS = 4; // rounded data end
const COLUMN_PLOT = 160;

const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f = (n) => { const v = Math.round(Number(n) * 10) / 10; return Object.is(v, -0) ? 0 : v; };
const textWidth = (text, px) => String(text ?? '').length * px * 0.6;
const safeUid = (uid) => String(uid || 'chart').toLowerCase().replace(/[^a-z0-9-]/g, '-');
const number = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function fitText(text, px, room) {
  const s = String(text ?? '');
  if (textWidth(s, px) <= room) return s;
  const keep = Math.max(1, Math.floor(room / (px * 0.6)) - 1);
  return s.slice(0, keep) + '…';
}

function labelColumn(rows, width) {
  const longest = Math.max(0, ...rows.map((r) => textWidth(r.label, 14)));
  return Math.round(Math.min(Math.max(longest + 12, 56), width * 0.4));
}

// Horizontal bar with the data end rounded and the baseline end square.
function barPath(x, y, w, h, r = RADIUS) {
  const rr = Math.min(r, w / 2, h / 2);
  if (rr <= 0.5) return `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + h)}H${f(x)}Z`;
  return `M${f(x)} ${f(y)}H${f(x + w - rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(x + w)} ${f(y + rr)}V${f(y + h - rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(x + w - rr)} ${f(y + h)}H${f(x)}Z`;
}

// Vertical column with the top rounded and the baseline square.
function columnPath(x, y, w, h, r = RADIUS) {
  const rr = Math.min(r, w / 2, h);
  if (rr <= 0.5) return `M${f(x)} ${f(y + h)}V${f(y)}H${f(x + w)}V${f(y + h)}Z`;
  return `M${f(x)} ${f(y + h)}V${f(y + rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(x + rr)} ${f(y)}H${f(x + w - rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(x + w)} ${f(y + rr)}V${f(y + h)}Z`;
}

function niceMax(max) {
  if (!(max > 0)) return 1;
  const step = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (m * step >= max) return m * step;
  return 10 * step;
}

const hit = (x, y, w, h) => `<rect class="chart-hit" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/>`;
const label = (x, y, text, cls = 'chart-label', anchor = 'start') => `<text class="${cls}" x="${f(x)}" y="${f(y)}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}>${esc(text)}</text>`;

function dotRange(spec, width) {
  const rows = spec.rows;
  const axis = spec.axis || { min: 0, max: 100, ticks: [0, 25, 50, 75, 100], unit: '%' };
  const span = (number(axis.max) - number(axis.min)) || 1;
  const labelW = labelColumn(rows, width);
  const x0 = labelW + 8;
  const x1 = width - 18;
  const x = (v) => x0 + ((Math.min(axis.max, Math.max(axis.min, number(v))) - axis.min) / span) * (x1 - x0);
  const top = 4;
  const bottom = top + rows.length * ROW;
  const height = bottom + 24;
  const parts = [];
  for (const t of axis.ticks || []) {
    const cls = t === axis.min ? 'chart-baseline' : 'chart-grid';
    parts.push(`<line class="${cls}" x1="${f(x(t))}" x2="${f(x(t))}" y1="${top}" y2="${f(bottom)}"/>`);
    parts.push(label(x(t), bottom + 17, t + (axis.unit === '%' ? '%' : ''), 'chart-axis', 'middle'));
  }
  rows.forEach((row, i) => {
    const y0 = top + i * ROW;
    const cy = y0 + ROW / 2;
    parts.push(`<g class="chart-row" data-index="${i}">${hit(0, y0, width, ROW)}${label(0, cy + 5, fitText(row.label, 14, labelW - 8))}`
      + `<line class="chart-range" x1="${f(x(row.low))}" x2="${f(x(row.high))}" y1="${f(cy)}" y2="${f(cy)}"/>`
      + `<circle class="chart-dot chart-anchor" cx="${f(x(row.value))}" cy="${f(cy)}" r="5"/></g>`);
  });
  return { height, body: parts.join('') };
}

function stackedBar(spec, width, uid) {
  const rows = spec.rows;
  const labelW = labelColumn(rows, width);
  const x0 = labelW + 8;
  const x1 = width - 8;
  const totals = rows.map((r) => (r.segments || []).reduce((s, seg) => s + Math.max(0, number(seg.value)), 0));
  const max = Math.max(1, ...totals);
  const top = 4;
  const bottom = top + rows.length * ROW;
  const tones = new Map((spec.series || []).map((s) => [s.id, s.tone]));
  let hatch = false;
  const parts = [`<line class="chart-baseline" x1="${f(x0)}" x2="${f(x0)}" y1="${top}" y2="${f(bottom)}"/>`];
  rows.forEach((row, i) => {
    const y0 = top + i * ROW;
    const by = y0 + (ROW - BAR) / 2;
    const segs = (row.segments || []).filter((s) => number(s.value) > 0);
    let cursor = x0;
    const marks = segs.map((seg, k) => {
      const w = (number(seg.value) / max) * (x1 - x0);
      const last = k === segs.length - 1;
      const drawn = Math.max(0.5, last ? w : w - GAP);
      const tone = tones.get(seg.series) || '1';
      const anchor = last ? ' chart-anchor' : '';
      let mark;
      if (tone === 'unanswered') {
        const inset = 0.5;
        mark = last
          ? `<path class="chart-seg chart-seg-unanswered${anchor}" d="${barPath(cursor + inset, by + inset, Math.max(0.5, drawn - 2 * inset), BAR - 2 * inset)}"/>`
          : `<rect class="chart-seg chart-seg-unanswered${anchor}" x="${f(cursor + inset)}" y="${f(by + inset)}" width="${f(Math.max(0.5, drawn - 2 * inset))}" height="${BAR - 2 * inset}"/>`;
      } else {
        const d = last ? barPath(cursor, by, drawn, BAR) : null;
        mark = d ? `<path class="chart-seg chart-tone-${tone}${anchor}" d="${d}"/>` : `<rect class="chart-seg chart-tone-${tone}" x="${f(cursor)}" y="${f(by)}" width="${f(drawn)}" height="${BAR}"/>`;
        if (tone === 'wrong') {
          hatch = true;
          mark += d ? `<path class="chart-hatch" d="${d}" fill="url(#${uid}-hatch)"/>` : `<rect class="chart-hatch" x="${f(cursor)}" y="${f(by)}" width="${f(drawn)}" height="${BAR}" fill="url(#${uid}-hatch)"/>`;
        }
      }
      cursor += w;
      return mark;
    }).join('');
    parts.push(`<g class="chart-row" data-index="${i}">${hit(0, y0, width, ROW)}${label(0, y0 + ROW / 2 + 5, fitText(row.label, 14, labelW - 8))}${marks}</g>`);
  });
  const defs = hatch ? `<defs><pattern id="${uid}-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="chart-hatch-line" x1="0" y1="0" x2="0" y2="6"/></pattern></defs>` : '';
  return { height: bottom + 4, body: defs + parts.join('') };
}

function columns(spec, width) {
  const rows = spec.rows;
  const x0 = 36;
  const x1 = width - 4;
  const top = rows.some((r) => r.direct) ? 26 : 8; // headroom for a direct count above the tallest column
  const bottom = top + COLUMN_PLOT;
  const max = niceMax(Math.max(0, ...rows.map((r) => number(r.value))));
  const slot = (x1 - x0) / Math.max(1, rows.length);
  const colW = Math.min(BAR, Math.max(1, slot - GAP));
  const y = (v) => bottom - (Math.max(0, number(v)) / max) * COLUMN_PLOT;
  const parts = [];
  for (const t of [0, max / 2, max]) {
    const cls = t === 0 ? 'chart-baseline' : 'chart-grid';
    parts.push(`<line class="${cls}" x1="${f(x0)}" x2="${f(x1)}" y1="${f(y(t))}" y2="${f(y(t))}"/>`);
    if (Number.isInteger(t)) parts.push(label(x0 - 6, y(t) + 4, t, 'chart-axis', 'end'));
  }
  const widest = Math.max(1, ...rows.map((r) => textWidth(r.label, 12)));
  const every = Math.max(1, Math.ceil((widest + 6) / slot));
  rows.forEach((row, i) => {
    const sx = x0 + i * slot;
    const cx = sx + (slot - colW) / 2;
    const h = bottom - y(row.value);
    const mark = h > 0 ? `<path class="chart-col chart-tone-1 chart-anchor" d="${columnPath(cx, bottom - h, colW, h)}"/>` : '';
    const tick = i % every === 0 ? label(sx + slot / 2, bottom + 17, row.label, 'chart-axis', 'middle') : '';
    // ADR-236: a row marked `direct` carries its count above its column (at most one per chart).
    const value = row.direct ? label(sx + slot / 2, bottom - h - 6, number(row.value), 'chart-value', 'middle') : '';
    parts.push(`<g class="chart-row" data-index="${i}">${hit(sx, top, slot, COLUMN_PLOT)}${mark}${value}${tick}</g>`);
  });
  return { height: bottom + 26, body: parts.join('') };
}

function funnel(spec, width) {
  const rows = spec.rows;
  const labelW = labelColumn(rows, width);
  const valueW = 88;
  const x0 = labelW + 8;
  const x1 = width - valueW;
  const max = Math.max(1, number(rows[0]?.value), ...rows.map((r) => number(r.value)));
  const top = 4;
  const bottom = top + rows.length * ROW;
  const direct = rows.length <= 4;
  const parts = [`<line class="chart-baseline" x1="${f(x0)}" x2="${f(x0)}" y1="${top}" y2="${f(bottom)}"/>`];
  rows.forEach((row, i) => {
    const y0 = top + i * ROW;
    const by = y0 + (ROW - BAR) / 2;
    const w = (Math.max(0, number(row.value)) / max) * (x1 - x0);
    const mark = w > 0 ? `<path class="chart-bar chart-tone-1 chart-anchor" d="${barPath(x0, by, w, BAR)}"/>` : '';
    const text = direct ? label(x0 + w + 8, y0 + ROW / 2 + 5, row.share ? `${row.value} · ${row.share}` : row.value, 'chart-value') : '';
    parts.push(`<g class="chart-row" data-index="${i}">${hit(0, y0, width, ROW)}${label(0, y0 + ROW / 2 + 5, fitText(row.label, 14, labelW - 8))}${mark}${text}</g>`);
  });
  return { height: bottom + 4, body: parts.join('') };
}

const FORMS = { dotRange, stackedBar, columns, funnel };

export function chartHasData(spec) {
  return Boolean(spec && spec.enoughData === true && Array.isArray(spec.rows) && spec.rows.length > 0 && FORMS[spec.form]);
}

// SVG for one spec at one width. role="img" with the finding as its name.
export function renderChartSvg(spec, { width = DEFAULT_CHART_WIDTH, uid = 'chart' } = {}) {
  if (!chartHasData(spec)) return '';
  const w = Math.max(CHART_MIN_WIDTH, Math.floor(number(width) || DEFAULT_CHART_WIDTH));
  const id = safeUid(uid);
  const { height, body } = FORMS[spec.form](spec, w, id);
  return `<svg class="chart-svg" viewBox="0 0 ${w} ${f(height)}" width="${w}" height="${f(height)}" role="img" aria-label="${esc(spec.finding || spec.title)}" focusable="false">${body}</svg>`;
}

// The same rows as a table, for "Show numbers".
export function renderChartTable(spec) {
  const table = spec?.table;
  if (!table || !Array.isArray(table.columns) || !Array.isArray(table.rows)) return '';
  const head = table.columns.map((c) => `<th scope="col"${c.numeric ? ' class="numeric"' : ''}>${esc(c.label)}</th>`).join('');
  const body = table.rows.map((cells) => '<tr>' + cells.map((cell, i) => (i === 0
    ? `<th scope="row">${esc(cell)}</th>`
    : `<td${table.columns[i]?.numeric ? ' class="numeric"' : ''}>${esc(cell)}</td>`)).join('') + '</tr>').join('');
  return `<table class="chart-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function legend(spec) {
  const series = Array.isArray(spec.series) ? spec.series : [];
  if (series.length < 2) return '';
  return '<ul class="chart-legend">' + series.map((s) => `<li><span class="chart-swatch chart-swatch-${esc(s.tone)}" aria-hidden="true"></span>${esc(s.label)}</li>`).join('') + '</ul>';
}

// The whole chart: caption with title and finding, legend, plot (one tab stop), live readout and
// the numbers in a disclosure. Below the metric's minimum it returns the metric's own message.
// `numbers: false` leaves out "Show numbers" where the page already shows the same numbers in a
// visible table next to the chart (the exam result's section table, ADR-236).
export function chartFigure(spec, { uid = spec?.id, width = DEFAULT_CHART_WIDTH, open = false, numbers = true } = {}) {
  if (!spec || !FORMS[spec.form]) return '';
  const id = safeUid(uid);
  if (!chartHasData(spec)) {
    return spec.notEnough ? `<div class="chart-empty" data-chart="${esc(spec.id)}"><p>${esc(spec.notEnough)}</p></div>` : '';
  }
  const data = esc(JSON.stringify(spec));
  return `<figure class="chart chart-${esc(spec.form)}" data-chart="${esc(spec.id)}" data-chart-uid="${id}" data-chart-spec="${data}">`
    + `<figcaption><span class="chart-title">${esc(spec.title)}</span><span class="chart-finding" id="${id}-finding">${esc(spec.finding)}</span></figcaption>`
    + legend(spec)
    + `<div class="chart-plot" tabindex="0" role="group" aria-roledescription="chart" aria-label="${esc(spec.title)}" aria-describedby="${id}-finding ${id}-help">`
    + renderChartSvg(spec, { width, uid: id })
    + '<div class="chart-tooltip" aria-hidden="true" hidden></div></div>'
    + `<p class="mlos-sr-only" id="${id}-help">Use the arrow keys to read each value.</p>`
    + '<p class="mlos-sr-only chart-readout" aria-live="polite"></p>'
    + (numbers ? `<details class="chart-numbers"${open ? ' open' : ''}><summary>Show numbers</summary>${renderChartTable(spec)}</details>` : '')
    + '</figure>';
}
