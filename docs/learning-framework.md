# Critical thinking and independent learning: baseline

Edwin's brief of 23 December 2026 ("Maple Online School | Critical thinking and independent learning") asks for one
Uganda Senior 1 Mathematics Activity of Integration taken the whole way: assigned by a teacher, done on web or
mobile, assessed against verified outcomes, then revisited through a different independent task. This page is the
brief's first work item: where the work starts from, how an Activity of Integration travels through Maple today, and
what can be reused against what is missing. Names below that are not yet in the code are proposals.

- **Branch and commit traced:** `claude/project-thread-5cl7fv` at `a890b916` (24 December 2026).
- **Database used:** a disposable local scratch database only. Nothing here was run against production or the
  shared design database.

## 1. One Activity of Integration, traced

Every step is in the Go API. The Expo app calls it through the typed client; Python is not involved yet.

| Step | Handler (`api/internal/activities`) | Tables and keys | Who may | Event or consumer | Test |
|---|---|---|---|---|---|
| A teacher or Maple writes the activity | `POST /api/v1/activities/` → `store.create`, `insertActivity` | `learning_activities` (`bigserial id`), `assessment_rubrics`, `assessment_rubric_criteria`, `learning_activity_topics`, `_competencies`, `_elements` | A leader or teacher of the school (`assessorRoles`), or a platform admin for Maple's (`ownerFor`, `mayManage`) | None | `TestATeacherWritesAnActivityOfIntegrationAgainstTheCurriculum` |
| The curriculum is checked | `checkCurriculum`, `checkScale` | Class, subject, topics, outcomes (`curriculum_topiccompetency`), framework elements and term must belong to the class's curriculum version | Same | None | Same test, and `TestBasesAndConstructsBelongToSubjectsAssessedByConstructs` |
| It is published, edited or archived | `PUT /activities/{id}/`, `POST /activities/{id}/archive/` | `status` draft → published → archived. An activity can be rewritten only while no learner has started it | Its owner's staff | None | Same test |
| A learner sees and opens it | `GET /learner/subjects/{key}/` and `…/activities/{activity}/` → `forSubject`, `open` | `LearnerActivities`, `LearnerMayOpen`: the learner's own class and subject, published, and Maple's or their own school's | The learner whose subject it is (`subjects.Handler.place`) | None | `TestALearnerDoesAnActivityAndATeacherAssessesItAgainstTheRubric` |
| They start and save | `POST` and `PUT …/attempt/` → `start`, `save` | `activity_attempts`, one row per activity and learner (`UNIQUE (activity_id, learner_id)`): `plan`, `response`, `evidence` (JSON by kind), `self_assessment` | The learner, while in progress or returned | None | Same test |
| They hand in | `POST …/attempt/submit/` → `submit` | `status = submitted`, `submitted_at`, `submissions + 1` | The learner, with every expected kind of evidence | None | Same test |
| A teacher returns or assesses | `POST /activities/attempts/{id}/assessment/` → `assess`, `recordResults` | `activity_assessments` (every one kept), `activity_assessment_criteria`; the attempt's status becomes `returned` or `assessed` | A teacher of the learner's school; for an independent learner, a teacher who sets them work in that subject (`AssessableAttempt`) | None | Same test, and `TestAnIndependentLearnersMapleActivityIsAssessedByTheirSubjectTeacher` |
| Evidence is written | `recordResults` → `AddCompetencyEvidence` | `competency_evidence`: one row for each criterion that assesses an outcome, only when the work is assessed, never when returned | The assessing teacher (`verified_by`) | Read by progress, coverage, the weekly digest and support plans | Same test |
| The learner reflects | `PUT …/attempt/reflection/` → `reflect` | `activity_attempts.reflection`, only once returned or assessed | The learner | None | Same test |
| Reports read it | `ProgressEvidence`, `CoverageEvidence`, `DigestCompetencies`, `SupportEvidence` (`api/db/queries`) | Latest evidence by learner and outcome | Checked by each report's own handler | None | `progress_integration_test.go`, `record_integration_test.go` |

**The canonical competency evidence writer** is `recordResults` in `api/internal/activities/store.go`. Nothing else
inserts into `competency_evidence`.

**Attempt owners are separate.** Activities of Integration and practicals share `activity_attempts`; projects use
`project_teams` and their milestones and then one `activity_attempts` row for each member; exercises have
`exercise_attempts` (marked by the server, many per learner); practice papers have `practice_attempts`. Each has its
own resume rule.

**Contract against implementation.** The learner attempt paths and the staff assessment path in
`openapi/maple.yaml` match the handlers and the Go types field for field. No difference was found on these paths.

## 2. What can be reused and what is missing

