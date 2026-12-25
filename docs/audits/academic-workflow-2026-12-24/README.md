# Academic workflow audit, 24 December 2026

Edwin's brief of 24 December 2026 asked for the academic workflow to be audited end to end (curriculum, lesson,
prior knowledge, activities, marking, recording, analytics, Progress and Skill Tree, recommendations, reassessment
and enrichment) with no fixes until the findings and the fix plan were written.

The report is a living document: "Maple academic workflow audit: findings and fix plan",
https://claude.ai/artifact/3Yvis17ZnbwYeuFaonqxw9. It holds the decision, the workflow box by box, the 55 findings,
the register of the brief's 25 checks, the fix plan and the end-to-end test plan.

Later on 24 December Edwin replaced the brief and its diagram with an expanded edition that adds Study Squads
(a Collaborate stage, section 7A, a second journey, checks S01 to S18 and a Study Squad evidence pack). Everything
else in it is word for word the first brief, so the 55 findings stand. The additions were audited the same way,
with no fixes: 19 more findings (F-56 to F-74) and the 18 checks (2 pass, 13 fail, 3 blocked for want of a
Microsoft Teams test tenant). The report holds them in "Study Squads and group work", with stage 1b and stage 10 of
the fix plan and the second journey as a test.

## What is here

- `findings-notes.md`: the working notes as they were recorded, finding by finding, with the routes, records and
  code each one rests on. People in them are the design seeder's synthetic accounts.
- `findings-squads.md`: the Study Squads notes: what exists, findings F-56 to F-74, the second journey as it was run on
  a project team, the 20-mark fixture, the S01 to S18 register and the records the run left on the audit database.
- `fixes-squads.md`: what was put right for Study Squads and group work on 25 December, and where S01 to S18 stand now.
- `register.md`: the brief's 25 checks run again on 25 December, one row each, with what is left and whose it is.
- `load-test.md`: a thousand learners at once, before and after.
- `journeys.md` and `journeys/`: the brief's two learning journeys, what was checked at each step, and the scripts that
  run them again.
- `study-squads/`: the scripts that ran the second journey step by step as seeded people (`journey2_a.py` to
  `journey2_g.py`; they use a small helper that signs in from a local file and is not kept here), and
  `message-rule-check.js`, the app's squad message rule run on mathematics and ordinary sentences.
- `curriculum-matrix.txt`: one row for each class and subject from Primary 4 to Senior 6, counted on a copy of the
  audit database with the three Uganda syllabus sets imported by `api/cmd/curriculum-import`.
- `open-pages.mjs`: the script that opened the real web app's pages as a seeded person and saved each page's text,
  a screenshot, failed requests and console errors. It is given a file holding a refresh token and prints no secret.

## How it was run

- Build: branch `claude/project-thread-5cl7fv` at `bca4371b`, migration 00373, analytics engine
  `python-deterministic-v1`.
- A fresh local database built by `api/cmd/seed-design`, this branch's Go API and the Python analytics service on
  spare local ports, email written to the log and payments in sandbox mode. Nothing touched `maple_design`,
  production or a real recipient.
- Every check was run as a seeded person through the API, and the main pages were then opened in the real web app
  in Chrome at 1280 and 390 pixels wide.
- The Study Squads part ran on the same database at `db289001`, migration 00374, after the four stop-release fixes
  of stage 1. Two checks needed a learner to have left a class: the enrolment was changed on the audit database and
  put back by the same script.
- Not run: the iPhone and Android apps, offline use, keyboard and screen reader checks, and load testing.

## Stage 2: assignments, rubrics and marks

The findings above keep what was seen on 24 December. What has been put right since:

- **F-06, 25 December.** An assignment keeps its topic, school term, learning outcomes and rubric as records
  (`00401_assessment_alignment.sql`, `internal/learning/alignment.go`). The term is the one its due date falls in, by
  the calendar of the one school its classes belong to, and none where they are not all one school's. An outcome of
  another topic, weights that do not total 100, or a criterion tied to an outcome the work doesn't have is refused and
  nothing is saved. Work set earlier was read across from its form where what it held was sound.
