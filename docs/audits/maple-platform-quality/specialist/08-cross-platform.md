# 08 · Cross-platform audit: iOS app, Android app, installed web app, web browser

Audit Agent 10 · 2026-11-08 · branch `app-mock-screens` (HEAD `33cd6fb` plus uncommitted work), real build only.

Evidence folder: `evidence/cross-platform/` (call it `XP/`)
- `XP/ios/`, `XP/android/`, `XP/web/`: one screenshot per page, platform and mode.
- `XP/sheet-*.jpg`: side-by-side contact sheets.
- `XP/web/web-*.json`: machine results of the web run.
- `XP/native-results.json`: native timings, insets, installability.
- `XP/android/*.xml`: Android accessibility (uiautomator) dumps.

I made **no data writes**. All navigation was read-only. The only local state I changed was undone:
- The iOS text size and appearance.
- The Android font scale and night mode.
- A home-screen web clip on the simulator that I added and then deleted.
- `adb reverse`, which I added and removed.

No password was saved on either device. No "Save password?" or autofill prompt appeared on iOS (Safari, installed web app) or on Android.

---

## 1. Coverage

### How each platform was reached

| Platform | How | Notes |
|---|---|---|
| **iOS app** | iPhone 18 Pro simulator (iOS 27, 402×874 pt), Expo Go, Metro `metro-native-real` :8090, signed in as **STUDENT** | Taps, swipes and text through the simulator control tool; screenshots via `simctl` |
| **Android app** | Pixel 9 emulator (Android 16, 1080×2424, 420 dpi, gesture navigation), Expo Go | `adb input`, `screencap`, `uiautomator dump`. I signed in as STUDENT, TEACHER, PARENT and INSTITUTION in turn |
| **Installed web app, emulated** | Real build :8098, Playwright + Chrome 157, 1440×900 and 390×844 (`isMobile`, touch) | `display-mode: standalone` emulated with an **init script that overrides `matchMedia`** (see the note below) |
| **Installed web app, real** | iOS Safari on the simulator, then "Add to Home Screen" with "Open as Web App" on, then launched from the home screen | Signed in as STUDENT inside it (localhost test account, pasted from the clipboard; the clipboard was cleared afterwards). The clip was then deleted |
| **Web phone / web desktop** | Real build :8098, Playwright, 390×844 touch and 1440×900 | One sign-in per role, with the token carried between contexts |

Note on the emulation method. CDP `Emulation.setEmulatedMedia({features:[{name:'display-mode',value:'standalone'}]})` returned OK, but `matchMedia('(display-mode: standalone)').matches` stayed `false` in Chrome 157 (`install.mjs` output). So I overrode `window.matchMedia` for that query with `addInitScript`.

This is exactly what the app reads:
- `src/lib/use-installed.ts:4-10`: `(display-mode: standalone)` or `navigator.standalone`.
- `src/lib/navigation.ts:299-303` `navMode`: tabs under 960 px; sidebar when installed or native; top bar in a browser tab.

### Important setup finding: the Android app was on a stale bundle

When I arrived, the Android app was running an **old JavaScript bundle**:
- `/network`, `/network/learning` and `/network/school` gave Expo Router's "Unmatched Route" or a public "Page not found".
- The app was signed in as **PARENT** (Grace), not INSTITUTION as briefed.

A cold restart downloaded the current bundle, and all those routes then worked. I discarded every Android capture made before the restart (kept in `XP/android/stale-bundle/` for the record only). Every Android result below is from the current bundle.

A controlled account switch then showed no stale data: INSTITUTION opened Fees, signed out, PARENT signed in and opened the same page, and got the role notice, not the school's figures (`XP/android/fees-after-switch-parent.xml`).

### Page × platform matrix (what was checked)

Abbreviations:
- **S** = screenshot reviewed.
- **A** = automated checks (h1, sideways overflow, crash text, role notice, console errors).
- **T** = interaction tested.
- **X** = accessibility tree inspected.
- **nc** = not checked.

| Page (role) | iOS app | Android app | Installed web app | Web phone 390 | Web desktop 1440 |
|---|---|---|---|---|---|
| `/` (learner) | S, T (tabs) | S, X | S (emulated 390/1440); S (real iOS) | S, A | S, A |
| `/learn/assignments` | S, T (chips, rows), dark mode, AX-XXL text | S, X, font scale 1.3/2.0, dark mode | A, pixel diff | S, A | S, A |
| `/learn/assignments/1` | S | S, X | A | S, A | S, A |
| `/learn/assignments/2/feedback` | S, T (swipe-back) | S, X | nc | nc | nc |
| `/learn/live` | S, AX-XXL text | S, X, font scale 2.0 | A | A | A |
| `/learn/library` (RT-001) | S, T | S | S, A | S, A | S, A |
| `/network` (learner) | S | S, X, font scale | A | A | A |
| `/network/learning` | S | S, X | A | A | A |
| `/learn/schools` | S | S, X | A | A | A |
| More menu | S, T (drawer) | S, X, T (Back closes it) | nc | nc (Agent 1 did) | n/a |
| `/messages` (learner) | S, T (keyboard) | nc | nc | nc | nc |
| `/curriculums` (AX-001) | S | S, X | S (emulated); S (real iOS Safari) | S | S |
| School: `/`, `/admin/finance/fees`, `/admin/attendance`, `/admin/timetable`, `/network/school` | **nc** (iOS stayed STUDENT) | S, X | A, pixel diff | S, A | S, A |
| Teacher: `/`, `/teach/grading`, `/network/teaching` | **nc** | S, X, cold-start film | A, pixel diff | S, A | S, A |
| Parent: `/`, `/messages`, `/network`, `/family/attendance` | **nc** | S, X, T (Back) | A, pixel diff | S, A | S, A |
| `/sign-in` | nc (native); S, T (real iOS installed web app) | S, X, T (keyboard, sign-in ×5) | A | A | A |
| `/sign-up` | nc | nc | A | A | A |

