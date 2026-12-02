import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { accountMarkup, navigationMarkup, icon } from '../web/navigation-view.js';

const css = readFileSync(new URL('../web/navigation.css', import.meta.url), 'utf8');
const navJs = readFileSync(new URL('../web/navigation.js', import.meta.url), 'utf8');

test('#4 account dropdown uses distinct icons for every signed-in action', () => {
  const light = accountMarkup({ signedIn: true, isAdmin: true, theme: 'light' });
  const dark = accountMarkup({ signedIn: true, isAdmin: true, theme: 'dark' });

  assert.ok(light.includes(icon('user') + '<span>Profile</span>'));
  assert.ok(light.includes(icon('shield') + '<span>Account &amp; Security</span>'));
  assert.ok(light.includes(icon('card') + '<span>Plans</span>'));
  assert.ok(light.includes(icon('panel') + '<span>Master Admin</span>'));
  assert.ok(light.includes(icon('settings') + '<span>Preferences</span>'));
  assert.ok(light.includes(icon('questions') + '<span>Help</span>'));
  assert.ok(light.includes(icon('signout') + '<span>Sign out</span>'));

  // Dark mode switches between moon (light mode) and sun (dark mode)
  assert.ok(light.includes(icon('moon') + '<span class="mlos-theme-label">Dark mode</span>'));
  assert.ok(dark.includes(icon('sun') + '<span class="mlos-theme-label">Dark mode</span>'));

  // Extract all SVG inner paths inside the menu nav and confirm none are repeated
  const menu = light.split('<nav class="mlos-account-menu"')[1].split('</nav>')[0];
  const svgs = [...menu.matchAll(/<svg[^>]*>([\s\S]*?)<\/svg>/g)].map(m => m[1]);
  assert.ok(light.includes(icon('graph') + '<span>Progress</span>'));
  assert.equal(svgs.length, 11);
  assert.equal(new Set(svgs).size, svgs.length, 'every signed-in menu item has a distinct icon');
});

test('#5 account dropdown shows optional escaped signed-in email header and logical groups', () => {
  const withEmail = accountMarkup({
    signedIn: true,
    isAdmin: true,
    userEmail: 'doctor+1@medretica.com'
  });
  assert.match(
    withEmail,
    /<div class="mlos-account-header" title="doctor\+1@medretica\.com">doctor\+1@medretica\.com<\/div>/
  );

  const escaped = accountMarkup({ signedIn: true, userEmail: '<img onerror=1>@test.com' });
  assert.doesNotMatch(escaped, /<img/);
  assert.match(escaped, /&lt;img onerror=1&gt;@test\.com/);

  const noEmail = accountMarkup({ signedIn: true });
  assert.doesNotMatch(noEmail, /mlos-account-header/);

  // Verify three logical groups: Account -> App -> Sign out
  const groups = [...withEmail.matchAll(/<div class="mlos-account-group">([\s\S]*?)<\/div>/g)].map(m => m[1]);
  assert.equal(groups.length, 3);
  assert.match(groups[0], /Profile[\s\S]*Account &amp; Security[\s\S]*Plans[\s\S]*Master Admin/);
  assert.match(groups[1], /Preferences[\s\S]*Dark mode[\s\S]*Help/);
  assert.match(groups[2], /class="mlos-signout-item" data-signout[\s\S]*Sign out/);

  // Verify navigationMarkup and web/navigation.js pass userEmail through
  const desktop = navigationMarkup({ signedIn: true, userEmail: 'doc@medretica.com', phone: false });
  const phone = navigationMarkup({ signedIn: true, userEmail: 'doc@medretica.com', phone: true });
  assert.match(desktop, /mlos-account-header[^>]*>doc@medretica\.com</);
  assert.match(phone, /mlos-account-header[^>]*>doc@medretica\.com</);
  assert.match(navJs, /userEmail:\s*navigationUser\?\.email\s*\|\|\s*''/);
});

test('#6 account dropdown popover polish preserves accessible Dark mode label, rounded Sign out hover, 224px width, and danger tint', () => {
  const light = accountMarkup({ signedIn: true, theme: 'light' });
  const dark = accountMarkup({ signedIn: true, theme: 'dark' });

  assert.match(light, /aria-pressed="false" aria-label="Dark mode: off"/);
  assert.match(light, /class="mlos-theme-pill" aria-hidden="true">OFF</);
  assert.match(dark, /aria-pressed="true" aria-label="Dark mode: on"/);
  assert.match(dark, /class="mlos-theme-pill" aria-hidden="true">ON</);

  assert.match(css, /\.mlos-header \.mlos-account-menu\{[^}]*width:224px/);
  assert.doesNotMatch(css, /\.mlos-account-menu>:last-child\{[^}]*border-radius:0/);
  assert.match(css, /\.mlos-account-group\+\.mlos-account-group\{[^}]*border-top:1px solid var\(--line\)/);
  assert.match(css, /\.mlos-theme-pill\{[^}]*margin-left:auto/);
  assert.match(css, /\.mlos-theme-item\[aria-pressed="true"\] \.mlos-theme-pill,[\s\S]*?\{background:var\(--forest\);color:var\(--surface\)\}/);
  assert.match(css, /\.mlos-account-menu \.mlos-signout-item\{color:var\(--danger,var\(--incorrect\)\)\}/);
});
