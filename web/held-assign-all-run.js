// Pure guard for the held-review select-all run: the previewed parameters are
// snapshotted once, so changing a control mid-run cannot redirect later
// chunks to a reviewer (or subject/due date) that was never previewed.
export function snapshotAssignAllRun({subject, reviewerId, dueDays, previewKey}) {
  if (!reviewerId) throw Error('Choose a reviewer first');
  const days = Number(dueDays);
  if (previewKey !== JSON.stringify([subject, reviewerId, days])) {
    throw Error('Preview the select-all count for this subject, reviewer and due days first');
  }
  if (!Number.isInteger(days) || days < 1 || days > 30) throw Error('Due days must be 1 to 30');
  return Object.freeze({subject, reviewerId, dueDays: days});
}
export function assignAllChunkBody(run, after) {
  return {subject: run.subject, reviewerId: run.reviewerId, dueDays: run.dueDays, confirm: true, after};
}
export function assertAssignAllReceipt(run, receipt) {
  if (receipt?.contractId !== 'held-owner-assign-all-v1' || receipt.privateOnly !== true ||
      receipt.publishesToLearners !== false || receipt.subject !== run.subject ||
      receipt.reviewerId !== run.reviewerId) {
    throw Error('Assign-all receipt mismatch');
  }
}