### Not checked, and why

- **iOS for school leader, teacher and parent.** The brief asked me to leave iOS signed in as STUDENT. With Android able to cover every role, I kept iOS on the learner to avoid extra sign-ins against the shared limit. Everything those roles render on Android goes through the same React Native code on iOS, **except** safe-area and modal behaviour (XP-001, XP-002), which differ by platform. They are tagged "iOS not checked".
- **iOS VoiceOver and the accessibility inspector.** No tool could read the iOS accessibility tree. AX-002 and AX-011 on iOS are not checked.
- **Android Chrome install.** Chrome on the emulator stops at its first-run screen: "By continuing, you agree to the Terms of Service". Accepting terms needs Edwin's permission, so I closed Chrome. The Android installed web app is **not tested** on a device.
- **Scroll jank.** No frame profiler was attached (Expo Go dev builds also aren't representative). Not measured.
- **Keyboard on forms with bottom fields.** Only two forms were checked: the sign-in form (Android, iOS installed web app) and Messages search (iOS). Others are not tested; see U-3.
- **Pull-to-refresh, date pickers, toasts and alerts.** Not exercised; most need writes or flows beyond read-only navigation.
- **Release builds.** All native timings are **Expo Go dev bundles** served by Metro. They show relative behaviour, not what a store build would do.

---

## 2. Results

### 2.1 Parity table

Cell values:
- **OK**: renders as designed and matches the other platforms.
- **defect ID**: the defect is seen there.
- **nc**: not checked.

"Installed web app" means the emulated Chrome installed mode at 390/1440 unless "(iOS)" is given, which means the real iOS home-screen web app.

| Page | iOS app | Android app | Installed web app | Web phone | Web desktop |
|---|---|---|---|---|---|
| `/` learner | **XP-001** | **XP-001** | OK; **XP-001**, XP-005, XP-006 (iOS) | OK | OK (installed shows the sidebar, as designed) |
| `/learn/assignments` | OK | OK | OK | OK | OK |
| `/learn/assignments/1` | **XP-001** | **XP-001** | OK | OK | OK |
| `/learn/assignments/2/feedback` | **XP-001** | **XP-001** | nc | nc | nc |
| `/learn/live` | OK; XP-003 at large text | OK; XP-003 at 2.0 | OK | OK | OK |
| `/learn/library` | **RT-001** | **RT-001** | **RT-001** (390); OK (1440) | **RT-001** | OK |
| `/network` learner | LC-006 | LC-006 | LC-006 | LC-006 | LC-006 |
| `/network/learning` | LC-006 | LC-006 | LC-006 | LC-006 | LC-006 |
| `/learn/schools` | OK | OK | OK | OK | OK |
| More menu (learner) | **XP-002** | OK | nc | nc | n/a |
| `/curriculums` | OK | OK | **AX-001** (390) | **AX-001** (also real iOS Safari) | OK |
| School `/` | nc | OK (RT-012) | OK | OK | OK |
| `/admin/finance/fees` | nc | OK (RT-012) | OK | OK | OK |
| `/admin/attendance` | nc | OK | OK | OK | OK |
| `/admin/timetable` | nc | OK | OK | OK | OK |
| `/network/school` | nc | OK (RT-012) | OK | OK | OK |
| Teacher `/` | nc | OK | OK | OK | OK |
| `/teach/grading` | nc | **RT-005/FP-003** on cold start | OK | OK | OK |
| `/network/teaching` | nc | OK (RT-012) | OK | OK | OK |
| Parent `/` | nc | OK | OK | OK | OK |
| `/messages` parent | nc | OK | OK | OK | OK |
| `/network` parent | nc | **PC-004** | **PC-004** | **PC-004** | OK |
| `/sign-in` | nc; OK (iOS installed web app) | OK, XP-007 | OK | OK | OK |
| `/sign-up` | nc | nc | OK | OK | OK |
| Cross-cutting | XP-003, XP-004, XP-009 | XP-003, XP-008, XP-009 | XP-005, XP-006 | — | — |

"OK" on the web columns rests on:
- The automated checks: h1 present, 0 px sideways overflow, no crash or role notice except where listed.
- A pixel diff that found the browser and installed modes **identical (0.0%)** on every page except the learner's desktop pages, where installed mode swaps the top bar for the sidebar (`diff.mjs` output). This includes `/curriculums` at 390, so AX-001 shows in the emulated installed mode too.
- The earlier agents' web findings, which still apply and aren't repeated here.

`XP/sheet-*.jpg` shows the same page across platforms.

### 2.2 Status of the earlier defects on native

| Defect | Earlier platforms | Native result | Evidence |
|---|---|---|---|
| **RT-001** Library crash on phones | web phone | **Confirmed on iOS and Android.** Same `Cannot read property 'id' of undefined` at `learn/library/index.tsx:159`. On native, the screen boundary shows "This page couldn't load" with the raw JS message. Also confirmed in the emulated installed app at 390; desktop works | `XP/sheet-library-rt001.jpg`, `XP/ios/learn_library-student-ios.jpg`, `XP/android/learn_library-student.jpg` |
| **RT-005 / FP-003** wrong-portal flash | web | **Confirmed on Android.** On a cold start into `/teach/grading` as TEACHER, frame 12.27 s shows "This page isn't part of your account" over the **learner** tab bar (Home/Classes/Assignments/More). The Marking page follows at 12.80 s. iOS not checked (no staff sign-in on iOS) | `XP/sheet-android-teacher-coldstart.jpg`, `XP/android/flash/` |
| **LC-006** hard-coded bell dot | web | **Confirmed on iOS and Android.** The student has `unread: 15` (`/inbox/summary/`), but the learner bell is a fixed red dot. Its accessible name on Android is just "Notifications" (`learn_live-student.xml`, `network-student.xml`). The parent home's bell does compute its count | `XP/ios/learn_live-student-ios.jpg`, the XML dumps |
| **PC-004** hard-coded "Messages 3" | web phone | **Confirmed on Android.** The parent's `/network` tab bar reads Home / Academics / Messages **3** / Calendar / More. iOS not checked | `XP/sheet-parent.jpg` |
| **AX-001** `/curriculums` collapse | web phone | **Not present in the native apps** (iOS and Android lay the hero out correctly: no server render). **Confirmed in real iOS Safari** (one letter per line after a fresh load), in Playwright at 390, and in the emulated installed mode | `XP/sheet-curriculums-ax001.jpg` |
| **FP-002** first-visit blank | web | **Not reproduced on native**, at coarse resolution. In about 25 tab and row navigations on iOS and Android, no blank page area was seen in screenshots taken 1–7 s after the action. Not frame-accurate; native ships one bundle with no lazy chunks, as Agent 8 predicted | — |
| **AX-002** selected/checked state | web | **Correct on Android.** Assignment filter chips, Live segmented tabs, School Network tabs and the bottom tab bar all expose `selected="true"` on the chosen item (`learn_assignments-student.xml`, `learn_live-student.xml`, `network-student.xml`). iOS not checked (no inspector) | XML dumps |
| **RT-012** tab bar changes per page | web phone | **Confirmed on Android.** School: Dashboard/Set-up/Fees/Lessons on Home; Home/Students/Finance/Reports on Fees; Dashboard/Students/Academics/Reports on Network. Teacher: Home/Lessons/Messages/Marking, versus Home/Classes/Students/Assignments on `/network/teaching` | `XP/sheet-school.jpg`, `XP/sheet-teacher.jpg` |
| **AX-010** post actions cut off on phone | web phone | Android at 411 dp shows "Like, Comment, Share, Save" in full. iOS not seen (the post's action row was below the fold in my capture) | `XP/android/network-student.jpg` |
| **AX-011** toast announcements | web | not tested (no toast without a write) | — |
| **AX-008** RefScale on native | web | not tested (none of the real-build pages I opened use RefScale) | — |
| **RT-004** `/network/school` for a learner | web | **Same on iOS** as on web: the page opens and shows the red text "School Network's school space is for school leaders." | `XP/ios/network_school-student-ios.jpg` |
| **"37.57/100" vs "37.5/100"** (lead's note) | — | **Not a platform difference.** These are two different assignments: grade 5 "Algebra Worksheet" is stored as `37.57` (graded 09:19 today), and grade 3 "Quadratic Equations" is `37.50`. Web, installed web app, iOS and Android all show 37.57/100 for the Algebra Worksheet and 37.5/100 for Quadratic Equations. Formatting is `trimDecimal` in `lib/learning/work.ts:19`, the same on every platform | `/api/v1/grading/records/` as STUDENT; `XP/web/web-NONE_STUDENT.json` `scores`; `XP/ios/learn_assignments-student-ios.jpg` |

### 2.3 Other platform comparisons

| Aspect | iOS app | Android app | Installed web app | Web browser |
|---|---|---|---|---|
| Fonts | Inter (the splash waits for fonts, `_layout.tsx:36`) | Inter | Inter 400/500/600/700 loaded (`document.fonts`) | same |
| Dark mode | stays light (`app.json` `userInterfaceStyle: "light"`); legible | stays light; legible | stays light | stays light (`prefers-color-scheme: dark` emulated) |
| Status bar | dark icons everywhere except Messages; **dark on the navy learner hero** (XP-001) | same | iOS default (dark on white); the hero shows under it | n/a |
| Back navigation | edge swipe-back works (feedback → Assignments) | system Back walks history, closes the More drawer, exits at the root | no browser chrome; in-page links only (iOS swipe not tested) | browser Back |
| Text scaling | iOS AX-XXL breaks layouts (XP-003) | font scale 2.0 breaks layouts (XP-003) | follows browser zoom (Agent 9) | same |
| Keyboard | Messages search stays visible; the keyboard covers the tab bar (expected) | sign-in: the Sign in button stays above the keyboard | iOS form accessory bar sits over the Sign in button until scrolled (P3, Safari behaviour) | — |
| Cold start to first screen (dev) | 11–13 s in Expo Go; **deep link lost** (XP-004) | about 15 s incl. bundle download; `am start -W` TotalTime 2215 ms; deep link kept | iOS: 25–31 s of white on first launch, ≤6 s on relaunch; **signed out on every relaunch** (XP-005) | iOS Safari `/curriculums`: 10–18 s of white (FP-001) |

---

## 3. Native-only and cross-platform defects

### XP-001 · P2 · Native phone pages draw under the status bar and Dynamic Island; the feedback page's only back link is hidden

- **Portal / route:** Learner.
  - `/` (home hero).
  - `/learn/assignments/[id]` and `/learn/assignments/[id]/feedback`: the breadcrumb "← Assignments › … › Feedback".
  - Likely more; see the root cause.
- **Components:**
  - `components/shell/AppShell.tsx` applies no top inset; each page must.
  - `features/learner/home/LiveHome.tsx:104` and `features/learner/work/LiveWork.tsx:38-39` use a plain `<ScrollView>` with no inset.
  - The status bar is set to `style="dark"` at `app/_layout.tsx:45` and `AppShell.tsx:130`.
  - The correct pattern exists in `components/ui/screen.tsx:56-60` (`SafeAreaView edges={['top',…]}`), which is why `/learn/assignments` is fine.
- **Platforms:**
  - Seen on the iOS app, the Android app, and the real iOS installed web app (home).
  - Not seen on the web browser or the emulated installed mode (no status bar there).
- **Description:**
  - On iOS, the hero's "SUNDAY 8 NOVEMBER" line sits under the clock and Dynamic Island. The dark status-bar icons are drawn on the navy hero.
  - On Android, the hero starts under the 0–142 px status bar.
  - On the assignment detail and feedback pages, the breadcrumb (y 42–85 px on Android, inside the status bar) is covered on both platforms. It is the page's **only** in-page way back, so users must know iOS swipe-back or Android Back.
  - In the iOS installed web app, the home's date line also runs under the status bar.
- **Steps:**
  1. Open the iOS app as STUDENT, Home tab.
  2. Assignments → a marked assignment (feedback page).
  3. Repeat on Android.
- **Expected:** Content starts below the status bar and island, and the status-bar icons contrast with what is under them.
- **Actual:** See `XP/sheet-safe-areas.jpg`, `XP/ios/home-student-ios.jpg`, `XP/ios/learn_assignments_2_feedback-student-ios.jpg`, `XP/android/learn_assignments_2_feedback-student.jpg`, `XP/ios/pwa-after-signin.jpg`.
- **Root cause:** Verified for the two components above.
  - Probable for others. A static scan (files that render a `ScrollView`/`PageScroll` with no `SafeAreaView`, `useSafeAreaInsets`, `Screen` or portal-frame import) lists 16 route files, mostly `app/(app)/teach/*`, and 4 `Live*` components.
  - It has false positives: `/teach/grading` and `/learn/live` render correctly on Android, inside their portal or learner frame. Each listed route needs checking on a device.
- **Impact:**
  - The first screen every learner sees looks broken on the main platform.
  - The date can't be read.
  - On the feedback page there is no visible way back.
- **Recommended fix (all four platforms):**
  - Make the phone frame own the top inset. In `AppShell`, wrap the page area in `SafeAreaView edges={['top']}` from `react-native-safe-area-context`. Let a page that deliberately draws under the status bar (navy heroes) opt out and pad its own content with `useSafeAreaInsets().top`.
  - Set the status-bar style from the page header colour: `light` over navy, `dark` over white.
  - The same code reads the native insets on iOS and Android. On the web, `react-native-safe-area-context` reads CSS `env(safe-area-inset-*)`, which only has values once `<meta name="viewport" … viewport-fit=cover>` is set (XP-006). The browser tab then gets 0 (no change), and the iOS installed web app gets the real insets.
- **Acceptance test:**
  - On the iOS simulator (notch/island) and the Android emulator, every phone route in the real menus has its first text below the status-bar inset. A Detox or Maestro check can compare the top element's y with `initialWindowMetrics.insets.top`.
  - The breadcrumb is tappable.
  - In the iOS home-screen web app, the home date line is visible.

### XP-002 · P2 · iOS: the learner's More drawer puts its logo and Close button under the clock and Dynamic Island

- **Portal / route:** Learner, phone. The More tab opens `NavDrawer`.
- **Component:** `components/shell/LearnerChrome.tsx:352-366`: `<Modal>` containing `<SafeAreaView edges={['top','bottom','left']}>`.
- **Platforms:**
  - Seen on the iOS app.
  - Android is fine: the header starts at y 179 px, below the 142 px status bar.
  - Web: no status bar.
  - Installed web app: nc.
- **Description:**
  - On iOS, the drawer's "Maple Online School" logo overlaps the clock.
  - The Close (X) button sits at about 207–229 pt across, exactly where the Dynamic Island is (about 154–248 pt), and is not visible.
  - The drawer can still be closed by tapping the dimmed area.
- **Steps:** iOS app, STUDENT → tap More.
- **Expected:** The drawer header is below the status bar and the Close button is visible.
- **Actual:** `XP/ios/more-drawer-student-ios.jpg` (iOS), `XP/android/more-drawer-student.jpg` (Android).
- **Root cause (verified by code and behaviour):** On iOS, `SafeAreaView` inside a React Native `Modal` gets zero insets (a new native window outside the provider). The codebase already knows this: `app/(app)/learn/paper.tsx:60` reads the insets "outside the modal: inside it the safe-area provider reports zero on iOS". `NavDrawer` does not.
- **Impact:** The main phone menu looks broken on iOS, and its close control is hidden.
- **Recommended fix (all four platforms):**
  - Read `useSafeAreaInsets()` in `NavDrawer` before the `Modal`, and pass `paddingTop: insets.top` / `paddingBottom: insets.bottom` into the drawer, as `paper.tsx` does.
  - Or wrap the Modal content in its own `SafeAreaProvider` with `initialMetrics={initialWindowMetrics}`.
  - Apply the same treatment to every `Modal` sheet: `ContextSwitcher.tsx:151`, `components/ui/Sheet.tsx`, the reader and the paper walkthrough.
  - Android and web read the same values. On web they are 0 in a tab and the real insets once `viewport-fit=cover` is set.
- **Acceptance test:** On the iOS simulator with a Dynamic Island, the drawer's logo and Close button are fully below `insets.top`, and Close dismisses the drawer. The same holds on Android and at 390 px web.

### XP-003 · P2 · Large text breaks the learner home, Live Classes and the tab bar on iOS and Android

- **Portal / route:**
  - Learner `/` and `/learn/live`, checked.
  - Assignments and School Network wrap acceptably.
  - Likely any dense row of chips, tabs or badges.
- **Component:**
  - There is no font-scaling policy anywhere in `src`: 0 uses of `allowFontScaling` or `maxFontSizeMultiplier`, and no `fontScale` handling.
  - The shared text shim `src/lib/fonts/react-native.js` is where one could live.
- **Platforms:**
  - Seen on the iOS app (content size `accessibility-extra-extra-large`) and the Android app (font scale 2.0; 1.3 is acceptable).
  - Web: browser zoom is covered by Agent 9 (AX-018 text spacing).
  - Installed web app: nc.
- **Description:**
  - **iOS, largest accessibility size:**
    - The greeting breaks mid-word ("Good / mornin / g, / Daniel").
    - The trial strip collapses to "F / r." beside a giant "Choose a plan".
    - Tab labels render at different sizes ("Home" and "More" large, "Classes" and "Assignments" small).
    - The Live Classes segmented control overlaps itself ("My S Scho Boot Tutor").
    - The weekday strip is cut off.
  - **Android 2.0:**
    - Live tabs are truncated ("My Sch", "Bootca").
    - Weekday letters are clipped.
    - Times wrap to "5: / 28 / A / M".
    - Subject names are cut ("Mathematics - F…").
- **Steps:**
  - iOS: `xcrun simctl ui booted content_size accessibility-extra-extra-large`, open Home, then `/learn/live`.
  - Android: `adb shell settings put system font_scale 2.0`, open `/learn/live`.
- **Expected:** Text grows, and layouts wrap or scroll without cutting words or overlapping.
- **Actual:** `XP/sheet-ios-text-and-dark.jpg`, `XP/sheet-android-font-scale.jpg`.
- **Root cause (verified):**
  - No text-scaling design: fixed-width segmented tabs and day columns, single-line time columns.
  - The trial strip is a row whose text has no `flexShrink`/`minWidth: 0` against a fixed button.
- **Impact:** Low-vision learners and parents, a large group on cheaper Android phones that often ship with larger default fonts, get broken core pages. This is a WCAG 1.4.4 resize-text failure on native.
- **Recommended fix (all four platforms):**
  - Keep scaling on (don't disable it).
  - Cap only dense chrome with `maxFontSizeMultiplier` (about 1.5) in the shared `Text` shim for tab-bar labels, badges and segmented tabs.
  - Make the segmented tabs a horizontally scrollable row when `useWindowDimensions().fontScale > 1.3`.
  - Let time and day columns grow to their content.
  - Give the trial strip `flexWrap: 'wrap'`.
  - The same styles apply on the web, where `fontScale` is 1. Check web at 200% browser zoom, which Agent 9 already does.
- **Acceptance test:** On iOS AX-XXL and Android 2.0, Home, Live Classes, Assignments, School Network and the tab bar show no word broken mid-word, no overlapping text and no label cut without an ellipsis, and every control stays reachable.

### XP-004 · P2 · iOS: opening the app from a link lands on Home instead of the linked page

- **Portal / route:** Any. Seen with `/learn/assignments` and `/learn/live` as STUDENT.
- **Component:** Root start-up, probable:
  - `app/_layout.tsx:37` returns `null` until fonts load on native.
  - `RootNavigator` returns `null` while the session is `restoring` (`_layout.tsx:84-86`).
  - So the navigator mounts only after the initial URL has been delivered.
- **Platforms:**
  - Seen on the iOS app, twice, on cold start.
  - Android kept the path both times (`/network`, `/teach/grading` on cold start).
  - Web: direct URLs work.
  - Installed web app: start URL `/` only.
- **Description:** With the app closed, `xcrun simctl openurl booted exp://localhost:8090/--/learn/live` opens the app on the learner Home, not Live Classes. With the app already open (warm), the same link works.
- **Steps:**
  1. `xcrun simctl terminate booted host.exp.Exponent`
  2. `xcrun simctl openurl booted "exp://localhost:8090/--/learn/live"`
  3. Wait 20 s.
- **Expected:** Live Classes.
- **Actual:** Home (`XP/ios/cold-deeplink-learn_live-ios.jpg`, `XP/ios/cold-start-film-ios.jpg`).
- **Root cause:** Unknown. It may partly be Expo Go's handling of `exp://` on iOS, so **confirm in a development build** with `maple://learn/live` before fixing.
- **Impact:** Notification taps, emailed links ("your work was marked") and future universal links would open Home on iPhones, the opposite of what was tapped.
- **Recommended fix (all four platforms):**
  - Don't unmount the navigator while starting. Keep the splash screen up with `SplashScreen.preventAutoHideAsync()` (already called) and render the `Stack` with a neutral state instead of returning `null`.
  - Or capture `Linking.getInitialURL()` and replay it after the session restores. Expo Router's `+native-intent.ts` `redirectSystemPath` is the supported hook.
  - Web is unaffected: the URL is the state.
- **Acceptance test:** In an iOS and an Android development build, with the app closed, `npx uri-scheme open maple://learn/live --ios` (and `--android`) opens Live Classes for a signed-in learner, and the sign-in page and then Live Classes for a signed-out one.

### XP-005 · P2 · The installed web app signs the user out every time it is closed (native apps stay signed in)

- **Portal / route:** All, in the installed web app.
- **Component:** `src/lib/auth/token-store.web.ts:5-24`: the refresh token is kept in `sessionStorage` ("gone when the tab closes"). Native uses `expo-secure-store` (`token-store.ts`) and survives restarts.
- **Platforms:**
  - Seen in the real iOS installed web app.
  - The same code runs in every installed web app and browser tab.
  - Native is not affected.
- **Description:** I signed in as STUDENT inside the home-screen Maple web app (`XP/ios/pwa-after-signin.jpg`), closed it (`simctl terminate com.apple.webapp`) and reopened it from the home screen. It showed the sign-in chooser again (`XP/ios/pwa-relaunch-*.jpg`). An app a learner "installs" asks for the password on every launch. On iOS the installed app's storage is also separate from Safari's.
- **Expected:** Like the iOS and Android apps, the installed app reopens signed in until the person signs out or the session expires.
- **Actual:** Signed out on every launch.
- **Root cause (verified):** A deliberate web security choice (no secure keystore in the browser), applied to the installed app too. It combines with SP-011 (no "remember me").
- **Impact:**
  - The installed web app, which is the app on any phone without a store install, is impractical for daily use.
  - It pushes users to save passwords in the browser, or to give up.
- **Recommended fix (all four platforms):**
  - Move the web refresh token into an **HttpOnly, Secure, SameSite=Strict cookie** set by the API, with rotation. It persists in tabs and installed apps, and stays out of JavaScript, so it is safer than any Web Storage.
  - Keep "this device only for this session" as an opt-out on shared computers.
  - Native keeps SecureStore; the API accepts either the cookie or a bearer refresh token.
- **Acceptance test:** In the iOS home-screen web app and a Chrome-installed app, sign in, close and reopen: still signed in. Sign out: the cookie is cleared and reopening shows sign-in.

### XP-006 · P3 · Web-app install metadata is incomplete: no install tags in the server HTML, no `viewport-fit=cover`, no touch or maskable icon, no offline start

- **Component:**
  - `app/+html.tsx:17`: viewport without `viewport-fit=cover`; no `apple-touch-icon`, `theme-color` or `manifest` link in the server HTML.
  - `app/_layout.tsx:47-50`: `<link rel="manifest">` and `theme-color` are added by `expo-router/head` only after hydration.
  - `public/manifest.json`: one icon, `purpose: "any"`, no `maskable`, no `id`.
  - No service worker (`navigator.serviceWorker.getRegistrations()` returns 0).
- **Platforms:**
  - Seen on the iOS installed web app and in Chrome desktop (CDP).
  - Android installed: not tested (Chrome first-run terms).
- **Description and evidence:**
  - Chrome 157 reports **no installability errors** in a normal profile (`Page.getInstallabilityErrors` = `[]`; incognito gives `in-incognito`, as expected). The manifest parses with no errors, `display: standalone`, `start_url: /`, `theme_color #2D4A6E`.
  - The manifest link is missing from the HTML the server sends (`curl` of `/`, `/sign-in`, `/curriculums`), so it exists only after the JavaScript runs. That is up to 10–30 s on a phone (FP-001), and longer for crawlers or link previews.
  - iOS Safari's share sheet shows the **hero photo** as the page icon. The "Add to Home Screen" dialog shows a generated "M" monogram (`XP/ios/pwa-add-to-home.jpg`). The final home-screen icon did resolve to the Maple logo from the manifest (`XP/ios/pwa-homescreen-icon.jpg`).
  - Without `viewport-fit=cover`, CSS safe-area insets are 0, so the iOS installed app can't keep content clear of the status bar (XP-001). The tab bar's labels sit about 25 pt lower than in the native app, against the home-indicator strip.
  - First launch of the iOS installed app: **25–31 s of white** before the sign-in page (`XP/sheet-ios-installed-web-app.jpg`). Relaunch: about 6 s. There is no offline fallback: without a network the installed app has nothing to show (not tested offline).
- **Impact:** The installed experience on phones looks unfinished. Without a maskable icon, Android launchers will put the logo in a white circle (not seen on a device).
- **Recommended fix:**
  - In `+html.tsx` (server HTML) add `<link rel="manifest">`, `<meta name="theme-color">`, `<link rel="apple-touch-icon" href="/apple-touch-icon.png">` (180×180) and `viewport-fit=cover`.
  - Add a 512×512 `maskable` icon and an `id` to the manifest.
  - Add a minimal service worker that caches the app shell and an offline page.
  - Native is unaffected: these are web-only tags. With `viewport-fit=cover`, the XP-001 inset fix covers the installed app too.
- **Acceptance test:**
  - `curl /` contains the manifest, theme-color and apple-touch-icon tags.
  - Lighthouse's PWA "installable" checks pass.
  - In the iOS home-screen app, the status bar and home indicator don't overlap content.
  - With the network off, the installed app shows an offline page.

### XP-007 · P3 · Sign-in offers platform-wrong options: "Continue with Apple" on Android, "Face ID, Touch ID, Windows Hello" everywhere

- **Component:** `features/auth/SignInCard.tsx:35-36`.
- **Platforms:**
  - Seen on Android and the iOS installed web app.
  - The same list renders on every platform.
- **Description:** Android users are offered Apple sign-in and a passkey described with Apple and Windows biometrics. SP-011 already notes these ways don't exist yet. This adds that, even once they exist, the copy should match the device.
- **Fix:**
  - Choose the list by `Platform.OS`, and on the web by user agent: Apple on iOS and web, Google on Android and web.
  - Describe passkeys generically ("your fingerprint, face or screen lock").
  - Or hide the unbuilt options (SP-011).
- **Acceptance test:** Android shows no Apple option, and passkey copy names no other platform's biometrics.

### XP-008 · P3 · Android: sheets don't dim the status bar

- **Component:** `components/shell/ContextSwitcher.tsx:151` (and other `Modal` sheets): `Modal` without `statusBarTranslucent`. Only `ShortsViewer.tsx:230` sets it.
- **Platforms:**
  - Seen on Android (the "Switch Your Role & School" sheet: the dimmed backdrop stops below a bright white status bar, `XP/android/mode-switcher-parent.jpg`).
  - iOS: Modal covers the status bar.
  - Web: n/a.
- **Fix:** Add `statusBarTranslucent` (and `navigationBarTranslucent` on Android 15+) to the shared `Sheet` and modal wrappers, and pad with `useSafeAreaInsets()` read outside the Modal (see XP-002). This has no effect on iOS or web.
- **Acceptance test:** On Android, any open sheet dims the whole screen, including the status bar.

### XP-009 · P3 · Native touch targets are below the iOS (44 pt) and Android (48 dp) minimums

- **Component:** Shared controls.
  - The learner and portal bell is 22×22 dp plus `hitSlop={8}`, about 38 dp (`LearnerChrome.tsx:103-110`, `PortalFrame.tsx:42`).
  - The public header Menu, language and Sign-in icons are 21–22 dp plus 6–8 (`features/public/PhoneBar.tsx:34-44`, `HomeNav.tsx:139`).
  - The sheet Close is 22×27 dp plus 10.
  - Filter chips and segmented tabs are 34–36 dp tall.
  - "Choose a plan" is 26 dp tall.
  - "View all →" is 18 dp tall plus 6.
- **Platforms:**
  - Measured on Android from the `uiautomator` bounds in `XP/android/*.xml` (e.g. `learn_live-student.xml`: 26 targets, 15 under 48 dp, 3 under 24 dp before `hitSlop`).
  - iOS uses the same styles.
  - Web: Agent 9 found only 3 targets under 24 px, thanks to a web-only `::after` hit-area rule in `global.css`, which native lacks.
- **Description:** All pass WCAG 2.5.8's 24 px minimum once `hitSlop` is counted. Many fall short of the platform guidelines that native users expect. The bell, Close and chips are the ones most used on a phone.
- **Fix:**
  - Give the shared `Tap`/`IconButton` a minimum hit area: compute `hitSlop` so `size + 2×slop ≥ 48`, or set `minHeight/minWidth: 44` with centred content.
  - Raise chips to 44 pt tall on phones.
  - On the web, the existing `::after` rule keeps working, and the `minHeight` helps too.
- **Acceptance test:** In the Android UI dump, no clickable node plus its hit slop is under 48×48 dp on the learner and parent pages. The iOS accessibility inspector shows 44×44 pt.

---

## 4. Installability verdict for the web app

- **Desktop Chrome: installable.**
  - Chrome 157 reports no installability errors in a normal profile, and the manifest is valid (`standalone`, `/`, `#2D4A6E`, a 1024 px "any" icon).
  - Installed on a computer, the learner gets the left sidebar instead of the top bar, as `navMode` intends (`XP/web/home-student-pwa-1440.jpg`). Every other page is pixel-identical to the browser tab.
- **iOS (Safari, Add to Home Screen): installs and opens as a web app**, but in its current state it is **not fit to ship as "the app"**:
  - It signs out on every launch (XP-005).
  - The first launch is 25–31 s of white.
  - Content runs under the status bar, and the tab bar sits on the home-indicator strip (XP-001, XP-006).
  - The public Curriculums page collapses (AX-001).
  - The Library crashes on phones (RT-001).
- **Android Chrome: not tested** on a device (the emulator's Chrome needs its terms accepted first; I didn't, without permission). Expected to be installable (same manifest), with a non-maskable icon.
- **Gaps on every installed platform:**
  - The install tags aren't in the server HTML.
  - No `apple-touch-icon`, no maskable icon, no service worker or offline page (XP-006).
- **Verdict:** **Installable but not yet a viable installed app.** Fix XP-005 and the safe areas (XP-001 with `viewport-fit=cover`) before promoting "Add to Home Screen" to families.

---

## 5. Unconfirmed observations

- **U-1. The iOS page area stopped responding to touch once.**
  - After a run of warm deep links (Library crash, then dismissed dev overlay, then `/learn/live`, `/network`, `/network/learning`, `/learn/schools`, then the drawer), the iOS page area ignored taps and scrolls while the tab bar still worked.
  - It cleared after relaunching Expo Go.
  - It didn't recur when I replayed the Library-crash path, the drawer open/close or the warm deep-link sequence separately.
  - It may be an Expo Go or dev-overlay artefact. Watch for it in a development build.
- **U-2. A root deep link is ignored on both native apps.** `exp://…/--/` did not navigate to Home from another page on iOS or Android (warm). This may be how Expo Go treats an empty path; check `maple:///` in a development build.
- **U-3. Forms with fields near the bottom may be covered by the keyboard on iOS.** Only `sign-in`, `sign-up` and `features/auth/AuthPage.tsx` use `KeyboardAvoidingView` (3 of 91 files with a `TextInput`). No scroll view sets `automaticallyAdjustKeyboardInsets`. I only tested a top search field and the sign-in form, both fine. Candidates: the message composer, grading feedback, fee payment forms.
- **U-4. A second Library crash site.** On the stale Android bundle, the Library's LogBox pointed at `features/learner/library/ShelfParts.tsx:201-213` (`Shelf` / `MySubjects`), not `index.tsx:159`. Not reproduced on the current bundle, where `index.tsx:159` crashes first. After RT-001 is fixed, re-test the Library on phones in case the shelves have the same unguarded `.id` read.
- **U-5. School Network "Follow" state differed.** Kampala Hill School showed "Following" on Android (≈12:06) and "+ Follow" on web 390 (≈11:35) for INSTITUTION. I made no writes. Another session may have followed it in between, or the button may be local state only. Not investigated.
- **U-6. Home and Fees disagree slightly.** The school home shows "Fees collected UGX 3.07M / Outstanding UGX 5.94M", and Fees & Finance shows "UGX 3.06M / 5.95M", identically on Android and web. This is a cross-page logic question for the logic or school agents (compare SC-003), not a platform one.
- **U-7. Android installed web app.** Not tested (Chrome first-run terms). Back-button behaviour, icon masking and safe areas there are unknown.
- **U-8. Native timings are dev-mode.** Expo Go loads an unminified bundle from Metro. The 11–15 s cold starts say nothing about a release build. Measure again with `eas build --profile preview`.