| The brief asks for | Already there | Missing |
|---|---|---|
| Curriculum reference with source, edition and pages | `curriculum_curriculumversion`, `curriculum_topic.source_document_id` and `source_pages`, `curriculum_source_documents`, the syllabus importer (`api/internal/curriculum/syllabus`) | Senior 1 Mathematics was not verified when this was written: the design database has four unsourced S1 Mathematics topics and no "Business Arithmetic", and only the Accelerated Education Programme's Mathematics was held. **Settled 24 Dec 2026:** the NCDC Lower Secondary Mathematics Syllabus (2019) was taken from NCDC's website, registered as `ncdc-lsc-mathematics-2019` (migration 00370) and Senior One imported from it (`api/internal/curriculum/syllabus/data/ug-lower-secondary/s1/mathematics.yaml`): 14 topics and 69 outcomes with their terms, periods and pages. Business Arithmetic is `s1-math-13`, Term 3, 12 periods, page 27, and its Activity of Integration is the pilot's task. The four unsourced topics in the design database are still to be retired when the pilot is seeded. |
| Task mapped to a primary and supporting outcomes; each criterion to the outcome it measures | `learning_activity_competencies`, `assessment_rubric_criteria.competency_id`, `learning_activity_outcomes_verified()` | A primary outcome is not told apart from supporting ones. |
| Generic reasoning skills kept apart from subject outcomes | `curriculum_framework_elements` (generic skills; values are never assessed), `learning_activity_elements` | Nothing. |
| Draft, reviewed, published, retired, with an immutable version | `status` draft, published, archived; an activity cannot be rewritten once a learner has started | No reviewed stage or reviewer on an activity (books have a four-stage review to copy from). No version number on the task: a changed task is a new activity. Guidance has versions and work is pinned to its own (steps 4 and 5, section 3). |
| Four learner steps: Understand, Plan, Solve, Reflect | `plan`, `response`, evidence by kind, `reflection` (opens only after return or assessment), the learner's own view of each criterion (never evidence) | There was no "understand" step, no prompts for each step, no support level (guided, independent, exam) and no framework version. Closed in steps 4 and 5 (section 3); the controls wait for a design. |
| Rubric with criterion, evidence, maximum mark, descriptors, linked outcome | `assessment_rubrics`, `assessment_rubric_criteria` with Maple's three levels and optional marks; NCDC's score grid; bases of assessment for S5–S6 | Nothing for the pilot's 20-mark rubric. |
| Teacher-only key kept from learners | `teacher_notes` is removed from the learner's view (`store.view`) | No separate scoring key or model answer field, and no test that the learner's payload never carries one. |
| Save draft with an expected revision; a stale write is refused, never silently overwritten | Saves lock the row | **No revision.** Two devices overwrite each other in silence. This is the first missing behaviour (section 3). |
| Submit once, with an idempotency key and a receipt | `api/internal/idempotency` guards every signed-in POST in the server; a second submit without a key is refused because the work is no longer editable | The app sent no key on an activity's hand-in. No snapshot of what was handed in: a returned attempt is edited in place, so the earlier submission is not kept. Both closed in step 2 (section 3). |
| Return for improvement creates no evidence and needs feedback | Done: `CheckAssessment` needs words for returned work, `recordResults` writes no evidence | Nothing. |
| Assess once; one effective record per attempt, criterion and outcome | The attempt is locked and must be `submitted`, so two teachers cannot both assess | Nothing in the database stops two effective evidence rows; it relies on the lock. |
| Correct an assessment with a reason; supersede the earlier evidence | Every assessment is kept | **No correction.** An assessed attempt could not be assessed again, and `competency_evidence` had no superseded marker. Closed in step 3 (section 3). |
| A changed condition as a separately locked part | None when this was written. **Built 24 Dec 2026** as an activity's second part (step 6a below) | Its control on the learner's page, which waits for a design. |
| An unseen independent follow-up (day 14), reported apart | None when this was written. **Built 24 Dec 2026** (step 6b below) | Its controls for the teacher and the learner, which wait for a design, and its line in a parent's report. |
| Misconception observations | None | The whole of it. |
| Learning Playbook | None (`worknotes` tells people when work is set, handed in and marked; it is not a learner's notebook) | The whole of it: notes by subject and outcome with a source, and closing them during restricted work. |
| Outbox and analytics | `analytics_processing_events` with `mastery.OutboxDispatcher` (pending, retried, quarantined) feeds Python; `teachergrading` writes to it | Built in step 7: every assessment and correction of an Activity of Integration or a practical commits an `activity_assessed` event, the dispatcher has Python work out the independence measures, and the brief's golden fixture runs end to end. Not built: where the measures show, an alert on the age of a waiting event, and events for assignments, exercises and papers. |
| Teacher, learner and parent views | `ActivityWorkspace` (learner), `TeacherGradingScreen` (teacher), parent reporting of competency evidence | Any new control needs design approval first; the backend can go ahead of it. |
| Scope: two schools and an independent learner | `LearnerMayOpen` and `AssessableAttempt` scope by the learner's own schools; an independent learner's Maple work goes to a teacher who sets them work | Covered by tests for one school, an outsider teacher and an independent learner. A second school doing the same activity is not yet a test. |

## 3. The first missing behaviour

A learner with the activity open on two devices loses work: the second save replaces the first without either device
being told. The brief's rule is "Require expected revision. Reject stale writes with a recoverable conflict. Never
overwrite another device silently", and old clients that send no revision must keep working. Maple already has a
convention for this on the saved menus: the revision last read goes in `If-Match`, and a stale one is answered with
412 `stale_revision`. The attempt follows it.

The test is `TestASecondDeviceCannotOverwriteALearnersNewerDraft` in
`api/internal/subjects/activities_integration_test.go`. It failed first and passes with this change:

- `activity_attempts.revision` (migration `00366`) starts at 0 and goes up by one each time the learner saves, hands
  in or reflects. The attempt in every answer carries it.
- `PUT …/attempt/` reads `If-Match`. A revision older than the stored one answers 412 `stale_revision` and changes
  nothing; one that is not a number answers 400 `revision_required`; no header saves as before.
- The app sends the revision it last read with every save (`readRevision` in
  `mobile/src/features/learner/subjects/activity.ts`). A refused save shows the API's sentence where a failed save
  already shows, and what the learner typed stays on the screen. No control was added. Showing the two versions side
  by side would be a new control and needs a design.

### Step 2: each hand-in is kept, and a retried hand-in lands once

The test is `TestEachHandInIsKeptAndARetriedHandInIsKeptOnce` in
`api/internal/subjects/activity_submissions_integration_test.go`.

- `activity_submissions` (migration `00367`) holds the work as it was at each hand-in: its number, the attempt's
  revision, plan, response, evidence and the learner's own view. The attempt in every answer lists them as
  `handed_in`, for the learner and for the teacher who may assess the work. Work that was waiting or assessed when
  the table was added got one row for its last hand-in; returned work got none, because it may have been edited since.
- The server already answers a repeated `Idempotency-Key` with its first answer on every signed-in POST
  (`internal/idempotency`, wired in `cmd/maple-api`), and refuses a key reused for a different request. The hand-in
  is now written into the contract with that key, and the app sends one for each hand-in of the work
  (`handInKey`: the attempt and which hand-in it is), so a retry after a lost answer hands in once.
- After a failed hand-in the app reads the work again, so the page shows what Maple holds.
- Not covered: a project team's hand-in. Its artifact is the team's final report on `project_teams`, which is kept
  there; the members' attempts get no copy.

### Step 3: an assessment can be corrected, with a reason

The tests are `TestATeacherCorrectsAnAssessmentAndItsEarlierEvidenceNoLongerCounts` and
`TestWorkAssessedTwiceAtOnceIsAssessedOnce` in `api/internal/subjects/activity_correction_integration_test.go`.

- `POST /api/v1/activities/attempts/{id}/assessment/correction/` takes a reason and a full assessment. Whoever may
  assess the work may correct it; the work must be assessed. The code is `api/internal/activities/correction.go`.
- A correction is a new row in `activity_assessments` that names the one it replaces (`supersedes_id`,
  `correction_reason`). The replaced one is kept and marked `superseded_at` (migration `00368`). Every report that
  reads "the latest assessment of the attempt" reads the correction without change.
- The replaced assessment's rows in `competency_evidence` are kept and marked `superseded_at`. The corrected
  evidence is recorded at the time of the evidence it replaces, because it corrects the record of that work and is
  not new learning; a monthly report for the month the work was assessed therefore shows the corrected level.
- The seven readers of competency evidence count only evidence that is not superseded: `ProgressEvidence`,
  `CoverageEvidence`, `DigestCompetencies`, `SupportEvidence`, and the term progress and monthly report queries in
  `api/internal/mastery`.
- One assessment counts for an attempt at a time, by a unique index as well as the row lock. Where a database held
  two assessed assessments of one attempt, the migration marks the earlier one and its evidence superseded, which
  is how every report already read them.
- The teacher who may assess the work reads the whole record (`assessments`); the learner reads the assessment that
  stands, marked `corrected`, and never the reasons.
- Not built: a control for it on the teacher's marking screen (a new control needs a design), a note to the learner
  that their assessment changed, and the amendment of a report card already issued on the earlier level.

### Steps 4 and 5: guidance in versions, and the four steps

The tests are `TestAnActivitysGuidanceIsPublishedInVersionsAndWorkStaysOnItsOwn` in
`api/internal/subjects/activity_guidance_integration_test.go` and `TestCheckGuidance` in
`api/internal/activities/model_test.go`. The code is `api/internal/activities/guidance.go`; the migration is `00369`.

- `learning_frameworks` holds a framework version: its key, version, locale, the four labels, the default level of
  support, its status (draft, reviewed, published, retired) and reviewer. Maple's first is `maple-think` version 1:
  Understand, Plan, Solve, Reflect. A school's own framework has a place (`institution_id`) and no endpoint yet.
- `activity_guidance` is the brief's activity binding. Each row is one version for one activity: the framework
  version, the level of support (`guided`, `independent` or `exam`), a prompt for any of the four steps, and whether
  the learner may open their notes. A version is never changed. The database refuses prompts on work that is not
  guided, and notes on work under exam conditions.
- `POST /api/v1/activities/{id}/guidance/` publishes the next version and `GET` reads the one in force, for whoever
  may manage the activity. It is for an Activity of Integration or a practical that is not archived.
- Work is pinned: `activity_attempts.guidance_id` is set when the learner starts, to the newest version then.
  Publishing version 2 while a learner works on version 1 leaves that learner on version 1; a learner who starts
  later gets version 2. Work started before an activity had guidance has none and keeps none.
- The task itself was already pinned: an activity cannot be rewritten once a learner has started it, so a changed
  task is a new activity. The rubric is part of the activity and is pinned the same way.
- The learner's page carries `guidance` (their version, or before they start the one they would start on): the four
  steps under the framework's labels, each with its prompt and when it opens. Reflect opens after the work is
  returned or assessed, which is the rule reflection already had. The teacher reads the guidance the work was done
  with on the work itself.
- The Understand step is a new answer on the work, `understanding`, beside `plan` (Plan) and `response` and the
  evidence (Solve) and `reflection` (Reflect). It is kept with each hand-in. A client that sends none when saving
  leaves the stored answer alone, so the app as it is today cannot blank it.
- Not built: the Understand box and the prompts on the learner's page and the guidance form on the teacher's, which
  are new visible controls and need a design; a reviewed stage for an activity or its guidance; guidance for a
  project team; an endpoint for a school's own framework. Evidence is not yet marked with the level of support it
  was earned under; that comes with the independence measures (step 7).

### Step 5a: Senior 1 Mathematics from the syllabus

The pilot's anchor had to be verified before the activity could be built on it. Edwin said on 24 Dec 2026 to take
the syllabus from NCDC's website if it was not stored. It was not: twelve Lower Secondary subjects were imported and
Mathematics was listed as awaited.

- **Source.** "Lower Secondary Curriculum: Mathematics Syllabus", NCDC 2019, ISBN 978-9970-00-111-8, 70 pages, from
  ncdc.go.ug. Migration 00370 turns the awaited source row into `ncdc-lsc-mathematics-2019`, verified, with its year
  and ISBN. The file is kept with the other NCDC books, outside the repository.
- **Senior One.** `s1/mathematics.yaml` holds the 14 topics of pages 16–28 with their terms, periods (180 in all, as
  the programme planner sets them), themes, competencies and 69 learning outcomes with their kinds. The header of the
  file records where the book prints two different things and which was kept. The suggested activities and
  assessment strategies are Maple's short summaries; nothing of the book's prose is stored.
- **Maple's items.** Each topic has an Activity of Integration and the subject has two projects, written by Maple in
  the Lower Secondary item format (score grid and criteria tied to outcomes). They are Maple's own and are marked so.
- **The pilot's task.** Business Arithmetic (`s1-math-13`, Term 3, 12 periods, page 27) carries "Maize or beans?",
  the brief's task, assessing outcomes a (profit including all expenses) and b (profit as a percentage). The key is
  in the teacher's notes, which a learner's payload never carries. Its criteria are the brief's Constraints,
  Method, Calculation, Judgement and Assumptions; the sixth, Changed condition, and the marks out of 20 came with
  the second part (step 6a).
- **Not done.** Senior Two to Senior Four Mathematics, which follow the pilot. English, Geography and CRE are still
  awaited (NR1).

### Step 6a: a second part the learner meets after handing in

(Step 6c below adds what the learner's activity page needs of an activity and of a learner's work.)

The brief changes a condition once the first response is locked, asks the learner to reconsider, and keeps the first
response. An activity had one response and nothing that opens later.

- **What it is.** An Activity of Integration or a practical may carry a second part: what it asks, and the teacher's
  notes on it (`learning_activities.second_part_prompt`, `second_part_notes`, migration 00371). Rubric criteria are
  marked as assessing it (`assessment_rubric_criteria.second_part`). It is written with the activity
  (`second_part` in the activity's input, and on each criterion), so it follows the task's own rule: fixed once a
  learner starts. A second part needs what it asks, at least one criterion of its own and at least one left for the
  first answer; a project takes none.
- **What a learner is sent.** Until their first answer is handed in, their page has nothing of what the second part
  asks and none of its criteria, and the two endpoints for it answer 404 as they do for an activity without one.
  After the hand-in the page carries what it asks and its criteria, never the teacher's notes. Since the activity
  page of step 6c, a learner is told from the start *that* an activity has a second part (`has_second_part`) and what
  both parts together are marked out of (`total_marks`): Edwin's design of 24 December shows a locked Part 2 tab and
  the marks in the page's head. What the second part asks still arrives only after the hand-in.
- **Answering it.** `PUT …/attempt/second-part/` saves the answer (`activity_attempts.second_response`), with
  `If-Match` as a draft has, and `POST …/attempt/second-part/submit/` hands it in
  (`second_submitted_at`), which locks it. The work's status does not change: the first answer is already with the
  teacher, and it stays as handed in (step 2 keeps the copy). An empty answer cannot be handed in. Once the teacher
  has assessed the work the second part is closed, answered or not.
- **Assessing it.** One assessment covers every criterion, so there is one entry in the record and one set of
  competency evidence. The teacher reads both answers and the notes on the work.
- **Marks.** Criteria already carried optional marks. A syllabus item may now give its criteria marks
  (`marks`) and a second part (`second_part`); the pilot's six criteria carry 3, 3, 6, 4, 2 and 2, which is 20, and
  the last is the changed condition (bean transport at UGX 15,000). NCDC's score grid stays on the item as the Lower
  Secondary format requires.
- **The app.** The contract and types carry it, and the teacher's activity form carries a second part through an
  edit untouched, so editing an activity does not drop it.
- **Not built.** The learner's control for the second part and a control to write one in the teacher's form; both
  are new visible controls and need a design. The brief also asks that marks be required for every criterion that
  carries them; today a criterion's marks may be left out, as before, because requiring them would refuse
  assessments that existing screens send. That is a decision for Edwin.

### Step 6b: the independent follow-up

The brief asks that, about two weeks after the first work, the learner meets a different task on the same outcomes
with no strategy prompts and no sight of their earlier solution, and that its result is reported apart from the first
mark. Maple had nothing that schedules work for one learner or reports one piece of work against another.

- **A follow-up task.** An Activity of Integration or a practical may be written as a follow-up task
  (`learning_activities.follow_up_only`, migration `00372`). It is settled when the activity is written and never
  changes. No learner finds one in their lists, and it is left out of the class's activity counts in progress, the
  subject page's practice counts, a support plan's suggestions, a scheme of work's activities and the year's
  results. It takes independent or exam guidance, never guided.
- **Scheduling.** `POST /api/v1/activities/attempts/{id}/follow-ups/`, by whoever may assess the work. Go checks
  that the work is an assessed Activity of Integration or practical and not itself a follow-up; that the task is a
  published follow-up task of the same class and subject, Maple's or of a school the teacher teaches at and the
  learner is in; that one of its criteria assesses an outcome one of the work's criteria assesses; that the learner
  has neither started it nor been given it (item novelty); and that its guidance is not guided. One follow-up of a
  purpose stands for a piece of work (`activity_follow_ups`, unique by source and purpose among those not
  cancelled), and a learner is given a task once. `GET …/follow-ups/tasks/` lists the tasks that fit.
- **The window.** Counted from the day the first work was handed in. It opens on day 14 unless the teacher says
  otherwise, or at once when day 14 has passed; never before day 7 or after day 60. It is due 7 days after it opens
  unless the teacher says otherwise, between 1 and 14 days. Day 14 is the brief's; the other limits are Maple's
  first choice and are for Edwin to confirm.
- **What the learner meets.** Nothing until the window opens: the task answers not found and their follow-up list
  (`GET /api/v1/learner/subjects/{key}/follow-ups/`) is empty, so nothing says one is coming. Once it opens the list
  carries it and the task opens through the ordinary activity endpoints, with whatever guidance the task has. While
  the learner is doing it inside its window, the first work is put away: its page and attempt endpoints answer 409
  `follow_up_in_progress` until the task is handed in, so the earlier solution is not at hand. The first work was
  open to them for the days before, which Maple cannot undo; the task being a different one is what makes it unseen.
- **How it ends.** Handing the task in completes the follow-up: `completed` inside the window, `completed_late`
  after it, with the time. A follow-up still scheduled after its window reads as `missed`; it is not stored, so a
  learner who hands in afterwards is recorded as late, not missed. A teacher may cancel one that is still to be done,
  with a reason (`POST /api/v1/activities/follow-ups/{id}/cancel/`); the cancelled one is kept, and another may then
  be scheduled. A task a learner still has to do cannot be archived.
- **Its own report.** The task is assessed as any activity is, so its competency evidence counts as evidence. It is
  not a second mark for the first work: the follow-up carries its own result, the level on each outcome both pieces
  of work assessed beside the level on the first, and the teacher reads the follow-ups with the first work
  (`follow_ups`) and the follow-up on the task's work (`follow_up_of`). The learner's list carries the same result
  without the teacher's reasons.
- **The pilot.** A syllabus topic may carry a transfer task beside its Activity of Integration (`transfer`,
  imported as `<topic>-transfer`); it must assess an outcome the activity assesses. Senior One Business Arithmetic
  carries Which printer for the programmes?: 120 programmes at UGX 2,000, one printer with a setting-up charge and
  one without, then 80 programmes. Its key (60% and 53.85% at 120, 45.45% and 53.85% at 80, equal cost at 100) is
  in notes a learner never receives.
- **Not built.** The controls: scheduling and cancelling on the marking screen, the learner's follow-up list and
  result, and a way to write a follow-up task in the teacher's form. All are new visible controls and need a design.
  A parent's report does not yet show the follow-up line. No reminder is sent when a follow-up opens. A project has
  no follow-up.

### Step 6c: what the learner's activity page needs of the API

Edwin's design of 24 December 2026 makes one activity a single page in five tabs (Activity, Part 2, Discussion,
Results & Feedback, Follow-up). The page is drawn (`mobile/src/features/learner/activity`, design build only) and the
API now carries what its first two tabs show (migration 00377, `api/internal/activities/page.go`).

- **The situation as a table.** An activity may carry its situation's figures as a table
  (`learning_activities.situation_table`): columns that are compared, rows of facts, and each cell an amount of
  money with its currency or a few words. A row has one cell for each column. It may also name one of Maple's own
  pictures for the page's head (`hero_picture`); pictures come only from `/api/v1/site/assets/`. The sample
  activity's is the market-stall drawing Edwin sent on 24 December (`act-hero-stall.png`), cut to the head's shape
  on a clear background so the head's navy shows through.
- **What the learner will learn.** The page's "What you'll learn" card holds a few short lines in the teacher's
  own words (`learning_goals`, migration 00378): up to six, each under 120 characters, blanks dropped. They are not
  the curriculum's outcomes, whose wording is the syllabus's. Where the teacher wrote none, the page shows the
  descriptions of the outcomes the activity assesses.
- **The second part's questions.** A second part may carry the one figure that changes and its questions
  (`second_part_detail`): words, figures to fill in, or one choice with the reason for it. They follow the second
  part's own rule: no learner is sent them before their first answer is handed in.
- **The first answer in steps.** The page takes the work in four steps: Understand, Plan, Solve and Reflect. A save
  may send it as `work` (`activity_attempts.work`): what is asked and what matters; the strategies chosen from a
  fixed list, why, the steps and a prediction; an answer to each task, any change of approach, and the checks
  ticked; and a look back before handing in. The server cleans it and writes the same work into `understanding`,
  `plan` and `response` in words, so the teacher's marking page, each kept hand-in (which also keeps the steps) and
  the events read it as before. A change of approach is recorded and never marked down: nothing reads it for marks.
  Work saved in steps stays in steps; a later save without them is refused, so the steps and the words cannot
  disagree.
- **Handing in.** Step-by-step work is ready when it says what is asked and answers every task. The answers are its
  evidence, so the text for each evidence kind is not asked for. Work written as plain text keeps the old rule.
- **Answering the second part.** Where the second part asks questions, the save sends an answer to each
  (`activity_attempts.second_answers`); the server keeps only what each question asks, refuses a figure or a choice
  the question does not have, and writes `second_response` from them. It can be handed in once every question is
  answered: every figure filled, and a choice with its reason.
- **One list, held twice.** The strategies, checks and look-back questions are fixed lists in the app and in the
  API. Both are tested on `api/internal/activities/testdata/work_keys.json`.
- **The teacher's form.** It has no control for the table, the picture, what is learnt or the questions yet; it
  carries them through an edit untouched.
- **The people beside the work.** A learner's read of an activity names the teacher of the class they read it
  through (`teacher`: name, a link to their picture, and the handle of their published public page, where a learner
  may write to them) and their study squad in that class (`squad`: its name, how many are in it today and up to six
  faces). Both follow the learner's place in the class on that request: a subject no class covers has neither, and
  the squad is sent only to a learner who is in it (migration 00375's rule). The teacher's account id is not sent.
  The teacher's picture is the photo they uploaded; failing that, the picture of their published page, then the one
  their account holds among the site's own (`accounts_user.photo_key`).
- **The page in a real build.** `mobile/src/features/learner/activity/activity-live.ts` turns the API's answer into
  the shape the design draws and `useLiveActivity.ts` saves through the same calls as the earlier workspace: a save
  starts the work when there is none, a hand-in saves first, and the second part goes to its own address under its
  own hand-in key. Work begun as plain text is carried into the first boxes. The page is for an Activity of
  Integration with tasks. A real build serves the route, and the subject page's workspace sends such an activity
  there wherever it was opened from. A practical, or an Activity of Integration with no tasks, is done at the same
  address in the workspace that takes it today (so a follow-up task of that kind, which is in no list, still
  opens); a project keeps its own page.
- **The marked result and the follow-up.** `activity-live-results.ts` maps the teacher's assessment on the attempt
  and the learner's follow-ups (`GET /api/v1/learner/subjects/{key}/follow-ups/`, those whose source is this
  activity) onto the Results & Feedback and Follow-up tabs. The score is the sum of the marks the teacher gave out
  of the marks the criteria carry; where a criterion that carries marks was given none, or the activity is marked
  by level alone (most are), there is no score and each criterion shows the level the teacher gave. A criterion's
  note is the teacher's comment, or the rubric's words for the level reached. Returned work shows the teacher's
  feedback too. The reflection's question is the teacher's Reflect prompt, or "What would you do differently next
  time?". Each follow-up is a row of the improvement plan (open, handed in, or closed when missed); the independent
  check reads Pending, Handed in or Assessed, and the focus names the criterion the assessed work was weakest on
  (the lowest level, then the most marks still to gain, then the smallest share of its marks). Nothing is invented where the API has no source: the
  worked correction ("Review your calculation"), the teacher's guidance for the follow-up, the extra resources and
  the skill chip stay empty and the page does not draw them. With no follow-up set, the tab says so. A read of the
  follow-ups that fails is said, never drawn as "none set".
- **Who makes a study squad** (migration 00380, `api/internal/classsquads/make.go`). Edwin, 24 December 2026:
  "class squad is created by the teacher and each group should be for a specific subject not all or random
  subject." The teacher of a class makes its squads (`POST /api/v1/class-squads/`): they choose a topic of the class's
  curriculum and outcomes of it, and place at least two learners in it, in the order they send them. The squad's subject is the class's and is never
  typed: the school's own name for the subject, else the curriculum's, else the one a teacher's own class space
  names; a class that teaches no one subject (a stream, say) has no squad. The teacher places more learners later
  (`POST /api/v1/class-squads/{squad}/members/`). Every learner placed has a place in the class today, and may be in
  several squads of the class, as Edwin's mockups draw them (until 00385 a learner had one squad to a class). Only the class's teacher makes a squad or places
  learners; a school's leaders still read squads, take things out and decide what was reported. A squad keeps who made it
  (`created_by`), and both acts go into the school's activity log.
  - **The learner's side.** Where a class has several squads the course page shows the learner their own, and a
    learner in none is shown none and cannot let themselves into one (409 `placed_by_teacher`); a class with one
    squad keeps the join it had. A teacher-made squad has no join code, so the squad page offers no Invite and
    shows no code there. "Ask My Teacher" under Create a Squad sent nothing and said the name was "sent to your
    teacher for approval": on a real build it now says the teacher makes the squads and to ask them.
  - **The learner's Squad page** (Edwin, 24 December 2026: the sample squads "should belong to a class and discover
    squad should only show study squads for the class the learner is in", and "leave only discover squads (Onthe
    menu it should be Study Squads)"). The menu keeps My Squad and the list of squads under the label "Study
    Squads"; Join by Code and Create a Squad are gone with their dialogs. `GET /api/v1/learner/squads/` answers
    `discover`: the squads of the classes the learner is actively enrolled in, their own among them, each with its
    name, level, subject, size, limit and whether it is theirs, and never who is in it. The page lists them on its
    Discover Squads tab, grouped by subject. A squad with no class is not
    listed, and a learner who left a class sees none of its squads. The learner opens a squad that is theirs; a
    class's other squad is named with its size and is not a link, because the teacher places learners. Each of the
    four sample squads belongs to one of the design learner's S3 classes at his school and is made by that class's
    teacher: O-Level Maths Crew (Mathematics, Ms. Achieng), Science Explorers (Biology, Ms. Nambasa), Exam Ready
    2026 (English, Mr. Okello) and STEM Girls (Physics, Ms. Achieng). The seeder (`api/cmd/seed-design/
    squadclasses.go`) ties each to its class, gives the squad's other members a place in the class, and reads the
    list back through the API. It also makes the two squads he is not in, Equation Solvers and Life Science Circle,
    from the learners of those classes who are in no squad. Those stand-in members are picked last for the other samples, which keep the
    learners they were written with. Invite and the join code are still drawn where a squad has a code; a code
    opens nothing now, and whether they stay is Edwin's to say.
  - **Not built yet.** No screen makes a squad or places learners: Edwin's Study Squad Management design of 24
    December 2026 is next.
- **How a teacher runs a squad** (migration 00385, `api/internal/classsquads`: `settings.go`, `run.go`, `roster.go`,
  `log.go`; `api/internal/squadchat`). Edwin, 24 December 2026: "Squad chat should remain closed by default until the
  teacher completes the required setup."
  - **One rule for writing.** `squadchat` decides on every message, in the squad's room and in its discussion of an
    activity: the API was started with `SQUAD_CHAT_OPEN`, the class is active, the squad has started and not ended,
    it has rules and a moderator who still looks after it, the teacher opened its chat, and the learner is not muted.
    A learner refused reads why. Every squad made before the migration has its chat closed until a teacher opens it.
  - **The eight checks** are read by the server on each request (`setup`), never sent by the app. Opening a chat with
    one missing is refused with the first thing to do; with `SQUAD_CHAT_OPEN` off no chat can be opened at all.
  - **Who does what.** The class's teacher makes, groups, sets up, opens and ends squads, and gives roles, adds and
    moves learners. The co-moderator they name and the school's leaders read a squad, pause or close its chat, mute,
    take out and put back. Only the teacher or the co-moderator becomes the moderator.
  - **A mute** lasts through today and the 1, 3 or 7 days after it. **A maximum** (12 at most for a new squad) holds
    when a teacher adds, moves or puts back a learner and when a learner joins by themselves.
  - **The log** (`GET /api/v1/class-squads/log/`) keeps who did what with the reason they gave, for the people who
    look after the squad, 120 days back and with squads that have ended. The school's activity log carries no reason.
  - **The moderation queue** (migration 00386, `cases.go`, `room.go`; `squadchat/cases.go`). One case for a message
    however many learners report it, each decided once: keep, remove or escalate, the last two with a private note.
    Staff read what was reported and the messages around it, never who reported it. A message with a link in the
    squad's own room is stored but held: nobody in the squad sees it until a moderator keeps it. An activity's
    discussion still refuses links.
  - **Escalating** hides the message and tells the school's headteacher and deputies, without the message or the
    note. Maple has no separate safeguarding role, so they stand for the safeguarding lead, and only they decide the
    case from then on. A school with nobody else to tell gets a refusal that says to speak to the headteacher. A case
    stays in the queue when its squad ends. A learner's report of what staff wrote goes straight to those leads: its
    writer is not told, and finds neither the case nor its decision in the queue, the counts, the log or the message.
  - **The teacher in the room.** The class's teacher and the co-moderator write there, pin, mark an explanation
    correct and correct a mistake. The API sends learners the pin, the mark and the correction; the learner's Squad
    page does not draw them yet, since its approved design has no place for them.
  - **What the squad studies from** (migration 00387, `api/internal/squadstudy`). The class's teacher gives it books,
    videos, the class's recorded lessons and past papers for its subject and level. Both the teacher's page and the
    learner's read them from where they live, so what leaves the library leaves the squad.
  - **Progress** (`classsquads/study.go`) sets each learner's marked work from before they joined beside their latest
    since, on the squad's outcomes. Work done alone is taken first, and each piece says whether it was done alone, with
    help or nobody recorded which. It counts no messages, reactions or time online.
  - **Suggested groups** (`classsquads/suggest.go`, `analytics/maple_intelligence/squad_groups.py`). Python shares a class
    out for one topic from each learner's latest verified level, sent without names or accounts. The recommended method
    mixes learners only where every squad can have somebody who has shown the outcome most of the class needs;
    otherwise the same difficulty goes together. With work for fewer than half the class it says so and shares out
    evenly. A learner with no assessed work is never counted as needing practice. The teacher reads why, changes it and
    confirms; nothing is stored before that, and learners are never told.
  - **Group work** (`classsquads/tasks.go`, `activities/squad_tasks.go`, migration 00388). A squad is given one of its
    class's group projects and becomes one of that project's teams, so nothing is handed in or marked in a second
    place. A draft may be set aside for a squad; the team is made, and its learners told, when it is published. The team
    is the squad's learners of that day: a late joiner is given no credit for work already under way. Each learner's
    own part is asked for and assessed apart from the squad's report, and one that is missing can be written until
    they are assessed.
  - **Not built yet:** files, and one shared mark that is corrected for the whole team at once (audit section 7A.6). Live sessions wait for the Microsoft Teams test account.
- **The squad's discussion of an activity** (migration 00379, `api/internal/activities/discussion.go`). The
  Discussion tab is the learner's study squad talking about this one activity, with the class's teacher.
  - **One store.** The messages are the squad's own (`study_squad_messages`), each naming the activity
    (`activity_id`), the message it answers (`parent_id`), whether the class's teacher wrote it (`from_staff`),
    whether it was written for those who have handed in (`after_hand_in`) and when it was pinned (`pinned_at`).
    There is no second messaging system: the teacher and the school's leaders read, remove and decide what was reported
    through the class-squads routes of stage 1b, whose messages now say which activity they belong to. The
    squad's own room does not show them, and they are not in the message count Python reads.
  - **The teacher's collaboration policy** (`learning_activities.discussion`), one of three. `after_hand_in`, the
    default: the work is done alone and discussed only once everything it asks is handed in. `open`: the squad
    talks while the first answer is worked on, not while a second part is answered, and again once that is handed
    in. `closed`: no discussion. A follow-up task is done alone and has none. An activity learners have started
    cannot be rewritten, so the policy is set before they begin.
  - **What a learner is sent.** The server decides on every request from the learner's own work, and a learner
    not in the class's squad today is not found. While it is closed nothing of the thread is sent, only the
    reason (`squad.discussion_closed` on the activity's read, so the page asks for nothing more). What was written
    after hand-in, and a question pinned for those who have handed in, is never sent to a learner still working:
    it may give the answer away or say what the second part asks. Members are named as the squad shows them,
    without account ids.
  - **Writing.** `POST …/activities/{activity}/discussion/messages/` takes the words and the message answered. A
    reply to a reply joins the thread of the message that began it; a reply cannot cross activities or answer a
    message the learner may not read. Every message, the teacher's too, passes the squads' safety rule
    (`safety.Check`: no phone numbers, email addresses, outside links or unkind words, 500 characters). Learners
    write only where squad chat is switched on (`SQUAD_CHAT_OPEN`, off by default as in stage 1b); with it off
    they read the thread and are told why they cannot write (`write_closed`). One person may write twenty
    messages a minute across every discussion, as a learner or as a teacher; past that the API answers 429.
  - **The teacher.** Only the class's teacher writes as staff, at
    `POST /api/v1/activities/{id}/discussions/{squad}/messages/`: a message, a reply, or a pinned question, for
    those who have handed in or (`while_working`) for those still working. One question is pinned for each; a
    pinned question is not also in the thread. The teacher has no screen for this yet (finding F-57): the API
    only.
  - **The page.** `activity-live-discussion.ts` redraws the answer; `useLiveActivity.ts` reads the discussion only
    while the server says it is open, every 20 seconds, sends a message and shows it only as the server stored
    it, and sends "Report a problem" to the squad's reports. The work stays on the page while the discussion
    loads, and a read that fails is said with a way to try again, never drawn as an empty thread. A message's
    time is written in the device's time: the time alone for today, with the day for an earlier one.
  - **Without a source, so not drawn.** Who is online (only teachers report presence), the Microsoft Teams live
    card (no test tenant), a file on a message (attachments are next), and shared resources beyond the
    activity's own brief.
- **The sample in the design database.** The design seeder stores the page's sample, "Starting a School
  Business" (`api/cmd/seed-design/activitypage.go` and `activitypage_seed.go`, run after the learning pilot), so the
  real build shows what the design build shows. It reads the sample the app exports (`learner.activityPage`), which
  now also holds the learner's work in steps and the second part's answers; the design build draws the same.
  - **Where.** Maple Practice School's Senior One Mathematics class. Its teacher has the sample teacher's name
    (Mr Daniel Kato), the sample's picture and a published public page (`/@daniel-kato`), which is where Ask teacher
    goes. The class's squad is the sample's, Business Arithmetic, of five: the learner who signs in for the level
    (Ronald Ochieng) takes the place of the sample's own learner (Daniel, the member its feedback is written to), so
    the squad and the feedback carry Ronald's name; four new learners of the class are named from the sample's other
    members (Amina Nakato, Joel Kiggundu, Ruth Akello, Sarah Mugisha). Each has the face the squad shows as their
    own photo.
  - **Through the API.** The teacher sets and publishes the activity with its table, pictures, what is learnt,
    marks and second part, and a follow-up task: Edwin's own Comparing Printing Suppliers (his activity form of 24
    December 2026, section 7: 15 minutes, 10 marks). Each learner then does their part signed in as themselves. Only what cannot be done through the
    API is written directly: the pictures, the teacher's page and the dates. The teacher makes the squad
    through the API and places the five learners in the sample's order. The notes for marking and
    the words for each level are not on a learner's page, so the seeder writes them: sample content, like the rest.
  - **A learner at each stage the mockups show.** Ronald: both parts handed in two days ago, assessed since with the sample's marks and notes (16 of 20), and the teacher's follow-up plan in hand: the video finished, the rest ahead (sign-in
    `DESIGN_LEARNER_S1_EMAIL`). Amina and Joel: both parts handed in, so they read and write the discussion
    (`DESIGN_ACTIVITY_DISCUSSION_EMAIL`, `DESIGN_ACTIVITY_SUBMITTED_EMAIL`). Ruth: Part 1 handed in, answering
    Part 2, the discussion closed to her (`DESIGN_ACTIVITY_PART2_EMAIL`). Sarah: a draft just begun, the
    discussion open and empty (`DESIGN_ACTIVITY_STARTED_EMAIL`). The seeder checks each through the API before it
    finishes.
  - **The discussion** (`activitypage_discussion.go`). The activity's policy is `open`, which is what mockups 1, 2
    and 3 show between them. The teacher pins the sample's question for those who have handed in, and Amina, Joel
    and the teacher write the sample's thread through the API as themselves, so each message passes the rules a
    real one does; only the times are then set to the sample's, on the latest day they have all passed. The
    seeder's own API has squad chat on for this. A real API keeps its own switch.
  - **Criteria and outcomes.** Calculations and Justification are tied to the topic's two outcomes (profit with
    every expense; profit as a percentage), so the work is competency evidence and a follow-up can be set; the
    other criteria are Maple's own. The activity is marked on its criteria, not on NCDC's score grid.
