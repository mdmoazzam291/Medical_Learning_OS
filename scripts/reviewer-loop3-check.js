// Loop 3 checks for the reviewer workstation. Not wired into CI.
// Fictional questions only. Chromium here; WebKit only when BROWSER_ENGINE=webkit and the host can launch it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { AXE_WCAG_TAGS, evaluateAccessibility } from './accessibility-gate.js';

const playwright = await import(process.env.PLAYWRIGHT_MODULE_URL || 'playwright');
const engineName = process.env.BROWSER_ENGINE === 'webkit' ? 'webkit' : 'chromium';
const engine = engineName === 'webkit' ? playwright.webkit : playwright.chromium;
const port = Number(process.env.PORT || 3214);
const origin = process.env.APP_URL || 'http://127.0.0.1:' + port;
const axeSource = await readFile(process.env.AXE_CORE_PATH || '/tmp/mlos-a11y/node_modules/axe-core/axe.min.js', 'utf8');
const foundation = await readFile(new URL('../web/ui-foundation.css', import.meta.url), 'utf8');
assert.match(foundation, /top:calc\(100dvh - 4\.75rem - var\(--safe-bottom\)\)/, 'the phone save bar is offset by the safe-area token');
assert.match(foundation, /padding-bottom:calc\(4\.75rem \+ var\(--safe-bottom\)\)/, 'the page reserves the safe-area token under the save bar');

const answer = {
  assignmentId: 7, questionVersionId: 'SYNTH-1', label: 'Synthetic topic', stage: 'answer', images: 1, overdue: true, recheck: true,
  stem: 'A fictional 70-year-old has chest pain that is not from any real record. Which invented pathway is blocked?',
  options: [
    { optionId: 'a', text: 'Alpha pathway, with a deliberately long option so wrapping can be checked on a narrow phone.' },
    { optionId: 'b', text: 'Beta pathway' },
    { optionId: 'c', text: 'Gamma pathway \u0627\u0644\u0645\u0633\u0627\u0631 \u0627\u0644\u0648\u0647\u0645\u064a' },
    { optionId: 'd', text: 'Delta ' + 'pathway '.repeat(12) }
  ]
};
const verdict = { ...answer, stage: 'verdict', chosenOptionId: 'b', answerOptionId: 'a', explanation: 'Because the fictional pathway is blocked. This explanation is long enough to sit above the verdicts.' };
const nextItem = { ...answer, assignmentId: 8, questionVersionId: 'SYNTH-2', stem: 'A second fictional question, with no shared answer.', options: answer.options.map((o) => ({ ...o })) };

