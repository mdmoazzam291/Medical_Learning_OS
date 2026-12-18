// Synthetic Chromium check for the reviewer workstation and the Admin manage panel.
// Fictional questions only. Not wired into CI (a workflow edit needs the owner's go-ahead).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_URL || 'playwright');
const port = Number(process.env.PORT || 3211);
const origin = process.env.APP_URL || 'http://127.0.0.1:' + port;
const shotDir = process.env.SCREENSHOT_DIR || '';

const answer = {
  assignmentId: 7, questionVersionId: 'SYNTH-1', label: 'Synthetic topic', stage: 'answer', images: 1, overdue: true, recheck: true,
  stem: 'A fictional 70-year-old has chest pain that is not from any real record. Which invented pathway is blocked?',
  options: [
    { optionId: 'a', text: 'Alpha pathway, with a deliberately long option so wrapping can be checked on a narrow phone without overflowing the card.' },
    { optionId: 'b', text: 'Beta pathway' },
    { optionId: 'c', text: 'Gamma pathway' },
    { optionId: 'd', text: 'Delta pathway' }
  ]
};
const verdict = { ...answer, stage: 'verdict', chosenOptionId: 'b', answerOptionId: 'a', explanation: 'Because the fictional pathway is blocked. This explanation is long enough to sit above the verdicts on a phone.' };

function pageHtml(attrs) {
  return `<!doctype html><html lang="en" ${attrs}><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <link rel="stylesheet" href="/web/styles.css"><link rel="stylesheet" href="/web/navigation.css"><link rel="stylesheet" href="/web/ui-foundation.css"></head>
    <body><div id="root"></div><script type="module">
    import { mountReviewer } from '/web/reviewer-view.js';
    const answer = ${JSON.stringify(answer)};
    const verdict = ${JSON.stringify(verdict)};
    let stage = 'answer';
    let failSave = true;
    window.imageLoads = 0;
    window.answerCalls = 0;
    window.verdictCalls = 0;
    window.releaseVerdict = () => {};
    const cloud = {
      reviewerMe: async () => ({ reviewer: true, agreed: true, awayUntil: '2026-12-31' }),
      reviewerQueue: async () => ({ done: 1, open: stage === 'done' ? 0 : 1, doneThisWeek: 1, sources: ['Miller 9e'], items: stage === 'answer' ? [answer] : stage === 'verdict' ? [verdict] : [] }),
      reviewerAnswer: async () => { window.answerCalls += 1; if (failSave) { failSave = false; throw new Error('offline'); } stage = 'verdict'; return { matched: false, explanation: verdict.explanation }; },
      reviewerVerdict: () => { window.verdictCalls += 1; return new Promise((resolve) => { window.releaseVerdict = () => { stage = 'done'; resolve({}); }; }); },
      reviewerHistory: async () => ({ items: [
        { label: 'Synthetic', answeredAt: '2026-12-15T00:00:00Z', stem: 'Kept fictional stem', chosenOptionId: 'a', chosenText: 'Alpha pathway', matched: true, outcome: 'key_kept' },
        { label: 'Synthetic', answeredAt: '2026-12-16T00:00:00Z', stem: 'Waiting fictional stem', chosenOptionId: 'b', chosenText: 'Beta pathway', answerOptionId: 'a', answerText: 'Alpha pathway', matched: false, outcome: 'waiting' }
      ] }),
      recalledImage: async () => { window.imageLoads += 1; return new Blob([new Uint8Array([71, 73, 70, 56, 57, 97])], { type: 'image/gif' }); }
    };
    mountReviewer({ root: document.querySelector('#root'), cloud, getSession: async () => ({ id: 'synthetic' }),
      loadImage: async (img) => { window.imageLoads += 1; img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; } });
    </script></body></html>`;
}

