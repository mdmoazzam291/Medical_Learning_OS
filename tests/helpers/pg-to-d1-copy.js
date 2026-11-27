// Copies rows from Postgres (PGlite) into a D1 test database in D1's storage form: jsonb as
// Postgres's canonical jsonb text, booleans as 0/1, timestamps as ISO with milliseconds and Z,
// uuids as lowercase text. Used by parity checks to start both sides from the same state.
const TS = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;
function selectExpr(column, type) {
  const c = `"${column}"`;
  if (type === 'jsonb' || type === 'json') return `${c}::text`;
  if (type === 'ARRAY') return `case when ${c} is null then null else to_jsonb(${c})::text end`; // D1 keeps arrays as JSON text
  if (type === 'boolean') return `case when ${c} is null then null when ${c} then 1 else 0 end`;
  if (type === 'timestamp with time zone') return `to_char(${c} at time zone 'UTC', ${TS})`;
  if (type === 'uuid') return `${c}::text`;
  if (type === 'bigint' || type === 'integer' || type === 'smallint') return `${c}::integer`;
  if (type === 'numeric' || type === 'double precision' || type === 'real') return `${c}::float8`;
  return c;
}
export async function copyTable(pg, d1, table, { where = '', params = [] } = {}) {
  const cols = (await pg.query("select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER' order by ordinal_position", [table])).rows;
  const d1Cols = new Set(d1.raw.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((r) => r.name));
  const usable = cols.filter((c) => d1Cols.has(c.column_name));
  if (!usable.length) throw new Error(`copyTable: no shared columns for ${table}`);
  const data = (await pg.query(`select ${usable.map((c) => `${selectExpr(c.column_name, c.data_type)} as "${c.column_name}"`).join(', ')} from public.${table} ${where}`, params)).rows;
  const insert = d1.raw.prepare(`INSERT INTO ${table} (${usable.map((c) => c.column_name).join(', ')}) VALUES (${usable.map(() => '?').join(', ')})`);
  for (const row of data) insert.run(...usable.map((c) => row[c.column_name]));
  return data.length;
}