- **F-08, 25 December.** The teacher marks against the rubric they wrote, the learner reads it from their workspace
  before handing in, and the feedback lists its criteria, all from `internal/workrubric`. Marks must cover every
  criterion, stay within what each carries and add up to the score. Work marked earlier under RACE or the general
  rubric keeps those criteria. Work with no rubric of its own is marked as before.
- **F-11, F-35 and F-09, 25 December.** The mark that counts stays in `grading_graderecord`; the database itself moves
  what it replaces to `mark_history` (`00402_mark_history.sql`) with who gave it, when and why. Marks for one hand-in are
  saved one at a time, the same mark sent again changes nothing and tells nobody, and a page that read an older mark is
  told so instead of replacing the newer one. A mark can be kept as a draft that only the teacher sees, finished, and
  released with the rest of the class. The queue holds how many learners the work reaches and who has not handed in.
  A mark's event for the analytics is now kept with the mark or not at all, where its failure used to be ignored; what
  the analytics do with it is F-10, fixed in 3.1.
- **2.4, 25 December.** Marking an assignment can now say how a learner stands on a learning outcome: the teacher sets a
  level on a criterion that assesses that outcome (`levels`, `00403_assignment_levels.sql`), and when the mark counts the
  level joins the learner's competency evidence beside that of their Activities of Integration. A score never sets one, a
  draft's level counts only once released, a correction replaces the evidence and keeps the earlier record, and a page
  that says nothing of levels leaves them as they were. The learner's progress opens the assignment behind a level.
- **2.5 (F-33), 25 December.** When a teacher assesses, returns or corrects an Activity of Integration, a practical or a
  project, the learner and their approved parents get a notice in the same transaction (`internal/activities/notices.go`).
  Returning a project's final report tells every member. The learner's notice opens the work, the parent's opens that
  child's Skill Tree, and neither carries a level, a mark or the reason for a correction. Pressed in a browser as a
  learner and as a parent. Still silent: being put in a group, a project being set, and a reviewed proposal or milestone
  (F-70, stage 10).
- Waiting for a design: where the marking page keeps a draft, releases a class, asks why a mark changes, shows the
  earlier marks, lists who has not handed in, and sets a level on a criterion that assesses an outcome. Until it asks, a
  changed mark is saved without a reason and says so.
- Still open here: the form has no place yet to tie a criterion to a learning outcome (a new control, so it needs a
  design). Setting a level on an outcome, once missing here, was built in 2.4.
- **F-13 and F-43, 25 December.** The rubric's lines now show (2.1, 2.2). Two parts stay. The level beside the mark, "CBC:
  Meeting Expectations", follows the percentage by the bands Kenya's KNEC sets, for Ugandan work too; Edwin's approved
  picture shows it, so it needs their decision and nothing was changed. A next step chosen from the learner's own gaps
  belongs to the one loop of recommendations (stage 5).

## Stage 3: the analytics

- **3.1 (F-10, F-32), 25 December.** A marked assignment updates the learner's Skill Tree with nobody opening it. The
  mark's event now only says that something changed: the dispatcher works the learner's mastery out again from their
  records, so an event sent twice, late or out of order cannot bring an old mark back, and a mark changed while its event
  is being worked on is taken up by the next pass. An event the analytics could not take is tried again after 15 seconds,
  then twice as long each time up to five minutes, for as long as it takes (`00404_analytics_retries.sql`); only one that
  Python refuses is set aside, with the reason. When marks have waited over ten minutes, one incident, "Marks are waiting
  to update learners' progress", opens on System Operations and closes itself once they are through. Checked against the
  real service: marked with Python stopped, the event waited and the incident opened; with Python back, the Skill Tree
  changed and the incident closed.
- **3.2 (F-31), 25 December.** Every change of a learner's mastery is now kept once in `learner_mastery_history`, where
  nothing used to write. A first calculation that reads old work dates the change by that work, so it doesn't count as
  mastered this week or this term; a late mark, a correction or a new policy is dated when it happens. An earlier term's
  "skills mastered" counts what the monthly report names: outcomes first demonstrated in it, and engine skills only on a
  topic with no outcomes. What was mastered before 25 December has no history, and none was made up. How outcomes and
  the engine's own reading come together on the Skill Tree is F-12.
