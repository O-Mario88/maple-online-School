# Approval 10: Cross-platform: iOS, Android, installed web app, browser (Agent 10, report `08-cross-platform.md`)

**Verdict: approved; it also corrected a hint of mine.** Checked by the lead on 2026-11-08 before the
next agent started. Nothing was fixed. The lead set up the devices beforehand (Metro `metro-native-real`
on 8090; iOS signed in as STUDENT by pasting from the simulator clipboard, "Save Password?" declined,
clipboard cleared; Android already signed in from an earlier session).

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| "37.57 vs 37.5" is not a defect (two assignments) | `GET /api/v1/grading/records/` as STUDENT | **Agent is right; my hint was wrong**: Algebra Worksheet 37.57/100 and Quadratic Equations 37.50/100 are different records |
| RT-001 Library crash also on iOS | Opened `exp://localhost:8090/--/learn/library` on the simulator | **Confirmed**: "Render Error: Cannot read property 'id' of undefined" at `learn/library/index.tsx:159` (`hub.continue[0]`). The dev build shows the red error screen; a release build would show the error boundary |
| XP-001 content under the status bar / Dynamic Island | My own iOS screenshot of the learner home when I signed in | **Confirmed**: "SUNDAY 8 NOVEMB…" is clipped by the Dynamic Island; the clock sits on the navy hero |
| XP-005 the installed web app signs out when closed | Read `mobile/src/lib/auth/token-store.web.ts` | **Confirmed**: the refresh token is in `sessionStorage` |
| Devices left as stated | iOS screenshots (signed in as Daniel); `adb shell settings get system font_scale` | **Confirmed**: iOS signed in as STUDENT; Android font scale 1.0 |
| Report format | Structure | Meets the brief: page × platform matrix, parity table, native status of earlier defects, XP-001 to XP-009 with fixes that work on all four platforms, an installability verdict |

## Notes for the Principal Audit Agent

- iOS was checked for the learner only (by design: one signed-in role); Android for all roles.
- Native timings come from Expo Go development bundles, not a release build. They show relative
  behaviour only, not production speed.
- Android Chrome install was not tested, because Chrome's first-run screen asks for Google's terms to be
  accepted, and the agent rightly didn't accept them without permission.
