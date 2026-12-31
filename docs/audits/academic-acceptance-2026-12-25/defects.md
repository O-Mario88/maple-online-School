# Defects

One entry for each cause, most serious first. P0 is disclosure, data loss or corruption; P1 is blocked learning, a wrong grade or missing critical work; P2 can be recovered from; P3 is minor. "Draw first" means the fix adds something people see, so it needs a picture and approval before it is built.

115 defects behind 250 failed or missing cases: 3 P0, 46 P1, 60 P2, 6 P3.

## A01. Twelve activity saves at once stop the server for everyone

**P0** · roles: school learners; assigned teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| LOAD-activity-save | 500 after 30 s; an unrelated person's request 500 after 30 s | a class saves at once: PUT learner/subjects/{key}/activities/{activity}/attempt | Every answer is kept, and others are not held up | Nine saves at once from three learners succeed. Twelve at once all wait 30 seconds and fail with "Something went wrong", and in that time nobody else can use the server either. A save holds one database connection while it asks for a second, and the server has 8 here (4 on a small machine) | tools/together-few.mjs; tools/together.mjs |
| LOAD-activity-groups | 500 after 30 s | staff open project groups at once: GET activities/{id}/groups | Answered | The same stall. By reading the code, 17 actions share the cause: reflecting, starting a project, team work, exercise answers and self-checks, groups, project marks, changing or archiving an activity or exercise, and creating a tutoring session | results/permissions.json; results/permissions-bodies.json |

- Cause: activities/learner.go change and 18 more functions of that package, and classsquads/cases.go decide, hold a transaction and ask the pool for a second connection
- Proposed fix: Do the permission reads on the transaction's own connection, or before it opens
- Proof of the fix: Go: 3 times the pool size saves at once on a 4-connection pool all succeed; a source check that nothing inside BeginFunc uses the pool

## A02. Any teacher of a school can read, change and assess activity and project work of learners they do not teach

**P0** · roles: unassigned teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PERM-project-staff | / | another teacher's learner: Assignments > Project Work; Accept | Refused, as the same teacher is for the learner's record (403) and marking list (empty) | She reads Sarah's name, written work and own view, and Accept on a milestone is saved. The final assessment uses the same check (read in the code: she passed it and was stopped only because the work was already assessed) | shots/unassigned-accepts.png; api/db/queries/activities.sql:384 |
| PERM-activity-staff | 200, 201 | change another teacher's activity: archive; guidance; follow-up rule; groups; rotate roles | Refused | A teacher with no classes archives another teacher's activity, changes its level of support and follow-up rule, and rotates a project group's roles. The check asks only for the same school | results/permissions.json; results/permissions-bodies.json |

- Cause: activities/store.go assessorRoles and mayManage, activities.sql AssessableAttempt: same school is enough
- Proposed fix: Require that the teacher owns the work, teaches that class, or leads the school
- Proof of the fix: Go: unassigned teacher gets 404 on every activity, attempt, project and follow-up operation; class teacher and head still pass

## A03. A published report card can be changed, and is open to every member of staff

**P0** · roles: unassigned teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| RPT-remark | /admin/report-cards | published card: PATCH grading/reports/{id}/ | Only the class teacher or a leader writes the remark, and never on a published card | A teacher of the school who does not teach Stella wrote the class teacher's remark on the published, signed card (200). Stella's card page shows it as "Class teacher: ...". No reason, edition, history or notice | reports/handler.go updateReport; shots/stella-card-remark.png |
| PERM-card-remark | 200 | change a learner's report card: PATCH grading/reports/{id} | Refused | A teacher with no classes changes the comment on a published card. Publishing and withdrawing are refused | results/permissions.json; results/permissions-bodies.json |
| RPT-staff-read | /admin/report-cards | published card: /report/{id}; GET grading/reports/ | A teacher sees only learners they teach or lead | Every member of the school's staff lists and opens every learner's card; the newer Report Cards route refuses the same teacher (404) | reports/handler.go listReports, getReport |

- Cause: the older grading/reports/{id} route checks only the school
- Proposed fix: Limit reading to the learner's teachers and leaders; refuse any change to a published card except the correction route
- Proof of the fix: Go: unassigned teacher 404; PATCH on a published card 409 for everyone

## A04. Approved report-card marks can still change, and a card can be withdrawn without reason or history

**P1** · roles: teacher; deputy, teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| RPT-after-approval | /admin/report-cards | marks after approval: PUT report-cards/marks/ | A mark that has been approved is locked, or changing it clears the approvals | After moderation and the class teacher's approval the subject teacher changed 88.3 to 60 (200); both approvals still stood, so the head would approve and publish a mark nobody checked. The mark was put back | marks.go checks only errPublished |
| RPT-withdraw | /admin/report-cards | correction: PATCH grading/reports/{id}/ is_published false | A published card is changed only by a correction with a reason and a new edition | The deputy withdrew card 15 with no reason; the teacher changed 100 to 55; publishing again issued it as a first edition under a new ID. The approvals stood, no edition was kept, and the printed card's ID now answers not found | API only; no screen offers it |

- Cause: schoolreportcards marks.go:102, signoffs.go
- Proposed fix: A changed mark clears the approvals; withdrawing asks for a reason and keeps the edition
- Proof of the fix: Go: mark after approval reopens sign-off; withdraw and publish again gives edition 2

## A05. A published report card cannot be corrected from any page, and an old one is called genuine

**P1** · roles: head, deputy; visitor · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J09c-screen | /admin/report-cards | correction: Options for row 1 | The head or deputy corrects a published mark with a reason | The box only says the marks are locked. No screen reaches the correction the server supports | shots/dorothy-row-after.png |
| RPT-old-genuine | /admin/report-cards | correction: /verify?id= of the replaced card | Says the card was replaced | "This report card is genuine" with the old 88.3; nothing says it was corrected | shots/verify-liam-old.png |

- Cause: corrections.go has no screen; verify.go does not look for a later edition
- Proposed fix: Draw the correction box; the public check says "replaced by a corrected edition"
- Proof of the fix: Go verify; browser correction by the deputy

## A06. Report card figures are wrong or misleading

**P1** · roles: head; parent, learner; all · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| RPT-proposal | /admin/report-cards | term mark from the term's work: Report Cards > row options | 88.3: (75 + 100 + 90) / 3 | 91.7. An activity marked 9/10 counts as 100% because its levels are averaged and its marks ignored | shots/hope-cards-options.png; fixtures/README.md |
| RPT-split | /admin/report-cards | published card: /report/13 | 88.3 out of 100, coursework only | "0/20 + 88.3/80": more than the 80 allowed, and coursework shown as 0 though every mark is coursework | app/(app)/report/[id].tsx:98; shots/paula-card.png |
| RPT-year | /admin/report-cards | published card: card, PDF, verification ID | Academic year 2027, as the school named it | Academic year 2026 on the card, its public check and its ID (MLP-2026-...), taken from the term's first day, 7 Dec 2026 | shots/dorothy-published.png |
| RPT-empty | /admin/report-cards | before any mark: Moderation & Approval; Position in Class | Nothing reads complete and nobody is ranked before a mark exists | "Subject Moderation: Complete" with a green tick and "Position in Class 1 / 3" while all three marks are missing | shots/hope-cards.png |

- Cause: reports: activity marks ignored in favour of levels; coursework line shows 0 while the total sits in the exam box; year taken from the term's first day; green tick while marks are missing
- Proposed fix: Use the mark where one was given; put coursework in its own line; take the year from the academic year; show missing as missing
- Proof of the fix: Go known-answer tests from the audit's figures

## A09. A marked assignment gives no evidence for a learning outcome, and the Skill Tree, plan and next steps ignore it

**P1** · roles: teacher; learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| MRK-outcome | /teach/grading/194 | mark to competency: Create Assignment > rubric; Speed-Grader | A marked assignment set on outcome 347 gives the outcome a teacher-assessed level | No outcome is assessed: Progress says "0 of 96, Not yet assessed by a teacher"; mastery stays empty with "required Maple assessments for this skill are still being published". The server can record a level when a rubric line names an outcome; the form has no way to name one and the marking page no way to set the level | shots/liam-progress-marked.png |
| J08b | /learn/plan?tab=progress | reconcile Progress, Skill Tree, My Plan, readiness: learner Progress, My Plan, Skill Tree; parent Skill Tree | One answer everywhere; 75% never reads as 0%; missing evidence is never zero | Progress is right (1 of 96). The Skill Tree shows Fractions, Percentages and Decimals red "Struggling 0%" after 15/20 on it; Business Arithmetic also scores 0 after 9/10. My Plan says Mathematics 0% and asks for a first piece of work. The parent sees the same red 0% | shots/liam-tree-after.png; shots/paula-tree.png; mastery_engine.py score_so_far |
| J08c | /learn/plan?tab=progress | next recommendation changes: My Plan > Recommendations; What To Work On Next | The next step moves on from what was shown and names the remaining gap | No recommendation before or after: "Nothing to do next yet". The server lists two gaps (72 and 82) and turns neither into a step; gap 82 stays after the outcome was demonstrated | GET /learner/mastery/ |
| J08d | /teach/grading/activity/229 | strong learner is challenged: My Plan > Recommendations; What To Work On Next; marking > AI recommendation | The next step is harder work | Nothing anywhere: "Nothing is recommended for this work", "Nothing to do next yet". Her plan asks her to "start building verified mastery evidence" after 100% | shots/tessa-stella.png |
| TCH-intel | /teach/learners | after marking: teacher/learners/{id}/intelligence/ | The profile rests on the marked work | After 15/20, 9/10 and an independent check at the top level Liam still reads "Insufficient assessment evidence" with "complete an initial assignment to gather baseline evidence" |  |
| SUBJ-notstarted | /learn/assignments/activity/class-112/229 | topic state: Topic 3: Fractions, Percentages and Decimals | A topic with marked work shows as started | Reads "not started" after an assignment on it was marked 15/20 and released |  |
| MRK-gap | /learn/plan?tab=progress | suggestion after marking: AI recommendation card | The gap named is one the marks show | It names "Express profit or loss as a percentage" as the learning gap although that criterion got 6/6; the lost mark was on Recommendation, which has no outcome | shots/tessa-re-marked.png |
| TREE-five | /teach/grading/activity/229 | the tree shows every topic: Skill Tree | All 14 topics can be reached in the tree | The tree draws the first 5 topics only; the other 9 are listed on the heatmap in another tab. The one skill Liam has shown is on a topic the tree leaves out | shots/liam-tree-after.png; skill-tree-data.ts treeOf |

- Cause: the rubric is never tied to outcomes; mastery_engine.py wants published Maple assessments per topic
- Proposed fix: Let a rubric line name its outcome and level; count teacher-assessed work as evidence; say when evidence is not enough
- Proof of the fix: Python and Go: Liam's 15/20 and 9/10 give the expected level on topics 72 and 82; never a zero for untested topics

## A102. A parent's attached file is made up, and dropped without a word

**P1** · roles: linked parent · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PT-attach-file | /messages | an open conversation: Attach a file, then Send | The parent chooses a file and the teacher can open it | No file is asked for. The page attaches a made-up "Parent_Note_Attachment.pdf (240 KB)", the server answers 201 and drops it, and the message goes without it. Nobody is told | shots/parent-attach.png; mobile/src/features/parent/messages/MessagesParts.tsx:140 |

- Cause: MessagesParts.tsx:140 attaches a fixed name; sendDirect ignores it
- Proposed fix: Let the parent choose a file, store it privately, show it to both; refuse what cannot be kept
- Proof of the fix: Go and browser: the teacher opens the same file

## A11. A teacher cannot see a learner's gaps or class on the learners pages