- **3.3 (F-22), 25 December.** The Skill Tree counts a learner's first try at an exercise and their first sitting of a past
  paper. Handing either in shows the answers, so a later one is practice and stays on Progress as practice. A score a
  learner gave themselves against a model answer is not counted as independently passed. Another exercise on the topic
  is how a learner who missed the first one shows it.
- **3.4 (F-12), 25 December.** The Skill Tree's engine now receives:
  - the work really published for the learner on each topic, in place of "2, 2 and 2 published" for every topic. A topic
    is still judged on two assignments, two exercises and two past papers; where fewer are published, it says that
    evidence is still to come and gives no percentage. Missing evidence is no longer averaged in as zero.
  - the topic's own curriculum and version, in place of Uganda's for everyone.
  - the latest level a teacher gave on each learning outcome. Assessed and demonstrated outcomes are counted beside the
    percentage and never turned into one, and a topic a teacher has assessed is no longer "not yet assessed".

  Checked on the running services: Ronald Ochieng's four topics with evidence now show it (Fractions 2 of 10 outcomes
  demonstrated, Data Collection 2 of 2, Business Arithmetic 1 of 3); before, two of them read "not yet assessed" and
  Business Arithmetic read 0%. Most topics have too little published work for a percentage. The engine can still suggest
  an exercise where none is left to do, which is part of stage 5.
  Edwin decided on 17 December that every node of the tree shows its percentage. So a topic with marked work and no score
  shows what the work comes to so far (`score_so_far`, read only by the tree, in `percentOf` of `skill-tree-data.ts`).
  Averages, gaps, history and reports leave it out.
- **3.5 (F-52), 25 December.** The Skill Tree's feedback says "shown 5 of 69 key skills in marked work". It called one
  good piece of work mastery. The ring's "skills mastered" and the scale's "Mastered 95–100%" are words drawn in the
  approved design and are left for Edwin.
- **3.6 (F-41), 25 December.** Progress now carries the outcomes due by now, and of those the assessed, the demonstrated
  and the transfer-verified. Due follows the ministry's calendar: a topic of a term that has not begun is left out, and
  one the curriculum gives no term is due all year. Transfer-verified needs the latest level to be Demonstrating and a
  success alone on an unfamiliar follow-up task. The brief's six-outcome fixture is a test
  (`TestDueOutcomesAreCountedAgainstWhatIsDueAndWhatWasAssessed`): 4, 3 and 2 of 6, then 4 demonstrated and still 2
  verified after the correction.

  Checked on the running API against the records. Ronald Ochieng: 6 assessed and 5 demonstrated of 69 due. A classmate
  who had shown two outcomes again in a follow-up, then fell to Developing in later work, has none verified. Not shown on
  a screen yet: where the four counts go needs Edwin's approval. A teacher's own scheme of work does not yet change what
  is due; that belongs to stage 4.

## Stage 4: teaching and attendance

- **4.1 (F-15), 25 December.** Once a live class ends, Maple writes down who opened its room and who did not, for every
  page that reads attendance (`KeepAttendance` in `internal/livesessions`, migration 00405). Before, joining was kept on
  the register alone. The rows are marked as worked out: a teacher's mark always wins, and the school's Lessons page still
  says the register waits. A Teams class waits for Microsoft's report. A class nobody was seen at stays unmarked, because
  Maple cannot tell it from one held elsewhere. An excused absence stays excused, and no longer counts as a class missed.
  Tests: `TestAClassThatEndedKeepsWhoCame` and the readers' own.
- **4.2 (F-29), 25 December.** Catch-up work opens only once a class has been held, and only for a learner who came to
  less than three quarters of it; the teacher's mark decides over the room's record. Without `?session=`, the list answers
  everything the viewer may see: a learner's own, a parent's children's, or that of the classes staff run. Catch-up work
  never changes attendance. Still missing: a screen for the teacher and the learner, a notice to the learner, and a fresh
  check at the end. All three wait for a design Edwin approves.
