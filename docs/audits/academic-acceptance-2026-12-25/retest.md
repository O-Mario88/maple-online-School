# Retest

**Fixed before the verdict, at Edwin's word on 30 December 2026: A01, the project part of A02, and the writing part of A03.** What the failing tests were and what was run again is in [early-fixes.md](early-fixes.md). Nothing else here has been retested. Each fault keeps its failing result above until the same cases, with the same people and records, pass on the corrected build.

For each fault: write the failing test, make the change, run the test, then repeat the listed cases through the page and the server with the fixtures in `fixtures/`. A P0 or P1 fix also repeats the whole connected journey (handoffs.csv) and the permission table.

## P0

### A01. Twelve activity saves at once stop the server for everyone

- Change: Do the permission reads on the transaction's own connection, or before it opens
- Failing test first: Go: 3 times the pool size saves at once on a 4-connection pool all succeed; a source check that nothing inside BeginFunc uses the pool
- Then repeat: LOAD-activity-save, LOAD-activity-groups
- Result of the repeat: fixed early, see early-fixes.md

### A02. Any teacher of a school can read, change and assess activity and project work of learners they do not teach

- Change: Require that the teacher owns the work, teaches that class, or leads the school
- Failing test first: Go: unassigned teacher gets 404 on every activity, attempt, project and follow-up operation; class teacher and head still pass
- Then repeat: PERM-project-staff, PERM-activity-staff
- Result of the repeat: projects fixed early, see early-fixes.md; other activities not changed yet

### A03. A published report card can be changed, and is open to every member of staff

- Change: Limit reading to the learner's teachers and leaders; refuse any change to a published card except the correction route
- Failing test first: Go: unassigned teacher 404; PATCH on a published card 409 for everyone
- Then repeat: RPT-remark, PERM-card-remark, RPT-staff-read
- Result of the repeat: writing fixed early, see early-fixes.md; who may read a card not changed yet

## P1

### A04. Approved report-card marks can still change, and a card can be withdrawn without reason or history

- Change: A changed mark clears the approvals; withdrawing asks for a reason and keeps the edition
- Failing test first: Go: mark after approval reopens sign-off; withdraw and publish again gives edition 2
- Then repeat: RPT-after-approval, RPT-withdraw
- Result of the repeat: not run yet

### A05. A published report card cannot be corrected from any page, and an old one is called genuine

- Change: Draw the correction box; the public check says "replaced by a corrected edition"
- Failing test first: Go verify; browser correction by the deputy
- Needs a picture approved by Edwin before the page changes
- Then repeat: J09c-screen, RPT-old-genuine
- Result of the repeat: not run yet

### A06. Report card figures are wrong or misleading

- Change: Use the mark where one was given; put coursework in its own line; take the year from the academic year; show missing as missing
- Failing test first: Go known-answer tests from the audit's figures
- Then repeat: RPT-proposal, RPT-split, RPT-year, RPT-empty
- Result of the repeat: not run yet

### A09. A marked assignment gives no evidence for a learning outcome, and the Skill Tree, plan and next steps ignore it

- Change: Let a rubric line name its outcome and level; count teacher-assessed work as evidence; say when evidence is not enough
- Failing test first: Python and Go: Liam's 15/20 and 9/10 give the expected level on topics 72 and 82; never a zero for untested topics
- Needs a picture approved by Edwin before the page changes
- Then repeat: MRK-outcome, J08b, J08c, J08d, TCH-intel, SUBJ-notstarted, MRK-gap, TREE-five
- Result of the repeat: not run yet

### A11. A teacher cannot see a learner's gaps or class on the learners pages

- Change: Draw the heatmap from recorded evidence for the teacher's own classes; choose a class in the box
- Failing test first: Go: heatmap equals Skill Tree for the same learner; browser: teacher of 112 sees Liam's gap
- Needs a picture approved by Edwin before the page changes
- Then repeat: J05a, TCH-heatmap, PT-heat-scores, CLS-create, CLS-list
- Result of the repeat: not run yet

### A12. "Send Pack", "Send Update", support groups and catch-up only write a log line

