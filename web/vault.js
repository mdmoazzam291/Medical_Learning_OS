import { guestPage } from '/web/guest-view.js';
import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudStudy } from '/src/adapters/cloud-study.js';
import { cloudConfig } from '/web/cloud-config.js';
import { errorMonitor } from '/web/monitoring.js';
import { createVaultDrafts } from '/web/vault-drafts.js';
import { renderCanonicalNote, renderNoteOutline } from '/web/canonical-note-reader.js';
import { busyAttrs, busyLabel, savedConfirmation } from '/web/feedback-states.js';
import { stateBlock } from '/web/learner-states.js';

const root = document.querySelector('#vault-app');
const notice = document.querySelector('#notice');
const escape = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const auth = createSupabaseAuth({ ...cloudConfig });
const cloud = createCloudStudy({ ...cloudConfig, auth });
const drafts = createVaultDrafts({ root, onChange: count => {
  const status = root.querySelector('[data-vault-draft-count]');
  if (status) {
    status.hidden = count === 0;
    const message = count + ' unsaved draft' + (count === 1 ? '' : 's') + ' in this page. Return to the concept to save. Reloading or leaving can lose unsaved work.';
    if (status.textContent !== message) status.textContent = message;
  }
} });
window.addEventListener('beforeunload', event => {
  if (!drafts.hasDrafts()) return;
  event.preventDefault();
  event.returnValue = '';
});
const initialParams = new URLSearchParams(location.search);
const returnSessionParam = initialParams.get('returnSession');
const returnSessionId = /^[a-zA-Z0-9-]{1,160}$/.test(returnSessionParam || '') ? returnSessionParam : null;
const initialConceptId = initialParams.get('concept');
const allowedCorrectionTargetTypes = new Set(['canonical_note', 'question_version']);
const correctionTargetTypeParam = initialParams.get('correctionTargetType');
const correctionTargetIdParam = initialParams.get('correctionTargetId');
const initialCorrectionTarget =
  initialConceptId &&
  allowedCorrectionTargetTypes.has(correctionTargetTypeParam) &&
  /^[a-zA-Z0-9:_@.\-]{1,180}$/.test(correctionTargetIdParam || '')
    ? {
        conceptId: initialConceptId,
        targetType: correctionTargetTypeParam,
        targetId: correctionTargetIdParam
      }
    : null;
const allowedEntryReasons = new Set(['mistake-repair', 'due-revision', 'new-learning']);
const initialEntryReason = allowedEntryReasons.has(initialParams.get('reason')) ? initialParams.get('reason') : null;
const initialEntryContext = initialParams.get('from') === 'study-now' && initialConceptId && initialEntryReason
  ? { source: 'study-now', conceptId: initialConceptId, reason: initialEntryReason }
  : null;

// ADR-217: the concept list and the note sit side by side from 1280px wide; below that the list
// is a collapsible block above the note that starts closed and closes again when a concept is picked.
const VAULT_SIDE_BY_SIDE = '(min-width: 1280px)';

let state = {
  user: auth.currentUser(),
  loading: false,
  concepts: [],
  catalogVersion: null,
  selectedConceptId: initialConceptId,
  entryContext: initialEntryContext,
  correctionTarget: initialCorrectionTarget,
  detail: null,
  conceptBrowserOpen: window.matchMedia(VAULT_SIDE_BY_SIDE).matches,
  searchQuery: '',
  searchResults: null,
  busy: false,
  // ADR-228: which form is waiting for the server, and which one was just saved.
  busyForm: null,
  saved: null,
  error: null
};

function submitButton(cls, key, idle, working = 'Saving…') {
  const mine = state.busyForm === key;
  return '<button class="' + cls + '" type="submit"' + busyAttrs(mine, state.busy) + '>' + busyLabel(mine, idle, working) + '</button>';
}

function savedFor(key, detail) {
  return state.saved === key ? savedConfirmation(detail) : '';
}

function announce(message) {
  notice.textContent = message;
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.className = 'notice-dismiss';
  dismiss.textContent = 'Dismiss';
  dismiss.setAttribute('aria-label', 'Dismiss message');
  dismiss.addEventListener('click', () => {
    notice.hidden = true;
    root.querySelector('#concept-title')?.focus({ preventScroll: true });
  });
  notice.append(dismiss);
  notice.hidden = false;
}

