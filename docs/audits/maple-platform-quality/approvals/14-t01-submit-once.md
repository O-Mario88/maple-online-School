# Approval 14: T-01, press once and save once

**Verdict: approved** (commit `4b4050d`, CI run CI_RUN). Phase 0b's first fix. It covers PV-001,
PC-001 (client half), TC-002, SC-002 (client half) and SC-018. I reviewed the whole diff and reran
every check myself on 2026-11-09. I proved each acceptance line on web at 1440 and 390 px, on iOS and on
Android. Two agents did the work, one after the other: the first stalled twice, and a second finished
the proof. Scores don't change until the independent re-check (D16).

## Acceptance lines

| Line | Web (1440 and 390 px, real build) | iOS (Expo Go) | Android (Expo Go) |
|---|---|---|---|
| PV-001: a hurried press on "Record payment" saves one payment | Pass: 8 presses on the sheet and the Fees card, at both widths, double-click and triple tap, each 1 request, 1 key, 1 payment (`duplicate-payment.spec.ts`) | Pass: triple tap, 1 POST, 1 payment | Pass: 3 taps at once, 1 POST, 1 payment |
| PV-001: the same key twice records one payment | Pass on the server, for all platforms: `TestARepeatedPaymentIsAnsweredFromTheFirst`, `TestCashPaymentsAreIdempotent`, `TestPressesArrivingTogetherSaveOnce` | | |
| PV-001: a second identical payment within 2 minutes asks first | Pass, 3 cases (`duplicate-payment.spec.ts`); `TestAnIdenticalPaymentSoonAfterNeedsConfirming`, `TestTheSameAmountAfterTwoMinutesIsNotQuestioned`, and `TestIdenticalPaymentsArrivingTogetherRecordOnce` (added in review) | Pass: 409, "Record it again?", still 1; "Record again" makes 2 | Pass, same |
| PC-001 (client): "Send payment prompt" sends once | Pass at both widths (`money.spec.ts`, `double-submit.spec.ts`) | Pass: 2 taps, 1 POST | Pass: 2 taps at once, 1 POST |
| TC-002: the four create forms save once | Pass: 16 presses, 1 record each (`double-submit.spec.ts`) | Pass, all four | Pass, all four (reviewer, 2026-11-09): lesson draft, assignment, new message, family note, each 2 taps at once, 1 POST, 1 key, 1 record, button busy while held |
| SC-018: "Record a payment" on the phone fees board | Pass at 390 px (both payment tests) | Pass | Pass |

SC-002's server half (one fee name per school) is T-34. PC-001's balance half (pay up to the
invoice's balance) is T-02.

## What I checked in review

| Item | Result |
|---|---|
| Idempotency guard (`api/internal/idempotency`) | Sound: keys per person, the route and body hash checked, presses arriving together wait, failures release the key, a day's retention. |
| Duplicate window (`finance/store.go`) | The check runs inside the transaction that holds the school's ledger lock until commit, so identical entries can't both pass. The code claimed this but no test covered it, so I added `TestIdenticalPaymentsArrivingTogetherRecordOnce`. I checked that it fails with the check removed: 4 payments, codes 201 ×4. |
| `useSubmit` and `usePressOnce` | Read the input when called; the press handler is rebuilt each render, so no stale amount. Every caller handles a failure: by setting the form's problem, or through `sent()`, which shows a toast. The one finance write without a key is a PUT that replaces the plan, so a repeat is harmless. |
| New real-build tests in CI | **They were not in any CI shard.** I added a third shard, "writes", so they run on every push. |
| Records left behind | None: payments back to the 7 seeded, no idempotency rows, no test assignments, threads, notes or lessons. |

## Checks rerun by the reviewer

- **Go:** gofmt clean, `go vet` clean, `go tool sqlc diff` clean, and `go test -race ./...` passes on maple_dev.
- **Mobile:**
  - typecheck and `expo lint` pass;
  - Jest: 167 suites and 1,145 tests pass;
  - `check:no-mock` passes;
  - `check:bundle` passes, with the largest page at 444 KB against the 445 KB budget.
- **Real build, fresh export:** `double-submit`, `duplicate-payment` and `money` all pass (6 tests).
- **CI run CI_RUN:** CI_RESULT

## Found while reviewing

- **PV-003 (P2, new): a payment once saved with fewer digits than the amount field showed.**
  - The T-01 agent saw UGX 1 saved while the field showed 151, on iOS, at load 15–17.
  - I couldn't reproduce it: the exact text was saved both after waiting and when Save was pressed straight after typing.
  - The amount handling is unchanged from before T-01. It's on the register for Edwin to plan.
- **XP-010, widened.** The raw network error also shows on iOS: "fetch failed: Could not connect to the server."
- **Phase 0a gate: the phone axe counts moved between CI runs on the same code** (28/81, then 37/84).
  - Fixed in `211bdf1`: each page is now scanned until two scans agree, and each page's counts are kept.

## Not covered

- The native proof uses Expo Go on a simulator and an emulator, not store builds or real devices.
- On iOS, the simulator tool spaces its taps 1–2 s apart. Its extra taps landed while the proxy held the
  first request, so they show the in-flight lock. Android's simultaneous taps and the web tests cover
  true double taps.
