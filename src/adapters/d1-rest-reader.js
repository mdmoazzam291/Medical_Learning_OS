// A small stand-in for the hosted database client's read chain (the query builder study-api
// passes to its shared modules), over D1 (ADR-172), so learner-navigation.js and attempt-review.js
// run unchanged on the Worker.
// Supports from(table).select(columns).eq(col, value)….order(col, {ascending})….range(a, b)
// and .maybeSingle(); resolves to { data, error } with rows in PostgREST form (timestamps as
// Postgres prints them, jsonb parsed, booleans as booleans). A uuid column compared with a value
// that is not a uuid gives an error, as PostgREST does.
import { restRow } from './d1-owner.js';

const UUID = /^[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12}$/;
const NAME = /^[a-z_][a-z0-9_]*$/;

// tables: { name: { uuid: [...], ts: [...], json: [...], bool: [...] } }
export function d1RestReader(db, tables) {
  return {
    from(table) {
      const spec = tables[table];
      if (!spec) throw new Error(`table_not_allowed:${table}`);
      const q = { columns: '*', filters: [], orders: [], range: null, single: false };
      const builder = {
        select(columns) { q.columns = columns; return builder; },
        eq(column, value) { q.filters.push([column, value]); return builder; },
        order(column, { ascending = true } = {}) { q.orders.push([column, ascending]); return builder; },
        range(from, to) { q.range = [from, to]; return builder; },
        maybeSingle() { q.single = true; return builder; },
        then(resolve, reject) { return run().then(resolve, reject); },
      };
      async function run() {
        const cols = q.columns.split(',').map((c) => c.trim());
        if (![...cols, ...q.filters.map((f) => f[0]), ...q.orders.map((o) => o[0])].every((c) => NAME.test(c))) return { data: null, error: { code: 'invalid_column' } };
        const params = [];
        for (const [column, value] of q.filters) {
          if ((spec.uuid ?? []).includes(column) && !UUID.test(String(value))) return { data: null, error: { code: '22P02' } };
          params.push((spec.uuid ?? []).includes(column) ? String(value).replace(/-/g, '').toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') : value);
        }
        let sql = `SELECT ${cols.join(', ')} FROM ${table}`;
        if (q.filters.length) sql += ` WHERE ${q.filters.map(([c]) => `${c} = ?`).join(' AND ')}`;
        if (q.orders.length) sql += ` ORDER BY ${q.orders.map(([c, asc]) => `${c} ${asc ? 'ASC' : 'DESC'}`).join(', ')}`;
        if (q.range) { sql += ' LIMIT ? OFFSET ?'; params.push(q.range[1] - q.range[0] + 1, q.range[0]); }
        let results;
        try { ({ results } = await db.prepare(sql).bind(...params).all()); } catch { return { data: null, error: { code: 'read_failed' } }; }
        const data = results.map((r) => restRow(r, { ts: (spec.ts ?? []).filter((c) => c in r), json: (spec.json ?? []).filter((c) => c in r), bool: (spec.bool ?? []).filter((c) => c in r) }));
        if (q.single) return data.length > 1 ? { data: null, error: { code: 'PGRST116' } } : { data: data[0] ?? null, error: null };
        return { data, error: null };
      }
      return builder;
    },
  };
}
