// "Watch out" after a wrong answer: the concept's AI-drafted misconceptions and commonly confused
// concepts (with the discriminator). Admin-only while both layers are AI drafts (clinicalApproval false,
// learnerActivation false). Display only: never scores, never changes revision, mastery or Study Now,
// and never claims which misconception the learner holds.
export function conceptWatchIndex({ misconceptions, confusions }) {
  const index = new Map();
  const slot = (id) => { if (!index.has(id)) index.set(id, { misconceptions: [], confusable: [] }); return index.get(id); };
  for (const m of misconceptions?.misconceptions ?? []) {
    slot(m.conceptId).misconceptions.push({ misconceptionId: m.misconceptionId, misconception: m.misconception, correction: m.correction, kind: m.kind });
  }
  for (const p of confusions?.pairs ?? []) {
    slot(p.conceptIdA).confusable.push({ conceptId: p.conceptIdB, label: p.labelB, discriminator: p.discriminator });
    slot(p.conceptIdB).confusable.push({ conceptId: p.conceptIdA, label: p.labelA, discriminator: p.discriminator });
  }
  return index;
}

export function conceptWatchFor(index, conceptId, { max = 3 } = {}) {
  const hit = index?.get?.(String(conceptId));
  if (!hit || (!hit.misconceptions.length && !hit.confusable.length)) return null;
  return { contractId: 'concept-watch-v1', status: 'ai-draft', audience: 'admin-only', conceptId: String(conceptId),
    misconceptions: hit.misconceptions.slice(0, max), confusable: hit.confusable.slice(0, max) };
}
