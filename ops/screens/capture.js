// Visual review screenshots (not a test): signed-in learner pages at iPhone and iPad sizes, light and dark.
// API calls are answered with empty fixtures; nothing reaches production.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const { webkit } = await import(process.env.PLAYWRIGHT_MODULE_URL);
const out = process.env.SCREENSHOT_DIR || 'screens'; mkdirSync(out, { recursive: true });
const base = 'http://127.0.0.1:3000';
const user = { id: '00000000-0000-4000-8000-0000000000aa', email: 'learner@example.invalid', aud: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: {} };
const pages = [['home', '/'], ['account', '/web/account.html'], ['study', '/web/medical.html'], ['exam', '/web/exam.html'], ['library', '/web/library.html'],
  ['vault', '/web/vault.html'], ['progress', '/web/workspace.html?master=home&section=progress'], ['help', '/web/help.html'], ['plans', '/web/plans.html']];
const devices = [['iphone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ['ipad', { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }]];
const browser = await webkit.launch();
const errors = [];
for (const [dev, opts] of devices) for (const theme of ['light', 'dark']) {
  const context = await browser.newContext(opts);
  await context.addInitScript(({ u, theme }) => {
    localStorage.setItem('mlos-supabase-auth-v1', JSON.stringify({ accessToken: 'fixture', refreshToken: 'fixture', expiresAt: 2100000000, user: u }));
    const p = JSON.parse(localStorage.getItem('mlos-navigation-v1') || '{"version":1}'); p.theme = theme; localStorage.setItem('mlos-navigation-v1', JSON.stringify(p));
  }, { u: user, theme });
  await context.route(/^https:\/\/(iyapppmeieqhflnzslao\.supabase\.co|api\.medretica\.com)\//, route => {
    const path = new URL(route.request().url()).pathname;
    const body = path.endsWith('/auth/v1/user') ? user : path.endsWith('/review-api/me') ? { isAdmin: false, reviewKinds: [] } : {};
    return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': base }, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(`${dev}/${theme} ${page.url()}: ${e.message}`));
  for (const [name, path] of pages) {
    await page.goto(base + path, { waitUntil: 'networkidle' }).catch(e => errors.push(`${dev} ${path} goto ${e.message}`));
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(out, `${dev}-${theme}-${name}.png`), fullPage: true });
  }
  await page.goto(base + '/web/medical.html', { waitUntil: 'networkidle' });
  const summary = page.locator('.mlos-account > summary').first();
  if (await summary.count()) { await summary.click().catch(() => {}); await page.waitForTimeout(300); await page.screenshot({ path: join(out, `${dev}-${theme}-account-menu.png`) }); }
  await context.close();
}
await browser.close();
console.log(errors.length ? 'PAGE ERRORS:\n' + errors.join('\n') : 'No page errors.');