function reviewerHtml(attrs, boot = 'answer') {
  return `<!doctype html><html lang="en" ${attrs}><head><meta charset="utf-8"><title>Review questions · Medretica</title>
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <link rel="stylesheet" href="/web/styles.css"><link rel="stylesheet" href="/web/navigation.css"><link rel="stylesheet" href="/web/ui-foundation.css"></head>
    <body><div id="root"></div><script type="module">
    import { mountReviewer } from '/web/reviewer-view.js';
    const answer = ${JSON.stringify(answer)};
    const verdict = ${JSON.stringify(verdict)};
    const nextItem = ${JSON.stringify(nextItem)};
    window.answerCalls = 0; window.imageLoads = 0; window.saved = null;
    window.mode = ${JSON.stringify(boot)};
    const queue = () => {
      if (window.mode === 'empty') return { done: 2, open: 0, doneThisWeek: 2, sources: [], items: [] };
      if (window.mode === 'verdict') return { done: 1, open: 1, doneThisWeek: 1, sources: ['Miller 9e'], items: [{ ...verdict, chosenOptionId: window.saved?.optionId || 'b' }] };
      if (window.mode === 'next') return { done: 2, open: 1, doneThisWeek: 2, sources: [], items: [nextItem] };
      return { done: 1, open: 1, doneThisWeek: 1, sources: ['Miller 9e'], items: [answer] };
    };
    const cloud = {
      reviewerMe: async () => {
        if (window.mode === 'hold') await new Promise((r) => { window.release = r; });
        if (window.mode === 'denied') return { reviewer: false };
        if (window.mode === 'boom') throw new Error('offline');
        return { reviewer: true, agreed: true };
      },
      reviewerQueue: async () => {
        if (window.holdQueue) await new Promise((r) => { window.releaseQueue = r; });
        return queue();
      },
      reviewerAnswer: async (body) => {
        window.answerCalls += 1;
        if (window.mode === 'slow') await new Promise((r) => { window.release = r; });
        if (window.mode === 'fail') { window.mode = 'answer'; throw Object.assign(new Error('offline'), { code: 'offline' }); }
        if (window.mode === 'stale' || window.mode === 'closed') {
          const code = window.mode === 'stale' ? 'recalled_review_stale' : 'recalled_review_closed';
          window.mode = window.afterSave || (code === 'recalled_review_closed' ? 'empty' : 'next');
          throw Object.assign(new Error(code), { code });
        }
        if (window.mode === 'lose') { window.mode = 'answer'; window.saved = body; throw Object.assign(new Error('network'), { code: 'network' }); }
        if (window.saved && window.saved.optionId !== body.optionId) body = window.saved;
        window.saved = window.saved || body;
        window.mode = window.afterSave || 'verdict';
        return { matched: false, alreadySaved: window.answerCalls > 1, chosenOptionId: window.saved.optionId, explanation: verdict.explanation };
      },
      reviewerVerdict: () => { window.verdictCalls = (window.verdictCalls || 0) + 1; return new Promise((r) => { window.release = () => { window.mode = 'empty'; r({}); }; }); },
      reviewerHistory: async () => ({ items: [
        { label: 'Synthetic', answeredAt: '2026-12-15T00:00:00Z', stem: 'Kept fictional stem', chosenOptionId: 'a', chosenText: 'Alpha', matched: true, outcome: 'key_kept' },
        { label: 'Synthetic', answeredAt: '2026-12-16T00:00:00Z', stem: 'Waiting fictional stem', chosenOptionId: 'b', chosenText: 'Beta', answerOptionId: 'a', answerText: 'Alpha', matched: false, outcome: 'waiting' }
      ] }),
      reviewerCantJudge: async () => { window.mode = 'empty'; return {}; },
      recalledImage: async () => { window.imageLoads += 1; return new Blob([new Uint8Array([71, 73, 70, 56, 57, 97])], { type: 'image/gif' }); }
    };
    const session = async () => window.mode === 'signedout' ? null : { id: 'synthetic' };
    mountReviewer({ root: document.querySelector('#root'), cloud, getSession: session,
      loadImage: async (img) => {
        window.imageLoads += 1;
        if (window.mode === 'imgfail') throw new Error('image');
        img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
      } });
    </script></body></html>`;
}

const deskHtml = (attrs) => `<!doctype html><html lang="en" ${attrs}><head><meta charset="utf-8"><title>Admin · Medretica</title>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="stylesheet" href="/web/styles.css"><link rel="stylesheet" href="/web/navigation.css"><link rel="stylesheet" href="/web/ui-foundation.css"></head>
  <body><div id="owner-reviewers"></div><script type="module">
  import { mountReviewersAdmin } from '/web/reviewers-admin.js';
  const spot = [{ label: 'Synthetic', reviewer: 'Synthetic A', confidence: 3, stem: 'A fictional agreement.', key: '1', keyText: 'Alpha' }];
  mountReviewersAdmin({
    root: document.querySelector('#owner-reviewers'),
    reviewers: async () => window.deskEmpty ? { reviewers: [], invites: [], overview: { pipeline: { unassigned: 0, waiting: 0, reviewed: 0, needsYou: 0 }, overdue: [], spotCheck: [] } } : { reviewers: [
      { userId: 'r1', displayName: 'Synthetic A', active: true, agreed: true, verified: true, level: 'L2', assigned: 4, answered: 2, matched: 1, open: 2, overdue: 1, flagged: 1, medianSecondsToAnswer: 45, fastAnswers: 1, unclearExplanations: 1 },
      { userId: 'r2', displayName: 'Synthetic B', active: true, agreed: true, verified: true, level: 'L1', assigned: 2, answered: 2, matched: 2, open: 0 }
    ], invites: [], overview: { pipeline: { unassigned: 3, waiting: 2, reviewed: 4, needsYou: 1 }, overdue: [{ assignmentId: 9, label: 'Synthetic', reviewer: 'Synthetic A', dueAt: '2026-12-01', stem: 'A fictional overdue stem.' }], spotCheck: spot, aiVsHuman: [] } },
    openAssignments: async () => ({ items: [{ assignmentId: 3, subject: 'Synthetic', label: 'S1', stem: 'A fictional open question.', dueAt: '2026-12-20', image: false }] }),
    setReviewer: async () => ({}), assignReview: async () => ({ questions: 0, doubleChecked: 0, perReviewer: [], dueAt: '2026-12-25' })
  });
  </script></body></html>`;

