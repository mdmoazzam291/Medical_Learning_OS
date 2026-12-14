// ADR-241: the NMC upload controls live on the Import page, beside the other imports.
// Same three uploads as before, same routes and messages: concept batch files (JSON), prerequisite
// links (CSV) and parent links (CSV). Reviewing and accepting a staged batch, and looking up a
// concept's links, stay in Admin › Concept foundation. Nothing here publishes to learners.
import { escapeText as e } from './navigation-view.js';
import { linksFromCsv, parentsFromCsv } from './nmc-prerequisite-drafts.js';

export const uploadControl = '<label>Stage batch files (JSON) <input type="file" accept=".json,application/json" multiple data-batch-file></label>';
const FOUNDATION = '/web/admin.html#owner-foundation';
const sourceName = file => String(file?.name || '').replace(/[^a-z0-9:._ -]/gi, '').slice(0, 120) || 'upload';

export function nmcUploadsMarkup(messages = {}) {
  const status = key => '<p role="status" data-nmc-status="' + key + '">' + e(messages[key] || '') + '</p>';
  return '<h3>Concept batches</h3><p>Staged batches wait for review and acceptance in <a href="' + FOUNDATION + '">Concept foundation</a>. Staging does not accept or publish anything.</p>' +
    uploadControl + status('batch') +
    '<h3>Prerequisite and parent links <span class="ai-draft-badge">AI draft</span></h3><p>CSV files. A link for the same pair, or the same concept’s parent, replaces the stored one. Look links up in <a href="' + FOUNDATION + '">Concept foundation</a>.</p>' +
    '<label>Upload prerequisite CSV <input type="file" accept=".csv,text/csv" data-prq-file></label> ' +
    '<label>Upload parent CSV <input type="file" accept=".csv,text/csv" data-par-file></label>' + status('links');
}

export function mountNmcUploads({ root, stageBatch, stagePrerequisites, stageParents }) {
  const messages = { batch: '', links: '' };
  let disposed = false;
  const say = (key, text) => {
    messages[key] = text;
    const note = root.querySelector('[data-nmc-status="' + key + '"]');
    if (note) note.textContent = text;
  };
  async function batches(files) {
    say('batch', 'Staging…');
    const done = [];
    for (const file of files) {
      try { const r = await stageBatch(JSON.parse(await file.text())); done.push(file.name + ': ' + (r?.status === 'batch_already_staged' ? 'already staged' : 'staged') + ' (' + (r?.concepts ?? '?') + ')'); }
      catch (err) { done.push(file.name + ': not staged (' + (err?.code || err?.message || 'error') + ')'); }
    }
    if (!disposed) say('batch', done.join('; '));
  }
  async function prerequisites(file) {
    say('links', 'Uploading…');
    try { const r = await stagePrerequisites(linksFromCsv(await file.text()), sourceName(file)); if (!disposed) say('links', 'Stored ' + r.links + ' links from ' + file.name + '.'); }
    catch (err) { if (!disposed) say('links', 'Not stored: ' + (err?.code || err?.message || 'error') + (err?.body?.count ? ' (' + err.body.count + ' unknown concepts)' : '')); }
  }
  async function parents(file) {
    say('links', 'Uploading…');
    try { const r = await stageParents(parentsFromCsv(await file.text()), sourceName(file)); if (!disposed) say('links', 'Stored ' + r.links + ' parent links from ' + file.name + '.'); }
    catch (err) { if (!disposed) say('links', 'Not stored: ' + (err?.code || err?.message || 'error')); }
  }
  const change = ev => {
    const files = [...(ev.target.files || [])];
    if (!files.length) return;
    if (ev.target.matches('[data-batch-file]')) batches(files);
    else if (ev.target.matches('[data-prq-file]')) prerequisites(files[0]);
    else if (ev.target.matches('[data-par-file]')) parents(files[0]);
    ev.target.value = '';
  };
  root.innerHTML = nmcUploadsMarkup(messages);
  root.addEventListener('change', change);
  return () => { disposed = true; root.removeEventListener('change', change); root.replaceChildren(); };
}
