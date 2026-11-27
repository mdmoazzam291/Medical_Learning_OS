// Postgres numeric and double rules needed to reproduce report output exactly.
import { PgNumber } from './pg-jsonb.js';

// Weight and first base-10000 digit of a non-negative integer, as numeric.c stores it.
function nbase(n) {
  if (n === 0n) return { weight: 0, first: 0n };
  let weight = 0; let x = n;
  while (x >= 10000n) { x /= 10000n; weight += 1; }
  return { weight, first: x };
}

// a::numeric / b for non-negative integers (select_div_scale; round half away from zero).
// Checked against production Postgres on 11 cases (2026-11-27).
export function pgNumericDiv(a, b) {
  const A = BigInt(a); const B = BigInt(b);
  if (A < 0n || B <= 0n) throw new RangeError('pgNumericDiv: non-negative integers, b > 0');
  const x = nbase(A); const y = nbase(B);
  let qweight = x.weight - y.weight;
  if (x.first <= y.first) qweight -= 1;
  const scale = Math.min(Math.max(16 - qweight * 4, 0), 1000);
  const p = 10n ** BigInt(scale);
  const scaled = (A * p * 10n) / B; // one extra digit for rounding
  const rounded = (scaled + 5n) / 10n;
  const int = rounded / p; const frac = rounded % p;
  return new PgNumber(scale === 0 ? `${int}` : `${int}.${frac.toString().padStart(scale, '0')}`);
}

// round(double precision) is rint(): halves go to the even neighbour.
export function pgRoundDouble(v) {
  const f = Math.floor(v); const d = v - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

// percentile_cont(0.5) within group (order by v)
export function pgMedian(values) {
  const s = [...values].sort((p, q) => p - q);
  if (!s.length) return null;
  const pos = 0.5 * (s.length - 1); const lo = Math.floor(pos); const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