- **Not built yet.** Attachments on a squad's message (those on the work are built, see "Files on a
  learner's work"), a source for the worked correction, the teacher's follow-up guidance and extra resources, who is online, the
  live session beside the discussion, and the teacher's controls to write the table, the questions and the
  discussion's policy and to pin and reply, which need a design. The confidence a
  learner states is not stored: the design's rule is that it never sets a level.

### Step 6d: what the teacher's marking workspace needs of the API

Edwin's design of 24 December 2026 gives the teacher one page for an activity: the class's submissions, the open
learner's work and its assessment (`docs/design-registry.md`). It is drawn with the sample in the design build and
is brought onto the Go API a part at a time.

**The class's submissions.** `GET /api/v1/activities/{id}/submissions/` answers the activity with every learner
of the teacher's schools who has a place today in a class of the activity's level and subject; a learner who has
left the class is not listed. Each row says the learner's `stream` at that level in their school (the name the
school gives the class, such as Senior 1 East; `""` for a learner in none), which the page's head names the class by
where every learner shares it, and where the learner's work stands, worked out by the server on every read
(`activities.Standing`):

| Standing | When |
| --- | --- |
| `not_handed_in` | Nothing handed in, and no due date or one still to come. A draft is the learner's own and counts as nothing. |
| `missing` | Nothing handed in once the due date has passed. |
| `awaiting` | Handed in for the first time and not yet marked. |
| `resubmitted` | Handed in again after being returned. |
| `returned` | Returned for improvement and not yet handed in again. |
| `assessed` | Assessed. |
| `follow_up` | Assessed, with a follow-up that has opened and the learner still owes. |