**P1** · roles: teacher; assigned teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J05a | /learners/111 | teacher sees the gap: Home, Students, View Analytics, Flagged Students | The gap names the outcome and its evidence | Nowhere. Students and View Analytics both open the empty heatmap; Flagged Students opens "Learners who need you" where Liam is "On track". The server's learner answer says there is not enough evidence and does not carry the gap the learner's own page has. | shots/tessa-analytics.png; shots/tessa-liam.png |
| TCH-heatmap | /teach/learners | class mastery: /teach/learners > Create Cohort | The teacher's classes and their evidence | "No class cohorts yet" for a teacher with two classes and four learners. Create Cohort is refused with "Choose one of your classes at this school", and the box has no class to choose. Term is preset to Term 3 in Term 1 | shots/tessa-cohort-made.png |
| PT-heat-scores | /teach/learners | where the scores come from: Edit score cells | Scores follow marked work | The cells are typed by the teacher and kept in their own table, apart from marks and the Skill Tree, so the heatmap can disagree with the learner's record | shots/hm-seed.png |
| CLS-create | /teach/class-spaces | class space: New Class > Create Active Class | A school teacher creates a class space for their class | Always refused: "Choose one of your classes at this school." The box has no list of classes. Same for the sample teacher with 50 learners. Levels are fixed at O-Level, A-Level, Primary 7, Form 3, Mixed; subjects at five. | shots/tessa-newclass.png; api/internal/teacherscope ErrNeedClass |
| CLS-list | /teach/class-spaces | class list: Classes | The page lists the teacher's classes and learners, in the school's term | 0 classes, 0 students for the class teacher of S1 (3 learners) and for the sample teacher of class 49 (50 learners). Header says Term 3 (2026); the school is in Term 1 of 2027. | shots/tessa-classes.png |

- Cause: the cohort heatmap is a separate typed table with no way to choose a class
- Proposed fix: Draw the heatmap from recorded evidence for the teacher's own classes; choose a class in the box
- Proof of the fix: Go: heatmap equals Skill Tree for the same learner; browser: teacher of 112 sees Liam's gap

## A12. "Send Pack", "Send Update", support groups and catch-up only write a log line

**P1** · roles: assigned teacher; teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PT06 | /teach/learners | support a learner from the heatmap: Send Pack to David | The learner gets the video and questions, or the page says it is only a note | "Sent Intervention Pack to David M.", "remedial video, 5 practice questions, auto-assigned". Only a log line is kept: no work is set, no notice goes out and no learner page reads it | shots/hm-pack.png |
| PT-parent-update | /teach/learners | write to the parent from the heatmap: Compose Parent Update; Send Update | The parent receives it | The button says Send Update; the note afterwards says "Logged parent update". Nothing is sent to the parent | shots/hm-parent.png |
| PT07 | /teach/learners | group support: Start Support Group; Save Group Assignment | Each learner in the group is reached once and the teacher can follow it up | "Added David M. to Audit group." The box takes one learner only, although it opens from a card about the whole class. No work, no notice and no group to open afterwards, only a log line | shots/hm-group.png |
| TCH-catchup | /learners/111 | act on the gap: Set catch-up work > Save | The learner gets the work to do | It saves a private log line ("What happened, and what's next"); the learner gets no task, notice or plan item, and the card gives no sign of that | shots/tessa-catchup.png |

- Cause: heatmap actions and learner card have no delivery
- Proposed fix: Set real work, a real message and a real group, or use the study recommendation that exists
- Proof of the fix: Go: learner gets the task, parent gets the message, once

## A13. An imported learner is placed in no class and cannot sign in

**P1** · roles: head; learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J01e-class | /admin/academics | roster: Import Selected | Each learner lands in the class the roster names, or the school is told they were not placed | S1 named for five learners; the school had no S1 yet. "Imported 2 students." / "Imported 3 students."; all five belong to the school and to no class, and the class named is not kept on them. The set-up wizard asks for the roster before any class exists. | api/internal/rosterimport/actions.go addLearners |
| J01e-place | /admin/academics | class roster: Open class roster | The school can put a learner it already has into a class | The box says "Rosters places them" but Rosters treats existing learners as duplicates. POST /class-enrollments/ exists on the server and no screen calls it. | shots/class-roster.png |
| J01e-signin | / | learner sign-in: Sign-in badges | A learner the school enrolled is given a way to sign in | Imported learners have a generated address and no password. The badge card (BadgesCard) is drawn by no page, claim cards are for parents only, the parent has no control for it, and the sign-in page has no link to the badge page. Badges work when made directly on the server. | mobile/src/features/school/live/BadgesCard.tsx has no importer |
| J01g | /get-started | learner curriculum: Set up learning | A school's learner opens on their school's curriculum and class | Home asks them to choose a class. The setup page opens on Kenya CBE, Grade 4 with 7 compulsory subjects ticked, and Continue would save it. The server has no setup for a school's learner and the page starts at the first country alphabetically. | shots/liam-setup.png |

- Cause: importer drops the class; BadgesCard is drawn by no page
- Proposed fix: Place the learner in the class named; show the badges page and a way to it
- Proof of the fix: Go import; browser: imported learner signs in by badge and sees the class

## A15. A school cannot give a class its subject and teacher

**P1** · roles: head · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J01b | /admin/academics | class and subjects: Grade Stream; Subject Matrix | S1 Mathematics on the NCDC curriculum is offered and the class shows it, with its teacher | Year, term and stream S1 saved with clear checks (dates out of order and outside the year refused). But no screen or operation can give a class its subject or a second teacher: classes_class.institution_subject_id is written only by seeds and tests, and institutions_institutionsubject has no rows for the school. The 85 subject classes in the database are all sample data. | shots/streams.png; shots/subject-row.png; grep of api/internal |

- Cause: no page or operation makes a subject class
- Proposed fix: Draw it on the Academic Structure page
- Proof of the fix: Go and browser: S1 Mathematics with its teacher appears in the teacher's form

## A16. The timetable offers no compulsory subjects, double-books a class's learners, and teachers and learners never see it

**P1** · roles: head; headteacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J01c | /admin/academics | timetable: Add Class > Subject | Mathematics can be put on S1's timetable | The subject list is empty and pressing it does nothing. The timetable reads school_subject_offerings, which holds electives only, so compulsory subjects never appear. Five periods a week saved for Mathematics in the matrix are ignored: "Everything for S1 is scheduled." | shots/tt-subject.png; api/internal/schooltimetable/page.go subjects() |
| SR01 | /admin/timetable | timetable: Add Class | Clashes refused; calendars follow | A second lesson for the class or the teacher is refused with the reason, but S1 and Mathematics (the same three learners) can both be given 8:00. No teacher or learner page shows the timetable: not the calendar, the home, the plan or the class space. No subject can be chosen (J01c) | shots/tt-clash.png; shots/cal-liam.png |

- Cause: reads school_subject_offerings, which holds electives only; clash check by class id only
- Proposed fix: Offer the class's subjects; check learners in common; show it to teachers and learners
- Proof of the fix: Go: clash between stream and subject class refused; browser: both see the lesson

## A17. Sign-up steps for a school and a parent contradict each other

**P1** · roles: admin; visitor · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J01a | /command/growth?user=144695 | school set-up: Verify as a school founder / Import Selected | Once Maple has verified the founder, the school they create can invite its staff | The founder must be verified before the school can be created, but the new school starts unverified, so inviting staff answers 403 verification_required. The founder email says they can set up the school. Nothing tells Maple or the founder that the same founder must be verified a second time. A second "Verify as a school founder" clears it. | shots/import-refused.png; api/internal/usergrowth/actions.go verifyFounder |
| J01f-claim | /sign-in | parent link: Claim your child / Create a parent account | A new parent with the school's card creates an account and is linked to the child | Sign-up > Parent says "Claiming your child creates your parent account" and only offers Claim your child. That page answers "Sign in with your parent account... Create a parent account first", whose button returns to sign-up on the Learner tab. A circle: no parent account can be made, and the code typed is lost on the way. | shots/signup-parent.png; shots/claim-wrong.png; shots/parent-create.png |

- Cause: the school starts unverified though its founder was; the claim page asks for a parent account that sign-up will not make
- Proposed fix: Carry the founder's verification over; let the claim make the parent account
- Proof of the fix: Go; browser from the paper card to the child's page

## A19. After a password reset, sessions opened before it keep working

**P1** · roles: visitor · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| AUTH07 | /reset-password?token=(removed) | password reset: Save password | The old password and old sessions stop | The link works once, the old password is refused, and an unknown address gets the same answer. But a session opened before the reset keeps working and renewed itself on reload after two password changes | api/db/queries/signup.sql:59; api/internal/identity/model.go:32 |

- Cause: the reset does not end older refresh tokens
- Proposed fix: End every session of the person on reset
- Proof of the fix: Go: old refresh token 401 after reset

## A22. The activity form falls back to an old form without saying why

**P1** · roles: teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J02-form | /teach/grading?tab=activities | teacher sets an activity: New Activity of Integration | The approved activity form opens with the teacher's class | The approved form lists only classes with a subject, finds none, and the earlier single-page form opens instead without saying why. It offers all 26 S1 subjects and no class, due date or audience. | shots/tessa-activity-form.png |

- Cause: no subject class, so the approved form finds no class
- Proposed fix: Say what is missing and who sets it; keep one form
- Proof of the fix: jest and browser

## A23. Setting work tells nobody

**P1** · roles: teacher; learner; school learner; patron; learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J02-told | /teach/grading?tab=activities | activity reaches learners: Publish to Class | Learners of the class can open it and are told once; others cannot | Liam and Stella can open it under Subjects > Mathematics > Projects & Integration; a learner of another school and an independent learner cannot. Nobody is told, and it is not on Home or Assignments. | shots/liam-activity.png |
| ACT-publish-told | /learn/assignments/activity/class-112/229 | activity reaches its learners: Publish activity | Each learner (and parent, as for an assignment) is told once and finds it on Assignments and Home | No notice to anyone: publishing an activity never sends one. It is absent from Home and from the Assignments list; it shows on My Plan only. The teacher reads "Published. Learners can see it now." | database read; pages / and /learn/assignments |
| J02b | /library-review | reading task: Share with a Class; due date | The teacher sets pages and a date from a screen; the learner is told once with teacher, class, pages and date | Library review sets a file for a class with a due date, once however often it is pressed. But no learner is told, the due date shows nowhere to the learner (home, plan, library, subject), and no pages can be named. The fuller study task (pages, notice) has no screen | shots/liam-inbox.png |
| SQD-told | /teach/squads | placed in a squad: Create squad (double-clicked) | One squad; each learner placed in it is told | One squad made and listed for Liam and Sarah; Stella can only see it under Discover; neither placed learner has any notice | shots/tessa-squad-made.png |
| SQ-role-told | /learn/squads/market-percentages-13 | roles | The learner knows their role | Liam is made coordinator: no notice, and no page of his shows it, nor the Members tab |  |
| FUP-open-told | /teach/learners | independent check opens: Notifications | The learner is told when the check opens | No notice when it opened | FUP-check |
| AL04 | /learn/assignments | activities and projects: the list and its tabs | Project milestones and activities are listed and open the right record | Projects show with milestones. The two activities marked for this learner are in no tab, not even Marked; activities appear only as "18 activities" under the subject, so one with a due date (229, due 5 Jan) is not under Due soon either | shots/assign-list.png |
| COC-told | /inbox | named patron; placed in a club; record written | Each is told once | No notice for any of them | shots/co-patron.png; shots/co-open.png |
| ARR-told | /learn/subjects | after the school arranges it | The learner is told, or the subjects change | No notice, and the subjects page still shows the three sciences until the learner opens the set-up page, which nothing links to | shots/arrange.png; shots/arrange2.png |

- Cause: publishing an activity, sharing a file, placing in a squad, opening a follow-up or a timed paper sends no notice
- Proposed fix: One notice per learner, once, for each; and a line on Home and Assignments
- Proof of the fix: Go: one notice per learner, none on a second publish

## A25. A parent cannot see set work or how to help

**P1** · roles: parent · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J02c | /family/calendar | parent support note: Academics, Home, Notifications | The guardian sees what was set and the parent prompt, not the teacher's private note | No page shows it and the parent is not told. The server has it ready (task, due date, home action, no teacher note) at GET /parent/children/{id}/study-support/, which no app file calls. | shots/paula-academics.png |
| PAR-nowork | /family/calendar | parent support note: Parent home | Set work is shown, or nothing untrue is said | "No work set yet. Liam's teachers haven't set any work on Maple yet." while required reading and a published activity are set | text captured 25 Dec 2026 |

- Cause: GET /parent/children/{id}/study-support/ is called by no page
- Proposed fix: Draw it on the child's page
- Proof of the fix: browser

