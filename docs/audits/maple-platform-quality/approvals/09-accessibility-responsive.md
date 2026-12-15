# Approval 9: Accessibility and responsive layout (Agent 9, report `07-accessibility-responsive.md`)

**Verdict: approved.** Checked by the lead on 2026-11-08 before the next agent started. Nothing was
fixed. axe-core 4.10.3 was installed in the scratch folder only, with Edwin's permission; the repository
and `package.json` are unchanged.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| AX-001 `/curriculums` collapses to one letter per line on phones | Fresh load at 375×812 (`isMobile`) in my own run; screenshot `$K/verify9/curriculums-375.jpg` | **Confirmed**: the hero heading "Lessons mapped…" renders one letter per line down the screen. P1 is right for a public page every phone visitor sees |
| AX-002 tab and selection state not exposed on the web | `/network/teaching` as TEACHER: counted `[role=tab]` and `[role=tab][aria-selected]` | **Confirmed**: 5 tabs, 0 expose selected |
| AX-003 every page has the same title | `document.title` on `/network/teaching` | **Confirmed**: "Maple Online School" |
| AX-004 no landmarks | Counted `main, [role=main]` and `nav, [role=navigation]` on the same page | **Confirmed**: 0 and 0 |
| Shared-component root causes | Read the report's root-cause sections against the components named (`components/ui/*`, `constants/maple.ts`, the scaled reference layouts) | Plausible and specific (file and line given); AX-002's claim that React Native Web 0.21 ignores `accessibilityState` is consistent with the 0-of-5 result above |
| Report format | Structure | Meets the brief: coverage (85 page/role pairs × 2 widths for axe, 7 widths for layout, 7,288 Tab stops), axe by rule, responsive matrix, WCAG criteria table (19 fail / 13 pass / 23 not tested), 23 defects with [SHARED] markers and native applicability |

## Notes for the Principal Audit Agent

- A real screen reader (VoiceOver, TalkBack, NVDA) was not used; screen-reader findings come from the
  accessibility tree. VoiceOver on the iOS simulator and TalkBack on the Android emulator belong in
  Agent 10's platform pass where practical.
- AX-001 was visible in Agent 1's crawl screenshots but not reported; a reminder that screenshots were
  captured faster than they were reviewed. Agent 11 (visual design) must review screenshots, not only
  generate them.
