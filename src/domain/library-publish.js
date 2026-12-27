// Bulk library publish (ADR-163): port of content_library_review_publish_v2 → _v1 →
// _legacy_v1 with the functions they call (resolve_source_rights,
// record_full_question_review_bundle → record_content_review, publish_verified_content,
// neural_create_canonical_note_draft, neural_submit_canonical_note_for_review,
// publish_verified_neural_note, content_library_merge_*). Pure: it works on an
// in-memory copy of the state and returns the changes, which the adapter writes as
// one D1 batch. Postgres ran it as one transaction under an advisory lock; all
// now() calls in it returned the same instant, so one `now` is used throughout.
import { pgJsonbText, pgJsonbSha256 } from './pg-jsonb.js';
import { contentLibraryText } from './d1-content.js';
import { pgTextCompare, questionReviewSha256, noteReviewSha256, sourceFingerprint, QUESTION_RIGHTS_OK, NOTE_RIGHTS_OK } from './review-targets.js';
import { validateManifestPg, librarySignature, libraryAnswer, validateIntelligencePg } from './library-manifest-pg.js';

export class LibraryError extends Error {}
const fail = (code) => { throw new LibraryError(code); };
const FACETS = ['subjects', 'systems', 'organs', 'domains', 'tasks'];
const clone = (v) => structuredClone(v);
const btrim = (s) => String(s ?? '').replace(/^ +| +$/g, '');
const btrimLen = (s) => [...btrim(s)].length;

// content_library_merge_array: distinct union ordered by x::text (database collation).
export function mergeArray(a, b) {
  const all = [...(a ?? []), ...(b ?? [])];
  const byText = new Map();
  for (const x of all) byText.set(pgJsonbText(x), x);
  return [...byText.entries()].sort((p, q) => pgTextCompare(p[0], q[0])).map(([, x]) => x);
}
export function mergeFacets(a, b) {
  return Object.fromEntries(FACETS.map((f) => [f, mergeArray(a?.[f], b?.[f])]));
}