function reportUnexpected(error, operation) {
  const status = Number(error?.status || 0);
  if (!status || status >= 500) {
    errorMonitor.capture(error, {
      component: 'neural-vault',
      operation,
      code: error?.code || null,
      status: status || null
    });
  }
}

function signedOut() {
  return guestPage('vault', location.pathname + location.search + location.hash);
}

function conceptButton(concept) {
  const selected = concept.conceptId === state.selectedConceptId;
  return '<button type="button" class="vault-concept-button' + (selected ? ' selected' : '') + '" aria-pressed="' + selected + '" data-action="select-concept" data-concept-id="' + escape(concept.conceptId) + '"' + (state.busy ? ' disabled' : '') + '><strong>' + escape(concept.label) + '</strong><span>' + escape((concept.subjectTags || []).join(' · ') || 'Concept') + '</span>' + conceptCounts(concept) + '</button>';
}

// Visual brief 0b: hide zero counts and name the reviewed note in learner words.
function conceptCounts(concept) {
  const parts = [];
  if (concept.annotationCount) parts.push(concept.annotationCount + ' personal item' + (concept.annotationCount === 1 ? '' : 's'));
  if (concept.correctionCount) parts.push(concept.correctionCount + ' correction' + (concept.correctionCount === 1 ? '' : 's'));
  if (concept.canonicalNote) parts.push('reviewed note');
  return parts.length ? '<small>' + parts.join(' · ') + '</small>' : '';
}

function canonicalSection(detail) {
  const note = detail?.canonicalNote;
  if (!note) {
    return '<section id="reviewed-note" class="panel vault-reading" aria-labelledby="reviewed-note-title"><p class="card-label">Reviewed note</p><h2 id="reviewed-note-title" tabindex="-1">No reviewed note is published yet.</h2><p>Your personal notes are available below. Reviewed content will appear here when it is published.</p></section>';
  }
  const rendered = renderCanonicalNote(note.bodyMarkdown, {idPrefix:'vault-note-'+note.noteVersionId});
  return '<section id="reviewed-note" class="panel vault-reading" aria-labelledby="reviewed-note-title"><p class="card-label">Reviewed note</p><h2 id="reviewed-note-title" tabindex="-1">' + escape(note.title) + '</h2><div class="canonical-note-reader">' + renderNoteOutline(rendered.sections) + rendered.html + '</div><details class="vault-provenance"><summary>Published version details</summary><p class="muted">Version ' + note.version + ' · immutable ' + escape(note.contentSha256.slice(0, 12)) + '…</p></details></section>';
}

function annotationCard(annotation) {
  const anchorLabel = {
    current: 'Written against the current reviewed note',
    'canonical-updated': 'Reviewed note updated since you wrote this',
    'anchor-unavailable': 'The note version this was written against is unavailable',
    unanchored: 'Concept-linked · unanchored'
  }[annotation.anchorState] || 'Concept-linked';
  return '<article class="vault-note"><form data-field-errors data-form="update-note" data-annotation-id="' + escape(annotation.annotationId) + '" data-revision="' + annotation.revision + '"><label>Your note<textarea aria-label="Your note" name="bodyMarkdown" maxlength="20000" required>' + escape(annotation.bodyMarkdown) + '</textarea></label><div class="vault-note-meta"><span>Revision ' + annotation.revision + '</span><span>' + escape(anchorLabel) + '</span></div><div class="vault-actions">' + submitButton('secondary', 'note:' + annotation.annotationId, 'Save changes') + '<button class="danger-outline" type="button" data-action="delete-note" data-annotation-id="' + escape(annotation.annotationId) + '" ' + (state.busy ? 'disabled' : '') + '>Delete</button></div>' + savedFor('note:' + annotation.annotationId) + '</form></article>';
}

function correctionStateLabel(annotation) {
  return {
    current: 'Target version is still current',
    'canonical-updated': 'Reviewed note changed after you wrote this correction',
    'question-retired': 'This question version has since been retired',
    'target-unavailable': 'The original target is no longer available'
  }[annotation.targetState] || 'Private correction target';
}

