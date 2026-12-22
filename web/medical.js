import { guestPage } from '/web/guest-view.js';
import { syncStudyResume } from '/web/study-resume.js';
import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudStudy } from '/src/adapters/cloud-study.js';
import { createCloudOwner } from '/src/adapters/cloud-owner.js';
import { cloudConfig } from '/web/cloud-config.js';
import { errorMonitor } from '/web/monitoring.js';
import { skeleton, stateBlock } from '/web/learner-states.js';
import { formatText, formatStem } from '/web/text-format.js';
import { busyAttrs, busyLabel, savedConfirmation } from '/web/feedback-states.js';
import { forecastStudyPanel } from '/web/learner-charts-view.js';
import { mountCharts } from '/web/chart-interaction.js';

const root = document.querySelector('#medical-app');
const notice = document.querySelector('#notice');
// Imported explanations can arrive already HTML-encoded (e.g. "&gt;200 ng/mL"); decode the basic entities once before escaping (ADR-210).
const decodeBasicEntities = text => String(text ?? '').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' }[e]));
const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escapeText = text => escape(decodeBasicEntities(text));
const auth = createSupabaseAuth({ ...cloudConfig });
const cloud = createCloudStudy({ ...cloudConfig, auth });
const owner = createCloudOwner({ ...cloudConfig, auth }); // ADR-202 Admin edit only; the server checks Admin
const requestedStudyNowValue = Number(new URLSearchParams(location.search).get('studyNow'));
let requestedStudyNowMinutes = [5, 10, 15, 20, 30, 60, 120].includes(requestedStudyNowValue) ? requestedStudyNowValue : null;
const requestedResumeId = new URLSearchParams(location.search).get('resume');
const requestedSummaryId = new URLSearchParams(location.search).get('summary');

let studyMinutes = 20;
try {
  const savedMinutes = Number(localStorage.getItem('mlos-study-duration-v1'));
  if ([5, 10, 15, 20, 30, 60, 120].includes(savedMinutes)) studyMinutes = savedMinutes;
} catch { /* A preference outage never blocks study. */ }

let state = {
  user: auth.currentUser(),
  loading: false,
  busy: false,
  busyAction: null,
  questions: [],
  questionsAvailable: false,
  progress: null,
  revision: null,
  forecast: null,
  revisionError: null,
  examReadiness: null,
  examReadinessError: null,
  session: null,
  sessionEntry: null,
  selectedOptionId: null,
  receipt: null,
  memoryJudgment: null,
  studyNowIntegrity: null,
  sessionSummary: null,
  summaryLoading: false,
  summaryError: null,
  error: null
};

function announce(message) {
  notice.textContent = message;
  notice.insertAdjacentHTML?.('beforeend', '<button class="notice-dismiss" type="button" data-dismiss-notice aria-label="Dismiss message">Dismiss</button>');
  notice.hidden = false;
}

notice.addEventListener?.('click', event => {
  if (!event.target.closest('[data-dismiss-notice]')) return;
  notice.hidden = true;
  notice.textContent = '';
  const destination = root.querySelector?.('.completion .primary, #answer-feedback-title, #study-entry-title');
  if (destination && !destination.matches('a[href], button, [tabindex]')) destination.setAttribute('tabindex', '-1');
  destination?.focus({ preventScroll: true });
});

function reportUnexpected(error, operation) {
  const status = Number(error?.status || 0);
  if (!status || status >= 500) {
    errorMonitor.capture(error, {
      component: 'medical-study',
      operation,
      code: error?.code || null,
      status: status || null
    });
  }
}

