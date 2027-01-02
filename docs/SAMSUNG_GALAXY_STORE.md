# Samsung Galaxy Store Submission Kit — Medretica

Complete, copy-paste-ready submission pack for publishing **Medretica for Android** (`com.medretica.app`) on the **Samsung Galaxy Store** (**\$0** developer fee, preinstalled on Samsung phones and Galaxy Tabs).

> Keep using the **same signing keystore** (`medretica-release.jks`, cert SHA-256 `11:9A:25:96:E3:18:2D:D5:6A:D9:B5:42:BF:21:B2:3D:77:A9:13:3A:32:FE:C2:6B:5A:C1:1D:67:89:43:64:C8`) across GitHub Releases, Samsung Galaxy Store, and later Google Play so users can update cleanly in place without uninstalling.

---

## 1. Seller Portal Setup (Free)

1. Go to `https://seller.samsungapps.com/` and sign in with a Samsung account.
   - **Use your domain email** (e.g., `admin@medretica.com` or `support@medretica.com`), not Gmail — Samsung asks for a private/company domain email for Commercial Seller verification.
   - **Set Country / Region = `India`** carefully during signup — Samsung **locks** this permanently after registration.
2. Apply for **Commercial Seller** status (**required even for free apps**):
   - Choose **Private Seller** (sole proprietor: Md Moazzam) or **Corporate Seller**.
   - Review typically takes several days.

---

## 2. Binary to Upload