## A27. An assignment cannot be edited, withdrawn or returned, and a saved draft is lost

**P1** · roles: teacher; learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| AN-draft | /teach/assignments/new | saved draft: Save Draft, then open it | Opens for editing and can be published | The draft is saved but can never be opened, edited, published or deleted: its only buttons are Duplicate and Mark Submissions. Duplicate opens a copy that can be published, and the draft stays behind | shots/an-draft-open.png |
| AN-edit | /teach/assignments/new | published work: edit, move the date, withdraw | A teacher can correct or withdraw set work | No control does it; the assignment card has only Duplicate and Mark Submissions | shots/an-dup.png |
| J06a | /learn/assignments/194 | return for correction: Speed-Grader | The teacher returns the work with a note; the learner is told; no mark is released | No control does it and the server has no such operation: only a mark, a draft mark, or release. The learner can revise only by using the second attempt unprompted. | shots/tessa-grade.png |
| MRK-draft | /teach/grading/194 | kept draft: Speed-Grader | A kept draft mark is there when the teacher comes back | The server keeps it; the page opens with "Not scored yet" and an empty comment, and offers no way to keep one | shots/tessa-draft-sarah.png |

- Cause: no control; the server has no return operation
- Proposed fix: Add open, edit, publish, delete, withdraw and return with a note
- Proof of the fix: Go and browser

## A28. Twelve topics and eight outcomes are all the assignment form shows

**P1** · roles: teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ASN-topics | /teach/assignments/new | set an assignment: Create Assignment > topic chips | Every topic of the subject can be chosen | 12 of 14 shown; Business Arithmetic can't be chosen. CreateAssignmentModal.tsx:504 cuts the list at 12: S1 loses 2, S2 1, S3 1 | shots/assign-topic.png |
| ASN-outcomes | /teach/assignments/new | set an assignment: Create Assignment > outcome chips | Every outcome of the topic can be chosen | 8 of 10 shown for Fractions, Percentages and Decimals; "Work out real-life problems involving percentages" can't be chosen. CreateAssignmentModal.tsx:526; 7 topics lose 9 outcomes | shots/assign-topic.png |

- Cause: CreateAssignmentModal.tsx:504 and :526 cut the lists
- Proposed fix: Show them all with a search
- Proof of the fix: jest with 14 topics

## A29. A book or link attached to an assignment never reaches the learner, and a teacher cannot attach their own file

**P1** · roles: school learner; teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| AE01 | /learn/assignments/:id | open what the teacher attached: + Attach Resource | Instructions and attachments as set; files open | The instructions show as typed. The attached book and link show nowhere: they are kept with the assignment but the learner's answer has no field for them | shots/files-learner.png |
| ASN-attach-own | /teach/assignments/new | attach: + Attach Resource | The teacher's own files or the library, at the class's level | Six fixed S3 titles for an S1 teacher, or a web address; no file and no link to the teacher's library | shots/attach.png |

- Cause: assignmentwork/brief.go has no field for them; the list is six fixed titles
- Proposed fix: Send them; draw where the learner opens them; offer the teacher's library
- Proof of the fix: Go and browser

## A36. The figures of a task are left out, so the task cannot be done

**P1** · roles: learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACT-facts | /learn/subjects/class-112?tab=activities | the learner is given what the task needs: activity page, all four steps | The facts, the output asked for and the materials are shown | "Two printers have offered to print them": their prices are nowhere on the page, so the task can't be done. The facts reach the browser and are not drawn. 84 of Maple's 194 published activities have such facts; what to hand in (194) and materials (84) are left out too | shots/liam-check.png; shots/liam-check-solve.png |
| ACT-task | /learn/assignments/activity/class-112/228 | activity step 1: Understand the problem | The learner reads what to do before explaining and planning it | The task "Work out the profit." first appears at step 3 (Solve). Step 1 asks "What are you being asked to do?" without showing it; "What you'll learn" is empty | shots/liam-activity.png; shots/liam-act-step1.png |

- Cause: activity facts, materials and output reach the browser and are not drawn (84 of 194)
- Proposed fix: Draw them
- Proof of the fix: jest over every published activity

## A37. A returned activity cannot be improved

**P1** · roles: learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACT-returned | /learn/assignments/activity/class-112/228 | revise returned work: Activity tab after Return for Improvement | The learner is told the work is open again and what to do | Under the badge "Returned for improvement" the page says "Your work is submitted. You can read it here; it can no longer be changed.", 100% Submitted, every step ticked; the feedback page has no way back to the work. The boxes can in fact be edited. Same in a fresh sign-in | shots/liam-act-revise-fresh.png |

- Cause: the page keeps the handed-in state
- Proposed fix: Open the answer again with the teacher's note
- Proof of the fix: browser

## A38. An activity can be published with no outcome, and assesses nothing

**P1** · roles: teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACT-nooutcome | /teach/grading?tab=activities | activity without an outcome: older activity form > Publish | A published activity names a verified learning outcome | It publishes with a topic and no outcome, and nobody is warned. "Demonstrating competency" then counts towards nothing: 0 of 96 | shots/liam-act-assessed.png |

- Cause: no check on publishing
- Proposed fix: Refuse, saying which criterion has none
- Proof of the fix: Go

## A41. Follow-up plans reach neither the parent, the calendar nor the learner's retention date

**P1** · roles: learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| FUP-notices | /learn/plan?tab=schedule | the ticks do what they say: Notify authorised parent; Add to learner's calendar; Add to teacher's follow-up queue; Schedule Study Squad session; Guidance to parent | Each tick has its effect | They are saved and nothing reads them. The parent gets no notice and never sees the guidance written for them. No calendar entry, no teacher queue, no squad session. "Add to personalised learning plan" happens whether ticked or not | follow_up_plan_store.go; inbox read |
| FUP-retention | /learn/plan?tab=schedule | retention review: Retention review date | On that day the skill is checked again | The date is saved and shown to the teacher only. No task is made for it and no job acts on it; the learner is not shown it | follow_up_plan_store.go moveItem; shots/liam-followup.png |
| J08e | /learn/assignments/activity/class-112/229 | delayed review: retention review, 22 Jan | The skill is checked again after the set number of days | The independent check on a set day works, but the retention review is only a date: nothing opens on it (see FUP-retention) | FUP-check, FUP-retention |

- Cause: saved and read by nothing
- Proposed fix: Send, show and open them on the day
- Proof of the fix: Go with a moved clock; browser

## A43. A squad session cannot be planned or answered by anyone on a page

**P1** · roles: teacher; assigned teacher; learner; squad teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J07a | /teach/squads | hold a squad session: Study Squads > Live sessions; Manage | The teacher plans or starts a session on the weak skill | Live sessions says "No discussion is planned" with no control; nothing in Manage either. The server can plan, move, close and cancel one. Learner's Start Study Session only says the teacher plans them | shots/tessa-sessions.png; shots/tessa-squad-manage.png |
| SQ11 | /learn/squads/market-percentages-13 | plan a session: Live sessions | A session can be planned and held | "No discussion is planned", with no control to plan one; the learner is told "Your teacher plans the study sessions" | shots/sqt-Live.png |
| SQD-session | /learn/assignments/activity/class-112/228 | take part in a session: Message the squad | The session's question can be answered and the teacher sees who took part | Members are told and answer in the chat, but the page has no way to answer the session itself: the server still lists both as not heard from. The Study Sessions tab shows neither the question nor that it is in writing; a written session gives the teacher "Start session", which is refused | shots/liam-session-tab.png; shots/tessa-session-start.png |
| SQD-start-written | /teach/squads | a session in writing is planned: Start session | Offers what a written session needs, or no Start | Start is offered, then refused: "This session is in writing, so it has no call." | results/sweep |

- Cause: the server has it; no control does
- Proposed fix: Draw plan, move, close and answer
- Proof of the fix: browser

## A46. An answer chosen while offline shows as saved and is lost

**P1** · roles: learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PP05 | / | timed mock, reload and lost connection: answer while offline | Answers and time are kept | The clock and a saved answer survive a reload. An answer chosen while offline shows as answered, gives no warning, is not sent in the 12 seconds after the connection returns, and is gone after a reload | scratch runs p4, p5 |

- Cause: the paper page does not queue it
- Proposed fix: Keep it on the device, send it on return, and say so
- Proof of the fix: browser with the connection cut

## A48. A teacher cannot set a timed paper or mark written answers

**P1** · roles: teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PP08-screen | /teach | set a timed paper: none | A teacher can set one | No screen; only the server can do it |  |
| PP09 | /teach/assignments | mark written answers: none | The teacher's mark reaches the learner | Every question is multiple choice marked by Maple; there is no written answer to a paper and nowhere for a teacher to mark one |  |

- Cause: no page; every question is multiple choice
- Proposed fix: Draw both
- Proof of the fix: Go and browser

## A49. A class cannot be scheduled for its learners, moved or cancelled from a page

**P1** · roles: assigned teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VID05 | /learn/applications | plan a live class: Calendar, Schedule a Session | Asks which class; its learners see it | Never asks for the class. The entry stays on the teacher's own calendar and no learner sees it. It opens with a sample title ("O-Level Mathematics Revision") and a time already past |  |
| VID06 | /learn/applications | move: live class | The time can be changed and learners told | No control in the app; the server can do it |  |
| VID07 | /learn/applications | cancel: live class | Can be cancelled and learners told | No control in the app, though the server answers "You can cancel or move it instead" when a class is ended early |  |

- Cause: HostViews and Schedule a Session do not name the class
- Proposed fix: Choose the class; add move and cancel
- Proof of the fix: Go and browser: learners see it and are told

## A53. A course a teacher publishes cannot be opened by any learner

**P1** · roles: assigned teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VID10 | /teach/course-editor | publish a course video: Upload Video; Publish Subject | Learners allowed to see it can watch it | The video uploads and Maple approves the course, but no learner can open it: its page says "Subject not found", it is absent from the learner's Explore, lessons and subject, and the course page never reads the lessons | shots/course-public.png |

- Cause: catalogue page exists only as a public page; no learner page reads it
- Proposed fix: Draw the learner's course page and list it
- Proof of the fix: browser: teacher publishes, Maple approves, learner watches

## A58. When the free month ends everything is locked, though the page promises otherwise

**P1** · roles: learner whose free month ended; school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| LIB08 | /learn/library | open after the free month: the page | What stays free opens; the rest explains | The plans page promises "You can still see your progress, the catalogue and free resources", but the library and every book send the learner back to it | shots/expired-lib.png |
| ACC-paused-promise | /plans | after the free month: the page's words | What the page promises opens | It says "You can still see your progress, the catalogue and free resources". Progress, Explore, My Subjects, assignments, messages and the account page all send the learner back to the plans; only Help opens | shots/expired-lib.png |
| ACC-free-allowance | /plans | free plan: Start Practice | 5 lessons, 10 papers and every book open each month, as the bar says | The first paper sends the learner back to Plans. freeFor needs sample data (access-context.tsx), so the allowance opens nothing for a real learner | shots/free-paper.png |
| ACC-link-lost | any | open a link or reload: Continue in Learner Mode | The page asked for opens after the choice | Any reload or outside link, Billing included, opens Plans, and Continue always goes to Explore |  |

- Cause: lib/access/route.ts sends every paid page to /plans; the free allowance needs sample data
- Proposed fix: Keep open what the page promises, once the owner says what stays free
- Proof of the fix: jest and browser

## A59. The Plans page says it was paid or asked for when nothing was sent

**P1** · roles: school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACC-plans-pay | /plans | pay from Plans: Choose Basic | A payment starts | Nothing is sent. It says paying "opens once mobile money is connected" and then "Everything is open again", which is untrue; Billing can take the payment | shots/plan-pay.png |
| ACC-extension | /plans | ask for time: Request a short extension | The request reaches Maple | It says "We've asked for a short extension. You'll hear back by email within a day." Nothing is sent |  |

- Cause: sample dialogs on a real page
- Proposed fix: Use the working Billing payment; send the extension request
- Proof of the fix: browser with the sandbox

## A60. Billing says "No charge today" and charges, and Pro cannot be bought after the free month