- Change: Set real work, a real message and a real group, or use the study recommendation that exists
- Failing test first: Go: learner gets the task, parent gets the message, once
- Needs a picture approved by Edwin before the page changes
- Then repeat: PT06, PT-parent-update, PT07, TCH-catchup
- Result of the repeat: not run yet

### A13. An imported learner is placed in no class and cannot sign in

- Change: Place the learner in the class named; show the badges page and a way to it
- Failing test first: Go import; browser: imported learner signs in by badge and sees the class
- Needs a picture approved by Edwin before the page changes
- Then repeat: J01e-class, J01e-place, J01e-signin, J01g
- Result of the repeat: not run yet

### A15. A school cannot give a class its subject and teacher

- Change: Draw it on the Academic Structure page
- Failing test first: Go and browser: S1 Mathematics with its teacher appears in the teacher's form
- Needs a picture approved by Edwin before the page changes
- Then repeat: J01b
- Result of the repeat: not run yet

### A16. The timetable offers no compulsory subjects, double-books a class's learners, and teachers and learners never see it

- Change: Offer the class's subjects; check learners in common; show it to teachers and learners
- Failing test first: Go: clash between stream and subject class refused; browser: both see the lesson
- Needs a picture approved by Edwin before the page changes
- Then repeat: J01c, SR01
- Result of the repeat: not run yet

### A17. Sign-up steps for a school and a parent contradict each other

- Change: Carry the founder's verification over; let the claim make the parent account
- Failing test first: Go; browser from the paper card to the child's page
- Needs a picture approved by Edwin before the page changes
- Then repeat: J01a, J01f-claim
- Result of the repeat: not run yet

### A19. After a password reset, sessions opened before it keep working

- Change: End every session of the person on reset
- Failing test first: Go: old refresh token 401 after reset
- Then repeat: AUTH07
- Result of the repeat: not run yet

### A22. The activity form falls back to an old form without saying why

- Change: Say what is missing and who sets it; keep one form
- Failing test first: jest and browser
- Then repeat: J02-form
- Result of the repeat: not run yet

### A23. Setting work tells nobody

- Change: One notice per learner, once, for each; and a line on Home and Assignments
- Failing test first: Go: one notice per learner, none on a second publish
- Then repeat: J02-told, ACT-publish-told, J02b, SQD-told, SQ-role-told, FUP-open-told, AL04, COC-told, ARR-told
- Result of the repeat: not run yet

### A25. A parent cannot see set work or how to help

- Change: Draw it on the child's page
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: J02c, PAR-nowork
- Result of the repeat: not run yet

### A27. An assignment cannot be edited, withdrawn or returned, and a saved draft is lost

- Change: Add open, edit, publish, delete, withdraw and return with a note
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: AN-draft, AN-edit, J06a, MRK-draft
- Result of the repeat: not run yet

### A28. Twelve topics and eight outcomes are all the assignment form shows

- Change: Show them all with a search
- Failing test first: jest with 14 topics
- Then repeat: ASN-topics, ASN-outcomes
- Result of the repeat: not run yet

### A29. A book or link attached to an assignment never reaches the learner, and a teacher cannot attach their own file

- Change: Send them; draw where the learner opens them; offer the teacher's library
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: AE01, ASN-attach-own
- Result of the repeat: not run yet

### A36. The figures of a task are left out, so the task cannot be done

- Change: Draw them
- Failing test first: jest over every published activity
- Needs a picture approved by Edwin before the page changes
- Then repeat: ACT-facts, ACT-task
- Result of the repeat: not run yet

### A37. A returned activity cannot be improved

- Change: Open the answer again with the teacher's note
- Failing test first: browser
- Then repeat: ACT-returned
- Result of the repeat: not run yet

### A38. An activity can be published with no outcome, and assesses nothing

- Change: Refuse, saying which criterion has none
- Failing test first: Go
- Then repeat: ACT-nooutcome
- Result of the repeat: not run yet

### A41. Follow-up plans reach neither the parent, the calendar nor the learner's retention date

- Change: Send, show and open them on the day
- Failing test first: Go with a moved clock; browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: FUP-notices, FUP-retention, J08e
- Result of the repeat: not run yet

### A43. A squad session cannot be planned or answered by anyone on a page

