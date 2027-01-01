// A future server-side display projection only; never an approval or a learner release gate.
// Current consent and registration are resolved at read time, not embedded in immutable learner records.
export function reviewerCredits({targetDigest,released,afterAnswer,visibility=true,reviewers=[]}={}){
 if(released!==true||afterAnswer!==true||visibility!==true||typeof targetDigest!=='string'||!targetDigest||!Array.isArray(reviewers))return [];
 return [...new Set(reviewers.filter(r=>r&&r.consented===true&&r.registrationVerified===true&&r.accepted===true&&r.withdrawn===false&&r.reviewDigest===targetDigest&&typeof r.displayName==='string'&&r.displayName.trim()).map(r=>r.displayName.trim()))];
}
