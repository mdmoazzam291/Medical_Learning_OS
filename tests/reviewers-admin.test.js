// ADR-250: Admin › Reviewers is its own view; the Questions tray keeps only reviewer results and Keep key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reviewersAdminMarkup } from '../web/reviewers-admin.js';
import { adminView, adminViewFor } from '../src/domain/admin-view-registry.js';

test('ADR-250: Reviewers view in the Admin content area', () => {
  const v = adminView('reviewers');
  assert.deepEqual([v.area, v.title, v.hash, v.panels], ['content', 'Reviewers', '#admin-reviewers', ['reviewers']]);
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

test('ADR-250: reviewers table escapes names and shows actions', () => {
  const html = reviewersAdminMarkup({ reviewers: [
    { userId: 'u1', displayName: 'Dr <A>', level: 'L1', active: true, agreed: true, consentName: true, verified: false, registrationNo: 'R-1', assigned: 4, answered: 1 },
    { userId: 'u2', displayName: 'Dr B', level: 'L1', active: false, agreed: false, verified: true, registrationNo: null, assigned: 0, answered: 0 }] });
  assert.match(html, /Dr &lt;A&gt;/);
  assert.match(html, /data-rv-toggle="u1" data-active="1">Turn off/);
  assert.match(html, /data-rv-verify="u1"/);
  assert.doesNotMatch(html, /data-rv-verify="u2"/);
  assert.match(html, /1 of 4/);
  assert.match(html, /data-rv-assign/);
  assert.match(reviewersAdminMarkup({ reviewers: [] }), /No reviewers yet/);
});