function safeMediaUrl(value) {
  try {
    const url = new URL(String(value ?? ''));
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

// ADR-216: every question or explanation image fits its column and opens larger on tap (the image
// itself, or this button for keyboard and screen-reader users).
const zoomButton = '<button type="button" class="text-button media-zoom" data-action="zoom-media">Open image larger</button>';
function openMediaViewer(img) {
  const src = img?.currentSrc || img?.src;
  if (!src || typeof document === 'undefined' || typeof document.createElement !== 'function') return;
  let viewer = document.querySelector('dialog.media-viewer');
  if (!viewer) {
    viewer = document.createElement('dialog');
    viewer.className = 'media-viewer';
    viewer.innerHTML = '<form method="dialog" class="media-viewer-bar"><button class="secondary" type="submit">Close</button></form><img class="media-viewer-image" alt="" referrerpolicy="no-referrer">';
    // A tap on the dark area around the image closes it, like the Close button and Escape.
    viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
    document.body.appendChild(viewer);
  }
  const big = viewer.querySelector('img');
  big.src = src;
  big.alt = img.alt || '';
  viewer.setAttribute('aria-label', (img.alt || 'Image') + ', larger');
  if (typeof viewer.showModal === 'function') viewer.showModal(); else viewer.setAttribute('open', '');
}

// ADR-201: recalled-question images are fetched with the signed-in session and shown from blob URLs.
const recalledImageCache = new Map();
function recalledImageSlots(questionVersionId, role, count) {
  const n = Number.isInteger(count) ? Math.min(count, 20) : 0;
  if (!questionVersionId || n < 1) return '';
  let out = '';
  for (let i = 0; i < n; i++) out += '<figure class="question-media"><img data-recalled-image data-qv="' + escape(questionVersionId) + '" data-role="' + role + '" data-pos="' + i + '" alt="' + (role === 'prompt' ? 'Question image ' : 'Explanation image ') + (i + 1) + '" decoding="async">' + zoomButton + '</figure>';
  return '<div class="question-media-list" aria-label="' + (role === 'prompt' ? 'Question images' : 'Explanation images') + '">' + out + '</div>';
}
function hydrateRecalledImages() {
  if (typeof root.querySelectorAll !== 'function') return;
  for (const img of root.querySelectorAll('img[data-recalled-image]')) {
    const key = img.dataset.qv + '|' + img.dataset.role + '|' + img.dataset.pos;
    const show = url => { if (img.isConnected) img.src = url; };
    const fail = () => { if (img.isConnected) img.closest('figure').innerHTML = '<div class="question-media-unavailable" role="status"><strong>Image unavailable.</strong><span>Try again later.</span></div>'; };
    let entry = recalledImageCache.get(key);
    if (!entry) {
      entry = cloud.recalledImage(img.dataset.qv, img.dataset.role, Number(img.dataset.pos)).then(blob => URL.createObjectURL(blob));
      entry.catch(() => recalledImageCache.delete(key));
      recalledImageCache.set(key, entry);
    }
    entry.then(show, fail);
  }
}

// UI round 4 U5: when the server knows an image's size, the browser reserves exactly that space before it loads.
function mediaSize(item) {
  const w = Number(item?.width), h = Number(item?.height);
  return Number.isSafeInteger(w) && Number.isSafeInteger(h) && w > 0 && h > 0 && w <= 20000 && h <= 20000 ? ' width="' + w + '" height="' + h + '"' : '';
}
function questionMedia(media) {
  if (!Array.isArray(media) || !media.length) return '';
  const items = media.map((item, index) => {
    const url = safeMediaUrl(item?.deliveryRef);
    const modality = escape(item?.modality || 'medical');
    const label = 'Medical ' + modality + ' image ' + (index + 1);
    if (!url) {
      return '<div class="question-media-unavailable" role="status"><strong>Image unavailable.</strong><span>This question requires a verified media delivery URL.</span></div>';
    }
    return '<figure class="question-media"><img src="' + escape(url) + '" alt="' + escape(label) + '"' + mediaSize(item) + ' loading="eager" decoding="async" referrerpolicy="no-referrer"><figcaption>' + modality + ' · blind first look</figcaption>' + zoomButton + '</figure>';
  }).join('');
  return '<div class="question-media-list" aria-label="Question media">' + items + '</div>';
}

function visualDetectionDescriptor(question) {
  const descriptor = question?.visualInteraction;
  if (descriptor?.schemaVersion !== 1 ||
      descriptor?.taskType !== 'detection' ||
      typeof descriptor?.mediaAssetVersionId !== 'string') {
    return null;
  }
  if (!Array.isArray(question?.media) ||
      !question.media.some(item => item?.mediaAssetVersionId === descriptor.mediaAssetVersionId)) {
    return null;
  }
  return descriptor;
}

function safeSourceLink(source) {
  if (!source?.url) return escape(source?.title || source?.sourceId || 'Source');
  try {
    const url = new URL(source.url);
    if (!['https:', 'http:'].includes(url.protocol)) return escape(source?.title || source?.sourceId || 'Source');
    return '<a href="' + escape(url.href) + '" target="_blank" rel="noopener noreferrer">' + escape(source?.title || source?.sourceId || 'Source') + ' ↗</a>';
  } catch {
    return escape(source?.title || source?.sourceId || 'Source');
  }
}

function canonicalTeachingFeedback(receipt) {
  const teaching = receipt?.teaching;
  const decision = receipt?.teachingDecision;
  if (receipt?.event?.correct !== false ||
      decision?.policyId !== 'post-answer-canonical-v1' ||
      decision?.teachingAction !== 'concise_explanation' ||
      teaching?.contractId !== 'grounded-teaching-output' ||
      teaching?.contractVersion !== '1' ||
      teaching?.renderStatus !== 'ready' ||
      teaching?.sourceMode !== 'canonical_fallback' ||
      teaching?.teachingAction !== 'concise_explanation' ||
      !Array.isArray(teaching?.claims) ||
      !teaching.claims.length) {
    return null;
  }

  const claimText = teaching.claims
    .filter(claim => claim?.role === 'explanation' && typeof claim?.text === 'string')
    .map(claim => '<p>' + escape(claim.text) + '</p>')
    .join('');
  if (!claimText) return null;

  const nextPrompt = typeof teaching.nextPrompt === 'string' && teaching.nextPrompt.trim()
    ? '<div class="memory-rating"><strong>Quick retrieval</strong><p>' + escape(teaching.nextPrompt) + '</p></div>'
    : '';

  return '<div class="grounded-teaching"><p class="card-label">Reviewed teaching</p><h2>' +
    escape(teaching.headline || 'Review the reasoning.') + '</h2>' + claimText + nextPrompt + '</div>';
}

// Admin-only AI-draft "watch out" block (concept-watch-v1); shown only when the server returns it.
function conceptWatchFeedback(receipt) {
  const w = receipt?.conceptWatch;
  if (receipt?.event?.correct !== false || w?.contractId !== 'concept-watch-v1' || w.audience !== 'admin-only') return '';
  const mis = (Array.isArray(w.misconceptions) ? w.misconceptions : []).map(m => '<li><strong>Common error:</strong> ' + escape(m.misconception) + '<br><strong>Instead:</strong> ' + escape(m.correction) + '</li>').join('');
  const conf = (Array.isArray(w.confusable) ? w.confusable : []).map(c => '<li><strong>Often confused with ' + escape(c.label) + ':</strong> ' + escape(c.discriminator) + '</li>').join('');
  if (!mis && !conf) return '';
  return '<div class="concept-watch"><p class="ai-draft-heading"><strong>Watch out</strong> <span class="ai-draft-badge">AI draft · Admin only</span></p><p class="muted">Not clinically reviewed. Not a diagnosis of your error.</p>' +
    (mis ? '<ul>' + mis + '</ul>' : '') + (conf ? '<ul>' + conf + '</ul>' : '') + '</div>';
}

// ADR-200: recalled-question teaching after an answer. Never names how the text was made.
// ADR-211: when the recalled teaching already gives the key point or why the answer is right, the long
// source explanation repeats it, so it starts collapsed as "Full explanation". Otherwise it shows as Reasoning.
function reasoningBlock(receipt) {
  const text = receipt.explanation || '';
  const t = receipt?.recalledTeaching;
  const summarised = t?.contractId === 'recalled-teaching-v1' && (t.keyPoint || t.whyCorrect);
  // ADR-227: the explanation keeps its structure (paragraphs, lists, tables, "Other options") via the safe formatter.
  if (summarised && text) return '<details class="full-explanation"><summary>Full explanation</summary>' + formatText(text) + '</details>';
  return '<div><h2>Reasoning</h2>' + formatText(text) + '</div>';
}

function recalledTeachingFeedback(receipt) {
  const t = receipt?.recalledTeaching;
  if (t?.contractId !== 'recalled-teaching-v1') return '';
  const opt = o => '<strong>' + escape((o.optionId || '').toUpperCase()) + (o.text ? '. ' + escapeText(o.text) : '') + '</strong>';
  const chosen = t.chosenWrong ? '<div class="recalled-chosen"><h3>Why your choice is wrong</h3><p>' + opt(t.chosenWrong) + (t.chosenWrong.whyWrong ? ' — ' + escapeText(t.chosenWrong.whyWrong) : '') + '</p></div>' : '';
  const others = (Array.isArray(t.otherOptions) ? t.otherOptions : []).filter(o => o.whyWrong).map(o => '<li>' + opt(o) + ' — ' + escapeText(o.whyWrong) + '</li>').join('');
  return '<div class="recalled-teaching"><p class="card-label">' + escape(t.label) + '</p><p class="muted">' + escape(t.keyNote) + '</p>' +
    (t.keyPoint ? '<p class="recalled-key-point"><strong>Key point:</strong> ' + escapeText(t.keyPoint) + '</p>' : '') + chosen +
    (t.whyCorrect ? '<p><strong>Why the answer is right:</strong> ' + escapeText(t.whyCorrect) + '</p>' : '') +
    (others ? '<details><summary>Other options</summary><ul>' + others + '</ul></details>' : '') +
    recalledImageSlots(receipt?.event?.questionVersionId, 'explanation', t.explanationImages) + '</div>';
}

// ADR-202: Admin edit sheet for an Admin-preview recalled question. Shown only when the server sends recalledEdit.
const TASK_TYPES = [['', 'Not set'], ['recall', 'Recall'], ['mechanism', 'Mechanism'], ['application', 'Application'], ['image_interpretation', 'Image interpretation'], ['calculation', 'Calculation'], ['management_next_step', 'Management / next step']];
function recalledEditSheet(receipt) {
  const d = receipt?.recalledEdit;
  if (!d || !Array.isArray(d.options)) return '';
  if (state.editSaved === d.questionId + '@' + d.version) return '<div class="recalled-edit">' + savedConfirmation(state.editMessage || '') + '</div>';
  const why = new Map((d.distractors || []).map(x => [x.option, x.whyWrong]));
  const field = (label, name, value, rows) => '<label>' + label + (rows ? '<textarea name="' + name + '" rows="' + rows + '">' + escape(value || '') + '</textarea>' : '<input name="' + name + '" value="' + escape(value || '') + '">') + '</label>';
  const check = state.recalledCheck?.questionVersionId === d.questionVersionId ? state.recalledCheck : (d.check || { checked: false });
  const history = state.recalledHistory?.questionId === d.questionId ? state.recalledHistory.versions : null;
  const checkBlock = '<div class="recalled-check"><p>' + (check.checked ? '<strong>You checked this version</strong>' + (check.at ? ' on ' + escape(new Date(check.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })) : '') + '.' : 'Not checked by you yet.') + '</p>' +
    '<button type="button" class="secondary" data-action="recalled-check" data-qv="' + escape(d.questionVersionId) + '" data-checked="' + (!check.checked) + '"' + (state.checkBusy ? ' disabled' : '') + '>' + (check.checked ? 'Remove my check' : "I've checked this version") + '</button>' +
    ' <button type="button" class="text-button" data-action="recalled-history" data-question-id="' + escape(d.questionId) + '">Version history</button>' +
    (history ? '<ol class="recalled-history">' + history.map(v => '<li>Version ' + escape(v.version) + ' · ' + escape(v.status === 'admin_preview' ? 'current (Admin preview)' : v.status) + ' · ' + escape(v.reason) + '</li>').join('') + '</ol>' : '') + '</div>';
  return checkBlock + recalledExplanationClearance(d) + recalledImageFlags(d) + '<details class="recalled-edit"' + (state.editOpen ? ' open' : '') + '><summary>Edit this question (Admin)</summary>' +
    '<form id="recalled-edit-form" data-question-id="' + escape(d.questionId) + '" data-version="' + escape(d.version) + '">' +
    '<p class="muted">Saves version ' + escape(d.version + 1) + ' for Admin preview. Learners see nothing until you release it.</p>' +
    field('Question', 'stem', d.stem, 4) +
    d.options.map(o => field('Option ' + escape(o.optionId.toUpperCase()), 'option:' + o.optionId, o.text, 0)).join('') +
    '<label>Answer key<select name="answerOptionId">' + d.options.map(o => '<option value="' + escape(o.optionId) + '"' + (o.optionId === d.answerOptionId ? ' selected' : '') + '>' + escape(o.optionId.toUpperCase()) + '</option>').join('') + '</select></label>' +
    field('Key point', 'keyPoint', d.keyPoint, 2) + field('Why the answer is right', 'whyCorrect', d.whyCorrect, 2) +
    d.options.map(o => field('Why ' + escape(o.optionId.toUpperCase()) + ' is wrong (leave empty for the key)', 'why:' + o.optionId, why.get(o.optionId), 2)).join('') +
    field('Explanation', 'explanation', d.explanation, 6) +
    explanationSourceFields(d.explanationSource) +
    '<label>Task type<select name="taskType">' + TASK_TYPES.map(([v, l]) => '<option value="' + v + '"' + ((d.taskType || '') === v ? ' selected' : '') + '>' + escape(l) + '</option>').join('') + '</select></label>' +
    '<label>Reason for the change (one line, required)<input name="reason" required minlength="10" maxlength="300"></label>' +
    '<button class="primary" type="submit"' + busyAttrs(state.editBusy) + '>' + busyLabel(state.editBusy, 'Save new version', 'Saving…') + '</button>' +
    (state.editError ? '<p role="alert">' + escape(state.editError) + '</p>' : '') + '</form></details>';
}

// ADR-220: where the explanation came from (Admin only; learners see nothing new). Third-party and unknown sources
// block release until the owner marks this version "explanation rewritten" or "permission recorded".
const SOURCE_KINDS = [['unknown', 'Unknown'], ['owner-written', 'Written by me'], ['ai-drafted', 'AI draft'], ['third-party', 'Third party (book, site, coaching platform)']];
const sourceKind = src => SOURCE_KINDS.some(([v]) => v === src?.kind) ? src.kind : 'unknown';
function explanationSourceFields(src) {
  const kind = sourceKind(src);
  const input = (label, name, value, max) => '<label>' + label + '<input name="' + name + '" maxlength="' + max + '" value="' + escape(value || '') + '"></label>';
  return '<fieldset class="recalled-source"><legend>Where the explanation came from</legend>' +
    '<label>Source<select name="sourceKind">' + SOURCE_KINDS.map(([v, l]) => '<option value="' + v + '"' + (kind === v ? ' selected' : '') + '>' + escape(l) + '</option>').join('') + '</select></label>' +
    input('Name (optional)', 'sourceName', src?.name, 120) + input('Link (optional, https)', 'sourceUrl', src?.url, 500) + input('Note (optional)', 'sourceNote', src?.note, 300) + '</fieldset>';
}
const CLEARANCE_TEXT = { explanation_rewritten: 'You marked the explanation as rewritten', permission_recorded: 'You recorded permission to use the explanation' };
function recalledExplanationClearance(d) {
  const kind = sourceKind(d.explanationSource);
  const label = SOURCE_KINDS.find(([v]) => v === kind)[1];
  if (kind === 'ai-drafted') return '<div class="recalled-source-status"><p>Explanation source: <span class="ai-draft-badge">AI draft</span></p></div>';
  if (kind === 'owner-written') return '<div class="recalled-source-status"><p>Explanation source: <strong>' + escape(label) + '</strong>.</p></div>';
  const saved = state.explanationClearance?.questionVersionId === d.questionVersionId ? state.explanationClearance : (d.explanationClearance || { clearance: null });
  const busy = state.clearanceBusy ? ' disabled' : '';
  const btn = (value, text) => '<button type="button" class="secondary" data-action="recalled-clearance" data-qv="' + escape(d.questionVersionId) + '" data-clearance="' + value + '"' + busy + '>' + text + '</button>';
  return '<div class="recalled-source-status"><p>Explanation source: <strong>' + escape(label) + '</strong>' + (d.explanationSource?.name ? ' (' + escape(d.explanationSource.name) + ')' : '') + '. ' +
    (saved.clearance ? escape(CLEARANCE_TEXT[saved.clearance]) + (saved.note ? ': ' + escapeText(saved.note) : '') + '.' : 'Optional: note whether you rewrote the explanation or have permission. This never blocks release.') + '</p>' +
    (saved.clearance ? btn('none', 'Remove mark') : '<label>Note (optional)<input data-clearance-note maxlength="300"></label> ' + btn('explanation_rewritten', 'Explanation rewritten') + ' ' + btn('permission_recorded', 'Permission recorded')) + '</div>';
}

// ADR-206/207: per-image "needs replacing" flag, replacement (any image type), and adding or removing images.
// Adding or removing saves a new Admin-preview version (ADR-202); learners see nothing until it is released.
const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';
function recalledImageFlags(d) {
  const images = Array.isArray(d.images) ? d.images : [];
  const flags = state.imageFlags || {};
  const busy = state.imageBusy ? ' disabled' : '';
  const row = im => {
    const flagged = Object.prototype.hasOwnProperty.call(flags, im.assetPath) ? flags[im.assetPath] : im.needsReplacing;
    const name = (im.role === 'prompt' ? 'Question image ' : 'Explanation image ') + (im.position + 1);
    return '<li><strong>' + escape(name) + '</strong> · ' + (flagged ? 'needs replacing — release is blocked' : 'OK to use') +
      ' <button type="button" class="secondary" data-action="recalled-image-flag" data-path="' + escape(im.assetPath) + '" data-flagged="' + (!flagged) + '"' + busy + '>' + (flagged ? 'Clear flag' : 'Needs replacing') + '</button>' +
      (im.sharedWith ? '<br><span class="muted">Also used in ' + escape(im.sharedWith) + ' other question' + (im.sharedWith === 1 ? '' : 's') + '. Upload replacement changes it there too; use "Replace only here" to change just this question.</span><br>' : '') +
      (flagged ? ' <label class="text-button">Upload replacement' + (im.sharedWith ? ' (everywhere)' : '') + '<input type="file" accept="' + IMAGE_ACCEPT + '" data-replace-image="' + escape(im.assetPath) + '" hidden></label>' : '') +
      (im.sharedWith ? ' <label class="text-button">Replace only here<input type="file" accept="' + IMAGE_ACCEPT + '" data-replace-here="' + im.role + ':' + im.position + '" hidden></label>' : '') +
      ' <button type="button" class="text-button" data-action="recalled-image-remove" data-role="' + im.role + '" data-pos="' + im.position + '"' + busy + '>Remove</button></li>';
  };
  const add = (role, label) => '<label class="secondary action-link">' + label + '<input type="file" accept="' + IMAGE_ACCEPT + '" data-add-image="' + role + '" hidden></label>';
  return '<div class="recalled-image-flags" data-question-id="' + escape(d.questionId) + '" data-version="' + escape(d.version) + '"><p class="muted">Images (Admin). JPEG, PNG, WebP or GIF (GIFs play), up to 5 MB. Mark any image that is someone else\'s artwork or carries a watermark; it cannot be released until replaced. Adding or removing an image saves a new version.</p>' +
    (images.length ? '<ul>' + images.map(row).join('') + '</ul>' : '<p>No images yet.</p>') +
    '<p>' + add('prompt', 'Add image to question') + ' ' + add('explanation', 'Add image to explanation') + '</p></div>';
}

function currentImageLists() {
  const imgs = state.receipt?.recalledEdit?.images || [];
  return { prompt: imgs.filter(i => i.role === 'prompt').map(i => i.assetPath), explanation: imgs.filter(i => i.role === 'explanation').map(i => i.assetPath) };
}

async function saveImageLists(images, reason) {
  const d = state.receipt?.recalledEdit;
  if (!d) return;
  const r = await owner.recalledEdit({ questionId: d.questionId, baseVersion: d.version, reason, changes: { images } });
  state.editSaved = d.questionId + '@' + d.version;
  state.editMessage = 'New version ' + r.version + '. Open the question again to see it; your check mark applies per version.';
  announce('Saved. ' + state.editMessage);
}

async function addImage(input) {
  const file = input.files?.[0];
  const role = input.dataset.addImage;
  if (!file || state.imageBusy || !['prompt', 'explanation'].includes(role)) return;
  state.imageBusy = true; render();
  try {
    const stored = await owner.uploadRecalledImage(null, file);
    const lists = currentImageLists();
    if (lists[role].includes(stored.assetPath)) { announce('That image is already there.'); }
    else {
      lists[role] = [...lists[role], stored.assetPath];
      await saveImageLists(lists, role === 'prompt' ? 'Owner added an image to the question' : 'Owner added an image to the explanation');
    }
  } catch (error) { announce(EDIT_ERRORS[error.code] || 'Image not added (' + (error.code || 'error') + ').'); }
  state.imageBusy = false; render();
}

async function replaceHere(input) {
  const file = input.files?.[0];
  const [role, posText] = String(input.dataset.replaceHere).split(':');
  const pos = Number(posText);
  if (!file || state.imageBusy || !['prompt', 'explanation'].includes(role)) return;
  state.imageBusy = true; render();
  try {
    const stored = await owner.uploadRecalledImage(null, file);
    const lists = currentImageLists();
    if (lists[role].includes(stored.assetPath)) announce('That image is already in this question.');
    else {
      lists[role] = lists[role].map((p, i) => (i === pos ? stored.assetPath : p));
      await saveImageLists(lists, role === 'prompt' ? 'Owner replaced a question image in this question only' : 'Owner replaced an explanation image in this question only');
    }
  } catch (error) { announce(EDIT_ERRORS[error.code] || 'Image not replaced (' + (error.code || 'error') + ').'); }
  state.imageBusy = false; render();
}

async function removeImage(button) {
  if (state.imageBusy) return;
  const role = button.dataset.role; const pos = Number(button.dataset.pos);
  state.imageBusy = true; render();
  try {
    const lists = currentImageLists();
    lists[role] = lists[role].filter((_, i) => i !== pos);
    await saveImageLists(lists, role === 'prompt' ? 'Owner removed an image from the question' : 'Owner removed an image from the explanation');
  } catch (error) { announce(EDIT_ERRORS[error.code] || 'Not saved (' + (error.code || 'error') + ').'); }
  state.imageBusy = false; render();
}

async function toggleImageFlag(button) {
  if (state.imageBusy) return;
  state.imageBusy = true; render();
  try {
    const r = await owner.recalledImageFlag({ assetPath: button.dataset.path, flagged: button.dataset.flagged === 'true' });
    state.imageFlags = { ...(state.imageFlags || {}), [r.assetPath]: r.needsReplacing };
    announce(r.needsReplacing ? 'Marked as needs replacing. Release is blocked for questions using it.' : 'Flag cleared.');
  } catch (error) { announce('Not saved (' + (error.code || 'error') + ').'); }
  state.imageBusy = false; render();
}

async function replaceImage(input) {
  const file = input.files?.[0];
  if (!file || state.imageBusy) return;
  state.imageBusy = true; render();
  try {
    await owner.uploadRecalledImage(input.dataset.replaceImage, file);
    state.imageFlags = { ...(state.imageFlags || {}), [input.dataset.replaceImage]: false };
    recalledImageCache.clear();
    announce('Image replaced. Reload the question to see it.');
  } catch (error) { announce('Replacement not saved (' + (error.code || 'error') + ').'); }
  state.imageBusy = false; render();
}

function signedOut() {
  return guestPage('study', location.pathname + location.search);
}

function openSessionBlock() {
  const o = state.openSession;
  if (!o?.sessionId || state.loading) return '';
  const where = o.total ? 'Question ' + Math.min(o.position + 1, o.total) + ' of ' + o.total : 'In progress';
  return '<section class="panel study-open-session" aria-labelledby="study-open-title"><h2 id="study-open-title">Continue where you left off.</h2><p>' + escape(where) + '. Finish it to start a new session.</p><a class="primary action-link" href="/web/medical.html?resume=' + encodeURIComponent(o.sessionId) + '">Continue session →</a></section>';
}

function overview() {
  const p = state.progress;
  const revision = state.revision;
  const nextDue = revision?.nextDueAt
    ? new Date(revision.nextDueAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    : null;
  const hasWork = Boolean(revision && (revision.dueCount || revision.unseenCount));
  const noContent = !state.loading && state.questionsAvailable && revision && !hasWork && state.questions.length === 0;
  const heading = state.busy ? 'Opening your session…' : state.loading ? 'Finding your next step…'
    : noContent ? 'Questions are being prepared.'
    : (state.error === 'mfa_required' || state.revisionError === 'mfa_required') ? 'Finish two-factor sign-in.' : !state.questionsAvailable ? 'Study temporarily unavailable.' : !revision ? 'Schedule temporarily unavailable.'
      : revision.dueCount ? revision.dueCount + ' due now'
        : revision.unseenCount ? 'Build on something new.' : 'Your scheduled reviews are up to date.';
  const description = noContent ? 'No reviewed questions are published yet. Your sessions, mistakes and revision will appear here once they are.' : !state.questionsAvailable ? 'Reviewed questions could not be loaded. Reload Study to try again.' : !revision ? 'The medical QBank still works. Browse reviewed questions while your revision schedule is unavailable.'
    : (revision.dueCount ? 'Review due items, repair mistakes and learn new concepts.' : nextDue ? 'Next scheduled review: ' + nextDue + '.' : 'No scheduled review yet.') +
      (revision.unseenCount ? ' ' + revision.unseenCount + ' unseen published question' + (revision.unseenCount === 1 ? ' is' : 's are') + ' available for new learning.' : '');
  const durationPicker = hasWork && !state.loading
    ? '<fieldset class="duration-picker"><legend>How much uninterrupted time do you have?</legend><div class="duration-options">' + [5, 10, 15, 20, 30, 60, 120].map(minutes => '<button type="button" data-action="duration" data-minutes="' + minutes + '" aria-pressed="' + (studyMinutes === minutes) + '" ' + (state.busy ? 'disabled' : '') + '>' + minutes + ' min</button>').join('') + '</div></fieldset>' : '';
  const action = state.loading ? skeleton('next-step', 'Reading your saved progress and review schedule…')
    : !state.questionsAvailable ? '<button class="primary" type="button" data-action="reload">Reload Study →</button>' : hasWork ? '<button class="primary" type="button" data-action="study-now" data-minutes="' + studyMinutes + '"' + busyAttrs(state.busy && state.busyAction === 'study-now', state.busy) + '>' + busyLabel(state.busy && state.busyAction === 'study-now', 'Open ' + studyMinutes + ' min session →', 'Opening…') + '</button><p class="muted">Continue unfinished work if available; otherwise start a recommended session. Future reviews stay on their schedule.</p>'
      : noContent ? '<a class="primary action-link" href="/web/nmc-catalogue.html">Explore the NMC curriculum →</a>'
      : '<a class="primary action-link" href="#question-browser" data-action="browse-questions">Browse reviewed questions →</a>';
  // ADR-213: what happened, Retry (unless the main card already offers it), and where to go instead.
  const mfaPending = state.error === 'mfa_required' || state.revisionError === 'mfa_required';
  const failure = (state.error || mfaPending) ? stateBlock({
    title: mfaPending ? 'Finish two-factor sign-in.' : 'Study could not open.',
    detail: mfaPending ? 'Enter the 6-digit code from your authenticator app to continue. Your saved answers are unchanged.' : 'Your session did not start, usually because of a brief connection problem. Your saved answers are unchanged.',
    retry: state.questionsAvailable ? { action: 'reload', label: 'Reload Study', disabled: state.busy } : null,
    links: [{ href: '/', label: 'Go to Home →' }, { href: '/web/library.html', label: 'Open Library →' }],
    className: 'study-entry-error'
  }) : '';
  const list = state.questions.map((q, index) =>
    '<article><span class="number">' + String(index + 1).padStart(2, '0') + '</span><div><p class="card-label">Reviewed question</p><h3>' + escape(q.stem) + '</h3></div></article>'
  ).join('');
  const exam = state.examReadiness;
  const examPanel = '<aside class="panel study-exam-link"><h2>Practice the exam flow.</h2><p>' + (exam ? exam.eligibleUniqueQuestions + ' / ' + exam.requiredUniqueQuestions + ' unique reviewed questions ready.' : 'Exam readiness is temporarily unavailable.') + '</p><a class="text-button" href="/web/exam.html">Open Exam Mode →</a><details><summary>Full-mock content readiness</summary><p>' + (exam ? exam.ready ? 'Enough questions are ready for a full mock.' : exam.shortage + ' more distinct published questions are required before a full mock can start.' : 'The QBank and Study Now remain available.') + '</p><p class="muted">Practice questions may not match the real exam’s subject mix.</p></details></aside>';
  const content = state.loading ? skeleton('metrics') : !state.questionsAvailable ? '' : '<div class="metrics study-snapshot"><div><strong>' + (p?.attempts ?? '—') + '</strong><span>Saved attempts</span></div><div><strong>' + (p?.correct ?? '—') + '</strong><span>Correct</span></div><div><strong>' + state.questions.length + '</strong><span>Reviewed questions</span></div></div>' + (!p ? '<p class="muted">Progress totals are temporarily unavailable. Your saved answers are unchanged.</p>' : '') +
    '<div class="study-library-layout"><section id="question-browser" class="panel"><h2 tabindex="-1" id="question-browser-title">Reviewed QBank</h2><p>Browse without starting a session. Open a QBank session to work through up to 15 reviewed questions; an unfinished session continues first.</p><button class="secondary" type="button" data-action="start"' + busyAttrs(state.busy && state.busyAction === 'start', state.busy || !state.questions.length) + '>' + busyLabel(state.busy && state.busyAction === 'start', 'Open QBank session →', 'Opening…') + '</button><details class="question-browser-list"' + (!hasWork ? ' open' : '') + '><summary>Browse ' + state.questions.length + ' reviewed question' + (state.questions.length === 1 ? '' : 's') + '</summary><div class="question-list">' + (list || '<div class="empty"><h3>No published medical questions.</h3><p>Draft and in-review content are excluded.</p></div>') + '</div></details></section>' + examPanel + '</div>';
  return '<main id="main" class="account-page study-entry-page"><div class="study-entry-topbar"><a class="text-button" href="/">← Home</a><div><a class="text-button" href="/web/vault.html">Vault</a><a class="text-button" href="/web/library.html">Notes / Graph</a><a class="text-button" href="/web/account.html">Account</a></div></div><div class="page-heading"><div><span class="eyebrow">STUDY</span><h1>Your study workspace.</h1><p>One session at a time, with your answers saved as you go.</p></div></div><section class="panel study-entry-card" aria-labelledby="study-entry-title" aria-busy="' + (state.loading || state.busy) + '"><h2 id="study-entry-title"' + (state.loading && !state.busy ? ' class="mlos-sr-only"' : '') + '>' + escape(heading) + '</h2>' + (!state.loading && !state.busy ? '<p>' + escape(description) + '</p>' : '') + durationPicker + action + (state.loading ? '' : '<small>Due reviews show what to revisit, not how well you know it.</small>') + '</section>' + (state.loading ? '' : forecastStudyPanel(state.forecast)) + openSessionBlock() + failure + content + '</main>';
}

function completionSummary() {
  if (state.summaryLoading) return skeleton('results', 'Loading your session results…');
  const s = state.sessionSummary;
  if (!s || s.sessionId !== state.session?.sessionId) {
    return stateBlock({ title: 'Your results did not load.', detail: 'Your session and answers are saved. Only this summary is missing.', retry: { action: 'retry-summary', label: 'Retry session results' }, links: [{ href: '/#study-next', label: 'Plan my next session →' }] });
  }
  const concepts = s.concepts.filter(c => c.incorrectCount > 0);
  const repairs = concepts.length
    ? '<h2>Concepts to revisit</h2><p>These concepts had an incorrect answer in this session.</p><ul>' + concepts.map(c => '<li><a class="concept-revisit" href="/web/vault.html?concept=' + encodeURIComponent(c.conceptId) + '&returnSession=' + encodeURIComponent(s.sessionId) + '"><span>' + escape(c.label) + '</span><span aria-hidden="true">→</span></a></li>').join('') + '</ul>'
    : '<p>No incorrect answers in this session. Delayed retrieval is still needed to test retention.</p>';
  const r = s.revision;
  const schedule = s.representations?.['concise-practice'] && !s.representations.original
    ? '<p>Concise practice is saved separately. Full original questions determine review timing.</p>'
    : !r.available
    ? '<p>Revision timing is temporarily unavailable. Your answers remain saved.</p>'
    : r.dueNowCount
      ? '<p>' + r.dueNowCount + ' session item' + (r.dueNowCount === 1 ? ' is' : 's are') + ' due for review now.</p>'
      : r.nextDueAt
        ? '<p>Next review: ' + escape(new Date(r.nextDueAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })) + '.</p>'
        : '<p>No review time is available for these session items yet.</p>';
  return '<div class="session-results"><div class="results-evidence"><h2>This session</h2><div class="metrics"><div><strong>' + s.answeredCount + ' / ' + s.selectedCount + '</strong><span>Answered</span></div><div><strong>' + s.correctCount + '</strong><span>Correct</span></div><div><strong>' + s.incorrectCount + '</strong><span>Incorrect</span></div></div>' +
    (s.representations?.['concise-practice'] ? '<p>' + s.representations['concise-practice'] + ' concise practice answer(s); ' + s.representations.original + ' full original answer(s).</p>' : '') +
    (s.unansweredCount ? '<p>' + s.unansweredCount + ' selected question' + (s.unansweredCount === 1 ? ' was' : 's were') + ' left unanswered.</p>' : '') + repairs +
    '</div><aside class="next-revision"><h2>Your next revision</h2>' + schedule + (r.available && r.missingCount ? '<p>Some answered items do not yet have a review time.</p>' : '') +
    '<p class="muted">Choose your time and check all due reviews on Home.</p><a class="primary action-link" href="/#study-next">Plan my next session →</a></aside></div><p class="muted results-note">Session accuracy is observed performance, not mastery. Review times reflect full original questions.</p>';
}

function studyView() {
  const session = state.session;
  if (!session) return overview();
  if (session.resumePending || session.resumeUnavailable) {
    // ADR-216: shaped like the question column it stands in for, at the same width.
    return '<main id="main" class="account-page study-active-page study-resume-page"><h1>Return to study</h1>' + (session.resumePending
      ? '<section class="panel study">' + skeleton('question', 'Opening your saved session…') + '</section>'
      : stateBlock({ title: 'Your saved session could not be opened.', detail: 'Your saved answers are unchanged. This is usually a brief connection problem.', retry: { action: 'retry-resume', label: 'Retry saved session' }, links: [{ href: '/web/medical.html', label: 'Open Study →' }] })) + '</main>';
  }
  if (session.summaryPending || session.summaryUnavailable) {
    return '<main id="main" class="account-page"><h1>Session results</h1>' + (session.summaryPending
      ? '<section class="panel">' + skeleton('results', 'Loading saved session…') + '</section>'
      : stateBlock({ title: 'Your results did not load.', detail: 'Your answers are saved, but this page could not confirm that the session finished.', retry: { action: 'retry-summary', label: 'Retry session results' }, links: [{ href: '/web/medical.html', label: 'Open Study →' }] })) + '</main>';
  }
  if (session.closed) {
    const integrity = state.studyNowIntegrity?.latestRecommendation;
    const sameStudyNowSession = integrity?.sessionId === session.sessionId;
    const integrityCopy = sameStudyNowSession
      ? integrity.evidenceChainComplete
        // ADR-213: learner wording; the evidence flags stay on data attributes for checks, not in the text.
        ? '<div class="memory-rating" data-study-now-chain="complete" data-hosted-evidence="' + (integrity.hostedM05cGateSatisfied === true) + '"><strong>Every answer is saved and scheduled.</strong><p class="muted">Each question Study Now picked for this session has your saved answer and its next review time.</p></div>'
        : '<div class="memory-rating" data-study-now-chain="incomplete"><strong>Your answers are saved.</strong><p class="muted">Some review times for this session are still being updated. Nothing you need to do.</p></div>'
      : '';
    const completionLabel = state.sessionSummary?.completedAllSelected === true ? 'MEDICAL SESSION COMPLETE' : 'MEDICAL SESSION CLOSED';
    return '<main id="main" class="account-page"><a class="text-button" href="/web/account.html">← Account</a><section class="panel completion"><span class="eyebrow">' + completionLabel + '</span><h1>Your session is saved.</h1>' + completionSummary() + integrityCopy + '<button class="text-button results-back" data-action="reload">Browse medical QBank →</button></section></main>';
  }
  if (!session.question) {
    return '<main id="main" class="account-page"><a class="text-button" href="/web/medical.html">← Study</a><h1>Question unavailable.</h1>' + stateBlock({ title: 'This question cannot be shown right now.', detail: 'It may have been withdrawn or updated. Your other answers are saved.', links: [{ href: '/web/medical.html', label: 'Open Study →' }, { href: '/', label: 'Go to Home →' }] }) + '</main>';
  }

  const q = session.question;
  const visualDetection = visualDetectionDescriptor(q);
  const receipt = state.receipt || session.receipt || null;
  const selected = receipt?.selectedOptionId || state.selectedOptionId;
  const answered = Boolean(receipt);
  const memoryJudgment = state.memoryJudgment || session.memoryJudgment || null;
  const options = q.options.map((option, index) => {
    let cls = 'option';
    if (answered && option.optionId === receipt.answerOptionId) cls += ' correct';
    const chosen = option.optionId === selected;
    if (answered && chosen && receipt.event?.correct === false) cls += ' chosen-incorrect';
    return '<label class="' + cls + '"><input type="radio" name="answer" value="' + escape(option.optionId) + '" ' + (chosen ? 'checked' : '') + ' ' + (answered || state.busy ? 'disabled' : '') + '><span class="option-letter">' + String.fromCharCode(65 + index) + '</span><span>' + escapeText(option.text) + '</span>' + (answered && option.optionId === receipt.answerOptionId ? '<b>' + (chosen ? 'Your answer · Correct answer' : 'Correct answer') + '</b>' : answered && chosen ? '<b>Your answer</b>' : '') + '</label>';
  }).join('');

  const memoryPrompt = answered
    ? memoryJudgment
      ? '<div class="memory-rating"><strong>Recall rating saved: ' + escape(memoryJudgment.ratingLabel) + '</strong><p class="muted">Optional, and separate from whether your answer was correct.</p></div>'
      : '<details class="memory-rating recall-disclosure"><summary>Optional recall rating</summary><strong>How did recall feel before seeing the answer?</strong><p class="muted">Optional. It does not change your score or block Next.</p><div class="button-row">' + [[1, 'Again'], [2, 'Hard'], [3, 'Good'], [4, 'Easy']].map(([rating, label]) => '<button class="secondary" type="button" data-action="memory-rating" data-rating="' + rating + '" ' + (state.busy ? 'disabled' : '') + '>' + label + '</button>').join('') + '</div></details>'
    : '';

  const primaryConceptId = q.conceptId || q.conceptLinks?.find(link => link?.role === 'primary')?.conceptId || null;
  const recommendationContext = session.recommendationContext || null;
  const recommendationCopy = {
    'mistake-repair': {
      label: 'Mistake repair',
      detail: 'Study Now selected this because the latest prior answer was incorrect and the review was due.'
    },
    'due-revision': {
      label: 'Due revision',
      detail: 'Study Now selected this because its scheduled review was due.'
    },
    'new-learning': {
      label: 'New learning',
      detail: 'Study Now selected this as unseen published material after due work fit your available time.'
    }
  };
  const recommendationReason = recommendationCopy[recommendationContext?.reason] ? recommendationContext.reason : null;
  const recommendationBanner = answered && recommendationReason
    ? '<details class="study-reason"><summary>Why Study Now sent this: ' + escape(recommendationCopy[recommendationReason].label) + '</summary><p class="muted">' + escape(recommendationCopy[recommendationReason].detail) + '</p></details>'
    : '';
  const vaultParams = primaryConceptId ? new URLSearchParams({ concept: primaryConceptId }) : null;
  if (vaultParams && answered) {
    vaultParams.set('returnSession', session.sessionId);
    vaultParams.set('correctionTargetType', 'question_version');
    vaultParams.set('correctionTargetId', q.questionVersionId);
  }
  if (vaultParams && answered && recommendationReason) {
    vaultParams.set('from', 'study-now');
    vaultParams.set('reason', recommendationReason);
  }
  const vaultLink = vaultParams
    ? '<a class="secondary action-link concept-handoff" href="/web/vault.html?' + vaultParams.toString() + '">' + (recommendationReason ? 'Review concept / add private correction →' : 'Open concept / add private correction →') + '</a>'
    : '';
  const canonicalTeaching = answered ? canonicalTeachingFeedback(receipt) : null;
  const cueCopy = answered ? (receipt?.revisionCues || session.revisionCues || []).map(c => '<details><summary>Quick revision cue (does not count as an answer)</summary><p>' + formatStem(c.stem) + '</p></details>').join('') : '';
  const answerExplanation = answered
    ? (receipt?.worthReviewing === true ? '<div class="worth-reviewing" role="note"><strong>Worth reviewing.</strong> You felt sure, but this answer was wrong. These are the errors most worth fixing.</div>' : '') + recalledTeachingFeedback(receipt) + (canonicalTeaching || (
        reasoningBlock(receipt)
      ) + conceptWatchFeedback(receipt))
    : '';
  const visualEvidence = answered && receipt?.visualDetection
    ? '<div class="visual-evidence-status"><strong>Image answer saved.</strong><span>Your image answer is saved with this question.</span></div>'
    : '';
  const feedback = answered
    ? '<section class="answer-feedback' + (state.revealPending ? ' reveal' : '') + '" aria-labelledby="answer-feedback-title"><div class="answer-outcome ' + (receipt.event?.correct ? 'answer-correct' : 'answer-incorrect') + '"><h2 id="answer-feedback-title" tabindex="-1">' + (receipt.event?.correct ? 'Correct.' : 'Incorrect. Review the reasoning.') + '</h2><p>Your answer is recorded. Continue when you are ready.</p></div><div class="explanation">' + answerExplanation + '<details class="answer-sources"><summary>Sources' + (Array.isArray(receipt.sources) && receipt.sources.length ? ' (' + receipt.sources.length + ')' : '') + '</summary><p>' + (Array.isArray(receipt.sources) && receipt.sources.length ? receipt.sources.map(safeSourceLink).join(' · ') : 'No source links returned.') + '</p></details>' + visualEvidence + '</div><div class="feedback-context">' + recommendationBanner + vaultLink + '</div>' + memoryPrompt + '<div class="study-continue"><button class="primary" type="button" data-action="next"' + busyAttrs(state.busy && state.busyAction === 'next', state.busy) + '>' + busyLabel(state.busy && state.busyAction === 'next', session.position + 1 >= session.total ? 'Finish session →' : 'Next question →', 'Loading…') + '</button><small>Recall rating is optional.</small></div></section>'
    : '<div class="study-check-bar"><button class="primary" type="submit"' + busyAttrs(state.busy, !selected) + '>' + busyLabel(state.busy, 'Check answer →', 'Checking…') + '</button></div>';
  // ADR-200 step 6: report a problem with this question version (existing learner reports → Admin triage).
  const REPORT_KINDS = [['incorrect', 'Answer key or explanation is wrong'], ['ambiguous', 'More than one answer fits'], ['outdated', 'Out of date (guidance changed)'], ['missing_context', 'Something is missing (for example an image)'], ['other', 'Other']];
  const reportBlock = answered && primaryConceptId
    ? '<details class="question-report"' + (state.reportOpen === q.questionVersionId ? ' open' : '') + '><summary>Report a problem with this question</summary>' + (state.reported === q.questionVersionId
      ? '<p role="status">Report sent. Thank you.</p>'
      : '<form id="question-report-form" data-target-id="' + escape(q.questionVersionId) + '" data-concept-id="' + escape(primaryConceptId) + '"><label>What is wrong?<select name="reportKind" required>' + REPORT_KINDS.map(([v, l]) => '<option value="' + v + '">' + escape(l) + '</option>').join('') + '</select></label><label>Details (optional)<textarea name="details" maxlength="4000" rows="3"></textarea></label><button class="secondary" type="submit" ' + (state.reporting ? 'disabled' : '') + '>Send report</button>' + (state.reportError ? '<p class="muted" role="alert">' + escape(state.reportError) + '</p>' : '') + '</form>') + '</details>'
    : '';
  // ADR-200: recalled questions show their "Recalled · exam year" label before answering (same rule as recalledLabel).
  const recalled = q.provenance?.kind === 'recalled_pyq' && typeof q.provenance.evidence === 'string' && /^Recalled\b/.test(q.provenance.evidence) ? q.provenance.evidence : null;
  const taskLabel = visualDetection ? 'Image question' : recalled ? escape(recalled) : 'Medical QBank';
  const taskNote = visualDetection
    ? '<p class="visual-task-note">Image question. Look at the image first, then choose the best answer.</p>'
    : '';

  // The page CSP blocks style attributes, so the fill width comes from a class in 5% steps.
  const pct = session.total ? Math.round(((session.position + 1) / session.total) * 20) * 5 : 0;
  const entryLabel = { new: 'New recommended session', resumed: 'Continuing saved session', saved: 'Saved session', opened: 'Session opened' }[state.sessionEntry] || 'Study session';
  const repLabel = q.representation === 'concise-practice' ? 'Concise practice · adapted from original' : 'Original question';
  return '<main id="main" class="account-page study-active-page"><h1 class="mlos-sr-only">Study session in progress</h1><div class="study-progress-bar"><a class="text-button" href="/web/medical.html">← Study overview</a><div class="study-progress-meta"><span class="study-progress-count">Question ' + (session.position + 1) + ' of ' + session.total + '</span><div class="study-progress-track" aria-hidden="true"><span class="study-progress-fill progress-width-' + pct + '"></span></div></div><span class="card-label study-task-tag">' + taskLabel + '</span></div><section class="panel study">' + taskNote + '<form id="medical-answer-form"' + (answered ? ' class="study-answered"' : '') + ' data-attempt-key="' + escape(session.sessionId + ':' + session.position + ':' + q.questionVersionId) + '"><div class="study-question">' + questionMedia(q.media) + recalledImageSlots(q.questionVersionId, 'prompt', q.recalledImages?.prompt) + '<fieldset ' + (answered || state.busy ? 'disabled' : '') + '><legend>' + formatStem(q.stem) + '</legend><div class="options">' + options + '</div></fieldset></div>' + feedback + (cueCopy ? '<div class="study-cues">' + cueCopy + '</div>' : '') + '</form>' + reportBlock + (answered ? recalledEditSheet(receipt) : '') + '<div class="study-meta-footer">' + (q.representation === 'concise-practice' ? '<p class="card-label study-representation">' + repLabel + '</p>' : '') + '<p class="muted">' + escape(entryLabel) + '</p></div></section></main>';
}

function render() {
  if (!state.user) root.innerHTML = signedOut();
  else root.innerHTML = state.session ? studyView() : overview();
  state.revealPending = false;
  if (state.user && !state.session) mountCharts(root);
  if (state.user && state.session) hydrateRecalledImages();
  if (state.user && state.session) syncStudyResume({ userId: state.user.id, session: state.session, summaryShown: Boolean(state.sessionSummary) });
}

async function loadOverview() {
  if (new URLSearchParams(location.search).has('summary') || new URLSearchParams(location.search).has('resume')) {
    const url = new URL(location.href);
    url.searchParams.delete('summary');
    url.searchParams.delete('resume');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  state = { ...state, loading: true, error: null, session: null, sessionEntry: null, selectedOptionId: null, receipt: null, memoryJudgment: null, studyNowIntegrity: null };
  render();
  try {
    const session = await auth.getSession();
    if (!session?.user) {
      state = { ...state, user: null, loading: false };
      render();
      return;
    }
    // An unfinished session is always offered, whatever is published (a failure only hides the banner).
    if (typeof cloud.openSession === 'function') cloud.openSession().then(r => { state.openSession = r?.session || null; render(); }, () => { state.openSession = null; });
    const [questionRead, progressRead] = await Promise.allSettled([cloud.questions('all'), cloud.progress()]);
    if (questionRead.status === 'rejected') throw questionRead.reason;
    const questions = questionRead.value;
    const progress = progressRead.status === 'fulfilled' ? progressRead.value : null;
    if (progressRead.status === 'rejected') reportUnexpected(progressRead.reason, 'load_progress');
    let revision = null;
    let revisionError = null;
    try {
      revision = await cloud.due(15);
    } catch (error) {
      reportUnexpected(error, 'load_revision_due');
      revisionError = error.code || error.message || 'revision_unavailable';
    }
    // ADR-236: reviews coming up. A failure only hides the panel.
    const forecast = typeof cloud.forecast === 'function' ? await cloud.forecast(14).catch(error => { reportUnexpected(error, 'load_review_forecast'); return null; }) : null;
    let examReadiness = null;
    let examReadinessError = null;
    try {
      examReadiness = await cloud.examSimulatorReadiness('neet-pg:2026@1');
    } catch (error) {
      reportUnexpected(error, 'load_exam_readiness');
      examReadinessError = error.code || error.message || 'exam_readiness_unavailable';
    }
    state = {
      ...state,
      user: auth.currentUser() || session.user,
      loading: false,
      questions: Array.isArray(questions?.questions) ? questions.questions : [],
      questionsAvailable: true,
      progress,
      revision,
      revisionError,
      forecast,
      examReadiness,
      examReadinessError,
      error: null
    };
  } catch (error) {
    reportUnexpected(error, 'load_overview');
    state = { ...state, loading: false, questions: [], questionsAvailable: false, progress: null, revision: null, forecast: null, error: error.code || error.message || 'medical_qbank_unavailable' };
  }
  render();
}

async function loadSessionSummary(sessionId, restore = false) {
  state = { ...state, summaryLoading: true, summaryError: null, sessionSummary: null };
  if (restore) state.session = { sessionId, summaryPending: true };
  render();
  try {
    const summary = await cloud.sessionSummary(sessionId);
    if (summary?.contractId !== 'study-session-summary-v1' || summary.sessionId !== sessionId) throw new Error('session_summary_invalid');
    if (restore && !summary.closed) {
      state.session = await cloud.session(sessionId);
      state.receipt = state.session.receipt || null;
      state.memoryJudgment = state.session.memoryJudgment || null;
    } else if (restore) {
      state.session = { sessionId, closed: true, total: summary.selectedCount };
    }
    if (state.session?.sessionId === sessionId) state.sessionSummary = summary;
  } catch (error) {
    reportUnexpected(error, 'load_session_summary');
    state.summaryError = error.code || error.message || 'session_summary_unavailable';
    if (restore) state.session = { sessionId, summaryUnavailable: true };
  }
  state.summaryLoading = false;
  render();
}

async function loadResumedSession(sessionId) {
  state = { ...state, session: { sessionId, resumePending: true }, receipt: null, selectedOptionId: null, memoryJudgment: null, error: null };
  render();
  try {
    const session = await cloud.session(sessionId);
    if (session?.sessionId !== sessionId) throw new Error('session_resume_invalid');
    state = { ...state, session, sessionEntry: 'saved', receipt: session.receipt || null, selectedOptionId: session.receipt?.selectedOptionId || null, memoryJudgment: session.memoryJudgment || null };
    if (session.closed) {
      const url = new URL(location.href);
      url.searchParams.delete('resume');
      url.searchParams.set('summary', sessionId);
      history.replaceState(null, '', url.pathname + url.search + url.hash);
      await loadSessionSummary(sessionId);
    }
  } catch (error) {
    reportUnexpected(error, 'load_resumed_session');
    state = { ...state, session: { sessionId, resumeUnavailable: true }, receipt: null, selectedOptionId: null };
  }
  render();
}

function retainSessionRoute(session) {
  if (!session?.sessionId || !/^[a-zA-Z0-9-]{1,160}$/.test(session.sessionId)) return;
  const url = new URL(location.href);
  url.searchParams.delete('studyNow');
  url.searchParams.delete('summary');
  url.searchParams.set('resume', session.sessionId);
  history.replaceState(null, '', url.pathname + url.search);
}

async function startStudyNow(availableMinutes) {
  if (state.busy) return;
  state.busy = true;
  state.busyAction = 'study-now';
  state.error = null;
  render();
  try {
    const result = await cloud.studyNow(availableMinutes, 50);
    if (!result.session) {
      state.busy = false;
      announce(result.plan?.preparation?.fallbackReason === 'unmapped-goal-requirements'
        ? 'There are no published questions available for general practice in this Study Now window. Exam-goal mappings are still pending; no exam suitability has been inferred.'
        : result.plan?.preparation?.status === 'configured' ? 'No reviewed questions match your preparation goals in this Study Now window. Check Library coverage or choose Explore all knowledge in Library. Your saved revision history is kept.' : result.plan?.preparation?.status === 'invalid-profile' ? 'Your saved preparation goals need updating in Account before focused Study Now can start.' : 'Nothing is currently recommended inside this Study Now window. Future reviews were not pulled early.');
      await loadOverview();
      return;
    }
    state = {
      ...state,
      busy: false,
      session: result.session,
      sessionEntry: result.plan?.resumedExisting === true ? 'resumed' : result.plan?.resumedExisting === false ? 'new' : 'opened',
      selectedOptionId: result.session.receipt?.selectedOptionId || null,
      receipt: result.session.receipt || null,
      memoryJudgment: result.session.memoryJudgment || null,
      error: null
    };
    retainSessionRoute(result.session);
    if (result.plan?.preparation?.fallbackReason === 'unmapped-goal-requirements' && result.plan?.resumedExisting === false) {
      announce('This session uses published general-practice questions while reviewed exam-goal mappings are unavailable. It does not establish suitability for NEET-PG or INI-CET.');
    }
    if (result.plan?.resumedExisting === true) {
      announce(result.session.receipt
        ? 'Resumed your unfinished Study Now session. This question was already answered earlier; review the saved feedback, then finish or continue.'
        : 'Resumed your unfinished Study Now session.');
    }
  } catch (error) {
    reportUnexpected(error, 'start_study_now');
    state = { ...state, busy: false, error: error.code || error.message || 'study_now_failed' };
    announce('Study Now could not start. Check your connection, then try again.');
  }
  render();
}

async function startSession() {
  if (state.busy) return;
  state.busy = true;
  state.busyAction = 'start';
  state.error = null;
  render();
  try {
    const session = await cloud.start({ limit: 15, filter: 'all' });
    state = {
      ...state,
      busy: false,
      session,
      sessionEntry: 'opened',
      selectedOptionId: session.receipt?.selectedOptionId || null,
      receipt: session.receipt || null,
      memoryJudgment: session.memoryJudgment || null,
      error: null
    };
    retainSessionRoute(session);
  } catch (error) {
    reportUnexpected(error, 'start_session');
    state = { ...state, busy: false, error: error.code || error.message || 'study_start_failed' };
    announce('The session could not start. Check your connection, then try again.');
  }
  render();
}

async function answerCurrent() {
  const session = state.session;
  const optionId = state.selectedOptionId;
  if (!session || !optionId || state.busy) return;
  const requestId = 'medical:' + session.sessionId + ':' + session.position;
  // Experimental confidence (beta prompt from answer-confidence-beta.js), sent with the answer itself.
  const confidence = document.querySelector('#medical-answer-form input[name="answer-confidence"]:checked')?.value || undefined;
  state.busy = true;
  state.busyAction = 'check';
  render();
  try {
    const visualDetection = visualDetectionDescriptor(session.question);
    let receipt;
    if (visualDetection) {
      const result = await cloud.visualDetection(session.sessionId, {
        requestId,
        position: session.position,
        optionId,
        mediaAssetVersionId: visualDetection.mediaAssetVersionId,
        helpUsed: false,
        interventionRef: null
      });
      receipt = result.attemptReceipt;
      if (!receipt?.event?.eventId || !result?.visualReceipt?.eventId) {
        throw new Error('visual_detection_receipt_invalid');
      }
    } else {
      receipt = await cloud.answer(session.sessionId, {
        requestId,
        position: session.position,
        optionId,
        confidence
      });
      if (receipt?.answerConfidence) {
        window.dispatchEvent(new CustomEvent('mlos:answer-confidence', { detail: receipt.answerConfidence }));
      }
    }
    // ADR-228: the answer reveal eases in once, on the first render after Check answer, not on later re-renders.
    state = { ...state, busy: false, receipt, memoryJudgment: null, error: null, revealPending: true };
    await refreshProgressAfterWrite('Answer saved.');
  } catch (error) {
    reportUnexpected(error, visualDetectionDescriptor(session?.question) ? 'record_visual_detection' : 'record_answer');
    state = { ...state, busy: false, error: error.code || error.message || 'answer_write_failed' };
    announce('Your answer was not saved yet. Your choice is kept, so tap Check answer again; it will not be counted twice.');
  }
  render();
  if (state.receipt) document.querySelector('#answer-feedback-title')?.focus?.();
}

async function refreshProgressAfterWrite(confirmation) {
  try {
    state.progress = await cloud.progress();
  } catch (error) {
    reportUnexpected(error, 'refresh_progress_after_write');
    // The canonical write was already acknowledged. A projection read cannot
    // turn that receipt into a failed answer or session transition.
    announce(confirmation + ' Progress totals are temporarily unavailable.');
  }
}

async function recordMemoryRating(rating) {
  const attemptId = state.receipt?.event?.eventId;
  if (!attemptId || state.memoryJudgment || state.busy) return;
  state.busy = true;
  state.busyAction = 'rate';
  render();
  try {
    const memoryJudgment = await cloud.memoryJudgment(attemptId, rating);
    state = { ...state, busy: false, memoryJudgment, error: null };
    announce('Memory signal saved: ' + memoryJudgment.ratingLabel + '.');
  } catch (error) {
    reportUnexpected(error, 'record_memory_judgment');
    state = { ...state, busy: false, error: error.code || error.message || 'memory_judgment_failed' };
    announce('Your recall rating was not saved. You can continue without it.');
  }
  render();
}

async function nextQuestion() {
  const session = state.session;
  if (!session || !state.receipt || state.busy) return;
  state.busy = true;
  state.busyAction = 'next';
  render();
  try {
    const next = await cloud.next(session.sessionId, session.position);
    state = {
      ...state,
      busy: false,
      session: next,
      selectedOptionId: next.receipt?.selectedOptionId || null,
      receipt: next.receipt || null,
      memoryJudgment: next.memoryJudgment || null,
      error: null
    };
    // Resume/write notices describe the previous cursor, not the new item.
    notice.textContent = '';
    notice.hidden = true;
    if (next.closed) {
      const summaryUrl = new URL(location.href);
      summaryUrl.searchParams.delete('resume');
      summaryUrl.searchParams.set('summary', next.sessionId);
      history.replaceState(null, '', summaryUrl.pathname + summaryUrl.search + summaryUrl.hash);
      await loadSessionSummary(next.sessionId);
      await refreshProgressAfterWrite('Session complete.');
      try {
        state.studyNowIntegrity = await cloud.studyNowIntegrity();
      } catch (error) {
        reportUnexpected(error, 'load_study_now_integrity');
        state.studyNowIntegrity = null;
      }
    }
  } catch (error) {
    reportUnexpected(error, 'advance_session');
    state = { ...state, busy: false, error: error.code || error.message || 'study_advance_failed' };
    announce('The next question did not load. Tap the button again; nothing is lost.');
  }
  render();
}

root.addEventListener('change', event => {
  const input = event.target.closest('input[name="answer"]');
  if (!input || state.receipt || state.busy) return;
  state.selectedOptionId = input.value;
  render();
});

async function sendQuestionReport(form) {
  if (state.reporting) return;
  const data = new FormData(form);
  const targetId = form.dataset.targetId;
  state.reporting = true; state.reportError = null; state.reportOpen = targetId; render();
  try {
    await cloud.reportContentIssue({ conceptId: form.dataset.conceptId, targetType: 'question_version', targetId,
      reportKind: String(data.get('reportKind') || ''), details: String(data.get('details') || '').trim() || null, shareCorrection: false });
    state.reported = targetId; announce('Report sent. Thank you.');
  } catch (error) {
    if (error.code === 'learner_content_report_already_submitted') { state.reported = targetId; announce('You already reported this kind of problem for this question.'); }
    else { reportUnexpected(error, 'report_question'); state.reportError = 'The report was not sent. Try again.'; announce(state.reportError); }
  }
  state.reporting = false; render();
}

const EDIT_ERRORS = { recalled_edit_stale: 'Someone saved a newer version. Reload the question and edit again.', recalled_edit_no_change: 'Nothing changed.', recalled_edit_reason_invalid: 'Give a one-line reason of 10–300 characters.', recalled_edit_not_editable: 'This question can no longer be edited here.', recalled_edit_image_flagged: 'That image is marked needs replacing; replace it first.', recalled_edit_images_invalid: 'At most 6 images each for question and explanation.', recalled_image_type_mismatch: 'Use a JPEG, PNG, WebP or GIF file.', recalled_image_size_invalid: 'The file must be 5 MB or smaller.', recalled_edit_explanation_source_invalid: 'Check the explanation source: a link must start with https:// and each field fits on one line.' };
async function saveRecalledEdit(form) {
  if (state.editBusy) return;
  const data = new FormData(form);
  const val = k => String(data.get(k) ?? '');
  const orNull = k => val(k).trim() ? val(k) : null;
  const key = val('answerOptionId');
  const changes = {
    stem: val('stem'), explanation: val('explanation'), answerOptionId: key, keyPoint: orNull('keyPoint'), whyCorrect: orNull('whyCorrect'), taskType: val('taskType') || null,
    options: [...form.querySelectorAll('[name^="option:"]')].map(i => ({ optionId: i.name.slice(7), text: i.value })),
    distractors: [...form.querySelectorAll('[name^="why:"]')].map(i => ({ option: i.name.slice(4), whyWrong: i.value })).filter(x => x.option !== key && x.whyWrong.trim()),
    explanationSource: { kind: val('sourceKind') || 'unknown', name: orNull('sourceName')?.trim() ?? null, url: orNull('sourceUrl')?.trim() ?? null, note: orNull('sourceNote')?.trim() ?? null }
  };
  state.editBusy = true; state.editError = null; state.editOpen = true; render();
  try {
    const r = await owner.recalledEdit({ questionId: form.dataset.questionId, baseVersion: Number(form.dataset.version), reason: val('reason').trim(), changes });
    state.editSaved = form.dataset.questionId + '@' + form.dataset.version;
    state.editMessage = 'New version ' + r.version + ' (changed: ' + r.changed.join(', ') + '). It shows the next time this question opens.';
    announce('Saved. ' + state.editMessage);
  } catch (error) {
    state.editError = EDIT_ERRORS[error.code] || 'Not saved (' + (error.code || 'error') + ').';
    announce(state.editError);
  }
  state.editBusy = false; render();
}

root.addEventListener('submit', event => {
  if (event.target.id === 'recalled-edit-form') { event.preventDefault(); saveRecalledEdit(event.target); return; }
  if (event.target.id === 'question-report-form') { event.preventDefault(); sendQuestionReport(event.target); return; }
  if (event.target.id !== 'medical-answer-form') return;
  event.preventDefault();
  answerCurrent();
});

// ADR-203: the Admin's own "I've checked this" mark (publishes nothing) and version history.
async function toggleRecalledCheck(button) {
  if (state.checkBusy) return;
  state.checkBusy = true; render();
  try {
    state.recalledCheck = await owner.recalledCheck({ questionVersionId: button.dataset.qv, checked: button.dataset.checked === 'true' });
    announce(state.recalledCheck.checked ? 'Marked as checked by you.' : 'Your check was removed.');
  } catch (error) {
    announce(error.code === 'recalled_check_stale' ? 'A newer version exists. Reload the question.' : 'Not saved (' + (error.code || 'error') + ').');
  }
  state.checkBusy = false; render();
}
// ADR-220: the Admin's own clearance of a third-party or unknown explanation on this version.
async function setExplanationClearance(button) {
  if (state.clearanceBusy) return;
  const clearance = button.dataset.clearance === 'none' ? null : button.dataset.clearance;
  const note = button.closest('.recalled-source-status')?.querySelector('[data-clearance-note]')?.value.trim() || null;
  state.clearanceBusy = true; render();
  try {
    const r = await owner.recalledExplanationClearance(clearance && note ? { questionVersionId: button.dataset.qv, clearance, note } : { questionVersionId: button.dataset.qv, clearance });
    state.explanationClearance = { questionVersionId: r.questionVersionId, clearance: r.clearance, note: r.note };
    announce(r.clearance ? 'Marked.' : 'Mark removed.');
  } catch (error) {
    announce(error.code === 'recalled_explanation_clearance_stale' ? 'A newer version exists. Reload the question.' : 'Not saved (' + (error.code || 'error') + ').');
  }
  state.clearanceBusy = false; render();
}
async function loadRecalledHistory(button) {
  try { const h = await owner.recalledHistory(button.dataset.questionId); state.recalledHistory = { questionId: h.questionId, versions: h.versions }; }
  catch (error) { announce('History unavailable (' + (error.code || 'error') + ').'); }
  render();
}

root.addEventListener('change', event => {
  const input = event.target.closest?.('input[data-replace-image]');
  if (input) { replaceImage(input); return; }
  const add = event.target.closest?.('input[data-add-image]');
  if (add) { addImage(add); return; }
  const here = event.target.closest?.('input[data-replace-here]');
  if (here) replaceHere(here);
});

root.addEventListener('click', event => {
  const tappedImage = event.target.closest?.('.study .question-media img[src]');
  if (tappedImage) { openMediaViewer(tappedImage); return; }
  const target = event.target.closest('[data-action]');
  if (!target) return;
  event.preventDefault();
  if (target.dataset.action === 'zoom-media') { openMediaViewer(target.closest('figure')?.querySelector('img')); return; }
  if (target.dataset.action === 'recalled-check') { toggleRecalledCheck(target); return; }
  if (target.dataset.action === 'recalled-history') { loadRecalledHistory(target); return; }
  if (target.dataset.action === 'recalled-clearance') { setExplanationClearance(target); return; }
  if (target.dataset.action === 'recalled-image-flag') { toggleImageFlag(target); return; }
  if (target.dataset.action === 'recalled-image-remove') { removeImage(target); return; }
  if (target.dataset.action === 'browse-questions') {
    const browser = root.querySelector('.question-browser-list');
    if (browser) browser.open = true;
    root.querySelector('#question-browser')?.scrollIntoView({ block: 'start' });
    root.querySelector('#question-browser-title')?.focus({ preventScroll: true });
  }
  if (target.dataset.action === 'duration') {
    const minutes = Number(target.dataset.minutes);
    if (state.busy || ![5, 10, 15, 20, 30, 60, 120].includes(minutes)) return;
    studyMinutes = minutes;
    try { localStorage.setItem('mlos-study-duration-v1', String(minutes)); } catch { /* Optional preference. */ }
    render();
  }
  if (target.dataset.action === 'start') startSession();
  if (target.dataset.action === 'study-now') startStudyNow(Number(target.dataset.minutes));
  if (target.dataset.action === 'memory-rating') recordMemoryRating(Number(target.dataset.rating));
  if (target.dataset.action === 'next') nextQuestion();
  if (target.dataset.action === 'retry-resume') loadResumedSession(state.session.sessionId);
  if (target.dataset.action === 'retry-summary') loadSessionSummary(state.session.sessionId, !state.session.closed);
  if (target.dataset.action === 'reload') loadOverview();
});

async function bootstrap() {
  if (!state.user) {
    render();
    return;
  }
  const hasRestore = /^[a-zA-Z0-9-]{1,160}$/.test(requestedSummaryId || '') || /^[a-zA-Z0-9-]{1,160}$/.test(requestedResumeId || '');
  if (hasRestore) {
    try {
      const authenticated = await auth.getSession();
      state.user = authenticated?.user || null;
    } catch (error) { reportUnexpected(error, 'restore_auth'); state.user = null; }
    if (!state.user) { render(); return; }
  } else await loadOverview();
  if (requestedSummaryId && /^[a-zA-Z0-9-]{1,160}$/.test(requestedSummaryId) && state.user) {
    const summaryUrl = new URL(location.href);
    summaryUrl.searchParams.set('summary', requestedSummaryId);
    history.replaceState(null, '', summaryUrl.pathname + summaryUrl.search + summaryUrl.hash);
    await loadSessionSummary(requestedSummaryId, true);
    return;
  }
  if (requestedResumeId && /^[a-zA-Z0-9-]{1,160}$/.test(requestedResumeId) && state.user) {
    const url = new URL(location.href);
    url.searchParams.set('resume', requestedResumeId);
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    await loadResumedSession(requestedResumeId);
    return;
  }
  if (requestedStudyNowMinutes && state.user && !state.session) {
    const minutes = requestedStudyNowMinutes;
    requestedStudyNowMinutes = null;
    const nextUrl = new URL(location.href);
    nextUrl.searchParams.delete('studyNow');
    history.replaceState(null, '', nextUrl.pathname + nextUrl.search + nextUrl.hash);
    await startStudyNow(minutes);
  }
}

render();
bootstrap();