- Change: Draw plan, move, close and answer
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: J07a, SQ11, SQD-session, SQD-start-written
- Result of the repeat: not run yet

### A46. An answer chosen while offline shows as saved and is lost

- Change: Keep it on the device, send it on return, and say so
- Failing test first: browser with the connection cut
- Needs a picture approved by Edwin before the page changes
- Then repeat: PP05
- Result of the repeat: not run yet

### A48. A teacher cannot set a timed paper or mark written answers

- Change: Draw both
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PP08-screen, PP09
- Result of the repeat: not run yet

### A49. A class cannot be scheduled for its learners, moved or cancelled from a page

- Change: Choose the class; add move and cancel
- Failing test first: Go and browser: learners see it and are told
- Needs a picture approved by Edwin before the page changes
- Then repeat: VID05, VID06, VID07
- Result of the repeat: not run yet

### A53. A course a teacher publishes cannot be opened by any learner

- Change: Draw the learner's course page and list it
- Failing test first: browser: teacher publishes, Maple approves, learner watches
- Needs a picture approved by Edwin before the page changes
- Then repeat: VID10
- Result of the repeat: not run yet

### A58. When the free month ends everything is locked, though the page promises otherwise

- Change: Keep open what the page promises, once the owner says what stays free
- Failing test first: jest and browser
- Then repeat: LIB08, ACC-paused-promise, ACC-free-allowance, ACC-link-lost
- Result of the repeat: not run yet

### A59. The Plans page says it was paid or asked for when nothing was sent

- Change: Use the working Billing payment; send the extension request
- Failing test first: browser with the sandbox
- Then repeat: ACC-plans-pay, ACC-extension
- Result of the repeat: not run yet

### A60. Billing says "No charge today" and charges, and Pro cannot be bought after the free month

- Change: Say the charge; allow any plan once it has ended
- Failing test first: browser and Go
- Then repeat: ACC-nocharge, ACC-pro-off, ACC-preview-words
- Result of the repeat: not run yet

### A63. "Someone made me feel unsafe" is filed as an ordinary ticket

- Change: Treat it as urgent, with four hours
- Failing test first: Go over every reason offered
- Then repeat: ADJ-unsafe
- Result of the repeat: not run yet

### A64. Nothing leads to the Report a concern form

- Change: Link it from Help and More, with approval
- Failing test first: navigation test
- Needs a picture approved by Edwin before the page changes
- Then repeat: ADJ-concern-nolink
- Result of the repeat: not run yet

### A65. Career Compass's Programs page crashes

- Change: One owner of the choice
- Failing test first: jest and browser
- Then repeat: ADJ03-crash
- Result of the repeat: not run yet

### A66. My Plan's Career Path and Save Plan do nothing for a real learner

- Change: Draw the saved career; save the plan
- Failing test first: browser: reload keeps them
- Needs a picture approved by Edwin before the page changes
- Then repeat: PLAN-career-blank, PR02
- Result of the repeat: not run yet

### A67. A school is never shown an application, and the learner's notice leads nowhere

- Change: Link it, tell the school, fix the address
- Failing test first: browser both sides
- Needs a picture approved by Edwin before the page changes
- Then repeat: ADJ-app-unseen, ADJ-offer-link, ADJ-app-ref, ADJ-offer-status
- Result of the repeat: not run yet

### A68. A teacher named as counsellor is locked out

- Change: Open it to named counsellors
- Failing test first: browser and Go
- Then repeat: PT-counsel-page
- Result of the repeat: not run yet

### A69. The term-marks page cannot be reached or saved by the teacher

- Change: Link it; keep coursework and exam apart
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SR04
- Result of the repeat: not run yet

### A70. A term cannot be closed, and dates may overlap

- Change: Close and lock; refuse overlap
- Failing test first: Go
- Needs a picture approved by Edwin before the page changes
- Then repeat: SR08, SR-term-overlap
- Result of the repeat: not run yet

### A71. Learners cannot be promoted, transferred or withdrawn from a page

- Change: Draw it
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SR09, WDR-screen
- Result of the repeat: not run yet

### A73. A parent's link cannot be ended, or made for a learner with no school

- Change: Draw both
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PAR-end-link, EX-guardian
- Result of the repeat: not run yet

