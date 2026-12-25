# The brief's 25 checks, run again on 25 December 2026

The first run, on 24 December, is in the report: 2 passed, 18 failed, 1 was blocked and 4 were not run. This is where each
stands after the fix plan. S01 to S18 are in `fixes-squads.md`.

Two results are given, because a rule can hold on the server and still have no page to use it from. **On the server** is the
Go API and the Python analytics, tested on throwaway databases and through the journeys. **In the app** is whether a
person can do it there today. "Needs a screen" is recorded as a **Fail** in the app: the brief counts a missing feature
as one. All of those wait for Edwin to approve a design, unless another owner is named.

On the server 21 pass, T03 passes all but one row, M01 fails, C01 is Blocked and X01 was not run. In the app 12 pass, 10
fail for want of a screen or a reader of handwriting, C01 is Blocked and two were not run.

One pathway was followed closely: Senior 1 Mathematics in Uganda. A pass here does not certify another subject.

| Check | On the server | In the app | What shows it | What is left, and whose it is |
| --- | --- | --- | --- | --- |
| C01 every offering against its source | Blocked | Blocked | `curriculum-matrix.txt`, stage 8.2 | 47 NCDC and UNEB documents are not held, Senior 3 English and Geography among them. Edwin. Primary 7's "Fractions and Decimals" page does not follow the syllabus's topics; it is an approved page, so Edwin decides. |
| C02 a syllabus changed during an attempt | Pass | Pass | `TestASecondEditionOfTheSyllabusLeavesStartedWorkAsItWas` | A second real edition has never been imported. Some pages would still list a replaced edition's topics. |
| C03 missing evidence on an official export | Pass | Pass | `TestAnOfficialCardNamesAPracticalThatWasNeverAssessed` | The PDF and the public check name it; the card on the screen does not yet. Nothing records which practicals a syllabus itself requires. |
| T01 plan, teach, reconnect, attendance | Pass | Pass | `TestASchemeCoversTheChosenTerm`, `TestAClassThatEndedKeepsWhoCame`, `TestAClassEndedEarlyIsMeasuredToItsEnd`, `TestCatchUpWorkIsForWhoeverMissedTheClass` | Attendance reported by Microsoft Teams is Blocked: no test account. Catch-up work needs a screen. |
| T02 overlapping recipients | Pass | Fail | `TestAPreviewNamesOnlyLearnersTheTeacherTeaches`, `TestATeacherPreviewsThenPublishesOnlyToLearnersTheyTeach`, `TestStudyThatStopsOpeningSaysSoAndOffersTheFallback` | A teacher's page for setting study needs a screen. |
| T03 the eleven kinds of work | 10 pass, 1 Blocked | Fail | The table below | A join that fails inside Microsoft Teams. Setting a book report, an exercise or a timed paper needs a screen. |
| T04 a project with unequal contribution | Pass | Pass | `TestASilentMemberOfAGroupIsAssessedOnlyOnSomethingOfTheirOwn`, `TestWhatATeamHandedInIsKeptVersionByVersion`, second journey | Earlier versions and the group's mark need a screen. |
| T05 a book report returned and revised | Pass | Fail | `TestABookReportIsReturnedAndRevisedWithoutDoubleCredit` | Its pages need a screen. |
| M01 unreadable handwriting, another method, AI down | Fail | Fail | `TestAMisleadingSuggestionIsTurnedDownAndNothingOfItIsRecorded`, `TestAWrongSuggestionOnAnAssignmentIsRejectedAndNeverPosted` | Another method, a wrong suggestion and the assistant being off all hold, with a stand-in. Handwriting is not read at all: the teacher is told to look at the photo. Claude is connected when the production server is set up (Edwin, 25 December): `docs/production-setup.md`. |
| M02 draft, finalise twice, release, correct | Pass | Fail | `TestADraftIsTheTeachersUntilItIsReleased`, `TestADraftsLevelIsNoEvidenceUntilItIsReleased`, first journey | Correcting an activity is in the app. Draft, release and a reason on an assignment need a screen. |
| M03 an activity returned for improvement | Pass | Pass | `TestALearnerDoesAnActivityAndATeacherAssessesItAgainstTheRubric` | |
| M04 a timed paper before it closes | Pass | Fail | `TestAPaperSetToBeTimedIsSatOnceAndItsSolutionsWaitForTheDueDate`, `TestASquadTalksOfASetPaperOnceItsSolutionsOpen` | The learner's side works. Setting one needs a screen. No official paper is held. |
| P01 the four counts by hand | Pass | Fail | `TestDueOutcomesAreCountedAgainstWhatIsDueAndWhatWasAssessed` | Where the counts go needs a screen. |
| P02 repeats, missing evidence, a weak outcome | Pass | Pass | `TestAnOutcomeMarkedAndMissedIsWhatTheReportsAreAbout`, stage 3.3 and 3.4 | |
| P03 analytics stopped during marking | Pass | Pass | `TestAMarkedAssignmentUpdatesTheSkillTreeWithNobodyOpeningIt`, `TestAMarkChangedWhileItsEventIsWorkedOutStaysWaiting`, stage 3.1 | |
| R01 equal marks, different misconceptions | Pass | Pass | First journey: Amina and Joel both have 12 of 20 and are set different study | |
| R02 every kind opens its exact place | Pass | Pass | `TestEveryKindOfStudyOpensItsExactPlace` | A book's page beyond its last is not caught. |
| R03 expired, no data, nothing suitable | Pass | Fail | `TestStudyThatStopsOpeningSaysSoAndOffersTheFallback`, `TestLearnerFeedbackIsStoredOnceAndBarriersReachTheTeacherPrivately` | With nothing suitable, the learner is sent to the topic, and Command's coverage page shows the gap for an admin to assign. A teacher's page for answering a barrier needs a screen. |
| R04 the same finish sent twice | Pass | Pass | `TestLearnerFeedbackIsStoredOnceAndBarriersReachTheTeacherPrivately`, `TestAReportNeverUndoesFinishedStudy` | |
| R05 two rounds that fail, then a pass | Pass | Fail | `TestTwoRoundsThatDidNotHelpGoToTheTeacherForAChangedPlan`, `TestTheNextFreshMarkedWorkShowsWhetherAStudyHelped`, first journey | The teacher is told, and answers from a page that needs a screen. Whether learning lasts can only be seen with real learners. |
| F01 siblings, roles, a guardian removed | Pass | Pass | `journeys/families.py`, `TestASignedInPersonsAnswersAreNotKept`, `TestServeAsksForNoCopyToBeKept`, stage 9.2 | Pressed through on the iPhone simulator: two learners and a parent one after another on one phone, and a parent of two changing child. A removed guardian was checked on the web. Android was not run. |
| F02 month, term and corrected exports | Pass | Fail | `journeys/families.py`, `TestAPublishedCardIsCorrectedByANewEdition` | The reports agree in the app. Correcting a published card needs a screen. |
| X01 offline, a cut-off file, a licence | Not run | Not run | `TestAFileCutOffOrSentAgainIsKeptOnce` | Drafts and cut-off files hold. A licence that expires was not run: offline reading is behind a flag and its next step needs Edwin's Expo account. |
| X02 keyboard, screen reader, phone | Pass | Not run | 22 pages on the web, stage 9.2 | The web passes. On the iPhone simulator the names a screen reader would read were looked at on the pages used, but VoiceOver itself was not run, and nor was Android's TalkBack. |
| X03 load | Pass | Pass | `load-test.md` | No response-time budget is agreed. Edwin. |