- **4.3 (F-02, F-03), 25 December.** A scheme of work filled from the curriculum lays the chosen term's topics over that
  term's weeks, with each topic's periods, competency and outcomes. Before, it listed the year's topics one a week. A
  school term is matched to the ministry's calendar by its dates, else by the number in its name, else the whole year is
  used. A teacher is offered, and may write for, only the classes and subjects they teach; the headteacher, deputy and
  director of studies keep the whole school. Still open: a scheme does not yet change which outcomes count as due, and a
  topic that runs over several weeks lists all its outcomes in each. Tests: `TestASchemeCoversTheChosenTerm`,
  `TestATeacherWritesSchemesOnlyForWhatTheyTeach` and `schemes_term_test.go`.
- **4.4 (F-05), 25 December.** A teacher writes, changes or takes off a lesson's quick check, tied to an outcome of the
  lesson's topic (`/api/v1/lessons/lesson/{id}/quick-check/`, migration 00420). Once a learner has answered, only the two
  notes can change. A learner may answer again after reading the note, so their first answer is kept beside the last.
  `…/baseline/` lists every learner of the class on every outcome: the teacher's latest level, the marks of their first
  tries, and nothing at all for a learner with no result. A first try is never a level. The teacher's screen for both
  needs a design. Tests: `quick_check_integration_test.go`.
- **F-50 and the first half of F-48, 25 December.** The register measures a class to when its teacher ended it, so minutes
  stop there. It says "Session Ended" until the recording completes the class. The learner's Live page stops drawing an
  ended class as live. Tests: `TestAClassEndedEarlyIsMeasuredToItsEnd`, `hub-from-api.test.ts`, `attendance-data.test.ts`.
- **F-48, the other half, not changed.** "Upcoming Live Classes" shows Maple's open classes. They are open to every learner of
  the curriculum, with the learner's own level first. Whether other levels should be hidden is Edwin's to say.
- **F-30, 25 December.** Once a class is over, its lesson's recording is its replay
  (`TestALessonsRecordingIsItsClassesReplay`). A recording whose length a teacher typed still does not complete a class:
  Edwin's rule of 21 December counts only recordings Maple has measured, because completion decides pay. An exact section
  and what to do when a recording has expired are set with a study recommendation (5.1 to 5.3).
- **F-14, no change needed.** A class opens to learners 15 minutes before it starts, on purpose, and cannot be ended before it
  has started. A join that fails on Microsoft's side was not tested: it waits for the Teams test account.
- **F-17, no change needed.** A recommendation's `teacher_note` is written to the learner, who reads it in their plan; the
  code says so where the field is declared. The teacher's page, once designed, must say it too.
- **F-37, 25 December.** A report card's PDF and its public check now say whose scale the grades are on: the school's own by
  name, "Maple's primary scale, not a national one", or Uganda's NCDC scale. The name is signed with the card, so a scale
  changed later does not rename old grades. A card signed before this names none. The card on the screen follows the
  approved design and does not show it yet.

## Stage 5: one loop of recommendations

- **5.1 to 5.3 (F-18, F-20, F-27, F-55), 25 December.** A study recommendation names the learning outcome, the marked work
  that showed the need and the work that will check it (migration 00406). It opens the exact page, minute, question,
  exercise or earlier assignment, is refused when the learner could not open it, and gives the teacher's fallback when it
  stops opening. Every mark given or corrected settles the recommendations on its outcome; two rounds that did not help go
  back to the teacher. Tests: `loop_integration_test.go`, `places_integration_test.go`,
  `TestThePlansStudyIsSettledByTheUnseenTask`, `TestAMarkSettlesTheStudySetForItsOutcome`.
- **5.4 (F-34, and F-13, F-43 and F-44 in part), 25 December.** My Plan, Progress, the Skill Tree and the feedback on marked
  work read one list (`NextSteps` in `internal/subjects`, shape in `internal/nextsteps`). What a teacher set comes first and
  stands in place of Maple's own suggestion for that outcome. The rest come from the learner's own marked work and practice,
  the greatest need first, at most three a subject, each opening something that exists. My Plan's three fixed tips, the same
  for a Primary 7 and a Senior 1 learner, are gone, and so are the Skill Tree's suggestions of videos nobody had recorded. A
  learner with no marked work is told so. Test: `TestThePlanProgressAndSkillTreeShowTheSameNextStep`, from the first mark to
  the unseen task, for the learner and their parent.

  Checked in the running app: Ronald Ochieng (Senior 1), Daniel Okello (Senior 3) and a Primary 7 learner on My Plan, a
  lesson that opens at its minute and a paper that opens at its question. Still open: a notice about a blocked study leads
  to `/teach/learners` until a teacher page for study recommendations is approved (F-21).