### A74. A parent's notification switches and permissions change nothing

- Change: Read them before each notice
- Failing test first: Go: a switched-off notice is not sent
- Then repeat: PT10
- Result of the repeat: not run yet

### A76. An independent learner's home needs a school to fill

- Change: Draw it from their own practice
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: IND-home, J10a, IND-streak
- Result of the repeat: not run yet

### A77. A learner with a school and their own study cannot switch between them

- Change: Draw the switch
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: J10b
- Result of the repeat: not run yet

### A78. An existing learner cannot be invited to a school

- Change: Draw it
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: DUAL-invite
- Result of the repeat: not run yet

### A89. A published and signed report card changes when a patron writes a record later

- Change: Keep the words with the edition; a later record goes into a corrected edition
- Failing test first: Go: a record written after publishing is absent from edition 2
- Then repeat: RPT-late-record
- Result of the repeat: not run yet

### A92. Papers a tutor sends are marked "Verified" before anyone opens them

- Change: Say "Not checked yet" until a reviewer opens and confirms each paper; refuse approval while the ID or certificate is unchecked
- Failing test first: jest and Go: a new application shows none verified, and approving with an unopened ID is refused
- Then repeat: TUT-verified-label
- Result of the repeat: not run yet

### A102. A parent's attached file is made up, and dropped without a word

- Change: Let the parent choose a file, store it privately, show it to both; refuse what cannot be kept
- Failing test first: Go and browser: the teacher opens the same file
- Then repeat: PT-attach-file
- Result of the repeat: not run yet

## P2

### A07. A learner is not told that their report card is published

- Change: Tell the learner too
- Failing test first: Go: notice to learner with no parent
- Then repeat: RPT-learner-told
- Result of the repeat: not run yet

### A08. The report card PDF has a line through its heading row and no QR code

- Change: Fix the row and draw the QR code
- Failing test first: Go: PDF has the QR image; picture compared by eye
- Then repeat: RPT-pdf
- Result of the repeat: not run yet

### A10. Topics and subjects nobody assessed read as 0%, "On track", "Developing" or "Needs attention"

- Change: Say "Not assessed yet" and leave them out of averages
- Failing test first: Go and Python: no evidence gives null, not 0
- Then repeat: PLAN-level, PLAN-zero, TCH-ontrack, TCH-zero, TCH-assessed
- Result of the repeat: not run yet

### A14. The learner import hides what is wrong

- Change: Report every wrong field per row and refuse the row
- Failing test first: Go import table test
- Then repeat: J01e-invalid
- Result of the repeat: not run yet

### A18. People are signed in with an unconfirmed email unless a setting is turned on

- Change: Refuse to start in production without it
- Failing test first: Go configuration test
- Then repeat: AUTH01-gate
- Result of the repeat: not run yet

### A20. Signing in again loses the page the person was on, and gives no reason

- Change: Return to the page; say that the sign-in ran out
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: AUTH11, AUTH09
- Result of the repeat: not run yet

### A24. A teacher is not told that work, a proposal or a review decision is waiting

- Change: Send them and count all waiting work
- Failing test first: Go; browser: header count matches
- Then repeat: ACT-told, PJ-teacher-told, PUB05, PUB-told, VID-publish-told, PLN-told
- Result of the repeat: not run yet

### A26. A message from a teacher cannot be answered, and a parent cannot start one

- Change: Open a thread; list the child's teachers
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: MSG-family, PT03
- Result of the repeat: not run yet

### A30. Options in the assignment form do nothing

- Change: Remove what nothing reads, with approval; never offer an AI-use guess
- Failing test first: jest
- Then repeat: ASN-dead-options
- Result of the repeat: not run yet

### A31. A learner's second attempt hides the first, and quick comments, strategies and expectations are never shown

- Change: Show each attempt and what was kept
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: J06b, MRK-quick, MRK-plan
- Result of the repeat: not run yet

### A32. The same mark is worded two ways, by Kenyan bands, in a Ugandan school

- Change: One wording from the learner's curriculum
- Failing test first: Go and jest: 15/20 gives one word for both
- Then repeat: MRK-label
- Result of the repeat: not run yet

### A33. A released mark can change with no reason

