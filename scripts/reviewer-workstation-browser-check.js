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
        { label: 'Synthetic', answeredAt: '2026-12-16T00:00:00Z', stem: 'Waiting fictional stem', chosenOptionId: 'b', chosenText: 'Beta pathway', answerOptionId: 'a', answerText: 'Alpha pathway', matched: false, outcome: 'waiting' },
        ...Array.from({ length: 14 }, (_, i) => ({ label: 'Synthetic', answeredAt: '2026-12-16T00:00:00Z', stem: 'Padding row ' + i, chosenOptionId: 'b', chosenText: 'Beta pathway', matched: false, outcome: 'waiting' }))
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
  await page.evaluate(() => { const port = document.querySelector('.reviewer-page'); if (port) port.scrollTop = port.scrollHeight; });
  await page.locator('text=Fairly sure').click();
  const placed = await page.evaluate(() => {
    const node = document.activeElement;
    const bar = document.querySelector('.rv-bar').getBoundingClientRect();
    const port = document.querySelector('.reviewer-page').getBoundingClientRect();
    const r = node.getBoundingClientRect();
    const overlap = Math.min(r.bottom, bar.bottom) - Math.max(r.top, bar.top);
    return { overlap: overlap > 0 ? overlap : 0, inPort: r.bottom > port.top + 1 && r.top < port.bottom - 1, name: node?.name || '' };
  });
  assert.equal(placed.name, 'rv-sure', 'redraw restores focus on the confidence control');
  assert.ok(placed.inPort && placed.overlap < 8, 'restored focus stays clear of the save bar ' + JSON.stringify(placed));
  await page.locator('text=Certain').click();
  await page.locator('[data-answer]').click();
  await page.locator('text=Save unconfirmed. Check saved progress').waitFor();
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
  await page.locator('text=No pending previews').waitFor();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.locator('text=Waiting fictional stem').waitFor();
  await page.locator('[data-history-outcome]').selectOption('waiting');
  assert.equal(await page.locator('[data-history-outcome]').evaluate((node) => node === document.activeElement), true, 'the history filter keeps focus');
  assert.equal(await page.locator('text=Kept fictional stem').count(), 0);
  assert.equal(await page.locator('text=Waiting fictional stem').count(), 1);
  const beforeAgreement = await page.locator('[data-tab="agreement"]').boundingBox();
  await page.evaluate(() => { const port = document.querySelector('.reviewer-page'); port.scrollTop = port.scrollHeight; });
  const agreement = await page.locator('[data-tab="agreement"]').boundingBox();
  assert.ok(agreement && beforeAgreement && agreement.y < beforeAgreement.y - 40, 'Agreement scrolls with long history instead of consuming reading space');
  await page.locator('[data-tab="agreement"]').scrollIntoViewIfNeeded();
  await page.locator('[data-tab="agreement"]').click();
  assert.equal(await page.locator('[data-tab="agreement"]').getAttribute('aria-current'), 'page');
  assert.deepEqual(errors, []);
  await page.close();

  for (const [width, height] of [[375, 812], [393, 852], [430, 932], [768, 1024], [820, 1180], [844, 390], [1024, 768], [1180, 820], [1440, 900]]) {
    const themed = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await themed.route(origin + '/__reviewer-check', (route) => route.fulfill({ contentType: 'text/html', body: pageHtml('data-palette="sage_precision"') }));
    await themed.goto(origin + '/__reviewer-check');
    await themed.locator('#rv-stem').waitFor();
    await themed.keyboard.press('4');
    const box = await themed.locator('.rv-option.is-selected').boundingBox();
    const bar = await themed.locator('.rv-bar').boundingBox();
    const overflow = await themed.evaluate(() => {
      const nested = [...document.querySelectorAll('.reviewer-page *')].filter((node) => {
        const style = getComputedStyle(node);
        return (style.overflowY === 'auto' || style.overflowY === 'scroll') && node.scrollHeight > node.clientHeight + 2;
      }).map((node) => node.className);
      return { page: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1, nested };
    });
    assert.equal(overflow.page, true, 'overflow at ' + width + 'x' + height);
    assert.deepEqual(overflow.nested, [], 'the question must not nest a second scroller at ' + width + 'x' + height);
    const covered = await themed.evaluate(() => {
      const barRect = document.querySelector('.rv-bar').getBoundingClientRect();
      const port = document.querySelector('.reviewer-page').getBoundingClientRect();
      const visibleOverlap = (node) => {
        const r = node.getBoundingClientRect();
        const top = Math.max(r.top, port.top);
        const bottom = Math.min(r.bottom, port.bottom);
        if (bottom - top <= 1 || r.right <= port.left || r.left >= port.right) return 0;
        return Math.min(bottom, barRect.bottom) - Math.max(top, barRect.top);
      };
      const hint = document.querySelector('[data-cant-judge]');
      const option = document.querySelector('.rv-option.is-selected');
      return { hint: hint ? visibleOverlap(hint) : 0, option: option ? visibleOverlap(option) : 0, portBottom: port.bottom, barTop: barRect.top };
    });
    if (width <= 899) {
      assert.ok(covered.portBottom <= covered.barTop + 1, 'scrollport must end above the save bar at ' + width + 'x' + height + ' port ' + covered.portBottom + ' bar ' + covered.barTop);
      assert.ok(covered.hint < 1, 'save bar covers Can\'t judge at ' + width + 'x' + height + ' overlap ' + covered.hint);
      assert.ok(covered.option < 8, 'fixed save bar covers the selected option at ' + width + 'x' + height + ' overlap ' + covered.option);
      await themed.locator('[data-cant-judge]').scrollIntoViewIfNeeded();
      const after = await themed.evaluate(() => {
        const barRect = document.querySelector('.rv-bar').getBoundingClientRect();
        const port = document.querySelector('.reviewer-page').getBoundingClientRect();
        const r = document.querySelector('[data-cant-judge]').getBoundingClientRect();
        const top = Math.max(r.top, port.top);
        const bottom = Math.min(r.bottom, port.bottom);
        return bottom - top > 1 ? Math.min(bottom, barRect.bottom) - Math.max(top, barRect.top) : 0;
      });
      assert.ok(after < 1, 'Can\'t judge stays under the save bar after scroll at ' + width);
    } else if (bar && box) {
      const overlap = Math.min(box.y + box.height, bar.y + bar.height) - Math.max(box.y, bar.y);
      assert.ok(overlap < 8, 'save bar covers the selected option at ' + width + 'x' + height + ' overlap ' + overlap);
    }
    if (shotDir && (width === 393 || width === 820 || width === 1440)) await themed.screenshot({ path: shotDir + '/reviewer-' + width + 'x' + height + '.png', fullPage: false });
    await themed.close();
  }

  const phone = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
  await phone.route(origin + '/__reviewer-check', (route) => route.fulfill({ contentType: 'text/html', body: pageHtml('data-palette="sage_precision"').replace('<body>', '<body><nav class="mlos-tabbar" aria-label="App"><a href="#a" aria-current="page">Home</a><a href="#b">Study</a><a href="#c">Exams</a><a href="#d">Account</a></nav>') }));
  await phone.goto(origin + '/__reviewer-check');
  await phone.locator('#rv-stem').waitFor();
  await phone.keyboard.press('1');
  const dock = await phone.evaluate(() => {
    const bar = document.querySelector('.rv-bar').getBoundingClientRect();
    const tab = document.querySelector('.mlos-tabbar').getBoundingClientRect();
    const port = document.querySelector('.reviewer-page').getBoundingClientRect();
    const hint = document.querySelector('[data-cant-judge]').getBoundingClientRect();
    const hintTop = Math.max(hint.top, port.top);
    const hintBottom = Math.min(hint.bottom, port.bottom);
    const hintOverlap = hintBottom - hintTop > 1 ? Math.min(hintBottom, bar.bottom) - Math.max(hintTop, bar.top) : 0;
    return { portBottom: port.bottom, barTop: bar.top, barBottom: bar.bottom, tabTop: tab.top, hintOverlap };
  });
  assert.ok(dock.portBottom <= dock.barTop + 1, 'with the app tab bar, the question still ends above the save bar');
  assert.ok(dock.barBottom <= dock.tabTop + 1, 'the save bar sits above the app tab bar');
  assert.ok(dock.hintOverlap < 1, 'Can\'t judge is not under the save bar when the tab bar is open');
  if (shotDir) await phone.screenshot({ path: shotDir + '/reviewer-393-tabbar.png' });
  await phone.close();

  // Production-like phone chrome, including the breadcrumb missing from the original fixture.
  for (const [width, height] of [[375, 667], [393, 700], [430, 800]]) {
    const compact = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const shellHtml = pageHtml('data-palette="sage_precision"').replace('<body>', '<body class="mlos-app" data-navigation-layout="top" data-phone-area-nav="true"><div id="mlos-navigation"><header class="mlos-header"><span>Medretica</span></header><div class="mlos-crumb"><button>Home › Today</button></div><nav class="mlos-tabbar" aria-label="App"><a href="#a">Home</a><a href="#b">Study</a><a href="#c">Library</a><a href="#d">Exams</a></nav></div>');
    await compact.route(origin + '/__reviewer-check', (route) => route.fulfill({ contentType: 'text/html', body: shellHtml }));
    await compact.goto(origin + '/__reviewer-check');
    await compact.locator('#rv-stem').waitFor();
    const layout = await compact.evaluate(() => {
      const port = document.querySelector('.reviewer-page');
      const bar = document.querySelector('.rv-bar').getBoundingClientRect();
      const tabs = document.querySelector('.rv-tabs');
      const box = port.getBoundingClientRect();
      port.scrollTop = 0;
      const first = tabs.getBoundingClientRect().top;
      port.scrollTop = port.scrollHeight;
      return { height: box.height, viewport: innerHeight, barTop: bar.top, portBottom: box.bottom, tabMove: first - tabs.getBoundingClientRect().top, position: getComputedStyle(tabs).position };
    });
    assert.ok(layout.height >= layout.viewport * 0.5, 'the question gets at least half the browser viewport: ' + JSON.stringify(layout));
    assert.ok(layout.portBottom <= layout.barTop + 1, 'Save does not overlay the scrollport');
    assert.ok(layout.tabMove > 80 && layout.position === 'static', 'the reviewer chrome scrolls naturally');
    await compact.close();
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
  const scrolls = await desk.evaluate(() => ({
    panel: getComputedStyle(document.querySelector('.rv-manage')).overflowY,
    list: getComputedStyle(document.querySelector('.rv-manage-list')).overflowY
  }));
  assert.notEqual(scrolls.panel, 'auto', 'Manage itself must not scroll as well as its list');
  assert.equal(scrolls.list, 'auto');
  await desk.locator('[data-rv-manage-close]').click();
  assert.equal(await desk.locator('#rv-roster').evaluate((node) => getComputedStyle(node).gridTemplateColumns), 'none', 'the side column is not reserved after Manage closes');
  if (shotDir) await desk.screenshot({ path: shotDir + '/desk-1180-manage.png' });
  await desk.close();

  const shell = await browser.newPage({ viewport: { width: 1180, height: 800 }, reducedMotion: 'reduce' });
  await shell.route(origin + '/__desk-shell', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="/web/styles.css"><link rel="stylesheet" href="/web/navigation.css"><link rel="stylesheet" href="/web/ui-foundation.css"></head>
    <body class="mlos-app" data-admin-menu="column"><nav class="admin-side-menu" aria-label="Admin"><div class="admin-menu-body"><p>Content</p></div></nav><main id="admin-app"><section id="owner-reviewers"></section></main><script type="module">
    import { mountReviewersAdmin } from '/web/reviewers-admin.js';
    mountReviewersAdmin({
      root: document.querySelector('#owner-reviewers'),
      reviewers: async () => ({ reviewers: [
        { userId: 'r1', displayName: 'Synthetic A', active: true, agreed: true, verified: true, level: 'L2', assigned: 4, answered: 2, matched: 1, open: 2, overdue: 1, flagged: 1 }
      ], invites: [], overview: { pipeline: { unassigned: 1, waiting: 1, reviewed: 1, needsYou: 0 }, overdue: [] } }),
      openAssignments: async () => ({ items: [{ assignmentId: 3, subject: 'Synthetic', label: 'S1', stem: 'A fictional open question.', dueAt: '2026-12-20', image: false }] }),
      setReviewer: async () => ({}), assignReview: async () => ({ questions: 0, doubleChecked: 0, perReviewer: [], dueAt: '2026-12-25' })
    });
    </script></body></html>` }));
  await shell.goto(origin + '/__desk-shell');
  await shell.locator('[data-rv-view="reviewers"]').click();
  await shell.locator('[data-rv-manage="r1"]').click();
  await shell.locator('#rv-manage-title').waitFor();
  const shellBoxes = await shell.evaluate(() => {
    const menu = document.querySelector('.admin-side-menu').getBoundingClientRect();
    const manage = document.querySelector('.rv-manage').getBoundingClientRect();
    const card = document.querySelector('.rv-card').getBoundingClientRect();
    const overlaps = (a, b) => !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1);
    return { menuRight: menu.right, manageLeft: manage.left, overMenu: overlaps(menu, manage), overCard: overlaps(manage, card) };
  });
  assert.equal(shellBoxes.overMenu, false, 'Manage stays clear of the admin menu ' + JSON.stringify(shellBoxes));
  assert.equal(shellBoxes.overCard, false, 'Manage stays clear of the roster inside the admin shell');
  assert.ok(shellBoxes.manageLeft >= shellBoxes.menuRight - 1);
  await shell.close();

  const zoomed = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
  await zoomed.route(origin + '/__reviewer-check', (route) => route.fulfill({ contentType: 'text/html', body: pageHtml('data-palette="sage_precision"') }));
  await zoomed.goto(origin + '/__reviewer-check');
  await zoomed.locator('#rv-stem').waitFor();
  for (const size of ['12px', '24px']) {
    await zoomed.addStyleTag({ content: 'html { font-size: ' + size + '; }' });
    await zoomed.keyboard.press('4');
    const fit = await zoomed.evaluate(() => {
      const bar = document.querySelector('.rv-bar').getBoundingClientRect();
      const port = document.querySelector('.reviewer-page').getBoundingClientRect();
      const hint = document.querySelector('[data-cant-judge]').getBoundingClientRect();
      const top = Math.max(hint.top, port.top);
      const bottom = Math.min(hint.bottom, port.bottom);
      const overlap = bottom - top > 1 ? Math.min(bottom, bar.bottom) - Math.max(top, bar.top) : 0;
      return { overlap, barTop: bar.top, portBottom: port.bottom, barHeight: bar.height };
    });
    assert.ok(fit.portBottom <= fit.barTop + 1, 'at ' + size + ' the scrollport still ends above the bar ' + JSON.stringify(fit));
    assert.ok(fit.overlap < 1, 'at ' + size + ' the bar covers Can\'t judge ' + JSON.stringify(fit));
  }
  await zoomed.close();
  notes.push('Reviewer focus, image cache, failed save, single submit, history filter, eight widths, themes, and Manage placement passed.');
  console.log(notes[0]);
} finally {
  await browser.close();
  server?.kill();
}