A row carries the work to open (null until something is handed in), when it came in, and the marks the assessment
that stands gives out of what the activity carries, so a corrected assessment shows its corrected marks. A school's
activity is read by that school's teachers; Maple's by the teachers of any school, each for their own learners;
anyone else is told Not found. The design's "AI review ready" has no standing yet: nothing makes a suggestion.

**Marks on the working (migration 00381).** A teacher highlights a line of a learner's working, ticks or crosses
it, and comments on it: `PUT /api/v1/activities/attempts/{id}/working/` and
`POST /api/v1/activities/attempts/{id}/working/comments/`. The server names the lines (`activities.WorkingLines`):
each answer of step-by-step work (`solve.0`, `solve.1`, …) or the plain-text answer (`response`), split into its
lines that are not blank. The marks are stored in their own tables, so the learner's words are never changed, and
each is tied to the hand-in it was made on: work handed in again starts unmarked and the earlier marks stay on
record. Whoever may assess the work may mark it; a draft has no working to mark. The teacher's read of the work
carries the lines with their marks (`working`); no learner is sent them, because the learner's page has no design
for them yet.

**A correction's kind, and each assessment's marks.** A correction may name what kind of error it corrects, from
the design's list (`kind`: a marking error, a wrong total, a valid alternative overlooked, a wrong reading of the
rubric, evidence verified afterwards, a moderation adjustment, a wrong competency level, or another); the
explanation stays required. Each assessment on record says the marks it gave out of what the activity carries, so
the work's history reads its figures from the record.

