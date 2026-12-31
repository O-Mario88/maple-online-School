# School admin › Report Cards on the Go API

The approved design is `ReportCardsDesk` and `ReportCardsPhone` in
`mobile/src/features/school/admin/ReportCardViews.tsx`, drawn from `reportCards` in `mobile/src/mock/school-admin.ts`.
This plan says what each part of the design saves and what the API adds for it. Edwin asked for the page to be
completed on 14 Dec 2026.

Maple already keeps marks and report cards (`internal/reports`: `grading_subjectgrade`, `grading_reportcard`, used by
the parent term report and the learner's portfolio). This page builds on those records; it does not replace them.

## What each part of the design does

| Part | What it does on the API |
| --- | --- |
| Academic Year, Term, Grade, Class | The school's terms, and its classes by class level. |
| Steps 1–4 | Where the class's term stands: marks entry, moderation, head teacher approval, published. |
| Stat cards | Learners in the class, subjects taught to it, marks submitted, pending and needing review, and cards published. |
| Marks Entry: subject, By Class / By Student, search, pager | The class's learners with their mark (out of 100), grade and status in the subject: Submitted, Pending (no mark yet) or Needs Review (below the pass mark of 50 and not yet moderated). A row opens the learner's card. |
| Import CSV, Export | Marks for the subject from a spreadsheet (admission number or name, mark), all or nothing; and the subject's marks as CSV. |
| A row's ⋯ | Enter or change the learner's mark and comment. Where no mark is saved yet, the box starts from what the term's marked work gives and says which pieces it came from; it is recorded only when saved. |
| Moderation | Subject Moderation: change a mark with a reason, kept in the record. Class Teacher Approval and Head Teacher Approval: sign-offs by the class teacher and a school leader, each refused until the step before is done. |
| Publish | Generate Report Cards (every learner's card for the term, with average, grade and position in class), Maple Learning Passport (each card signed, with a verification ID anyone can check on Maple's verify page), Notify Parents (each parent told in their Maple inbox). Publish is refused until all three sign-offs are done, and a published card's marks are locked. |
| Learning Passport tab | The class's signed cards with their verification IDs. |
| Report Card Preview, Download PDF | The picked learner's card: school, term, subjects with mark, grade and comment, average, position, class teacher's comment, both signatures, the school's seal and the QR code that opens the verification. Download PDF gives that card as a PDF. |
| Recent Activity (phone) | The class's marks, sign-offs and publishing in the term, newest first. |

## Streams and subject classes

A school may teach a stream's subjects in classes of their own, each with its teacher, and an elective to only some of
the stream. The subject's teacher enters marks in that class, and there is one mark however it is reached. The report
card belongs to the stream: it gathers every subject the learner takes, moderation waits for all of them, and the
approvals and publishing happen there. A subject's class can't approve or publish, because a card made from it would
carry one subject and lock the rest of the term (found on 31 Dec 2026 while repeating the acceptance audit). A mark
changed in any of the learner's classes takes the stream's approvals back. Where a school keeps no streams, the class
that publishes still puts all the learner's subjects on the card.

## API (`/api/v1/schools/{school}/report-cards/`, for the school's leaders and the class's teachers)

- `GET /?term=&class=&subject=` the page: terms, classes, subjects, the class's learners with their marks in the
  subject, counts, the sign-offs, publish state and recent activity.
- `PUT marks/` a subject's marks (one or many, from the page or a CSV), `GET marks.csv`.
- `POST moderations/` a moderated mark with its reason.
- `POST signoffs/` class teacher or head teacher approval.
- `POST publish/` generates, signs and publishes the class's cards and notifies the parents.
- `GET cards/{student}/` the preview; `GET cards/{student}.pdf`.
- `GET /api/v1/verify/report-cards/{id}/` (public) checks a verification ID's signature.

## Data

- `grading_subjectgrade` gains `subject_id`: a mark in a homeroom class names its subject (Primary 4A's Mathematics).
  A subject class's marks keep no subject, as now.
- New `school_report_signoffs` (class, term, step, by, at) and `school_report_moderations` (the mark, old and new
  score, reason, by, at).
- `grading_reportcard` gains the verification ID and its signature. Cards are signed with an Ed25519 key
  (`PASSPORT_SIGNING_KEY`; a development server makes one from `JWT_SIGNING_KEY`, as offline licences do).
- Admission numbers are the learner's `student_id_number`, as the Student Ledger already shows.
- Signatures and the seal are images the school uploads in School Profile; the sample's are stored for Kampala Hill.

## Phases

- **R1, the API.** The routes above, with integration tests.
- **R2, the sample.** Primary 4A's marks by subject, the sample's statuses, the three sign-off rows, the preview's
  card for Daniel Okello, signatures, seal and the activity.
- **R3, the page.** The design component on the API, with parity at desk, tablet and phone widths, end-to-end checks,
  and the old report cards page retired.

R1–R3 were built on 14 Dec 2026. The page is `LiveSchoolReportCards`, which draws `ReportCardsDesk` and
`ReportCardsPhone` through the adapter in `mobile/src/features/school/report-cards/`; `LiveReportCards` and
`lib/reports/class-reports.ts` are retired. Every control was checked in the browser against the API: the subject
picker, the mark sheet (save and moderate), CSV import and export, the three sign-offs in order with their refusals,
publishing with the co-curricular warning, the PDF, the signed card's QR and the public check on `/verify`, which now
takes a report card's `MLP-` ID. A learner whose card is already published is left out of the marks moderation waits
for, and their mark sheet says the marks are locked; the Passport tab counts only the cards signed into the passport.

## Flags

- The sample says 42 learners; Primary 4A holds 10 in the design database, including the sample's eight. The page
  shows the real count.
- The card's school is the school's own name (Kampala Hill School), not "Maple Global Online School".
- Daniel Okello's learner number is MLP-UG-2026-004812 in the learner samples; the design's P4A-001 contradicts it.
  The seed gives the other learners P4A numbers and keeps Daniel's.
- The card's date (Oct 18, 2026) and Term 1 become the real term and the day it was signed.
- "Notify Parents: send via app, email or SMS" sends to the Maple inbox; email and SMS wait for the providers.
- Daniel Okello's card is seeded as published from the parent sample, before Maple signed report cards, so it has no
  Learning Passport ID or QR; it reads "None: published before Maple signed report cards".
- John Otim's mark is pending (the sample showed 58 beside "Pending"); A+ starts at 91; the head teacher who signs is
  the school's real head (Dr. James Mukasa), not the sample's Mr. K. Tumusiime.
- The phone's term picker names the year ("Term 3, 2026"), as the design's does.
- Follow-up: the older `/report/[id]` page still lets staff publish a card to the family directly, skipping the
  sign-offs and the passport signature, and the marks page still generates reports the old way. Both should move onto
  this flow.
