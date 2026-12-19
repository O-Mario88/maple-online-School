# 07 · Scores and coverage (§19)

The full report, with the navigation proposal (Report 11) and the roadmap (Report 12), is the shared doc
"Maple navigation, functionality and end-to-end audit — December 2026":
https://claude.ai/artifact/Hd7xSX8AdGdqibxbi5xtF8

Each area is scored only on what was tested, and untested work never counts as a pass. With P0 and P1 findings open, no area can score 10.

| Area | Weight | Score /10 | Coverage |
|---|---|---|---|
| Navigation | 15% | 6.0 | 70% |
| Pages | 10% | 6.0 | 60% |
| Buttons and controls | 15% | 6.0 | 25% |
| Workflows | 20% | 5.0 | 30% |
| API | 10% | 7.0 | 50% |
| Database | 10% | 6.5 | 70% |
| Permissions | 10% | 6.5 | 60% |
| Responsive | 5% | 6.0 | 38% |
| Errors and accessibility | 5% | 4.5 | 30% |
| **Total** | 100% | **5.9** | **48%** |

## Not covered in this audit

- **Workflows:** 8.1, 8.2, 8.3, 8.5, 8.6 and 8.8, the later stages of 8.7, and most of 8.11.
- **Viewports:** the 360, 430, 1024, 1366 and 1920 widths. Native iOS and Android were not run either.
- **Controls:** a button-by-button pass on every page.
- **Test suites:**
  - 34 of the 48 real-build tests did not run.
  - The parity suite stopped at its failure cap.