## Stage 6: projects, reading, exercises and past papers

- **6.1 (F-24), 25 December.** A member of a group is assessed only on something of their own: what they wrote they did,
  their reflection, or an answer to a question (the project's, or "What was your own part in this project?", which the
  teacher asks and writes down). Where the teacher records why there is none, the group finishes without that member, who
  has no level; what they give later opens the group again. Every milestone and final report is kept as it was handed in,
  version by version, with who handed it in (migration 00407). Tests: `project_defence_integration_test.go`
  (`TestASilentMemberOfAGroupIsAssessedOnlyOnSomethingOfTheirOwn`, `TestAnAnswerHeardCountsAsAMembersOwnPart`,
  `TestWhatATeamHandedInIsKeptVersionByVersion`). Checked in the running app on the teacher's Project Work tab. The earlier
  versions are in the API and have no place on the page yet.
- **6.2 (F-28), the reading, 25 December.** Maple counts the pages of the book itself and credits the time between two
  reports, by the server's clock, to the page of the earlier one (migration 00408). A page is read after ten seconds; the
  book is finished at 95% of its pages, with nothing to press. "Mark as Completed" is refused with "You have read 0 of 4
  pages" until then. A web page or a video, which Maple can't count, is finished on the learner's word once they have opened
  it; the teacher's reading list says how many are so (`said`), and the parent's figures count only books read. A book
  finished before this change keeps its place and counts as the learner's word. Tests:
  `reading_pages_integration_test.go`. Checked in the running app: a four-page book refused, then read and finished.
- **6.2 (F-28), the book report, 25 December.** A book report is an Activity of Integration set as one, so it is handed in,
  returned, revised and marked by what already exists; there is no second marking system. It names a library book, the
  chapter or pages, why they are read and how (to learn from, a story, a textbook chapter or a young reader), and Maple
  proposes the parts and a rubric for each (migration 00409). Understanding, evidence, reasoning and application are scored
  apart; writing only where it is an outcome. A report needs a page reference inside the pages set, except a young reader's.
  Reading to the end of the book never completes it. T05 now passes on the server: the original is kept word for word, a
  returned report gives no evidence, and the revision counts once (`activity_book_report_integration_test.go`). Still
  missing: the pages in the app for the teacher and the learner, which need Edwin's approval, and a spoken account for a
  young reader, because recordings are not taken as attachments yet.
- **6.3 (F-23), setting an exercise, 25 December.** An exercise is set through study recommendations, so it is in the
  learner's one plan with its due date. It can be set for a whole class, a squad in one of the teacher's classes, or
  chosen learners (migration 00410). Trying it is what finishes it; a learner's word that it is finished no longer
  counts. The teacher reads each learner's first and best try, and how the first tries went on each outcome, with a
  note where half of at least five learners show the same gap. A question may practise an outcome of its own, so one
  exercise can cover several outcomes of a topic, and Progress names the outcome that was missed and not the whole
  exercise. An exercise can be set as a diagnostic: only for learners who have not seen it, first try only, and it is
  never evidence towards mastery. Someone who joins the class later is not given what was set before. Tests:
  `exercise_set_integration_test.go`. Still missing: the teacher's page to set one, which needs Edwin's approval.
