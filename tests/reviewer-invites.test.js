// ADR-255: pending reviewer invites, and the Add a reviewer dialog that offers them. Synthetic only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, ADMIN } from './helpers/recalled-review-setup.js';
import { reviewersAdminMarkup, signUpText, inviteText } from '../web/reviewers-admin.js';
import { pageMarkup } from '../web/reviewer-view.js';

const NEW = 'cccccccc-0000-4000-8000-000000000009';

test('ADR-255: no account → 404 unless the owner asks for a pending invite; one open invite per email', async () => {
  const { owner } = await setup();
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'New.Doc@Example.com', displayName: 'Dr N' })).body.error, 'recalled_reviewer_email_not_found');
  const saved = await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'New.Doc@Example.com', displayName: 'Dr N', registrationNo: 'KMC 1', pendingInvite: true });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.contractId, 'recalled-reviewer-invite-v1');
  assert.equal(saved.body.email, 'new.doc@example.com', 'stored lower-case');
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'new.doc@example.com', displayName: 'Dr N', pendingInvite: true })).status, 409);
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { userId: NEW, displayName: 'X', pendingInvite: true })).status, 400, 'invite is for an email only');
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'x@example.com', displayName: 'X', level: 'L2', pendingInvite: true })).status, 400, 'no other fields');
  const list = (await owner('GET', '/nmc-preview/recalled-reviewers')).body;
  assert.deepEqual(list.invites.map((i) => [i.email, i.displayName, i.registrationNo]), [['new.doc@example.com', 'Dr N', 'KMC 1']]);
  assert.equal(list.reviewers.length, 0);
});

test('ADR-255: the invite links on the reviewer page only once that email is confirmed', async () => {
  const { owner, as, directory } = await setup();
  await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'new.doc@example.com', displayName: 'Dr N', pendingInvite: true });
  assert.deepEqual((await as(NEW)('GET', '/reviewer/me')).body, { contractId: 'recalled-reviewer-me-v1', reviewer: false }, 'no account with that email yet');
  directory.push({ id: NEW, email: 'New.Doc@example.com', emailConfirmedAt: null });
  assert.equal((await as(NEW)('GET', '/reviewer/me')).body.inviteWaiting, 'confirm_email', 'unconfirmed email: waits');
  assert.equal((await owner('GET', '/nmc-preview/recalled-reviewers')).body.invites.length, 1, 'still open');
  directory.at(-1).emailConfirmedAt = '2026-12-15T12:00:00Z';
  const me = (await as(NEW)('GET', '/reviewer/me')).body;
  assert.equal(me.reviewer, true);
  assert.equal(me.displayName, 'Dr N');
  assert.equal(me.agreed, false, 'still has to accept the agreement');
  const list = (await owner('GET', '/nmc-preview/recalled-reviewers')).body;
  assert.equal(list.invites.length, 0);
  assert.deepEqual(list.reviewers.map((r) => r.userId), [NEW]);
});

test('ADR-255: opening Admin › Reviewers links a confirmed account too; another email never links', async () => {
  const { owner, as, directory, d1 } = await setup();
  await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'new.doc@example.com', displayName: 'Dr N', pendingInvite: true });
  directory.push({ id: NEW, email: 'new.doc@example.com.au', emailConfirmedAt: '2026-12-15T00:00:00Z' });
  assert.equal((await as(NEW)('GET', '/reviewer/me')).body.reviewer, false, 'a longer email that only contains it does not link');
  directory.push({ id: 'cccccccc-0000-4000-8000-00000000000a', email: 'new.doc@example.com', emailConfirmedAt: '2026-12-15T00:00:00Z' });
  const list = (await owner('GET', '/nmc-preview/recalled-reviewers')).body;
  assert.equal(list.invites.length, 0);
  assert.deepEqual(list.reviewers.map((r) => r.userId), ['cccccccc-0000-4000-8000-00000000000a']);
  const row = await d1.prepare("SELECT closed_reason, linked_user_id, invited_by FROM recalled_reviewer_invites").first();
  assert.deepEqual({ ...row }, { closed_reason: 'linked', linked_user_id: 'cccccccc-0000-4000-8000-00000000000a', invited_by: ADMIN });
  const event = await d1.prepare("SELECT action, actor_id FROM recalled_reviewer_events").first();
  assert.deepEqual({ ...event }, { action: 'added', actor_id: ADMIN }, 'recorded as added by the owner who invited');
});