function reportForm({ targetType, targetId, correctionAnnotationId = null }) {
  const shareControl = correctionAnnotationId
    ? '<label class="review-attestation"><input type="checkbox" name="shareCorrection"> Include my private correction text in this report.</label>'
    : '';
  return '<form data-field-errors data-form="content-report" data-target-type="' + escape(targetType) + '" data-target-id="' + escape(targetId) + '" data-correction-annotation-id="' + escape(correctionAnnotationId || '') + '">' +
    '<label>Why might the shared content need review?<select name="reportKind" required>' +
      '<option value="incorrect">Possibly incorrect</option>' +
      '<option value="outdated">Possibly outdated</option>' +
      '<option value="ambiguous">Ambiguous</option>' +
      '<option value="missing_context">Missing context</option>' +
      '<option value="other">Other</option>' +
    '</select></label>' +
    '<label>Optional details<textarea name="details" maxlength="4000" placeholder="Optional. Explain what should be checked."></textarea></label>' +
    shareControl +
    submitButton('secondary', 'report:' + targetType + ':' + targetId, 'Report a possible error in the reviewed note', 'Sending…') +
    '<p class="muted">A report creates review evidence only. It does not change the reviewed note, your score, mastery, or another learner\'s view.</p>' +
  '</form>';
}

function correctionCard(annotation) {
  return '<article class="vault-note personal-correction">' +
    '<div class="section-heading"><div><p class="card-label">My correction · private</p><h3>' + escape(annotation.targetLabel || annotation.targetId || 'Correction') + '</h3></div><span class="badge">Learner-only</span></div>' +
    '<p class="muted">' + escape(correctionStateLabel(annotation)) + '. The reviewed note stays visible and unchanged.</p>' +
    '<form data-field-errors data-form="update-note" data-annotation-id="' + escape(annotation.annotationId) + '" data-revision="' + annotation.revision + '">' +
      '<label>My corrected wording / interpretation<textarea aria-label="My corrected wording / interpretation" name="bodyMarkdown" maxlength="20000" required>' + escape(annotation.bodyMarkdown) + '</textarea></label>' +
      '<div class="vault-note-meta"><span>Revision ' + annotation.revision + '</span><span>' + escape(annotation.targetType || '') + '</span></div>' +
      '<div class="vault-actions">' + submitButton('secondary', 'note:' + annotation.annotationId, 'Save my correction') + '<button class="danger-outline" type="button" data-action="delete-note" data-annotation-id="' + escape(annotation.annotationId) + '" ' + (state.busy ? 'disabled' : '') + '>Delete my correction</button></div>' + savedFor('note:' + annotation.annotationId) +
    '</form>' +
    '<details><summary>Think the shared content is actually wrong?</summary>' +
      reportForm({
        targetType: annotation.targetType,
        targetId: annotation.targetId,
        correctionAnnotationId: annotation.annotationId
      }) +
    '</details>' +
  '</article>';
}

function correctionComposer(detail, corrections) {
  const targets = [];
  const canonical = detail?.canonicalNote;
  if (canonical) {
    targets.push({
      targetType: 'canonical_note',
      targetId: canonical.noteVersionId,
      label: 'Reviewed note: ' + canonical.title
    });
  }
  const deepLink = state.correctionTarget;
  if (deepLink &&
      deepLink.conceptId === state.selectedConceptId &&
      deepLink.targetType === 'question_version') {
    targets.push({
      targetType: 'question_version',
      targetId: deepLink.targetId,
      label: 'Question version: ' + deepLink.targetId
    });
  }

  const uniqueTargets = targets.filter((target, index, list) =>
    list.findIndex(candidate =>
      candidate.targetType === target.targetType && candidate.targetId === target.targetId
    ) === index
  );
  if (!uniqueTargets.length) return '';

  return uniqueTargets.map(target => {
    const existing = corrections.find(annotation =>
      annotation.targetType === target.targetType && annotation.targetId === target.targetId
    );
    if (existing) return '';
    return '<details class="personal-correction-composer"' + (target.targetType === 'question_version' ? ' open' : '') + '><summary>Add a private correction · ' + escape(target.label) + '</summary><div class="vault-composer-body">' +
      '<div class="section-heading"><div><h3>' + escape(target.label) + '</h3></div><span class="badge">Only you</span></div>' +
      '<p>Use this when you want your own corrected wording or interpretation without changing the reviewed note for anyone else.</p>' +
      '<form data-field-errors data-form="create-correction" data-target-type="' + escape(target.targetType) + '" data-target-id="' + escape(target.targetId) + '">' +
        '<label>My correction<textarea name="bodyMarkdown" maxlength="20000" required placeholder="Write the version you want to keep for yourself…"></textarea></label>' +
        submitButton('primary', 'create-correction', 'Save private correction') +
      '</form>' +
      '<details><summary>Or report the shared content without changing my private layer</summary>' +
        reportForm({ targetType: target.targetType, targetId: target.targetId }) +
      '</details>' +
      '<p class="muted">Your correction is an overlay, not a replacement. The reviewed note stays visible so a personal typo cannot silently become your new source of truth.</p>' +
    '</div></details>';
  }).join('');
}