**P1** · roles: school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACC-nocharge | /learn/billing | switch to Basic: Switch on 1 Dec 2026 | No charge, as it says | The box says "No charge today" and gives a past date; the server at once starts a UGX 60,000 charge |  |
| ACC-pro-off | /learn/billing | buy Pro after the month: Current Plan (off) | Pro can be bought | The ended month is shown as "Your Current Plan", active until a past date, and Pro's button is off, so Pro cannot be bought | shots/locked-billing.png |
| ACC-preview-words | /learn/billing | pay: Pay UGX | True words | Every payer is told "Design preview on sample data: no real payment is made." (BillingDialogs.tsx:83) | shots/bill-topup2.png |

- Cause: BillingDialogs.tsx, ended month treated as current
- Proposed fix: Say the charge; allow any plan once it has ended
- Proof of the fix: browser and Go

## A63. "Someone made me feel unsafe" is filed as an ordinary ticket

**P1** · roles: school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ADJ-unsafe | /report-concern | urgent reports: Someone made me feel unsafe | Escalated, four hours, as safety reports are promised | It is filed as an ordinary Open ticket with 24 hours; bullying is Escalated with four. shared_pages.go looks for "safety", which is not in "unsafe" | shots/cmd-support.png |

- Cause: shared_pages.go looks for "safety"
- Proposed fix: Treat it as urgent, with four hours
- Proof of the fix: Go over every reason offered

## A64. Nothing leads to the Report a concern form

**P1** · roles: school learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ADJ-concern-nolink | /help; /more | find the form: Report a concern | Help and More lead to the form | No menu, help answer or More page leads to the form; its only link is the account button "Ask for a copy of my data". Help's "Report a concern" only opens a sentence about the flag button | shots/help-concern.png |

- Cause: no menu or help link
- Proposed fix: Link it from Help and More, with approval
- Proof of the fix: navigation test

## A65. Career Compass's Programs page crashes

**P1** · roles: any learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ADJ03-crash | /learn/careers?tab=programs | Programs; save a program: the address or reload; Save program | Opens; the program is saved to the planner | "This page couldn't load" on opening or reloading the address, and on Save program, so nothing is saved and the Application Planner stays empty. React error 185: the page and its parent each reset the saved list on every draw (useDirectory.ts:24, useCompass.ts:76) | shots/car-prog.png |

- Cause: two components set each other's state (React error 185)
- Proposed fix: One owner of the choice
- Proof of the fix: jest and browser

## A66. My Plan's Career Path and Save Plan do nothing for a real learner

**P1** · roles: any learner; learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PLAN-career-blank | /learn/plan?tab=career | Add to my career plan: Add to my career plan; Career Path | The career's plan | The career is saved, then the Career Path tab opens blank. It only draws the sample (CareerPath.tsx:26), so every real learner sees an empty tab | shots/plan-career.png |
| PR02 | / | goal, target, style; schedule: Save Plan; Add session | Kept and used | A study session is kept after a reload and a bad time is refused. Save Plan says "Your personalized learning plan is updated." but sends nothing: the goal, target date, length and learning style are back to the old ones after a reload, for both learners | mobile/src/features/learner/plan/PersonalizedPlanScreen.tsx:836 |

- Cause: CareerPath.tsx:26 draws the sample only; Save Plan sends nothing
- Proposed fix: Draw the saved career; save the plan
- Proof of the fix: browser: reload keeps them

## A67. A school is never shown an application, and the learner's notice leads nowhere

**P1** · roles: school registrar and leaders; independent learner; parent; independent learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ADJ-app-unseen | /admin/admissions | the school finds the application: menu; Admissions, Applications | The school is told and can open it | Admissions counts one submitted and its Applications list is empty. The page that shows it, /admin/recruitment, is in no menu and no page links to it, and the school gets no notice | shots/adm-apps.png |
| ADJ-offer-link | /learn/schools/applications | read the offer: An offer of a place at Riverside High School | Opens the offer | "Page could not be found." The address in the notice has no page | shots/apps-learner.png |
| ADJ-app-ref | /learn/apply | reference: Reference | Belongs to one application | Made from the school and the day only, so every applicant to a school on one day gets the same reference, and the school does not see it | shots/apply-5.png |
| ADJ-offer-status | /learn/schools | status after the offer: Application; My applications | Offered | The schools page and the form still say submitted, and My applications lists only the exam application |  |

- Cause: recruitment is in no menu; the notice's address has no page; status and reference wrong
- Proposed fix: Link it, tell the school, fix the address
- Proof of the fix: browser both sides

## A68. A teacher named as counsellor is locked out

**P1** · roles: teacher named as counsellor · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PT-counsel-page | /admin/counselling | open the page: address; menu | The named teacher can record sessions | The page is covered by "This page isn't part of your account" and no menu leads to it, so a counsellor who is a teacher cannot work, though the server allows it | shots/cn-teacher2.png |

- Cause: lib roles.ts keeps the page for leaders
- Proposed fix: Open it to named counsellors
- Proof of the fix: browser and Go

## A69. The term-marks page cannot be reached or saved by the teacher

**P1** · roles: teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SR04 | /marks/112 | term marks: Save marks | The subject teacher enters term marks, starting from the term's work | A term marks page exists (head’s home, Register, Term marks), but nothing on the teacher’s pages leads to it, and it cannot save this class: report cards keep 95 and 90 out of 100 in the box it limits to 80, so one such mark switches Save off for everyone. It also does not start from the term’s work | shots/marks-all.png |

- Cause: no link; the exam box refuses more than 80 while cards store 95
- Proposed fix: Link it; keep coursework and exam apart
- Proof of the fix: browser

## A70. A term cannot be closed, and dates may overlap

**P1** · roles: school administrator · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SR08 | /admin/academics | close a term: Edit Term | Marks lock and the next term opens | There is no closing. A term can only be made current or not; marks lock only when a card is published. The former term, 21% through, is then labelled "Upcoming" | shots/ac-term2cur.png |
| SR-term-overlap | /admin/academics | create a term: Create Term with 1 March, before Term 1 ends on 26 March | Refused | Saved | shots/ac-term2.png |

- Cause: no operation
- Proposed fix: Close and lock; refuse overlap
- Proof of the fix: Go

## A71. Learners cannot be promoted, transferred or withdrawn from a page

**P1** · roles: school administrator; head · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SR09 | /admin/rosters | move learners up or to another school: none | Promote and transfer, history kept | No control or server operation moves a class to the next level at year end or transfers a learner; leaving works only through the server (WDR-screen). History after leaving was checked in J10c |  |
| WDR-screen | /admin/report-cards | withdrawal: none | The school sees its learners and withdraws one | No page lists the school's learners or ends an enrolment; no app file calls class-enrollments/ |  |

- Cause: no page; class-enrollments is called by none
- Proposed fix: Draw it
- Proof of the fix: Go and browser

## A73. A parent's link cannot be ended, or made for a learner with no school

**P1** · roles: head; independent learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PAR-end-link | /report/15 | guardian link ended: none | The school ends a parent's link on a page | No page lists or ends parent links; the server's family/links/{id}/decline/ is called by no app file. The notice then says the school "didn't confirm" a link it had confirmed |  |
| EX-guardian | /learn/exams | guardian: Ask my guardian | An independent learner can bring in a parent | "Link a parent or guardian to your Maple account first", but no page lets them: a parent can only be linked with a school's claim code, and this learner has no school. The form cannot be finished | shots/exam-guardian.png |

- Cause: no page; claim codes come only from schools
- Proposed fix: Draw both
- Proof of the fix: Go and browser

## A74. A parent's notification switches and permissions change nothing

**P1** · roles: linked parent · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PT10 | /admin/timetable | settings: notice and permission switches | Followed by the server | The switch is saved, yet a changed mark still notified the parent. No part of the server outside the settings page reads any of the switches, the photo, name and contact permissions included |  |

- Cause: nothing outside Settings reads them
- Proposed fix: Read them before each notice
- Proof of the fix: Go: a switched-off notice is not sent

## A76. An independent learner's home needs a school to fill

**P1** · roles: indep · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| IND-home | / | home: Overall Progress; My Subjects; My Learning Goal; Announcements | A learner with no school sees their own subjects and progress | Subjects "appear once your term marks are recorded", progress and goal are a term average, announcements are "from your school". Without a school these never fill, though 12 subjects are chosen | shots/ivy-home.png |
| J10a | / | independent learning: set-up, subjects, exercise, papers, plan, progress | Practice, reading, plan and progress work and no school feature shows | Set-up, subjects, practice (3/3 as worked out by hand) and Progress work; the home and the plan stay empty after practice (see IND-home, IND-streak, J08c) | IND-home |
| IND-streak | / | home: Learning Streak | 1 day after today's practice | "0 days. Learn something today to start a streak", minutes after a 3 out of 3 exercise. Only lessons, handed-in work and library openings count | learnerhome.go; shots/ivy-home.png |

- Cause: average and announcements are school-only
- Proposed fix: Draw it from their own practice
- Proof of the fix: browser

## A77. A learner with a school and their own study cannot switch between them

**P1** · roles: dual learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J10b | /admin/report-cards | personal and school contexts: Switch Your Role & School | Switch between personal and school work, each showing its own | The box lists only "Learner Mode"; school and personal work are one merged list with no label. Personal practice (67%) is kept, but its old link says "That subject isn't one of yours" once the school joins | shots/diana-menu.png |

- Cause: the box lists one mode
- Proposed fix: Draw the switch
- Proof of the fix: browser

## A78. An existing learner cannot be invited to a school

**P1** · roles: head · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| DUAL-invite | /admin/report-cards | an existing learner joins a school: Settings > Add User; Rosters > Add Individual | The school invites a learner who already has an account | Add User offers ten staff positions and no learner; Add Individual always makes a new account. The server can invite a learner, and the learner's Invitations page works. The Recruitment page (/admin/recruitment) can invite learners on its own list, but nothing links to it | shots/hope-add-user.png; shots/hope-add-individual.png |

- Cause: no control
- Proposed fix: Draw it
- Proof of the fix: browser

## A89. A published and signed report card changes when a patron writes a record later

**P1** · roles: parent; learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| RPT-late-record | /report/13 | a patron writes a record after the card is published | The published, signed card stays as it was; new words come in a new edition | The words appear at once on the card already published and signed, with no new edition and no note of the change | shots/co-patron.png; shots/co-open.png |

- Cause: report/[id] reads the co-curricular record as it is now, not as published
- Proposed fix: Keep the words with the edition; a later record goes into a corrected edition
- Proof of the fix: Go: a record written after publishing is absent from edition 2

## A92. Papers a tutor sends are marked "Verified" before anyone opens them

**P1** · roles: independent tutor; authorised platform administrator · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| TUT-verified-label | /command/trust-queue | papers waiting for a person to check: Submitted Documents | A paper nobody has opened is not called verified | Every paper reads "Verified" as soon as it is sent, even a blank page sent as a National ID, and the tutor can be approved without any paper being opened | shots/trust-tom.png |

- Cause: TrustQueueViews.tsx:291 writes "Verified" beside every file unless the pre-screening marked it bad, and applications made on Maple are not pre-screened
- Proposed fix: Say "Not checked yet" until a reviewer opens and confirms each paper; refuse approval while the ID or certificate is unchecked
- Proof of the fix: jest and Go: a new application shows none verified, and approving with an unopened ID is refused

## A07. A learner is not told that their report card is published

**P2** · roles: learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| RPT-learner-told | /admin/report-cards | publishing: Notifications | The learner is told the card is ready | Only the linked parents are told; Stella has no parent on Maple, so nobody was told about hers |  |

- Cause: only linked parents get the notice
- Proposed fix: Tell the learner too
- Proof of the fix: Go: notice to learner with no parent

## A08. The report card PDF has a line through its heading row and no QR code

**P2** · roles: parent · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| RPT-pdf | /admin/report-cards | download: Download Report Card | A clean printed card | A line is drawn through the table's heading row (Subject, Marks, Grade, Comment); no QR code, though the page's preview shows one | shots/liam-card-pdf-edition2.png |

- Cause: card PDF drawing
- Proposed fix: Fix the row and draw the QR code
- Proof of the fix: Go: PDF has the QR image; picture compared by eye

