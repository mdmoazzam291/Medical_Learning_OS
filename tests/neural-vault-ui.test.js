import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { publicFileSet } from '../scripts/public-surface.js';

const html = await readFile(new URL('../web/vault.html', import.meta.url), 'utf8');
const source = await readFile(new URL('../web/vault.js', import.meta.url), 'utf8');

test('NeuralVault page is authenticated and concept-centered', () => {
  assert.match(html, /NeuralVault/);
  assert.match(source, /createSupabaseAuth/);
  assert.match(source, /cloud\.vaultConcepts\(\)/);
  assert.match(source, /cloud\.vaultConcept\(conceptId\)/);
  assert.match(source, /selectedConceptId/);
});

test('canonical content and personal annotations are rendered as separate layers', () => {
  assert.match(source, /Reviewed note/);
  assert.doesNotMatch(source, /CANONICAL (NOTE|CONCEPT)|canonical note published|Canonical stays canonical/);
  assert.match(source, /<section id="my-notes" class="panel"><h2 id="my-notes-title"/);
  assert.match(source, /Private overlay\. The reviewed note stays as published/);
  assert.match(source, /Your general notes stay yours/);
  assert.match(source, /canonical-updated|anchorNoteVersionId/);
});

test('NeuralVault UI supports create, revision-safe update and delete', () => {
  assert.match(source, /createVaultAnnotation/);
  assert.match(source, /updateVaultAnnotation/);
  assert.match(source, /data-revision/);
  assert.match(source, /deleteVaultAnnotation/);
  assert.match(source, /neural_annotation_revision_conflict/);
});

test('personal note text is escaped before HTML rendering', () => {
  assert.match(source, /escape\(annotation\.bodyMarkdown\)/);
  assert.match(source, /renderCanonicalNote\(note\.bodyMarkdown/);
  assert.match(source, /renderNoteOutline\(rendered\.sections\)/);
});

test('NeuralVault UI supports authenticated search and update-aware anchor messaging', () => {
  assert.match(source, /vault-search-form/);
  assert.match(source, /cloud\.vaultSearch\(query\)/);
  assert.match(source, /clear-search/);
  assert.match(source, /Reviewed note updated since you wrote this/);
  assert.match(source, /The note version this was written against is unavailable/);
});

test('NeuralVault startup honors exact concept deep links', () => {
  assert.match(source, /const initialParams = new URLSearchParams\(location\.search\)/);
  assert.match(source, /const initialConceptId = initialParams\.get\('concept'\)/);
  assert.match(source, /reloadVault\(initialConceptId\)/);
});

test('production public surface exposes NeuralVault HTML and module assets', () => {
  assert.equal(publicFileSet.has('web/vault.html'), true);
  assert.equal(publicFileSet.has('web/vault.js'), true);
  assert.equal(publicFileSet.has('web/canonical-note-reader.js'), true);
  assert.equal(publicFileSet.has('web/canonical-note-reader.css'), true);
  assert.match(html, /canonical-note-reader\.css/);
});

test('NeuralVault renders only allowlisted Study Now arrival context for the exact concept', () => {
  assert.match(source, /allowedEntryReasons = new Set\(\['mistake-repair', 'due-revision', 'new-learning'\]\)/);
  assert.match(source, /initialParams\.get\('from'\) === 'study-now'/);
  assert.match(source, /entry\.conceptId !== state\.selectedConceptId/);
  assert.match(source, /Study Now handoff/);
  assert.match(source, /This handoff is context only/);
  assert.match(source, /does not change your score, note content, mastery state, or revision schedule/);
});

test('NeuralVault renders learner-private corrections beside canonical content rather than replacing it', () => {
  assert.match(source, /My correction · private/);
  assert.match(source, /Private overlay\. The reviewed note stays as published/);
  assert.match(source, /The reviewed note stays visible and unchanged/);
  assert.match(source, /createVaultCorrection/);
  assert.match(source, /Save private correction/);
  assert.match(source, /canonical-updated/);
  assert.match(source, /question-retired/);
  assert.match(source, /target-unavailable/);
});

test('NeuralVault reports possible canonical errors without implicitly sharing private correction text', () => {
  assert.match(source, /Report a possible error in the reviewed note/);
  assert.match(source, /Include my private correction text in this report/);
  assert.match(source, /shareCorrection/);
  assert.match(source, /correctionAnnotationId: shareCorrection \? correctionAnnotationId : null/);
  assert.match(source, /the reviewed note, your score, mastery, or another learner/);
});

test('QBank deep-link correction target is allowlisted and concept-bound', () => {
  assert.match(source, /allowedCorrectionTargetTypes = new Set\(\['canonical_note', 'question_version'\]\)/);
  assert.match(source, /deepLink\.conceptId === state\.selectedConceptId/);
  assert.match(source, /correctionTargetType/);
  assert.match(source, /correctionTargetId/);
});

test('concept list hides zero counts and uses learner words (visual brief 0b)', () => {
  assert.match(source, /if \(concept\.annotationCount\) parts\.push/);
  assert.match(source, /if \(concept\.canonicalNote\) parts\.push\('reviewed note'\)/);
  assert.match(source, /<summary>Published version details<\/summary><p class="muted">Version ' \+ note\.version/);
});