- Change: Ask for the reason and refuse without it
- Failing test first: Go 400 without a reason
- Needs a picture approved by Edwin before the page changes
- Then repeat: SM09
- Result of the repeat: not run yet

### A34. A late answer is not marked late

- Change: Show "Late" to both
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SM03
- Result of the repeat: not run yet

### A35. An older piece of work is scored on different criteria from others in its class

- Change: Read the assignment's rubric for everyone
- Failing test first: Go
- Then repeat: MRK-criteria
- Result of the repeat: not run yet

### A39. In examination conditions the page still shows prompts and strategies

- Change: Show none
- Failing test first: jest
- Then repeat: ACT-exam
- Result of the repeat: not run yet

### A40. Handing in an activity or a paper happens on one press

- Change: Ask first, naming what is blank
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: ACT-submit, PP-submit-blank
- Result of the repeat: not run yet

### A42. A compulsory follow-up never opened is called completed

- Change: Complete each task by its own work
- Failing test first: Go
- Then repeat: FUP-done
- Result of the repeat: not run yet

### A44. Squad invitations, asking to join and leaving have no page

- Change: Draw them after the owner's answer on invitations
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SQ02, SQ03, SQ04, SQ05
- Result of the repeat: not run yet

### A45. A finished practice paper cannot be opened again, has no worked solutions, and gives the wrong size

- Change: Open the marked sitting; write the steps; count from the questions
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PP-reopen, PP-solution, PP-marks, PP04, PP-withdrawn
- Result of the repeat: not run yet

### A47. Papers are labelled UNEB, and offered to the wrong year

- Change: Label as Maple practice; show the learner's level
- Failing test first: jest and Go
- Then repeat: PP-label, PLAN-uneb-words
- Result of the repeat: not run yet

### A50. The live class page says LIVE early and counts people who are not there

- Change: Read attendance
- Failing test first: jest
- Then repeat: VID-host
- Result of the repeat: not run yet

### A51. A video lesson forgets where it stopped, is not counted by the course, and says nothing when it cannot load

- Change: Start at the kept place; count watching; show an error
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: VID03, VID-course, VID-play, VID-broken
- Result of the repeat: not run yet

### A52. A course has no Next or Previous, and Continue opens an empty course

- Change: Add them; open the last work
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SUBJ04, AUTH10
- Result of the repeat: not run yet

### A54. A course can go live blank, or change after approval, unchecked

- Change: Require title, subject and level; send changes back to review
- Failing test first: Go
- Then repeat: VID-publish-blank, VID-publish-after
- Result of the repeat: not run yet

### A55. The library leaves out most items, and its links and counts are wrong

- Change: Rerun after the redesigned library (PR 66) merges
- Failing test first: browser
- Then repeat: LIB01, LIB02, LIB03, LIB04, LIB06, LIB-card-label, LIB-level, LIB-continue
- Result of the repeat: not run yet

### A56. The reader's tools column covers its last buttons

- Change: Let the bar wrap
- Failing test first: browser at 1440 and 1024
- Then repeat: READ-toolbar
- Result of the repeat: not run yet

### A57. A teacher's upload keeps no subject, level, versions or sharing, and removing it warns nobody

- Change: Draw them
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PUB01, PUB02, PUB08, PUB-share-tab, PUB09
- Result of the repeat: not run yet

### A61. A payment, or a failed one, tells nobody

- Change: Send both
- Failing test first: Go
- Then repeat: ACC-pay-told
- Result of the repeat: not run yet

### A62. The server does not hold back paid work

- Change: Check on the server too
- Failing test first: Go: 402 for papers, lessons and courses
- Then repeat: ACC-server
- Result of the repeat: not run yet

### A72. After leaving, a learner's marked work and its feedback no longer open

- Change: Let past work open for the learner, their former teacher and the school
- Failing test first: Go
- Then repeat: WDR-history, SUBJ-key
- Result of the repeat: not run yet

### A75. A signed-in parent is shown the public digest page

- Change: Show their digest
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PT02
- Result of the repeat: not run yet

### A79. "8,000" is refused as an answer

- Change: Accept separators
- Failing test first: jest and Go
- Then repeat: IND-comma
- Result of the repeat: not run yet