## A10. Topics and subjects nobody assessed read as 0%, "On track", "Developing" or "Needs attention"

**P2** · roles: learner; school learner; teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PLAN-level | /learn/plan | My Plan: My Subjects Plan | A subject with no assessed work says so | "Current Level: Developing" for all 12 subjects and "On track" at 0% with nothing done | shots/liam-plan.png |
| PLAN-zero | /learn/plan?tab=recs | subjects with nothing assessed: Your Study Focus | Says there is no evidence yet | Every untouched subject reads "0% complete, Needs Attention", while the plan above says "0%, On track". Mathematics, with marked work at 80 to 90%, also reads 0% and Needs Attention | shots/pr8.png |
| TCH-ontrack | /learners/111 | missing evidence: Learners who need you | A learner with no attendance, work or marks reads as not enough evidence | All three are "On track" with "No days marked, None set, Not marked yet"; home says "All doing well" | shots/tessa-liam.png |
| TCH-zero | /learners/111 | missing evidence: GET /teacher/mastery/ | A skill nobody was assessed on has no average | average_mastery_pct 0 and learners_assessed 1 for skills with no score at all | response captured |
| TCH-assessed | /teach/learners | class mastery: teacher/mastery/ | Learners assessed counts those with assessed work | Topics nobody was assessed on read "4 learners assessed, average mastery 0" |  |

- Cause: averages treat missing as zero
- Proposed fix: Say "Not assessed yet" and leave them out of averages
- Proof of the fix: Go and Python: no evidence gives null, not 0

## A100. Share does nothing in a browser that cannot share

**P2** · roles: school learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ADJ-share-silent | /learn/passport | a browser that cannot share: Share with QR | Shows a QR code, or copies the link and says so | Nothing happens and nothing is said. The shared helper drops the failure, so every Share button built on it is the same | mobile/src/lib/save-text.ts |

- Cause: save-text.ts:24 drops the failure
- Proposed fix: Copy the link and say so; show the QR code where one is promised
- Proof of the fix: jest

## A101. A career community's live session cannot be registered for

**P2** · roles: school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ADJ-community-register | /learn/careers?tab=communities | a community's live session: Register Now | Registers, and stays registered | Shows "Registered" and then "gs1" isn't one of the career events. After a reload it says Register Now again | shots/community-register.png; api/internal/compass/mine.go:143 |

- Cause: its id is not among the career events (mine.go:143), and the page says Registered first
- Proposed fix: Check it against the community's sessions; say Registered after it is saved
- Proof of the fix: Go and jest

## A103. A parent with no child linked has no menu and no way to sign out

**P2** · roles: parent with no child linked · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PT-no-child | / | before a child is claimed: the whole page | A menu, the account and a way to sign out | One card on an empty page: no header, menu, account or sign-out | shots/parent-first.png |

- Cause: the first-child card replaces the whole frame
- Proposed fix: Draw it inside the parent's frame
- Proof of the fix: browser

## A104. Printing claim cards again leaves the lost card working

**P2** · roles: school administrator · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ENR-claim-reprint | /admin/rosters | a card was lost: Print QR Codes, a second time | The new card replaces the lost one | New codes are made and the old ones keep working: 10 live codes for 5 children | fixtures/README.md |

- Cause: new codes are added, old ones never ended
- Proposed fix: End a child's unused codes when a card is printed again, and say so
- Proof of the fix: Go

## A105. A sample live classroom with named people opens for anyone signed in

**P2** · roles: school learner; learner with no enrolment · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VID-sample-room | /learn/live-room; /classroom/[slug] | the address is typed: the page | Refused to anyone not in that class, or no such page | An S1 learner sees a P7 class of 82 named people that always says LIVE at 42:26, with chat, participants and assignments. Nothing in Maple leads to the page, and no real class ever opens there | shots/live-room.png; api/internal/account/shared_pages.go:21 |

- Cause: shared_pages.go:21 serves a stored sample by its address with no enrolment check
- Proposed fix: Retire the page and its operation, or serve it only to that class
- Proof of the fix: Go: a learner outside the class gets 404

## A106. A parent's Academics page says no teacher has written, while Messages holds the teachers' messages

**P2** · roles: parent · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VIS-parent-notes | /family/academics | comparison: Messages from Teachers | The last thing each teacher wrote about the child | "No teacher has written yet." while Messages shows three teachers writing about the same child | visual-parity.csv; results/parity/pictures |

- Cause: the card reads msg_threads only and the parent's own conversations are in parent_chat_messages (portal_academics_records.go:388)
- Proposed fix: Read both
- Proof of the fix: Go: a teacher's message in either place shows in the card

## A107. A teacher who opens the learner's live page gets a page outside the approved design

**P2** · roles: teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VIS-teach-live | /learn/live | comparison: the page | An approved design | A plain Teach live page: tutoring coming up, a lesson form with typed dates, and attendance | visual-parity.csv; results/parity/pictures |

- Cause: learn/live.tsx draws a separate Teach live page for a teacher
- Proposed fix: Draw the approved teacher page, or send a teacher to Classes; Edwin chooses
- Proof of the fix: browser

## A108. Ways to sign in or link a child in the approved design are not on the real page

**P2** · roles: parent · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VIS-claim-scan | /claim-child, /qr-login, /sign-in | comparison: Scan QR Code; the other ways to sign in | What the approved design offers | The code must be typed. Sign-in is by email and password, and by typed badge code | visual-parity.csv; results/parity/pictures |

- Cause: scanning a claim card or badge with the camera, and WhatsApp, phone, Google, Apple and passkey sign-in, were never connected
- Proposed fix: Connect the scanner first; the sign-in providers need accounts, so Edwin chooses which
- Proof of the fix: browser with a test camera picture

## A110. Registering for a career group session is refused while the page says Registered

**P2** · roles: learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| CAR-group-register | /learn/careers?tab=communities | control: Register Now | The learner is registered for the group session | The page says Registered and also "gs1" isn't one of the career events. Nothing is saved | results/sweep; controls.csv |

- Cause: group sessions are not in the list of events registrations are checked against (compass/mine.go:140), and the page changes before the answer
- Proposed fix: Accept group sessions in the check, and change the page only on a yes
- Proof of the fix: Go, app

## A111. Adding a career event to My Plan is refused with a technical message

**P2** · roles: learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| CAR-event-plan | /learn/careers?tab=events | control: Add to My Plan | The event is added to the plan, or said to be there already | "Each step needs its own id." | results/sweep; controls.csv |

- Cause: the step's id repeats one already in the plan (compass/mine.go:116)
- Proposed fix: Give each step its own id, and say when it is there already
- Proof of the fix: Go, app

## A112. Opening a class room that has no link does nothing

**P2** · roles: teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| LIVE-room-silent | /teach/host, /teach/calendar | control: Open the class room; Open Room | The room opens, or the page says why not | Nothing on the page. The server answered that this session has no room link yet | results/sweep; controls.csv |

- Cause: the 409 answer is dropped by the host page and the calendar
- Proposed fix: Show the server's words and where to add the link
- Proof of the fix: app

## A113. Buttons are offered that the server always refuses

**P2** · roles: Maple administrator; teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| TS-network-decide | /command/trust | control: Warn Account; Escalate, on a School Network post | Offered only where they work | Offered, then refused: they aren't available for School Network posts yet | results/sweep; controls.csv |
| STO-public-unpublished | /teach/storefront | control: Public View | The teacher's page, or word that it isn't published yet | Page not found, when the storefront has not been published | results/sweep; controls.csv |
| SQD-written-start | /teach/squads | control: Start session, on a session held in writing | A button that opens the squad's chat | Refused: this session is in writing, so it has no call | results/sweep; controls.csv |

- Cause: the page does not ask whether the action applies
- Proposed fix: Hide or relabel them for that kind of record
- Proof of the fix: app

## A115. The search box on every School Network page goes nowhere

**P2** · roles: every role · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| NET-search | /network and its learning, teaching and school homes | control: Search | Schools, people and posts that match | Nothing: typing "Kampala" and pressing Enter changes nothing and asks the server nothing | results/second; controls.csv |

- Cause: NetworkFrame.tsx:192 draws the box with no action
- Proposed fix: Search posts, people and schools the person may see, or take the box out; Edwin chooses
- Proof of the fix: Go, browser

## A14. The learner import hides what is wrong

**P2** · roles: head · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J01e-invalid | /admin/academics | roster: Import Selected | 31/02/2007 and class S9 are refused or need review | Both rows said only "Missing email"; with an email they became Ready and were imported. The birth date was dropped without a word (date_of_birth null) and S9 ignored. | shots/import-bad-rows.png; api/internal/rosterimport/person.go Status |

- Cause: only "Missing email" is said; birth date and unknown class dropped
- Proposed fix: Report every wrong field per row and refuse the row
- Proof of the fix: Go import table test

## A18. People are signed in with an unconfirmed email unless a setting is turned on

**P2** · roles: visitor · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| AUTH01-gate | about:blank | verification: Sign in | No access before the address is confirmed | With REQUIRE_EMAIL_VERIFICATION unset (the default) an unconfirmed account signs in and gets the whole learner home. A production server starts without it and nothing warns. | shots/signin-unconfirmed.png; api/internal/config/config.go |

- Cause: REQUIRE_EMAIL_VERIFICATION is off by default and production starts without it
- Proposed fix: Refuse to start in production without it
- Proof of the fix: Go configuration test

## A20. Signing in again loses the page the person was on, and gives no reason

**P2** · roles: learner; school learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| AUTH11 | /learn/progress | deep link signed out: /learn/subjects/subject-2?tab=exercises&exercise=2 | After signing in the linked page opens | The address becomes /sign-in?key=(removed) and signing in lands on the home page; the link is lost |  |
| AUTH09 | /learn/assignments/:id | the sign-in runs out while typing: answer box; Sign in | Work is kept and the person signs in again to the same place | The work is kept: words typed as the sign-in ran out are held on the device and sent when the assignment is opened again. But the sign-in page gives no reason, and signing in lands on Home, not on the assignment (a signed-out address keeps ?id= but not the page) | shots/expired-work.png |

- Cause: sign-in ignores the return address
- Proposed fix: Return to the page; say that the sign-in ran out
- Proof of the fix: browser

## A24. A teacher is not told that work, a proposal or a review decision is waiting

**P2** · roles: teacher; content reviewer; assigned teacher; headteacher; assigned teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACT-told | /teach/grading?tab=activities | hand-in reaches the teacher: notifications; Assignments header | The teacher is told and the count includes it | No notice for an activity handed in (an assignment gives one); the header says "0 submissions waiting to mark" and Home "Ungraded Work" while one waits; earlier hand-ins can't be opened | shots/tessa-act-mark.png |
| PJ-teacher-told | /teach/grading?tab=projects | a proposal waits: notices | The teacher learns that a proposal waits | No notice, and the page still says "0 submissions waiting to mark"; it is found only by stepping through the teams one by one | shots/pj-teacher-prop.png |
| PUB05 | /library-review | ask for changes: Request Changes | The teacher can read why and correct it | A note is required; the teacher sees Changes Requested, who asked, the date and the note, and Revise sends it back. But no notice reaches the teacher, who has to open Library review to find out |  |
| PUB-told | /library-review | after each decision: none | The teacher is told | No notice for changes asked or approval; the teacher must open Library review to find out |  |
| VID-publish-told | /teach/course-editor | after approval: none | The teacher is told | No notice when the course is approved |  |
| PLN-told | /inbox | scheme waiting, sent back, approved | Each person is told when it is their turn | No notice for any of the three. The head sees "1 waiting" only on the home page | shots/scheme-open.png; shots/lesson-plan.png |

- Cause: no notice for activity hand-ins, project proposals, library or course review; the counter reads assignments only
- Proposed fix: Send them and count all waiting work
- Proof of the fix: Go; browser: header count matches

## A26. A message from a teacher cannot be answered, and a parent cannot start one

