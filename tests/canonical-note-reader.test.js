import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCanonicalNote,renderNoteOutline,escapeNoteText} from '../web/canonical-note-reader.js';

test('canonical renderer preserves actual headings and stable duplicate-section anchors',()=>{
  const source='# Source heading\n\n## 01 Core\nParagraph with **key phrase** and *emphasis*.\n\n## 01 Core\n- First fact\n- Second fact';
  const note=renderCanonicalNote(source,{idPrefix:'note@1'});
  assert.deepEqual(note.sections.map(s=>s.id),['note-1-source-heading','note-1-01-core','note-1-01-core-2']);
  assert.match(note.html,/<h3 id="note-1-source-heading"/);
  assert.match(note.html,/<h4 id="note-1-01-core"/);
  assert.match(note.html,/<strong>key phrase<\/strong>/);
  assert.match(note.html,/<em>emphasis<\/em>/);
  assert.match(note.html,/<ul><li>First fact<\/li><li>Second fact<\/li><\/ul>/);
  const outline=renderNoteOutline(note.sections);
  assert.match(outline,/aria-label="Sections in this note"/);
  assert.match(outline,/href="#note-1-01-core-2"/);
  assert.match(outline,/data-section-title="note-1-01-core"/);
});
test('canonical formatter never treats source HTML, attribute injection or unsafe links as DOM',()=>{
 const payload='# <img src=x onerror="alert(1)">\n\n## <script>window.stolen=1</script>\n' +
 '<img src=x onerror="window.injected=true"> [unsafe](javascript:alert(1)) ' +
 '[legit](https://example.org/a?x=1&y=2) ' +
 '**<svg onload=alert(1)>**\n\n### Third heading\n\n' + String.fromCharCode(96).repeat(3) + 'html\n<script>attack()</script>\n' + String.fromCharCode(96).repeat(3);
 const r=renderCanonicalNote(payload,{idPrefix:'x" onmouseover="oops'});
 assert.doesNotMatch(r.html,/<script|<img|<svg/i);
 assert.match(r.html,/&lt;script&gt;/);
 assert.match(r.html,/&lt;img src=x onerror=&quot;window.injected=true&quot;&gt;/);
 assert.match(r.html,/href="https:\/\/example.org\/a\?x=1&amp;y=2"/);
 assert.match(r.html,/rel="noopener noreferrer"/);
 assert.doesNotMatch(r.html,/href="javascript:/);
 assert.doesNotMatch(r.html,/<[^>]*id="[^"]*" onmouseover=/);
 assert.match(renderNoteOutline(r.sections),/&lt;script&gt;/);
});
test('content remains explicit and readable without invented facts or metadata',()=>{
 const src='## 11 Revision\nIdentify which deficits are on the same versus opposite side.\n\n1. Recall\n2. Compare\n\n> Attribution pending';
 const r=renderCanonicalNote(src);
 assert.equal(r.sections.length,1);
 assert.match(r.html,/Identify which deficits are on the same versus opposite side/);
 assert.match(r.html,/<ol><li>Recall<\/li><li>Compare<\/li><\/ol>/);
 assert.match(r.html,/<blockquote><p>Attribution pending<\/p><\/blockquote>/);
 assert.doesNotMatch(r.html,/NEET-PG|100%|mastery|high yield/i);
 assert.equal(escapeNoteText('<p>"'), '&lt;p&gt;&quot;');
 assert.equal(renderNoteOutline([]),'');
});

test('library note summary card links to NeuralVault and never renders the note body', async () => {
  const { noteSummaryCard } = await import('../web/canonical-note-reader.js');
  const html = noteSummaryCard({ noteVersionId: 'n1@1', title: 'Shock <b>', bodyMarkdown: '## Definition\nSecret body text\n## Causes\nMore body' }, { href: '/web/vault.html?concept=c1' });
  assert.match(html, /Read in NeuralVault/);
  assert.match(html, /href="\/web\/vault\.html\?concept=c1"/);
  assert.match(html, /<li>Definition<\/li><li>Causes<\/li>/);
  assert.doesNotMatch(html, /Secret body text|More body/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /data-note-card="n1@1"/);
});

test('library reading views use summary cards; compare and skills keep the full note', async () => {
  const { readFile } = await import('node:fs/promises');
  const lib = await readFile(new URL('../web/library.js', import.meta.url), 'utf8');
  const ws = await readFile(new URL('../web/library-workspace-view.js', import.meta.url), 'utf8');
  assert.match(lib, /noteSummaryCard\(n,/);
  assert.doesNotMatch(lib, /renderCanonicalNote/);
  assert.match(ws, /const note = n => noteSummaryCard/);
  assert.equal((ws.match(/map\(noteFull\)/g) || []).length, 2);
});
test('the "On this page" outline appears only when a note has three or more headings (visual brief 0b)',()=>{
 const two=renderCanonicalNote('# One\n\ntext\n\n## Two\n\ntext',{idPrefix:'a'});
 assert.equal(renderNoteOutline(two.sections),'');
 const three=renderCanonicalNote('# One\n\ntext\n\n## Two\n\ntext\n\n## Three\n\ntext',{idPrefix:'b'});
 assert.match(renderNoteOutline(three.sections),/One[\s\S]*Two[\s\S]*Three/);
});

test('ADR-230: a note that starts at ## still opens at h3, so headings never skip a level',()=>{
  const note=renderCanonicalNote('```\n# not a heading\n```\n## Core\n### Detail\nText',{idPrefix:'n'});
  assert.match(note.html,/<h3 id="n-core"/);
  assert.match(note.html,/<h4 id="n-detail"/);
  assert.doesNotMatch(note.html,/<h[1-6][^>]*>not a heading/);
  assert.deepEqual(note.sections.map(s=>s.level),[2,3]);
});
