// Only schema presence is cached. Never cache an authorization decision.
const ready=new WeakSet();
export async function accessEnabled(db){
 if(ready.has(db))return true;
 const row=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='private_review_access'").first();
 if(row)ready.add(db);
 return !!row;
}
export const heldWithdrawals=async db=>await accessEnabled(db)?'effective_held_withdrawals':'recalled_held_review_withdrawals';
export const originalEvents=async db=>await accessEnabled(db)?'effective_original_events':'original_draft_review_events';
export async function headExpr(db,lane){
 if(!await accessEnabled(db))return '0';
 return `coalesce((SELECT max(id) FROM private_review_access WHERE lane='${lane}' AND assignment_id=a.id),0)`;
}