**P2** · roles: teacher; linked parent · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| MSG-family | /learners/111 | message the family: Message the family > Send | The parent reads it in Messages and can answer | It arrives as a notification only. Parent Messages is blank with no explanation, no conversation exists, and teachers are listed only after a conversation starts, so the parent can't answer or book a meeting | shots/paula-messages.png |
| PT03 | /admin/timetable | messages: New Message | Write to a teacher and get a reply | "Choose a teacher or school channel" with nobody to choose, though the child has a teacher. A parent can only answer | shots/msg-new.png |

- Cause: no thread is opened; the parent's list has nobody to choose
- Proposed fix: Open a thread; list the child's teachers
- Proof of the fix: Go and browser

## A30. Options in the assignment form do nothing

**P2** · roles: teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ASN-dead-options | /teach/assignments/new | options: AI Originality Check; Enable Peer Review; Show Model Answer; time limit | Each does what it says | Nothing on the server or in analytics reads any of the four; the originality one also offers a guess the brief forbids |  |

- Cause: nothing reads any of the four
- Proposed fix: Remove what nothing reads, with approval; never offer an AI-use guess
- Proof of the fix: jest

## A31. A learner's second attempt hides the first, and quick comments, strategies and expectations are never shown

**P2** · roles: teacher; learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| J06b | /teach/grading/194 | revise and resubmit: Submit assignment | Both attempts are kept and the teacher can see both | Both are kept on the server (MA-00004 says 20%, MA-00005 says 25%); the learner has no way to reopen the first and the teacher sees only the second, with no sign that it is a second attempt | shots/tessa-grade2.png |
| MRK-quick | / | feedback: Quick Comments | The learner reads the quick comment the teacher picked | "Show more working" is saved with the mark and shown on no learner screen; no learner or parent code reads quick_comments | shots/liam-feedback.png |
| MRK-plan | /learn/plan?tab=progress | the teacher sees all the work: marking workspace > Submission, Evidence | Everything the learner handed in can be read | The strategy chosen, the plan's steps and what the learner expected are shown nowhere | shots/tessa-re-mark.png |

- Cause: the answer carries only the latest; no page reads the others
- Proposed fix: Show each attempt and what was kept
- Proof of the fix: Go and browser

## A32. The same mark is worded two ways, by Kenyan bands, in a Ugandan school

