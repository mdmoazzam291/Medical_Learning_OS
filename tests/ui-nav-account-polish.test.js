import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { navigationFor, routeIdentity } from '../src/domain/app-navigation.js';
import { searchSuggestions } from '../src/domain/phone-navigation.js';
import { accountMarkup, navigationMarkup, icon } from '../web/navigation-view.js';

const accountJs = readFileSync(new URL('../web/account.js', import.meta.url), 'utf8');
const navJs = readFileSync(new URL('../web/navigation.js', import.meta.url), 'utf8');
const navCss = readFileSync(new URL('../web/navigation.css', import.meta.url), 'utf8');
const uiCss = readFileSync(new URL('../web/ui-foundation.css', import.meta.url), 'utf8');

test('#1 account tools Sign-in & Security points to existing #sign-in-methods anchor and routeIdentity matches it', () => {
  const sec = navigationFor('account').find(row => row.id === 'security');
  assert.equal(sec?.href, '/web/account.html#sign-in-methods');
  assert.match(accountJs, /id="sign-in-methods"/);
  assert.deepEqual(routeIdentity('/web/account.html', '', '#sign-in-methods'), { master: 'account', section: 'security' });
});

test('#2 surfaces #preparation-profile Exam goals chip on Account and in phone search suggestions', () => {
  assert.match(accountJs, /<a href="#preparation-profile">Exam goals<\/a>/);
  const goalAction = searchSuggestions('exam goals').actions.find(a => a.label === 'Set exam goals');
  assert.equal(goalAction?.href, '/web/account.html#preparation-profile');
});

test('#3 & #4 Account dropdown includes My Data and preserves CI-locked labels', () => {
  const html = accountMarkup({ signedIn: true, isAdmin: true });
  assert.ok(html.includes('<a href="/web/workspace.html?master=account&amp;section=data">' + icon('reference') + '<span>My Data</span></a>'));
  for (const label of ['Profile', 'Account &amp; Security', 'Plans', 'My Data', 'Preferences', 'Help', 'Sign out']) {
    assert.ok(html.includes(label), label);
  }
});

test('#5 Account dropdown includes 1-tap Sage/Lavender Palette pill and controller handles data-palette-toggle', () => {
  const sage = accountMarkup({ signedIn: true, palette: 'sage_precision' });
  const lavender = accountMarkup({ signedIn: true, palette: 'lavender_precision' });
  assert.match(sage, /data-palette-toggle aria-pressed="false" aria-label="Theme palette: Sage"[\s\S]*>SAGE</);
  assert.match(lavender, /data-palette-toggle aria-pressed="true" aria-label="Theme palette: Lavender"[\s\S]*>LAVENDER</);

  const desktop = navigationMarkup({ signedIn: true, prefs: { palette: 'lavender_precision' }, phone: false });
  assert.match(desktop, /data-palette-toggle aria-pressed="true"[\s\S]*>LAVENDER</);
  assert.match(navJs, /if \(button\.hasAttribute\('data-palette-toggle'\)\)/);
  assert.match(navCss, /\.mlos-palette-item\[aria-pressed="true"\] \.mlos-theme-pill/);
});

test('#6 tones down in-page Account Sign out on desktop (keeping browser-check hook) and hides it on phone', () => {
  assert.match(uiCss, /body\.mlos-app \.account-page \.page-heading \[data-action="signout"\]\{background:transparent;border:0;color:var\(--muted\)/);
  assert.match(uiCss, /@media \(max-width:599\.98px\)\{body\.mlos-app \.account-page \.page-heading \[data-action="signout"\]\{display:none\}\}/);
});

test('#7 unifies Plans and Help under Account sections and routeIdentity', () => {
  const accountRows = navigationFor('account');
  assert.equal(accountRows.find(row => row.id === 'plans')?.href, '/web/plans.html');
  assert.equal(accountRows.find(row => row.id === 'help')?.href, '/web/help.html');
  assert.deepEqual(routeIdentity('/web/plans.html'), { master: 'account', section: 'plans' });
  assert.deepEqual(routeIdentity('/web/help.html'), { master: 'account', section: 'help' });
  assert.deepEqual(routeIdentity('/web/help'), { master: 'account', section: 'help' });
});

test('#8 adds Progress shortcut to signed-in Account dropdown with distinct graph icon', () => {
  const html = accountMarkup({ signedIn: true });
  assert.ok(html.includes('<a href="/web/workspace.html?master=home&amp;section=progress">' + icon('graph') + '<span>Progress</span></a>'));
});