- **6.4 (F-26, F-46), past papers, 25 December.** A practice paper records where it came from and by what right Maple holds
  it (migration 00411), and none is called official without both. The design's papers are named as an examining body's but
  were written to show the page, so they are stored as samples: the list, the choice before a paper opens and the public
  page say so, and "Real exam papers" becomes "Exam-style papers" where a listed paper is a sample or Maple's own. A
  question is tied to its curriculum topic by the topic itself, no longer by a title that happened to match, so what a
  learner shows on it reaches the Skill Tree. Only four of Maple's own questions are tied so far, all in Senior 1: the rest
  test work from classes whose topics Maple does not yet hold from the syllabus (stage 8.2). A teacher can set a whole paper
  as one timed try, for a class, a squad or chosen learners. Practice, which opens each solution as it goes, is then
  closed; the marks come on handing in, and the solutions the day after the due date. Handing it in is what finishes it.
  The teacher reads the first and best percentage, and whether the learner had opened the answers before. Practice left
  part-way is set aside, neither lost nor counted as handed in. Tests: `paper_set_integration_test.go`. Still missing: the
  teacher's page to set one, and the two boxes for a source and its permission in the curriculum review, which need
  Edwin's approval. No official paper is held yet.

## Stage 7: report cards and the parent's pages

- **7.1 (F-36), report card marks, 25 December.** Each mark on the report card page starts from the learner's marked work
  in the term, by the level's own rule (tests 80 and coursework 20 in Uganda's Lower Secondary; one part alone stands and
  says so), with the pieces it came from. Work not yet marked is counted as waiting, never as zero. Nothing is recorded
  until the mark is saved, and the three sign-offs before publishing are unchanged. Maple's own activities do not count
  toward a school's mark. Tests: `yearend/term_test.go`, `schoolreportcards/proposal_integration_test.go`. Checked in the
  running app as the headteacher, on a laptop's width only.
- **7.2 (F-39, F-53), the parent's Academics and Attendance, 25 December.** Both pages read the child's own records; the
  stored sample rows are never served and no longer seeded, and the text-file "report card" they offered is gone.
  Academics counts assessed activities, projects and practicals that carry marks beside assignments, as they stand after
  a correction, and lists the ones still to do. Work assessed by level alone has no percentage, so it is not among the
  grades. A follow-up check is a separate record and is not counted. Attendance is this week's gate, daily register and
  live classes; a day nobody recorded is left out, and staff's register notes are not shown. The page opens on the child
  chosen in the top bar. Tests: `family/portal_academics_activities_integration_test.go`,
  `family/portal_attendance_records_integration_test.go`. Checked in the running app on a laptop's and a phone's width.
  Nothing in the app links to `/home`, so that part of F-53 needs no change; an ended link leaves the sidebar (F-38).
- **F-76, found while reading for 7.2, fixed.** "Excuse an absence" says the class teacher sees it before the register,
  but it reached nobody at the school. It now goes to the class teacher (or the subject teachers where there is no class
  teacher) and the school's Attendance notices, once however often it is pressed. The live class register starts from it
  as excused, and the teacher still decides. A child in no class gets a plain refusal instead of "Sent to the school".
- **Left from 7.2.** The old sample tables (`parent_child_*`, `family_attendance_records`) stay in the database, unread.
  The sample family's Daniel has no teacher's message yet, so that card is empty for him.
- **F-75, found while checking 7.1, open.** The API lets a subject teacher and a class teacher enter and approve term
  marks, but `/admin/report-cards` is for school leaders only and no other page exists, so a teacher cannot do it in the
  app. A teacher's page needs Edwin's approval.

## Stage 8: curriculum and sample data

- **8.1 (F-01, F-04), the pilot schools' people, 25 December.** Both schools have a headteacher, a director of studies
  and a class teacher, and every learner of the two Senior One Mathematics classes can sign in. Their families are the
  brief's cases: a learner with two guardians, a guardian with two children, a link that has ended, and learners with
  none. Checked through the API on a fresh seed: each guardian sees only their own children, the ended link sees nobody,
  and only the head and the director of studies may approve a scheme. No scheme has been written and approved there yet.
- **8.2 (F-40, part), Senior Two to Senior Four Mathematics, 25 December.** Imported from the NCDC syllabus Maple holds:
  31 topics and 144 outcomes, with their terms, periods and pages, 31 Activities of Integration and six projects of
  Maple's own. Every sum in the teacher's notes was worked again by a script. Importing twice adds nothing the second
  time. What the book prints unevenly is listed at the top of each file.
