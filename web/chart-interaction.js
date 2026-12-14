// ADR-235: one interaction layer for every chart drawn by web/charts.js.
// - Draws each chart at its box's measured width and again on resize (at most once a frame).
// - Each chart is one tab stop (.chart-plot). Arrow keys move between marks, Home and End jump to
//   the ends, Escape closes. The readout (value, then label and n) goes into the tooltip with
//   textContent and into one polite live line. Pointer and tap show the same readout.
// - The tooltip is positioned through the CSSOM (element.style.setProperty), which the page's
//   CSP allows; no style attribute is ever written into markup.
import { renderChartSvg } from './charts.js';

const mounted = new WeakMap();

function replaceSvg(plot, markup) {
  const old = plot.querySelector('svg');
  if (!old || !markup) return;
  const template = document.createElement('template');
  template.innerHTML = markup;
  const next = template.content.firstElementChild;
  if (next) old.replaceWith(next);
}

function place(state, x, y) {
  const { plot, tip } = state;
  const box = plot.getBoundingClientRect();
  const tw = tip.offsetWidth;
  const th = tip.offsetHeight;
  const left = Math.max(0, Math.min(x - tw / 2, box.width - tw));
  const top = y - th - 10 >= 0 ? y - th - 10 : y + 14;
  tip.style.setProperty('left', Math.round(left) + 'px');
  tip.style.setProperty('top', Math.round(top) + 'px');
}

function activate(state, index, { announce = false, point = null } = {}) {
  const rows = state.spec.rows;
  if (!rows.length) return;
  const i = Math.max(0, Math.min(rows.length - 1, index));
  state.index = i;
  for (const g of state.plot.querySelectorAll('.chart-row')) g.classList.toggle('is-active', Number(g.dataset.index) === i);
  const text = String(rows[i].readout || '');
  state.tip.textContent = text;
  state.tip.hidden = false;
  if (announce) state.readout.textContent = text;
  const box = state.plot.getBoundingClientRect();
  if (point) { place(state, point.x - box.left, point.y - box.top); return; }
  const anchor = state.plot.querySelector(`.chart-row[data-index="${i}"] .chart-anchor`) || state.plot.querySelector(`.chart-row[data-index="${i}"] .chart-hit`);
  const r = anchor?.getBoundingClientRect();
  if (r) place(state, r.left + r.width / 2 - box.left, r.top - box.top);
}

function clear(state) {
  state.index = -1;
  state.tip.hidden = true;
  for (const g of state.plot.querySelectorAll('.chart-row.is-active')) g.classList.remove('is-active');
}

function mount(figure) {
  if (mounted.has(figure)) return;
  let spec;
  try { spec = JSON.parse(figure.dataset.chartSpec || ''); } catch { return; }
  const plot = figure.querySelector('.chart-plot');
  const tip = figure.querySelector('.chart-tooltip');
  const readout = figure.querySelector('.chart-readout');
  if (!plot || !tip || !readout || !Array.isArray(spec?.rows)) return;
  const state = { spec, plot, tip, readout, index: -1, width: 0, frame: 0 };
  mounted.set(figure, state);

  const draw = () => {
    state.frame = 0;
    const width = Math.floor(plot.clientWidth);
    if (!width || width === state.width) return;
    state.width = width;
    replaceSvg(plot, renderChartSvg(spec, { width, uid: figure.dataset.chartUid }));
    if (state.index >= 0) activate(state, state.index);
  };
  draw();
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => {
      if (!plot.isConnected) { observer.disconnect(); return; }
      if (!state.frame) state.frame = requestAnimationFrame(draw);
    });
    observer.observe(plot);
  }

  plot.addEventListener('keydown', (event) => {
    const last = spec.rows.length - 1;
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (event.key in keys) activate(state, state.index < 0 ? (keys[event.key] > 0 ? 0 : last) : state.index + keys[event.key], { announce: true });
    else if (event.key === 'Home') activate(state, 0, { announce: true });
    else if (event.key === 'End') activate(state, last, { announce: true });
    else if (event.key === 'Escape' && state.index >= 0) clear(state);
    else return;
    event.preventDefault();
  });
  plot.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    const row = event.target.closest?.('.chart-row');
    if (row) activate(state, Number(row.dataset.index), { point: { x: event.clientX, y: event.clientY } });
  });
  plot.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch' && document.activeElement !== plot) clear(state); });
  plot.addEventListener('click', (event) => {
    const row = event.target.closest?.('.chart-row');
    if (row) activate(state, Number(row.dataset.index), { announce: true, point: { x: event.clientX, y: event.clientY } });
  });
  plot.addEventListener('focusout', () => clear(state));
}

// Mount every chart under root. Safe to call after each render; a chart is mounted once.
export function mountCharts(root = document) {
  for (const figure of root.querySelectorAll?.('figure.chart[data-chart-spec]') || []) mount(figure);
}