let server;
if (!process.env.APP_URL) {
  server = spawn(process.execPath, ['scripts/serve.js'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  for (let i = 0; i < 40; i += 1) {
    try { const res = await fetch(origin + '/healthz'); if (res.ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
}

const browser = await chromium.launch({ headless: true });
const notes = [];
try {
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(origin + '/__reviewer-check', (route) => route.fulfill({ contentType: 'text/html', body: pageHtml('data-palette="sage_precision"') }));
  await page.goto(origin + '/__reviewer-check');
  await page.locator('#rv-stem').waitFor();
  await page.waitForFunction(() => (document.querySelector('img[data-qv]')?.getAttribute('src') || '').length > 0);
  assert.equal(await page.locator('text=The key says').count(), 0, 'the key stays hidden before the answer is saved');
  assert.equal(await page.locator('[data-source]').count(), 0);
  await page.keyboard.press('2');
  const chosen = page.locator('input[name="rv-option"][value="b"]');
  assert.equal(await chosen.evaluate((node) => node === document.activeElement), true, 'number key keeps focus on that option');
  assert.equal(await chosen.isChecked(), true);
  const loads = await page.evaluate(() => window.imageLoads);
  await page.keyboard.press('1');
  assert.equal(await page.evaluate(() => window.imageLoads), loads, 'a same-question redraw must not fetch the image again');
  await page.locator('text=Certain').click();
  await page.locator('[data-answer]').click();
  await page.locator('text=Not saved: offline').waitFor();
  assert.equal(await page.locator('input[name="rv-option"][value="a"]').isChecked(), true, 'a failed save keeps the choice');
  assert.equal(await page.locator('[data-answer]').isDisabled(), false);
  await page.locator('[data-answer]').click();
  await page.locator('text=The key says').waitFor();
  assert.equal(await page.locator('[data-source]').count(), 0, 'source stays hidden until a verdict is chosen');
  await page.locator('text=The key is wrong').click();
  await page.locator('[data-source]').fill('M');
  await page.locator('[data-verdict]').click();
  await page.locator('.field-error').waitFor();
  assert.equal(await page.locator('[data-source]').inputValue(), 'M');
  await page.locator('[data-source]').fill('Miller 9e');
  await page.locator('[data-comment]').fill('Fictional note');
  await page.locator('[data-verdict]').click();
  await page.getByRole('button', { name: 'Saving…' }).waitFor();
  assert.equal(await page.locator('[data-verdict]').isDisabled(), true);
  await page.locator('[data-verdict]').click({ force: true });
  assert.equal(await page.evaluate(() => window.verdictCalls), 1, 'a second click during the save must not send again');
  await page.evaluate(() => window.releaseVerdict());
  await page.locator('text=All done for now').waitFor();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.locator('text=Waiting fictional stem').waitFor();
  await page.locator('[data-history-outcome]').selectOption('waiting');
  assert.equal(await page.locator('text=Kept fictional stem').count(), 0);
  assert.equal(await page.locator('text=Waiting fictional stem').count(), 1);
  assert.deepEqual(errors, []);
  await page.close();

  for (const [width, height] of [[375, 812], [393, 852], [430, 932], [768, 1024], [820, 1180], [1024, 768], [1180, 820], [1440, 900]]) {
    const themed = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await themed.route(origin + '/__reviewer-check', (route) => route.fulfill({ contentType: 'text/html', body: pageHtml('data-palette="sage_precision"') }));
    await themed.goto(origin + '/__reviewer-check');
    await themed.locator('#rv-stem').waitFor();
    await themed.keyboard.press('4');
    const box = await themed.locator('.rv-option.is-selected').boundingBox();
    const bar = await themed.locator('.rv-bar').boundingBox();
    const overflow = await themed.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    assert.equal(overflow, true, 'overflow at ' + width + 'x' + height);
    if (bar && box && width <= 899) {
      const overlap = Math.min(box.y + box.height, bar.y + bar.height) - Math.max(box.y, bar.y);
      assert.ok(overlap < 8, 'fixed save bar covers the selected option at ' + width + 'x' + height + ' overlap ' + overlap);
    }
    if (shotDir && (width === 393 || width === 820 || width === 1440)) await themed.screenshot({ path: shotDir + '/reviewer-' + width + 'x' + height + '.png', fullPage: false });
    await themed.close();
  }

  for (const appearance of ['', 'data-appearance="dark"']) {
    for (const palette of ['data-palette="sage_precision"', 'data-palette="lavender_precision"']) {
      for (const surface of ['', 'data-surface-style="glass"']) {
        const themed = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce', colorScheme: appearance ? 'dark' : 'light' });
        await themed.route(origin + '/__reviewer-check', (route) => route.fulfill({ contentType: 'text/html', body: pageHtml([palette, appearance, surface].filter(Boolean).join(' ')) }));
        await themed.goto(origin + '/__reviewer-check');
        await themed.locator('#rv-stem').waitFor();
        const ink = await themed.locator('#rv-stem').evaluate((node) => getComputedStyle(node).color);
        assert.notEqual(ink, 'rgba(0, 0, 0, 0)');
        if (shotDir && appearance && palette.includes('lavender') && !surface) await themed.screenshot({ path: shotDir + '/reviewer-393-lavender-dark.png' });
        await themed.close();
      }
    }
  }

  const desk = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await desk.route(origin + '/__desk-check', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="/web/styles.css"><link rel="stylesheet" href="/web/navigation.css"><link rel="stylesheet" href="/web/ui-foundation.css">
    <div id="owner-reviewers"></div><script type="module">
    import { mountReviewersAdmin } from '/web/reviewers-admin.js';
    mountReviewersAdmin({
      root: document.querySelector('#owner-reviewers'),
      reviewers: async () => ({ reviewers: [
        { userId: 'r1', displayName: 'Synthetic A', active: true, agreed: true, verified: true, level: 'L2', assigned: 4, answered: 2, matched: 1, open: 2, overdue: 1, flagged: 1, medianSecondsToAnswer: 45, fastAnswers: 1, unclearExplanations: 1 },
        { userId: 'r2', displayName: 'Synthetic B', active: true, agreed: true, verified: true, level: 'L1', assigned: 2, answered: 2, matched: 2, open: 0 }
      ], invites: [], overview: { pipeline: { unassigned: 3, waiting: 2, reviewed: 4, needsYou: 1 }, overdue: [] } }),
      openAssignments: async () => ({ items: [{ assignmentId: 3, subject: 'Synthetic', label: 'S1', stem: 'A fictional open question.', dueAt: '2026-12-20', image: false }] }),
      setReviewer: async () => ({}), assignReview: async () => ({ questions: 0, doubleChecked: 0, perReviewer: [], dueAt: '2026-12-25' })
    });
    </script>` }));
  await desk.goto(origin + '/__desk-check');
  await desk.locator('[data-rv-view="reviewers"]').click();
  await desk.locator('.rv-face', { hasText: 'matched the key 1 of 2' }).waitFor();
  await desk.locator('[data-rv-manage="r1"]').click();
  await desk.locator('#rv-manage-title').waitFor();
  const phonePos = await desk.locator('.rv-manage').evaluate((node) => getComputedStyle(node).position);
  assert.equal(phonePos, 'static', 'Manage must not stick over the roster on a phone');
  const titleFocused = await desk.locator('#rv-manage-title').evaluate((node) => node === document.activeElement);
  assert.equal(titleFocused, true);
  await desk.setViewportSize({ width: 1180, height: 800 });
  const widePos = await desk.locator('.rv-manage').evaluate((node) => getComputedStyle(node).position);
  assert.equal(widePos, 'sticky');
  const overlap = await desk.evaluate(() => {
    const manage = document.querySelector('.rv-manage').getBoundingClientRect();
    const card = document.querySelector('.rv-card').getBoundingClientRect();
    return !(manage.right <= card.left + 1 || card.right <= manage.left + 1 || manage.bottom <= card.top + 1 || card.bottom <= manage.top + 1);
  });
  assert.equal(overlap, false, 'wide Manage sits beside the roster instead of covering it');
  if (shotDir) await desk.screenshot({ path: shotDir + '/desk-1180-manage.png' });
  await desk.close();
  notes.push('Reviewer focus, image cache, failed save, single submit, history filter, eight widths, themes, and Manage placement passed.');
  console.log(notes[0]);
} finally {
  await browser.close();
  server?.kill();
}
