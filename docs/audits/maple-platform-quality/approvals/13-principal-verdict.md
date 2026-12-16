# Approval 13: The Principal Audit Agent's verdict and deliverables

**Verdict: accepted as written.** I did not change any score or severity: the Principal is the final
authority on quality, and its findings that concern my own work (the implementation agent's) stand. I
checked its arithmetic, its new findings and the completeness of the deliverables on 2026-11-08. Nothing
was fixed; all remediation waits for Edwin to read the report and decide.

## What I checked

| Item | How | Result |
|---|---|---|
| Weighted score | Recomputed the 10 dimensions × weights | **43.09** raw (reported 43.1); **44.35** without the per-dimension P0 caps (reported 44.3); P0 gate → **39**. Correct |
| PV-001 a double-click on "Record payment" records the cash twice (new P0) | `GET /api/v1/finance/payments/?school=1` as INSTITUTION; read `mobile/src/lib/finance/queries.ts:164–172` | **Confirmed**: payments 15 and 16, UGX 1,000 cash each on invoice 21, same second; `useRecordPayment` makes a new `Idempotency-Key` per call (the PC-001 pattern) |
| LP-008 anyone signed in can get an open class's meeting link (raised to P0) | Read `api/internal/openclasses/openclasses.go:220–239` | **Confirmed**: `join` uses only the class id and time; no role or enrolment check. The implementation agent wrote this module earlier in this project |
| The 20 verdict questions | Counted the answers in `01-executive-verdict.md` §4 | **All 20 answered** |
| Deliverables | Listed the folder | `README.md`, `01`–`15`, plus `09a`/`09b`/`09c` (register split): 19 files, ~7,300 lines |
| Independence | Read `01` §1 and the retest section | The Principal re-tested every P0 and 21 P1s itself, resolved the report contradictions, and said where it did not rely on the lead's approvals |

## Database state

The Principal's verification added a cash payment on INV-000018 and invoice INV-000021 with its double
payment (logged in `evidence/principal-verification/writes.jsonl`). With Agents 2–7's records, the design
database now holds many "AUDIT TEST" records and deliberate failure states. Rebuilding it
(`npm run db:design`) is Edwin's decision.
