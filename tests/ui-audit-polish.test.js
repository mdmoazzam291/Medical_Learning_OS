// UI audit polish (15 Dec 2026), items 5–8 and 10–14: corner scale per palette, shared page width,
// named stacking layers, heading tokens, text wrapping, selection and hover, increased contrast,
// and print. #13 (larger fields on desktop) is not taken: ADR-234 fixes fields at 16px with 8px corners. Sage keeps its exact earlier corner values; layer numbers are unchanged.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (name) => readFileSync(new URL('../web/' + name, import.meta.url), 'utf8');
const nav = read('navigation.css');
const ui = read('ui-foundation.css');
const styles = read('styles.css');

const block = (css, selector) => { const at = css.indexOf(selector + ' {'); assert.ok(at > -1, selector); return css.slice(at, css.indexOf('}', at)); };

test('#5 each palette sets a corner scale; Sage keeps 8/10/12px and Lavender is softer', () => {
  assert.match(block(nav, ':root,:root[data-palette="sage_precision"]'), /--radius-sm:8px;--radius-md:10px;--radius-lg:12px;/);
  assert.match(block(nav, ':root[data-palette="lavender_precision"]'), /--radius-sm:10px;--radius-md:12px;--radius-lg:16px;/);
  assert.match(ui, /--radius-sm:8px;--radius-md:10px;--radius-lg:12px;/, 'fallback for pages without navigation.css');
  // ADR-234 keeps one field style with 8px corners in every palette; everything else uses the tokens.
  const field = ui.slice(ui.indexOf('/* ADR-234 (visual brief 8)'));
  const fieldRule = field.slice(0, field.indexOf('}') + 1);
  assert.match(fieldRule, /border-radius:8px/, 'ADR-234 field corners stay 8px');
  assert.doesNotMatch(styles, /border-radius:(8|10|12)px[;}]/, 'styles.css uses the corner tokens');
  assert.doesNotMatch(ui.replace(fieldRule, ''), /border-radius:(8|10|12)px[;}]/, 'ui-foundation.css uses the corner tokens outside the field rule');
  assert.match(styles, /\.panel\{[^}]*border-radius:var\(--radius-lg\)/);
});

test('#6 Study start shares the 1,440px page width with Home, Vault and Exam; policies use the reading width', () => {
  assert.match(ui, /\.mlos-app main\.vault-page,\.mlos-app main\.exam-page,\.mlos-app main\.study-entry-page\{max-width:var\(--container\)\}/);
  assert.match(ui, /--container-reading:860px;/);
  assert.match(read('public-policies.css'), /\.policy-main\{max-width:var\(--container-reading,860px\)/);
});

test('#7 global layers use named tokens with the same numbers as before', () => {
  for (const [token, value] of [['--z-skip', 10], ['--z-sticky', 20], ['--z-drawer', 25], ['--z-header', 30], ['--z-toast', 35], ['--z-menu', 40], ['--z-sheet', 45], ['--z-overlay', 55], ['--z-dialog', 60]]) {
    assert.match(ui, new RegExp(token + ':' + value + ';'), token);
  }
  assert.doesNotMatch(nav, /z-index:(2[4-9]|3[0-9]|4[0-9]|60)[;}]/, 'navigation.css has no raw global layers');
  assert.match(nav, /\.mlos-panel\{[^}]*z-index:var\(--z-drawer\)/);
  assert.match(nav, /\.mlos-tabbar\{[^}]*z-index:var\(--z-menu\)/);
});

test('#8 component headings read the h3/h4 tokens (same sizes as before)', () => {
  assert.match(ui, /--text-h3:1\.125rem;\s*--text-h4:1rem;/);
  assert.match(styles, /\.section-heading h2\{[^}]*font-size:var\(--text-h3\)/);
});

test('#10–#14 wrapping, selection, hover, increased contrast, field size and print', () => {
  assert.match(ui, /h1,h2,h3\{text-wrap:balance\}/);
  assert.match(ui, /p,li,\.explanation\{text-wrap:pretty\}/);
  assert.match(ui, /::selection\{background:var\(--soft\);color:var\(--ink\)\}/);
  assert.match(styles, /@media \(hover:hover\)\{button:hover:not\(:disabled\)\{filter:brightness\(\.95\)\}\}/);
  assert.doesNotMatch(styles.replace(/@media \(hover:hover\)\{[^}]*\}\}/, ''), /button:hover:not\(:disabled\)\{filter/);
  const contrast = ui.slice(ui.indexOf('@media (prefers-contrast:more)'));
  assert.match(contrast, /:root\[data-palette\]\[data-appearance\]\{\s*--muted:var\(--ink\);\s*--line:color-mix/);
  assert.match(ui, /input,select,textarea,input\[type=search\]\{font-size:16px!important\}/, '#13 not taken: ADR-234 keeps fields at 16px');
  const print = ui.slice(ui.lastIndexOf('@media print{'));
  assert.match(print, /\.mlos-header,\.mlos-panel,\.mlos-tabbar/);
  assert.match(print, /break-inside:avoid/);
  assert.doesNotMatch(print, /!important/);
});
