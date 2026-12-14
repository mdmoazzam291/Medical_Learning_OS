// ADR-245: the Admin screens before the console opens use the same sentence-case labels as the
// rest of Admin (ADR-238), not letter-spaced capitals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('Admin sign-in and two-factor eyebrows are sentence case', () => {
  const labels = [];
  for (const file of ['web/admin.js', 'web/admin-mfa-view.js']) {
    for (const m of read(file).matchAll(/<span class="eyebrow">([^<]*)<\/span>/g)) labels.push(m[1]);
  }
  assert.deepEqual(labels.sort(), ['Admin', 'Admin', 'Admin security', 'Admin security · step 2 of 2', 'Admin · two-factor sign-in']);
  for (const label of labels) assert.doesNotMatch(label, /[A-Z]{2,}/, label);
});
