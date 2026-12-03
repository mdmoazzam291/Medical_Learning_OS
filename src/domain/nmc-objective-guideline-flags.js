// Objectives whose correct answer depends on documents that change over time (guidelines, programmes, law, staging systems).
// A "check against current guidance" marker only: not a clinical review, not learner-activated.
export const GUIDELINE_FLAG_REASONS=Object.freeze(['dose-or-regimen','criteria-or-cut-off','staging','national-programme-or-guidance','law-or-regulation']);
export function validateObjectiveGuidelineFlags(doc,objectiveVersionIds){
 if(!doc||doc.contractId!=='nmc-objective-guideline-flags-v1'||doc.schemaVersion!==1)throw new Error('guideline_flags_contract');
 if(doc.status!=='rule-draft'||doc.clinicalApproval!==false||doc.learnerActivation!==false)throw new Error('guideline_flags_status');
 if(!Array.isArray(doc.flags))throw new Error('guideline_flags_list');
 const known=new Set(objectiveVersionIds),seen=new Set(),by={};
 for(const f of doc.flags){
  if(!known.has(f.objectiveVersionId)||seen.has(f.objectiveVersionId))throw new Error('guideline_flag_objective');seen.add(f.objectiveVersionId);
  if(!Array.isArray(f.reasons)||!f.reasons.length||f.reasons.some(r=>!GUIDELINE_FLAG_REASONS.includes(r))||new Set(f.reasons).size!==f.reasons.length)throw new Error('guideline_flag_reason');
  for(const r of f.reasons)by[r]=(by[r]||0)+1;
 }
 return {objectives:doc.flags.length,reasons:by};
}