**The follow-up plan (migration 00382).** From assessed work the teacher plans what the learner does next
(section 10 of the design). The plan stores nothing a second time: each thing to study is a study recommendation
(`api/internal/studyrecs`) and the unseen task is the work's independent follow-up (step 6c), and both name the
plan they belong to (`activity_follow_up_plans`).

- `GET /api/v1/activities/attempts/{id}/follow-up-plan/` answers the gap, the candidates and the plan that stands.
  The gap is read from the assessment: the learner, the subject and topics, the marks as a percentage, and the
  outcome assessed lowest. The difficulty and the intervention are the teacher's own words, kept on the plan.
- The candidates are what fits the gap and this learner may use: library items on a topic of the activity or
  aligned to an outcome its rubric assesses (published, Maple's or of a school the learner is in; never a teacher's
  guide), exercises on them, the learner's own squad for the subject, and the unseen tasks the work could take.
  They come in the server's order, outcome-aligned items first; Python does not rank them yet. Each says the
  minutes it will be set for: its own length, or fifteen where nothing says how long it takes.
- `PUT` on the same address keeps a draft, which reaches nobody. `POST …/follow-up-plan/schedule/` sets it going in
  one transaction: a recommendation for each resource (required where the plan is compulsory, due on the deadline,
  carrying the success criteria, the message to the learner and the guidance for the parent) and the follow-up
  for the task, opening on the reassessment day in East Africa Time for the usual seven days.
