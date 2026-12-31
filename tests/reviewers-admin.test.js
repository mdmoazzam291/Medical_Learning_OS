// ADR-250: Admin › Reviewers is its own view; the Questions tray keeps only reviewer results and Keep key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reviewersAdminMarkup, inviteText, reminderText } from '../web/reviewers-admin.js';
import { adminView, adminViewFor } from '../src/domain/admin-view-registry.js';

test('ADR-250: Reviewers view in the Admin content area', () => {
  const v = adminView('reviewers');
  assert.deepEqual([v.area, v.title, v.hash, v.panels], ['content', 'Question Bank · Review', '#admin-reviewers', ['reviewers']]);
  assert.equal(adminViewFor('/web/admin.html', '#admin-reviewers').id, 'reviewers');
  assert.match(readFileSync('web/owner-console.js', 'utf8'), /data-admin-panel="reviewers"[\s\S]*id="owner-reviewers"/);
  assert.match(readFileSync('web/content-coverage-boot.js', 'utf8'), /#owner-reviewers/);
});

test('ADR-250: reviewer controls moved out of the Questions tray', () => {
  const pilot = readFileSync('web/recalled-question-pilot.js', 'utf8');
  assert.doesNotMatch(pilot, /data-rq-reviewer-add|data-rq-assign|reviewersMarkup/);
  assert.match(pilot, /data-rq-keep=/);
  assert.match(pilot, /#admin-reviewers/);
});

test('ADR-250/251: reviewer cards escape names and show actions, metrics, pipeline and the assign preview', () => {
  const overview = { pipeline: { unassigned: 2, waiting: 5, reviewed: 7, needsYou: 1 }, overdue: [{ questionVersionId: 'UPYQ-1@1', label: 'Topic', stem: 'Stem <x>', reviewer: 'Dr <A>', dueAt: '2026-12-20T00:00:00Z' }],
    spotCheck: [{ questionVersionId: 'UPYQ-2@1', label: 'T', stem: 'S', reviewer: 'Dr B', confidence: 3, key: 'a', keyText: 'Alpha' }], aiVsHuman: { agrees: { agrees: 3, guessed: 1, reviewer_wrong: 0, key_wrong: 1, unsure: 0, awaiting_verdict: 0 } } };
  const html = reviewersAdminMarkup({ overview, preview: { questions: 6, doubleChecked: 2, editedVersions: 1, rechecks: 0, dueAt: '2026-12-22T00:00:00Z', perReviewer: [{ displayName: 'Dr <A>', assigned: 4 }, { displayName: 'Dr B', assigned: 4 }] },
    reviewers: [
    { userId: 'u1', displayName: 'Dr <A>', level: 'L1', active: true, agreed: true, consentName: true, verified: false, registrationNo: 'R-1', assigned: 4, answered: 1, matched: 1, guessed: 1, flagged: 0, open: 3, overdue: 1 },
    { userId: 'u2', displayName: 'Dr B', level: 'L1', active: false, agreed: false, verified: true, registrationNo: null, assigned: 0, answered: 0 }] });
  assert.match(html, /Dr &lt;A&gt;/);
  assert.doesNotMatch(html, /Dr <A>|Stem <x>/, 'all text escaped');
  assert.match(html, /data-rv-toggle="u1" data-active="1">Turn off/);
  assert.match(html, /data-rv-verify="u1"/);
  assert.doesNotMatch(html, /data-rv-verify="u2"/);
  assert.match(html, /1 of 4 answered · matched the key 1 of 1 · guessed 1 · overdue 1/, 'counts, never percentages');
  assert.match(html, /<progress class="rv-progress" max="4" value="1"/);
  assert.match(html, /data-rv-copy="reminder" data-rv-user="u1" data-rv-due=/);
  assert.match(html, /Assign 6<\/button>/);
  assert.match(html, /6 new · 2 to every reviewer · Dr &lt;A&gt; 4, Dr B 4 · 1 edited/);
  assert.match(html, /With reviewers<\/span><strong>5/);
  assert.match(html, /<details class="rv-spot" open><summary>Spot-check agreements \(1\)/);
  assert.match(html, /AI said the key is right<\/th><td>3<\/td><td>1<\/td><td>0<\/td><td>1/);
  assert.doesNotMatch(html, /style=/, 'no inline styles (CSP)');
  assert.match(reviewersAdminMarkup({ reviewers: [] }), /Add your first reviewer/);
  assert.match(reviewersAdminMarkup({ reviewers: null }), /Loading reviewers/);
});

test('ADR-251: invite and reminder texts carry the short reviewer link', () => {
  assert.match(inviteText({ displayName: 'Dr A' }), /https:\/\/medretica\.com\/reviewer/);
  // The invite must not suggest a new account, and its button names must be the reviewer page's own labels.
  const invite = inviteText({ displayName: 'Dr A' });
  assert.match(invite, /^Hi Dr A, thank you for agreeing to review/);
  assert.doesNotMatch(invite, /create an account/);
  const page = readFileSync(new URL('../web/reviewer-view.js', import.meta.url), 'utf8');
  for (const label of ['I agree', 'Save and show the key', 'Can\u2019t judge this', 'I was wrong', 'The key is wrong', 'Unsure', 'Report another problem', 'Taking a break?']) {
    assert.ok(invite.includes('"' + label + '"'), 'invite names ' + label);
    assert.ok(page.includes(label), 'reviewer page has ' + label);
  }
  assert.equal(reminderText({ displayName: 'Dr A', open: 3, overdue: 1 }), 'Hi Dr A, you have 3 Medretica questions to review (1 overdue). https://medretica.com/reviewer');
  assert.equal(reminderText({ displayName: 'Dr A', open: 1, overdue: 0 }), 'Hi Dr A, you have 1 Medretica question to review. https://medretica.com/reviewer');
});

test('ADR-252: reviewer card shows level, away, timing; overdue work can be extended, withdrawn or reassigned', () => {
  const html = reviewersAdminMarkup({ queue: 'overdue', overdueItem: '0', overview: { pipeline: { unassigned: 0, waiting: 1, reviewed: 0, needsYou: 1 },
    overdue: [{ assignmentId: 9, reviewerId: 'u1', questionVersionId: 'UPYQ-1@1', label: 'T', stem: 'S', reviewer: 'Dr A', dueAt: '2026-12-10T00:00:00Z' }], spotCheck: [], aiVsHuman: {} },
    reviewers: [
      { userId: 'u1', displayName: 'Dr A', level: 'L2', active: true, agreed: true, verified: true, assigned: 3, answered: 2, matched: 2, cantJudge: 1, medianSecondsToAnswer: 45, fastAnswers: 1, unclearExplanations: 2, awayUntil: '2026-12-31' },
      { userId: 'u2', displayName: 'Dr B', level: 'L1', active: true, agreed: true, verified: true, assigned: 0, answered: 0 }] });
  assert.match(html, /away until 31 Dec/);
  assert.match(html, /couldn’t judge 1 · usually 45 s per question · 1 answered in under 15 s · found 2 explanations unclear/);
  assert.match(html, /<p class="rv-face">matched the key 2 of 2 · 45 s · 1 under 15 s · 2 unclear<\/p>/);
  assert.match(html, /<select data-rv-level="u1"><option>L1<\/option><option selected>L2/);
  assert.match(html, /data-rv-change="extend" data-rv-assignment="9"/);
  assert.match(html, /data-rv-to="9"><option value="u2">Dr B<\/option><\/select>/, 'reassign offers only other active reviewers');
  assert.match(html, /<details class="rv-spot"><summary>Spot-check agreements \(0\)/);
  assert.doesNotMatch(html, /<details class="rv-spot" open>/, 'an empty sample stays closed');
});

test('ADR-254: category filters for assigning, bulk manage panel, categories view', async () => {
  const { filterControls, manageMarkup } = await import('../web/reviewers-admin.js');
  const { categoriesMarkup } = await import('../web/recalled-categories-view.js');
  const f = filterControls({ filter: { subject: 'Anaesthesia', image: 'with', guideline: true }, categories: { subjects: [{ subject: 'Anaesthesia' }, { subject: 'Pharmacology <x>' }] } });
  assert.match(f, /<option value="Anaesthesia" selected>Anaesthesia/);
  assert.match(f, /Pharmacology &lt;x&gt;/);
  assert.match(f, /<option value="with" selected>With image/);
  assert.match(f, /data-rv-filter="guideline" checked/);
  const reviewers = [{ userId: 'u1', displayName: 'Dr A', active: true }, { userId: 'u2', displayName: 'Dr B', active: true }, { userId: 'u3', displayName: 'Dr C', active: false }];
  const items = [{ assignmentId: 1, subject: 'Anaesthesia', label: 'T', image: true, doubleCheck: false, dueAt: '2026-12-20T00:00:00Z', stem: 'S <1>' },
    { assignmentId: 2, subject: 'Pharmacology', label: 'T', image: false, doubleCheck: true, dueAt: '2026-12-20T00:00:00Z', stem: 'S2' }];
  const m = manageMarkup({ userId: 'u1', items, selected: [1], subject: '', image: 'with' }, reviewers);
  assert.match(m, /Open questions: Dr A/);
  assert.match(m, /Select all shown \(1\)/);
  assert.match(m, /data-rv-mpick="1" checked/);
  assert.doesNotMatch(m, /data-rv-mpick="2"/, 'the image filter hides the question without an image');
  assert.match(m, /S &lt;1&gt;/);
  assert.match(m, /1 selected<\/span> <button type="button" data-rv-bulk="withdraw">Withdraw/);
  assert.match(m, /data-rv-bulk-to><option value="u2">Dr B<\/option><\/select>/, 'reassign offers only other active reviewers');
  assert.match(manageMarkup({ userId: 'u1', items: null, selected: [] }, reviewers), /Loading open questions/);
  const g = { total: 2, inPractice: 2, heldOut: 0, guidelineDependent: 1, keyCheck: { agrees: 2 }, taskType: { recall: 1, application: 1 }, exam: { 'INI-CET 2021': 2 }, review: { not_assigned: 2 } };
  const c = categoriesMarkup({ data: { subjects: [{ subject: 'Anaesthesia', total: 2, withImage: { ...g, total: 0 }, withoutImage: g }] } });
  assert.match(c, /Anaesthesia <span class="muted">2 questions/);
  assert.match(c, /With image: 0/);
  assert.match(c, /Without image: 2<\/summary>/);
  assert.match(c, /AI agrees with the key<\/span><b>2/);
  assert.match(c, /INI-CET 2021<\/span><b>2/);
  assert.match(c, /Not assigned<\/span><b>2/);
  assert.doesNotMatch(c, /style=/);
});
