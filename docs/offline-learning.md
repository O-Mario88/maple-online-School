# Maple Secure Offline Learning: Phase 1 audit and plan

Status: Phase 1 (audit and plan) of the Secure Offline Learning specification, 2026-12-03. Steps 0 and 1 are built
(§5, step 1 on 2026-12-05); the rest is not.
This note supersedes the decision of the same day to drop the learner's Offline page (57f6dc2): the feature
returns, built the way the specification sets out. The fixed rules are:

- Premium only.
- At most 7 days (168 hours) offline, calculated on the server.
- Renewal only by a deliberate action from the learner.
- Saved packages are reused, so renewal never downloads the same content again.
- No protected file can be exported.

## 1. What Maple has today

| Area | Today | What it means for offline |
|---|---|---|
| Plans | `access_plans` holds Basic UGX 60,000, Pro UGX 90,000 and Premium UGX 150,000 for learners, matching the specification. `access.standingOn` gives every payer a free month of everything, then the paid tier. | Premium can be checked on the server today (`tier = 'premium'`, `paid_until`). The free month counts as "everything", so it needs a decision (§4, decision 3). |
| Buying Premium | Nothing in the API writes a paid subscription (`UpsertPersonSubscription` is used only by seeds and tests). `/learn/billing` is held until a mobile-money provider is chosen. | No real learner can become Premium yet. Offline can be built and tested on seeded Premium accounts, but it can't reach learners until payments do. |
| Recorded lessons | `lessons_lessonrecording.url`: a link the teacher pastes. Library videos are `external_url` (a `vimeo_video_id` column exists but nothing uses it). The app has no video player: lessons open their link outside Maple. | Maple hosts no video, so it can't package, encrypt or DRM-protect any. Protected offline video needs Maple-hosted video first: upload, transcode to HLS/DASH, package with CENC/FairPlay. |
| Library files | An item is an `external_url` or an uploaded `file`, served at a public `/media/...` path by the old server. | Uploaded files are at guessable addresses with no sign-in. They have to move behind short-lived signed links before "protected" means anything (§42 of the specification). External links can't be saved offline at all. |
| Past papers, lesson notes | Past papers have files; lesson notes are text blocks in the API. | Good first candidates for encrypted document packages: Maple holds the content. |
| Notes, bookmarks, highlights, flashcards, reader pages | No record in Maple: hidden in real builds (D17). | Out of scope until each one exists online. |
| Progress | `POST /api/v1/library/progress/` (GREATEST for percentage; overwrites `last_position`), lesson attendance, and assignment submissions with the submit-once rule (T-01). | A sync engine can feed these, but each needs an idempotent event form so retries and replays from several devices don't double count. |
| Sessions and devices | JWT access and refresh tokens with revocation by `jti`. There's no device registry. | Device registration, device keys and a device limit are new. |
| Teacher pay | The UGX 500 per unique learner per lesson per month rule exists only in sample pages: no payable ledger in the Go API. | Offline lesson-view events should be recorded so they can feed it later. No payable event is created until the ledger exists. |
| Mobile app | Expo SDK 58 with continuous native generation (no `ios/` or `android/`) and no `eas.json`. It has `expo-secure-store`, `expo-file-system` and `expo-sharing`, but no video player, SQLite, connectivity, notifications or background downloads. | Offline needs development builds (EAS), native modules and new packages. Nothing is set up for store builds yet. |
| Web | Expo web export with no service worker. | See §3. |

## 2. What the platforms allow (checked 2026-12-03)

