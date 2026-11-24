// AI-draft recall prompts: one short "check yourself" question per concept with the key points an answer must contain.
// Draft content only: not clinically reviewed, not learner-activated, not a mastery or retention measure.
export const RECALL_KINDS=Object.freeze(['recall','explain','apply']);
const ID=/^rp:[0-9a-f]{16}$/;
export function validateConceptRecallPrompts(doc,conceptIds){
 if(!doc||doc.contractId!=='nmc-concept-recall-prompts-v1'||doc.schemaVersion!==1)throw new Error('recall_prompts_contract');
 if(doc.status!=='ai-draft'||doc.clinicalApproval!==false||doc.learnerActivation!==false)throw new Error('recall_prompts_status');
 if(!Array.isArray(doc.prompts))throw new Error('recall_prompts_list');
 const known=new Set(conceptIds),ids=new Set(),per=new Map();
 for(const p of doc.prompts){
  if(!ID.test(p.promptId)||ids.has(p.promptId))throw new Error('recall_prompt_id');ids.add(p.promptId);
  if(!known.has(p.conceptId))throw new Error('recall_prompt_concept');
  for(const f of ['label','question','keyPoints'])if(typeof p[f]!=='string'||p[f].trim().length<3||p[f].length>600)throw new Error('recall_prompt_'+f);
  if(!RECALL_KINDS.includes(p.kind)||typeof p.guidelineSensitive!=='boolean')throw new Error('recall_prompt_kind');
  per.set(p.conceptId,(per.get(p.conceptId)||0)+1);
 }
 return {prompts:doc.prompts.length,concepts:per.size};
}
