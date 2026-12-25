# 05 — Workflow and handoff register

Measured on 22 December 2026, 10:20–10:45 EAT. Every handoff below was driven through the real Go API on
`maple_5cl7fv_handoff_design`, a disposable copy of the audit database. The API ran on port 8189 with
`FINANCE_SANDBOX=true`, so payments were simulated, and with the development mailer, so emails were captured in the
API log and never sent. Accounts are the seeded design accounts plus synthetic accounts created for this run
(`audit.*@design.maple.test`). Their passwords are generated and kept outside the repository. No token, password or
claim code appears in this report.

Each handoff counts as passed only when the receiving side read the record the sending side wrote. A success
response alone does not count. Every handoff was also checked from the outside: someone who should not see the
record was refused.

## Result

| # | Workflow | Domain | Status | Breaks at |
|---|---|---|---|---|
| H1 | Teacher sets work → learner hands it in → teacher marks → learner and parent see the mark | Assignments | PASS | — |
| H2 | School claim code → new parent links to their child | Identity / Family | PASS | — |
| H3 | Parent writes to the teacher → teacher replies → parent reads | Communications | PASS | — |
| H4 | Teacher schedules a live class → learner sees and joins | Live learning | PASS (completion BLOCKED) | Recording sync needs Teams |
| H5 | Teacher opens a paid group session → learner books → payment approved → both see it booked | Tutoring / Finance | PASS | — |
| H6 | Marks → moderation → two approvals → publish → family and public verify | Academic records | FAIL | The single-card page publishes past every check (D-18) |
| H7 | External candidate applies → centre accepts → visit booked → centre's day list | National exams | PASS | — |
| H8 | Learner reports a concern → Maple Command Support → outcome back to the learner | Support and governance | FAIL | The outcome never reaches the learner (D-19) |
| H9 | Maple announcement or broadcast → teachers, learners, parents | Communications | MISSING | Nothing delivers it (D-15) |
| H10 | School founder signs up → Maple verifies → onboarding → school exists | Tenant lifecycle / Institutions | FAIL | No screen verifies a founder (D-16) |
| H11 | Learner applies through School Connect → school admits → enrolment | Admissions | PASS (documents MISSING) | Documents are names, not files (D-22) |
| H12 | Teacher asks the class → learner answers → teacher reviews and gives feedback | Community | PASS | — |
| H13 | Maple admin suspends and reactivates an account | Users & Growth | PASS | — |
| H14 | Learner under 18 signs up → guardian agrees by email → access opens | Identity | PASS | — |
| H15 | School invites a teacher → teacher sets a password → teacher joins the school | Staffing | MISSING | No screen accepts the invitation (D-17) |

Of 15 handoffs, 10 pass end to end, 3 fail and 2 are missing a step. That gives 15 of 15 executed and 10 of 15
verified. The real-build journeys (`npm run test:real`) cover school finance, admissions inside a school, attendance,
roster import, Users & Growth inside a school, teacher onboarding, learner CBC journeys and the library. All 40
passed.

## Evidence

### H1 Assignments: PASS

- Mr Okello (S3 English, class 8) creates assessment 190. The API answers 201 and reaches 4 learners.
- The learner (Daniel, id 1) sees it on `/assessments/assessment/` and `/learner/work/`.
  - Saving a draft answers 200.
  - Submitting answers 201 with receipt MA-00001.
- On Mr Okello's side:
  - His marking queue for assignment 190 shows 1 to grade (submission 671), and its text matches what the learner sent.
  - Marking it 16 answers 200.
- The learner's feedback shows 16/20 (80%) with the same comment.
- The design teacher marking the same submission gets 404.
- Notices:
  - The learner gets "New work" and "Marked".
  - Daniel's parent gets "New work for Daniel" and "Daniel's work is marked".
- The design parent's Academics page does not show the mark. All four design children read stored sample pages, by
  design (F-015). H2 shows the same mark reaching a parent whose page is built from records.
- P3: the teacher gets no notice when work is handed in. Only the marking queue count changes.

### H2 Family linking by claim code: PASS

- The head creates a claim code for learner 1 (201).
- The new parent Mary Namutebi checks it (200: Daniel Okello, S3, Kampala Hill) and claims it (200, link approved).
- Claiming it a second time answers 404.
- Her Academics page for Daniel is built from records: 6 subjects, 3 homework, and the audit essay at 80% "A" with
  Mr Okello's comment.

### H3 Parent and teacher messages: PASS

- The parent's contacts for Daniel list 7 staff. P3: Peter Okello appears twice, once as deputy and once as DOS.
- The parent starts thread 9 to Mr Okello (201). His thread list and inbox show it. His reply answers 201.
- The parent reads both messages in order and gets the inbox notice "Mr. Okello wrote about Daniel Okello", linking
  to `/messages/9`.
- Daniel's other parent can read the thread, as Edwin decided on 18 December.
- A teacher outside the thread gets 404.

