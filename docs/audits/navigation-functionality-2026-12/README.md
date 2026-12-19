# Navigation, functionality and end-to-end audit (December 2026)

Edwin asked for this audit on 18 Dec 2026: a complete audit of every sidebar, page, control, API, database dependency and
cross-feature workflow, for every role and device. **It is audit-first: no application code is changed until Edwin has
reviewed the report and approved the remediation plan.**

The approved designs (`docs/design-registry.md` and the design components) are the reference. Where a design has not
been approved, the gap is recorded with a recommendation, never a replacement.

## What is audited

- **Branch:** `claude/project-thread-gxt5l5` (PR 64), which holds the latest navigation work for every role.
- **Live stack:**
  - Go API built from the branch, on a scratch database `maple_gxt5l5_audit_design` seeded by the branch's own
    seeder (`api/cmd/seed-design`) from a fresh design export.
  - The deployment web build (no sample data) pointed at that API.
  - `maple_design` and Edwin's running stack are not touched.
- **Accounts:** the seeder's design accounts (one shared generated password, kept in a scratchpad file outside the
  repository), plus scratch accounts created on the scratch database for roles the seed lacks. No credentials or tokens
  appear in this folder.
- **Providers:** sandbox only (`FINANCE_SANDBOX=true`, no SMTP host, so emails go to the API log).

## Files

| File | Contents |
|---|---|
| `01-inventory.md` | Every menu entry for every role from the registries, with the route file each resolves to |
| `02-baseline.md` | The existing automated checks and suites, and what they cover |
| `03-role-walk.md` | The live walk of every menu item per role and device (destination, API, active state, result) |
| `04-findings.md` | The findings register (ID, role, route, steps, expected, actual, evidence, cause, fix, severity) |
| `05-workflows.md` | End-to-end workflow results |
| `06-api-db-permissions.md` | API, database and role access matrix |
| `07-coverage.md` | Coverage register: what was tested, how, and what is blocked |
| `reports.md` | Reports 1–12 and the scores |

## Rules this audit follows

- Opening a page is not a pass. A control passes only when its API call, database change and resulting screen are
  observed.
- Untested, blocked and missing items are never counted as passing.
- Viewport emulation in a desktop browser is recorded as such. It is not counted as native iPhone or Android testing.
- Severity follows the brief: P0 critical, P1 high, P2 medium, P3 low.
