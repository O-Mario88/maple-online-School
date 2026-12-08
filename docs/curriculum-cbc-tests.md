# CBC programme: test register (phases 8b and 8c)

This register records every test in specification §72–74, each check in §75–79, and the §80 migration checks. For
each one it gives the automated test that proves it, where that test runs and what happened when it ran. It is
part 8b of [curriculum-cbc.md](curriculum-cbc.md) §12. Part 8c adds §81, a learner's journeys run through the
screens on desktop web, phone web, tablet width, the iOS simulator and an Android emulator. Part 8d's report,
[curriculum-cbc-report.md](curriculum-cbc-report.md), is built from this register.

## How to read it

- **Run:** 2026-12-08, on a clean copy of the committed tree with this change. That is the whole Go suite
  (`go test -count=1 -p 1 ./...` against Postgres) and the whole app suite (`npx jest`). The totals are under
  *Results*.
- **Platform:**
  - **API** is a Go integration test. It calls the real HTTP handlers on a Postgres database with the migrations
    applied.
  - **App** is a Jest test of the app's screens or logic, rendered with React Native Testing Library.
  - Neither one is a person using a browser or a phone. Those runs are in *§81 Cross-platform runs*: they go
    through the screens §81 names on each platform, and a row above is not run on a platform unless §81 says so.
- **Status** uses only the specification's four words:
  - **Pass:** the named tests prove the expected result and passed in this run.
  - **Fail:** the expected result is not met, usually because the capability is not built.
  - **Blocked:** it cannot be built or run until something outside the code is in place.
  - **Not Run:** it needs a run this register does not include.
  - A test not run is never marked Pass.
- **Defect / corrective action** is empty when there is none.
- File names are shortened:
  - `cur/` is `api/internal/curriculum/`, `sub/` is `api/internal/subjects/`, `off/` is `api/internal/offline/`.
  - `_it` is `_integration_test.go`. Any other short name, such as `library/`, is a package under `api/internal/`.
  - `app:` is a test under `mobile/src/`.

## Results

| Suite | Tests | Passed | Failed | Skipped |
|---|---|---|---|---|
| Go, 50 packages with tests (12 without), against Postgres | 520 | 520 | 0 | 0 |
| App (Jest), 261 suites | 1,904 | 1,904 | 0 | 0 |

| Status | §72–74 (41 tests) | §75–79 checks (54) | §80 checks (12) |
|---|---|---|---|
| Pass | 41 | 47 | 12 |
| Fail | 0 | 1 | 0 |
| Blocked | 0 | 6 | 0 |
| Not Run | 0 | 0 | 0 |

These counts are for the automated level, with NAV-12 from 8c's runs. The runs through screens on each platform
are counted in *§81 Cross-platform runs*.

- **Fail:** §76 *Evidence uploads work*. A project's evidence is written text only.
- **Blocked:** six §79 checks that need the phone app's protected offline reader, player and sync. They wait for
  the development builds and the video decision.
- **NAV-12**, the return journey, was Not Run in 8b because it is a run through screens. It passed in 8c (§81).
- **Added in 8b:** four tests closed gaps no test covered:
  - CBC-03 and CBC-05: Senior 2 and Senior 4.
  - CBC-09: a new curriculum version.
  - §75: a second hand-in.
  - NAV-15: the next learner on a shared device.

## §72 Curriculum tests