### H4 Live class: PASS for scheduling and joining, BLOCKED for completion

- Mr Okello schedules a Teams session for lesson 117 (201, session 119).
- The learner's session list includes 119 once all its pages are read, as the Live hub reads them.
- The learner joins (200, Teams link).
- The independent learner gets 404. The host console answers 200.
- A second session on a lesson that already has one is refused (400).
- Completion needs the Teams recording sync under the 30-minute recording rule. No Teams sandbox is available here,
  so completion is BLOCKED.
- P3: learners get no inbox notice of a new class.

### H5 Tutoring with payment: PASS

- The design teacher creates group session 3: 5 seats, UGX 15,000, open, one learner invited (201).
- The learner sees it and books a seat (202, booking 958, awaiting payment).
- The sandbox provider's signed webhook approves the payment (200). A forged signature gets 401.
- Learner and teacher both see booking 958 as booked, with the meeting link.

### H6 Report cards: FAIL

The school's own path passes:

- On Primary 4A (class 5, term 1), the gates hold:
  - Publishing before sign-off answers 409.
  - Moderating before every mark is in answers 409 `marks_missing`.
  - Moderating with a mark below the pass mark answers 409 `needs_review`.
  - Signing off a step out of order answers 409.
- Fixture: the 10 missing subject marks were entered through the API (200 each), then one low mark was moderated
  (48 → 50).
- The three sign-offs answer 200 each. Publishing answers 200 (10 cards).
- Publishing again answers 409. Changing a mark afterwards answers 409, because the marks are locked.
- Card 17 carries the Learning Passport `MLP-2026-T3-P4A-001-WVFS2`. The public `/verify/report-cards/{id}/` answers
  200 with `valid: true`, average 78.9, position 3 of 10 and every subject. Changing one character gives 404.
- A parent linked by claim code sees card 18 as Published, with its PDF (200). Another child's card gives 404.
- Another school's head gets 403. A class teacher trying to publish gets 403.

Where it breaks:

- **D-18 (P2).** The single-card page `/report/[id]` calls `PATCH /grading/reports/{id}/` with
  `is_published: true`. That answered 200 for card 16:
  - It published past moderation and both approvals.
  - The card had no marks.
  - No parent was told: the school path calls `inbox.NotifyParents`, this one does not.
  - The parent then read card 16 (200).
- **D-23 (P2, decision).** One account (the head, user 4) signed moderation, the class teacher's approval and the
  head's approval. "Both approvals" can be one person.
- P3: card 2's PDF prints the class as "English", the class it was generated for, instead of S3.

### H7 National exams: PASS

- The external candidate's draft EX-27041 is invisible to the Lakeview centre (404).
- Submitting without the declaration answers 400. With it, 200.
- The centre then reads the application. Kampala Hill's head gets 403.
- Accept answers 200, and a second accept 409. Each of the four documents is reviewed (200).
- The learner's timeline shows each step with who took it. Their inbox shows "UCE 2027 application".
- The learner books a visit on 16 February 2027 (200) and downloads the appointment pass PDF (200). The centre's day
  list shows them.
- P3, decision: the centre can accept before reviewing any uploaded document. Originals are checked at the visit by
  design.

### H8 Safety and support reports: FAIL

- The learner reports bullying (201, ticket SAFE-1). Maple Command Support lists it with the text.
- Teacher, parent and school head get 403 on Command. Another learner's report list is empty.
- The admin's actions:
  - Adding a note answers 200.
  - Escalating without a level answers 400.
  - Closing with a resolution answers 200 (Resolved).
- **D-19 (P2).** The reporter's list still says "received", and no notice is sent. No Command action updates
  `shared_concern_reports`. The page promises that "a trained person reads every report within 24 hours"; the
  learner never hears back.
- P3: a note on a new ticket changes its status to "Escalated".

### H9 Maple announcements and broadcasts: MISSING

- The admin creates an announcement (201) and publishes it (200): "Published … by Amina Kato", reach 0.
- No learner, parent, teacher or independent learner receives anything.
- **D-15 (P1).** `command_announcements` and `command_broadcasts` are read only by `internal/command` and the
  seeder. Nothing delivers them:
  - no inbox notice
  - no email, SMS or push
  - no page outside Command
- Publishing therefore reports success to an audience that never sees it.
- The `/api/v1/command/comms/*` routes are also missing from the API description.

### H10 School sign-up and onboarding: FAIL

- A school founder registers (201, unverified). The activation email is captured, and the activation link works (200).
- Creating a school answers 403 `verification_required`, and onboarding shows `can_create: false`. The gate works.
- **D-16 (P1).** No screen calls `POST /accounts/{id}/verify/` or `/institutions/{id}/verify/`.
  - Command's account page offers suspend, reset password, sign out, flag and make admin. It never offers verify.
  - Command's institutions pipeline is a separate sales list, and the new school never appears in it.
  - A real founder waits forever.