- **8.2 (F-40, part), the Senior Three samples and the practice questions, 25 December.** The local seed imports nine
  Lower Secondary syllabuses, and the Senior Three samples in Mathematics, Biology, Chemistry and Physics (video lessons,
  lesson page, exercises, My Plan, Skill Tree) name their topics and outcomes. A sample naming a topic its class's
  syllabus does not have is refused by the seeder, where it used to be added beside the syllabus's own. Daniel's levels
  sit on criteria of Maple's own activity for each topic. Checked on a fresh seed: no topic without a source is left in
  those four subjects, and the Skill Tree draws the same tree from the records as in the design build. Of Maple's 52
  practice questions, 51 name a syllabus topic; the other, on where an X-ray tube's energy goes, has none in the syllabus.
- **Found while seeding 8.3: a barrier never lifted.** A learner who said they had no data stayed blocked after the
  teacher changed the study for them, and was not told. A teacher's new steps, fallback or note now lets that learner go on
  and tells them; another due date does not. What stood in the way stays among the recommendation's events.
- **8.3, done.** The Senior 1 notebooks lesson of the audit brief is stored through the API at Maple Pilot School, up to the
  fresh check: Amina leaves out transport and Joel divides by sales, both get 12 of 20, and each is set different study
  because the rubric's levels differ. Amina has no data, her teacher answers with a printed page, and her guardian replies.
  Sam has not handed in, and what Sam reads carries none of the answers. The rest of the journey (the fresh check's marking,
  the delayed transfer, the correction and the report) belongs to the end-to-end test.
- **8.4, done where the words or figures were false.**
  - F-42: work handed in no longer shows an untouched checklist as its progress.
  - F-44: a new plan aims at the exam of the learner's own class, in the year they sit it, and lists the subjects their
    school's classes teach. The first week is no longer "Behind", and praise appears only on a plan that is on track.
  - F-45: the Projects page shows the projects set in the learner's subjects and opens each where its work is done.
  - F-47: "Complete the lessons on …", not "to master". The strand on the lesson page is the one NCDC's book prints.
  - F-51: `GET /api/v1/teacher/class-spaces/` now carries `school_classes`. How such a class looks on the page has no
    approved picture, so it waits on the list of new controls.
  - F-54: Maple now holds Senior 2 to 4 Mathematics, so "NCDC Verified" is true there. "O-Level" stays: it is what
    schools call Lower Secondary, and the approved designs use it.
- **8.2, still open.** Senior Three English (2 topics) and Geography (1) wait for NCDC's books. Primary Seven's six
  sample topics are the modules of the approved course page "Fractions and Decimals"; the syllabus holds them all inside
  one topic, "Fractions", so aligning them would change an approved page and needs Edwin's decision.
- **9.1, AI-assisted marking (M01), built on 25 December with a stand-in.** Edwin chose Claude, for teachers only. No
  outside service is connected yet: Claude is connected when the production server is set
  up, as he decided on 25 December (`docs/production-setup.md`).
  - A teacher opening an activity or assignment that waits to be marked is given a suggested mark for each criterion, with
    the learner's own words it rests on. A mark that points at nothing the learner wrote is taken out, and so is a zero
    where a photo was not read. Names, schools and contacts are removed before the work leaves Maple, and photos stay.
  - Nothing is recorded until the teacher marks. Accepted, changed or rejected is kept beside the assistant's version, and
    the History tab says when a suggestion was made. Learners and parents are never told of one.
  - Checked: a suggestion of full marks for Joel's wrong denominator is rejected and never posted; with the assistant off
    or failing, marking works as before. In a real build: accept, reject, mark by hand, the feedback draft and a phone.
  - `GET /api/v1/command/marking-assistant/` tells Maple's admins how often each version agreed with the teachers and by how
    many marks it was out. The limits it must stay inside before real use are still to be agreed.
  - Still open: unreadable handwriting (photos are not sent), projects and practicals (marked from what the teacher saw),
    and a reason box when a suggestion is rejected.

## Stage 9.2: the learning journey on every device, offline and under load

- **X03, load: done.** See `load-test.md`. No response-time budget has been agreed yet; that is Edwin's to set.
- **X02, keyboard and screen reader: web only.** 22 pages were gone through on the web. The phone apps' own screen readers,
  VoiceOver and TalkBack, were **not run**.