- The days come in order: start, deadline, the reassessment on or after the deadline, the retention review last.
  A follow-up scheduled on its own still waits a week after the hand-in; inside a plan the learner studies first,
  so the task may open from the day after the hand-in. Whether a task counts as a delayed check stays Python's
  rule, by the days between the two hand-ins (step 7).
- The rules of a study recommendation hold unchanged: only a teacher of a class the learner is in sets study. A
  colleague who may assess the work but does not teach the learner is refused, in that rule's words.
- One plan stands for a piece of work while any of its study or its task is still to be done. Once everything is
  done or called off, the next plan takes its place and the first is kept as `finished` (migration 00383); the
  retention review is a day on the plan and does not keep it standing.
- `POST /api/v1/activities/follow-up-plans/{id}/cancel/` calls off one item (`ref`) or everything still to be
  done, always with a reason; the cancelled plan and its items are kept, and nothing cancelled is counted against
  the learner. `POST …/reschedule/` moves one item to another day; the task keeps its window and cannot move once
  the learner has started it.
- The teacher's read of the work says of each follow-up whether a plan set it (`planned`), so a screen lists a
  plan's task once, among the plan's items.
- A follow-up scheduled on its own moves the same way (`POST /api/v1/activities/follow-ups/{id}/reschedule/`) and
  keeps the week it waits after the hand-in.
- The retention review is a day on the plan, shown as upcoming, until the teacher schedules a task for it.
- Of the notices the design lists, telling the learner and adding the study to their plan are acted on. The
  learner's calendar, the teacher's follow-up queue, the parent's notice and a squad session are stored with the
  plan and not yet acted on.

The teacher's read of the work carries the plan (`follow_up_plan`) with its items and where each stands, read from the records it
set: scheduled, in progress, submitted, completed, assessed, cancelled, upcoming, or overdue (a window that closed
with nothing handed in, which is not a failed assessment). Study the learner says they finished reads completed at
once: it is not handed in, so nothing waits for the teacher, and a plan with nothing left to do gives way to the
next. An exercise is set for two minutes a question and a squad session for thirty minutes.

**What the learner is told of the plan.** The learner's read of assessed work carries the scheduled plan
(`follow_up_plan`), else the last finished one; a draft and a cancelled plan are never sent. It holds the teacher's
message, the skill at the level the work was assessed, and each item with its day, minutes, standing and what opens
it. Until its day the unseen task is said to be coming and is not named. The difficulty, the intervention, the
parent's guidance, the priority and the retention day are the teacher's and are not sent. The learner's own records
tick an item: a library item marked completed, or an exercise handed in, since the plan was set. Nothing records a
squad's session as done yet, so that item stays open until the teacher ends it. Opening an item and reporting one
that will not open are the study recommendation's own events; a report tells the teacher, and never undoes study
already finished.

**The work's history.** The same read carries `history`, worked out from the records on every read and never
written by hand: each hand-in, the second part, each assessment and correction with its marks, a plan scheduled or
cancelled, a follow-up scheduled or cancelled on its own, study done or cancelled, and the unseen task handed in
and assessed. The design's "Feedback released" has no event of its own: feedback is released with the assessment.
Nothing makes a marking suggestion or recalculates recommendations yet, so the history has no such lines.

### Step 7: events to Python and the independence measures

The brief keeps three outputs apart: the official grade, the Skill Tree, and a teaching view that suggests what to
do next. It asks that the independence indicators run beside the existing mastery definitions until they are
validated, that Python works them out from current, valid evidence, and that analytics being down never blocks
handing in, marking or reading a report.

- **The event.** Recording an assessment or a correction of an Activity of Integration or a practical commits one
  `activity_assessed` row in the existing outbox (`analytics_processing_events`) in the same transaction, so there
  is an event exactly when there is an assessment. Its id is the assessment's, its revision is the number of
  assessments the work has had, and its payload holds the work, the task, the support it was done with, whether
  the task was a follow-up and how many days after the first work it was handed in, the number of hand-ins, the
  two dates as UTC days, and the level on each outcome. It holds no words of the learner's or the teacher's, no
  marks, no notes and no key. Returned work and drafts write no event.
- **Support.** Work is guided, independent or exam by the guidance version it was started on. A follow-up task
  with no guidance is independent, because it is always done without prompts. Class work on an activity that
  declared no guidance is unknown, and stays unknown: it is counted as evidence and in neither group.
- **The measures** (`analytics/maple_intelligence/independence.py`, `POST /v1/learning/independence`). Go sends
  every activity event the learner has, with their follow-ups, each time; Python answers for each outcome with
  the evidence counts, the last evidence date, and five measures, each with its numerator, denominator, rate,
  status and definition in words. A measure with nothing to divide by is `insufficient_evidence`, never zero.
  - Independent success: successful first attempts without prompts out of scored ones, each task once.
  - Transfer: successful attempts on unfamiliar follow-up tasks out of those scored.
  - Retention: successful delayed checks out of those scored in the last 120 days.
  - Strategy recovery: successful work among assessed work that was revised after being returned.
  - Follow-up coverage: follow-ups handed in out of those that have fallen due, with how many were late.
    Cancelled ones are left out; one still scheduled after its window counts as due and not done.
- **Settling duplicates and corrections.** An event delivered twice counts once. Of a piece of work's assessments
  only the highest revision stands, so a superseded assessment arriving late cannot undo a correction. This is
  why every event is sent each time, and why the kept copy can always be rebuilt from the outbox alone.
- **The pilot's label.** `independent_application_observed` is true once two different tasks done without prompts
  succeeded on separate dates, one of them an unfamiliar follow-up task handed in at least 7 days after the work
  it follows. It describes what was observed and is not a classification of the learner.
- **Keeping the answer** (migration `00373`). `learner_independence` holds the calculation version, when the
  measures were worked out and when the newest event counted occurred; `learner_independence_outcomes` holds each
  outcome's evidence and measures exactly as Python wrote them. Go stores and serves them and never reads a figure
  out of them. The events counted are marked processed in the same transaction.
