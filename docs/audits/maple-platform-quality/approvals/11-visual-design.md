# Approval 11: Visual design and enterprise presentation (Agent 11, report `05-visual-design.md`)

**Verdict: approved, with one added observation and one coverage note.** Checked by the lead on
2026-11-08 after the agent's background measuring script finished, and before the next agent started.
Nothing was fixed.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| Averages: 58.9 desktop, 56.6 phone; portals as reported | Recomputed from the per-route scorecard (section 3) with my own script | **Exact match**: overall 58.9 / 56.6; Learner 59.4/57.0, Teacher 60.7/59.1, Parent 61.2/60.4, School 58.2/55.5, Staff 53.8/48.5, Public 54.0/50.2. Every route total equals the mean of its five sub-scores (0 mismatches) |
| VD-002 the pricing page on phones: separate shell, old logo, tiny text, off-edge content | My own capture of `/plans` at 390×844 as STUDENT (`$K/verify11/plans-390.jpg`) | **Confirmed**: "Maple · Global Online School" logo (not the current one); the hero photo runs off the right edge; the logo subtitle and card descriptions are a few pixels high (the page is a scaled layout, so CSS font sizes of 11 px and up render far smaller) |
| VD-012 the internal design-system page is served to customers | Opened `/design-system` as STUDENT | **Confirmed**: "Maple Design System" opens for a learner |
| Report format | Structure | Meets the brief: coverage, a rubric stated before scoring, per-route scorecard with five sub-scores at both widths, portal assessments, pattern counts, content honesty, 10 weakest pages with redesign specs for all four platforms, 10 inconsistencies, 17 defects, "genuinely good" and unconfirmed sections |

## Added observation

**V11-001 · P3 · An empty white box under the pricing hero on phones.** `/plans` at 390 as STUDENT shows
a blank white rounded panel between the hero and "Continue in Learner Mode" (same screenshot). It
belongs with VD-002's redesign.

## Coverage note

The agent reports reviewing all 76 working routes at both widths. Its scorecard has **66 scored rows**
(some routes appear to be grouped, e.g. one row for `/plans` across learner, teacher and school). The
Principal Audit Agent should treat the scorecard's 66 rows as the scored coverage.

## Note for the Principal Audit Agent

Enterprise credibility is the lowest sub-score on every portal (about 50 / 47). That matches the
functional picture: most of the product is "Coming soon" (RT-002) and the public site makes claims
the data doesn't support (SP-006, VD-003).