### A80. Notifications open the wrong page, and the school bell says 0

- Change: Link the record; one count
- Failing test first: Go and jest
- Then repeat: ADJ-bell-school, ADJ-notice-teacher, ADJ-notice-parent, CUR-task-link, SQD-notice-404
- Result of the repeat: not run yet

### A81. A learner's approved network post is not shown to them, and no one is told

- Change: Keep it; send the notices
- Failing test first: jest and Go
- Then repeat: ADJ-net-lost, ADJ-net-told
- Result of the repeat: not run yet

### A82. Explore's cards open general lists

- Change: Open the item
- Failing test first: jest
- Then repeat: ADJ01
- Result of the repeat: not run yet

### A83. A project can be changed after it is assessed

- Change: Lock, or ask for a reason
- Failing test first: Go
- Then repeat: PJ-after
- Result of the repeat: not run yet

### A84. Controls with no name for a screen reader

- Change: Name them
- Failing test first: axe
- Then repeat: A11Y-teachlib, SR-register-names, TUT-verify-controls, CUR-cell-names, ATT-names, A11Y-axe
- Result of the repeat: not run yet

### A85. Layout breaks at some laptop and phone widths

- Change: Let them wrap
- Failing test first: browser at 1024 and 1440
- Then repeat: VIS-network-1024, IND-setup, SUBJ08, LAY-phone-cut, VIS-paper-title
- Result of the repeat: not run yet

### A87. A teacher can open another teacher's assignment in the same school

- Change: Require the class or leadership
- Failing test first: Go
- Then repeat: PERM-assignment-read
- Result of the repeat: not run yet

### A90. "Create Scheme of Work" and "Create Lesson Plan" open other pages

- Change: Open the forms they name
- Failing test first: browser
- Then repeat: PLN-shortcuts
- Result of the repeat: not run yet

### A91. Attendance can be saved for a meeting that has not happened

- Change: Refuse a future date
- Failing test first: Go
- Then repeat: COC-future
- Result of the repeat: not run yet

### A93. Maple's curriculum pages call things covered that are not

- Change: Say "No topics yet"; count an outcome as covered only when something teaches it, practises it and assesses it
- Failing test first: Go and jest: English S1 reads "No topics yet"; an outcome with one assessment item is not in the covered total
- Then repeat: CUR-no-topics-covered, CUR-covered-word
- Result of the repeat: not run yet

### A94. A library item approved for its class, topic and outcomes is still "not mapped, Unverified" in the curriculum review

- Change: Carry the approved placement and reviewer into the alignment record
- Failing test first: Go: approving a placed item leaves it mapped to the same outcomes
- Then repeat: CUR-two-records
- Result of the repeat: not run yet

### A95. The tutor application takes subject names Maple cannot match, and two of its messages are wrong

- Change: Offer the curriculum's subjects and map the older names; name the dialling code; close the boxes once approved
- Failing test first: Go and jest: a tutor who chose Core Mathematics is offered for Mathematics
- Then repeat: TUT-subject-names, TUT-phone-code, TUT-after-approval
- Result of the repeat: not run yet

### A96. Book report, Video-based activity and Past-paper practice have no place to choose the book, the video or the paper

- Change: Add the source to the Details tab; refuse to publish without it
- Failing test first: Go and browser: a book report with no book is refused; with one, the learner opens it at its pages
- Needs a picture approved by Edwin before the page changes
- Then repeat: ACT-source-types
- Result of the repeat: not run yet

### A98. On the teacher's Attendance page nine side items and three tabs open nothing, and Play plays nothing

- Change: Open what each names from the class's records; say there is no recording yet
- Failing test first: jest and browser: each opens its own content
- Needs a picture approved by Edwin before the page changes
- Then repeat: ATT-nav, ATT-play
- Result of the repeat: not run yet

### A99. A teacher cannot preview a course or a lesson

- Change: Let the course's own teacher read it in preview, marked as a preview
- Failing test first: Go and browser
- Then repeat: SUBJ-preview
- Result of the repeat: not run yet

### A100. Share does nothing in a browser that cannot share