function entryContextPanel() {
  const entry = state.entryContext;
  if (!entry || entry.source !== 'study-now' || entry.conceptId !== state.selectedConceptId) return '';
  const copy = {
    'mistake-repair': ['Mistake repair', 'You arrived from Study Now after a due item with a prior incorrect answer. Use the reviewed note to repair the concept after retrieval.'],
    'due-revision': ['Due revision', 'You arrived from Study Now after a scheduled retrieval. Use the reviewed note to consolidate the concept after testing yourself.'],
    'new-learning': ['New learning', 'You arrived from Study Now after an unseen published item. Use the reviewed note to connect the question to the underlying concept.']
  }[entry.reason];
  if (!copy) return '';
  return '<details class="vault-entry-context"><summary>Study Now handoff · ' + escape(copy[0]) + '</summary><p>' + escape(copy[1]) + '</p><p class="muted">This handoff is context only. It does not change your score, note content, mastery state, or revision schedule.</p></details>';
}

function detailPanel() {
  const detail = state.detail;
  // ADR-232: NeuralVault empty and error states use the shared block.
  if (!detail) return stateBlock({ kind: 'empty', className: 'empty', title: 'No concept selected', detail: 'Select a concept to open its NeuralVault workspace.' });
  const concept = detail.concept;
  const allAnnotations = detail.annotations || [];
  const notes = allAnnotations.filter(annotation => annotation.annotationKind !== 'correction');
  const corrections = allAnnotations.filter(annotation => annotation.annotationKind === 'correction');
  const anchor = detail.canonicalNote?.noteVersionId || null;
  const noteList = notes.length
    ? notes.map(annotationCard).join('')
    : stateBlock({ kind: 'empty', compact: true, title: 'No ordinary personal notes for this concept yet.', detail: 'Notes you add below are visible only to you.' });
  const correctionList = corrections.length
    ? corrections.map(correctionCard).join('')
    : stateBlock({ kind: 'empty', compact: true, title: 'No private corrections for this concept yet.', detail: 'A correction sits beside the reviewed note; it never replaces it.' });

  return '<div>' +
    '<section class="vault-concept-heading"><h2 id="concept-title" tabindex="-1">' + escape(concept.label) + '</h2>' + ((concept.aliases || []).length ? '<p>' + escape(concept.aliases.join(' · ')) + '</p>' : '') + '<div class="vault-tags">' + (concept.subjectTags || []).map(tag => '<span class="badge">' + escape(tag) + '</span>').join('') + '</div></section>' +
    entryContextPanel() +
    '<nav class="vault-section-nav" aria-label="This concept"><a href="#reviewed-note" data-section-title="reviewed-note-title">Reviewed note</a><a href="#my-notes" data-section-title="my-notes-title">My notes (' + notes.length + ')</a><a href="#my-corrections" data-section-title="my-corrections-title">My corrections (' + corrections.length + ')</a></nav>' +
    canonicalSection(detail) +
    '<section id="my-notes" class="panel"><h2 id="my-notes-title" tabindex="-1">My notes</h2><p>Your general notes stay yours. Edits use revision checks so an older tab cannot overwrite a newer note.</p><div class="vault-note-list">' + noteList + '</div><form id="create-note-form" class="vault-editor" data-field-errors><label>Add a personal note<textarea name="bodyMarkdown" maxlength="20000" placeholder="Write a concise recall cue or connection…" required></textarea></label><input type="hidden" name="anchorNoteVersionId" value="' + escape(anchor || '') + '">' + submitButton('primary', 'create-note', 'Save note') + savedFor('create-note') + '</form></section>' +
    '<section id="my-corrections" class="panel"><h2 id="my-corrections-title" tabindex="-1">My corrections</h2><p>Private overlay. The reviewed note stays as published. Your corrections are visible only to you.</p>' + savedFor('create-correction', 'The reviewed note was not changed.') + '<div class="vault-note-list">' + correctionList + '</div>' + correctionComposer(detail, corrections) + '</section>' +
  '</div>';
}