- **Android (Media3):** `OfflineLicenseHelper` downloads, renews and releases Widevine offline licenses, and reports
  the time left. Playback uses the key set ID, and a renewal keeps the downloaded media.
  ([OfflineLicenseHelper](https://developer.android.com/reference/androidx/media3/exoplayer/drm/OfflineLicenseHelper),
  [DRM in Media3](https://developer.android.com/media/media3/exoplayer/drm))
- **iOS (FairPlay):**
  - FairPlay offline keys are persistable content keys. The key server sets their expiry, and they can be
    invalidated.
  - There's no API to read a key's expiry offline, so the app tracks expiry itself.
  - Production credentials are a FairPlay Deployment Package. Apple grants it only to the developer account holder
    of a consumer streaming service, after the key server passes Apple's test vectors.
  - ([WWDC20 offline HLS](https://developer.apple.com/videos/play/wwdc2020/10655/),
  [AVContentKeySession best practices](https://developer.apple.com/videos/play/wwdc2018/507/),
  [FairPlay Streaming](https://developer.apple.com/streaming/fps/),
  [QA1967](https://developer.apple.com/library/archive/qa/qa1967/_index.html))
- **Expo:** `expo-video` can't cache DRM video on Android or iOS, or HLS on iOS, and its cache can be cleared
  by the system. So it can't do protected offline video.
  ([expo-video](https://docs.expo.dev/versions/latest/sdk/video/))
- **React Native video:** react-native-video plays DRM, but downloads and persistent licenses come from a separate
  paid Offline Video SDK. DRM vendors (PallyCon, castLabs, Gumlet and others) ship their own SDKs or samples.
  ([react-native-video offline](https://www.mintlify.com/TheWidlarzGroup/react-native-video/guides/offline-playback),
  [castLabs DRM guide](https://players.castlabs.com/react-native/1.2.0/docs/guides/drm),
  [Gumlet offline licensing](https://docs.gumlet.com/docs/drm-offline-licensing))
- **Web:** origin-private storage (OPFS, IndexedDB) has a per-browser quota. The browser can evict it without
  asking unless persistence is granted, and clearing site data deletes it.
  ([Storage quotas and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria))

## 3. Proposed architecture

Go owns every decision in a new `internal/offline` module (the specification's OfflineEntitlementService). It
reuses `access` for Premium, `identity` for sign-in, and `httpx` for rate limits and idempotency.

- **Devices:** each install makes a key pair in the Android Keystore or iOS Keychain/Secure Enclave and registers its
  public key. There's a configurable limit (default 3), and learners can see and remove their devices.
- **Packages:** one package per resource version and rendition.
  - Documents are encrypted on the server with AES-256-GCM under a random content key, in chunks, so a reader never
    holds a whole book in memory. A signed manifest lists the chunk hashes.
  - Video packages come from the DRM vendor's packager.
- **Licenses:** signed by the server (Ed25519) and bound to user, device, package and version.
  - Expiry = the earliest of issue + 168 h, `paid_until`, and any content rights date.
  - The document content key is wrapped to the device's public key. Video uses the native DRM license with the same
    expiry.
  - Renewing issues a new license and re-wraps the key. The package isn't fetched again unless its version changed.
- **Trusted time:** the license carries the server's issue time. The app stores the last server time and a monotonic
  clock reading (Android `elapsedRealtime`, iOS `systemUptime`). If the clock moves backwards, or after a reboot with
  no way to bridge the gap, it asks for renewal online.
- **Sync:** activity is a local event log with event IDs. The server applies each event idempotently and returns
  acknowledgements. Sync never touches licenses.
- **Web:** no protected offline at first. Browser-held keys can be read out by the person using the browser, and
  storage can be evicted. The Save Offline action on web says "Secure offline access is available in the Maple app."

## 4. Decisions

Decided by Edwin, 2026-12-03:

- **Scope:** documents first. Video waits for a DRM vendor and Maple-hosted video.
- **Free month:** it doesn't include offline. Offline is for paid Premium only.
- **Timing:** build now behind a feature flag, tested on seeded Premium accounts. It switches on for real
  learners once Premium can be bought.
- **Navigation:** the Offline Content Center is reached from the Library only. The More menu doesn't change.

Still open: the DRM vendor and video hosting (decision 1), and store accounts (decision 5).

The questions as they were put:


1. **Video route.** Recommended: a multi-DRM vendor for packaging, licensing and a React Native offline SDK, plus
   Maple-hosted video (upload and transcode). The alternative is running Widevine and FairPlay key servers
   ourselves. That needs a Widevine license through Google's partner programme, and FairPlay credentials applied
   for by Maple's Apple account holder. It means months of work before the first protected lesson.
2. **Order.** Recommended: protected documents first (library uploads, past papers, lesson notes), which Maple can
   protect itself with no vendor. Video follows once the vendor and hosting are chosen.
3. **The free month.** Today it opens everything. Recommended: the free month does not include offline, so offline
   stays Premium-only as the specification says.
4. **Payments.** Premium can't be bought until a mobile-money provider is wired. Build offline behind a feature flag
   for seeded Premium accounts now, or wait?
5. **Store accounts.** Native builds need EAS, an Apple Developer Program account and a Google Play account in
   Maple's name. FairPlay also needs that Apple account's holder.
6. **Navigation.** The specification puts the Offline Content Center in the Library and in the learner's More menu.
   The More menu item is a navigation change that needs your approval.

## 5. Build order (once the decisions are made)

0. **Prerequisites (built 2026-12-03):**
   - Maple holds library files. The Django server that served `/media/` is gone and held no files, so there was no
     public gap left to close: the dead `/media/` paths are dropped instead (migration 00042 leaves the old `file`
     column unread).
     - The person who added an item uploads its PDF: `PUT /api/v1/library/items/{id}/file/`, PDF only (judged by
       its contents), at most 50 MB. The file is stored under a random key with its SHA-256, which a saved copy
       can use to tell when it has changed.
     - `file_url` is a signed API link, valid for 10 to 20 minutes. It is handed out only with an item the person
       may see; the library's continue list now applies the same visibility rule.
     - `GET …/file/?exp&sig` serves the file inline with `Cache-Control: private, no-store` and `nosniff`. An
       unsigned, changed, borrowed or expired link gets 403.
     - The app reads a book Maple holds inside its own reader (pdf.js on the web, page by page, recording the
       learner's page), in preference to the item's web address. The phone apps open the file until a development
       build adds a native PDF view; that view is also where the offline reader's in-memory decryption will go.
     - Not built: a teacher upload button in the app (the API is ready; the app has no file picker yet), and
       past papers (they come from the public catalogue, not uploads).
   - EAS development builds: `mobile/eas.json` with development, development-simulator, preview and production
     profiles, plus `expo-dev-client`.
     - Still needed from Edwin: an Expo account (`eas login`, then `eas init` writes the project ID), and the
       permanent iOS bundle identifier and Android package name (for example `school.maple.app`).
     - For device builds, the Apple Developer and Google Play accounts (decision 5).
1. **Backend (built 2026-12-05, behind `OFFLINE_LEARNING`):**
   - Built: `internal/offline` with devices (iOS and Android only, up to 3, each with its 32-byte public key),
     licences and a record of every issue, renewal and revocation (`offline_license_events`).
     - `GET /api/v1/offline/status/` always answers, saying whether offline is on and whether the learner is
       eligible. Everything else is served only while the flag is on.
     - Only paid Premium learners are eligible; the free month, Basic and Pro are not.
     - A licence is issued for a book Maple holds the file of, bound to the learner, the device, the book and its
       file's SHA-256. It lasts the earlier of 168 hours and the end of Premium, and is signed with Ed25519
       (`OFFLINE_SIGNING_KEY`, required in production; a development server derives one).
     - Saving again gives the same licence with no extra days. Renewal is only by the learner's request, one
       book or a whole device at once; it keeps the saved copy unless the file changed (`package_changed`).
     - Removing a device revokes its licences; a book that is no longer theirs is revoked on renewal.
   - Not built yet: packages (encrypted chunks and a signed manifest) and the content key wrapped to the device
     key, which come with step 2; learning events, which come with step 4.
   - Was planned as: tables for devices, packages, licenses, renewals, learning events and audit events.
   - Eligibility, device registration, issue, renew, renew-batch, revoke, status and manifest endpoints.
   - Premium and expiry rules with integration tests, including the specification's §44 cases for Free, Basic and
     Pro, expiry caps and no stacking.
2. **Document proof of concept (one past paper):**
   - Native module for device keys, decryption in memory, and monotonic time.
   - A protected reader that never writes plaintext.
   - Measure renewal traffic against the first download.
3. **Offline Content Center and Save Offline:** for documents, with the states in §11, renewal, storage, settings
   and reminders, on the Maple design system.
   - Started 2026-12-05: the library reader has Save Offline in place of Print and Download, shown while
     `OFFLINE_LEARNING` is on. On the web it explains the rules and that saving happens in the Maple app; the phone
     apps show it once step 2's encrypted copy exists. See [library-reader.md](library-reader.md).
4. **Sync engine:** for library progress and lesson views, with assignment drafts after that (submit-once holds).
5. **Video proof of concept:** with the chosen vendor, on physical iPhone and Android devices.
6. **Rollout:** controlled, behind a flag. Done only with the evidence the specification's §48 asks for.

What this session can't do: test DRM on physical devices, apply for FairPlay or Widevine, sign a vendor contract,
or create store accounts. Those need you. Everything else can be built and tested here on simulators and the local
API.
