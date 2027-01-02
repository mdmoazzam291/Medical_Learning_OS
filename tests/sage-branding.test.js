import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { publicFileSet } from '../scripts/public-surface.js';
import { workspaceMarkup } from '../web/library-workspace-view.js';
const mod=await import('../web/sage-branding.js').catch(()=>null);
const body='<p>Fictional content</p><small>Source: fictional author</small>';
const base={versionRef:'fictional@1',role:'prompt',kind:'question',allowed:true,clear:true,alreadyMarked:false,sourceCreditsPreserved:true,current:true,firstParty:true,placement:'internal'};
const view=(approval,opts={})=>{assert.ok(mod,'repository branding renderer missing');return mod.renderSageSurface(body,{versionRef:'fictional@1',role:'prompt',kind:'question',approval,...opts});};
test('explicit exact permission adds only an inert decoration without rewriting content',()=>{
 const result=view(base);assert.match(result,/data-sage-brand="question"/);assert.ok(result.includes(body));assert.doesNotMatch(result,/\bstyle=|<script|onerror/);
});
test('absent, stale, wrong slot, false, inferred or malformed permission fails closed',()=>{
 for(const approval of [undefined,null,{}, {...base,versionRef:'fictional@2'}, {...base,role:'explanation'}, {...base,kind:'notes'}, {...base,allowed:'true'}, {...base,clear:false}, {...base,alreadyMarked:true}, {...base,alreadyMarked:undefined}, {...base,current:false}, {...base,firstParty:false}, {...base,sourceCreditsPreserved:false}]){
  assert.equal(view(approval),body);
 }
 assert.equal(view(base,{visible:false}),body);
});
test('diagnostic never receives internal branding; exact external permission stays outside content',()=>{
 const input={versionRef:'fictional@1',role:'prompt',kind:'diagnostic'};
 assert.equal(view({...base,kind:'diagnostic'},input),body);
 const html=view({...base,kind:'diagnostic',placement:'external'},input);
 assert.match(html,/data-sage-brand="external"/);assert.ok(html.startsWith(body));assert.match(html,/Medretica platform/);
 assert.equal(view({...base,kind:'unknown',placement:'external'},{...input,kind:'unknown'}),body);
});
test('nested and rerendered decorations must not duplicate',()=>{
 const once=view(base);assert.equal(mod.renderSageSurface(once,{versionRef:base.versionRef,role:base.role,kind:base.kind,approval:base}),once);
});
test('every fixed light/dark asset is present and explicitly included in the public bundle',()=>{
 assert.ok(mod);
 const css=readFileSync(new URL('../web/sage-branding.css',import.meta.url),'utf8');
 for(const match of css.matchAll(/url\(['"]?(\/web\/[\w./-]+)['"]?\)/g)){
  assert.ok(publicFileSet.has(match[1].slice(1)),match[1]);assert.ok(existsSync(new URL('..'+match[1],import.meta.url)),match[1]);
 }
 assert.ok(publicFileSet.has('web/sage-branding.js'));assert.ok(publicFileSet.has('web/sage-branding.css'));
 assert.match(css,/data-appearance="dark"/);assert.match(css,/pointer-events:\s*none/);assert.match(css,/forced-colors/);
});
test('actual source-bound note view remains identical with unknown authority; opt-in exact fixture is reversible',()=>{
 const data={concepts:[{conceptId:'c1',label:'Fictional',classification:{subjects:['medicine']}}],notes:[{noteVersionId:'n1@1',conceptId:'c1',title:'Fictional note',bodyMarkdown:'Fictional content'}],questions:[],links:[]};
 const opts={compare:['c1']};
 const normal=workspaceMarkup('compare',data,opts);assert.doesNotMatch(normal,/data-sage-brand/);
 const approval={...base,versionRef:'n1@1',role:'note',kind:'notes'};
 const branded=workspaceMarkup('compare',data,{...opts,brandAuthority:new Map([['n1@1:note',approval]])});
 assert.match(branded,/data-sage-brand="notes"/);assert.match(branded,/Fictional content/);assert.match(branded,/Published source note/);
 assert.equal(workspaceMarkup('compare',data,{...opts,brandAuthority:{'n1@1:note':approval}}),normal);
 assert.equal(workspaceMarkup('compare',data,{...opts,brandAuthority:new Map([['n1@1:note',approval]]),showBrand:false}),normal);
});
test('non-diagnostic media requires explicit reserved blank space; pixels remain untouched',()=>{
 const input={versionRef:base.versionRef,role:'media',kind:'illustration'};
 const approval={...base,role:'media',kind:'illustration'};
 const graphic='<figure><img src="fictional.svg" alt="Fictional"><figcaption>Original credit</figcaption></figure>';
 assert.equal(mod.renderSageSurface(graphic,{...input,approval}),graphic);
 const result=mod.renderSageSurface(graphic,{...input,approval:{...approval,reservedSpace:true}});
 assert.ok(result.startsWith(graphic));assert.match(result,/data-sage-brand="illustration"/);
});
test('blank or padded versions and inherited permissions never qualify',()=>{
 for(const versionRef of [' ','\t',' fictional@1','fictional@1 '])
  assert.equal(view({...base,versionRef},{versionRef}),body);
 assert.equal(view(Object.create(base)),body);
 assert.equal(view(Object.assign([],base)),body);
});
test('existing branding survives different HTML serialization without duplication',()=>{
 for(const attr of ["data-sage-brand='notes'",'DATA-SAGE-BRAND = "notes"','data-sage-brand=notes','data-sage-brand']){
  const html='<div '+attr+'>'+body+'</div>';
  assert.equal(mod.renderSageSurface(html,{...base,approval:base}),html);
 }
});
