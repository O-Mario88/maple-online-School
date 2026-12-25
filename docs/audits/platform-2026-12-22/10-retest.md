# 10 — Retest plan

This plan covers how to prove each fix, and how to rerun the whole audit so its result can be compared with this one.

Every step uses:

- a disposable database whose name ends in `_design`
- the development mailer
- the sandbox payment provider
- synthetic accounts

Never use `maple_design`, a shared checkout or production.

## 1. Prepare

1. **Seed a fresh database.** From an isolated checkout, run `npm run db:design` with `DATABASE_URL` pointing at a new
   `…_design` database.
2. **Copy it for each kind of run.** Use `createdb -T <seeded> <copy>`. Journeys, handoffs and sweeps write to their
   copies, so the seeded original stays untouched for the next run.
3. **Build and start the API.** Build it from the branch under test and start it on its copy with
   `FINANCE_SANDBOX=true`. Give it no email, SMS or push credentials, so every message is captured in the API log.

## 2. Each fix

Each defect in `07-defects.md` names the check that proves it fixed. Run those checks in this order. A fix is verified
only when its check passes and every refusal listed beside it still holds.

| Order | Defects | Proved by |
|---|---|---|
| 1 | D-17, D-16, D-24 | Handoffs H15 and H10, run from the screens instead of the API. The invitee joins their school, and the founder is verified, told, and can create a school. |
| 2 | D-15 | Handoff H9. An announcement to teachers reaches each teacher's inbox and no learner's, and the reach equals the number delivered. |
| 3 | D-01 | The seed comparison of the bootcamp classroom and live room, run as the learner. Then bootcamp enrolment → classroom → live room, added to the handoffs. |
| 4 | D-18, D-23 | Handoff H6 plus the single-card PATCH. The PATCH answers 409 before sign-off, and publishing notifies the parents. Edwin chose two people: the head teacher's approval by whoever confirmed the class teacher's step answers 409 `same_approver` (`TestTheTwoApprovalsAreByDifferentPeople`). |
| 5 | D-19 | Handoff H8. Resolving the ticket changes the reporter's status and sends them one notice, with no staff notes in it. |
| 6 | D-20 | The Command users search for "Kampala Hill" on the full seed answers in under 1 s, and `EXPLAIN ANALYZE` shows an index scan. |
| 7 | D-21, D-22 | Handoffs H10 and H11. A curriculum that isn't ready is refused. An uploaded PDF opens for the school, and another school gets 403. |
| 8 | D-03, D-14, D-13 | The seed comparison (`npm run test:real -- ../e2e/audit/seed-text.spec.ts` with `AUDIT_OUT`), run on two seeds made at different hours. Both show the same figures and the design's totals. |
| 9 | Accessibility | The axe and keyboard sweeps in section 3. Each fixed page has no critical or serious findings, no keyboard trap, and visible focus. |
| 10 | P3s | Each P3's evidence line in `07-defects.md`, rechecked by hand or with the same script. |

Two notes from the fixes:

- Run the Go suite on a fresh database. Two tests expect an empty one and fail on a test database other runs have
  written to.
- The design parity limits for the school pages no longer move with the date (D-36, fixed 23 Dec): the sample
  school stands paid in both builds, and the onboarding school's free month is seeded where the sample has it.

## 3. Full rerun

Run these steps one at a time, on one machine, in the order listed. The real-build sweeps can run in parts
(`REAL_PART=<ROLE>[:from-to]`) against one standing API and build, so a pause loses at most one part. This audit ran
them that way.

| Step | Command (from `mobile/` unless noted) | Compare with |
|---|---|---|
| Static checks | `npx tsc --noEmit`, `npx expo lint`, `npx jest`, `npm run check:no-mock`. In `api/`: `gofmt -l .`, `go vet ./...`, `go test -race ./...`. In `analytics/`: `python -m unittest`. | `00-baseline.md` |
| Inventory | `npx jest -c scripts/audit/jest.config.js`, then `node scripts/audit/to-csv.mjs` | `data/routes.csv`, `data/nav-*.csv` |
| API description | `node scripts/audit/api-probe.mjs` | `data/api-probe.json` |
| Permissions | `node scripts/audit/permission-matrix.mjs` | `data/permissions.json`, `03-permissions.md` |
| Seed coverage | `npm run test:real -- ../e2e/audit/seed-text.spec.ts` | `data/seed-coverage.csv`, `02-seed-reconciliation.md` |
| Journeys | `npm run test:real` (every gated spec) | 40 of 40 |
| Handoffs | The calls in `05-handoffs.md`, on a fresh copy | 10 of 15 PASS |
| Crawl and widths | `crawl` and `responsive`, then `audit-widths` with `AUDIT_EXTRA=1` | `04-navigation-controls.md` |
| Controls | `controls.spec.ts` | `04-navigation-controls.md` |
| Accessibility | `axe.spec.ts`, then `audit-keyboard.spec.ts` with `AUDIT_EXTRA=1`, then the manual checks in `08-accessibility.md` | `08-accessibility.md` |
| Sample build | `npm run test:nav`, `npm run test:visual` | `09-visual.md` |

The release decision in `00-summary.md` moves off NO-GO only when all three of these hold:

- every P1 is verified fixed
- no P0 has appeared
- the full rerun shows no count higher than this audit's
