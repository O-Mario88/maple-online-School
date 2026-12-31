# Setting the audit up again

Everything runs on this computer, on a throwaway database. The seeder refuses any database whose name does not end in `_design`, any that is not on this machine, and `APP_ENV=production`. Never point these steps at `maple_design` or at a school's records.

1. Export the sample data: `cd mobile && npm run design:export`.
2. Seed a new database: `cd api && go run ./cmd/seed-design -db postgres://localhost/<name>_design -accounts <private file>`. Run it twice on two names to see that people and counts repeat.
3. Settings for the server: a private copy of `.local/api.env` with that database, its own port, `CORS_ORIGINS` for the web build, sandbox payment keys, captured email and SMS, and `AI_MARKING=stand-in`. No sample-page setting (`DESIGN_PAGES`).
4. Web build with no sample flags: `EXPO_PUBLIC_API_URL=<server> npx expo export -p web`, then `npx expo serve`. Start that server with the same `EXPO_PUBLIC_API_URL` (fault A109).
5. Python analytics: `cd analytics && INTELLIGENCE_HOST=127.0.0.1 python3 -m maple_intelligence.server`.
6. The school and its people are made through Maple's own pages: sign up the head, build the school, import `teachers.csv`, `students.csv` and `parents.csv`, then activate each person from the captured messages. Where Maple has no page, the step is in `known-answers.md` with the operation used.
7. `01-subject-class.sql` gives the class its subject and teacher, because no page does. `02-time-forward.sql` moves one date. Both may be run twice.

## Running the checks again

| What | Command |
| --- | --- |
| Every link and button | `ACC=… PW=mobile/node_modules/playwright PAGES=… node tools/sweep.mjs <person> <desktop or phone> <server port> <file>` |
| A second look at presses that did nothing | `node tools/second-look.mjs <person> <desktop or phone> <file>` |
| Who may do what | `node tools/permissions.mjs`, then `node tools/permissions-bodies.mjs` and `node tools/permissions-new.mjs` |
| Many people at once | `node tools/together.mjs`, `node tools/together-few.mjs` |
| Accessibility and widths | `node tools/looks.mjs <part>of<parts>` |
| Beside the approved designs | `PARITY_MEASURE_ONLY=1 PARITY_WIDTHS=1440x900,1024x768,390x844 npx playwright test e2e/design-parity.spec.ts`, then `node tools/parity-rows.mjs` |
| The report's tables | `node tools/defects-json.mjs`, `report.mjs`, `defects-report.mjs <database>`, `closing.mjs` |

Presses write records, so the sweep runs on copies of the database (`createdb -T`), one for each part, dropped after it.

## Clearing up

Drop the databases made for the audit by name and delete the private folder with the sign-ins and pictures. Nothing outside them was changed.
