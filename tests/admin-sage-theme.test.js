import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8');
const view=read('owner-console.js'),css=read('owner-console.css');
test('Admin watermark theme samples use no upload data or new form controls',()=>{
 const preview=view.match(/<details class="qb-sage-themes">[\s\S]*?<\/details>/)?.[0];
 assert.ok(preview);
 assert.doesNotMatch(preview,/<input|<button|<script|\$\{|\son\w+=|<img/i);
 assert.match(preview,/Light/);assert.match(preview,/Dark/);
 assert.equal(view.split('class="qb-sage-themes"').length,2);
});
test('Theme badges use root appearance and samples use existing precomposited assets',()=>{
 for(const [theme,asset] of [['light','Sage-Illustration-12pct.png'],['dark','Mist-Illustration-6pct.png']]){
  assert.ok(css.includes('html[data-appearance="'+theme+'"] .qb-sage-'+theme));
  assert.ok(css.includes('/web/brand/'+asset));
  assert.ok(existsSync(new URL('../web/brand/'+asset,import.meta.url)));
 }
 assert.match(css,/@media\s*\(forced-colors:active\)[^{]*\{\s*\.qb-sage-themes/);
});
