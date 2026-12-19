# 05 · End-to-end workflows (§8)

Every trace ran against the scratch stack: API on :8191 and database `maple_gxt5l5_audit_design`, a fresh seed of this branch. Accounts are named by role. No credentials, tokens or personal emails appear here. The API trace scripts live in the audit scratchpad (`wf.py`, `wf84.py`, `wf84b.py`, `wf810.py`). Browser evidence is in the walk JSON and screenshots.

Legend: **Pass** means each stage was observed working. **Fail** means it was observed broken. **Partial** means some stages work. **Not run** means there is no evidence yet, which is never a pass.

## 8.4 Assignment lifecycle: Fail (stages 2 and 3 broken for teacher-created work)

| Stage | Result | Evidence |
|---|---|---|
| Teacher creates an assignment | Pass | `POST /assessments/assessment/` 201 (ids 192–194) |
| Publishes to selected class | **Fail** (F-014) | The builder can target only class spaces. The design teacher's spaces have no members and no linked class, yet report 32 learners |
| Learner receives the assignment | **Fail** for new work, Pass for seeded work | Learner 6 (enrolled in class 1) doesn't see 194. They do see seeded work 169, which is linked to class 1 |
| Learner outside the class can't see or open it | Pass | Absent from `learner/work`. `GET assessment/194` returns 404 for Daniel |
| Learner submits | Pass | Submission 672 created (201). A second submission returns 409 |
| Teacher receives the submission | Pass | `teacher/grading/?assignment=169` lists 672 |
| Teacher grades with feedback | Pass | `PUT teacher/grading/submissions/672/` 200, score 8 |
| Learner receives the result | Pass in the list, **no notification** (F-016) | `learner/work` state is `graded`, score 8. Unread stays at 2 |
| Progress and reports update | Pass | `grading/records` lists record 584 (8.00, with feedback) |
| Authorised parent views the result | Partial | Parent grade records show it. Parent Academics (`family/academics`) is the stored design profile and doesn't change (F-015, F-009) |
| Unauthorised parent is refused | Pass | `learners/6/progress` returns 404 "That learner isn't one of yours." |

## 8.10 Communications: Pass

| Stage | Result | Evidence |
|---|---|---|
| Recipient selection | Pass | A linked parent lists the child's staff (teacher 2, head, DOS, exam officer). An unlinked parent gets 404 |
| Creation and publication | Pass | Thread 9 created (201) |
| Notification delivery | Pass | Teacher unread went from 3 to 4 |
| Recipient opens the right conversation | Pass | Teacher `threads/9` returns 200 |
| Reply | Pass | Teacher reply 201 |
| Read status | Pass | The parent's thread summary changes after opening |
| Isolation | Pass | Another parent and another learner get 404. An unlinked parent can't start one (404). A school leader can read it, as documented |

## 8.9 Institutional finance (parent pays a school invoice): Pass

| Stage | Result | Evidence |
|---|---|---|
| Fee structure and invoice generation | Covered by the real suite (`fees.spec.ts`, `student-ledger.spec.ts`) | See 02-baseline.md |
| Authorised payer sees the invoice | Pass | The parent lists 3 invoices for their children. Another parent gets 404 on invoice 13 |
| Sandbox payment | Pass | `POST finance/payments/checkout/` 202 (mtn_momo, sandbox). The school summary shows 1 pending payment |
| Provider confirmation | Pass | Signed sandbox webhook 200. A second identical webhook doesn't count the money twice |
| Receipt | Pass | Payment 10 `successful`, receipt RCT-000010. The receipt PDF downloads (200, application/pdf) |
| Outstanding balance update | Pass | Invoice 13 went from issued 450,000 to partially_paid 350,000 |
| Reconciliation and reporting | Pass | The school summary rose 2,940,000 → 3,040,000 and outstanding fell by the same amount. The student ledger and school journal list it |
| Fees & Finance page agrees | **No** (F-012) | That page adds the brought-forward sample totals |

## 8.7 Independent tutoring: Partial (sandbox payment path passes)

| Stage | Result | Evidence |
|---|---|---|
| Tutor registration | Pass | Independent tutor registered and activated (see below) |
| Tutor approval and profile publication | Covered by the real suite (`teacher-onboarding.spec.ts`) | See 02-baseline.md |
| Learner discovery | Pass | The independent learner lists 6 tutors |
| Booking | Pass | `POST tutoring/bookings/` 202, booking 957 `awaiting_payment` |
| Sandbox payment | Pass | A signed sandbox webhook returns 200. An unsigned one returns 401, the wrong amount 409, and a repeat is harmless (200) |
| Booking confirmation | Pass | The learner's booking becomes `booked`. The tutor is notified ("Homework Rescue now: Mathematics") |
| Learner notified of confirmation | **No** | Learner unread stays at 0 (minor: the booking list shows it) |
| Session, completion, feedback, settlement | Not run | |

## Sign-up and onboarding flows exercised while making the audit accounts

| Flow | Result | Evidence |
|---|---|---|
| Independent learner with a parent signs up | Pass | `POST auth/onboard-student/` 201, parent link approved |
| Email activation (development mailer) | Pass | The activation link opened in the UI and showed the verified message |
| Parent sets a password through reset | Pass | Reset 200, "Password changed" |
| New parent's first sign-in | **Fail** (F-009) | The home shows "Could not load family dashboard" |
| Headteacher invites staff (6 roles) | Pass | bulk_invite 200, then forgot and reset 200, then membership accept 200 |
| Independent tutor registers and activates | Pass | role teacher, `auth/activate` 200 |

## Not yet run

8.1 institution onboarding, 8.2 teacher management, 8.3 admission and enrolment, 8.5 assessment and reporting, 8.6 live classes, 8.8 independent learning, the later stages of 8.7 (session, completion, feedback, settlement) and the 8.11 list. The rerun of the real-build suite covers parts of 8.1, 8.3, 8.8 and 8.9. Its results go in 02-baseline.md.