function signedIn() {
  const visibleConcepts = Array.isArray(state.searchResults) ? state.searchResults : state.concepts;
  // While the concept index is still loading, say so instead of claiming the Vault is empty.
  const indexLoading = state.loading && !state.concepts.length && !Array.isArray(state.searchResults);
  const list = visibleConcepts.length
    ? visibleConcepts.map(conceptButton).join('')
    : indexLoading
      ? '<p class="muted" role="status" data-vault-index-loading>Loading concepts…</p>'
      : state.searchResults
        ? stateBlock({ kind: 'empty', compact: true, title: 'No NeuralVault matches.', detail: 'Try another concept name, alias or a phrase from your notes.' })
        : stateBlock({ kind: 'empty', compact: true, title: 'No concepts are available yet.', detail: 'Concepts appear here after reviewed content is published.' });
  const error = state.error ? stateBlock({ title: 'The last action could not finish.', detail: 'Your unsaved drafts remain in this page. Try the action again.' }) : '';
  return '<main id="main" class="vault-page">' +
    '<div class="vault-topbar"><a class="text-button" href="/">← Home</a><div>' + (returnSessionId ? '<a class="secondary action-link" href="/web/medical.html?resume=' + encodeURIComponent(returnSessionId) + '">← Return to study</a>' : '<a class="text-button" href="/web/medical.html">Study</a>') + '<a class="text-button" href="/web/library.html">Notes / Graph</a><a class="text-button" href="/web/account.html">Account</a></div></div>' +
    '<div class="page-heading vault-page-heading"><div><span class="eyebrow">NEURALVAULT</span><h1>Your concept workspace</h1><p>Reviewed knowledge and your personal notes, side by side.</p><p data-vault-draft-count role="status" hidden></p></div></div>' + error +
    '<div class="vault-layout"><aside class="vault-index panel" aria-label="Concept browser"><details id="vault-concept-browser"' + (state.conceptBrowserOpen ? ' open' : '') + '><summary>Browse concepts <span class="muted">(' + (indexLoading ? '…' : visibleConcepts.length) + ')</span></summary><form id="vault-search-form" data-field-errors><label>Search NeuralVault<input name="q" type="search" minlength="2" maxlength="120" value="' + escape(state.searchQuery) + '" placeholder="Search concepts and notes"></label><div class="button-row"><button class="secondary" type="submit"' + (state.busy ? ' disabled' : '') + '>Search</button>' + (state.searchResults ? '<button class="text-button" type="button" data-action="clear-search"' + (state.busy ? ' disabled' : '') + '>Clear</button>' : '') + '</div></form><div class="vault-concept-list">' + list + '</div></details></aside><section class="vault-detail" aria-label="Concept workspace" aria-busy="' + state.loading + '">' + (state.loading ? '<section class="panel"><p>Loading concept…</p></section>' : detailPanel()) + '</section></div></main>';
}

function render() {
  root.innerHTML = state.user ? signedIn() : signedOut();
  drafts.restore({ userId: state.user?.id || null, conceptId: state.detail?.concept?.conceptId, busy: state.busy });
}

let detailRequest = 0;