- **When Python is down.** Marking, correcting and handing in do not call Python. The event waits; the dispatcher
  retries it on each pass, and after the outbox's five attempts goes on trying for that learner, so a long outage
  heals on its own. An event Python answers it cannot read is set aside as `quarantined` with the reason and logged,
  and is not sent for ever. What was kept stands throughout.
- **Follow-ups that nobody assessed.** A follow-up handed in, cancelled, or left until its window closed changes
  coverage without any assessment, so each pass also refreshes learners whose follow-ups changed after their
  measures were kept.
- **A teacher's read.** `GET /api/v1/activities/attempts/{id}/independence/` answers, for whoever may assess the
  work, the learner's measures on the outcomes the work's rubric assesses, with `refreshed_at`, `current_to` and
  `awaiting` (an assessment is still to be counted). Before the first refresh an outcome's evidence and measures
  are null, so a screen shows "Awaiting analysis" and no figure. No learner or parent reads them yet.
- **The evidence a teacher reads** (Edwin's marking workspace, section 8). The same read lists `work`: the
  learner's own activity work at the same school on an outcome the open work assesses, each with the support it
  was started with (as the event says it, so unknown stays unknown), where it stands, and the marks that stand as
  a percentage of the marks carried; then each follow-up still to be done, as scheduled. Go reads it from the
  records, so it is there before the first refresh and while Python is down. A draft and a cancelled follow-up
  are not listed.
- **The follow-up beside the first work, and the teacher's decision** (Edwin's marking workspace, section 12;
  migration 00384). Once a follow-up task is assessed, the teacher's read of the first work carries a
  `comparison` on that follow-up: each side's marks as the assessment that stands gave them, as a percentage of
  the marks carried, with the support each was done with, and each criterion both rubrics name. It is null
  where either assessment gave no marks. The support is always said, because the two are like for like only
  where it was alike; Go does not adjust or hide a comparison whose support differed, it says so.
  `POST /api/v1/activities/follow-ups/{id}/decision/` records one of six decisions (confirm proficiency,
  schedule a retention assessment, continue the intervention, assign an advanced activity, schedule individual
  support, request further evidence) for whoever may assess the first work, once, with who decided and when;
  the work's history tells it. Recording a decision sets nothing else in motion yet. Neither is sent to the
  learner.
- **Tested.** The brief's golden fixture runs from the API through the outbox to the real Python service and
  back (`activity_independence_integration_test.go`; skipped where `python3` is absent): two successes and one
  not are 2/3; a guided success, a draft and a second delivery leave it there; a correction makes it 3/3; the
  superseded assessment arriving last changes nothing; transfer reads insufficient evidence until a follow-up is
  scored. The measures have their own tests in `analytics/tests/test_independence.py`.
- **Readings of the brief that are mine, for Edwin to confirm.** Success is the level `demonstrating`, the level
  Maple's reports already count as met. "A recorded change" of strategy is work revised after it was returned.
  Retention needs a follow-up of purpose `retention`, which nothing schedules yet, so it reads insufficient
  evidence. The retention window is 120 days and the delay is 7. Days are counted in UTC. Projects are left out.
  Work assessed before this step has no event and is not in the measures; nothing was backfilled.
- **Not built.** Where the measures and the label show (a new visible control, so it needs a design). An alert on
  the age of a waiting event. Events for assignments, exercises and papers, whose results the mastery engine
  already receives. Nothing here changes a grade, a level or the Skill Tree.

### Step 8: the pilot seeded for two schools and an independent learner

The design seeder (`api/cmd/seed-design`, step "the learning pilot") now stores the pilot, so a local design
database has Senior One Mathematics as the syllabus has it and Maize or beans? at every stage of its journey.

- **Through the API, not into the tables.** The seeder imports Senior One Mathematics as the curriculum import
  does, then mounts the learner's and the teacher's activity routes in its own process and signs in as each
  person. Every draft, hand-in, second part, assessment, correction and follow-up is made by the request a screen
  would send, so the API's rules decided what is stored. Only the people, the second school, its class and the
  tutor's earlier piece of work are inserted directly, as the seeder inserts every school.
- **Time.** The API works in the present. Between steps a learner's records are moved back by the days that
  passed, and at the end each assessment's event is written again from the records, with the query the API uses,
  at the time of its assessment. For that the event's revision became the assessment's own place among the
  work's assessments rather than the count at the time of writing; when the API writes an event the two are the
  same number.
- **Who is in it.** Guidance is published by Maple's administrator: guided, with a prompt for Understand, Plan
  and Solve, on Maize or beans?, and independent on Algebra 1's Fencing the vegetable plot.

  | Where | Learner | Stage |
  | --- | --- | --- |
  | Maple Practice School, S1 Mathematics | the learner who signs in | assessed (equal profits, no return compared); follow-up open since yesterday |
  | | classmate | Fencing done alone, Maize or beans? all demonstrating, follow-up done in its window and assessed |
  | | classmate | handed in yesterday with the second part; waiting to be assessed |
  | | classmate | assessed, corrected the next day with a reason; the follow-up's window passed |
  | Maple Pilot School (new), S1 Mathematics | the learner who signs in | a draft: Understand and a plan |
  | | classmate | Fencing returned, improved, assessed; Maize or beans? assessed; follow-up handed in late (day 25) |
  | | classmate | not started |
  | No school | the independent learner | assessed by the tutor who set them Algebra work; follow-up scheduled, not yet open |

  New sign-ins are written to the accounts file with the others: the second school's teacher and learner, the
  independent learner and the tutor. The answers are sample content written for the demonstration.
- **Checked by the seeder each run.** One learner at each stage above, an event waiting for every assessment, and
  scope through the API: each piece of work handed in is read by the teacher who assesses it and is not found by
  the other school's teacher or the tutor. The independent learner's work is the tutor's only because the tutor
  set them work in the subject; no null school opens anything.
- **The measures.** The events are left pending, as the API leaves them; the dispatcher and Python work the
  measures out when the API next runs with analytics. Run once against the seeded database they came out as the
  journeys say: the missed follow-up reads coverage 0 of 1, the late one 1 of 1 with transfer met on one outcome
  of two, the improved work a strategy recovery, and the whole journey independent success and transfer on both
  Business Arithmetic outcomes.
- **Nobody has the label.** Independent application observed needs two different tasks done without prompts on
  the same outcome. Business Arithmetic's outcomes have one such task, the follow-up, because Maize or beans? is
  guided. A second independent task on those outcomes is needed before the label can be seen.
- **The Schools page's sample.** The public Schools page shows, for each level, the class and subject with the
  most topics. With the syllabus in, Lower Secondary is Senior One Mathematics, the class the sample names, where
  the page had shown Senior Three. The sample's four topics were written before the syllabus was held and two
  were not in it, so the sample now names the syllabus's first four topics and each one's first learning outcome
  (`mobile/src/mock/schools-page.ts`). The seeder refuses a sample topic, or a first objective, that is not the
  syllabus's for a class and subject imported from one, and stores nothing beside a syllabus. On phones the page
  lists every topic, so it shows fourteen where the sample shows four; that is the page's existing behaviour.
- **Unchanged.** The seeder's other printed figures are as they were. User Management makes up six fewer accounts
  to keep its totals, for the six new people.
- **Not done.** The pilot is not in `maple_design`; it arrives the next time that database is rebuilt. Screens
  for the new controls still wait for a design.

### The steps in assignments (25 December 2026)

Edwin, 24 December: the steps "should be woven into the learning activities", assignments included.

- **What a teacher sets.** `builder_config.guidance` on an assignment: a support level and a prompt for any step, by
  the same rules as an activity's (`activities.CheckGuidance`). Left out, the work asks for no steps, so a short quiz
  never asks for a plan.
- **What a learner keeps.** Their understanding and plan stand beside the solution (migration 00393) and go in with it;
  the teacher reads them above the solution, with the support the learner had. Neither is needed to hand in, and a plan
  alone is not work. Work begun keeps the support it began with.
- **Looking back.** Reflect opens once the work is marked, at PUT `/api/v1/learner/assignments/{ref}/reflection/`. It is
  kept apart from what was handed in and marked.
- **On the pages.** "Before you start" above My work, "Look back" on the marked page, and "Learning steps" in Create
  Assignment, drawn in the design build at `?steps=guided`. The teacher's control waits for Edwin's approval, so no
  assignment in a real build asks for the steps yet.

### Thinking again in exercises (25 December 2026)

The brief keeps quick practice short: "Occasionally ask for a justification or error correction after an independent
attempt." So an exercise asks for no plan. After a learner's first try, and then every third, `activities.AskAfter`
picks one question (migration 00394): the wrong answer worth the most marks, to say what went wrong, or with none wrong
the right answer worth the most, to say why it is right. Exercises under three questions never ask, and a written
answer is compared with its model answer instead. The learner may leave it, and it never changes the score. The card,
"Think again", is drawn in builds with the design's data and waits for Edwin's approval.

