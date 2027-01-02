// ADR-251: Founding Reviewer page markup (tabs, Study-style question, verdict buttons, history, report).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageMarkup, itemMarkup, historyMarkup, reviewerRedrawPlan, filterHistoryItems } from '../web/reviewer-view.js';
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
  assert.match(html, /id="rv-stem"/);
  assert.match(html, /rv-result-wrong"><span aria-hidden="true">✗<\/span> You chose <b>2\)<\/b> Beta/);
  assert.match(html, /rv-result-right"><span aria-hidden="true">✓<\/span> The key says <b>1\)<\/b> Alpha/);
  assert.match(html, /<details class="rv-explanation" open>/);
  assert.equal((html.match(/class="rv-verdict( is-selected)?"/g) || []).length, 3);
  assert.match(html, /\(required\)[\s\S]*required aria-required="true"/);
  assert.match(html, /<option value="Miller 9e &lt;p&gt;">/);
  assert.match(html, /role="alert">Add a source/);
});

test('ADR-251: page tabs, empty state, history outcomes and the account menu link', () => {
  const queue = { done: 3, open: 0, doneThisWeek: 2, nextDueAt: null, sources: [], items: [] };
  const work = pageMarkup({ phase: 'work', tab: 'work', queue });
  assert.match(work, /data-tab="work" aria-current="page">To review/);
  const nav = work.match(/<nav class="rv-tabs"[^>]*>[\s\S]*?<\/nav>/)[0];
  assert.doesNotMatch(nav, /agreement/i, 'the saved agreement is not a third tab');
  assert.match(work, /class="text-button" data-tab="agreement">Your agreement/);
  assert.match(work, /^<div class="reviewer-page"><h1>Review questions<\/h1><nav class="rv-tabs"/);
  assert.doesNotMatch(pageMarkup({ phase: 'agree' }), /rv-tabs/, 'the first agreement step has no section tabs');
  assert.match(work, /<b>3<\/b> of 3 done · 2 this week/);
  assert.match(work, /No pending previews/);
  assert.match(pageMarkup({ phase: 'loading' }), /data-skeleton/);
  assert.match(pageMarkup({ phase: 'agree' }), /data-agree/);
  const agreement = pageMarkup({ phase: 'work', tab: 'agreement', queue, me: { consentName: true, consentCertificate: false } });
  assert.match(agreement, /data-tab="agreement" aria-current="page">Your agreement/);
  assert.match(agreement, /your name may be shown[\s\S]*no certificate/);
  assert.match(agreement, /invisible mark linked to your account/);
  const h = historyMarkup({ items: [{ label: 'T', answeredAt: '2026-12-15T00:00:00Z', stem: 'S', chosenOptionId: 'b', chosenText: 'Beta', answerOptionId: 'a', answerText: 'Alpha', matched: false, verdict: 'key_wrong', source: 'Miller', outcome: 'key_kept', ownerNote: 'Checked <it>' }] });
  assert.match(h, /Owner kept the key/); assert.match(h, /Owner’s note: Checked &lt;it&gt;/); assert.match(h, /key a\) Alpha/);
  assert.match(historyMarkup({ items: [] }), /No answers yet/);
  assert.match(accountMarkup({ signedIn: true, isReviewer: true }), /href="\/web\/reviewer.html">.*Review questions/);
  assert.doesNotMatch(accountMarkup({ signedIn: true }), /Review questions/);
});

test("ADR-252: can't judge, source in parts, explanation rating, last answer and away", async () => {
  const { rateMarkup } = await import('../web/reviewer-view.js');
  assert.match(itemMarkup(item, {}), /data-cant-judge>Can’t judge this/);
  const v = itemMarkup({ ...item, stage: 'verdict', chosenOptionId: 'b', answerOptionId: 'a', explanation: 'Because.' }, { verdict: 'unsure', edition: '9e' });
  assert.match(v, /data-source list="rv-sources"[\s\S]*data-source-edition autocomplete="off" value="9e"[\s\S]*data-source-locator/);
  assert.match(v, /data-rate="unclear" data-rate-id="7"/);
  assert.match(rateMarkup(7, { 7: 'clear' }), /you rated the explanation clear/);
  const queue = { done: 1, open: 1, doneThisWeek: 1, nextDueAt: null, sources: [], items: [item] };
  const page = pageMarkup({ phase: 'work', tab: 'work', queue, last: { assignmentId: 6, explanation: 'Why <b>' }, rated: {}, me: { awayUntil: '2026-12-31' } });
  assert.match(page, /Your last answer matched the key[\s\S]*Why &lt;b&gt;[\s\S]*data-rate-id="6"/);
  assert.match(page, /Paused until 31 Dec[\s\S]*data-away-clear/);
  assert.match(pageMarkup({ phase: 'work', tab: 'work', queue, me: {} }), /Taking a break\?[\s\S]*data-away-date/);
});