async function loadDetail(conceptId, focusConcept = false) {
  const request = ++detailRequest;
  state = { ...state, loading: true, selectedConceptId: conceptId, error: null };
  render();
  try {
    const detail = await cloud.vaultConcept(conceptId);
    if (request !== detailRequest) return;
    state = { ...state, loading: false, detail, error: null };
    const url = new URL(location.href);
    url.searchParams.set('concept', conceptId);
    history.replaceState(null, '', url.pathname + url.search);
  } catch (error) {
    if (request !== detailRequest) return;
    reportUnexpected(error, 'load_concept');
    state = { ...state, loading: false, detail: null, error: error.code || error.message || 'vault_unavailable' };
  }
  render();
  if (focusConcept) root.querySelector('#concept-title')?.focus();
}

async function reloadVault(preferredConceptId = state.selectedConceptId) {
  let session;
  try {
    session = await auth.getSession();
  } catch (error) {
    reportUnexpected(error, 'load_session');
    state = { ...state, user: null, loading: false, error: null };
    render();
    return;
  }
  if (!session?.user) {
    state = { ...state, user: null, loading: false, error: null };
    render();
    return;
  }

  state = { ...state, user: session.user, loading: true, error: null };
  render();
  try {
    const result = await cloud.vaultConcepts();
    const concepts = Array.isArray(result?.concepts) ? result.concepts : [];
    const selected = concepts.some(c => c.conceptId === preferredConceptId)
      ? preferredConceptId
      : concepts[0]?.conceptId || null;
    state = {
      ...state,
      user: auth.currentUser() || session.user,
      concepts,
      catalogVersion: result?.catalogVersion ?? null,
      selectedConceptId: selected,
      loading: false,
      error: null
    };
    if (selected) await loadDetail(selected);
    else render();
  } catch (error) {
    reportUnexpected(error, 'load_index');
    state = { ...state, loading: false, error: error.code || error.message || 'vault_unavailable' };
    render();
  }
}

root.addEventListener('toggle', event => {
  if (event.target.id === 'vault-concept-browser') state.conceptBrowserOpen = event.target.open;
}, true);

root.addEventListener('click', event => {
  const sectionLink = event.target.closest('[data-section-title]');
  if (sectionLink) {
    event.preventDefault();
    document.querySelector(sectionLink.getAttribute('href'))?.scrollIntoView({ block: 'start' });
    document.getElementById(sectionLink.dataset.sectionTitle)?.focus({ preventScroll: true });
    history.replaceState(null, '', location.pathname + location.search + sectionLink.getAttribute('href'));
    return;
  }
  const target = event.target.closest('[data-action]');
  if (!target) return;
  event.preventDefault();

  if (target.dataset.action === 'select-concept') {
    if (state.busy) return;
    if (!window.matchMedia(VAULT_SIDE_BY_SIDE).matches) state.conceptBrowserOpen = false;
    state.saved = null;
    loadDetail(target.dataset.conceptId, true);
  }

  if (target.dataset.action === 'clear-search') {
    if (state.busy) return;
    state = { ...state, searchQuery: '', searchResults: null, error: null };
    render();
  }

  if (target.dataset.action === 'delete-note') {
    const annotationId = target.dataset.annotationId;
    if (!annotationId || state.busy) return;
    (async () => {
      state.busy = true; render();
      try {
        await cloud.deleteVaultAnnotation(annotationId);
        drafts.clear(target.closest('form'));
        announce('Personal note deleted.');
        state.busy = false;
        await reloadVault(state.selectedConceptId);
      } catch (error) {
        reportUnexpected(error, 'delete_note');
        state = { ...state, busy: false, error: error.code || error.message || 'vault_write_failed' };
        announce('Note was not deleted.');
        render();
      }
    })();
  }
});

