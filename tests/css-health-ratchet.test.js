// ADR-225: code-health signals in the site's stylesheets may shrink but not grow (no big refactor now).
// New code uses the named layers (--z-header, --z-toast, --z-sheet, --z-dialog) and the colour tokens.
// When you remove some of these, lower the ceiling to the new count so it cannot creep back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

const CEILING = {
  zIndexLiterals: 22, // distinct number values of z-index (var(--z-…) does not count)
  important: 48, // "!important" declarations
  hexOutsideTokens: 106 // ADR-229 lowered from 109; hex colours in declarations other than custom properties (--name:…)
};

async function cssHealth() {
  const directory = new URL('../web/', import.meta.url);
  const files = (await readdir(directory)).filter(name => name.endsWith('.css'));
  const zIndex = new Set();
  let important = 0;
  let hexOutsideTokens = 0;
  for (const name of files) {
    const css = (await readFile(new URL(name, directory), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of css.matchAll(/z-index:\s*([^;}!]+)/g)) {
      const value = match[1].trim();
      if (!value.startsWith('var(')) zIndex.add(value);
    }
    important += (css.match(/!important/g) || []).length;
    for (const declaration of css.split(/[;{}]/)) {
      if (!/^\s*--[\w-]+\s*:/.test(declaration)) hexOutsideTokens += (declaration.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length;
    }
  }
  return { zIndexLiterals: zIndex.size, important, hexOutsideTokens };
}

test('z-index values, !important and hard-coded hex colours do not grow', async () => {
  const health = await cssHealth();
  for (const [key, ceiling] of Object.entries(CEILING)) {
    assert.ok(health[key] <= ceiling, key + ' is ' + health[key] + ' (ceiling ' + ceiling + '): use the tokens in web/ui-foundation.css instead');
  }
});

test('the named z-index layers exist', async () => {
  const css = await readFile(new URL('../web/ui-foundation.css', import.meta.url), 'utf8');
  for (const layer of ['--z-header', '--z-toast', '--z-sheet', '--z-dialog']) assert.match(css, new RegExp(layer + ':\\d+;'));
});
