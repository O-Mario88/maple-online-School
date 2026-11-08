# Approval 3: Teacher controls (Agent 3, report `04c-teacher-controls.md`)

**Verdict: approved, with one added finding for Agent 7.** Checked by the lead on 2026-11-08 before the
next agent started. Nothing was fixed.

## What I re-checked myself, and how

| Claim | How I checked | Result |
|---|---|---|
| TC-007 an assignment can't target a class | Read `api/db/queries/learning.sql:21–51`; `GET /api/v1/assessments/assessment/` as STUDENT | **Confirmed**: visibility is "the author is a member of one of my schools", with no class filter; the learner sees the audit assignments with `target_group_id: null` |
| TC-002 double-click duplicates | Same API call | **Confirmed**: two "AUDIT TEST assignment (J1)" (ids 4 and 5) |
| TC-001 no O-Level Mathematics term mark can be saved | Read `api/internal/reports/store.go:151–161` | **Confirmed**: any entry whose learner has a published report card aborts the whole save, and the screen resends every touched row (`marks/[id].tsx:47–52`, per the agent) |
| TC-005 one attendance mark per learner per day across classes and schools | Read `api/db/queries/school.sql:114–120` | **Confirmed**: `ON CONFLICT (student_id, record_date) DO UPDATE … institution_id = EXCLUDED.institution_id` |
| TC-006 learners never see the teacher's network feedback | `GET /api/v1/network/posts/1/answers/` as STUDENT; searched the app for `useAnswers(` | **Confirmed**: the API returns the learner's own feedback ("AUDIT TEST feedback…"), and only the teacher review page (`lib/network/review-hook.ts`) reads answers. No learner screen shows it |
| TC-003 no screen lets a teacher ask learners a question | My own knowledge of the code (the implementation agent wrote it): the "Ask My Learners" card goes to `/teach/assignments/new`, which is "Coming soon" | **Confirmed** |
| TC-022 "1e2" accepted as a mark of 100 | Report table rows 291/295 and the journey section | Reported with evidence; the side effect (grade 2 = 100 on Agent 2's test submission) is logged in `writes.jsonl` |
| Writes logged | `evidence/teacher-controls/writes.jsonl` (47 lines) and API snapshots | **Present** |
| Report format | Structure and defect fields | Meets the brief: coverage, 372-control inventory, 8 journeys with cross-role checks, 26 defects |

## Added finding (for Agent 7 to test properly)

**V3-001 · P2 (provisional) · After answering, a learner sees every classmate's answer together with
the teacher's private feedback to that classmate.** `GET /api/v1/network/posts/1/answers/` as STUDENT
returned `shown: all` with four answers, including "Well explained — you named chlorophyll…" written to
Mary N. and an empty-feedback answer from Grace N. Showing classmates' answers after you answer is the
teacher's chosen setting (`answers_visible: after_answer`), but the teacher's feedback (and its helpful
mark) is personal to each learner and the API returns it to everyone. Evidence: the API output in this
check. Platform: API (affects any client). Agent 7 should confirm the rule in
`api/internal/netfeed/qa.go`/`store.go`, decide the severity, and propose returning `feedback` and
`helpful` only to the answer's author and the asking teacher.

## Note on database state

The database now also holds Agent 3's records (assignments 4–6, grades 2–3, attendance changes,
draft report cards 5–6, conversations 3–4, lessons 11–13, network question 17, post 18 and more; see
`writes.jsonl`). Grade 2 is a mark of 100 on Agent 2's audit submission, from the "1e2" probe.