root.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  if (state.busy) return;

  if (form.id === 'vault-search-form') {
    (async () => {
      const data = new FormData(form);
      const query = String(data.get('q') || '').trim();
      if (query.length < 2 || state.busy) return;
      state = { ...state, busy: true, searchQuery: query, error: null };
      render();
      try {
        const result = await cloud.vaultSearch(query);
        state = { ...state, busy: false, searchResults: Array.isArray(result?.results) ? result.results : [], error: null };
      } catch (error) {
        reportUnexpected(error, 'search_vault');
        state = { ...state, busy: false, error: error.code || error.message || 'vault_search_failed' };
      }
      render();
    })();
  }

  if (form.dataset.form === 'create-correction') {
    (async () => {
      const data = new FormData(form);
      const targetType = form.dataset.targetType;
      const targetId = form.dataset.targetId;
      state.busy = true; state.busyForm = 'create-correction'; state.saved = null; render();
      try {
        await cloud.createVaultCorrection({
          conceptId: state.selectedConceptId,
          targetType,
          targetId,
          bodyMarkdown: data.get('bodyMarkdown')
        });
        drafts.clear(form);
        announce('Private correction saved. The reviewed note was not changed.');
        state.busy = false; state.busyForm = null; state.saved = 'create-correction';
        await reloadVault(state.selectedConceptId);
      } catch (error) {
        reportUnexpected(error, 'create_correction');
        state = { ...state, busy: false, busyForm: null, error: error.code || error.message || 'vault_write_failed' };
        announce(error.code === 'neural_correction_already_exists'
          ? 'A private correction already exists for this exact target. Edit the existing correction instead.'
          : 'Private correction was not saved.');
        render();
      }
    })();
  }

  if (form.dataset.form === 'content-report') {
    (async () => {
      const data = new FormData(form);
      const correctionAnnotationId = form.dataset.correctionAnnotationId || null;
      const shareCorrection = correctionAnnotationId
        ? data.get('shareCorrection') === 'on'
        : false;
      state.busy = true; state.busyForm = 'report:' + form.dataset.targetType + ':' + form.dataset.targetId; state.saved = null; render();
      try {
        await cloud.reportContentIssue({
          conceptId: state.selectedConceptId,
          targetType: form.dataset.targetType,
          targetId: form.dataset.targetId,
          reportKind: String(data.get('reportKind') || ''),
          details: String(data.get('details') || '').trim() || null,
          correctionAnnotationId: shareCorrection ? correctionAnnotationId : null,
          shareCorrection
        });
        drafts.clear(form);
        announce(shareCorrection
          ? 'Possible error reported. Your correction text was shared with the report by your choice.'
          : 'Possible error reported. Your private correction was not shared.');
        state.busy = false; state.busyForm = null;
        await reloadVault(state.selectedConceptId);
      } catch (error) {
        reportUnexpected(error, 'report_content_issue');
        state = { ...state, busy: false, busyForm: null, error: error.code || error.message || 'content_report_write_failed' };
        announce(error.code === 'learner_content_report_already_submitted'
          ? 'You already submitted this type of report for the current target version.'
          : 'The content report was not saved.');
        render();
      }
    })();
  }

  if (form.id === 'create-note-form') {
    (async () => {
      const data = new FormData(form);
      state.busy = true; state.busyForm = 'create-note'; state.saved = null; render();
      try {
        await cloud.createVaultAnnotation({
          conceptId: state.selectedConceptId,
          bodyMarkdown: data.get('bodyMarkdown'),
          anchorNoteVersionId: data.get('anchorNoteVersionId') || null
        });
        drafts.clear(form);
        announce('Personal note saved.');
        state.busy = false; state.busyForm = null; state.saved = 'create-note';
        await reloadVault(state.selectedConceptId);
      } catch (error) {
        reportUnexpected(error, 'create_note');
        state = { ...state, busy: false, busyForm: null, error: error.code || error.message || 'vault_write_failed' };
        announce('Note was not saved.');
        render();
      }
    })();
  }

  if (form.dataset.form === 'update-note') {
    (async () => {
      const data = new FormData(form);
      state.busy = true; state.busyForm = 'note:' + form.dataset.annotationId; state.saved = null; render();
      try {
        await cloud.updateVaultAnnotation(
          form.dataset.annotationId,
          Number(form.dataset.revision),
          data.get('bodyMarkdown')
        );
        drafts.clear(form);
        announce('Personal note updated.');
        state.busy = false; state.busyForm = null; state.saved = 'note:' + form.dataset.annotationId;
        await reloadVault(state.selectedConceptId);
      } catch (error) {
        reportUnexpected(error, 'update_note');
        state = { ...state, busy: false, busyForm: null, error: error.code || error.message || 'vault_write_failed' };
        announce(error.code === 'neural_annotation_revision_conflict'
          ? 'This note changed elsewhere. Reloaded content is required before saving again.'
          : 'Note was not updated.');
        render();
      }
    })();
  }
});

render();
reloadVault(initialConceptId);
