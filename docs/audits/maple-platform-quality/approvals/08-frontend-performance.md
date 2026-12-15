# Approval 8: Navigation stability and performance (Agent 8, report `06-frontend-performance.md`)

**Verdict: approved; it also corrected my approval 1 (addendum added there).** Checked by the lead on
2026-11-08 before the next agent started. Nothing was fixed.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| #418 is public-only; my "signed-in pages too" was a measuring artefact | Re-read my own `$K/verify1/out.json`, marking each role's first route | **Agent 8 is right**: all six signed-in #418s were on the first route after `/sign-in`; none on later routes |
| FP-001 signed-in pages are sent empty | `curl localhost:8098/learn/assignments`; `mobile/app.json` | **Confirmed**: `web.output: "server"`, root holds ~59 bytes, so the screen is white until scripts, fonts, token refresh and `/me` finish |
| FP-007 five Inter TTF fonts (~1.7 MB) preloaded on every page | Same HTML; sizes in the export | **Confirmed**: 5 `.ttf` preloads (Regular, Italic, Medium, SemiBold, Bold), 1,720,560 bytes |
| FP-002 first visits blank the page area, revisits don't | Viewed filmstrip `evidence/frontend-performance/nav-film/desktop-INSTITUTION-03.jpg`; my own Playwright timing as TEACHER (`$K/verify8/blank.mjs`) | **Confirmed independently**: after clicking Marking (first visit) the page's visible text fell to the shell's 199 characters from ~+100 ms to ~+330 ms, then content; Messages the same (~+100 to ~+300 ms); a second visit to Marking never dropped |
| Report format | Structure | Meets the brief: targets set before measuring, medians of 3, 108 cold loads, 188 navigation hops with filmstrips, hydration analysis with a dev build, bundle, long tasks, images, 12 defects with verified vs probable causes |

## Notes

- Agent 8 started temporary servers on 8086, 8093 and 8099 and reports them stopped; I saw nothing on
  those ports afterwards.
- The phone figures were measured through a local gzip proxy as well as raw `expo serve`; both are
  reported, which is the right way to separate "slow because uncompressed locally" from "slow by design".
- Native iOS/Android performance and the installed web app are Agent 10's.
