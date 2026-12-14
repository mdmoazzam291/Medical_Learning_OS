import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validatePreviewData,parsePreviewFilters,previewPage,NMC_SUBJECT_ORDER} from '../src/domain/nmc-admin-learner-preview.js';
import {learnerPreviewMarkup,conceptLayerMarkup,validPreviewResult} from '../web/nmc-admin-learner-preview.js';
import {hasPrivateData,privateUrl,readPrivateJson,PRIVATE_DATA_SKIP} from '../scripts/private-data.js';
// ADR-241: the preview and registry are private; tests that read them run where the local copy exists.
const skip=!hasPrivateData('data/nmc-admin-learner-preview.json','data/nmc-learning-foundation-drafts.json')&&PRIVATE_DATA_SKIP;
const raw=skip?null:readFileSync(privateUrl('data/nmc-admin-learner-preview.json'));
const data=skip?null:JSON.parse(raw);
const fn=readFileSync(new URL('../supabase/functions/owner-api/_shared/nmc-preview.ts',import.meta.url),'utf8');
const pack=skip?null:JSON.parse(readFileSync(privateUrl('data/nmc-learning-foundation-drafts.json'),'utf8'));
test('preview data is admin-only, valid and lists every registry objective',{skip},()=>{
 validatePreviewData(data);
 assert.equal(data.items.length,pack.objectives.length);assert.equal(data.audience,'admin-only');assert.equal(data.learnerActivation,false);
 assert.equal(data.registryVersion,pack.draftVersion);
 const byId=new Map(pack.objectives.map(r=>[r.objective.objectiveVersionId,r]));
 for(const i of data.items){const r=byId.get(i.objectiveVersionId);assert.equal(i.objective,r.wording);assert.equal(i.task,r.objective.task);assert.equal(i.assessability,r.assessability);assert.equal(i.reviewState,r.reviewState);assert.equal(i.prerequisiteCodes.length>0,r.objective.prerequisites.length>0);assert.ok(i.topicLabel);}
});
test('owner-api NMC preview pins the exact data checksum and requires Admin',{skip},()=>{
 const sha=fn.match(/DATA_SHA256 = "([0-9a-f]{64})"/)[1];
 assert.equal(createHash('sha256').update(raw).digest('hex'),sha);
 assert.match(fn,/raw\.githubusercontent\.com\/mdmoazzam291\/Medical_Learning_OS\/[0-9a-f]{40}\/data\/nmc-admin-learner-preview\.json/);
 const owner=readFileSync(new URL('../supabase/functions/owner-api/index.ts',import.meta.url),'utf8');
 assert.match(owner,/content_admin_status_v1/);assert.match(owner,/content_admin_required/);
 assert.ok(owner.indexOf('handleNmcPreview({')>owner.indexOf('adminAssuranceForToken('),'NMC preview routes run only after the admin and two-factor gate');
 assert.doesNotMatch(fn,/\.insert\(|\.update\(|\.delete\(|\.upsert\(/);
});
test('filters and grouping',{skip},()=>{
 assert.throws(()=>parsePreviewFilters({subject:'x',bad:'1'}));
 const all=previewPage(data,parsePreviewFilters({}));assert.equal(all.filterRequired,true);assert.equal(all.topics.length,0);assert.equal(all.total,data.items.length);
 const s=previewPage(data,parsePreviewFilters({subject:'surgery'}));
 assert.ok(s.topics.every(t=>t.subjectId==='surgery'));
 assert.ok(s.topics.some(t=>t.topicLabelKind==='editorial-grouping'));
 assert.equal(s.matched,s.topics.reduce((n,t)=>n+t.objectives.length,0));
 assert.throws(()=>previewPage(data,{subject:'nope',search:''}));
 assert.ok(previewPage(data,parsePreviewFilters({search:'rabies'})).matched>=1);
});
test('markup shows the Admin-only banner and escapes content',{skip},()=>{
 const p=previewPage(data,{subject:'surgery',search:''});
 const html=learnerPreviewMarkup(p,{});
 assert.match(html,/Admin preview only/);assert.match(html,/Learners cannot see this/);assert.match(html,/not faculty-reviewed/);assert.match(learnerPreviewMarkup(previewPage(data,{}),{}),/Open a subject to see its topics/);
 const evil=learnerPreviewMarkup({...p,topics:[{subjectId:'x',topicLabel:'<img src=x>',objectives:[{objective:'<script>',mode:'knowledge',code:'A',pdfPage:1}]}]},{});
 assert.doesNotMatch(evil,/<script>|<img src=x>/);
});
test('preview shows AI-draft concept layers once per concept per topic, escaped',{skip},()=>{
 const data=JSON.parse(readFileSync(privateUrl('data/nmc-admin-learner-preview.json')));
 validatePreviewData(data);
 const p=previewPage(data,parsePreviewFilters({search:'rabies'}));
 const layer=p.topics.flatMap(t=>t.concepts).find(c=>c.label==='Rabies');
 assert.ok(layer&&layer.misconceptions.length>=1);
 for(const t of p.topics)assert.equal(new Set(t.concepts.map(c=>c.conceptId)).size,t.concepts.length);
 const html=learnerPreviewMarkup(p,{});
 assert.match(html,/Concept links and misconceptions/);assert.match(html,/Common misconceptions/);assert.match(html,/check against current guidelines/);
 const evil=conceptLayerMarkup({label:'<b>x',after:[{label:'<i>',strength:'essential',reason:'<s>'}],confusedWith:[],misconceptions:[{misconception:'<script>',correction:'<x>',kind:'reversed',guidelineSensitive:false}],presentations:[]});
 assert.doesNotMatch(evil,/<script>|<b>x|<i>/);
 assert.throws(()=>validatePreviewData({...data,concepts:[]}),/preview_data_invalid/);
});
test('concept-wise browsing reaches every objective through only its linked subjects',{skip},()=>{
 const index=previewPage(data,parsePreviewFilters({view:'concept'}));
 assert.equal(index.view,'concept');assert.equal(index.matched,index.totalConcepts);
 const conceptIds=new Set(data.items.map(i=>i.conceptId));
 assert.equal(index.concepts.length,conceptIds.size);
 assert.equal(index.concepts.reduce((n,c)=>n+c.objectiveCount,0),data.items.length);
 let reached=0;
 for(const c of index.concepts){
  const page=previewPage(data,parsePreviewFilters({view:'concept',concept:c.conceptId}));
  const own=data.items.filter(i=>i.conceptId===c.conceptId);
  assert.deepEqual(new Set(page.concept.subjectIds),new Set(own.map(i=>i.subjectId)));
  assert.ok(page.concept.sections.every(s=>s.objectives.length>0));
  reached+=page.concept.sections.reduce((n,s)=>n+s.objectives.length,0);
 }
 assert.equal(reached,data.items.length);
 const multi=index.concepts.find(c=>c.subjectIds.length>=4);assert.ok(multi);
 const page=previewPage(data,parsePreviewFilters({view:'concept',concept:multi.conceptId}));
 assert.ok(validPreviewResult(page));assert.equal(page.concept.sections.length,multi.subjectIds.length);
 const surgery=previewPage(data,parsePreviewFilters({view:'concept',subject:'surgery'}));
 assert.ok(surgery.concepts.length>0&&surgery.concepts.every(c=>c.subjectIds.includes('surgery')));
 assert.ok(previewPage(data,parsePreviewFilters({view:'concept',search:'rabies'})).concepts.some(c=>c.label==='Rabies'));
});
test('concept filters are validated',{skip},()=>{
 assert.throws(()=>parsePreviewFilters({concept:'C-abc'}));
 assert.throws(()=>parsePreviewFilters({view:'concept',concept:'not-an-id'}));
 assert.throws(()=>parsePreviewFilters({view:'tree'}));
 assert.throws(()=>previewPage(data,parsePreviewFilters({view:'concept',concept:'C-0000-missing'})));
 assert.equal(parsePreviewFilters({}).view,'subject');
});
test('subject search also matches concept names, and objectives link to their concept',{skip},()=>{
 const label=data.items.find(i=>i.conceptLabel&&!i.objective.toLowerCase().includes(i.conceptLabel.toLowerCase())).conceptLabel;
 const p=previewPage(data,parsePreviewFilters({search:label}));
 assert.ok(p.topics.flatMap(t=>t.objectives).some(o=>o.conceptLabel===label));
 assert.match(learnerPreviewMarkup(p,{}),/data-preview-concept="C-/);
});
test('concept markup keeps the Admin banner, escapes content and offers a way back',{skip},()=>{
 const index=previewPage(data,parsePreviewFilters({view:'concept'}));
 const html=learnerPreviewMarkup(index,{view:'concept'});
 assert.match(html,/Admin preview only/);assert.match(html,/Concept \(across subjects\)/);assert.match(html,/concepts\. Each concept lists only the subjects/);
 const page=previewPage(data,parsePreviewFilters({view:'concept',concept:index.concepts[0].conceptId}));
 const detail=learnerPreviewMarkup(page,{});
 assert.match(detail,/data-preview-back/);assert.match(detail,/Admin preview only/);assert.match(detail,/AI draft/);
 const evil=learnerPreviewMarkup({...index,concepts:[{conceptId:'C-x"><script>',label:'<img src=x>',subjectIds:['<b>'],objectiveCount:1}]},{});
 assert.doesNotMatch(evil,/<script>|<img src=x>|<b>/);
 assert.equal(validPreviewResult({...index,learnerActivation:true}),false);
});
test('subject view starts from a 19-subject index and shows textbook-style integration per topic',{skip},()=>{
 const idx=previewPage(data,parsePreviewFilters({}));
 assert.equal(idx.subjectIndex.length,data.subjects.length);
 assert.equal(idx.subjectIndex.reduce((n,s)=>n+s.objectives,0),data.items.length);
 assert.match(learnerPreviewMarkup(idx,{}),/data-preview-subject="anatomy"/);
 for(const s of data.subjects){
  const p=previewPage(data,parsePreviewFilters({subject:s.subjectId}));
  for(const t of p.topics)for(const c of t.integration){
   const others=new Set(data.items.filter(i=>i.conceptId===c.conceptId&&i.subjectId!==s.subjectId).map(i=>i.subjectId));
   assert.deepEqual(new Set(c.connected.map(x=>x.subjectId)),others);
   assert.ok(!c.connected.some(x=>x.subjectId===s.subjectId));
   assert.equal(c.connected.reduce((n,x)=>n+x.objectives.length,0),data.items.filter(i=>i.conceptId===c.conceptId&&i.subjectId!==s.subjectId).length);
  }
 }
 const anatomy=previewPage(data,parsePreviewFilters({subject:'anatomy'}));
 const html=learnerPreviewMarkup(anatomy,{subject:'anatomy'});
 assert.match(html,/Also taught in/);assert.match(html,/not NMC's own integration list/);
 const solo=data.items.filter(i=>!data.items.some(j=>j.conceptId===i.conceptId&&j.subjectId!==i.subjectId));
 assert.ok(solo.length>0);
});
test('subject index follows the NMC document order and phases',{skip},()=>{
 const meta=JSON.parse(readFileSync(new URL('../data/nmc-competency-source-metadata.json',import.meta.url),'utf8'));
 const seen=[];for(const r of meta.rows)if(!seen.some(([id])=>id===r.subjectId))seen.push([r.subjectId,r.phase]);
 assert.deepEqual(NMC_SUBJECT_ORDER,seen);
 const idx=previewPage(data,parsePreviewFilters({})).subjectIndex;
 assert.deepEqual(idx.slice(0,3).map(s=>s.subjectId),['anatomy','physiology','biochemistry']);
 const rank={'Phase 1':1,'Phase 2':2,'Phase III Part I':3,'Phase III Part II':4};
 assert.ok(idx.every((s,n)=>n===0||rank[idx[n-1].phase]<=rank[s.phase]));
});

test('concept page links the prerequisite graph both ways (AI draft): Builds on with ids, Leads to reversed',{skip}, () => {
  const withAfter = Object.entries(data.concepts).find(([, l]) => (l.after || []).length);
  const [id, layer] = withAfter;
  const page = previewPage(data, parsePreviewFilters({ view: 'concept', concept: id }));
  assert.equal(page.concept.after.length, layer.after.length);
  const target = page.concept.after.find((a) => a.conceptId);
  assert.ok(target, 'at least one prerequisite resolves to a concept');
  const back = previewPage(data, parsePreviewFilters({ view: 'concept', concept: target.conceptId }));
  assert.ok(back.concept.leadsTo.some((x) => x.conceptId === id), 'reverse link appears as Leads to');
  const html = conceptLayerMarkup({ label: 'X', after: [{ label: '<b>P</b>', conceptId: 'C-1', strength: 'essential', reason: 'r' }],
    leadsTo: [{ label: 'Q', conceptId: 'C-2', strength: 'helpful', reason: 's' }], confusedWith: [], misconceptions: [], presentations: [] });
  assert.match(html, /data-preview-concept="C-1">&lt;b&gt;P&lt;\/b&gt;<\/button> <small>\(essential\)/);
  assert.match(html, /<strong>Leads to<\/strong>.*data-preview-concept="C-2">Q/);
});

test('concept layer shows study step, tags and leads-to, all escaped',()=>{
 const html=conceptLayerMarkup({label:'Heart',after:[],confusedWith:[],misconceptions:[],presentations:[],step:3,tags:{systems:['cardiovascular','general'],organs:['heart'],themes:['<b>x']},leadsTo:[{label:'<i>Cardiac cycle',strength:'essential'}]});
 assert.match(html,/Study step 3/);assert.match(html,/Leads to/);assert.match(html,/cardiovascular/);
 assert.doesNotMatch(html,/>general</);assert.doesNotMatch(html,/<b>x|<i>Cardiac/);
 const bare=conceptLayerMarkup({label:'X',after:[],confusedWith:[],misconceptions:[],presentations:[],leadsTo:[],step:null,tags:null});
 assert.doesNotMatch(bare,/Study step|nmc-tag|Leads to/);
});

test('concept layer shows the full learning path in study order and escapes labels',()=>{
 const html=conceptLayerMarkup({label:'C',after:[],confusedWith:[],misconceptions:[],presentations:[],leadsTo:[],path:[{conceptId:'C-a',label:'<i>A',step:1},{conceptId:'C-b',label:'B',step:2},{conceptId:'C-c',label:'C',step:3,current:true}]});
 assert.match(html,/Full learning path \(3 steps\)/);
 assert.ok(html.indexOf('&lt;i&gt;A')<html.indexOf('>B<'));
 assert.match(html,/aria-current="step"><span class="nmc-step">3<\/span> <strong>C<\/strong>/);
 assert.doesNotMatch(html,/<i>A/);
 assert.doesNotMatch(conceptLayerMarkup({label:'X',after:[],confusedWith:[],misconceptions:[],presentations:[],path:[]}),/learning path/);
});

test('topic concepts are listed in study-step order with unstepped concepts last',{skip},async()=>{
 const data=JSON.parse((await import('node:fs')).readFileSync(privateUrl('data/nmc-admin-learner-preview.json')));
 const r=previewPage(data,parsePreviewFilters({subject:'physiology'}));
 let checked=0;
 for(const t of r.topics){const s=t.concepts.map(c=>c.step??1e9);for(let i=1;i<s.length;i++)assert.ok(s[i-1]<=s[i]);if(s.length>1)checked++;}
 assert.ok(checked>5);
 const html=learnerPreviewMarkup(r,{});
 assert.match(html,/class="nmc-study-order"/);
});

test('learning-path graph draws one column per step, arrows only inside the path, escaped labels',async()=>{
 const {pathGraphMarkup}=await import('../web/nmc-admin-learner-preview.js');
 const svg=pathGraphMarkup([{conceptId:'C-a',label:'<b>A',step:1,from:[]},{conceptId:'C-b',label:'B',step:2,from:['C-a','C-zz']},{conceptId:'C-c',label:'C',step:3,current:true,from:['C-b']}]);
 assert.equal((svg.match(/class="nmc-g-edge"/g)||[]).length,2);
 assert.equal((svg.match(/class="nmc-g-head"/g)||[]).length,3);
 assert.match(svg,/is-current/);assert.doesNotMatch(svg,/<b>A/);
 assert.equal(pathGraphMarkup([{conceptId:'C-a',label:'A',step:1}]),'');
});

test('recall prompts: valid AI-draft layer, one per key foundation, shown escaped with hidden key points',{skip},async()=>{
 const {validateConceptRecallPrompts}=await import('../src/domain/nmc-concept-recall-prompts.js');
 const doc=JSON.parse(readFileSync(privateUrl('data/nmc-concept-recall-prompts.json')));
 const reg=JSON.parse(readFileSync(privateUrl('data/nmc-learning-foundation-drafts.json')));
 const r=validateConceptRecallPrompts(doc,reg.objectives.map(o=>o.objective.conceptId));
 assert.equal(r.prompts,1786);assert.equal(r.concepts,1730);
 assert.throws(()=>validateConceptRecallPrompts({...doc,learnerActivation:true},[]),/status/);
 const html=conceptLayerMarkup({label:'X',after:[],confusedWith:[],misconceptions:[],presentations:[],recall:[{question:'<q>?',keyPoints:'<k>',kind:'recall',guidelineSensitive:true}]});
 assert.match(html,/Check yourself/);assert.match(html,/<details><summary>Key points<\/summary><p>&lt;k&gt;/);assert.doesNotMatch(html,/<q>/);
});

test('objective guideline flags: valid rule-draft layer, carried into preview items and shown as a check marker',{skip},async()=>{
 const {validateObjectiveGuidelineFlags}=await import('../src/domain/nmc-objective-guideline-flags.js');
 const doc=JSON.parse(readFileSync(privateUrl('data/nmc-objective-guideline-flags.json')));
 const reg=JSON.parse(readFileSync(privateUrl('data/nmc-learning-foundation-drafts.json')));
 const r=validateObjectiveGuidelineFlags(doc,reg.objectives.map(o=>o.objective.objectiveVersionId));
 assert.ok(r.objectives>100&&r.objectives<300);
 assert.throws(()=>validateObjectiveGuidelineFlags({...doc,clinicalApproval:true},[]),/status/);
 const flagged=data.items.filter(i=>i.guidelineFlags);assert.equal(flagged.length,r.objectives);
 const page=previewPage(data,parsePreviewFilters({subject:flagged[0].subjectId}));
 assert.match(learnerPreviewMarkup(page,{}),/Check against current guidance/);
});