test('ADR-253: Unclear opens the "what is wrong" form', async () => {
  const { rateMarkup } = await import('../web/reviewer-view.js');
  const form = rateMarkup(7, {}, { id: 7, issues: ['confusing'], note: 'Too <long>', error: 'Tick at least one problem or say what is wrong.' });
  assert.match(form, /What is wrong with the explanation\?/);
  assert.equal((form.match(/data-unclear-issue/g) || []).length, 5);
  assert.match(form, /value="confusing" checked/);
  assert.match(form, /Too &lt;long&gt;<\/textarea>/);
  assert.match(form, /role="alert">Tick at least one problem/);
  assert.match(rateMarkup(7, {}, { id: 8 }), /data-rate="unclear" data-rate-id="7"/, 'the form opens only for its own question');
});

test('same-question redraws restore place; a new question does not', () => {
  const here = { phase: 'work', tab: 'work', assignmentId: 7 };
  assert.deepEqual(reviewerRedrawPlan(here, here), { focus: 'restore', scroll: 'restore' });
  assert.deepEqual(reviewerRedrawPlan(here, { ...here, assignmentId: 8 }), { focus: 'stem', scroll: 'stem' });
  assert.deepEqual(reviewerRedrawPlan(here, { ...here, assignmentId: null }), { focus: 'done', scroll: 'top' });
  assert.deepEqual(reviewerRedrawPlan(here, { ...here, tab: 'history', assignmentId: null }), { focus: 'tab', scroll: 'top' });
  assert.equal(reviewerRedrawPlan(null, here).focus, 'stem');
});

test('the key and the source stay hidden until the reviewer has answered and chosen a verdict', () => {
  assert.doesNotMatch(itemMarkup(item, { choice: 'a', sure: 2 }), /The key says|data-source/);
  const verdict = itemMarkup({ ...item, stage: 'verdict', chosenOptionId: 'b', answerOptionId: 'a', explanation: 'Because.' }, {});
  assert.match(verdict, /The key says/);
  assert.doesNotMatch(verdict, /data-source/);
  assert.match(itemMarkup({ ...item, stage: 'verdict', chosenOptionId: 'b', answerOptionId: 'a', explanation: 'Because.' }, { verdict: 'reviewer_wrong' }), /Source \(optional\)/);
});

test('history filters use the fields the history payload already has', () => {
  const items = [
    { label: 'T', answeredAt: '2026-12-15T00:00:00Z', stem: 'Kept stem', chosenOptionId: 'a', chosenText: 'Alpha', matched: true, outcome: 'key_kept' },
    { label: 'T', answeredAt: '2026-12-16T00:00:00Z', stem: 'Waiting stem', chosenOptionId: 'b', chosenText: 'Beta', answerOptionId: 'a', answerText: 'Alpha', matched: false, outcome: 'waiting' }
  ];
  assert.deepEqual(filterHistoryItems(items, { outcome: 'waiting' }).map((x) => x.stem), ['Waiting stem']);
  assert.deepEqual(filterHistoryItems(items, { matched: 'matched' }).map((x) => x.stem), ['Kept stem']);
  const html = historyMarkup({ items, filter: { outcome: 'key_kept' } });
  assert.match(html, /Kept stem/);
  assert.doesNotMatch(html, /Waiting stem/);
  assert.match(html, /data-history-outcome/);
  assert.match(historyMarkup({ items: [] }), /No answers yet/);
  assert.doesNotMatch(historyMarkup({ items: [], filter: { outcome: 'waiting' } }), /data-history-outcome/);
});
