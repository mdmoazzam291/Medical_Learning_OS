// Builds private-data/data/nmc-admin-learner-preview.json from the objective registry (all draft objectives, @26+).
// Admin-only preview data: draft learning objectives (repository text) plus catalogue metadata.
// Also carries the AI-draft concept layers (cross-concept prerequisites, confusion pairs, misconceptions,
// clinical presentations) keyed by concept ID. No official NMC description text is included. Usage: node ops/nmc/build-admin-learner-preview.js [--check]
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>JSON.parse(readFileSync(new URL('../../'+p,import.meta.url),'utf8'));
const reg=read('private-data/data/nmc-learning-foundation-drafts.json');
const catalogue=read('data/nmc-reference-catalogue.json');
const overlay=read('data/nmc-reference-overlay.json');
const ref=new Map(catalogue.references.map(r=>[r.referenceId,r]));
const topic=new Map(catalogue.topics.map(t=>[t.topicId,t]));
const grouping=new Map(overlay.rows.filter(r=>r.kind==='topic-group').map(r=>[r.referenceId,r.value.replace(/^[A-Za-z ]+Topic \d+ · /,'')]));
const SUBJECTS={anatomy:'Anatomy',physiology:'Physiology',biochemistry:'Biochemistry',pharmacology:'Pharmacology',pathology:'Pathology',microbiology:'Microbiology','forensic-medicine':'Forensic Medicine & Toxicology','community-medicine':'Community Medicine',medicine:'General Medicine',surgery:'General Surgery','obstetrics-gynaecology':'Obstetrics & Gynaecology',pediatrics:'Paediatrics',ent:'ENT',ophthalmology:'Ophthalmology',orthopaedics:'Orthopaedics',dermatology:'Dermatology',psychiatry:'Psychiatry',anaesthesia:'Anaesthesiology',radiology:'Radiodiagnosis'};
const codeOf=new Map();for(const b of reg.sourceBindings)if(!codeOf.has(b.objectiveVersionId))codeOf.set(b.objectiveVersionId,ref.get(b.referenceId).observedCode);
const prq=read('private-data/data/nmc-concept-prerequisites.json'),conf=read('private-data/data/nmc-concept-confusions.json');
const mis=read('private-data/data/nmc-concept-misconceptions.json'),rcl=read('private-data/data/nmc-concept-recall-prompts.json'),pres=read('private-data/data/nmc-clinical-presentations.json');
const gfl=new Map(read('private-data/data/nmc-objective-guideline-flags.json').flags.map(f=>[f.objectiveVersionId,f.reasons]));
const firstBinding=new Map();for(const b of reg.sourceBindings)if(!firstBinding.has(b.objectiveVersionId))firstBinding.set(b.objectiveVersionId,b);
const items=reg.objectives.map(row=>{
 const o=row.objective,b=firstBinding.get(o.objectiveVersionId),c=ref.get(b.referenceId),t=topic.get(c.topicId);
 return {objectiveRevisionId:'nmc-objrev:'+createHash('sha256').update(o.objectiveVersionId).digest('hex').slice(0,16),objectiveVersionId:o.objectiveVersionId,
  referenceId:b.referenceId,code:c.observedCode,conceptId:o.conceptId,conceptLabel:b.namedConcept,subjectId:c.subjectId,topicId:c.topicId,topicLabel:grouping.get(b.referenceId)||(t?t.label:null),
  topicLabelKind:grouping.has(b.referenceId)?'editorial-grouping':'source-topic',pdfPage:c.pdfPage,
  mode:row.assessability==='in-app'?'knowledge':'performance-and-knowledge',task:o.task,assessability:row.assessability,
  reviewState:row.reviewState,reviewFindings:row.reviewFindings,prerequisiteCodes:[...new Set(o.prerequisites.map(q=>codeOf.get(q)))].sort(),objective:row.wording,...(gfl.has(o.objectiveVersionId)?{guidelineFlags:gfl.get(o.objectiveVersionId)}:{})};
}).sort((a,b)=>a.subjectId.localeCompare(b.subjectId)||a.pdfPage-b.pdfPage||a.code.localeCompare(b.code)||a.objectiveVersionId.localeCompare(b.objectiveVersionId));
const concepts={};const at=id=>concepts[id]||(concepts[id]={});
for(const l of prq.links)(at(l.conceptId).after||(at(l.conceptId).after=[])).push({conceptId:l.prerequisiteConceptId,label:l.prerequisiteLabel,strength:l.strength,reason:l.reason});
for(const q of conf.pairs){for(const [x,y] of [[q.conceptIdA,q.labelB],[q.conceptIdB,q.labelA]])(at(x).confusedWith||(at(x).confusedWith=[])).push({label:y,discriminator:q.discriminator});}
for(const r of rcl.prompts)(at(r.conceptId).recall||(at(r.conceptId).recall=[])).push({question:r.question,keyPoints:r.keyPoints,kind:r.kind,guidelineSensitive:r.guidelineSensitive});
for(const m of mis.misconceptions)(at(m.conceptId).misconceptions||(at(m.conceptId).misconceptions=[])).push({misconception:m.misconception,correction:m.correction,kind:m.kind,guidelineSensitive:m.guidelineSensitive});
for(const p of pres.presentations)for(const l of p.links)(at(l.conceptId).presentations||(at(l.conceptId).presentations=[])).push({label:p.label,role:l.role});
// Learning path (2026-11-24): what each concept leads to, and its step in the study order (longest prerequisite chain).
const lbl=new Map(prq.links.flatMap(l=>[[l.conceptId,l.label],[l.prerequisiteConceptId,l.prerequisiteLabel]]));
for(const l of prq.links)(at(l.prerequisiteConceptId).leadsTo||(at(l.prerequisiteConceptId).leadsTo=[])).push({conceptId:l.conceptId,label:l.label,strength:l.strength});
{const ins=new Map();for(const l of prq.links)(ins.get(l.conceptId)||ins.set(l.conceptId,[]).get(l.conceptId)).push(l.prerequisiteConceptId);
 const memo=new Map(),step=(id,seen=new Set())=>{if(memo.has(id))return memo.get(id);if(seen.has(id))return 0;seen.add(id);const p=ins.get(id)||[];const v=p.length?1+Math.max(...p.map(x=>step(x,seen))):0;memo.set(id,v);return v};
 for(const id of new Set(prq.links.flatMap(l=>[l.conceptId,l.prerequisiteConceptId])))at(id).step=step(id)+1;}
