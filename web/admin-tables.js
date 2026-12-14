// ADR-238: one table behaviour for Admin. Every table in #admin-app gets sortable column
// headers (buttons with aria-sort), numbers right-aligned in fixed-width digits, and the
// sort kept in the address (?sort=<table>.<column>.<asc|desc>) so a reload or a shared link
// opens the same order. Tables with merged cells, or marked data-admin-sort="off", are left alone.
const app = globalThis.document?.querySelector('#admin-app');
const NUMBER = /^[-+]?\d[\d,]*(\.\d+)?\s*%?$/;
const cellText = cell => (cell?.textContent || '').trim();
const numeric = text => NUMBER.test(text) ? Number(text.replace(/[,%\s]/g, '')) : null;

export function tableKey(table) {
  if (table.id) return table.id;
  const host = table.closest('[id]');
  const peers = host ? [...host.querySelectorAll('table')] : [table];
  return (host?.id || 'table') + '-' + peers.indexOf(table);
}
export function readSort(search = globalThis.location?.search || '') {
  const value = new URLSearchParams(search).get('sort') || '';
  const match = /^([\w-]{1,80})\.(\d{1,2})\.(asc|desc)$/.exec(value);
  return match ? { key: match[1], column: Number(match[2]), direction: match[3] } : null;
}
function writeSort(state) {
  const url = new URL(location.href);
  if (state) url.searchParams.set('sort', state.key + '.' + state.column + '.' + state.direction);
  else url.searchParams.delete('sort');
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
}
export function compareRows(column, direction, isNumeric) {
  const sign = direction === 'asc' ? 1 : -1;
  return (a, b) => {
    const x = cellText(a.cells[column]), y = cellText(b.cells[column]);
    if (isNumeric) {
      const p = numeric(x), q = numeric(y);
      if (p === null || q === null) return p === null && q === null ? 0 : p === null ? 1 : -1;
      return (p - q) * sign;
    }
    return x.localeCompare(y, undefined, { numeric: true, sensitivity: 'base' }) * sign;
  };
}
function sortTable(table, column, direction) {
  const body = table.tBodies[0];
  if (!body) return;
  const head = table.tHead.rows[0].cells[column];
  const rows = [...body.rows];
  rows.sort(compareRows(column, direction, head.hasAttribute('data-numeric')));
  body.append(...rows);
  for (const th of table.tHead.rows[0].cells) th.setAttribute('aria-sort', th === head ? (direction === 'asc' ? 'ascending' : 'descending') : 'none');
}
export function enhanceTable(table) {
  if (table.dataset.adminTable || table.dataset.adminSort === 'off' || !table.tHead?.rows[0] || !table.tBodies[0]) return false;
  const body = table.tBodies[0];
  if (body.querySelector('[rowspan],[colspan]') || table.tHead.rows.length !== 1) return false;
  table.dataset.adminTable = 'ready';
  const headers = [...table.tHead.rows[0].cells];
  headers.forEach((th, column) => {
    const values = [...body.rows].map(row => cellText(row.cells[column])).filter(Boolean);
    if (values.length && values.every(text => numeric(text) !== null)) {
      th.setAttribute('data-numeric', '');
      for (const row of body.rows) row.cells[column]?.setAttribute('data-numeric', '');
    }
    if (!cellText(th) || body.rows.length < 2) return;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'admin-sort';
    button.append(...th.childNodes);
    th.append(button); th.setAttribute('aria-sort', 'none');
    button.addEventListener('click', () => {
      const direction = th.getAttribute('aria-sort') === 'ascending' ? 'desc' : 'asc';
      sortTable(table, column, direction);
      writeSort({ key: tableKey(table), column, direction });
    });
  });
  const wanted = readSort();
  if (wanted && wanted.key === tableKey(table) && headers[wanted.column]?.querySelector('.admin-sort')) sortTable(table, wanted.column, wanted.direction);
  return true;
}
function enhanceAll() { for (const table of app?.querySelectorAll('table') || []) enhanceTable(table); }
if (app) {
  new MutationObserver(() => queueMicrotask(enhanceAll)).observe(app, { childList: true, subtree: true });
  enhanceAll();
}
