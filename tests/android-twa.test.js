import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSecrets } from '../scripts/check-secrets.js';

const EXPECTED_PACKAGE = 'com.medretica.app';
const EXPECTED_HOST = 'medretica.com';
const EXPECTED_CERT_COLON = '11:9A:25:96:E3:18:2D:D5:6A:D9:B5:42:BF:21:B2:3D:77:A9:13:3A:32:FE:C2:6B:5A:C1:1D:67:89:43:64:C8';

const readJson = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const readText = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('twa-manifest.json has valid Bubblewrap fields and stays synced with web/manifest.webmanifest', () => {
  const twa = readJson('android-twa/twa-manifest.json');
  const web = readJson('web/manifest.webmanifest');

  assert.equal(twa.packageId, EXPECTED_PACKAGE);
  assert.equal(twa.host, EXPECTED_HOST);
  assert.equal(twa.display, 'standalone');
  assert.equal(twa.orientation, 'default');
  assert.equal('orientationLock' in twa, false, 'orientationLock is not a Bubblewrap TwaManifest property');

  assert.ok(twa.startUrl.startsWith('/'), 'startUrl must be a root-relative path');
  assert.equal(twa.fullScopeUrl, `https://${EXPECTED_HOST}/`);
  assert.equal(twa.webManifestUrl, `https://${EXPECTED_HOST}/web/manifest.webmanifest`);
  assert.match(twa.iconUrl, /^https:\/\/medretica\.com\//);
  assert.match(twa.maskableIconUrl, /^https:\/\/medretica\.com\//);

  assert.ok(Number.isInteger(twa.appVersionCode) && twa.appVersionCode >= 1, 'appVersionCode must be positive int');
  assert.ok(typeof twa.appVersion === 'string' && twa.appVersion.length > 0, 'Bubblewrap reads appVersion');
  assert.equal(twa.appVersionName, twa.appVersion, 'appVersion and appVersionName must match');
  assert.ok(Number.isInteger(twa.minSdkVersion) && twa.minSdkVersion >= 24, 'minSdkVersion must be >= 24');

  // ADR-233 parity with web/manifest.webmanifest.
  assert.equal(twa.themeColor.toUpperCase(), web.theme_color.toUpperCase());
  assert.equal(twa.backgroundColor.toUpperCase(), web.background_color.toUpperCase());
  assert.equal(twa.themeColorDark.toUpperCase(), '#213128');

  // Shortcuts match web/manifest.webmanifest with absolute URLs + source=android for Custom Tabs fallback.
  assert.equal(twa.shortcuts.length, web.shortcuts.length);
  for (const [i, webShortcut] of web.shortcuts.entries()) {
    const twaShortcut = twa.shortcuts[i];
    assert.equal(twaShortcut.name, webShortcut.name);
    assert.equal(twaShortcut.shortName, webShortcut.short_name);
    assert.ok(twaShortcut.shortName.length <= 12);
    const twaUrl = new URL(twaShortcut.url);
    assert.equal(twaUrl.searchParams.get('source'), 'android', `missing source=android for ${webShortcut.name}`);
    twaUrl.searchParams.delete('source');
    assert.equal(twaUrl.toString(), new URL(webShortcut.url, twa.webManifestUrl).toString());
    const icon192 = webShortcut.icons.find(icon => icon.sizes === '192x192');
    assert.ok(icon192, `missing 192x192 icon for ${webShortcut.name}`);
    assert.equal(twaShortcut.chosenIconUrl, new URL(icon192.src, twa.webManifestUrl).toString());
  }
});

test('.well-known/assetlinks.json matches com.medretica.app and the registered SHA-256 certificate', () => {
  const statements = readJson('.well-known/assetlinks.json');
  assert.ok(Array.isArray(statements) && statements.length >= 1);

  const match = statements.find(entry => entry?.target?.package_name === EXPECTED_PACKAGE);
  assert.ok(match, 'missing assetlinks statement for com.medretica.app');
  assert.ok(match.relation.includes('delegate_permission/common.handle_all_urls'));
  assert.equal(match.target.namespace, 'android_app');
  assert.ok(Array.isArray(match.target.sha256_cert_fingerprints));
  for (const fp of match.target.sha256_cert_fingerprints) {
    assert.match(fp, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  }
  assert.ok(match.target.sha256_cert_fingerprints.includes(EXPECTED_CERT_COLON));
});

test('android-apk.yml enforces security, pinning, versioning, and post-build verification invariants', () => {
  const yml = readText('.github/workflows/android-apk.yml');

  // No direct ${{ inputs.* }} interpolation inside any run: block.
  const runBlocks = [...yml.matchAll(/^(\s*)run:\s*(?:\|[\r\n]+((?:\1[ \t]+.*[\r\n]*)*)|(.*))$/gm)];
  assert.ok(runBlocks.length >= 8, 'expected multiple run blocks');
  for (const [, , blockBody, inlineBody] of runBlocks) {
    const body = blockBody ?? inlineBody ?? '';
    assert.equal(/\$\{\{\s*inputs\./.test(body), false, `Found direct inputs interpolation in run block:\n${body}`);
  }

  assert.match(yml, /^permissions:\s*\n\s+contents:\s*read$/m);
  assert.match(yml, /^concurrency:\s*\n\s+group:\s*android-apk-release\s*\n\s+cancel-in-progress:\s*false$/m);
  assert.match(yml, /if:\s*inputs\.publish\s*!=\s*true\s*\|\|\s*github\.ref\s*==\s*'refs\/heads\/main'/);
  assert.match(yml, /runs-on:\s*ubuntu-24\.04/);
  assert.match(yml, /node-version:\s*'24'/);
  assert.match(yml, /@bubblewrap\/cli@\d+\.\d+\.\d+/);
  assert.match(yml, /retention-days:\s*14/);
  assert.match(yml, /resourceConfigurations \+= \['en'\]/);
  assert.match(yml, /allowBackup=\\"false\\"/);
  assert.match(yml, /android\.hardware\.touchscreen/);
  assert.match(yml, /android:required=\\"false\\"|android:required=\\\\\\"false\\\\\\"/);
  assert.match(yml, /ic_launcher\.xml/);
  assert.match(yml, /@color\/backgroundColor/);
  assert.match(yml, /smallestScreenSize\|screenLayout\|uiMode\|density\|keyboard\|keyboardHidden/);
  assert.match(yml, /windowSoftInputMode=\\"adjustResize\\"|windowSoftInputMode=\\\\\\"adjustResize\\\\\\"/);
  assert.equal((yml.match(/set \+e \+o pipefail/g) || []).length, 2, 'both yes | bubblewrap pipes must disable -e and pipefail');
  assert.match(yml, /zipalign["']?\s+-c\s+-P\s+16\s+4/i);
  assert.match(yml, /apksigner["']?\s+verify\s+--verbose\s+--print-certs/i);
  assert.match(yml, /aapt2["']?\s+dump\s+badging/i);
  assert.match(yml, /versionName='\$\{VERSION_NAME\}'/);
  assert.match(yml, /supports-screens:/);
  assert.match(yml, /uses-feature-not-required: name='android\.hardware\.touchscreen'/);
  assert.match(yml, /resizeableActivity/);
  assert.match(yml, /screenOrientation/);
  assert.match(yml, /jarsigner\s+-verify\s+app-release-bundle\.aab/);
  assert.doesNotMatch(yml, /jarsigner\s+-verify\s+-strict/);
  assert.match(yml, /keytool\s+-printcert\s+-jarfile\s+app-release-bundle\.aab/);
  assert.match(yml, /values-v31/);
  assert.match(yml, /Theme\.Medretica\.Splash/);
  assert.match(yml, /test\s+-s\s+medretica-release\.jks|\[\[\s*!\s*-s\s+medretica-release\.jks\s*\]\]/);
  assert.match(yml, /sort\s+-V\s*\|\s*tail\s+-n\s+1/);
});

test('Play-readiness icons and account deletion page are present and wired', () => {
  const twa = JSON.parse(readText('android-twa/twa-manifest.json'));
  assert.equal(twa.iconUrl, 'https://medretica.com/web/icon-1024.png');
  assert.equal(twa.maskableIconUrl, 'https://medretica.com/web/icon-1024.png');
  assert.equal(twa.monochromeIconUrl, 'https://medretica.com/web/icon-monochrome-512.png');

  const del = readText('web/delete-account.html');
  assert.match(del, /Delete Your Account &amp; Data/);
  assert.match(del, /support@medretica\.com/);
  assert.match(del, /interactive-widget=resizes-content/);
  const privacy = readText('web/privacy.html');
  assert.match(privacy, /\/web\/delete-account\.html/);
});

test('android-twa/.gitignore ignores signing keys, generated Android project, and build artifacts', () => {
  const lines = readText('android-twa/.gitignore').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (const required of ['*.jks', 'app/', '*.apk', '*.aab']) {
    assert.ok(lines.includes(required), `android-twa/.gitignore must ignore ${required}`);
  }
});

test('scripts/check-secrets.js treats .jks keystore files as binary', () => {
  const fakeKey = '-----BEGIN ' + 'PRIVATE KEY-----';
  const result = checkSecrets({
    files: ['android-twa/medretica-release.jks', 'android-twa/notes.txt'],
    read: path => (path.endsWith('.jks') ? fakeKey : 'safe content'),
  });
  assert.deepEqual(result.findings, []);
});