| ID | Test | Expected | Proved by | Platform | Status | Defect / corrective action |
|---|---|---|---|---|---|---|
| CBC-01 | Open Uganda Lower Secondary curriculum | Correct curriculum identity appears | `cur/programme_it` TestLowerSecondaryCarriesItsCompetencyBasedFramework, TestUgandaCurriculumIsRegisteredByDefault | API | Pass | |
| CBC-02 | Select Senior 1 | Correct configured compulsory subjects appear | `cur/setup_it` TestALearnersSubjectsFollowTheLowerSecondaryRules; `cur/combination_test` TestALearnerTakesEveryCompulsorySubjectAndTheClassesElectives; app: `features/auth/onboarding/wizard.test.ts` | API, App | Pass | |
| CBC-03 | Select Senior 2 | Correct subject combination rules apply | `cur/setup_it` TestSeniorTwoAndSeniorFourFollowTheirClassRules (new in 8b: 11 compulsory subjects and one elective; none, two, or a missing compulsory subject refused) | API | Pass | |
| CBC-04 | Select Senior 3 | Appropriate compulsory and elective rules apply | `cur/setup_it` TestALearnersSubjectsFollowTheLowerSecondaryRules; `cur/combination_test` TestSeniorThreeTakesOneOrTwoElectives | API | Pass | |
| CBC-05 | Select Senior 4 | Appropriate subject rules apply | `cur/setup_it` TestSeniorTwoAndSeniorFourFollowTheirClassRules (new in 8b: 7 compulsory subjects and one or two electives; none or three refused) | API | Pass | |
| CBC-06 | Select invalid subject combination | Backend rejects invalid registration | `cur/setup_it` TestALearnersSubjectsFollowTheLowerSecondaryRules and TestSeniorTwoAndSeniorFourFollowTheirClassRules (each refusal is a 400 from the API, whatever the app sends) | API | Pass | |
| CBC-07 | Apply authorized General Science alternative | Approved substitution operates correctly | `cur/setup_it` (refused without the school's arrangement); `cur/accommodations_it` TestAnArrangedAlternativeStandsInForWhatItReplaces; `cur/combination_test` TestAnAlternativeNeedingNoApprovalStandsInForTheSubjectsItReplaces | API | Pass | |
| CBC-08 | Configure school electives | Only available authorized electives are offered | `cur/offerings_it` TestASchoolChoosesTheElectivesItOffersInEachClass, TestALearnersElectivesAreTheOnesTheirSchoolOffers | API | Pass | |
| CBC-09 | Update curriculum version | Historical academic records remain intact | `sub/version_history_it` TestANewCurriculumVersionKeepsTheRecordsMadeUnderTheOldOne (new in 8b: a newer version replaces the class's, the old one is archived, and the learner's competency evidence, activity and assessed portfolio entry are unchanged); 8a's dry run for migrations | API | Pass | |
| CBC-10 | Inspect official learning outcome | Source traceability is available | `cur/programme_it` TestLowerSecondaryCarriesItsCompetencyBasedFramework (the framework's NCDC source, and the page of every element and rule); `sub/topic_it` TestATopicFromAHeldSyllabusSaysWhereItSits; `cur/sources_it` TestEachLevelListsTheNCDCDocumentsItHoldsAndAwaits | API | Pass | |
| CBC-11 | Attempt invalid class-topic association | Invalid association is rejected | `cur/alignment_it` TestAReviewerMapsABookAndItsChapterThenMarksItAligned (a topic of another level or version refused); `cur/setup_it` TestASetupMustComeFromTheCurriculum | API | Pass | |
| CBC-12 | Open incomplete curriculum configuration | Unverified data is not represented as official | `cur/alignment_it` TestALevelsResourcesAndPapersStartUnverified; `cur/coverage_it` TestEveryTopicIsListedAndNothingCountsBeforeItIsReviewed; `cur/sources_it` TestEachLevelListsTheNCDCDocumentsItHoldsAndAwaits | API | Pass | |

## §73 Resource tests

| ID | Test | Expected | Proved by | Platform | Status | Defect / corrective action |
|---|---|---|---|---|---|---|
| RES-01 | Publish a verified Senior 1 book | Appears in appropriate subject library | `sub/subjects_it` TestASubjectPageHasItsTopicsLessonsAndResources; `library/library_review_it` TestMapleReviewsItemsForEveryLearner | API | Pass | |
| RES-02 | Publish Senior 2 class notes | Appears under the correct topic | `sub/topic_it` TestATopicWorkspaceGathersItsOutcomesLessonsResourcesAndPastPaperQuestions; `library/library_related_it` | API | Pass | |
| RES-03 | Publish Senior 3 video lesson | Appears under verified learning outcomes | `sub/topic_it` TestATopicWorkspaceGathersItsOutcomesLessonsResourcesAndPastPaperQuestions (resources listed under the outcomes they are mapped to) | API | Pass | |
| RES-04 | Publish a past paper | Correct examination metadata is displayed | `pastpapers/pastpapers_it`; `practice/practice_it` TestAPracticePaperCarriesItsPastPapersLabel; app: `features/learner/exam/past-papers-screen.render.test.tsx` | API, App | Pass | |
| RES-05 | Map individual past-paper question | Appears in relevant topic practice | `sub/topic_it` (the topic's past paper questions); `cur/alignment_it` (question mapping) | API | Pass | |
| RES-06 | Publish an assignment | Appears in the correct academic context | `learning/learning_it` TestAssignmentLoopEndToEnd, TestOtherSchoolsSeeNothing | API | Pass | |
| RES-07 | Publish an exercise | Correct learning outcome is associated | `sub/exercises_it` TestATeacherWritesAnExerciseForATopicAndOutcome | API | Pass | |
| RES-08 | Publish an Activity of Integration | Correct activity workspace opens | `sub/activities_it` TestATeacherWritesAnActivityOfIntegrationAgainstTheCurriculum, TestALearnerDoesAnActivityAndATeacherAssessesItAgainstTheRubric; app: `features/learner/subjects/activity.test.ts` | API, App | Pass | |
| RES-09 | Publish project work | Correct project workspace opens | `sub/projects_it` TestATeacherWritesAProjectAgainstTheCurriculum, TestALearnerCarriesOutAProjectFromProposalToAssessment | API | Pass | |
| RES-10 | Publish practical activity | Correct practical instructions and evidence requirements appear | `sub/practicals_it` TestATeacherWritesAPracticalWithItsObjectivesSafetyAndProcedure; app: `activity.test.ts` "names what a practical records" | API, App | Pass | |
| RES-11 | Attempt publication without required mapping | Publication is prevented or routed for review | `library/library_review_it` TestItemsBeyondTheirAuthorArePlacedOnTheCurriculum; `api/internal/activities/model_test.go` TestCheckActivityRefusesToPublishWithoutItsParts | API | Pass | |
| RES-12 | Map one book to multiple topics | One resource identity is preserved | `cur/alignment_it` (both mappings are on the book, never a copy of it); `cur/coverage_matrix_test` TestACellCountsEachResourceOnceAndJudgesItByItsOutcomes | API | Pass | |
| RES-13 | Open legacy examination material | Correct legacy designation appears | `practice/practice_it` TestAPracticePaperCarriesItsPastPapersLabel; `cur/alignment_it` TestAPastPaperIsLabelledOnlyByAReviewer; app: `features/learner/exam/past-papers.test.ts` "names what kind of paper" | API, App | Pass | |
| RES-14 | Open unreviewed resource | Approval restrictions are respected | `library/library_it` TestWhoSeesWhichLibraryItem; `library/library_review_it` TestASchoolReviewsItsLibraryWhenItChooses; the library stage tests | API | Pass | |

## §74 Navigation tests

In this table, Pass means the screen or route does the right thing under test. The runs through the screens on
each platform are in *§81 Cross-platform runs*.

| ID | Test | Expected | Proved by | Platform | Status | Defect / corrective action |
|---|---|---|---|---|---|---|
| NAV-01 | Select Subjects from Home | Complete class-specific Subject Library opens | app: `features/learner/subjects/SubjectLibrary.render.test.tsx`; `sub/subjects_it` TestALearnersLibraryListsTheirClassesThenTheirSetUpsOtherSubjects | App, API | Pass | |
| NAV-02 | Select Mathematics | Correct class-specific Mathematics page opens | app: `SubjectLibrary.render.test.tsx`; `sub/subjects_it` TestASubjectPageHasItsTopicsLessonsAndResources, TestASubjectTheLearnerDoesNotHaveIsNotFound | App, API | Pass | |
| NAV-03 | Select a topic | All relevant authorized resources appear | `sub/topic_it` TestATopicWorkspaceGathersItsOutcomesLessonsResourcesAndPastPaperQuestions, TestATopicWorkspaceIsOnlyForTheLearnersOwnSubjectsTopics, TestATopicWorkspaceListsTheTopicsOwnActivitiesProjectsAndPracticals | API | Pass | |
| NAV-04 | Open book | A4-style Digital Reader opens | app: `features/learner/library/library-screen.render.test.tsx` "opens the A4 Reading Workspace"; `SubjectLibrary.render.test.tsx` "its book opens in the reader" | App | Pass | |
| NAV-05 | Open class notes | Vertically scrolling notes reader opens | app: `features/learner/reader/catalog.test.ts` and `reader-view.test.ts` (a book that scrolls, and the place the learner left) | App | Pass | |
| NAV-06 | Open recorded lesson | Correct video player opens | app: `SubjectLibrary.render.test.tsx` "plays its recorded lessons" (opens the lesson); reader `catalog.test` "a video plays in parts" | App | Pass | A recording a teacher pasted as a link plays where the link points. Maple-hosted video waits for the video decision in [offline-learning.md](offline-learning.md) §4 |
| NAV-07 | Open interactive past paper | Correct examination workspace opens | app: `SubjectLibrary.render.test.tsx` "opening in the exam simulator"; `features/learner/exam/paper-screen.render.test.tsx` | App | Pass | |
| NAV-08 | Open assignment | Correct assignment opens | `learning/learning_it` TestAssignmentLoopEndToEnd; the app's assignment screen tests | API, App | Pass | |
| NAV-09 | Open exercise | Practice workspace opens | app: `exercise.test.ts` "opens only one of the subject's exercises from the address" | App | Pass | |
| NAV-10 | Open Activity of Integration | Correct integration workspace opens | app: `activity.test.ts` "is one of the subject's, or none"; `sub/activities_it` (another subject's address is 404) | App, API | Pass | |
| NAV-11 | Open project | Correct project workspace opens | app: `project.test.ts` "reads the project in the address" | App | Pass | |
| NAV-12 | Return from resource | Original subject or topic context is restored | The subject's tab and topic are held in the address (`SubjectLibrary.render.test.tsx` sets `topic`), so going back returns to them. 8c: `e2e/real/cbc-journeys.spec.ts` opens a recorded lesson and goes back to the subject's Video Lessons tab at desktop, tablet and phone width; on the iOS simulator and the Android emulator Back did the same (§81) | Web, iOS, Android | Pass | |
| NAV-13 | Select main Subjects navigation again | Complete Subject Library opens | app: `SubjectLibrary.render.test.tsx` | App | Pass | |
| NAV-14 | Switch academic class | Correct new academic context appears | app: `features/learner/account/account.test.ts` "moves the set-up to another class"; `sub/subjects_it` TestALearnersLibraryListsTheirClassesThenTheirSetUpsOtherSubjects | App, API | Pass | |
| NAV-15 | Switch learner account | No previous learner's private data is exposed | app: `lib/auth/auth-context.render.test.tsx` (new in 8b: signing out, or the API ending the session, leaves the query cache empty for the next learner); each API route reads only the signed-in learner (the `_it` refusals above) | App, API | Pass | |

## §75 Activity of Integration tests

All rows except the last are proved by `sub/activities_it` TestATeacherWritesAnActivityOfIntegrationAgainstTheCurriculum
(*write*) and TestALearnerDoesAnActivityAndATeacherAssessesItAgainstTheRubric (*do*), with `activity.test.ts` in
the app.

| Check | Proved by | Platform | Status | Defect / corrective action |
|---|---|---|---|---|
| Teachers can create activities linked to relevant learning outcomes | *write*: an outcome of another topic is refused | API | Pass | |
| Activities display complete scenarios and tasks | *do*: the learner opens it with its steps; app "lines up the steps, the due date…" | API, App | Pass | |
| Learners can save drafts | *do*: save, then change before handing in; app "starts a draft from the saved work" | API, App | Pass | |
| Supporting information is accessible | *do*: the learner reads the framing, materials and expected output | API | Pass | |
| Learners can submit appropriate evidence | *do*: handing in without every kind of evidence is refused; app "says which evidence is still missing" | API, App | Pass | Photos as evidence wait for upload signing (curriculum-cbc.md §13); evidence is written for now |
| Teachers can assess using applicable criteria | *do*: assessed on the rubric's criteria; TestAnActivityOfIntegrationIsScoredOnNCDCsGrid | API | Pass | |
| Feedback is correctly released | *do*: reflecting before feedback is refused, and the learner reads each criterion's level and comment afterwards | API, App | Pass | |
| Restricted solutions remain protected before submission | *do*: the teacher's notes are empty in the learner's view | API | Pass | |
| Learning outcomes receive appropriate evidence associations | *do*: only the criterion that assesses an outcome becomes evidence, at the teacher's level; returned work records none | API | Pass | |
| Duplicate submission requests do not create duplicate records | *do* (new in 8b): handing the same work in again is refused and the learner has one attempt | API | Pass | |
| Offline preparation does not bypass subscription or assessment rules | `off/offline_it` TestAPremiumLearnerSavesABookOfflineForSevenDaysAndRenewsItByHand: only a book Maple holds can be saved, so an activity cannot be taken offline; TestOnlyPaidPremiumLearnersMaySaveBooksOffline | API | Pass | |

## §76 Project work tests

Proved by `sub/projects_it` TestATeacherWritesAProjectAgainstTheCurriculum (*write*),
TestALearnerCarriesOutAProjectFromProposalToAssessment (*carry out*) and
TestATeacherFormsGroupsAndAssessesEachMemberOnTheirOwn (*groups*).

| Check | Proved by | Platform | Status | Defect / corrective action |
|---|---|---|---|---|
| Projects can be created against valid curriculum outcomes | *write* | API | Pass | |
| Individual and group projects function correctly | *carry out*, *groups*; TestAnIndependentLearnersProposalNeedsNoApproval | API | Pass | |
| Teachers can approve proposals | *carry out*: returned without feedback is refused, returned, then approved | API | Pass | |
| Learners can manage milestones | *carry out*: save, hand in, sent back, hand in again, accepted | API | Pass | |
| Evidence uploads work | Not built: a project's evidence is written, and photographs, sketches and video wait for upload signing | — | Fail | No uploads. Corrective action: upload signing for evidence (curriculum-cbc.md §13) |
| Teacher feedback is retained | *carry out*: the returned proposal and milestone keep their feedback | API | Pass | |
| Individual group contributions are recorded | *carry out* (each learner's own contribution); *groups* (each member's contribution before the final report) | API | Pass | |
| Final reports can be submitted | *carry out*: refused before every milestone is in, then sent; *groups*: no change after it | API | Pass | |
| Applicable practical demonstrations can be verified | `sub/practicals_it` TestASupervisedPracticalIsVerifiedBeforeItCountsAsEvidence | API | Pass | A demonstration video waits for a picker of the library's videos (§13) |
| Project assessment uses the configured rubric | *carry out*: assessed criterion by criterion | API | Pass | |
| Historical project records remain accessible to authorized users | *carry out*; `sub/version_history_it` (records kept across a new version); TestThePortfolioHoldsOnlyTheLearnersOwnWork | API | Pass | |
| Project completion does not automatically generate unsupported competency claims | *carry out*: a criterion with no outcome makes no evidence; TestSkillsComeOnlyFromAssessedWork | API | Pass | |

## §77 Competency assessment tests

| Check | Proved by | Platform | Status | Defect / corrective action |
|---|---|---|---|---|
| Learning outcomes are correctly linked to assessments | `sub/activities_it`, `sub/projects_it`: evidence names the criterion's outcome | API | Pass | |
| Applicable criteria and descriptors are used | TestAnActivityOfIntegrationIsScoredOnNCDCsGrid; TestAnAdvancedSecondaryActivityOfIntegrationIsScoredOnBasesOfAssessment; `cur/sources_it` TestEachHeldConstructDescribesItsFiveLevels | API | Pass | |
| Teacher feedback persists | `sub/activities_it`, `sub/projects_it` (the learner reads it after return) | API | Pass | |
| Practical evidence can be verified | `sub/practicals_it` TestASupervisedPracticalIsVerifiedBeforeItCountsAsEvidence, TestOnlyAPracticalCarriesAVerification | API | Pass | |
| Assessment results are versioned | `sub/version_history_it` (each piece of evidence keeps the curriculum version it was made under) | API | Pass | |
| Curriculum coverage and learner achievement are calculated separately | `sub/progress_it` TestProgressKeepsCoverageApartFromCompetency; `sub/progress_test` TestMeasuresCountWhatTheyNameAndNothingElse | API | Pass | |
| Watching a video alone does not establish competency | `sub/progress_it`: opening a book and attending a lesson cover the topic and assess nothing | API | Pass | |
| Reading a book alone does not establish competency | as above | API | Pass | |
| Completing a group activity does not automatically establish equal individual achievement | `sub/projects_it` TestATeacherFormsGroupsAndAssessesEachMemberOnTheirOwn | API | Pass | |
| Values are not improperly converted into numerical character grades | `sub/activities_it` *write*: an activity naming a value is refused, since values are never assessed | API | Pass | |
| Official assessment rules are not replaced by unsupported Maple grading formulas | TestAnActivityOfIntegrationIsScoredOnNCDCsGrid (the score is NCDC's grid and adds no evidence); `sub/record_it` TestALearnersConstructsGiveTheSubjectGradeWhereTheSchoolReadsIt, TestASubjectNotAssessedByConstructsHasNoRecord | API | Pass | |

## §78 Curriculum coverage tests

Proved by `cur/coverage_it`, `cur/coverage_matrix_test`, `cur/content_queue_test` and `cur/content_tasks_it`.

| Check | Proved by | Platform | Status | Defect / corrective action |
|---|---|---|---|---|
| Every verified topic appears in the coverage dashboard | TestEveryTopicIsListedAndNothingCountsBeforeItIsReviewed | API | Pass | |
| Missing resources are correctly identified | TestOnlyMissingPartialAndOutdatedCellsAreGaps; TestGapsComeFromTheCoverageMatrix | API | Pass | |
| Multiple resources do not inflate learning outcome coverage | TestCoverageCountsOutcomesNotResources; TestACellCountsEachResourceOnceAndJudgesItByItsOutcomes | API | Pass | |
| Unapproved content does not count as approved curriculum coverage | TestEveryTopicIsListedAndNothingCountsBeforeItIsReviewed | API | Pass | |
| A book mapped to several topics is not unnecessarily duplicated | TestACellCountsEachResourceOnceAndJudgesItByItsOutcomes; `cur/alignment_it` | API | Pass | |
| Inapplicable activities are not incorrectly reported as missing | TestAKindThatDoesNotApplyIsNeverMissing | API | Pass | |
| Publication updates refresh curriculum coverage | TestPublishingAnExerciseOrActivityRefreshesCoverage | API | Pass | |
| Archived resources are removed from active coverage where appropriate | TestCoverageCountsOutcomesNotResources: an archived video no longer counts | API | Pass | |

## §79 Offline functionality tests

Offline is built as far as the server: licences behind `OFFLINE_LEARNING`
([offline-learning.md](offline-learning.md) §5, step 1). The encrypted packages, the protected reader on the phone
and local learning records come with steps 2 to 4. Those steps need development builds, which wait for Edwin's
Expo, Apple and Google accounts (that document's decision 5). Video waits for a DRM vendor and Maple-hosted video
(decision 1).

| Check | Proved by | Platform | Status | Defect / corrective action |
|---|---|---|---|---|
| Non-Premium learners cannot save protected educational content offline | `off/offline_it` TestOnlyPaidPremiumLearnersMaySaveBooksOffline (free month, Basic, Pro refused); `off/rules_test` TestOnlyPaidPremiumOpensOffline | API | Pass | |
| Premium learners can save eligible curriculum resources | TestAPremiumLearnerSavesABookOfflineForSevenDaysAndRenewsItByHand (a licence for a book Maple holds) | API | Pass | The licence is issued; the encrypted copy on the phone is step 2 (next row) |
| Saved books open in the protected reader | Not built: the phone apps have no protected reader yet | — | Blocked | Step 2 needs development builds (decision 5) |
| Saved videos open in the protected player | Not built: Maple hosts no video and the app has no player | — | Blocked | Decision 1 (DRM vendor and video hosting) |
| Authorized saved activities remain accessible | Not offered: offline is documents first, and only a book Maple holds can be saved | — | Blocked | After documents, by the same decisions |
| Learning activity is recorded locally | Not built (step 4, the sync engine) | — | Blocked | Step 4 follows step 2 |
| Offline access expires within seven days | TestALicenceLastsSevenDaysAtMostAndNeverPastPremium; TestAPremiumLearnerSavesABookOffline… (expired until renewed) | API | Pass | Enforcement on the phone comes with step 2 |
| Reconnection does not automatically renew offline authorization | TestAPremiumLearnerSavesABookOffline…: saving again gives the same licence with no extra days; renewal is only by request | API | Pass | |
| Manual renewal reuses unchanged encrypted content | TestAPremiumLearnerSavesABookOffline…: renewal keeps the saved copy unless the file changed | API | Pass | Measuring renewal traffic is step 2 |
| Subscription expiration is respected | TestALicenceEndsWithPremiumAndRenewalNeedsPremium | API | Pass | |
| Unauthorized external file access is prevented | Not built: no file is saved to a device yet | — | Blocked | Step 2 (decryption in memory, never plaintext on disk) |
| Synchronization does not create duplicate submissions or assessment records | Not built (step 4). Online, a second hand-in is refused (§75) | — | Blocked | Step 4 keeps submit-once |

## §80 Migration tests

Proved by 8a's dry run (`api/internal/dryrun`, [curriculum-cbc.md](curriculum-cbc.md) §12) and its tests. The run
on a copy of the design database kept all 1,207 recorded rows through the migrations and back.

| Check | Proved by | Platform | Status | Defect / corrective action |
|---|---|---|---|---|
| Original resource identifiers are preserved | `dryrun_it` (rows recorded by primary key and checked after migrating and after rolling back) | API | Pass | |
| Learner subject registrations remain intact | `dryrun_it` (registrations and enrolments are kept tables) | API | Pass | |
| Existing historical curriculum associations remain traceable | `dryrun_it`; `sub/version_history_it` | API | Pass | |
| Reading positions remain available | `dryrun_it` (reading places are kept) | API | Pass | |
| Bookmarks remain available | `dryrun_it` (a bookmark kept, and a deleted one caught) | API | Pass | |
| Video progress remains available | `dryrun_it` (engagement and progress are kept tables) | API | Pass | |
| Assessment history remains intact | `dryrun_it` (competency evidence, activity assessments, grade records, report cards) | API | Pass | |
| Previous assignments remain accessible where authorized | `dryrun_it` (assignments and submissions) | API | Pass | |
| Teacher compensation records are unchanged | `dryrun_it` (teacher pay) | API | Pass | |
| Existing school records are not lost | `dryrun_it` (schools and memberships) | API | Pass | |
| Ambiguous resource mappings are flagged | `dryrun` report (misclassified, more than one level, aligned with no mapping) | API | Pass | |
| Migration can be rolled back safely | `dryrun_it`; `postgres_test` TestADatabaseMigratesToAVersionAndRollsBackToIt | API | Pass | On a database with Primary adaptation imported, 00072 refuses to roll back; the way back for a live database is its backup. A backup of the live database has not been dry-run (§13) |

## §81 Cross-platform runs

§81 asks for the critical journeys on desktop web, mobile web, iPhone, Android and tablet layouts, and says a
native feature is not passed because it works in a desktop browser. 8c ran a learner's journeys through the
screens, on 2026-12-08, on the committed tree. The data was a scratch copy of the design database. The learner
was the design learner, in Biology, Senior 3, whose subject has topics, recorded lessons, Activities of
Integration and projects.

- **Desktop web (1440 wide), tablet (820 × 1180, touch) and phone web (390 wide)** are automated:
  `mobile/e2e/real/cbc-journeys.spec.ts`, run with `scripts/test-real.mjs` on the exported web build against
  the API.
  - On each width it goes from the Subjects menu to the Subject Library and the subject page. It opens a
    recorded lesson and goes back, and opens an exercise, an Activity of Integration and a project from their
    addresses. It opens the learner's assignments, past papers, library and progress, then a teacher's page.
  - Every page is checked for a crash, an error, text that should not show and sideways scrolling, and scanned
    with axe-core (WCAG 2.0–2.2 A and AA). The exercise it opens is written by the design teacher through the
    API and deleted afterwards.
  - It passed: 30 pages opened at the three widths, and none scrolled sideways.
  - The digital reader with a book Maple holds is `e2e/real/reader.spec.ts`, which passed on desktop and phone
    web.
- **iPhone** is the iOS simulator (iPhone 18 Pro, iOS 27.0) running the committed app in Expo Go against the
  same API. The same journey was done by hand, with a screenshot of each step, then signing out.
- **Android** is an emulator (Pixel, Android 16) running the committed app in Expo Go. The same pages were opened
  by their addresses, with a screenshot of each, then a recorded lesson and the Back key.
  - The emulator was slow enough on this machine for Android to show *isn't responding* while pages loaded. Each
    page was read once it had drawn.
- **Physical iPhone and Android** were not run: **Blocked** until devices and development builds exist.

| §81 check | Desktop web | Phone web | Tablet | iOS simulator | Android emulator | Defect / corrective action |
|---|---|---|---|---|---|---|
| Curriculum navigation | Pass | Pass | Pass | Pass | Pass | |
| Subject selection | Pass | Pass | Pass | Pass | Pass | |
| Resource discovery | Pass | Pass | Pass | Pass | Pass | The subject page's tabs list its lessons, exercises, activities and projects |
| Digital reader | Pass | Pass | Not Run | Not Run | Not Run | The native runs opened books held as links, which open outside the app. Run a book Maple holds at tablet width and in the native apps |
| Video playback | Blocked | Blocked | Blocked | Blocked | Blocked | The lesson opens on every platform with *Play the recording … opens in your browser*. Maple has no player of its own: decision 1 in [offline-learning.md](offline-learning.md) §4 |
| Exercises | Pass | Pass | Pass | Pass | Pass | On Android the exercise opened with its title, question count and *Not tried yet*; the emulator did not scroll to the question |
| Assignments | Pass | Pass | Pass | Pass | Pass | |
| Past-paper practice | Not Run | Not Run | Not Run | Not Run | Not Run | The past papers open with *Start Practice* on every platform, but no paper was attempted through the screens (NAV-07 is proved at the app level). Add starting a paper to the journeys |
| Activities of Integration | Pass | Pass | Pass | Pass | Pass | |
| Project work | Pass | Pass | Pass | Pass | Pass | |
| Learning progress | Pass | Pass | Pass | Pass | Pass | |
| Responsive layout | Pass | Pass | Pass | Pass | Pass | No page scrolled sideways at any width; no native screen was cut off |
| Accessibility | Pass | Pass | Pass | Not Run | Not Run | Failed in 8c's first run; after the fixes below axe finds no critical or serious problem on any learner page at the three widths. No screen reader was run on the native apps |
| Authorization | Pass | Pass | Pass | Pass | Pass | A teacher's page shows *This page isn't part of your account*; see below for the API |
| Secure offline functionality | Blocked | Blocked | Blocked | Blocked | Blocked | As §79: the protected reader, player and sync wait for development builds and decision 1 |
| NAV-12 Return from resource | Pass | Pass | Pass | Pass | Pass | Back from a recorded lesson returns to the subject's Video Lessons tab |
| NAV-15 Switch learner account | Not Run | Not Run | Not Run | Pass | Not Run | Proved at the app level (§74). On iOS, signing out left an empty sign-in form, and a learner page's address opened only sign-in |

Counted by cell, the 85 runs are 61 Pass, 10 Blocked and 14 Not Run, with none failing, and the physical
devices are Blocked.

**Accessibility.** 8c's first run found these critical and serious axe findings, in nodes, on each learner page:

| Page | Desktop critical | Desktop serious | Tablet serious | Phone serious |
|---|---|---|---|---|
| Subject Library | 1 | 25 | 3 | 3 |
| Subject page | 1 | 14 | 18 | 14 |
| Recorded lesson | 1 | 1 | 1 | 1 |
| Exercise | 1 | 16 | 16 | 16 |
| Activity of Integration | 1 | 13 | 13 | 13 |
| Project | 1 | 13 | 13 | 13 |
| Assignments | 1 | 3 | 3 | 3 |
| Past papers | 2 | 2 | 3 | 1 |
| Library | 11 | 0 | 1 | 1 |
| Learning progress | 1 | 0 | 0 | 0 |

- Tablet and phone have no critical findings.
- On desktop, `aria-required-children` (one node on every page, two on Past papers) and, in the Library,
  `aria-required-parent` (ten nodes) are critical. The same node on every page points at the desktop frame
  rather than a page, but the run kept counts, not the nodes, so which element it is is still to be read.
- The serious ones are low colour contrast (the subject page and its exercise, activity and project panels, six
  to ten nodes each), an accessible name that does not match the visible label (up to 17 nodes in the desktop
  Subject Library), one prohibited ARIA attribute in the Subject Library and one small touch target in the
  Library.
- Corrective action, now taken: each failing element was found and fixed by rule.
  - `aria-required-children`, the desktop top bar: More sat inside the page tabs' list. The list now holds only
    the tabs, with More beside it. On Past papers the Library menu marked its links as a menu; it is now a
    navigation landmark.
  - `aria-required-parent`, the Library: its class buttons were tabs with no list; the row is now their tablist.
  - `aria-prohibited-attr`, the Subject Library: the lessons-attended track was a labelled plain box; it is now a
    progress bar with its value, as is a book's reading meter.
  - `label-content-name-mismatch`: rows, tiles and cards were read by a label that reworded what they show
    (*Mathematics, P7* for a row showing *Mathematics 9 resources*). As the shared rows already do, each is now
    read by the words it shows, and what it opens or a topic's status is its hint. This covers the class picker,
    subject rows, the subject's resource counts, lesson, paper, activity, exercise, project and file rows, topic
    rows, the lesson's video card, the past papers' Saved Papers and Practice History, and the phone's paper
    cards.
  - `color-contrast`: the secondary text colour (`Maple.secondary`) is a shade darker, `#596880`, so it is
    4.5:1 or more on white and every soft tint, and a danger badge such as *Overdue* uses the darker error red,
    as success and warning badges already do.
  - `target-size`: the Library's *See All* is 24px tall without overlapping the row below.
- Re-run on the fixed build: axe finds no critical or serious node on any of the 33 scans (the ten pages above
  and a recorded lesson, at three widths). `cbc-journeys.spec.ts` and `subject-library.spec.ts` pass, with no
  findings on any of the journey's 30 pages.
- Gate G13's app-wide limits are lowered to the new counts: desktop critical 42 to 14 and serious 85 to 17,
  phone serious 22 to 14, phone critical 3. What remained was on pages outside the CBC learner journey: the home
  page, schools, network, plans, messages and school onboarding.
- Those were fixed next, and G13's axe limits are now 0 at both widths: on every served page, as its owner, axe
  finds no critical or serious node. The public top bar's links and the School Network's sidebar sections are
  navigation landmarks rather than a menubar and menus; the school lists on Schools sit in their tablist; the
  streak dots, a school's crest and a campus tile with no photo are named pictures; the home page's *To do*
  uses the darker orange (4.58:1 on its tint) and the *Most Popular* badge the darker warning gold (5.19:1 with
  white); the school set-up steps are buttons that each say where they stand, not a progress bar holding
  buttons; the live class's *Join Class* button is read as "Join Class:" and the class; and the message thread,
  the Academics counts strip and the phone home's subjects strip take focus so they can be scrolled from the
  keyboard.

**Authorization at the API.** In the same run, a learner asking for a class they are not in gets 404. A learner
writing an exercise gets 403, and 400 (*You don't teach at that school.*) when the request names the class's
school. Either way no exercise is made. The two refusals answer with different codes. That is not a leak, but a
learner naming a school could get 403 too.

## Not Run here, and where it runs

- §81's runs are a learner's journeys. A teacher's, parent's or school leader's screens were not run through on
  each platform; their tables above are proved at the API and app levels only.
- Physical iPhone and Android stay **Blocked** until devices and development builds exist. A simulator or an
  emulator runs the app in Expo Go, which is not the app a learner installs, and has no protected storage to test.
- The digital reader with a book Maple holds was run on desktop and phone web (`e2e/real/reader.spec.ts`), not at
  tablet width or in the native apps, which opened books held as links.
