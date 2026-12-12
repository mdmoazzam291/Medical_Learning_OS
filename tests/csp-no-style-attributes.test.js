import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

// The site CSP is style-src 'self': a style attribute in markup is refused, so widths and
// colours come from classes (ADR-214). This guards the learner pages' HTML and the markup
// their scripts build.
test('learner HTML and the markup built by web scripts carry no style attributes', async () => {
  const directory = new URL('../web/', import.meta.url);
  const files = (await readdir(directory)).filter(name => /\.(html|js)$/.test(name));
  const offenders = [];
  for (const name of files) {
    const text = await readFile(new URL(name, directory), 'utf8');
    if (/\sstyle=\\?["']/.test(text)) offenders.push(name);
  }
  assert.deepEqual(offenders, []);
});

test('Study and the phone resume bar size their progress fill with width classes', async () => {
  const css = await readFile(new URL('../web/ui-foundation.css', import.meta.url), 'utf8');
  for (let width = 0; width <= 100; width += 5) assert.ok(css.includes('.progress-width-' + width + '{width:' + width + '%}'), String(width));
  assert.match(await readFile(new URL('../web/medical.js', import.meta.url), 'utf8'), /study-progress-fill progress-width-/);
  assert.match(await readFile(new URL('../web/phone-navigation.js', import.meta.url), 'utf8'), /mlos-resume-progress progress-width-/);
});
