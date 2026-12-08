# CBC programme: implementation report (phase 8d)

This is the report specification §92 asks for, at the end of the programme in
[curriculum-cbc.md](curriculum-cbc.md). It is part 8d of that note's §12. It says what is built, what has been
verified and what has not, and it does not claim full curriculum alignment: no topic, outcome or resource has
yet had the academic review §91 (28) requires. Academic review and production approval stay with Edwin.

Written 2026-12-08, on the committed tree at 5161543. Figures come from the syllabus files Maple ships, the
migration dry run (8a), the test register (8b and 8c, [curriculum-cbc-tests.md](curriculum-cbc-tests.md)) and
the measurements in this report.

## 1. Where Maple stands against §91

| # | §91 requirement | Where it stands |
|---|---|---|
| 1 | Lower Secondary as a versioned CBC | Built (2a): *Uganda Lower Secondary — Competency-Based Curriculum*, version Framework 2019, active, with its source |
| 2 | S1–S4 subject structures | Built (2a) from the framework, pp. 11–14 |
| 3 | Compulsory and elective rules verified and enforced | Built and enforced by the server (2a); verified against the framework; CBC-02 to CBC-07 pass |
| 4 | General Science alternatives | Built as a school's approved accommodation (6b), never a learner's own choice (R6) |
| 5 | Syllabuses verified and traceable | 12 of the menu's subjects: each topic and outcome has its printed page. The rest are not held (§5) |
| 6 | Topics and outcomes correctly represented | 464 topics and 1,888 outcomes from those 12, read against the documents; academic review not done |
| 7–11 | Resources, books, notes, lessons and past papers aligned and classified | The mapping, alignment statuses, review and paper labels are built (3, 6c). The design database's 6 resources are all unverified, and a live catalogue has not been classified (§4) |
| 12 | Assignments and exercises support competency development | Built (5d): exercises on a topic's outcomes, kept apart from competency |
| 13 | Activities of Integration | Built (5a), with the rubric engine and competency evidence |
| 14 | Project work | Built (5b); evidence is written text, as photo uploads wait for upload signing (§76 Fail) |
| 15 | Practicals collect suitable evidence | Built (5c), with teacher verification |
| 16 | Criterion-based evidence | Built (5a, N4–N5): rubrics, bases of assessment and descriptors |
| 17 | Competency apart from completion | Built (7c) and tested |
| 18 | Teacher content creation is curriculum-driven | Built (6c, 6d, N6) |
| 19–20 | Coverage monitored, missing content identified | Built (7a, 7b, 7e) |
| 21 | Learner subject navigation | Passes on desktop, phone and tablet web, the iOS simulator and an Android emulator (§81) |
| 22 | Resources open in the correct viewers | Books and notes open in the reader, exercises, activities and projects in their workspaces. A recorded lesson opens its recording in the browser: Maple has no player of its own until the video decision |
| 23 | Premium-only offline enforced | Enforced at the API (§79's API checks pass); the protected offline reader, player and sync are Blocked until development builds |
| 24 | Learning history preserved | Proved on a copy of the design database (8a); not yet on a backup of the live one |
| 25 | Desktop and mobile work | Yes for the journeys run (§81); physical devices not run |
| 26 | Critical end-to-end tests executed successfully | Not yet: none fails, since the web accessibility findings were fixed, but 14 runs were not made and 10 are Blocked (§81) |
| 27 | No unresolved critical authorization or integrity issue | None found: every refusal test passes, and the dry run lost or changed no record |
| 28 | Academic review confirms the mappings | Not done |

So the implementation is **not complete** in §91's sense. What remains is outside the code's reach (academic
review, documents not held, devices, the live backup), or is the defects and runs named in §11.

## 2. Findings from the audit

The audit of 2026-12-05 is [curriculum-cbc.md](curriculum-cbc.md) §2. In short:

- Maple already had the Uganda curriculum tables with S1–S4 and each class's compulsory subjects. Nothing
  recorded which document established them, there was no version for Lower Secondary and no CBC name.
- A learner's subjects were not checked against the rules, so a learner could skip a compulsory subject or take
  General Science alongside the three sciences.
- There were no learning outcomes, framework elements (Key Learning Outcomes, generic skills, values,
  cross-cutting issues), source traceability or verification status. No NCDC syllabus had been imported.
- A resource had one topic and no alignment status or academic review.
- The reader already met §20's list. There were no Activities of Integration, projects, rubrics or competency
  evidence.

## 3. Sources, versions and rules

### Sources used

- **NCDC Lower Secondary Curriculum Framework (2019)**, ISBN 978-9970-00-130-9: Key Learning Outcomes, values,
  generic skills, cross-cutting issues, the subject menu, time allocations and assessment principles.
- **Twelve NCDC Lower Secondary syllabuses (2019), S1–S4**: Agriculture, Arabic, Art and Design, Biology,
  Chemistry, General Science, History and Political Education (its June 2023 reissue, NR4), ICT, Nutrition and
  Food Technology, Physical Education, Physics, and Technology and Design.
- **NCDC's source library**: the 107 documents held ([curriculum-ncdc.md](curriculum-ncdc.md) §2, N2). Each one
  is recorded with its authority, year, ISBN and status.
- Maple stores structure, short names, codes, pages and its own summaries, never the documents' prose.

Outside Lower Secondary:

- Primary P4–P7 is Maple's own CBC adaptation of NCDC's books ([curriculum-primary.md](curriculum-primary.md)),
  labelled as Maple's.
- Advanced Secondary follows the 2025 curriculum and the 2026 Assessment Framework (N4–N5).

### Versions implemented

- One Lower Secondary version: **Framework 2019**, active, with NCDC as curriculum authority, UNEB as exam
  authority, UCE as the qualification, and the framework as its source.
- Records keep the version they were made under, and a newer version archives the old one without changing them
  (CBC-09 passes).

### Verified subject rules

These are read against the framework and enforced by the server (CBC-02 to CBC-07 pass):

- **S1–S2:** 11 compulsory subjects and one elective. Agriculture is an elective (R2).
- **S3–S4:** 7 compulsory subjects and one or two electives (R3).
- **General Science** replaces the three sciences, and **Sign Language** replaces English, only as a school's
  approved accommodation (R6).
- **Time allocations** are shown as the framework's recommendation, not enforced (R4).

## 4. What is imported, and its status

| | Files | Topics | Learning outcomes |
|---|---|---|---|
| Lower Secondary, S1 | 12 | 116 | 437 |
| Lower Secondary, S2 | 12 | 110 | 508 |
| Lower Secondary, S3 | 12 | 128 | 511 |
| Lower Secondary, S4 | 12 | 110 | 432 |
| **Lower Secondary** | **48** | **464** | **1,888** |
| Primary P4–P7 (Maple's adaptation) | 25 | 380 | 1,156 |
| Advanced Secondary S5–S6 | 20 | 119 | 471 |

- Every Lower Secondary topic and outcome is NCDC's, with its printed page, term, periods, strand, competency
  and outcome kind. It was read against the syllabus it came from, so it is **verified against its source**.
  None has had **academic review**.
- The 368 Activities of Integration and 48 projects in those files are Maple's own. They are labelled as Maple's
  and never shown as NCDC's.
- Counted from `api/internal/curriculum/syllabus/data`; `cmd/curriculum-import` writes them.

### Resources

| §92 count | Design database (8a) | Live catalogue |
|---|---|---|
| Audited | 6 | Not run |
| Fully aligned | 0 | Not run |
| Partially aligned | 0 | Not run |
| Legacy | 0 | Not run |
| Unverified | 6 | Not run |
| Past papers still unlabelled | 6 | Not run |

The live catalogue is counted when 8a's dry run is run on a backup of the live database. That needs the backup,
an isolated database to restore it to and Edwin's deployment approval (§65).

## 5. Remaining academic content gaps

- **Syllabuses not held.** English, Mathematics, Geography and CRE are held only as Accelerated Education
  Programme syllabuses (NR1). The other subjects on the framework's menu that are not among the twelve above
  have no syllabus held. Their topics and outcomes stay empty, never invented.
- **Guidance not held** ([curriculum-cbc.md](curriculum-cbc.md) §3):
  - NCDC's Lower Secondary assessment framework;
  - UNEB's UCE guidelines and specifications, and its sample papers;
  - project and Activity of Integration guidance;
  - amendments since 2019;
  - licences for learning materials.
  Until they are held, no UCE formula, weighting or exam format is set (R7).
- **Content.** The coverage matrix and content development queue (7a, 7b) list, per topic, the resource types
  and outcomes with nothing published. On the design database most topics have none.
- **Review.** Every imported topic and outcome, and every resource, awaits academic review.

## 6. What changed

### Database

29 migrations, from 00051 to 00089, each with its down migration:

| Area | Migrations |
|---|---|
| Framework, versions, sources | 00051 cbc_framework, 00075 ncdc_source_library, 00086 primary_p4_mathematics_source |
| Resource alignment and review | 00052 resource_alignment, 00067 library_curriculum_review |
| Activities and assessment | 00053 activities_of_integration, 00057 project_work, 00060 practical_activities, 00061 exercises, 00074 exercise_question_style, 00077 activity_score_grid, 00078 project_driving_question, 00080 assessment_constructs, 00081 activity_bases, 00082 construct_descriptors |
| Schools and teachers | 00062 school_subject_offerings, 00064 school_accommodations, 00069 schemes_of_work, 00070 coverage_exemptions, 00071 content_tasks |
| Curriculum structure | 00072 primary_cbc_adaptation, 00073 classes_p4_to_s6, 00076 school_choice_topics, 00079 advanced_secondary_curriculum |
| Maple's books | 00083 book_plans, 00084 library_item_parts, 00085 library_book_stages |
| School life | 00087 co_curricular, 00089 counselling_record |

Nothing is deleted to restructure. 00072 refuses to roll back once Primary adaptation topics are imported, so a
rollback never throws imported curriculum away.

### Backend API

Go owns every academic record and write, and validates every curriculum id it is sent. The routes, by phase, are
in [curriculum-cbc.md](curriculum-cbc.md) §6–12:

- the learner's subjects, topic workspace, progress and portfolio (`/api/v1/learner/…`);
- activities, projects, practicals and exercises;
- curriculum sources, alignment and review;
- school offerings, accommodations, schemes of work and lesson plans;
- coverage, the content queue, and a school's delivery (`/api/v1/curriculum/…`);
- `cmd/curriculum-import` and `cmd/migration-dryrun`.

### Frontend

The work was integrated into the existing pages, with no new page:

- the Subject Library and subject page gained Topic Explorer, Exercises, Activities of Integration and Project
  Work tabs, and a topic workspace;
- the learner's progress gained Overview, Subjects, Skills and Portfolio;
- the parent's Academics and the report card;
- the teacher's class spaces, schemes of work, lesson plans and the activity, project and exercise editors;
- the school's Admin › Academics: offerings, accommodations, Curriculum Delivery and the co-curricular programme;
- Development › Books for Maple's own books.

### Teacher workflow

- Teachers publish against topics and outcomes (6c).
- They plan the term in schemes of work and lessons (6d).
- They assess activities, projects and practicals against their rubrics (5a–5c).
- They read their class's next steps (7d).
- They keep co-curricular records as patrons, and counselling records (N8).

AI may help a teacher draft, always reviewed; students never use AI.

### Assessment, Activities of Integration and Project Work

- **Assessment** is criterion-based:
  - rubrics with criteria (5a);
  - for Advanced Secondary, bases of assessment scored on the Assessment Framework's levels, with
    descriptors (N4–N5).
  Competency evidence comes only from a teacher's assessment. Opening a book, watching a lesson or practising
  never counts, and values are never scored.
- **Activities of Integration** (5a):
  - each has a scenario, a task, generic skills, expected evidence, Save Draft and Start Activity;
  - one hand-in per learner;
  - a teacher assesses it against its rubric.
- **Project Work** (5b):
  - milestones, team work, a journal, evidence and reviews;
  - group work never gives every member the same achievement.

### Curriculum coverage reporting

- Maple's admins see coverage by topic, resource type and outcome, and a content development queue (7a, 7b).
- A learner sees what they covered apart from what they were assessed on (7c).
- A parent reads their child's report, and a teacher their class's next steps (7d).
- A school's leaders see delivery by class and subject (7e).

## 7. Migration results

From 8a, `go run ./cmd/migration-dryrun` on a restored copy of the design database:

- the eighteen migrations from 00073 applied in 147 ms and rolled back in 92 ms;
- all 1,207 recorded rows of the kept tables came back unchanged;
- the copy's 6 resources are unverified and its 6 past papers unlabelled; none is ambiguous.

All twelve §80 checks pass ([curriculum-cbc-tests.md](curriculum-cbc-tests.md) §80). A backup of the live
database has not been dry-run.

## 8. Test results

Every test is recorded in [curriculum-cbc-tests.md](curriculum-cbc-tests.md), with what §92 asks for each
test: identifier, platform, expected result, the test and what it showed, status, defect and corrective action.
No test that was not run is marked Pass.

| | Pass | Fail | Blocked | Not Run |
|---|---|---|---|---|
| §72–74 CBC, RES and NAV tests (41) | 41 | 0 | 0 | 0 |
| §75–79 checks (54) | 47 | 1 | 6 | 0 |
| §80 migration checks (12) | 12 | 0 | 0 | 0 |
| §81 runs by platform (85) | 61 | 0 | 10 | 14 |

- The whole Go suite passed: 520 tests in 50 packages, against Postgres.
- The whole app suite passed: 1,904 Jest tests in 261 suites.
- The real-build journeys passed at desktop, tablet and phone width.
- **Fail:** §76, project evidence uploads.
- **Fixed after 8c:** §81's accessibility on the web failed in 8c's first run. Each finding was fixed by rule, and
  axe now finds no critical or serious problem on any learner page at the three widths (the register lists the
  rules and fixes). Gate G13's app-wide limits were lowered to match.
- **Blocked:**
  - six §79 offline checks;
  - §81's video playback and secure offline;
  - physical iPhone and Android.
- **Not Run** (all §81):
  - attempting a past paper through the screens;
  - the reader with a book Maple holds at tablet width and in the native apps;
  - a native screen reader;
  - NAV-15 on platforms other than iOS.

## 9. Security and performance

### Security test results

- **Authorization.** Every CBC route's refusals are tested at the API: another learner's or class's records,
  another school's, a role that may not write, and a subject the learner does not take. The register lists them
  by test, and all pass. §81's runs refused a learner a teacher's page on every platform. One thing to tidy: a
  learner who names a school when writing an exercise gets 400, not 403 (no record is made).
- **Privacy.** A teacher's counselling record is read by its author only, and leaders see counts (N8c). The
  portfolio stays the learner's (§52). After signing out, the app holds nothing of the last learner (NAV-15).
- **Data integrity.**
  - Submit-once holds: a second hand-in is refused, with one attempt kept.
  - The dry run proved no record is lost or changed.
  - Curriculum imports never delete.
- **Not run for this programme:** a static security scan (gosec) or penetration test of the new routes, and the
  platform's isolation gate G7 re-run over them ([audit §14](audits/maple-platform-quality/14-quality-verification-matrix.md)).
  These are for the security review before rollout (§89).

### Performance measurements

Measured 2026-12-08 on a scratch copy of the design database, with the committed API on an Apple M1 Pro. Each
route was requested 15 times after a first request, from the same machine.

| Route | Who | Response | Median | Slowest |
|---|---|---|---|---|
| Subject Library `/api/v1/learner/subjects/` | Learner | 3.1 KB | 10.6 ms | 11.8 ms |
| Subject page `…/subjects/class-16/` | Learner | 4.0 KB | 5.4 ms | 7.4 ms |
| Topic workspace `…/topics/504/` | Learner | 2.2 KB | 6.2 ms | 8.4 ms |
| Learning progress `/api/v1/learner/progress/` | Learner | 8.1 KB | 10.3 ms | 14.4 ms |
| Portfolio `/api/v1/learner/portfolio/` | Learner | empty | 7.6 ms | 9.0 ms |
| Coverage centre `/api/v1/curriculum/coverage/` | Platform admin | 1.9 KB | 26.4 ms | 27.7 ms |
| Class coverage `…/coverage/classes/16/` | Platform admin | 7.3 KB | 1.6 ms | 1.8 ms |
| School delivery `/api/v1/curriculum/schools/1/delivery/` | School leader | 16.4 KB | 34.8 ms | 40.9 ms |

- The migrations applied in 147 ms and rolled back in 92 ms (8a).
- These are small numbers on a small database and say nothing about a live one at scale.
- A school's delivery reads each class in turn and may need one pass for a school with hundreds of classes
  ([curriculum-cbc.md](curriculum-cbc.md) §13).
- The phone page-load gates (G9, G10) were not re-run for the CBC pages.

## 10. Screenshots

Screenshots of each step were taken in 8c's runs: the iOS simulator, the Android emulator, and the web journeys'
pages. Maple's documents hold no images, so they are not committed. The web journeys are repeatable with
`scripts/test-real.mjs e2e/real/cbc-journeys.spec.ts`. A screenshot set of the implemented interfaces, for the
academic and production review, is to be gathered for Edwin's review (step 3 of §13 below).

## 11. Remaining limitations

These are [curriculum-cbc.md](curriculum-cbc.md) §13, in short:

- **Uploads.** Project evidence uploads and photos wait for upload signing.
- **Offline.** The protected offline reader, player and sync wait for development builds and the video decision.
- **Accessibility.** The web learner pages pass axe. Pages outside the learner journey (home, schools, network,
  plans, messages, school onboarding) still have findings, held at gate G13's limits, and no screen reader has
  been run on the native apps.
- **Live migration.** No live backup has been dry-run.
- **Delivery records.**
  - Delivery is by class teacher until Maple records who teaches which subject in which class.
  - A subject teacher who is not the class teacher does not see the class's next steps.
- **Parents.** A parent's view leaves out the portfolio, until there is a decision with schools.
- **Not run in 8c:**
  - a past-paper attempt;
  - the reader with a book Maple holds on tablet and native;
  - a native screen reader;
  - physical devices.

## 12. Unresolved curriculum questions

- **R1–R7** ([curriculum-cbc.md](curriculum-cbc.md) §4), the framework's own contradictions:
  - the menu's count;
  - Agriculture's place;
  - S3–S4 electives;
  - time allocations;
  - cross-cutting issues;
  - who approves accommodations;
  - the UCE weighting.
- **NR1–NR18** ([curriculum-ncdc.md](curriculum-ncdc.md) §4), the source library's, among them:
  - the four Lower Secondary subjects held only as Accelerated Education Programme syllabuses;
  - the reissued History and Political Education syllabus;
  - outcomes that print no kind;
  - the topics a school chooses;
  - the Advanced Secondary scoring tables.
- Each is handled as its register says until academic approval or a newer official document settles it.

## 13. Production deployment and rollback

Before any live database is migrated (§65, §89):

1. Take a backup of the live database and restore it to a database whose name ends in `_dryrun`.
2. Run `go run ./cmd/migration-dryrun` on it, and review its report with the academic and technical leads. The
   report adds the live catalogue's resource counts by status to §4 here.
3. Complete what §89 still asks for:
   - the academic review of the imported topics, outcomes and resource mappings;
   - the security review (§9);
   - the runs §81 left Not Run or Blocked that are needed for release, with physical devices once the
     development builds exist.
4. With Edwin's deployment approval, migrate the live database in a controlled rollout, after a PASS.
5. **Rollback** is restoring the backup taken in step 1. Undoing migrations on live data is never the way back.
   Rows written after migrating would not survive undoing the migration that made their table, and 00072 refuses
   to undo imported curriculum.
