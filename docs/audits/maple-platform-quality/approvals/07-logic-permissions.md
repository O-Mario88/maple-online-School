# Approval 7: Logic, permissions, safeguarding and accounting (Agent 7, report `04g-logic-permissions.md`)

**Verdict: approved.** Checked by the lead on 2026-11-08 before the next agent started. Nothing was
fixed.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| "Leaked 0": no cross-person or cross-school data in 880 matrix cells | 11 probes of my own, outside the agent's matrix: another learner's fee statement (as STUDENT and PARENT), a report card that isn't the parent's, school fees summary as TEACHER, another family's message thread, a class roster as STUDENT, the feed signed out, a question's answers as PARENT | **Agrees**: all refused (404/403/401) or limited to the caller's own record. Sound IDOR and tenant scoping |
| LP-001 a recorded payment can exceed the balance | `GET /finance/invoices/?school=1` as INSTITUTION | **Confirmed**: INV-000016 total 1,000, paid 5,500, balance −4,600 |
| LP-002 checkout + webhook settle more than the balance | Same | **Confirmed**: INV-000020 total 4,000, paid 8,000, balance −4,000 |
| LP-003 voiding an invoice with a bursary leaves a phantom credit | Same | **Confirmed**: INV-000019 `void` with `credited_minor` 300 still on it (the journal effect is in the agent's evidence) |
| LP-004 a school leader can activate any invited user without their consent | Read `api/internal/institutions/handler.go` `updateMembership` (≈ lines 249–273) | **Confirmed**: a leader of the school may PATCH `status: active`; the invitee's `accept` endpoint exists but isn't required |
| No secrets in the evidence | Searched `evidence/logic-permissions/` for JWT-shaped strings | **None found** |
| Report format | Structure | Meets the brief: coverage, 10-principal matrix (`matrix.json`), safeguarding, accounting, academic, subscription, rate-limit, validation and higher-education sections, 12 defects, a verdict on each open question, writes |

## Severities

- **LP-001 and LP-002 are graded "P0 at go-live"** (money wrong once a provider is connected). I agree.
  Together with PC-001 they are one release blocker: an over-payment guard at checkout and settlement,
  idempotency per invoice, and a refund/credit path (LP-012).
- **LP-005, LP-007 and LP-008 are P2 individually.** With SP-003 (cosmetic under-18 check), SP-004/LP-004
  (unverified schools and teachers), V1-001 ("Report a concern" is "Coming soon") and PC-012, they form
  the safeguarding picture, which the Principal Audit Agent must grade as a whole.
- **Higher-education network: it does not exist in the API** (section 9). For the final report this is
  "not implemented", not a defect list.

## Database state (important for every later agent)

The design database now holds deliberate failure states from this audit: negative invoice balances, a
voided invoice with a bursary credit, Daniel's statement at −7,400 (credit), suspended membership 40,
removed posts 20–22, and many "AUDIT TEST" records from Agents 2–7. Later agents (performance,
accessibility, platforms, visual design) must treat any "AUDIT TEST" record or odd balance as audit
residue, not a product defect, unless the product displays it wrongly. Rebuilding with
`npm run db:design` is Edwin's decision after he reads the report.
