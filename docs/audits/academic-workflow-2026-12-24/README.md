# Academic workflow audit, 24 December 2026

Edwin's brief of 24 December 2026 asked for the academic workflow to be audited end to end (curriculum, lesson,
prior knowledge, activities, marking, recording, analytics, Progress and Skill Tree, recommendations, reassessment
and enrichment) with no fixes until the findings and the fix plan were written.

The report is a living document: "Maple academic workflow audit: findings and fix plan",
https://claude.ai/artifact/3Yvis17ZnbwYeuFaonqxw9. It holds the decision, the workflow box by box, the 55 findings,
the register of the brief's 25 checks, the nine-stage fix plan and the end-to-end test plan.

## What is here

- `findings-notes.md`: the working notes as they were recorded, finding by finding, with the routes, records and
  code each one rests on. People in them are the design seeder's synthetic accounts.
- `curriculum-matrix.txt`: one row for each class and subject from Primary 4 to Senior 6, counted on a copy of the
  audit database with the three Uganda syllabus sets imported by `api/cmd/curriculum-import`.
- `open-pages.mjs`: the script that opened the real web app's pages as a seeded person and saved each page's text,
  a screenshot, failed requests and console errors. It is given a file holding a refresh token and prints no secret.

## How it was run

- Build: branch `claude/project-thread-5cl7fv` at `bca4371b`, migration 00373, analytics engine
  `python-deterministic-v1`.
- A fresh local database built by `api/cmd/seed-design`, this branch's Go API and the Python analytics service on
  spare local ports, email written to the log and payments in sandbox mode. Nothing touched `maple_design`,
  production or a real recipient.
- Every check was run as a seeded person through the API, and the main pages were then opened in the real web app
  in Chrome at 1280 and 390 pixels wide.
- Not run: the iPhone and Android apps, offline use, keyboard and screen reader checks, and load testing.