for(const c of Object.values(concepts))if(c.leadsTo)c.leadsTo.sort((a,b)=>a.label.localeCompare(b.label));
// System, organ and theme tags (ADR-159), as loaded into production on 2026-11-24.
const tags=read('private-data/data/nmc-concept-tags.json');for(const [id,t] of Object.entries(tags.concepts))at(id).tags=t;
// Locally proposed tags (tags.proposedLocal) fill only concepts that production has not tagged yet.
for(const [id,t] of Object.entries(tags.proposedLocal?.concepts||{}))if(!tags.concepts[id])at(id).tags=t;
const used=new Set(items.map(i=>i.conceptId));for(const id of Object.keys(concepts))if(!used.has(id))delete concepts[id];
// Sub-topic hierarchy (ADR-144): included only once links exist, so an empty registry leaves the pinned data unchanged.
const hier=read('data/concept-hierarchy.json');
const labelOf=new Map([...items.map(i=>[i.conceptId,i.conceptLabel||'']),...items.filter(i=>i.topicLabelKind==='source-topic').map(i=>[i.topicId,i.topicLabel||'']),...hier.nodes.map(n=>[n.nodeId,n.label])]);
const hierarchy=hier.links.length?{status:'owner-added sub-topics',nodes:Object.fromEntries([...labelOf].filter(([id])=>hier.links.some(l=>l.childId===id||l.parentId===id)).sort(([a],[b])=>a.localeCompare(b))),links:hier.links.map(l=>({childId:l.childId,parentId:l.parentId}))}:null;
const out={schemaVersion:1,contractId:'nmc-admin-learner-preview-v1',audience:'admin-only',learnerActivation:false,
 sourceEdition:catalogue.edition,sourceUrl:catalogue.sourceUrl,registryVersion:reg.draftVersion,
 status:'AI-drafted objectives; faculty review skipped by owner; not published to learners',
 subjects:[...new Set(items.map(i=>i.subjectId))].sort().map(id=>({subjectId:id,label:SUBJECTS[id]||id})),items,
 conceptLayers:'AI-draft; not faculty or clinical review',concepts:Object.fromEntries(Object.entries(concepts).sort(([a],[b])=>a.localeCompare(b))),...(hierarchy?{hierarchy}:{})};
const text=JSON.stringify(out)+'\n';
const target=new URL('../../private-data/data/nmc-admin-learner-preview.json',import.meta.url);
if(process.argv.includes('--check')){if(readFileSync(target,'utf8')!==text)throw new Error('preview data out of date');}
else writeFileSync(target,text);
console.log(items.length,createHash('sha256').update(text).digest('hex'));
