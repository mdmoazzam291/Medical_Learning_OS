import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_URL || 'playwright');
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
const origin = process.env.APP_URL || 'http://127.0.0.1:3000';
const fixtureUrl = origin + '/__review-desk-check';
try {
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route(fixtureUrl, (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="stylesheet" href="/web/styles.css"><link rel="stylesheet" href="/web/owner-console.css"><link rel="stylesheet" href="/web/ui-foundation.css">
      <main class="account-page"><div id="owner-reviewers"></div></main><script type="module">
      import { mountReviewersAdmin } from '/web/reviewers-admin.js';
      window.runs = [];
      mountReviewersAdmin({
        root: document.querySelector('#owner-reviewers'),
        reviewers: async () => ({
          reviewers: [{ userId: 'r1', displayName: 'Synthetic Reviewer', active: true, answered: 18, assigned: 24, open: 6, level: 'L1' }],
          invites: [{ id: 2, displayName: 'Synthetic Invite', email: 'reviewer@example.test' }],
          overview: { pipeline: { unassigned: 10, waiting: 6, reviewed: 18, needsYou: 2 }, overdue: [
            { assignmentId: 44, label: 'Synthetic item 44', stem: 'A fictional question for layout testing.', reviewer: 'Synthetic Reviewer', reviewerId: 'r1', dueAt: '2026-12-15' }
          ] }
        }),
        assignReview: async (days, previewOnly, filters, pick) => {
          window.runs.push({ days, previewOnly, filters, pick });
          return { questions: 3, doubleChecked: 0, perReviewer: [{ displayName: 'Synthetic Reviewer', assigned: 3 }], dueAt: '2026-12-25', skippedSeenKey: 2 };
        }
      });</script>` }));
    await page.goto(fixtureUrl);
    const read = (sel) => page.locator(sel);
    await read('[data-rv-queue="needs"]').waitFor();
    assert.equal(await read('[data-rv-assign-dialog]').isVisible(), false, 'closed modal must not appear in the layout');
    assert.equal(await read('[data-rv-view="queue"]').getAttribute('aria-pressed'), 'true');
    await read('[data-rv-queue="overdue"]').click();
    await read('[data-rv-overdue-item="0"]').click();
    assert.equal(await read('[data-rv-detail-focus]').evaluate((node) => node === document.activeElement), true);
    if (width < 720) {
      assert.equal(await read('[data-rv-overdue-item="0"]').isVisible(), false);
      await read('[data-rv-overdue-back]').click();
      assert.equal(await read('[data-rv-overdue-item="0"]').evaluate((node) => node === document.activeElement), true);
    } else {
      assert.equal(await read('[data-rv-overdue-item="0"]').isVisible(), true);
    }
    await read('[data-rv-queue="invites"]').click();
    await page.getByText('Synthetic Invite', { exact: false }).first().waitFor();
    await read('[data-rv-view="reviewers"]').click();
    const opener = read('[data-rv-assign-to]');
    await opener.click();
    const dialog = read('[data-rv-assign-dialog]');
    await dialog.waitFor();
    assert.equal(await dialog.evaluate((node) => node.matches(':modal')), true);
    assert.equal(Math.round((await dialog.boundingBox()).width), width < 720 ? width : 540);
    await read('[data-rv-preview]').click();
    await read('[data-rv-assign]').waitFor();
    assert.deepEqual(await page.evaluate(() => window.runs.map((x) => x.previewOnly)), [true]);
    await read('input[data-rv-due]').fill('10');
    await read('[data-rv-preview]').click();
    await read('[data-rv-assign]').waitFor();
    assert.deepEqual(await page.evaluate(() => window.runs.map((x) => [x.days, x.previewOnly])), [[7, true], [10, true]]);
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(), false);
    assert.equal(await opener.evaluate((node) => node === document.activeElement), true);
    await opener.click();
    await read('[data-rv-preview]').click();
    await read('[data-rv-assign]').click();
    await page.getByText(/Assigned 3 questions/).waitFor();
    assert.deepEqual(await page.evaluate(() => window.runs.map((x) => x.previewOnly)), [true, true, true, false]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('Review Desk: queue, responsive detail, modal focus and preview/assign verified at 390, 820 and 1440px.');
} finally {
  await browser.close();
}
