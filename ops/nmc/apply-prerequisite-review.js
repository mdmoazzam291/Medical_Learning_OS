// Applies a prerequisite review file: reverses links marked 'reverse' (new reason, same strength); 'downgrade' sets strength to helpful (optional newReason);
// every other decision keeps the link unchanged; 'additions' adds new links (skipped if present). Re-running is safe. Validates the result (unknown concepts, duplicates, cycles).
// Usage: node ops/nmc/apply-prerequisite-review.js <review.json> [--write]
import {readFileSync,writeFileSync} from 'node:fs';
import {validateConceptPrerequisites,prerequisiteSummary} from '../../src/domain/nmc-concept-prerequisites.js';
const [,,inPath,flag]=process.argv;
const OUT='private-data/data/nmc-concept-prerequisites.json',doc=JSON.parse(readFileSync(OUT,'utf8'));
const review=JSON.parse(readFileSync(inPath,'utf8'));
const reg0=JSON.parse(readFileSync('private-data/data/nmc-learning-foundation-drafts.json','utf8')),objC=new Map(reg0.objectives.map(r=>[r.objective.objectiveVersionId,r.objective.conceptId]));
const find=(a,b)=>doc.links.findIndex(l=>l.prerequisiteLabel===a&&l.label===b);
let reversed=0,downgraded=0;
for(const d of review.decisions){
 let i=find(d.prerequisite,d.concept);
 if(i<0&&d.decision==='reverse'&&find(d.concept,d.prerequisite)>=0)continue; // already applied
 if(i<0)throw new Error('link not found: '+d.prerequisite+' -> '+d.concept);
 if(!(d.decision in review.categories))throw new Error('unknown decision '+d.decision);
 if(d.decision==='downgrade'){const l=doc.links[i];if(l.strength!=='helpful'){l.strength='helpful';if(d.newReason)l.reason=d.newReason;downgraded++;}continue;}
 if(d.decision!=='reverse')continue;
 if(find(d.concept,d.prerequisite)>=0)throw new Error('reverse link already exists: '+d.concept+' -> '+d.prerequisite);
 const l=doc.links[i];
 doc.links[i]={prerequisiteConceptId:l.conceptId,conceptId:l.prerequisiteConceptId,prerequisiteLabel:l.label,label:l.prerequisiteLabel,strength:l.strength,reason:d.newReason};
 reversed++;
}
const labelId=new Map();for(const b of reg0.sourceBindings){const id=objC.get(b.objectiveVersionId);if(!labelId.has(b.namedConcept))labelId.set(b.namedConcept,id);}
let added=0;
for(const x of review.additions||[]){
 const a=labelId.get(x.prerequisite),b=labelId.get(x.concept);if(!a||!b)throw new Error('unknown concept: '+(a?x.concept:x.prerequisite));
 if(find(x.prerequisite,x.concept)>=0)continue;
 doc.links.push({prerequisiteConceptId:a,conceptId:b,prerequisiteLabel:x.prerequisite,label:x.concept,strength:x.strength,reason:x.reason});added++;
}
doc.links.sort((x,y)=>x.label.localeCompare(y.label)||x.prerequisiteLabel.localeCompare(y.prerequisiteLabel));
const reg=JSON.parse(readFileSync('private-data/data/nmc-learning-foundation-drafts.json','utf8'));
validateConceptPrerequisites(doc,[...new Set(reg.objectives.map(r=>r.objective.conceptId))]);
if(flag==='--write')writeFileSync(OUT,JSON.stringify(doc,null,1)+'\n');
const s=prerequisiteSummary(doc);console.log(JSON.stringify({reversed,downgraded,added,links:s.links,essential:s.essential,conceptsWithPrerequisites:s.conceptsWithPrerequisites}));
