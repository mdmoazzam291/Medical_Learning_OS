# Medretica for Android (APK)

Medretica ships a signed Trusted Web Activity (TWA) wrapper for Android that launches `https://medretica.com/?source=android` full-screen with verified Digital Asset Links. Distribution is currently direct via GitHub Releases; a Google Play Store listing is planned (no store release date is promised).

## Current Release

| Field | Value |
| --- | --- |
| Release tag | [`android-v1.0.0`](https://github.com/mdmoazzam291/Medical_Learning_OS/releases/tag/android-v1.0.0) |
| Direct APK URL | `https://github.com/mdmoazzam291/Medical_Learning_OS/releases/latest/download/medretica.apk` |
| SHA-256 checksum file | `https://github.com/mdmoazzam291/Medical_Learning_OS/releases/latest/download/medretica.apk.sha256` |
| Package ID | `com.medretica.app` |
| Version code | `1` |
| Size | `972,566` bytes (~950 KB) |
| APK SHA-256 | `8b15d4862a3150761ff6eb3e2125cc6bbae7ccb342d5cf03291797947e258698` |
| Signing cert SHA-256 | `11:9A:25:96:E3:18:2D:D5:6A:D9:B5:42:BF:21:B2:3D:77:A9:13:3A:32:FE:C2:6B:5A:C1:1D:67:89:43:64:C8` |
| SDK range | `minSdkVersion 24` (Android 7.0) – `targetSdkVersion 36` (Android 16) |
| Digital Asset Links | `https://medretica.com/.well-known/assetlinks.json` |

### Known Issues in `android-v1.0.0` (addressed on branch for `android-v1.0.1` / `versionCode 2`)

- `AndroidManifest.xml` omitted `android:versionName` (Settings → Apps shows a blank version string).
- Generated before ADR-233 (`#183E34`/`#F7F8F4` colors, empty `shortcuts.xml`); `android-twa/twa-manifest.json` now matches `web/manifest.webmanifest` (`#FFFFFF`/`#213128`/`#FAFAF7` and 3 shortcuts: Study Now, Library, NeuralVault).
- Splash images have an opaque `#183E34` background inside a `#F7F8F4` splash screen.
- `allowBackup` defaulted to `true`; notifications (`DelegationService`) remain disabled (`enableNotifications: false`).
- `resources.arsc` includes unused AppCompat locales (pruned via `resourceConfigurations` on rebuild).

## User Install & Verification

Because this APK is sideloaded from GitHub Releases rather than installed via Google Play:

1. Download `medretica.apk` (and optionally `medretica.apk.sha256`) from the [latest release](https://github.com/mdmoazzam291/Medical_Learning_OS/releases/latest).
2. *(Optional, recommended)* Verify the SHA-256 digest before installing:
   - Linux / macOS:
     ```sh
     sha256sum medretica.apk
     # Compare with: 8b15d4862a3150761ff6eb3e2125cc6bbae7ccb342d5cf03291797947e258698
     ```
   - Windows (PowerShell):
     ```powershell
     Get-FileHash .\medretica.apk -Algorithm SHA256
     ```
3. Open `medretica.apk` on your Android device. When prompted, allow **Install unknown apps** for your browser or file manager.
4. Google Play Protect may warn about an unrecognised app because it is distributed outside Google Play. Confirm the file came from `github.com/mdmoazzam291/Medical_Learning_OS` before choosing **Install anyway**.
5. Updates are **not** automatic for sideloaded APKs; install newer releases over the existing app (same signing certificate preserves browser login and settings).

> Tip: You can also install Medretica directly from Android Chrome (**⋮ → Install app**) for automatic web updates without sideloading an APK.

## Maintainer Release Procedure

1. Merge reviewed changes to `main` (never push directly to `main`; see `AGENTS.md`).
2. Confirm `https://medretica.com/.well-known/assetlinks.json` returns HTTP `200` with `Content-Type: application/json`, no redirects, and the exact signing cert SHA-256 above.
   Verify with Google's Digital Asset Links API:
   `https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://medretica.com&relation=delegate_permission/common.handle_all_urls`
3. Trigger the **Android APK** workflow (`.github/workflows/android-apk.yml`) via **workflow_dispatch** on `main`:
   - `version_code`: strictly higher integer than the previous release (e.g., `2`)
   - `version_name`: semantic version string (e.g., `1.0.1`)
   - `publish`: `true` (publishes GitHub Release `android-v<version_name>` marked `--latest`, which `web/pwa-register.js` and `web/index.html` link to)
4. Verify the workflow checks pass (`zipalign -c -P 16 4`, `apksigner verify`, `aapt2 dump badging` asserting non-empty `versionName`, `targetSdkVersion >= 35`, and non-debuggable).
5. Update the **Current Release** table above and the `APK_VERSION` / `APK_SIZE` / `APK_RELEASE_URL` constants in `web/pwa-register.js`.

## Device & Screen Size Compatibility

| Form factor / environment | Status | Notes |
| --- | --- | --- |
| Small, standard & large Android phones | Supported | `minSdk 24` (Android 7.0) – `targetSdk 36` (Android 16); `supports-screens` enables `small`, `normal`, `large`, `xlarge`; `supports-any-density: true`; pure Java/TWA wrapper with no native `.so` ABI restrictions (runs on ARM, ARM64, x86, x86_64). |
| Foldables & split-screen / multi-window | Supported | No fixed `screenOrientation` lock (`orientation: "default"` → `UNSPECIFIED`) and `resizeableActivity` defaults to `true`, compliant with Android 16 (`targetSdk 36`) large-screen rules. |
| Tablets (7"–13", portrait & landscape) | Supported | Free rotation, `tablet-landscape` (`1180×820`) verified with touch emulation in `scripts/layout-browser-check.js`. |
| ChromeOS / Samsung DeX / non-touch devices | Improved for `v1.0.1` | Workflow patch adds `<uses-feature android:name="android.hardware.touchscreen" android:required="false" />` so non-touch Chromebooks and desktop-mode devices are not filtered out by Google Play. |

### Multi-device improvements queued for `android-v1.0.1` (`versionCode 2`)

- Adds `android.hardware.touchscreen` (`required="false"`) and `aapt2` post-build assertions for `supports-screens`, non-required touchscreen, no `resizeableActivity="false"`, and no `LauncherActivity` `screenOrientation` lock.
- Replaces `@android:color/white` behind `ic_maskable` in `ic_launcher.xml` with `@color/backgroundColor` (`#183E34`) so parallax icon animations on tablets and foldables do not leak white borders.
- Expands `WebViewFallbackActivity` `configChanges` (`orientation|screenSize|smallestScreenSize|screenLayout|uiMode|density|keyboard|keyboardHidden`) and sets `windowSoftInputMode="adjustResize"` so fallback sessions survive folding, split-screen resizing, theme switches, and keyboard attachment.

### Shipped visual polish (`icon-1024.png`, monochrome, API 31+ splash)

- `web/icon-1024.png` (`1024×1024`, rendered from `web/medretica-mark.svg`) replaces `512×512` as the TWA `iconUrl` / `maskableIconUrl` source, eliminating up to 2.34× bitmap upscaling on `xhdpi`–`xxxhdpi` splash screens.
- `web/icon-monochrome-512.png` (`512×512` white-on-transparent mark) enables Android 13–16 themed launcher icons via `monochromeIconUrl` and `web/manifest.webmanifest` (`purpose: "monochrome"`).
- `.github/workflows/android-apk.yml` generates `res/values/styles.xml` (API 24–30 base) and `res/values-v31/styles.xml` (`Theme.Medretica.Splash` matching `#183E34` `@color/backgroundColor`) so Android 12+ cold starts never flash a white system backdrop.
- `always_use_https` is enabled on the `medretica.com` Cloudflare zone (`http://` → `301` → `https://`, verified live `2027-01-01`).

## Google Play Store Readiness Checklist

Before submitting `com.medretica.app` to Google Play:

- [ ] **CRITICAL — In-app self-serve account deletion:** Dedicated public web deletion URL is ready at `https://medretica.com/web/delete-account` (`web/delete-account.html`, linked from `web/privacy.html`), explaining deletion steps, scope, and retention. An **in-app** one-tap self-serve deletion control inside Account settings (wired to the existing service-only erasure transaction + Auth deletion) is still required before Google Play submission.
- [ ] **HIGH — Billing compliance:** If paid plans launch inside the Play-distributed app, comply with Google Play Billing (or eligible India User Choice Billing). Currently free (`INR 0`) with Cashfree disabled.
- [x] **HIGH — Target SDK & build hygiene:** `targetSdkVersion 36`, non-empty `versionName`, `allowBackup="false"`, reproducible pinned `@bubblewrap/cli@1.28.1`, `zipalign -c -P 16 4`, `apksigner`, `aapt2`, and self-signed-safe `jarsigner` + `keytool -printcert` verification.
- [x] **MEDIUM — Adaptive icon & splash polish:** High-res `1024×1024` icon, `512×512` `<monochrome>` themed icon layer, `#183E34` adaptive background, and Android 12+ `values-v31/styles.xml` splash theme.
- [ ] **MEDIUM — Notifications & study reminders:** Enable `enableNotifications` / `DelegationService` and Web Push handlers if spaced-repetition reminders are delivered in-app.
- [ ] **LOW — Store assets & Data Safety:** Complete Play Console Data Safety declaration, privacy policy link (`https://medretica.com/web/privacy`), deletion URL (`https://medretica.com/web/delete-account`), educational/medical disclaimer (already in `web/terms.html`), content rating questionnaire, and store screenshots.