test('ADR-255: cancel, the owner\'s own email, a suspended account', async () => {
  const { owner, as, directory } = await setup();
  const inv = (await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'new.doc@example.com', displayName: 'Dr N', pendingInvite: true })).body;
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers/invites/cancel', { id: inv.id })).status, 200);
  assert.equal((await owner('POST', '/nmc-preview/recalled-reviewers/invites/cancel', { id: inv.id })).status, 404, 'closed once');
  directory.push({ id: NEW, email: 'new.doc@example.com', emailConfirmedAt: '2026-12-15T00:00:00Z' });
  assert.equal((await as(NEW)('GET', '/reviewer/me')).body.reviewer, false, 'a cancelled invite never links');
  // The owner's own email.
  directory.push({ id: ADMIN, email: 'owner@example.com', emailConfirmedAt: '2026-12-15T00:00:00Z' });
  await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'owner2@example.com', displayName: 'Me', pendingInvite: true });
  directory.at(-1).email = 'owner2@example.com';
  assert.equal((await as(ADMIN)('GET', '/reviewer/me')).body.reviewer, false, 'never makes the owner a reviewer');
  // Suspended.
  await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'sus@example.com', displayName: 'S', pendingInvite: true });
  directory.push({ id: 'cccccccc-0000-4000-8000-00000000000b', email: 'sus@example.com', emailConfirmedAt: '2026-12-15T00:00:00Z', bannedUntil: '2099-01-01T00:00:00Z' });
  assert.equal((await as('cccccccc-0000-4000-8000-00000000000b')('GET', '/reviewer/me')).body.reviewer, false);
});

test('ADR-255: the invites table cannot be deleted from or reopened', async () => {
  const { owner, d1 } = await setup();
  const inv = (await owner('POST', '/nmc-preview/recalled-reviewers', { email: 'new.doc@example.com', displayName: 'Dr N', pendingInvite: true })).body;
  await assert.rejects(d1.prepare('DELETE FROM recalled_reviewer_invites').run(), /append_only/);
  await assert.rejects(d1.prepare("UPDATE recalled_reviewer_invites SET display_name = 'X'").run(), /append_only/);
  await owner('POST', '/nmc-preview/recalled-reviewers/invites/cancel', { id: inv.id });
  await assert.rejects(d1.prepare('UPDATE recalled_reviewer_invites SET closed_at = NULL, closed_reason = NULL, closed_by = NULL').run(), /append_only/);
});

test('ADR-255: the dialog keeps what was typed, names the email, offers the invite; sign-up message and waiting page', () => {
  const base = { reviewers: [], overview: null, invites: [], addOpen: true };
  const html = reviewersAdminMarkup({ ...base, draft: { who: 'momin@example.com', name: 'Dr Momin Choudhary', reg: '' }, addNotFound: true, addError: 'No Medretica account for momin@example.com.' });
  assert.match(html, /data-rv-id[^>]*value="momin@example\.com"/);
  assert.match(html, /data-rv-name[^>]*value="Dr Momin Choudhary"/);
  assert.match(html, /data-rv-invite-save/);
  assert.match(html, /data-rv-copy-signup/);
  assert.match(html, /Name \(used in your invite message\)/);
  assert.doesNotMatch(reviewersAdminMarkup({ ...base, draft: {} }), /data-rv-invite-save/, 'offered only after the lookup failed');
  const list = reviewersAdminMarkup({ ...base, addOpen: false, queue: 'invites', invites: [{ id: 3, email: 'a@example.com', displayName: 'Dr <A>', invitedAt: '2026-12-16T00:00:00Z' }] });
  assert.match(list, /Waiting for sign-up \(1\)/);
  assert.match(list, /Dr &lt;A&gt;/);
  assert.match(list, /data-rv-invite-cancel="3"/);
  const msg = signUpText({ email: 'momin@example.com', displayName: 'Dr Momin Choudhary' });
  assert.match(msg, /^Hi Dr Momin Choudhary, thank you for agreeing to review/);
  assert.match(msg, /with this email: momin@example\.com/);
  assert.match(msg, /https:\/\/medretica\.com\/reviewer/);
  assert.doesNotMatch(inviteText({ displayName: 'X' }), /create an account/);
  assert.match(pageMarkup({ phase: 'not-reviewer', me: { reviewer: false, inviteWaiting: 'confirm_email' } }), /Your reviewer invite is waiting/);
  assert.match(pageMarkup({ phase: 'not-reviewer', me: { reviewer: false } }), /signed in with the email you gave the owner/);
});
