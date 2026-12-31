# Three faults fixed before the verdict

Edwin asked for these on 30 December 2026, before the audit was finished. They are the only product changes made during it. Every result in the audit's tables was taken on commit `af78be10`, before these changes, and stays as the baseline.

## A03. Who writes on a report card

**Rule, in Edwin's words:** "should be the report card of the learners who have taken assignments, projects, exercises study squad of the subject they supported the learners on strictly."

- A teacher comments only on a learner who, that term, handed in an assignment they set or marked, took an exercise they made, worked on an activity or project they made or assessed, or belongs to a Study Squad they look after, in that subject.
- The class teacher's remark is the class teacher's own. A school leader may write any remark.
- A published card can't be changed at all. Correcting one needs the correction, which has no page yet (A05).

Fixed after the verdict, 30 Dec: every member of a school's staff could read every card (case RPT-staff-read). Now a school's leaders read every card and mark, a teacher those of the learners they teach (their own subjects' marks, or all of them as class teacher), and other staff none. Failed first: `internal/reports/readers_integration_test.go`.

Still open: a class teacher may enter a colleague's marks, though not their comments.

Failed first: `internal/reports/remarks_integration_test.go`, `internal/schoolreportcards` `TestACommentIsTheSubjectTeachersOwn`, `internal/reportrights`.

## A02. Whose project work a teacher opens

**Rule, in Edwin's words:** "it should only the the project they have created strictly. This should be a strict rule for every teacher."

- Only the teacher who created a project sees it in their lists, opens it, changes it, forms its groups, or opens, returns, accepts or assesses work on it. Everyone else is told it isn't there, the head teacher and the class teacher included.
- A project Maple wrote has no teacher who created it. Edwin, later the same day: "the project should be marked by the teacher who set them." The teacher who set it for the class marks it; where none did, the learner's own subject teacher. Maple didn't record who set one, so the server now does. No page has a control for it yet: that needs a drawing.

Fixed after the verdict, 30 Dec: any teacher of the school could open, change and assess other activities (case PERM-activity-staff). Now only the teacher who made it, the learners' own teachers of the subject and the school's leaders can, exercises included.

Failed first: `internal/subjects/project_owner_integration_test.go`.

## A01. The server stops when a class saves together

**Cause.** A save held one connection to the database and asked for a second. When as many saves arrived as there are connections, each waited for the others until they all timed out, and nobody else could use Maple meanwhile.

| Where | How it was found |
| --- | --- |
| 19 saves of activities, exercises, projects, groups and follow-ups | reading the source with a check written for this |
| the decision on a reported squad message | the same check |
| people's photos on the activity page, read inside the same saves | **the first repeat on the full server still stalled at 24 saves**, though the new test had passed: the test had no photos |
| saving a live class register | reading every other service used inside a save |
| every action on an account in Users & Growth, inviting teachers from an imported list, a school's invoice and its payment link | running every server test with one database connection |

All now read on the connection they already hold, or before they begin. Two things keep it so: `internal/platform/txcheck` reads the source on every run and fails on a new case, and `MAPLE_TEST_ONE_CONNECTION=1` runs any server test with a single connection, where such a save stops at once.

Failed first: `internal/subjects/together_integration_test.go` (16 learners, 4 connections), `internal/teacherattendance` `TestSavingARegisterNeedsOneConnection`, and `txcheck`.

## What was run again

On a copy of the audit's records, served by the corrected build (`tools/early-retest.mjs`):

| Case | Before | After |
| --- | --- | --- |
| RPT-remark, PERM-card-remark | the change was saved (200) | refused: 403 for a teacher who may not write it, 409 for anyone once it is published |
| PERM-project-staff | an unassigned teacher read the work and accepted a milestone (200) | not found (404), for her, a colleague, the head and the deputy |
| LOAD-activity-save | 12 at once: all failed after 30 seconds, and so did everyone else | 60 at once: answered in under a third of a second, every open answer kept, the already assessed learner's refused as it should be, and someone else waited under a tenth of a second |

LOAD-activity-groups has the same cause and is covered by the new test, not repeated on the full server. The database here had 8 connections. The full connected journey is repeated with the later fixes, not here.
