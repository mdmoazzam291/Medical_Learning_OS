// Builds private-data/data/nmc-concept-recall-prompts.json from private-data/ops/nmc/recall-prompts/*.json (AI-draft).
// Usage: node ops/nmc/build-concept-recall-prompts.js [--write]
// Input entries: {c: concept name, q: question, a: key points, k: recall|explain|apply, gs?: guideline-sensitive}
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validateConceptRecallPrompts} from '../../src/domain/nmc-concept-recall-prompts.js';
const reg=JSON.parse(readFileSync('private-data/data/nmc-learning-foundation-drafts.json','utf8'));
const objC=new Map(reg.objectives.map(r=>[r.objective.objectiveVersionId,r.objective.conceptId]));
const byLabel=new Map();for(const b of reg.sourceBindings){if(!byLabel.has(b.namedConcept))byLabel.set(b.namedConcept,objC.get(b.objectiveVersionId));}
const dir='private-data/ops/nmc/recall-prompts/';
const prompts=readdirSync(dir).filter(f=>f.endsWith('.json')).sort().flatMap(f=>JSON.parse(readFileSync(dir+f,'utf8')).map(x=>{
 const id=byLabel.get(x.c);if(!id)throw new Error(f+': unknown concept: '+x.c);
 return {promptId:'rp:'+createHash('sha256').update(id+'\n'+x.q).digest('hex').slice(0,16),conceptId:id,label:x.c,question:x.q,keyPoints:x.a,kind:x.k,guidelineSensitive:x.gs===true};
})).sort((a,b)=>a.label.localeCompare(b.label)||a.promptId.localeCompare(b.promptId));
const doc={schemaVersion:1,contractId:'nmc-concept-recall-prompts-v1',status:'ai-draft',clinicalApproval:false,learnerActivation:false,prompts};
const r=validateConceptRecallPrompts(doc,[...new Set(objC.values())]);
if(process.argv[2]==='--write')writeFileSync('private-data/data/nmc-concept-recall-prompts.json',JSON.stringify(doc,null,1)+'\n');
console.log(JSON.stringify(r));
