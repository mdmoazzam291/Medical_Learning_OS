// ADR-238: the Admin "Needs you now" list and the Content pipeline board.
// Pure and read-only: built from the owner dashboard, the alert list and three existing
// Admin routes (staged concept batches, the recalled release queue, recalled draft totals).
// A source that did not answer is named in `missing`; its counts are null, never 0.
import { buildAdminActionInbox } from './admin-action-inbox.js';

const count = value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
// The release queue lists at most this many Admin-preview versions (src/adapters/d1-recalled-release.js).
export const RELEASE_QUEUE_LIMIT = 500;
export const PIPELINE_LINKS = Object.freeze({
  questions: '/web/admin.html#admin-questions',
  foundation: '/web/admin.html#owner-foundation',
  reports: '/web/review.html'
});

function stagedBatches(staged) {
  if (staged?.contractId !== 'nmc-concept-staged-batches-v1' || !Array.isArray(staged.batches)) return null;
  const waiting = staged.batches.filter(batch => batch && !batch.acceptedAt).length;
  return { waiting, accepted: staged.batches.length - waiting };
}
function releaseQueue(queue) {
  if (queue?.contractId !== 'recalled-release-queue-v1' || !['ready', 'notChecked', 'imageNeedsReplacing'].every(key => Array.isArray(queue[key]))) return null;
  const listed = queue.ready.length + queue.notChecked.length + queue.imageNeedsReplacing.length;
  return { ready: queue.ready.length, notChecked: queue.notChecked.length, image: queue.imageNeedsReplacing.length, released: count(queue.releasedTotal), capped: listed >= RELEASE_QUEUE_LIMIT };
}
function draftTotal(drafts) {
  if (drafts?.contractId !== 'recalled-question-drafts-v1' || !Array.isArray(drafts.subjects)) return null;
  let total = 0;
  for (const row of drafts.subjects) { const n = count(Number(row?.total)); if (n === null) return null; total += n; }
  return total;
}

export function buildNeedsYouNow({ dashboard = null, alerts = null, staged = undefined, queue = undefined } = {}) {
  const inbox = buildAdminActionInbox(dashboard, { alerts });
  const items = inbox.actions.map(action => ({ kind: action.kind, label: action.label, count: action.count, href: action.href }));
  const missing = [...inbox.missing];
  const batches = staged === undefined ? undefined : stagedBatches(staged);
  if (batches === null) missing.push('concept batches');
  else if (batches?.waiting > 0) items.push({ kind: 'concept-batches', label: 'Concept batches waiting for you to accept', count: batches.waiting, href: PIPELINE_LINKS.foundation });
  const release = queue === undefined ? undefined : releaseQueue(queue);
  if (release === null) missing.push('recalled questions');
  else if (release?.ready > 0) items.push({ kind: 'recalled-ready', label: 'Recalled questions checked, not released', count: release.ready, atLeast: release.capped, href: PIPELINE_LINKS.questions });
  return { items, missing, asOf: inbox.asOf };
}

function stage(id, label, value, href, waiting, atLeast = false) {
  return { id, label, count: value ?? null, href, waiting, atLeast: atLeast && value !== null };
}
// The bottleneck is the waiting stage holding the most items; ties go to the earlier stage. None when nothing waits.
function withBottleneck(stream) {
  let worst = null;
  for (const item of stream.stages) if (item.waiting && item.count > 0 && (!worst || item.count > worst.count)) worst = item;
  return { ...stream, bottleneck: worst?.id || null };
}

export function buildContentPipeline({ dashboard = null, staged = null, queue = null, drafts = null } = {}) {
  const missing = [];
  const release = releaseQueue(queue), imported = draftTotal(drafts), batches = stagedBatches(staged);
  if (!release) missing.push('recalled release queue');
  if (imported === null) missing.push('recalled imports');
  if (!batches) missing.push('concept batches');
  const content = dashboard?.content || {};
  const open = count(content.openLearnerReports), closed = count(content.closedLearnerReports);
  if (open === null || closed === null) missing.push('learner reports');
  const q = PIPELINE_LINKS.questions;
  const streams = [
    { id: 'recalled', label: 'Recalled questions', stages: [
      stage('imported', 'Imported', imported, q, false),
      stage('not-checked', 'Waiting for your check', release?.notChecked, q, true, release?.capped),
      stage('image', 'Image needs replacing', release?.image, q, true, release?.capped),
      stage('ready', 'Checked, not released', release?.ready, q, true, release?.capped),
      stage('released', 'Released', release?.released, q, false)
    ] },
    { id: 'concept-batches', label: 'Concept batches', stages: [
      stage('staged', 'Staged', batches?.waiting, PIPELINE_LINKS.foundation, true),
      stage('accepted', 'Accepted', batches?.accepted, PIPELINE_LINKS.foundation, false)
    ] },
    { id: 'learner-reports', label: 'Learner reports', stages: [
      stage('open', 'Open', open, PIPELINE_LINKS.reports, true),
      stage('closed', 'Closed', closed, PIPELINE_LINKS.reports, false)
    ] }
  ].map(withBottleneck);
  return { streams, missing };
}
