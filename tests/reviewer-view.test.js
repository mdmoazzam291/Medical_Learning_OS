// ADR-251: Founding Reviewer page markup (tabs, Study-style question, verdict buttons, history, report).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageMarkup, itemMarkup, historyMarkup } from '../web/reviewer-view.js';
import { accountMarkup } from '../web/navigation-view.js';

const item = { assignmentId: 7, questionVersionId: 'UPYQ-1@2', label: 'Topic <t>', stem: 'Which <drug>?', options: [{ optionId: 'a', text: 'Alpha' }, { optionId: 'b', text: 'Beta' }], dueAt: '2026-12-20T00:00:00Z', images: 1, stage: 'answer', overdue: true, recheck: true };

test('ADR-251: answer stage — numbered options, confidence chips, report, sticky bar; no key', () => {
  const html = itemMarkup(item, { choice: 'b', sure: null });
  assert.match(html, /Topic &lt;t&gt;/); assert.match(html, /Which &lt;drug&gt;\?/);
  assert.match(html, /<span class="rv-key" aria-hidden="true">1<\/span>/);
  assert.match(html, /class="rv-option is-selected"><input type="radio" name="rv-option" value="b" checked>/);
  assert.match(html, /Overdue/); assert.match(html, /Re-check: you saw an earlier version/);
  assert.match(html, /data-zoom aria-label="Open image 1 larger"/);
  assert.match(html, /Report another problem/);
  assert.match(html, /Choose how sure you are[\s\S]*data-answer aria-disabled="true"/);
  assert.doesNotMatch(html, /The key says|style=/);
  assert.match(itemMarkup(item, { choice: 'b', sure: 2 }), /Enter saves[\s\S]*data-answer>/);
});

test('ADR-251: verdict stage — right and wrong with words and marks, three verdict buttons, source suggestions', () => {
  const html = itemMarkup({ ...item, stage: 'verdict', chosenOptionId: 'b', answerOptionId: 'a', explanation: 'Because.' }, { verdict: 'key_wrong', sources: ['Miller 9e <p>'], sourceError: 'Add a source' });
  assert.match(html, /rv-result-wrong"><span aria-hidden="true">✗<\/span> You chose <b>b\)<\/b> Beta/);
  assert.match(html, /rv-result-right"><span aria-hidden="true">✓<\/span> The key says <b>a\)<\/b> Alpha/);
  assert.equal((html.match(/class="rv-verdict( is-selected)?"/g) || []).length, 3);
  assert.match(html, /\(required\)[\s\S]*required aria-required="true"/);
  assert.match(html, /<option value="Miller 9e &lt;p&gt;">/);
  assert.match(html, /role="alert">Add a source/);
});

test('ADR-251: page tabs, empty state, history outcomes and the account menu link', () => {
  const queue = { done: 3, open: 0, doneThisWeek: 2, nextDueAt: null, sources: [], items: [] };
  const work = pageMarkup({ phase: 'work', tab: 'work', queue });
  assert.match(work, /data-tab="work" aria-current="page">To review/);
  assert.match(work, /<b>3<\/b> of 3 done · 2 this week/);
  assert.match(work, /All done for now/);
  assert.match(pageMarkup({ phase: 'loading' }), /data-skeleton/);
  assert.match(pageMarkup({ phase: 'agree' }), /data-agree/);
  const agreement = pageMarkup({ phase: 'work', tab: 'agreement', queue, me: { consentName: true, consentCertificate: false } });
  assert.match(agreement, /your name may be shown[\s\S]*no certificate/);
  assert.match(agreement, /invisible mark linked to your account/);
  const h = historyMarkup({ items: [{ label: 'T', answeredAt: '2026-12-15T00:00:00Z', stem: 'S', chosenOptionId: 'b', chosenText: 'Beta', answerOptionId: 'a', answerText: 'Alpha', matched: false, verdict: 'key_wrong', source: 'Miller', outcome: 'key_kept', ownerNote: 'Checked <it>' }] });
  assert.match(h, /Owner kept the key/); assert.match(h, /Owner’s note: Checked &lt;it&gt;/); assert.match(h, /key a\) Alpha/);
  assert.match(historyMarkup({ items: [] }), /No answers yet/);
  assert.match(accountMarkup({ signedIn: true, isReviewer: true }), /href="\/web\/reviewer.html">.*Review questions/);
  assert.doesNotMatch(accountMarkup({ signedIn: true }), /Review questions/);
});