## T03, one row for each kind of work

| Work | The failure that must not happen | On the server | What shows it |
| --- | --- | --- | --- |
| Assignment | A right answer with an unsupported method earns reasoning marks | Pass | `TestAMarkUnderTheTeachersOwnRubricReadsByItsCriteria`, first journey |
| Exercise | Repeated guesses overwrite formal competence | Pass | Stage 3.3 |
| Project | One learner's upload is evidence for everyone | Pass | `TestASilentMemberOfAGroupIsAssessedOnlyOnSomethingOfTheirOwn` |
| Practical | Theory alone meets the performance requirement | Pass | `TestASupervisedPracticalIsVerifiedBeforeItCountsAsEvidence` |
| Past paper | Answers can be read before a restricted hand-in | Pass | `TestAPaperSetToBeTimedIsSatOnceAndItsSolutionsWaitForTheDueDate` |
| Book or textbook | Reaching the last page completes the report | Pass | `TestABookReportIsReturnedAndRevisedWithoutDoubleCredit`, `TestABookIsReadFromTheTimeSpentOnItsPages` |
| Short video | Watching creates evidence of competence | Pass | `TestWatchingALessonKeepsTheLearnersPlaceAndFinishesIt` |
| Recorded class | An expired recording leaves the learner stuck and the teacher unaware | Pass | `TestAnExpiredRecordingSendsTheLearnerAnotherWayAndTellsTheTeacher` |
| Previous lesson | An edit breaks the link, or shows another class | Pass | `TestEveryKindOfStudyOpensItsExactPlace` |
| Previous assignment | The first grade changes, or identical retries count as new evidence | Pass | `TestTheNextFreshMarkedWorkShowsWhetherAStudyHelped`, `TestEachHandInIsKeptAndARetriedHandInIsKeptOnce` |
| Live session | A failed or repeated join spoils the attendance | Blocked | Joining twice counts once, from the first time. A join that fails inside Microsoft Teams needs the test account Edwin has put off. |