let server;
if (!process.env.APP_URL) {
  server = spawn(process.execPath, ['scripts/serve.js'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  for (let i = 0; i < 40; i += 1) {
    try { if ((await fetch(origin + '/healthz')).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
}

const browser = await engine.launch({ headless: true });
const observations = [];
async function open(html, viewport, options = {}) {
  const page = await browser.newPage({ viewport, reducedMotion: options.reducedMotion || 'reduce', colorScheme: options.colorScheme || 'light', forcedColors: options.forcedColors });
  page.on('pageerror', (error) => page.__errors.push(error.message));
  page.__errors = [];
  await page.route(origin + '/__loop3', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto(origin + '/__loop3');
  return page;
}
async function axe(page, name, viewport) {
  await page.addScriptTag({ content: axeSource });
  const result = await page.evaluate(async (tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations'] }), AXE_WCAG_TAGS);
  observations.push({ page: name, viewport, violations: result.violations });
}
function hiddenKey(text) {
  assert.equal(/The key says|answerOptionId|Because the fictional pathway/.test(text), false, 'key or explanation leaked: ' + text.slice(0, 180));
}

try {
  const phone = { width: 393, height: 852 };
  const page = await open(reviewerHtml('data-palette="sage_precision"'), phone);
  await page.locator('#rv-stem').waitFor();
  hiddenKey(await page.locator('body').innerText());
  const tree = await page.locator('#main').ariaSnapshot();
  hiddenKey(tree);
  assert.equal(await page.locator('[data-source], .rv-explanation, .rv-result').count(), 0);
  const names = [];
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    names.push(await page.evaluate(() => {
      const node = document.activeElement;
      return node?.closest?.('label')?.innerText || node?.innerText || node?.getAttribute?.('aria-label') || node?.tagName;
    }));
  }
  assert.ok(names.some((n) => /Alpha pathway/.test(n || '')), 'tab order reaches the first option: ' + names.join(' | '));
  await page.keyboard.press('1');
  const outline = await page.locator('.rv-option.is-selected').evaluate((node) => getComputedStyle(node).outlineStyle);
  assert.notEqual(outline, 'none', 'the selected option shows a focus outline');
  const target = await page.locator('[data-cant-judge]').boundingBox();
  assert.ok(target.height >= 24 && target.width >= 24, 'Can\'t judge is at least 24px (WCAG 2.2 AA 2.5.8): ' + target.height);
  await axe(page, 'reviewer-blind-selected', '393x852');

  await page.locator('text=Certain').click();
  await page.evaluate(() => { window.mode = 'slow'; });
  await page.keyboard.press('Enter');
  await page.locator('[data-answer]').click({ force: true });
  assert.equal(await page.evaluate(() => window.answerCalls), 1, 'Enter and a second click send one request');
  assert.equal(await page.locator('[data-answer]').isDisabled(), true);
  assert.equal(await page.locator('input[name="rv-option"][value="a"]').isDisabled(), true, 'options cannot change during the save');
  const before = await page.evaluate(() => history.length);
  await page.evaluate(() => { window.holdQueue = true; window.release(); });
  await page.keyboard.press('Enter');
  await page.locator('[data-answer]').click({ force: true });
  assert.equal(await page.evaluate(() => window.answerCalls), 1, 'Enter during the queue refresh must not send again');
  assert.equal(await page.locator('[data-answer]').isDisabled(), true, 'the save stays locked until the refreshed queue is shown');
  await page.evaluate(() => { window.holdQueue = false; window.releaseQueue(); });
  await page.locator('text=The key says').waitFor();
  assert.equal(await page.evaluate(() => history.length), before, 'saving does not push a history entry');
  await axe(page, 'reviewer-mismatch', '393x852');

  for (const label of ['I was wrong', 'The key is wrong', 'Unsure']) {
    await page.getByText(label, { exact: true }).click();
    if (label !== 'I was wrong') await page.locator('[data-source]').waitFor();
    const clearHit = await page.evaluate(() => {
      const btn = document.querySelector('button[data-rate="clear"]');
      const tabs = document.querySelector('.rv-tabs').getBoundingClientRect();
      const r = btn.getBoundingClientRect();
      const overlap = Math.max(0, Math.min(r.bottom, tabs.bottom) - Math.max(r.top, tabs.top));
      return { w: r.width, h: r.height, overlap, uncovered: r.height - overlap };
    });
    assert.ok(clearHit.w >= 24 && clearHit.h >= 24 && (clearHit.overlap < 1 || clearHit.uncovered >= 24), 'Clear stays a 24px target beside the tabs after ' + label + ': ' + JSON.stringify(clearHit));
    await axe(page, 'reviewer-verdict-' + label, '393x852');
  }
  await page.locator('[data-source]').fill('M');
  await page.locator('[data-verdict]').click();
  await page.locator('.field-error').waitFor();
  await axe(page, 'reviewer-source-error', '393x852');
  await page.getByRole('button', { name: 'Unclear' }).click();
  await page.locator('.rv-unclear').waitFor();
  await axe(page, 'reviewer-rating-unclear', '393x852');
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.locator('text=Waiting fictional stem').waitFor();
  await axe(page, 'reviewer-history', '393x852');
  await page.close();

  const lost = await open(reviewerHtml(''), phone);
  await lost.locator('#rv-stem').waitFor();
  await lost.evaluate(() => { window.mode = 'lose'; window.afterSave = 'verdict'; });
  await lost.keyboard.press('2');
  await lost.getByRole('radio', { name: 'Guessing' }).check();
  await lost.locator('[data-answer]').click();
  await lost.locator('text=Save unconfirmed. Check saved progress').waitFor();
  assert.equal(await lost.locator('input[name="rv-option"][value="b"]').isChecked(), true, 'a lost response keeps the choice');
  hiddenKey(await lost.locator('body').innerText());
  await lost.keyboard.press('1');
  await lost.locator('[data-answer]').click();
  await lost.locator('text=The key says').waitFor();
  const shown = await lost.locator('.rv-result-wrong').innerText();
  assert.match(shown, /2\)/, 'the repeated save shows the first saved choice, not the later click');
  await lost.close();

  const stale = await open(reviewerHtml(''), phone);
  await stale.locator('#rv-stem').waitFor();
  await stale.evaluate(() => { window.mode = 'stale'; window.afterSave = 'next'; });
  await stale.keyboard.press('1');
  await stale.locator('text=Certain').click();
  await stale.locator('[data-answer]').click();
  await stale.locator('text=no longer open').waitFor();
  await stale.locator('text=A second fictional question').waitFor();
  assert.equal(await stale.locator('input[name="rv-option"]:checked').count(), 0, 'the previous choice does not stick to the next question');
  hiddenKey(await stale.locator('body').innerText());
  await axe(stale, 'reviewer-after-stale', '393x852');
  await stale.close();

  const closed = await open(reviewerHtml(''), phone);
  await closed.locator('#rv-stem').waitFor();
  await closed.evaluate(() => { window.mode = 'closed'; });
  await closed.keyboard.press('1');
  await closed.locator('text=Certain').click();
  await closed.locator('[data-answer]').click();
  await closed.locator('text=recalled_review_closed').waitFor();
  await closed.locator('text=No pending previews').waitFor();
  await axe(closed, 'reviewer-empty', '393x852');
  await closed.close();

  const img = await open(reviewerHtml('', 'imgfail'), phone);
  await img.locator('#rv-stem').waitFor();
  await img.waitForFunction(() => document.querySelector('img[data-qv]')?.alt === 'Image could not load');
  hiddenKey(await img.locator('body').innerText());
  const overflow = await img.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  assert.equal(overflow, true, 'a long RTL option overflows the phone');
  const loads = await img.evaluate(() => window.imageLoads);
  const started = Date.now();
  for (let i = 0; i < 40; i += 1) await img.keyboard.press(String((i % 4) + 1));
  const redrawMs = Date.now() - started;
  assert.equal(await img.evaluate(() => window.imageLoads), loads, 'a failed image is not requested again on each same-question redraw');
  assert.equal(await img.locator('#rv-stem').count(), 1);
  await img.close();

  const themes = [
    ['sage-light', 'data-palette="sage_precision"', 'light'],
    ['sage-dark', 'data-palette="sage_precision" data-appearance="dark"', 'dark'],
    ['lavender-light', 'data-palette="lavender_precision"', 'light'],
    ['lavender-dark', 'data-palette="lavender_precision" data-appearance="dark"', 'dark']
  ];
  for (const [name, attrs, scheme] of themes) {
    const themed = await open(reviewerHtml(attrs), phone, { colorScheme: scheme });
    await themed.locator('#rv-stem').waitFor();
    await axe(themed, 'reviewer-' + name, '393x852');
    await themed.close();
    const desk = await open(deskHtml(attrs), name.endsWith('dark') ? { width: 1180, height: 800 } : phone, { colorScheme: scheme });
    await desk.getByRole('heading', { name: 'Needs you' }).waitFor();
    if (!(await desk.locator('.rv-spot').evaluate((el) => el.open))) throw new Error('a non-empty spot-check should start open');
    await axe(desk, 'desk-queue-spot-' + name, name.endsWith('dark') ? '1180x800' : '393x852');
    await desk.locator('[data-rv-view="reviewers"]').click();
    await desk.locator('.rv-face').first().waitFor();
    await desk.locator('[data-rv-manage="r1"]').click();
    await desk.locator('#rv-manage-title').waitFor();
    await axe(desk, 'desk-manage-' + name, name.endsWith('dark') ? '1180x800' : '393x852');
    await desk.close();
  }

  const sizes = [[852, 393], [768, 1024], [820, 1180], [1024, 768], [320, 700], [1600, 900]];
  for (const [width, height] of sizes) {
    const sized = await open(reviewerHtml(''), { width, height });
    await sized.locator('#rv-stem').waitFor();
    await sized.keyboard.press('4');
    if (width <= 899) {
      const dock = await sized.evaluate(() => {
        const bar = document.querySelector('.rv-bar').getBoundingClientRect();
        const port = document.querySelector('.reviewer-page').getBoundingClientRect();
        return port.bottom <= bar.top + 1;
      });
      assert.equal(dock, true, 'scrollport ends above the bar at ' + width + 'x' + height);
    }
    const wide = await sized.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    assert.equal(wide, true, 'overflow at ' + width + 'x' + height);
    await sized.close();
  }

  const zoom = await open(reviewerHtml(''), phone);
  await zoom.locator('#rv-stem').waitFor();
  await zoom.addStyleTag({ content: 'html{zoom:1.5}' });
  await zoom.keyboard.press('1');
  const zoomOverflow = await zoom.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 2);
  assert.equal(zoomOverflow, true, '150% zoom overflows');
  await zoom.close();

  const safe = await open(reviewerHtml(''), phone);
  await safe.locator('#rv-stem').waitFor();
  const safeDock = await safe.evaluate(() => {
    const bar = document.querySelector('.rv-bar').getBoundingClientRect();
    const port = document.querySelector('.reviewer-page').getBoundingClientRect();
    const hint = document.querySelector('[data-cant-judge]').getBoundingClientRect();
    const visibleTop = Math.max(hint.top, port.top);
    const visibleBottom = Math.min(hint.bottom, port.bottom);
    const overlap = visibleBottom > visibleTop ? Math.min(visibleBottom, bar.bottom) - Math.max(visibleTop, bar.top) : 0;
    return { portClears: port.bottom <= bar.top + 1, overlap };
  });
  assert.equal(safeDock.portClears, true, 'the scrollport ends above the save bar');
  assert.ok(safeDock.overlap < 1, 'Can’t judge is not under the save bar: ' + JSON.stringify(safeDock));
  await safe.close();

  const contrast = await open(reviewerHtml(''), phone, { forcedColors: 'active' });
  await contrast.locator('#rv-stem').waitFor();
  const ink = await contrast.locator('#rv-stem').evaluate((node) => getComputedStyle(node).color);
  assert.notEqual(ink, 'rgba(0, 0, 0, 0)');
  await contrast.close();

  const signedOut = await open(reviewerHtml('', 'signedout'), phone);
  await signedOut.locator('text=Sign in to review').waitFor();
  hiddenKey(await signedOut.locator('body').innerText());
  await axe(signedOut, 'reviewer-signed-out', '393x852');
  await signedOut.close();

  const gate = evaluateAccessibility(observations, { version: 1, entries: [] });
  const serious = gate.failures.filter((row) => row.impact === 'serious' || row.impact === 'critical');
  if (!gate.passed) {
    console.error(JSON.stringify({ failures: gate.failures, advisories: gate.advisories.slice(0, 12) }, null, 2));
    assert.equal(serious.length, 0, 'serious or critical axe findings: ' + serious.map((row) => row.page + ' ' + row.rule).join(', '));
  }
  console.log(JSON.stringify({
    engine: engineName,
    axePasses: observations.length,
    advisories: gate.advisories.length,
    redraw40ms: redrawMs,
    keyboardSample: names
  }));
} finally {
  await browser.close();
  server?.kill();
}
