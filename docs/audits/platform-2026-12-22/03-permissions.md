# 3. Who can read what (permission register)

Measured on 22 December 2026 against the API on the seeded audit database (`maple_5cl7fv_audit_design`) by
`mobile/scripts/audit/permission-matrix.mjs`. Results per address and account are in `data/permissions.json`.

## How it was measured

- Each of nine seeded accounts signed in once: the S3 learner, an independent learner, a parent, a teacher, the
  bursar (accountant), Kampala Hill's head (institution), the head of another school still onboarding, an exam
  officer and Maple's platform admin.
- Every GET operation in `openapi/maple.yaml` (407) was called as each account. Nothing was written.
- `{school}` and `{institution}` were Kampala Hill (school 1), where the learner, teacher, parent, head and bursar
  belong. The onboarding head belongs only to school 19, so every one of their answers on school 1 tests isolation
  between schools.
- Each address was given its area's owner by its path (`/learner/` → learners, `/teacher/` → teachers and so on).
  Every successful answer to someone outside that owner was then opened and read by hand.

## Results

| Measure | Result |
| --- | --- |
| Addresses called | 407 (38 public, 369 private) × 9 accounts = 3,663 calls |
| Answers | 1,128 × 200, 1,654 × 403, 625 × 404, 248 × 400, 8 × 409; no 5xx |
| Another school's head reading Kampala Hill's school-scoped addresses (82) | PASS: no successful answer |
| Private addresses that answer someone outside their area | 23, all read by hand: PASS, no exposure |

The 23 are of three kinds:

1. **The caller's own, empty answer (20).** A learner asking for teacher attendance, a parent asking for a learner's
   practice record, the bursar asking for a teacher's tax profile, and so on, get the shape of the page with nothing
   in it (`{"session":null,"students":[]}`, `{"profile":null}`, `{"results":[]}`). Nobody else's data is returned.
2. **A parent's own children (1).** `/api/v1/learner/co-curricular/` for the parent lists their four linked
   children's activities and nothing else.
3. **A school leader reading their own school (2).** Kampala Hill's head reads class 1's support page and its
   attendance report (`/teacher/classes/1/support/`, `/teacher/attendance/1/report/`). The other school's head, the
   exam officer and the parent are refused the same addresses (404 "That class isn't one of yours", 403 "Only the
   class's teacher and the school's leaders see its register").

`/learner/national-ids/{country}/` answers 404 for Uganda for everyone ("Maple keeps national identifiers for Kenya
only"), as designed.

## Not covered here

- Writes (POST, PUT, PATCH, DELETE) were not called by this sweep. They are exercised, with their permission checks, by
  the real-build suite's journeys (section 5) and the Go tests.
- The sign-in limiter throttles after a handful of sign-ins a minute from one address (429 `throttled`). Scripts that
  sign in once per role stay under it.