- Change: Copy the link and say so; show the QR code where one is promised
- Failing test first: jest
- Needs a picture approved by Edwin before the page changes
- Then repeat: ADJ-share-silent
- Result of the repeat: not run yet

### A101. A career community's live session cannot be registered for

- Change: Check it against the community's sessions; say Registered after it is saved
- Failing test first: Go and jest
- Then repeat: ADJ-community-register
- Result of the repeat: not run yet

### A103. A parent with no child linked has no menu and no way to sign out

- Change: Draw it inside the parent's frame
- Failing test first: browser
- Then repeat: PT-no-child
- Result of the repeat: not run yet

### A104. Printing claim cards again leaves the lost card working

- Change: End a child's unused codes when a card is printed again, and say so
- Failing test first: Go
- Then repeat: ENR-claim-reprint
- Result of the repeat: not run yet

### A105. A sample live classroom with named people opens for anyone signed in

- Change: Retire the page and its operation, or serve it only to that class
- Failing test first: Go: a learner outside the class gets 404
- Then repeat: VID-sample-room
- Result of the repeat: not run yet

### A106. A parent's Academics page says no teacher has written, while Messages holds the teachers' messages

- Change: Read both
- Failing test first: Go: a teacher's message in either place shows in the card
- Then repeat: VIS-parent-notes
- Result of the repeat: not run yet

### A107. A teacher who opens the learner's live page gets a page outside the approved design

- Change: Draw the approved teacher page, or send a teacher to Classes; Edwin chooses
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: VIS-teach-live
- Result of the repeat: not run yet

### A108. Ways to sign in or link a child in the approved design are not on the real page

- Change: Connect the scanner first; the sign-in providers need accounts, so Edwin chooses which
- Failing test first: browser with a test camera picture
- Then repeat: VIS-claim-scan
- Result of the repeat: not run yet

### A110. Registering for a career group session is refused while the page says Registered

- Change: Accept group sessions in the check, and change the page only on a yes
- Failing test first: Go, app
- Then repeat: CAR-group-register
- Result of the repeat: not run yet

### A111. Adding a career event to My Plan is refused with a technical message

- Change: Give each step its own id, and say when it is there already
- Failing test first: Go, app
- Then repeat: CAR-event-plan
- Result of the repeat: not run yet

### A112. Opening a class room that has no link does nothing

- Change: Show the server's words and where to add the link
- Failing test first: app
- Then repeat: LIVE-room-silent
- Result of the repeat: not run yet

### A113. Buttons are offered that the server always refuses

- Change: Hide or relabel them for that kind of record
- Failing test first: app
- Then repeat: TS-network-decide, STO-public-unpublished, SQD-written-start
- Result of the repeat: not run yet

### A115. The search box on every School Network page goes nowhere

- Change: Search posts, people and schools the person may see, or take the box out; Edwin chooses
- Failing test first: Go, browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: NET-search
- Result of the repeat: not run yet

## P3

### A21. Sign-up shows one error at a time, away from its field

- Change: Show each error by its field and focus the first
- Failing test first: jest
- Then repeat: AUTH04
- Result of the repeat: not run yet

### A86. Small faults in subjects and answers

- Change: See cases
- Failing test first: jest
- Then repeat: SUBJ02, AE05, AE07, AE12, FB07, SR-cover, PLN-nonote, COC-patron-search, WORDS-misleading, NAV-unmatched
- Result of the repeat: not run yet

### A88. Buttons that open the list already on the screen do nothing

- Change: Open the full list
- Failing test first: browser
- Then repeat: LIVE-all-links, ADJ-same-list
- Result of the repeat: not run yet

### A97. The school's "Learner arrangements" row does not open the arrangements

- Change: Open the arrangements from the row
- Failing test first: browser
- Then repeat: ARR-row
- Result of the repeat: not run yet

### A109. A deployment not given the API's address when it runs shows a broken picture on the consent page

- Change: Fix the address into the build, or name the setting in the set-up steps
- Failing test first: build check
- Then repeat: SETUP-ssr-address
- Result of the repeat: not run yet

### A114. A button that can do nothing neither looks off nor says why

- Change: Turn it off, or say what is missing
- Failing test first: jest
- Then repeat: CTL-silent
- Result of the repeat: not run yet