**P2** · roles: teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| MRK-label | /teach/grading/194 | words for a mark: grade label | One meaning for one mark | 15/20 is "B (Good)" to the teacher (grading-data.ts:209) and "CBC: Exceeding Expectations, Excellent work" to the learner (judge.go:101, Kenya's bands) in a Ugandan school | shots/tessa-saved.png; shots/liam-feedback.png |

- Cause: grading-data.ts:209 and judge.go:101
- Proposed fix: One wording from the learner's curriculum
- Proof of the fix: Go and jest: 15/20 gives one word for both

## A33. A released mark can change with no reason

**P2** · roles: assigned teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SM09 | /admin/timetable | change a released mark: mark | A reason is asked for and history kept | The old mark is kept in history and the learner and parent are told, but a released mark changes with no reason given; the server accepts it and the page never asks |  |

- Cause: the server accepts it and the page never asks
- Proposed fix: Ask for the reason and refuse without it
- Proof of the fix: Go 400 without a reason

## A34. A late answer is not marked late

**P2** · roles: learner, teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SM03 | /teach/grading/81 | after the deadline: Yes, submit; marking page | Late is marked late by the policy | Accepted, but neither the learner's page nor the teacher's marking page says it was late. No late policy is shown when setting work | shots/late-submitted.png; shots/teacher-late.png |

- Cause: no page says so and no rule is shown
- Proposed fix: Show "Late" to both
- Proof of the fix: Go and browser

## A35. An older piece of work is scored on different criteria from others in its class

**P2** · roles: teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| MRK-criteria | / | same work, two learners: Rubric Breakdown | One assignment is marked by one set of criteria | Sharon's answer is scored on Correctness, Working & Method, Communication, Presentation; Ronald's on Relevance, Accuracy, Coherence, Excellence. Sharon's submission is a seeded one, so check whether real submissions can differ | shots/mark-ronald.png |

- Cause: the seed gives one submission its own rubric
- Proposed fix: Read the assignment's rubric for everyone
- Proof of the fix: Go

## A39. In examination conditions the page still shows prompts and strategies

**P2** · roles: learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACT-exam | /learn/assignments/activity/class-112/229 | exam guidance: Guidance mode: Exam | "No prompts, notes or squad discussion until hand-in" | The server removes the teacher's prompts, then the page shows its own stock prompts and four suggested strategies. Squad discussion is correctly shut | shots/liam-re-plan.png; activity-live.ts stepsOf |

- Cause: the page's stock prompts are not switched off
- Proposed fix: Show none
- Proof of the fix: jest

## A40. Handing in an activity or a paper happens on one press

**P2** · roles: learner; school learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACT-submit | /learn/assignments/activity/class-112/228 | activity submit: Submit (double-clicked) | One hand-in, confirmed first because it is final | One hand-in, but one press sends it at once and "it can no longer be changed"; assignments ask first | shots/liam-act-sent.png |
| PP-submit-blank | /learn/paper | hand in with blanks: Submit Section | It says three are blank and asks first | One press on "Submit Section" ends the only sitting with 3 of 4 blank, with no question |  |

- Cause: no question before the last step
- Proposed fix: Ask first, naming what is blank
- Proof of the fix: browser

## A42. A compulsory follow-up never opened is called completed

**P2** · roles: learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| FUP-done | /learn/assignments/activity/class-112/229 | required practice: Your improvement plan | Practice reads Completed once it is done | The compulsory exercise was never opened, yet it became "Completed" for the learner ("2 of 2 complete") and the teacher when the other task was assessed | follow_up_plan.go:260; shots/tessa-check-done.png |

- Cause: completed when its sibling is assessed
- Proposed fix: Complete each task by its own work
- Proof of the fix: Go

## A44. Squad invitations, asking to join and leaving have no page

**P2** · roles: assigned teacher; school learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SQ02 | /learn/squads/market-percentages-13 | invite | A learner can be invited and is told | The teacher only places learners directly; there is no invitation, and those placed are not told |  |
| SQ03 | /learn/squads/market-percentages-13 | accept or decline | Each is kept; declining costs nothing | No invitation exists to answer |  |
| SQ04 | /learn/squads/market-percentages-13 | discover: Discover Squads | Only their class's squads; one with room can be joined or asked for | Lists only their class's squads, but a squad with room (2 of 3) has no way to ask to join and does not say how, and a full one is not marked full |  |
| SQ05 | /admin/timetable | leave: Squad options | A control exists | Settings, members and report only |  |

- Cause: direct placement only
- Proposed fix: Draw them after the owner's answer on invitations
- Proof of the fix: browser

## A45. A finished practice paper cannot be opened again, has no worked solutions, and gives the wrong size

**P2** · roles: learner; school learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PP-reopen | /learn/past-papers | history: Recent Practice > the finished paper | A finished paper reopens with its answers, mark and solutions | It opens the start page offering a new sitting; after a reload the marked paper can't be seen again. The subject page does not say it was sat. | shots/liam-mock-reload.png |
| PP-solution | /learn/past-papers | solution: Explanation tab | A worked solution | "Step-by-step solution" is an empty heading: all 4 questions of paper 2 have no steps | shots/liam-mock-q3.png |
| PP-marks | /learn/past-papers | list: Past Papers table | The marks shown are the paper's | Listed as 100 marks and 2 h 30 min; the paper holds 4 questions of 1 mark | shots/liam-past-papers.png |
| PP04 | / | timed mock: Flag for Review; Next | Kept | Moving between questions keeps the answers and the flag while the page stays open; after a reload the flag on question 1 is gone |  |
| PP-withdrawn | /learn/past-papers | the paper was withdrawn while the learner was in it: UCE Physics 2022 – P1, In progress, 42% | The answers so far open, or the page says the paper was withdrawn | "We don't have that practice paper." The answers cannot be reached, and the list still says In progress | api/db/queries/practice_papers.sql:23 |

- Cause: no address for a marked sitting; steps empty; header fixed
- Proposed fix: Open the marked sitting; write the steps; count from the questions
- Proof of the fix: Go and browser

## A47. Papers are labelled UNEB, and offered to the wrong year

**P2** · roles: school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PP-label | /messages | list: Board | Maple practice, never as the board's paper | The Board column says UNEB and the title "UCE Mathematics 2025"; only the small words "Sample paper" tell the truth. A Senior 1 learner is offered two UCE papers and no S1 ones | shots/pp-list.png |
| PLAN-uneb-words | /learn/plan?tab=recs | words: Practise with past papers | Maple practice, never named as UNEB's | "Real UNEB questions with solutions"; the papers are Maple's own samples | shots/pr8.png |

- Cause: board column shows UNEB; no filter by level
- Proposed fix: Label as Maple practice; show the learner's level
- Proof of the fix: jest and Go

## A50. The live class page says LIVE early and counts people who are not there

**P2** · roles: assigned teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VID-host | /learn/applications | host page: /teach/host | Says who is really there | Says LIVE before the start, and "3 students" with microphones on when one had joined. The question before ending is not marked as a dialog |  |

- Cause: sample figures in the host view
- Proposed fix: Read attendance
- Proof of the fix: jest

## A51. A video lesson forgets where it stopped, is not counted by the course, and says nothing when it cannot load

**P2** · roles: school learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VID03 | /learn/lesson?id=112 | resume and finish: Play; leave; Play; watch to the end | Starts where it stopped; the lesson counts as finished; no mastery | The page shows 1:40 when reopened but plays from 0:01. Finishing is saved and gives no mastery, as it should | shots/vid-end.png |
| VID-course | /learn/lesson?id=112 | course: My Course progress | A finished video lesson counts in the course | The course still shows it as not started, because it counts attendance and never reads what was watched | shots/course-m12.png |
| VID-play | /learn/lesson?id=112 | player: the large Play button | Plays | Loads the video but leaves it paused; a second press on the small Play starts it |  |
| VID-broken | /learn/lesson?id=112 | a recording that cannot load: Play | Says it cannot be played and what to do | Stays at its place with no message | shots/vid-99.png |

- Cause: player ignores the kept place; course/course.go:229 counts attendance
- Proposed fix: Start at the kept place; count watching; show an error
- Proof of the fix: browser

## A52. A course has no Next or Previous, and Continue opens an empty course

**P2** · roles: school learner; learner · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SUBJ04 | /learn/lesson?id=112 | course order: Continue Lesson, then Continue learning | The next lesson in the course; back returns to the course | There is no Next or Previous. After module 1's lesson the only onward link is Circle Properties, module 13, and Back goes to Videos, not the course. The course says 17% beside "7 lessons completed" of 19 without saying it counts minutes | shots/lesson-cont.png |
| AUTH10 | / | home cards: all 17 cards and links | Each opens the record it names | 16 open the right page. Continue Learning opens the empty "S1" stream course with 0 lessons, not the learner's last work | shots/continue-learning.png |

- Cause: no link between lessons; stream class chosen
- Proposed fix: Add them; open the last work
- Proof of the fix: browser

## A54. A course can go live blank, or change after approval, unchecked

**P2** · roles: assigned teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VID-publish-blank | /teach/course-editor | publish: Publish Subject | Asks for the title, curriculum and subject first | A course still called "New subject", with no curriculum or subject, goes for review and is approved |  |
| VID-publish-after | /teach/course-editor | change an approved course: Save setup; Publish Subject | Changes are checked again or limited | A new title, description, curriculum and subject go live at once with no second check |  |

- Cause: publish.go checks no fields; later edits skip review
- Proposed fix: Require title, subject and level; send changes back to review
- Proof of the fix: Go

## A55. The library leaves out most items, and its links and counts are wrong

**P2** · roles: learner; school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| LIB01 | /learn/subjects/mathematics | counts: subject tiles | Counts equal the scoped query | Mathematics says 1,340 resources; the database holds 6 published, 1 with a file. The figure is a sample row in library_subject_brought_forward, added on top of the real count for every reader | api/internal/library/shelf.go:132 |
| LIB02 | /learn/subjects/mathematics | shelves: More in <shelf> | Each arrow moves and stops at its end | All six cards already fit at 1440, so each arrow moves one pixel, stays enabled, and there is no arrow back |  |
| LIB03 | /learn/subjects/mathematics | shelves: View All (Recommended, Popular, New Arrivals, My Library, Continue Reading, Completed, My Subjects) | Each opens that shelf's list | Seven View All links have no address and change nothing when pressed; the two for subjects open Subjects | scratch run va.js |
| LIB04 | /learn/subjects/mathematics | filters: Senior 1 | Results match and the address keeps them | Results change (6), but the address stays /learn/library, so a refresh, Back or a shared link loses the choice |  |
| LIB06 | /learn/library | see every item: View All; shelves | No repeats or gaps | The server's two pages hold 39 different items, but the page shows 16 cards (one twice) and has no way to page on: 22 titles are found only by searching or filtering, because View All does nothing | shots/lib-covers.png |
| LIB-card-label | /learn/library | card at laptop width: subject chip; kind | Whole words and the right kind | "Mathematics" breaks in two inside its chip, and a worksheet is labelled Practice Paper | shots/lib-covers.png |
| LIB-level | /learn/library | library home on a phone: Browse by Level | Opens on the learner's own level | Opens on Senior 3 | shots/liam-lib-phone.png |
| LIB-continue | /learn/library | continue reading: Library > Continue | A started book a teacher set is listed to continue, and as set work | GET /library/continue/ returns 0 while the book is at page 6; the Library page names it nowhere. Query ContinueLearning (api/db/queries/library.sql:237) leaves out private items set to the learner. GET /library/assigned/ has it with required false though the teacher made it required. | shots/liam-lib.png |

- Cause: page 2 never read; View All has no address; sample counts added
- Proposed fix: Rerun after the redesigned library (PR 66) merges
- Proof of the fix: browser

## A56. The reader's tools column covers its last buttons

**P2** · roles: learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| READ-toolbar | / | toolbar at 1024: Mark as Completed; Full-width reading | Every reader control is reachable | Both are pushed under the tools column; a sliver of the button shows at the right edge | shots/reader.png |

- Cause: fixed width
- Proposed fix: Let the bar wrap
- Proof of the fix: browser at 1440 and 1024

## A57. A teacher's upload keeps no subject, level, versions or sharing, and removing it warns nobody

**P2** · roles: teacher; assigned teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PUB01 | / | upload: Upload Files | Title, subject and level kept | The form asks for a title, a type and a cover only, with a blank gap where more would be; no subject or level, so both stay empty. The title typed is not kept: the file is listed as good.pdf | shots/teach-upload.png |
| PUB02 | / | wrong files: program, empty, same name | Refused or numbered, with the reason | A program is refused with the reason. An empty file is refused with "Choose a file to upload." though one was chosen. The same file twice gives two entries both named good.pdf |  |
| PUB08 | /learn/applications | teacher library: Versions | A new version replaces the file | The Versions tab repeats the details |  |
| PUB-share-tab | /teach/library | teacher library: Share tab | Share gives the file to a class or leads to where it can be | The Share tab repeats the details, and nothing on the page points to Library review; the item list there also repeats titles with no date, so two uploads can’t be told apart |  |
| PUB09 | /teach/library | withdraw: Move to Trash; Restore | It stops opening and the learner is told why | It stops at once and comes back on Restore. But the teacher isn't warned a class has it as required work, the learner is told nothing, and its address says "We couldn't find that book". An approved item given as a web address can't be withdrawn by its teacher at all, and no page can take a file back from one class |  |

- Cause: the form and tabs do not ask or show them
- Proposed fix: Draw them
- Proof of the fix: Go and browser

## A61. A payment, or a failed one, tells nobody

**P2** · roles: school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACC-pay-told | /learn/billing | after a payment: none | The learner is told it went through or failed | No notice for either; the failed one shows nowhere on the page |  |

- Cause: no notice
- Proposed fix: Send both
- Proof of the fix: Go

## A62. The server does not hold back paid work

**P2** · roles: school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACC-server | API | the server's own check: none | The server decides what a plan opens | With the plan ended the server still sends papers, lessons and the course; only the page holds them back |  |

- Cause: only the page checks the plan
- Proposed fix: Check on the server too
- Proof of the fix: Go: 402 for papers, lessons and courses

## A72. After leaving, a learner's marked work and its feedback no longer open

**P2** · roles: learner, teacher, head; learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| WDR-history | /admin/report-cards | withdrawal: marked work; report cards | The learner keeps reading own marked work; staff can still reach the archived record | Stella's marked activity and its feedback no longer open for Stella ("That subject isn't one of yours"); it vanishes from the teacher's marking list, and the published card from the school's page (3 to 2) |  |
| SUBJ-key | /learn/library/a3c84600-0c2d-4701-b4b6-f2697eb59f38 | deep links: saved subject and activity links | A link that opened before still opens after the school adds the learner to a class | /learn/subjects/subject-2 and /learn/assignments/activity/subject-2/228 answer "That subject isn't one of yours" once the learner has a class for the subject; only class-112 works | observed 25 Dec 2026 |

- Cause: the subject check needs a current class
- Proposed fix: Let past work open for the learner, their former teacher and the school
- Proof of the fix: Go

## A75. A signed-in parent is shown the public digest page

**P2** · roles: linked parent · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PT02 | /admin/timetable | digest: /digest | The digest, with the same figures as Progress | A signed-in parent is shown the public page asking them to sign in or find their link | shots/digest.png |

- Cause: the route does not look for a session
- Proposed fix: Show their digest
- Proof of the fix: browser

## A79. "8,000" is refused as an answer

**P2** · roles: indep · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| IND-comma | /learn/library?subject=2 | practice: Your answer, in UGX; Check my work | 8,000 is read as 8000 | "8,000" is refused with "Answer question 3 before you check your work", though the question itself writes UGX 45,000. "8000" is accepted | shots/ivy-exercise-comma.png |

- Cause: number check
- Proposed fix: Accept separators
- Proof of the fix: jest and Go

## A80. Notifications open the wrong page, and the school bell says 0

**P2** · roles: head; teacher; parent; authorised platform administrator; independent tutor; squad teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ADJ-bell-school | / | unread count: Notifications bell | The bell shows 1 | GET /inbox/summary/ answers {"unread":1}; the dashboard bell is labelled "Notifications, 0 unread" with no dot, while /inbox shows the unread notice | shots/head-bell.png |
| ADJ-notice-teacher | /inbox | notices to act on: A learner reported a problem in a study squad; Liam can't come today | Open the report and the absence | The squad report opens the teacher's home and the absence opens the heatmap, which is empty for this teacher; neither shows what was reported |  |
| ADJ-notice-parent | /inbox | a message from the teacher: A message from Tessa Nakimuli (S1) | Opens the message | Opens the home page |  |
| CUR-task-link | /inbox | the notice of a request: Maple asks you for notes | Opens the request | Opens the Digital Library, where nothing shows it. The request is on Library review, which no menu or link reaches | shots/tutor-task.png |
| SQD-notice-404 | /inbox | a learner reports unkind language or a link waits: the notice "A learner reported a problem in a study squad" | Opens the squad's review queue | Opens /teach, which is not a page: "Page not found", drawn as if signed out. The same address is on notices for a booked tutoring lesson, a lesson starting now and a bootcamp enrolment | shots/squad-notice-404.png; api/internal/squadchat/cases.go:53; tutoring/times.go:482; tutoring/payments.go:225; bootcamps/bootcamps.go:191 |

- Cause: links to home pages; label reads a different count
- Proposed fix: Link the record; one count
- Proof of the fix: Go and jest

## A81. A learner's approved network post is not shown to them, and no one is told

**P2** · roles: school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ADJ-net-lost | /network | find the approved post: For You; Learners | The post appears | The server sends the approved post, but the home feed drops it (live-feed.ts:30) and leaves it to My Network, whose four tabs do not show it. A learner who posts never sees the post, and the Learners tab is always empty, with no words to say so | shots/net-learners.png |
| ADJ-net-told | /network | after reporting; after a decision: report reasons | The reporter is thanked; the writer is told the decision | The report closes with no word; the writer gets no notice when a post is approved or hidden, though the hide box says "the owner sees it" |  |

- Cause: live-feed.ts:26-33 drops it
- Proposed fix: Keep it; send the notices
- Proof of the fix: jest and Go

## A82. Explore's cards open general lists

**P2** · roles: school learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ADJ01 | /learn/explore | Most Popular: each card | Opens what it names | Cards open a general list, not the item: "S3 Mathematics: Quadratic Equations & Functions" opens the subject list and "UNEB UCE Chemistry Past Papers" the past papers page. The category tiles only filter this page | shots/adj-learn-explore.png |

- Cause: fixed links
- Proposed fix: Open the item
- Proof of the fix: jest

## A83. A project can be changed after it is assessed

**P2** · roles: teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PJ-after | / | after assessment: Accept, Ask for More on a milestone | Closed, or a correction with a reason | The buttons stay on after the project is assessed and a milestone's state can still be changed with no reason | shots/unassigned-accepts.png |

- Cause: no lock
- Proposed fix: Lock, or ask for a reason
- Proof of the fix: Go

## A84. Controls with no name for a screen reader

**P2** · roles: teacher; assigned teacher; independent tutor; authorised platform administrator; every role · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| A11Y-teachlib | /teach/class-spaces | teacher library: 28 controls | Every control is announced as a button | 28 focusable controls on /teach/library have no role: Upload Files, New Folder, Trash, Open, Share, Download, Filter, category tiles… | driver controls() NOROLE |
| SR-register-names | /admin/timetable | register: every button and tab | Usable with a keyboard and screen reader | Save Changes, tabs, filters and status cells have no role or name; the S1 class is titled "O-Level Mathematics" and the time reads 2:45 PM to 2:45 PM | shots/reg.png |
| TUT-verify-controls | /teach/verification | keyboard and screen reader: every upload box, the confirmation, Submit for Verification, View Guide, Contact Support | Each is a button or checkbox with its state | None has a role, so a screen reader reads them as plain text | shots/verification-after.png |
| CUR-cell-names | /command/alignment | screen reader: the cells of the coverage table | Each names its topic | Every topic's cells have the same names, such as "Notes: Missing", fourteen times | shots/coverage-matrix.png |
| ATT-names | /teach/attendance | marking attendance: status cells, tick boxes, row menus, tabs, Cancel, Update | Each has a role and a name a screen reader can use | None has a role: 40 or so controls are read as plain text, so attendance cannot be marked by keyboard or screen reader | results/sweep |
| A11Y-axe | see accessibility.csv | reading: axe, WCAG 2.0 to 2.2 A and AA | Nothing critical or serious | 100 page results with something serious or worse: tabs outside a tab list (Classes, Storefront, Course), a notes box and a button with no name, lists with no items, names that differ from the words shown on 53, and faint text on 21 | accessibility.csv |

- Cause: no role or label
- Proposed fix: Name them
- Proof of the fix: axe

## A85. Layout breaks at some laptop and phone widths

**P2** · roles: school learner; indep; learner; every role · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| VIS-network-1024 | /network | layout: hero; composer | Readable | The hero's text runs under its six cards, whose labels are cut and overlap; the writing box shrinks to an empty square and Post runs under the next column | shots/net-learners.png |
| IND-setup | /learn/library?subject=2 | first set-up: Electives | All choices readable | At 1440 the second row of electives falls outside its card and "Others" sits half under the Continue button | shots/ivy-electives.png |
| SUBJ08 | /learn/assignments/activity/class-112/229 | phone: tab row | Same records, no sideways scroll, all reachable | No sideways page scroll, but the open tab is off-screen in the tab row and nothing shows the row scrolls | shots/phone-subject.png |
| LAY-phone-cut | see accessibility.csv | reading: Save Changes on Teacher Storefront; the My Classes heading, view and sort on Classes; My Sessions on the counsellor page; Compare on Exams | Everything is on the screen or can be scrolled to | Each is past the right edge and nothing scrolls to it: Save Changes on the storefront, the whole My Classes heading row, My Sessions. Words on Classes and Scholarships are squeezed to a letter or a word a line | accessibility.csv; results/looks/shots |
| VIS-paper-title | /learn/paper | comparison: the line under the title | It can be read | It runs behind the clock and onto Section A | visual-parity.csv; results/parity/pictures |

- Cause: fixed columns
- Proposed fix: Let them wrap
- Proof of the fix: browser at 1024 and 1440

## A87. A teacher can open another teacher's assignment in the same school

**P2** · roles: unassigned teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PERM-assignment-read | 200 | open another teacher's assignment: GET assessments/assessment/{id} | Refused | Given in full | results/permissions.json; results/permissions-bodies.json |

- Cause: the assessment route asks only for the school
- Proposed fix: Require the class or leadership
- Proof of the fix: Go

## A90. "Create Scheme of Work" and "Create Lesson Plan" open other pages

**P2** · roles: assigned teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| PLN-shortcuts | /teach/class-spaces | Planning tab: Create Scheme of Work; Create Lesson Plan | The form each names | The first opens the curriculum list at Primary 4; the second opens Subject Studio's "Create a New Subject". The working button is New Scheme of Work above them | shots/scheme-open.png; shots/lesson-plan.png |

- Cause: links to /curriculum and /teach/studio
- Proposed fix: Open the forms they name
- Proof of the fix: browser

## A91. Attendance can be saved for a meeting that has not happened

**P2** · roles: patron · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| COC-future | /teach/class-spaces | take attendance: Save Attendance | A meeting that has not happened is refused | Attendance is saved for 3 Feb 2027, five weeks ahead | shots/co-patron.png; shots/co-open.png |

- Cause: no check on the date
- Proposed fix: Refuse a future date
- Proof of the fix: Go

## A93. Maple's curriculum pages call things covered that are not

**P2** · roles: authorised platform administrator · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| CUR-no-topics-covered | /command/alignment | subjects with no topics: Development; Gaps | A subject with no topics or outcomes recorded is not called covered | Development says "No gaps, Covered" for 24 of S1's 26 subjects, such as English and Chemistry, while Coverage says "No topics recorded yet" for the same ones | shots/alignment-Development.png; shots/alignment-Coverage.png |
| CUR-covered-word | /command/alignment | what counts as covered: Coverage | An outcome with nothing to teach or practise it is not called covered | One assessment item is enough: outcomes with "0 resources, 0 practice, 1 assessment" read "Covered", so S1 shows 68 of 96 covered while Mathematics has 4 of 69 outcomes taught and 3 practised | shots/coverage-matrix.png |

- Cause: Development treats a subject with no topics as having no gaps; one assessment item makes an outcome covered
- Proposed fix: Say "No topics yet"; count an outcome as covered only when something teaches it, practises it and assesses it
- Proof of the fix: Go and jest: English S1 reads "No topics yet"; an outcome with one assessment item is not in the covered total

## A94. A library item approved for its class, topic and outcomes is still "not mapped, Unverified" in the curriculum review

**P2** · roles: authorised platform administrator; independent tutor · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| CUR-two-records | /command/alignment | an item approved by all nine checks: Resources | Its approved class, topic and outcomes show in the curriculum review | Reads "not mapped, Unverified" although the same reviewer has just confirmed its class, topic and outcomes, so the work must be done twice | shots/content-closed.png |

- Cause: the library's placement and review are kept apart from resource_alignments
- Proposed fix: Carry the approved placement and reviewer into the alignment record
- Proof of the fix: Go: approving a placed item leaves it mapped to the same outcomes

## A95. The tutor application takes subject names Maple cannot match, and two of its messages are wrong

**P2** · roles: independent tutor; authorised platform administrator; independent tutor · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| TUT-subject-names | /teachers/apply | choose subjects: Search and select subjects | The names of the curriculum | Offers Core, Essential, Principal and Subsidiary Mathematics beside Mathematics, and any typed word. Only an exact "Mathematics" makes the tutor someone Maple can ask, and nothing says so | shots/apply-3.png |
| TUT-phone-code | /teachers/apply | number typed, no dialling code: Dialling code | Says the dialling code is missing | Says "add your phone number" though a number is there | shots/apply-3.png |
| TUT-after-approval | /teach/verification | after approval: Upload Degree Certificate; Submit for Verification | Closed, or says how to change an approved paper | The boxes stay open; an upload is refused with "Your application has been submitted, so it can't be changed while Maple reviews it", though Maple has approved it | shots/verification-after.png |

- Cause: the list mixes exam names with curriculum subjects and takes any typed word; the phone check names the number when the code is missing; the refusal after approval says it is being reviewed
- Proposed fix: Offer the curriculum's subjects and map the older names; name the dialling code; close the boxes once approved
- Proof of the fix: Go and jest: a tutor who chose Core Mathematics is offered for Mathematics

## A96. Book report, Video-based activity and Past-paper practice have no place to choose the book, the video or the paper

**P2** · roles: assigned teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ACT-source-types | /teach/assignments/new?type=integration | choose the kind of activity: Activity type: Book report, Video-based activity, Past-paper practice | Each asks which book and pages, which video or which paper | The form is the same as for any activity: six tabs and no place to choose the book, the video or the paper, although the server keeps a book, its chapter and its pages | shots/form-Book.png; shots/form-Video-based.png; shots/form-Past-paper.png |

- Cause: no source field on the form, though the server keeps a book, chapter and pages
- Proposed fix: Add the source to the Details tab; refuse to publish without it
- Proof of the fix: Go and browser: a book report with no book is refused; with one, the learner opens it at its pages

## A98. On the teacher's Attendance page nine side items and three tabs open nothing, and Play plays nothing

**P2** · roles: assigned teacher · draw first

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ATT-nav | /teach/attendance | after a class: Class Overview, Recording & Chapters, Student Feedback, Quiz Results, Chat & Questions, Resources Shared, Class Analytics, Manage Students, Session Settings; the tabs Engagement Analytics, Participation Details, Notes & Follow-up | Each opens what it names | Only the highlight moves. The same register stays, word for word, under all twelve | shots/attendance-quiz.png |
| ATT-play | /teach/attendance | no recording: Play the class recording | Says there is no recording yet | Shows a player reading 0:00 / 1:00:00 for a 40-minute class, and Play does nothing | shots/attendance-quiz.png |

- Cause: AttendanceViews.tsx:292,329 only move the highlight; no recording is not said
- Proposed fix: Open what each names from the class's records; say there is no recording yet
- Proof of the fix: jest and browser: each opens its own content

## A99. A teacher cannot preview a course or a lesson

**P2** · roles: assigned teacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SUBJ-preview | /teach/course-editor | before publishing: Preview Subject; Preview as a learner; Preview in Studio | Shows the course or lesson as a learner will see it | "Your course didn’t load. Courses are for learners." A teacher can never see a preview | shots/preview-refused.png |

- Cause: Preview opens the learner's address, which refuses teachers
- Proposed fix: Let the course's own teacher read it in preview, marked as a preview
- Proof of the fix: Go and browser

## A109. A deployment not given the API's address when it runs shows a broken picture on the consent page

**P3** · roles: visitor · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SETUP-ssr-address | /guardian-consent | comparison: the heading picture | It shows | Broken: the served page asks localhost:8080 for it, because the web server was not told the address when it was started, and the set-up steps do not say to | visual-parity.csv; results/parity/pictures |

- Cause: the web server draws pages itself and falls back to localhost:8080; docs/production-setup.md doesn't mention it
- Proposed fix: Fix the address into the build, or name the setting in the set-up steps
- Proof of the fix: build check

## A114. A button that can do nothing neither looks off nor says why

**P3** · roles: every role · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| CTL-silent | see controls.csv | control: Add, Send, Next page, Next student, a fourth elective and choosers with one choice | A button that cannot act looks off, or says why | Nothing happens and nothing is said | results/second; controls.csv |

- Cause: the press returns early with no message: an empty box, one page, one choice, or the limit reached
- Proposed fix: Turn it off, or say what is missing
- Proof of the fix: jest

## A21. Sign-up shows one error at a time, away from its field

**P3** · roles: visitor · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| AUTH04 | /sign-up | validation: Create Account | Each error is beside its field and what was typed is kept | Every wrong value is refused in the page with the right words, nothing is sent and values are kept; but one message at a time under the password, whatever field is wrong; focus does not move and the field is not marked invalid (no aria-invalid) | shots/signup-errors.png |

- Cause: SignUpCard.tsx:182
- Proposed fix: Show each error by its field and focus the first
- Proof of the fix: jest

## A86. Small faults in subjects and answers

**P3** · roles: learner; school learner; headteacher; several; signed-in learner · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| SUBJ02 | /learn/assignments/activity/class-112/229 | tabs: each tab | Each lists the subject's own records and the count matches | All eight tabs and ten kinds open their own records (projects 2 + activities 16 = 18), but "Assessments: 3" opens a page headed "(2)", and Topics & Terms promises "structured A4 reading notes" where the topic page has outcomes and a syllabus reference only | shots/topic-1.png |
| AE05 | /messages | scan: Upload photos | Six kept, the seventh refused (the brief) | Seven kept as one PDF; no page limit is stated or applied | shots/ae-seven.png |
| AE07 | /messages | viva: Start, Stop, Play, Record again, Remove | Also pause and resume | All work and are saved, but a recording can't be paused. The limit is 120 seconds here while the teacher's form says a 60-second viva | shots/ae-rec.png |
| AE12 | /messages | code: Code tab | Offered only where the work allows it, and it runs | Offered on Mathematics homework that asks for none; it says it does not run code | shots/ae-code.png |
| FB07 | /messages | ask and book: Open chat; Book live class | Each reaches the right place | Chat opens with the marking teacher. Book live class only opens the list of classes, not a booking |  |
| SR-cover | /admin/timetable | cover: Find Substitute, Assign | Cover for a lesson to come; the teacher is told | A free teacher is found and told, but cover was given for Monday 28 December on Wednesday the 30th | shots/tt-cover.png |
| PLN-nonote | /curriculum?scheme=1 | ask for changes with no note: Request Changes | A message saying the note is needed | Nothing happens and nothing is said beside the button | shots/scheme-open.png; shots/lesson-plan.png |
| COC-patron-search | /admin/academics | choose a patron: Add a patron | The choice is confirmed | After choosing Tessa the box says "No one on the school's staff matches Tessa" | shots/co-patron.png; shots/co-open.png |
| WORDS-misleading | several | reading: words on the page | Words that match the record | "6-digit code" for an 8-character code; the parent's home is written to the child ("Here is how your learning is going"); praise with nothing to praise ("All doing well", "All on track" with no learners); "Record viva" where the viva is off; academic year 2026 beside 2027; an internal code (s1-math-13-b) shown to a learner; "Missing email" for a wrong one | fixtures/README.md |
| NAV-unmatched | /command/users and any unknown address | a wrong address: the page | Maple's own Page not found, with the menu | The framework's "Unmatched Route" page with a Sitemap link and no Maple menu | iPhone and web |

- Cause: see cases
- Proposed fix: See cases
- Proof of the fix: jest

## A88. Buttons that open the list already on the screen do nothing

**P3** · roles: school learner; school learner; linked parent · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| LIVE-all-links | /learn/live?tab=tutor; ?tab=bootcamp | links beside a list: See All; View All | The full list opens | Pressing changes nothing: each chooses the tab that is already open | tools/sweep.mjs; repeated by hand on 30 Dec |
| ADJ-same-list | /learn/careers; /family/academics?tab=grades | buttons that open the list already open: Search Scholarships; View All Deadlines; Find a Community; Career Groups; Browse Events; View All: Annotated Feedback | Goes to the list, or is not offered there | Each only resets the tab and filters it is already on, so nothing changes on the screen | mobile/src/features/learner/careers/CompassScholarships.tsx:276 |

- Cause: live.tsx: the link chooses the tab that is open
- Proposed fix: Open the full list
- Proof of the fix: browser

## A97. The school's "Learner arrangements" row does not open the arrangements

**P3** · roles: headteacher · no new control

| Case | Where | What was done | Expected | What happened | Evidence |
| --- | --- | --- | --- | --- | --- |
| ARR-row | / | Learner arrangements row: Learner arrangements | Opens the arrangements | Opens Academic Structure with nothing said; arrangements are three presses further, behind Map Subject | shots/arrange.png; shots/arrange2.png |

- Cause: SchoolCurriculumCard.tsx links to /admin/academics only
- Proposed fix: Open the arrangements from the row
- Proof of the fix: browser
