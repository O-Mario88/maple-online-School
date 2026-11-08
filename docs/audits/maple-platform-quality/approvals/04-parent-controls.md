# Approval 4: Parent controls (Agent 4, report `04d-parent-controls.md`)

**Verdict: approved, with a severity note on PC-001.** Checked by the lead on 2026-11-08 before the next
agent started. Nothing was fixed.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| PC-001 a double tap starts two payments | Read `mobile/src/lib/finance/queries.ts:150–160` and `api/internal/finance/handler.go:455` | **Confirmed**: `newIdempotencyKey()` is made inside the mutation, so every tap gets a new key; the API checks `in.AmountMinor > inv.BalanceMinor` against a balance that ignores pending payments. The overpayment on settlement is code-verified by the agent (`store.go:354–443`), not executed |
| PC-004 phone "Messages 3" badge is hard-coded | Read `features/portal/PortalFrame.tsx:388–395` | **Confirmed**: `badge: 3`; the same tab bar points Academics at `/family/academics` ("Coming soon") |
| PC-012 a parent gets every live-class meeting link | `GET /api/v1/live-sessions/live-session/` as PARENT | **Confirmed**: 10 sessions, each with a `meeting_link` |
| PC-006 a parent's network comment is published unmoderated and learners can read it | `GET /api/v1/network/posts/8/comments/` as STUDENT | **Confirmed**: Grace Namukasa's "AUDIT TEST parent comment…" is `published` and returned to the learner |
| Journey figures (home, attendance, report cards) | The agent recomputed from raw API data; I compared its numbers with the earlier crawl screenshots of the parent home | Consistent (children 4, fees UGX 1,140,000, averages 89% and 86%) |
| Writes logged, one mistake restored | `evidence/parent-controls/writes.jsonl` | **Present**, including the accidental unlike on post 7 and its correction |
| Report format | Structure and defect fields | Meets the brief: coverage, 226-row inventory, 9 journeys, 14 defects |

## Severity note

**PC-001 stays P1 in this approval, but it is a release blocker for payments.** The brief defines P0 as
"money wrong". Today the finance sandbox is on and no provider is connected, so no money can move. The
moment mobile money is connected, a double tap plus two approved prompts takes the balance twice, with no
server-side check. The Principal Audit Agent should decide whether to grade it P0 "at go-live".

## Notes for later agents

- **PC-012** (parents receive live-class meeting links and a Join button) and **PC-006** (unmoderated
  adult comments readable by children) are safeguarding decisions. Agent 7 should test them as rules
  (who may join a class; whose comments need moderation) together with V3-001.
- The "31% collected + 60% outstanding" fees summary is the school's view (UGX 970,000 unexplained):
  Agent 5 (school controls) and Agent 7 (accounting logic) should reconcile it.