### Practice and a timed mock of a past paper (25 December 2026)

The brief asks past papers to "Separate practice and timed mock", keep the paper's content and timing, release the
review only under policy and preserve unfinished attempts. Until now every sitting showed a clock and opened each
solution as it was answered. A sitting is now one or the other (migration 00395, `practice_attempts.mode`):

- **Practice** is unchanged: an answer is checked and final, and its solution opens.
- **A timed mock** (`POST /api/v1/learner/practice-papers/{id}/mock/`) runs the paper's own minutes on the server's
  clock (`ends_at`), so leaving gives no time back. Answers may be changed and no mark or solution is sent, by the
  paper, the record or the Skill Tree's evidence, until it is submitted. When time is up, what was kept in time is
  marked; a sheet sent on the bell has 30 seconds to arrive.
- Practice left part-way is never overwritten: it has to be submitted before a mock starts. A page left open cannot
  write to a sitting of the other kind.

Maple keeps no record of extra exam time for a learner, so a mock gives everyone the paper's own minutes. Approved
extra time needs that record first. The choice between the two is drawn at `/learn/paper?sit` in builds with the
design's data and waits for Edwin's approval; real builds open every paper as practice.

### The final defence of a project (25 December 2026)

The brief asks projects to "Use brief, plan, investigation and final defence milestones. Record team and individual
evidence separately. Never infer individual mastery from a group upload alone." The brief, the proposal, the milestones
and each member's own contribution and assessment were there; nothing asked a member to answer for the work before they
were assessed on a report the team wrote together. A teacher may now end a project with one question (migration 00396,
`project_briefs.defence_question`):

- **Each member answers for themselves**, once the final report is in and until they are assessed, at POST
  `/api/v1/learner/subjects/{key}/projects/{activity}/defence/`. The question is told from the start. An answer is
  handed in once, and only the learner and their teachers read it, so nobody answers from another member's words.
- **Aloud counts the same.** The teacher writes down what the learner said, at POST
  `/api/v1/activities/projects/{team}/members/{learner}/defence/`. With `given` false they say instead why there is
  none, so one learner who is away does not hold up the group; it is recorded as no defence, never as a failed one, and
  the learner may still answer until they are assessed.
- **Nobody is assessed before one or the other stands** for the final report as last handed in. A report sent back is
  defended again, and the earlier defence stays for the teacher to read (`project_defences`, one for each hand-in).

A project that asks no question works as before. The question's box in the project form is drawn in builds with the
design's data, on real data at `/teach/assignments/new?type=project&form=defence`, and waits for Edwin's approval, so no
project in a real build asks for a defence yet; the learner's and the teacher's parts show only where one does.

### Questions in a lesson's video (25 December 2026)

A teacher may put up to six short questions at moments of a class's recording (migration 00397,
`lesson_video_prompts` and `lesson_video_replies`). A question asks what comes next, gives a moment to work something
out, sets the learner's answer beside the teacher's, or asks what they take away.

- **They belong to one recording.** A new recording starts with none, and the earlier recording's questions are offered
  back to be placed again. Each question keeps the transcript line said at its moment, and the teacher is told when the
  transcript there has changed since.
- **The video never stops by itself.** A question opens under the player when the video reaches it, with the words said
  there. The video pauses only when the learner starts to write. They may leave a question and answer it later.
- **A first answer stands**, and the teacher's note reaches the learner only with it. Only the learner, the class's
  teacher and the school's leaders read it. It is not marked and says nothing about mastery.
- **An answered question keeps its words, kind and moment.** Its note may be corrected, and taking it off keeps the
  answers. A recording with answers can't be deleted.

The teacher writes them at `/teach/attendance/{session}`, in the Recording & Chapters card. That button waits for
Edwin's approval: it is drawn only in builds with the design's data (`?questions=on` on real data). The learner's card
shows only where a teacher has set questions, so lessons in real builds stay as they are.

### Questions in a live class (25 December 2026)

A teacher may put up to twelve questions to a live class through Maple, whatever room the class meets in (migration
00398, `live_class_questions` and `live_class_answers`): a vote, a problem whose solutions the class compares, or a
short end task. Learners answer on their lesson page, `/learn/lesson?id=…`. The calls carry a few hundred bytes of
text, so a learner on a slow line, or one who can't join the room, still takes part.

- **Each learner answers first.** While a vote is open its teacher sees only how many have answered, and learners see
  nothing of the class. Totals and the right answer come once it closes, and totals only with three votes or more, so
  nobody learns what one classmate chose. A learner may change an answer until then.
- **Solutions are compared without names.** Once a problem has closed, its teacher picks up to four to show. The API
  sends learners the words alone.
- **The end task is between a learner and the teacher.** It stays open for a day, so a dropped connection doesn't cost
  an answer, and it can still be given after the class has ended.
- **One at a time.** Opening a vote or a problem closes the one before it. A timed vote takes answers for ten seconds
  past its time, for slow connections. A question that has closed is not opened again, and one learners have answered
  can't be removed.
- None of it is marked, and it says nothing about mastery.

The teacher writes and launches them from the host console's Pulse Quiz card (`/teach/host`). That waits for Edwin's
approval: it is drawn only in builds with the design's data (`?questions=on` on real data), and in real builds the card
still says it is not connected. The learner's cards show only where a teacher has asked something. The card's
neighbours (comprehension, breakout rooms and chat) still wait for TM5 in `docs/live-classes-teams.md`.

### Questions in a book (25 December 2026)

A teacher may ask a class of theirs up to forty questions about the pages of a library book Maple holds (migration
00399, `library_questions` and `library_question_answers`). They are written and answered in the book itself,
`/learn/library/[id]`, on one card under its pages.

- **A question opens at the last of its pages**, when the learner reaches it or reads past it. Someone who jumps ahead is
  not stopped; the question waits in the card's list. It never blocks reading, and may be left and answered later.
- **It points back to the text.** Each names its pages, with a few words from the page if the teacher adds them, and
  Look Back turns to them. What the learner has written stays while they look.
- **It belongs to one edition**, the file's fingerprint. When the file is replaced its pages may have moved, so learners
  aren't asked again until the teacher has checked each question against the new file.
- **A first answer stands**, and the teacher's note comes only with it. Only the learner, the class's teacher and the
  school's leaders read an answer. None of it is marked, and it says nothing about mastery.
- An item that is only a web address, or a teacher's guide, takes no questions, and neither does a book the class
  can't open.

The card waits for Edwin's approval, so it is drawn only in builds with the design's data.

### Files on a learner's work (25 December 2026)

A learner may put photographed pages and documents with the boxes of an Activity of Integration: what information
matters, each task, and each question of the second part (migration 00400, `activity_attempt_files` and
`activity_submission_files`; `api/internal/activities/files.go`). The page's paperclip and camera add them.

- **The teacher's "Allow notebook photos" opens a box.** Understand opens the information box, and Solve the answers of
  both parts. Without guidance every box takes files.
- **JPEG, PNG, PDF, Office and text files, up to 15 MB**, told by what the file holds. A photo is redrawn upright, so
  what its camera wrote into it, such as where it was taken, is dropped. Up to 6 files with a box and 20 with the work.
  There is no virus scanner: only the learner and a teacher who may assess the work can open a file, and only a
  picture or a PDF opens in the browser; anything else is downloaded.
- **A task shown on an attached page counts as answered** at hand-in, so work done on paper needs no typing.
- **A hand-in keeps its own list of files.** One taken out later leaves the draft and stays with what was handed in; one
  never handed in is deleted. The teacher reads the latest hand-in's files, and the second part's once that is in.
- **Adding a file leaves the work's revision alone**, so it never overwrites what another device wrote. Handing in waits
  for a file still on its way.
- The teacher opens them on the marking workspace's Evidence tab.

Not built: voice and video, files on a squad's message, and files on projects and practicals.

## 4. Order of work after this

1. Revision on a draft and a conflict for a stale save. Done.
2. Keep what was handed in each time, and a receipt for a repeated submit. Done.
3. Correct an assessment with a reason, superseding its evidence. Done in the API; its control on the marking screen waits for a design.
4. Version an activity, so an attempt stays on the version it started. Done as guidance versions; the task was
   already fixed once a learner starts.
5. Steps and prompts (Understand, Plan, Solve, Reflect) and the support level, in the contract first. Done in the
   API and contract; the controls wait for a design.
6. The changed condition as a locked second part (step 6a) and the independent follow-up with its own result
   (step 6b). Done in the API and contract; their controls wait for a design.
7. Events to Python and the independence indicators, with the golden fixture. Done (step 7); where the measures
   show waits for a design.
8. The Senior 1 pilot activity itself, seeded for two schools and an independent learner. Done (step 8).
9. The designs for the new controls, then the screens; a second independent task on Business Arithmetic's
   outcomes; Senior Two to Senior Four Mathematics.

Screens follow the approved designs. A new visible control waits for Edwin's approval; the API work does not.
