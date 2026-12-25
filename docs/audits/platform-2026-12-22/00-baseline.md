# Platform audit, 22 December 2026: baseline

Edwin asked for this audit on 21 December 2026 (22:38 UTC), after the School Connect work and the navigation audit's
fixes. It measures; it does not change product behaviour, approved designs, navigation, permissions or schema. Changes
made during it are limited to audit tests, audit scripts, these reports and the development seeder, each with a failing
test first.

## What was audited

| | |
| --- | --- |
| Commit | `4a147bbc` on `claude/project-thread-5cl7fv` (PR 65), clean working tree |
| Migrations | 315 files, the last `00357_index_school_learner_class_and_term_columns.sql` |
| Go | 1.27.3 |
| Node | 26.10.0; Expo 58.0.21, React Native 0.88.1, React 19.3.0 |
| Python | 3.15.1 |
| PostgreSQL | 16.15 (local) |
| Machine | macOS 27.3, Apple silicon |
| Time zone of record | Africa/Kampala (EAT, UTC+3) |

## Isolation

- Databases: fresh disposable copies made for the audit, `maple_5cl7fv_audit_design`, `maple_5cl7fv_audit2_design` and
  `maple_5cl7fv_audit3_design`, each built by `api/cmd/seed-design` from a new export of the design build's samples.
  The shared `maple_design` database and every other developer's database were not touched.
- Configuration: the seeder's sign-in list went to a scratch folder, not `.local/`.
- API: a local build of this commit on port 8199 against `maple_5cl7fv_audit_design`. Email is written to the API's
  log (no SMTP host), payments use the finance sandbox, and no message, charge or deployment leaves the machine.
- Builds: the design build (sample data) on 8195 and the real build on 8196, both Expo web development servers.
- Accounts: the seeder's synthetic design accounts only. No credential appears in these reports.

## Statuses used

PASS, FAIL, MISSING, BLOCKED, NOT RUN and N/A, as the instruction defines them. Execution coverage is
(PASS + FAIL) / applicable; verified coverage is PASS / applicable.