// state: { importRow:{import_id, manifest, digest, status, receipt}, catalog:{version, body},
//   rightsEvents:[{source_id, source_fingerprint_sha256}], conceptMeta: Map, questionMeta: Map,
//   notes:[note rows, source_ids/provenance parsed], reviewEvents:[{question_version_id,...}],
//   isAdmin(bool), grants:Set, latestAudience:string|null }
// input: { importId, reviewer, expectedDigest, rightsDecisions, reviewNotes, attested, audience }
export async function planLibraryPublish(state, input, { now, newId }) {
  const at = now.toISOString();
  const { importId, reviewer, expectedDigest, rightsDecisions, reviewNotes, attested, audience } = input;
  // v2
  if (audience == null || !['admin-preview', 'all-learners'].includes(audience)) fail('audience_invalid');
  // legacy_v1 preconditions
  if (!reviewer || !state.isAdmin) fail('content_admin_required');
  for (const k of ['medical', 'references', 'rights']) if (!state.grants.has(k)) fail('reviewer_not_authorized');
  if (attested !== true || btrimLen(reviewNotes) < 1 || btrimLen(reviewNotes) > 4000) fail('review_attestation_required');
  if (!Array.isArray(rightsDecisions) || rightsDecisions.length > 200) fail('rights_decisions_invalid');
  const row = state.importRow;
  if (!row) fail('import_not_found');
  if (row.digest !== expectedDigest) fail('stale_import_digest');
  if (row.status === 'published') {
    return { alreadyPublished: true, receipt: { ...row.receipt, audience: state.latestAudience ?? 'all-learners' } };
  }
  const m = row.manifest;
  validateManifestPg(m);

  const body = clone(state.catalog.body);
  let version = state.catalog.version;
  const bump = () => { version += 1; };
  const rightsEvents = state.rightsEvents.map((e) => ({ ...e }));
  const conceptMeta = new Map([...state.conceptMeta].map(([k, v]) => [k, clone(v)]));
  const questionMeta = new Map([...state.questionMeta].map(([k, v]) => [k, clone(v)]));
  const notes = state.notes.map((n) => ({ ...n }));
  const reviewEvents = state.reviewEvents.map((e) => ({ ...e }));
  const out = { conceptsAdded: [], sourcesAdded: [], rightsEventsAdded: [], sourceRights: new Map(), questionsAdded: [], reviewEventsAdded: [], notesAdded: [], noteRetired: new Set(), noteLinks: [], audienceEvents: [] };
  const findSource = (id) => body.sources.find((s) => s.sourceId === id);

  // Concepts: identity conflicts; metadata merged for every manifest concept.
  for (const x of m.concepts) {
    const old = body.concepts.find((c) => c.conceptId === x.conceptId);
    if (old) {
      if (contentLibraryText(old.label) !== contentLibraryText(x.label)) fail('concept_identity_conflict');
    } else {
      const label = contentLibraryText(x.label);
      if (body.concepts.some((c) => contentLibraryText(c.label) === label || (c.aliases ?? []).some((a) => contentLibraryText(a) === label))) fail('concept_identity_conflict');
      const c = { conceptId: x.conceptId, label: x.label, aliases: x.aliases, subjectTags: x.subjectTags };
      body.concepts.push(c); out.conceptsAdded.push(c);
    }
    conceptMeta.set(x.conceptId, conceptMeta.has(x.conceptId) ? mergeFacets(conceptMeta.get(x.conceptId), x.classification) : clone(x.classification));
  }
  // Sources: new ones start with unknown rights; changed identity is a conflict.
  for (const x of m.sources) {
    const old = findSource(x.sourceId);
    if (!old) {
      const s = { sourceId: x.sourceId, title: x.title, url: x.url, version: x.version, rights: { status: 'unknown', evidence: x.evidence } };
      body.sources.push(s); out.sourcesAdded.push(s);
    } else if (old.title !== x.title || old.version !== x.version || pgJsonbText(old.url) !== pgJsonbText(x.url)) fail('source_identity_conflict');
  }
  bump();

  const accepted = async (sid) => {
    const s = findSource(sid);
    if (!s || !QUESTION_RIGHTS_OK.includes(s.rights?.status)) return false;
    const fp = await sourceFingerprint(s);
    return rightsEvents.some((e) => e.source_id === sid && e.source_fingerprint_sha256 === fp);
  };
  // resolve_source_rights: one event (source_id is UNIQUE in the table, as in Postgres), catalog rights updated.
  const resolve = async (sid, status, evidence) => {
    if (!['owned', 'licensed', 'public_domain', 'citation_only', 'restricted', 'owner_waived'].includes(status)) fail('invalid_rights_status');
    if (btrimLen(evidence) < 1 || btrimLen(evidence) > 4000) fail('invalid_rights_evidence');
    if (!state.grants.has('rights')) fail('reviewer_not_authorized');
    const s = findSource(sid);
    if (!s) fail('unknown_source');
    if (rightsEvents.some((e) => e.source_id === sid)) fail('source_rights_event_exists'); // unique violation in Postgres
    const fp = await sourceFingerprint(s);
    const ev = { id: newId(), source_id: sid, reviewer_id: reviewer, rights_status: status, evidence: btrim(evidence), source_fingerprint_sha256: fp, reviewed_at: at };
    rightsEvents.push(ev); out.rightsEventsAdded.push(ev);
    s.rights = { status, evidence: btrim(evidence) };
    out.sourceRights.set(sid, s.rights);
    bump();
  };

  const manifestSourceIds = new Set([...m.questions.flatMap((q) => q.sourceIds), ...m.notes.flatMap((n) => n.sourceIds)]);
  // Postgres reads each source's rights status from the body copied before this loop
  // (v_body is not refreshed inside it), while rights events are read live.
  const statusBeforeLoop = new Map(body.sources.map((s) => [s.sourceId, s.rights?.status]));
  const acceptedBeforeLoop = async (sid) => {
    const s = findSource(sid);
    if (!s || !QUESTION_RIGHTS_OK.includes(statusBeforeLoop.get(sid))) return false;
    const fp = await sourceFingerprint(s);
    return rightsEvents.some((e) => e.source_id === sid && e.source_fingerprint_sha256 === fp);
  };
  for (const d of rightsDecisions) {
    // content_library_fields(decision, sourceId/rightsStatus/evidence)
    if (!d || typeof d !== 'object' || Array.isArray(d) || Object.keys(d).sort().join('|') !== 'evidence|rightsStatus|sourceId') fail('invalid_fields');
    if (['sourceId', 'rightsStatus', 'evidence'].some((k) => typeof d[k] !== 'string')) fail('text_required');
    if (!findSource(d.sourceId) || !manifestSourceIds.has(d.sourceId)) fail('rights_source_invalid');
    if (await acceptedBeforeLoop(d.sourceId)) {
      if (statusBeforeLoop.get(d.sourceId) !== d.rightsStatus) fail('rights_decision_conflict');
    } else await resolve(d.sourceId, d.rightsStatus, d.evidence);
  }
  // ADR-146: question sources still without an accepted decision get an audited owner_waived event.
  for (const sid of [...new Set(m.questions.flatMap((q) => q.sourceIds))]) {
    if (!(await accepted(sid))) await resolve(sid, 'owner_waived', 'Owner decision 2026-11-20 (ADR-146): rights are not reviewed for questions. Not a licence or permission.');
  }
  for (const sid of manifestSourceIds) if (!(await accepted(sid))) fail('publication_rights_unresolved');

  const questionMap = {}; let added = 0; let linked = 0;
  for (const x of m.questions) {
    if (/^UPYQ-/i.test(x.questionId)) fail('question_identity_conflict');
    for (const sid of x.sourceIds) if (!findSource(sid)) fail('source_unknown');
    if (x.conceptLinks.some((l) => !body.concepts.some((c) => c.conceptId === l.conceptId))) fail('concept_unknown');
    const sameId = body.questions.filter((q) => q.questionId === x.questionId).sort((a, b) => b.version - a.version)[0];
    const sig = librarySignature(x);
    if (sameId && librarySignature(sameId) !== sig) fail('question_identity_conflict');
    const dup = body.questions.filter((q) => librarySignature(q) === sig).sort((a, b) => b.version - a.version)[0];
    let qid; let versionId;
    if (dup) {
      if (/^UPYQ-/i.test(dup.questionId) || (dup.provenance?.kind === 'recalled_pyq' && !dup.sourceIds.length)) fail('question_identity_conflict');
      if (libraryAnswer(dup) !== libraryAnswer(x)) fail('answer_conflict');
      if (dup.status !== 'published') fail('duplicate_target_not_published');
      const primary = (q) => q.conceptLinks.find((l) => l.role === 'primary')?.conceptId;
      if (primary(dup) !== primary(x)) fail('duplicate_concept_conflict');
      qid = dup.questionId; versionId = dup.questionVersionId; linked += 1;
    } else {
      if (body.questions.some((q) => q.questionId === x.questionId)) fail('question_identity_conflict');
      qid = x.questionId; versionId = `${qid}@1`;
      const origin = x.origins.find((o) => o.kind === 'pyq');
      const q = { questionId: qid, questionVersionId: versionId, version: 1, supersedes: null, authorId: `import-source:${importId}`, changeReason: 'Reviewed canonical library import', stem: x.stem, options: x.options, answerOptionId: x.answerOptionId, explanation: x.explanation, conceptLinks: x.conceptLinks, sourceIds: x.sourceIds,
        provenance: { kind: origin ? 'recalled_pyq' : 'original', exam: origin ? origin.examId : null, year: origin ? Number(origin.year) : null, evidence: origin?.evidence ?? `Imported source evidence in ${importId}` },
        status: 'in_review', reviews: [], publishedAt: null };
      body.questions.push(q); bump();
      // record_full_question_review_bundle: three record_content_review calls, each against the current state.
      if (reviewEvents.some((e) => e.question_version_id === versionId)) fail('full_review_requires_unreviewed_version');
      for (const kind of ['medical', 'references', 'rights']) {
        if (q.authorId === reviewer) fail('author_cannot_self_review');
        if (kind === 'rights') for (const sid of q.sourceIds) if (!(await accepted(sid))) fail('rights_not_resolved');
        const hash = await questionReviewSha256(q, body.sources, [], kind);
        const ev = { id: newId(), question_version_id: versionId, review_kind: kind, reviewer_id: reviewer, decision: 'approved', notes: btrim(reviewNotes), target_sha256: hash, reviewed_at: at, target_type: 'question_version', target_id: versionId };
        reviewEvents.push(ev); out.reviewEventsAdded.push(ev);
        q.reviews.push({ kind, reviewerId: reviewer, reviewedAt: at, decision: 'approved', notes: ev.notes });
        q.status = q.reviews.length === 3 ? 'verified' : 'in_review'; bump();
      }
      // publish_verified_content
      for (const sid of q.sourceIds) if (!(await accepted(sid))) fail('publication_rights_unresolved');
      q.status = 'published'; q.publishedAt = at; bump();
      out.questionsAdded.push(q); added += 1;
    }
    for (const sid of x.sourceIds) if (!(await accepted(sid))) fail('publication_rights_unresolved');
    const links = x.conceptLinks.filter((l) => l.role !== 'primary');
    const old = questionMeta.get(qid);
    questionMeta.set(qid, old
      ? { ...old, origins: mergeArray(old.origins, x.origins), concept_links: old.concept_links_version_id === versionId ? mergeArray(old.concept_links, links) : links, concept_links_version_id: versionId, classification: mergeFacets(old.classification, x.classification) }
      : { origins: x.origins, classification: x.classification, concept_links: links, concept_links_version_id: versionId, intelligence: null });
    questionMap[x.questionId] = qid;
  }

  const noteMap = {}; let notesAdded = 0;
  for (const x of m.notes) {
    const same = notes.find((n) => n.concept_id === x.conceptId && n.status === 'published' && n.body_markdown === x.bodyMarkdown && n.title === x.title);
    let noteId;
    if (same) noteId = same.id;
    else {
      // neural_create_canonical_note_draft
      const provenance = { ...x.provenance, importId, curatorRole: 'external-content-import' };
      if (!/^[a-zA-Z0-9:_@.\-]{1,160}$/.test(x.conceptId) || btrimLen(x.title) < 1 || btrimLen(x.title) > 300 || btrimLen(x.bodyMarkdown) < 1 || btrimLen(x.bodyMarkdown) > 100000
        || !Array.isArray(x.sourceIds) || x.sourceIds.length < 1 || !['ai_generated_original', 'human_authored_original', 'licensed_adaptation'].includes(provenance.kind)
        || btrimLen(provenance.evidence) < 1 || btrimLen(provenance.evidence) > 2000) fail('neural_note_invalid');
      if (!body.concepts.some((c) => c.conceptId === x.conceptId)) fail('neural_concept_unknown');
      for (const sid of x.sourceIds) if (!findSource(sid)) fail('neural_source_unknown');
      const prior = notes.filter((n) => n.concept_id === x.conceptId).sort((a, b) => b.version - a.version)[0];
      const noteVersion = (prior?.version ?? 0) + 1;
      noteId = newId();
      const contentSha = await pgJsonbSha256({ conceptId: x.conceptId, version: noteVersion, supersedesNoteVersionId: prior?.id ?? null, title: btrim(x.title), bodyMarkdown: x.bodyMarkdown, sourceIds: x.sourceIds, provenance, authorId: reviewer });
      const note = { id: noteId, concept_id: x.conceptId, version: noteVersion, supersedes_id: prior?.id ?? null, title: btrim(x.title), body_markdown: x.bodyMarkdown, source_ids: x.sourceIds, provenance, status: 'in_review', content_sha256: contentSha, created_at: at, published_at: null, author_id: reviewer };
      notes.push(note);
      // Imported note reviews are inserted directly (author = curating Admin), as in Postgres.
      for (const kind of ['medical', 'references', 'rights']) {
        const ev = { id: newId(), question_version_id: null, review_kind: kind, reviewer_id: reviewer, decision: 'approved', notes: reviewNotes, target_sha256: await noteReviewSha256(note, body.sources, kind), reviewed_at: at, target_type: 'neural_note_version', target_id: noteId };
        reviewEvents.push(ev); out.reviewEventsAdded.push(ev);
      }
      // publish_verified_neural_note
      if (notes.some((n) => n.concept_id === note.concept_id && n.version > note.version && n.status === 'published')) fail('newer_note_version_already_published');
      for (const sid of note.source_ids) {
        const s = findSource(sid); const fp = await sourceFingerprint(s);
        const evs = rightsEvents.filter((e) => e.source_id === sid);
        if (!NOTE_RIGHTS_OK.includes(s.rights?.status ?? 'unknown') || !evs.length || evs.some((e) => e.source_fingerprint_sha256 !== fp)) fail('publication_rights_unresolved');
      }
      for (const n of notes) if (n.concept_id === note.concept_id && n.status === 'published' && n.id !== noteId) { n.status = 'retired'; out.noteRetired.add(n.id); }
      note.status = 'published'; note.published_at = at;
      out.notesAdded.push(note); notesAdded += 1;
    }
    noteMap[x.noteId] = noteId;
  }
  for (const x of m.noteQuestionLinks) {
    const qid = questionMap[x.questionId] ?? x.questionId;
    if (!body.questions.some((q) => q.questionId === qid && q.status === 'published')) fail('linked_question_unknown');
    const link = { note_version_id: noteMap[x.noteId], question_id: qid, relation: x.relation, section: x.section };
    if (!out.noteLinks.some((l) => l.note_version_id === link.note_version_id && l.question_id === link.question_id && l.relation === link.relation && l.section === link.section)) out.noteLinks.push(link);
  }
  const receipt = { contractId: 'content-library-publication-v1', importId, digest: row.digest, status: 'published', newQuestions: added, existingQuestionsLinked: linked, newNotes: notesAdded, questionMap, noteMap, reviewerId: reviewer, reviewNotes, attestationVersion: 'canonical-import-review-v1', rightsDecisions, publishedAt: at };

  // v1: question intelligence for questions that carry it.
  for (const x of m.questions) {
    if (!Object.hasOwn(x, 'intelligence')) continue;
    const vid = questionMap[x.questionId];
    const q = body.questions.filter((y) => y.questionId === vid && y.status === 'published').sort((a, b) => b.version - a.version)[0];
    validateIntelligencePg(q ?? {}, x.intelligence);
    const meta = questionMeta.get(vid);
    const old = meta?.intelligence ?? null;
    const strip = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'derivatives'));
    if (old !== null && (pgJsonbText(strip(old)) !== pgJsonbText(strip(x.intelligence)) || (old.derivatives ?? []).some((od) => !(x.intelligence.derivatives ?? []).some((nd) => pgJsonbText(nd) === pgJsonbText(od))))) fail('intelligence_version_conflict');
    if (meta) meta.intelligence = x.intelligence;
  }

  // v2: audience.
  const ids = body.questions.filter((q) => q.authorId === `import-source:${importId}` && q.status === 'published').map((q) => q.questionVersionId).sort(pgTextCompare);
  if (audience === 'admin-preview' && ids.length) {
    for (const q of body.questions) if (ids.includes(q.questionVersionId)) q.status = 'admin_preview';
    bump();
  }
  for (const id of ids) out.audienceEvents.push({ id: newId(), import_id: importId, question_version_id: id, audience, actor_id: reviewer, recorded_at: at });

  return {
    alreadyPublished: false,
    receipt: { ...receipt, audience, audienceQuestionCount: ids.length },
    storedReceipt: receipt,
    finalCatalogVersion: version,
    finalQuestions: new Map(out.questionsAdded.map((q) => [q.questionVersionId, body.questions.find((y) => y.questionVersionId === q.questionVersionId)])),
    conceptMeta, questionMeta, touchedConcepts: m.concepts.map((c) => c.conceptId), touchedQuestions: Object.values(questionMap),
    out,
  };
}
