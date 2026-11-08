# Approval 5: School controls (Agent 5, report `04e-school-controls.md`)

**Verdict: approved, with one process note (an accidental deletion, repaired).** Checked by the lead on
2026-11-08 before the next agent started. Nothing was fixed.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| The unexplained UGX 970,000 is bursaries; the books reconcile | `GET /api/v1/finance/summary/?school=1` as INSTITUTION | **Confirmed**: billed 9,981,000 − collected 3,060,500 − outstanding 5,950,400 = 970,100, i.e. the seeded bursaries (970,000) plus the agent's test award (100). The summary has no bursary line, which is SC-003 |
| SC-001 invoices made from the school's screens carry no term and vanish from Fees & Finance | `GET /api/v1/finance/invoices/?school=1`; read `lib/finance/fees-overview.ts:206` and `features/school/live/LiveFees.tsx:97` | **Confirmed**: the two audit invoices have `term: null` (all 15 seeded ones have term 1); the page defaults to the active term and keeps only `inv.term === f.term`. Note: this filter was written by the implementation agent (self-critique item) |
| SC-002 billing a class twice bills it twice | Same invoice list | **Confirmed**: INV-000017 (now void) is the duplicate of INV-000016 |
| SC-004 attendance totals are inflated | Read `lib/school/attendance-day.ts:36–45` `schoolDay` | **Confirmed**: it flattens every class's marks; because the API keeps one mark per learner per day (TC-005) and returns it for each of the learner's classes, one mark is counted once per class |
| The accidental deletion was repaired | `GET /api/v1/scheduling/timetable/?school=2`; `writes.jsonl` lines 8–10 | **Confirmed**: seeded lesson 3 is gone and lesson 46 sits in its slot (15:00, Lakeview). Logged honestly as an accident with a correction line |
| Writes logged | `evidence/school-controls/writes.jsonl`, `api-before/`, `api-after/` | **Present** (30 writes) |
| Report format | Structure and defect fields | Meets the brief: coverage, 415/332 control inventory (in `evidence/school-controls/control-inventory.md`), 10 journeys, a reconciliation section, 17 defects |

## Process note

The agent's script pressed the first "Remove" on a page and deleted a seeded lesson (id 3) instead of its
own test lesson. It re-created the lesson with the same class, day, time and room (new id 46). Anything
that referred to lesson 3 by id now points nowhere. The design database must be rebuilt
(`npm run db:design`, with Edwin's agreement) before any later comparison that depends on the seeded
timetable. Later agents' briefs will say: delete only records you created, by id, never "the first
button".

## Passed to Agent 7 (accounting and API logic)

- The API may accept a recorded payment larger than the invoice balance.
- An invoice that carries a bursary award can be voided.
- With PC-001 (two payments from a double tap): the server needs an over-payment guard at both checkout
  and settlement.