- Verifying by API: a teacher gets 403; the admin gets 200.
- **D-24 (P2).** The founder is not told they were verified.
- After verification:
  - The four onboarding steps answer 200: profile with centre number, curriculum, import and plan.
  - Another school's head gets 403 on them.
  - The school is listed with the Uganda curriculum track.
- **D-21 (P2).** The curriculum step accepts `kcse`, which the same page marks `ready: false`, and stores it for a
  Ugandan school.
- **D-20 (P2).** Command → Users search breaks on text that matches a school name:
  - Searches like "Kampala Hill" take about 16 seconds per query on 144,691 accounts. The page answers 500 after 30
    seconds (`list accounts: timeout`).
  - Names, emails and searches with no match take 0.2–0.6 seconds.
  - The slow clause is `d.school_id IN (SELECT … i.name ILIKE ?)` on `account_directory`.

### H11 School Connect admission: PASS, documents MISSING

- The independent learner starts an application to Lakeview (201).
- Submitting without consent answers 400; with the four-step form, 200; a second submit, 409.
- Lakeview's registrar sees it on `/schools/3/recruitment/`. Kampala Hill's head gets 403.
- Admit answers 200. The learner sees "admitted", with the inbox notice "An offer of a place at Lakeview
  International School".
- Enrol answers 200. The learner becomes an active Lakeview student, and their workspaces list the school.
- **D-22 (P2).** The application's documents are file names only (for example `{"id":"report","file":"report.pdf"}`).
  No file is uploaded or stored, so the school cannot open the report, birth certificate, photo or guardian ID it
  asked for.
- Fixture note: Lakeview's Admissions & Leads page answers 409 "Add the school's terms first", because Lakeview has no
  terms in the seed.

### H12 Class Q&A: PASS

- Mr Okello asks class 8 a question (201). The class learner reads it. The independent learner and the parent get 404.
- The learner answers (201). A second answer gets 409.
- The teacher's review shows audience 4, answered 1, and both key concepts found in the answer.
- Feedback with "helpful" answers 200, and the learner sees it. Another teacher gets 403.
- P3: feedback with no text and no files is accepted and marks the answer reviewed.
- P3: no inbox notice for a new question or for feedback.

### H13 Users & Growth: PASS

- Suspending without a reason answers 400. With a reason, 200.
- After suspension:
  - The founder's open session gets 401 at once.
  - A fresh sign-in gets 401.
  - The account's history records the suspension and its reason.
  - Only "reactivate" is offered.
- Reactivating answers 200, and sign-in works again.
- A school head on a Command action gets 403. Emails are shown masked.

### H14 Learner under 18: PASS

- A 14-year-old's self sign-up answers 201 with `guardian_status: pending`. Activation and sign-in work.
- Every learner page answers 403 `guardian_consent_required`.
- The guardian request works:
  - Asking without an email answers 400. With one, 201, and the address shown is masked.
  - The captured email carries a 7-day link.
- The link works without sign-in:
  - Viewing it answers 200.
  - A made-up token gets 404.
  - Agreeing without a name gets 400; agreeing with one, 200.
  - Using the link again gets 410.
- The learner's pages then move on to "Choose the curriculum" (409), the next onboarding step.
- P3: the API description still says such a sign-up is refused (403 `under_18_invite_required`).
- P3: the email and link name the learner by first name only.

### H15 Staff invitation: MISSING

- A teacher inviting staff gets 403. The head invites a subject teacher (200). The captured email carries a 7-day
  set-password link.
- Setting the password answers 200. Reusing the link answers 400.
- The invitee then signs in but belongs to no school (`/institutions/` is empty), and the membership stays "pending".
- **D-17 (P1).** `POST /institution-memberships/{id}/accept/` works by API: another user gets 404, the invitee 200,
  and the school then appears. But no screen calls it, and the email to an existing account says to "accept the
  invitation from your school page". Every invited staff member is stuck outside their school.
- Settings → People doesn't offer a way round it. For a pending person it shows only "Resend Invitation"
  (`SettingsSheets.tsx`). Suspend and Reactivate appear only once the membership is active.

## Not run

- **Live class completion and recording:** BLOCKED, because there is no Microsoft Teams sandbox.
- **Parent paying fees from the family pages:** NOT RUN here. The school-side fees and duplicate-payment journeys passed.
- **Bootcamp enrolment and classroom:** NOT RUN here, because D-01 already blocks a signed-in learner's classroom.
- **Library requests, counselling record, co-curricular consent, payroll and Shorts:** NOT RUN as cross-role
  handoffs. Their pages are covered by the permission matrix (`03-permissions.md`) and the page sweeps.
- **Email, SMS and push to real recipients:** N/A. Delivery was captured, never sent.

## How to retest

Run each handoff again on a fresh copy of the audit database, with the same accounts and the same calls. The
notes behind this report list the exact calls. They are in the audit scratch folder, which is not committed because
it names the synthetic accounts. A fix passes when the step marked as breaking answers as the register expects and
every refusal listed above still holds.
