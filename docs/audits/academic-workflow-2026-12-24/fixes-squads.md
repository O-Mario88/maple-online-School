# What was put right: speed under load, Study Squads and group work

25 December 2026. `findings-squads.md` keeps what the audit saw on 24 December; this says what changed and how each
S check stands now. "Tested" is a Go test against a real database unless it says otherwise. New controls that have no
approved picture are not drawn: the API does the work and the control waits on the list for Edwin.

## The findings

| Finding | State | What changed |
| --- | --- | --- |
| F-56, F-57, F-58, F-60, F-74 | Fixed 24–25 Dec | Stage 1b and Study Squad Management: messages are sent, checked, read and moderated; access follows the class. |
| F-59, F-63, F-73 | Fixed | A teacher makes squads for a class with a size; invites, with the purpose and what to do instead; a recommendation names a real squad (00414). |
| F-61 | Fixed in the approved design | Reactions, notice switches, Join, Remind Me, tasks, report and a photo of working reach the server (00417, 00419). Buttons for what only the teacher can do say so. Nothing claims to be saved for offline use. |
| F-62 | Fixed | A teacher's squad has its goal, streak and activity worked out from its learners' practice (`internal/squadweek`). A squad with no teacher says so. |
| F-64 | Decided by Edwin | A real squad's board ranks its learners by the different practice questions they got right this week or month (his answer of 25 December). Time online, messages and marks never count. A learner who switches the board off, or whose guardian said no, is a member who is not ranked and whose count is sent to nobody else. The brief's own line, "No compulsory social feed or participation leaderboard", is met by that switch and by counting solved questions only. |
| F-65 | Fixed | A parent's report and a teacher's support case count what a teacher confirmed, not messages. |
| F-66 | Fixed | The group's mark is given once and shared (00413). A member with nothing of their own stays pending. A question about who did what is settled before the marks. |
| F-67 | Fixed | Teammates' words are joined or shown, never replaced unseen, and a second hand-in is the first one again. |
| F-68 | Fixed | A member can be checked alone, days later, on a task they have not met. |
| F-69 | Fixed in the API | Own answer first, turns at the parts (00415); questions, challenges, sources and working in the squad's room (00416). |
| F-70 | Fixed | Members hear of being put in a group, of a changed part and of each review. |
| F-71 | Fixed, but for Teams itself | Sessions in writing or with a call; a call that fails becomes the same session in writing (00417). |
| F-72 | Fixed | While anybody in a squad has a timed paper to sit, the squad can't talk about it (00418). Words that name no paper can't be caught. |

## The checks

| Check | Now | Rests on |
| --- | --- | --- |
| S01 | Pass in the API | `suggest_integration_test.go`: groups with a reason, workload and an alternative; nobody is enrolled. |
| S02 | Pass in the API | `TestALearnerSaysYesOrNoToAStudySquad` |
| S03 | Pass in the API | `TestTheLastPlaceInASquadGoesToOneLearner`, `TestALearnerInTwoSquadsHasOneTeamOnAProject` |
| S04 | Pass | As on 24 December, on project teams |
| S05 | Pass in the API | `questions_integration_test.go`. The page draws the chat, reactions and a photo; questions, challenges and answers wait for a picture. |
| S06 | Pass | `cases_integration_test.go` and the teacher's Moderation tab |
| S07 | Blocked | No Microsoft Teams test account. Edwin, 24 December: "this we shall do later". |
| S08 | Pass for Maple, Blocked for Teams | `TestACallThatFailsIsTheSameSessionInWriting` |
| S09 | Pass for Maple's gate, Blocked for Teams | `TestACallsLinkIsGivenOnlyToTheSquadWhileItIsOpen`. A copied Teams link cannot be tested without the account, so the teacher must say the lobby is on, and is told when a former member had the link. |
| S10 | Pass | `project_together_integration_test.go`. Not tried in two real browsers. |
| S11 | Pass in the API | Return, turns, journal, disputed credit, report and defence each have a test. The journey as one run belongs to the end-to-end test. |
| S12 | Pass | `TestATeamsMarkIsGivenOnceAndCorrectedOnceForEveryone`: 17, 12, 18 and pending; then 16, 11, 17 and pending |
| S13 | Pass in the API | The silent member stays pending and is reminded at most once a day. |
| S14 | Pass in the API | `TestAMemberOfAGroupIsCheckedOnTheirOwnAfterwards` |
| S15 | Pass | As on 24 December; the notices and the call's link are checked as well. Cached pages in the app: see 9.2 in `README.md`. |
| S16 | Pass in the API | `TestAnOldInvitationOpensNothing`, `squad_left_integration_test.go`. Those who join late are not added to work already given. |
| S17 | Pass in the API | F-68's check and the Skill Tree's reading of teachers' levels (stage 3) |
| S18 | Pass in the API | `TestASquadTalksOfASetPaperOnceItsSolutionsOpen` |

"Pass in the API" is not a pass for the page. Chat in real classes stays off (`SQUAD_CHAT_OPEN`).

## Still open

- Edwin's decision on Invite and the join code on the learner's page.
- The controls on the approval list: invitations, questions, challenges, planning a session, first answers, turns, the
  group's mark on its own page.
- Section 7A.6's counts of who was eligible, invited, joined, blocked and assessed come with the teacher's Progress tab
  (`reach` on `GET /api/v1/class-squads/{squad}/progress/`). No screen draws them yet.
- Saving a resource to use offline waits for the offline work, which is behind its own switch.