| Field | Value |
| --- | --- |
| Release tag | [`android-v1.0.1`](https://github.com/mdmoazzam291/Medical_Learning_OS/releases/tag/android-v1.0.1) |
| File | `medretica.apk` (from `https://github.com/mdmoazzam291/Medical_Learning_OS/releases/latest/download/medretica.apk`) |
| Package ID | `com.medretica.app` |
| Version code / name | `2` / `1.0.1` |
| File size | `760,414` bytes (~743 KB) |
| APK SHA-256 | `6652099e2799395f3f3d681e712a2d8d89b8ba38e9acf59b188b2c1f1d3f4abf` |
| SDK range | Android 7.0 (`minSdk 24`) – Android 16 (`targetSdk 36`) |
| 16 KB page size | **PASS** (`zipalign -c -P 16 4` — meets Samsung's July 1, 2026 requirement) |
| Screen support | `small`, `normal`, `large`, `xlarge`, `anydpi`, unlocked rotation, non-touch compatible (`android.hardware.touchscreen` `required="false"`) |

---

## 3. Store Listing Details (Copy-Paste)

- **App Title:** `Medretica` *(or `Medretica — Medical Learning OS`)*
- **Default Language:** English
- **Category:** Education *(secondary: Medical / Reference)*
- **Price:** Free (`N`) — checkout and recurring payments are disabled during beta
- **Content / Age Rating:** Everyone / 12+ *(medical education content for students & graduates)*
- **Distribution Countries:** India *(recommended initial launch; note ADV rollout below)*
- **Official Website:** `https://medretica.com`
- **Privacy Policy URL:** `https://medretica.com/web/privacy`
- **Account Deletion URL:** `https://medretica.com/web/delete-account`
- **Terms & Conditions URL:** `https://medretica.com/web/terms`
- **Support Email:** `support@medretica.com` *(escalation: `admin@medretica.com`)*

### Short Description (≤ 80 chars)
```text
Connected medical study, practice, revision, notes, and NMC topics workspace.
```

### Full Description
```text
Medretica is a Medical Learning Operating System for medical students and graduates preparing for NEET-PG, INI-CET, and undergraduate medical exams.

Bring your daily study workflow into one connected workspace:
• Study & question practice — work through reviewed questions with structured explanations and saved attempts.
• Revision & progress — revisit due reviews and track your learning record across devices.
• Personal notes (NeuralVault) — keep notes, corrections, and study reflections connected to topics.
• NMC curriculum reference — browse shared NMC topics and competency references by subject (2,634 source reference appearances across 391 topic groups).
• Designed for phones, foldables, and tablets — responsive layouts in portrait and landscape with light and dark themes.

Free Beta Notice:
• Current access is free (₹0). Paid plans are proposals only and checkout/payments are currently disabled.
• Content availability depends on what has been reviewed and published; some collections may be empty during beta.
• Educational use only — Medretica is not a substitute for clinical judgement or medical advice. Do not enter patient-identifying information.

Account & Privacy:
• Privacy Notice: https://medretica.com/web/privacy
• Delete Account & Data: https://medretica.com/web/delete-account
• Support: support@medretica.com

Operated by Md Moazzam (sole proprietor), Bihar, India.
```

### Search Keywords
```text
medical education, NEET PG, INI-CET, MBBS, NMC curriculum, medical study, spaced revision, medical notes, exam preparation, QBank
```

### Release Notes (`1.0.1`)
```text
• Fixed app version metadata and reduced APK size by 21.8% (743 KB)
• Fixed offline fallback page styling and redirect handling
• Improved responsive layouts and edge-to-edge safe areas across phones, foldables, and tablets
• Added high-resolution 1024px icon, Android 13+ themed monochrome icon, and API 31+ splash theme matching brand colors
• Added dedicated Account & Data Deletion page and in-app deletion panel
```

---

## 4. Graphic Assets (Ready in Repo)

| Asset | File | Format / Dimensions |
| --- | --- | --- |
| App Icon (512 px) | `web/icon-512.png` | PNG, `512×512` |
| High-Res Icon (1024 px) | `web/icon-1024.png` | PNG, `1024×1024` |
| Phone 1 — Home | `docs/store-assets/galaxy-store/phone-01-home.png` | RGB PNG, `1080×1920` (9:16) |
| Phone 2 — Explore | `docs/store-assets/galaxy-store/phone-02-explore.png` | RGB PNG, `1080×2400` (20:9) |
| Phone 3 — NMC Topics | `docs/store-assets/galaxy-store/phone-03-nmc-topics.png` | RGB PNG, `1080×1920` (9:16) |
| Phone 4 — Plans | `docs/store-assets/galaxy-store/phone-04-plans.png` | RGB PNG, `1080×1920` (9:16) |
| Phone 5 — About & Services | `docs/store-assets/galaxy-store/phone-05-services.png` | RGB PNG, `1080×1920` (9:16) |
| Tablet 1 — Home | `docs/store-assets/galaxy-store/tablet-01-home.png` | RGB PNG, `1600×1000` (16:10) |
| Tablet 2 — Explore | `docs/store-assets/galaxy-store/tablet-02-explore.png` | RGB PNG, `1600×1000` (16:10) |
| Tablet 3 — NMC Topics | `docs/store-assets/galaxy-store/tablet-03-nmc-topics.png` | RGB PNG, `1600×1000` (16:10) |

---

## 5. Review Notes for Samsung Certifiers (Copy-Paste)

```text
Medretica (com.medretica.app) is a free educational medical study app built as a Trusted Web Activity (TWA) over https://medretica.com with verified Digital Asset Links (/.well-known/assetlinks.json).

• No login is required to browse the Home overview, Explore page, NMC Topics catalogue, Plans preview, Terms, Privacy Notice, or Account Deletion page.
• Current access is free (₹0); checkout and payments are disabled.
• No dangerous runtime permissions are requested (no camera, location, contacts, storage, or phone permissions).
• Educational tool only — not intended for medical diagnosis or patient records.
• Support contact: support@medretica.com
```

---

## 6. Notes on Google ADV (2027) & CI Automation

- **Google Android Developer Verification (ADV):** Samsung Seller Portal displays an `advStatus` (`INSTALLABLE` / `NOT_INSTALLABLE`) flag for countries where Google enforces ADV (Brazil, Singapore, Indonesia, Thailand started Sept 2026; expanding globally in 2027). India is unaffected today; plan to register your developer identity and package (`com.medretica.app`) with Google before ADV expands to India.
- **Automating future uploads (optional, after Commercial Seller approval):** Samsung provides an official **Content Publish API** and GitHub Action. Once approved, we can add an optional publish job to `.github/workflows/android-apk.yml` using Seller Portal service-account credentials stored in GitHub Actions secrets.