- **X01, offline: part.** Words typed without a connection are kept on the device. A file cut off half way leaves
  nothing, and one sent again is kept once. An expiring offline licence was **not run**: offline reading is behind a flag
  and its next step needs Edwin's Expo account.
- **iPhone: done on the simulator, not on a phone in the hand.** A learner did a whole activity, both parts, with a photo of
  their working, and handed it in. An answer written with the server stopped was still there after the app was closed. The
  next learner to sign in on the same phone saw only their own work. A learner wrote in their squad's chat. A parent of
  two changed child and answered a teacher. What that found, all fixed:
  - The keyboard covered the box being written in, on most pages. "Continue" opened the next step part-way down. Short
    notices came up behind the keyboard and behind pop-ups. The menu and other full-screen pop-ups sat under the clock and
    camera, and a link that arrived while the menu was open opened its page underneath.
  - A message a teacher wrote to a parent from their own Messages page gave the parent a notice but was not in the parent's
    Messages. It is now, and the answer reaches the teacher.
    Test: `TestAParentSeesAndAnswersWhatTheChildsTeacherWrote`.
  - The answer to signing in, which holds the person's keys, and learners' own photos and documents could be kept on the
    phone by its web cache. The server now says to keep no copy of them.
  - A squad's leaderboard numbered members who had all solved nothing. Equal counts now share a place, and a member who
    has solved nothing has none.
- **Android: not run.** The app bundle builds. Opening it needs Expo Go downloaded, which needs Edwin's yes.
- **Setting up the production server**, with the steps that connect Claude for marking: `docs/production-setup.md`.

## The first 25 checks again, and what that found

Going through the brief's checks once more on 25 December found faults that the plan's stages had not:

- **C02, a second edition of a syllabus.** Work already started kept its rubric and outcomes. New work could still be tied to
  the edition that was replaced, because only the topic was checked. Activities, exercises, assignments, squads and
  lesson checks now take only a syllabus in use (migration 00421). Topics are not yet filtered on every page that lists
  them. Test: `TestASecondEditionOfTheSyllabusLeavesStartedWorkAsItWas`.
- **C03, evidence that is missing.** An official report card names each practical and project that the school set for the
  term and never assessed. The line is signed with the card, so taking the practical away later does not complete it.
  It does not stop a school publishing. Only work the school set with a due date in the term counts; nothing yet records
  which practicals a syllabus requires. Test: `TestAnOfficialCardNamesAPracticalThatWasNeverAssessed`.
- **F02, three reports of one child.** The parent's week counted new skills its own way and said 0 when the month and the
  term said 2. All three now share one count. Test: `TestAnOutcomeMarkedAndMissedIsWhatTheReportsAreAbout`.
- **F02, a published card that is wrong.** Nothing could correct one. The head teacher or deputy now corrects a mark with a
  reason (`POST …/report-cards/corrections/`, migration 00422). The card is signed again as a new edition and the parents
  are told. The old one is kept, and says it was replaced when somebody checks it. Classmates' cards stay as issued, and
  the head is told whose place would now differ. The button needs a design.
  Test: `TestAPublishedCardIsCorrectedByANewEdition`.
- **F02, a correction is not an improvement.** Putting a mark right from 72 to 86 told the parent their child had improved.
  A corrected mark now counts from the day the wrong one was given, and the wrong one stays in the history, marked
  corrected (migration 00423). This holds for moderation too.
- **F01, a shared phone.** Pages about a child did not tell browsers to keep no copy. Everything sent to a signed-in person
  now does, unless a page says otherwise. Test: `TestASignedInPersonsAnswersAreNotKept`.
- **T03, a recording that is gone.** The learner was offered the teacher's other way, but the teacher only found out by
  looking. They now get one notice when what they set stops opening for a learner, and another only if they change it and
  it still doesn't open (migration 00424). It is found when a learner opens their plan, not before.
  Test: `TestAnExpiredRecordingSendsTheLearnerAnotherWayAndTellsTheTeacher`.

Where each check stands now, with what shows it and what is left, is in `register.md`.

## The end-to-end journeys

Both hold from start to finish, and so does the check of families and their reports. See `journeys.md`, which also says what they found and what they do not prove.
