// Reproduces Postgres `jsonb::text`, so review fingerprints computed after the
// move equal the ones Postgres stored (sha256 of convert_to(v::text,'UTF8')).
// jsonb rules: object keys de-duplicated (last wins) and sorted by byte length,
// then bytewise; ", " and ": " separators; strings escaped as escape_json does
// (\" \\ \b \f \n \r \t, other control chars as \u00xx, everything else raw).
// Numbers keep their stored text: parsePgJson keeps numeric literals as PgNumber,
// so a value copied from Postgres as 1.50 still prints 1.50.

export class PgNumber {
  constructor(text) {
    if (!/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(text)) throw new TypeError('invalid_number');
    this.text = text;
  }
}

const enc = new TextEncoder();

function compareKeys(a, b) {
  const ab = enc.encode(a); const bb = enc.encode(b);
  if (ab.length !== bb.length) return ab.length - bb.length;
  for (let i = 0; i < ab.length; i += 1) if (ab[i] !== bb[i]) return ab[i] - bb[i];
  return 0;
}

function quote(s) {
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (c === 8) out += '\\b';
    else if (c === 12) out += '\\f';
    else if (c === 10) out += '\\n';
    else if (c === 13) out += '\\r';
    else if (c === 9) out += '\\t';
    else if (c < 0x20) out += `\\u${c.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return `${out}"`;
}

export function pgJsonbText(value) {
  if (value === null || value === undefined) return 'null';
  if (value instanceof PgNumber) return value.text;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('invalid_number');
    if (!Number.isInteger(value)) throw new TypeError('fractional_js_number_use_PgNumber');
    return String(value);
  }
  if (typeof value === 'string') return quote(value);
  if (Array.isArray(value)) return `[${value.map(pgJsonbText).join(', ')}]`;
  if (typeof value === 'object') {
    const keys = [...new Set(Object.keys(value).filter((k) => value[k] !== undefined))].sort(compareKeys);
    return `{${keys.map((k) => `${quote(k)}: ${pgJsonbText(value[k])}`).join(', ')}}`;
  }
  throw new TypeError('unsupported_json_value');
}

// Strict JSON parser that keeps numeric literals as written: safe integers become
// numbers, anything else (1.50, 1e3, huge integers) a PgNumber. Same grammar as JSON.parse.
export function parsePgJson(text) {
  const s = String(text);
  let i = 0;
  const fail = () => { throw new SyntaxError(`invalid_json_at_${i}`); };
  const ws = () => { while (i < s.length && ' \t\n\r'.includes(s[i])) i += 1; };
  function value() {
    ws();
    const c = s[i];
    if (c === '{') {
      i += 1; const out = {}; ws();
      if (s[i] === '}') { i += 1; return out; }
      for (;;) {
        ws(); if (s[i] !== '"') fail();
        const k = str(); ws(); if (s[i] !== ':') fail(); i += 1;
        out[k] = value(); ws();
        if (s[i] === ',') { i += 1; continue; }
        if (s[i] === '}') { i += 1; return out; }
        fail();
      }
    }
    if (c === '[') {
      i += 1; const out = []; ws();
      if (s[i] === ']') { i += 1; return out; }
      for (;;) {
        out.push(value()); ws();
        if (s[i] === ',') { i += 1; continue; }
        if (s[i] === ']') { i += 1; return out; }
        fail();
      }
    }
    if (c === '"') return str();
    if (s.startsWith('true', i)) { i += 4; return true; }
    if (s.startsWith('false', i)) { i += 5; return false; }
    if (s.startsWith('null', i)) { i += 4; return null; }
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(s.slice(i));
    if (!m) fail();
    i += m[0].length;
    const n = Number(m[0]);
    return !m[2] && !m[3] && Number.isSafeInteger(n) ? n : new PgNumber(m[0]);
  }
  function str() {
    const start = i; i += 1;
    while (i < s.length && s[i] !== '"') { if (s[i] === '\\') i += 1; i += 1; }
    if (i >= s.length) fail();
    i += 1;
    return JSON.parse(s.slice(start, i));
  }
  const out = value(); ws();
  if (i !== s.length) fail();
  return out;
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function pgJsonbSha256(value) {
  return sha256Hex(pgJsonbText(value));
}
