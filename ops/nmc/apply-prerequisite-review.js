// Applies a prerequisite review file: reverses links marked 'reverse' (new reason, same strength);
// every other decision keeps the link unchanged. Validates the result (unknown concepts, duplicates, cycles).
// Usage: node ops/nmc/apply-prerequisite-review.js <review.json> [--write]
import {readFileSync,writeFileSync} from 'node:fs';
import {validateConceptPrerequisites,prerequisiteSummary} from '../../src/domain/nmc-concept-prerequisites.js';
const [,,inPath,flag]=process.argv;
const OUT='data/nmc-concept-prerequisites.json',doc=JSON.parse(readFileSync(OUT,'utf8'));
const review=JSON.parse(readFileSync(inPath,'utf8'));
const find=(a,b)=>doc.links.findIndex(l=>l.prerequisiteLabel===a&&l.label===b);
let reversed=0;
for(const d of review.decisions){
 const i=find(d.prerequisite,d.concept);if(i<0)throw new Error('link not found: '+d.prerequisite+' -> '+d.concept);
 if(!(d.decision in review.categories))throw new Error('unknown decision '+d.decision);
 if(d.decision!=='reverse')continue;
 if(find(d.concept,d.prerequisite)>=0)throw new Error('reverse link already exists: '+d.concept+' -> '+d.prerequisite);
 const l=doc.links[i];
 doc.links[i]={prerequisiteConceptId:l.conceptId,conceptId:l.prerequisiteConceptId,prerequisiteLabel:l.label,label:l.prerequisiteLabel,strength:l.strength,reason:d.newReason};
 reversed++;
}
doc.links.sort((x,y)=>x.label.localeCompare(y.label)||x.prerequisiteLabel.localeCompare(y.prerequisiteLabel));
const reg=JSON.parse(readFileSync('data/nmc-learning-foundation-drafts.json','utf8'));
validateConceptPrerequisites(doc,[...new Set(reg.objectives.map(r=>r.objective.conceptId))]);
if(flag==='--write')writeFileSync(OUT,JSON.stringify(doc,null,1)+'\n');
const s=prerequisiteSummary(doc);console.log(JSON.stringify({reversed,links:s.links,essential:s.essential,conceptsWithPrerequisites:s.conceptsWithPrerequisites}));
