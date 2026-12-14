// Builds private-data/data/nmc-objective-guideline-flags.json: objectives whose answers depend on documents that change
// (doses and regimens, diagnostic criteria and cut-offs, staging systems, national programmes and guidance, law).
// Rule-based draft (keyword rules below), not a clinical review. Usage: node ops/nmc/build-objective-guideline-flags.js [--write]
import {readFileSync,writeFileSync} from 'node:fs';
import {validateObjectiveGuidelineFlags} from '../../src/domain/nmc-objective-guideline-flags.js';
const PRECLINICAL=new Set(['anatomy','physiology','biochemistry']);
const RULES={
 'dose-or-regimen':/\b(doses?|dosage|dosing|regimens?|prescription|prescrib\w*)\b/i,
 'criteria-or-cut-off':/\b(diagnostic criteria|criteria|cut-?offs?|thresholds?|reference ranges?|normal ranges?)\b/i,
 'staging':/\b(stag(e|es|ing)\b(?! of (development|labour|life|sleep|change))|TNM|FIGO|severity grad\w*)/,
 'national-programme-or-guidance':/\b(national|programmes?|immuni[sz]ation schedule|guidelines?|guidance|policy|policies)\b/i,
 'law-or-regulation':/(\blegal\b|statut|Indian Penal|\bIPC\b|\bBNSS?\b|CrPC|Bharatiya|\bcourts?\b|\b[A-Z][A-Za-z]+ Act\b|\bthe Act\b|\blaws?\b(?! of))/
};
const reg=JSON.parse(readFileSync('private-data/data/nmc-learning-foundation-drafts.json','utf8'));
const prev=JSON.parse(readFileSync('private-data/data/nmc-admin-learner-preview.json','utf8'));
const subj=new Map(prev.items.map(i=>[i.objectiveVersionId,i.subjectId]));
const flags=[];
for(const r of reg.objectives){
 const id=r.objective.objectiveVersionId,t=r.wording;
 if(/Hilton/.test(t))continue;
 const reasons=Object.entries(RULES).filter(([k,re])=>re.test(t)&&!(k==='staging'&&(PRECLINICAL.has(subj.get(id))||/third-stage/i.test(t)))).map(([k])=>k);
 if(reasons.length)flags.push({objectiveVersionId:id,reasons});
}
flags.sort((a,b)=>a.objectiveVersionId.localeCompare(b.objectiveVersionId));
const doc={schemaVersion:1,contractId:'nmc-objective-guideline-flags-v1',status:'rule-draft',clinicalApproval:false,learnerActivation:false,
 method:'keyword rules v1 on objective wording (ops/nmc/build-objective-guideline-flags.js)',flags};
const res=validateObjectiveGuidelineFlags(doc,reg.objectives.map(r=>r.objective.objectiveVersionId));
if(process.argv[2]==='--write')writeFileSync('private-data/data/nmc-objective-guideline-flags.json',JSON.stringify(doc,null,1)+'\n');
console.log(JSON.stringify(res));
