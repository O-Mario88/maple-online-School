# Approval 12: Design system and implementation architecture (Agent 12, report `09-design-system-architecture.md`)

**Verdict: approved, with one attribution note.** Checked by the lead on 2026-11-08 before the Principal
Audit Agent started. Nothing was fixed.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| `Pressable` 1,576 uses against `Tap` 30; shared `Tabs` imported by 2 files | My own `grep` over `mobile/src` | **Exact match**: 1,576 / 30 / 2 |
| The design-system guard freezes today's numbers | Read `mobile/src/lib/design-system/design-system.test.ts:182` | **Confirmed**: `CEILING = { fontSize: 4027, borderRadius: 2568, pressable: 1576, rgba: 1, refScale: 43 }`, equal to today's counts |
| App coverage is 94% only over loaded files; 16.8% over all source | Read both `coverage-summary.json` files in `evidence/design-system-architecture/` | **Confirmed**: 778 files at 94.04% statements / 83.27% branches; all 875 source files at 16.83% / 12.64% |
| No test renders a component | Searched for `@testing-library`, `react-test-renderer`, `render(<` and `.test.tsx` files | **Confirmed**: none; no testing library installed |
| API coverage 72.3% | `evidence/.../go-test-cover.txt` | **Confirmed** (all packages pass) |
| CI runs only for `main` | Read `.github/workflows/ci.yml` | **Confirmed**: `pull_request` and `push` on `main` only; `test:nav` runs the browser tests against the sample build |
| No repository changes by the agent | `git status --short` line count before and after | Unchanged (348 lines, the uncommitted work under audit) |
| Report format | Structure | Meets the brief: inventory, sample/real analysis, root-cause map RC-1 to RC-16 tied to earlier IDs, gates with coverage and a "would a test have caught it" table, debt metrics, docs accuracy, 23 defects, a target architecture for all four platforms |

## Attribution note for the Principal Audit Agent

RC-2 traces copied-but-dead controls (fake success toasts, hard-coded badges, invented figures) to
"exact replica of the sample is the acceptance bar". The instruction Edwin gave was "Same look, true
totals": the real data behind the look. Copying controls that don't work, and keeping sample
numbers, was the implementation agent's choice, not a requirement. Per the audit command ("do not
shift blame to vague requirements"), the self-critique must record RC-2 as an implementation failure.

## Notes

- The "design-only code" figure (70,532 lines, 53% of non-mock code reachable only from routes that
  show "Coming soon") comes from the agent's import-graph script (`evidence/.../design-only-code.txt`).
  I did not re-run it. The Principal may treat it as an estimate.
- `STATUS.md` describing the old Django system as "the single source of truth" is a documentation
  defect the final report should list among the quick fixes.
