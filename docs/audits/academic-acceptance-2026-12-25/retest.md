# Retest

**The three P0 and all 46 P1 faults are fixed, at Edwin's word on 30 December 2026.** The first three were begun before the verdict: their failing tests are in [early-fixes.md](early-fixes.md). The cases were repeated on 31 December, on a copy of the audit's records; what they turned up besides is in [summary.md](summary.md). Each fault below says how far its repeat has come. A fault is closed only when it says "repeated: passed". Each fault keeps its failing result above until the same cases, with the same people and records, pass on the corrected build.

For each fault: write the failing test, make the change, run the test, then repeat the listed cases through the page and the server with the fixtures in `fixtures/`. A P0 or P1 fix also repeats the whole connected journey (handoffs.csv) and the permission table.

## P0

### A01. Twelve activity saves at once stop the server for everyone

- Change: Do the permission reads on the transaction's own connection, or before it opens
- Failing test first: Go: 3 times the pool size saves at once on a 4-connection pool all succeed; a source check that nothing inside BeginFunc uses the pool
- Then repeat: LOAD-activity-save, LOAD-activity-groups
- Result of the repeat: repeated: passed, 2026-12-31. The same scripts and people: twelve saves of an activity at once all kept in under 50 ms, fifty in about 110 ms, and someone else waited no more than 42 ms. Eighteen kinds of request, fifty at once each: none stalled and none failed for load (bad requests in the script itself were refused at once).

### A02. Any teacher of a school can read, change and assess activity and project work of learners they do not teach

- Change: Require that the teacher owns the work, teaches that class, or leads the school
- Failing test first: Go: unassigned teacher gets 404 on every activity, attempt, project and follow-up operation; class teacher and head still pass
- Then repeat: PERM-project-staff, PERM-activity-staff
- Result of the repeat: repeated: passed, 31 Dec 2026 (b26b63bc). Projects first, see early-fixes.md; other activities in this commit. PERM-project-staff and PERM-activity-staff passed: a teacher who teaches nobody in the class is refused every attempt, project, milestone, mark, follow-up and squad action tried, and the teacher who set the work reads them all. Two calls used the wrong method (follow-up rule, guidance) and prove nothing.

### A03. A published report card can be changed, and is open to every member of staff

- Change: Limit reading to the learner's teachers and leaders; refuse any change to a published card except the correction route
- Failing test first: Go: unassigned teacher 404; PATCH on a published card 409 for everyone
- Then repeat: RPT-remark, PERM-card-remark, RPT-staff-read
- Result of the repeat: repeated: passed, 31 Dec 2026 (b26b63bc). Writing first (9386e20d), see early-fixes.md; who may read a card in this commit. RPT-staff-read, RPT-remark and PERM-card-remark passed: the unassigned teacher is refused every card, a published card's remarks can't be changed by the teacher, deputy or head, and it can't be withdrawn.

## P1

### A04. Approved report-card marks can still change, and a card can be withdrawn without reason or history

- Change: A changed mark clears the approvals; withdrawing asks for a reason and keeps the edition
- Failing test first: Go: mark after approval reopens sign-off; withdraw and publish again gives edition 2
- Then repeat: RPT-after-approval, RPT-withdraw
- Result of the repeat: repeated: passed, 31 Dec 2026 (9c785602). Passed: a mark changed after moderation took the approval back, and the head could not approve past it.

### A05. A published report card cannot be corrected from any page, and an old one is called genuine

- Change: Draw the correction box; the public check says "replaced by a corrected edition"
- Failing test first: Go verify; browser correction by the deputy
- Needs a picture approved by Edwin before the page changes
- Then repeat: J09c-screen, RPT-old-genuine
- Result of the repeat: repeated: passed, 2026-12-31 (3f4d1d8b). Dorothy, the deputy, corrected Una's published English mark from 74 to 78 on the page, with a reason. Maple signed edition 4, the average moved from 84.5 to 86.5, and the public check of an old number says that card was replaced.

### A06. Report card figures are wrong or misleading

- Change: Use the mark where one was given; put coursework in its own line; take the year from the academic year; show missing as missing
- Failing test first: Go known-answer tests from the audit's figures
- Then repeat: RPT-proposal, RPT-split, RPT-year, RPT-empty
- Result of the repeat: repeated: passed, 31 Dec 2026 (45acaa22). RPT-proposal (61.8 for Liam and 31.3 for Sarah, worked out by hand from their marks), RPT-split, RPT-year (2027, on the card, its public check and its ID) and RPT-empty passed. Found while repeating it: a class whose subjects each have a class of their own issued a card with one subject and locked the others. Fixed: the learners' own class gathers every subject, and one subject's class no longer approves or publishes.

### A09. A marked assignment gives no evidence for a learning outcome, and the Skill Tree, plan and next steps ignore it

- Change: Let a rubric line name its outcome and level; count teacher-assessed work as evidence; say when evidence is not enough
- Failing test first: Python and Go: Liam's 15/20 and 9/10 give the expected level on topics 72 and 82; never a zero for untested topics
- Needs a picture approved by Edwin before the page changes
- Then repeat: MRK-outcome, J08b, J08c, J08d, TCH-intel, SUBJ-notstarted, MRK-gap, TREE-five
- Result of the repeat: repeated: passed, 2026-12-31 (7f1e78a6). Liam's Progress shows 2 of 69 skills, both outcomes his teacher saw demonstrated, and each topic's marks so far; his next step is practice on his own gap, Stella's is a task to try. (The first look read 0% for Business Arithmetic: the test server was using the audit's old analytics. With today's it reads 42%, the average of his marked work.)

### A11. A teacher cannot see a learner's gaps or class on the learners pages

- Change: Draw the heatmap from recorded evidence for the teacher's own classes; choose a class in the box
- Failing test first: Go: heatmap equals Skill Tree for the same learner; browser: teacher of 112 sees Liam's gap
- Needs a picture approved by Edwin before the page changes
- Then repeat: J05a, TCH-heatmap, PT-heat-scores, CLS-create, CLS-list
- Result of the repeat: repeated: passed, 2026-12-31 (3367188a). Tessa's heatmap holds her four learners with their marks, cells can't be typed, and the gaps are the learners' own. Her school class and class space are on the Classes page. The look also found a new fault: work not due yet counted as not handed in (see below).

### A12. "Send Pack", "Send Update", support groups and catch-up only write a log line

- Change: Set real work, a real message and a real group, or use the study recommendation that exists
- Failing test first: Go: learner gets the task, parent gets the message, once
- Needs a picture approved by Edwin before the page changes
- Then repeat: PT06, PT-parent-update, PT07, TCH-catchup
- Result of the repeat: repeated: passed, 2026-12-31 (76fde9ae). Tessa's update about Sarah reached Sarah's parent as a message. Catch-up work for Stella, where Maple holds nothing on the gap, reached Stella in Tessa's words. Earlier the same day on this copy, Liam's pack went into My Plan and a support group became a real squad with three learners told. Send Pack is off, and says why, where Maple has no video or question to send.

### A13. An imported learner is placed in no class and cannot sign in

- Change: Place the learner in the class named; show the badges page and a way to it
- Failing test first: Go import; browser: imported learner signs in by badge and sees the class
- Needs a picture approved by Edwin before the page changes
- Then repeat: J01e-class, J01e-place, J01e-signin, J01g
- Result of the repeat: repeated: passed, 2026-12-31 (d998b3d5). Hope uploaded a new roster file on Rosters. Joy and Mark ("S1" and "Senior 1") went into S1 and its two subject classes. Peace, whose S2 the school does not have, was shown as in no class and was then put in S1 from her row. Badges were made, Joy signed in with hers, and her subjects opened on Uganda CBC, S1. Stella's set-up page opens on Uganda CBC, S1, with General Science as the school arranged.

### A15. A school cannot give a class its subject and teacher

- Change: Draw it on the Academic Structure page
- Failing test first: Go and browser: S1 Mathematics with its teacher appears in the teacher's form
- Needs a picture approved by Edwin before the page changes
- Then repeat: J01b
- Result of the repeat: repeated: passed, 31 Dec 2026 (e9b269af). J01b: the head teacher added English for S1 with a second teacher and all four learners; the row lists it, beside Mathematics.

### A16. The timetable offers no compulsory subjects, double-books a class's learners, and teachers and learners never see it

- Change: Offer the class's subjects; check learners in common; show it to teachers and learners
- Failing test first: Go: clash between stream and subject class refused; browser: both see the lesson
- Needs a picture approved by Edwin before the page changes
- Then repeat: J01c, SR01
- Result of the repeat: repeated: passed, 31 Dec 2026 (1a7c95b4). J01c: Mathematics waits for the 5 periods saved in the matrix and was placed on Monday at 8:00, leaving 4. SR01: English for the same learners at that time was refused, naming Mathematics; the lesson is on the teacher's calendar and on the learner's Study Schedule.

### A17. Sign-up steps for a school and a parent contradict each other

- Change: Carry the founder's verification over; let the claim make the parent account
- Failing test first: Go; browser from the paper card to the child's page
- Needs a picture approved by Edwin before the page changes
- Then repeat: J01a, J01f-claim
- Result of the repeat: repeated: passed, 31 Dec 2026 (f33932d2). J01f-claim passed: a visitor typed the card's code, was led to parent sign-up with it filled in, made the account, confirmed the email and linked the child; an old card was refused in clear words. The first press of the link button failed because a row put in by hand during the audit had taken the next link number; the second press worked and no product change was needed. J01a passed: a new founder is told of both checks from the start; creating the school tells Maple's administrators, with a link to check it from, and tells the founder that staff can be invited once it is verified; after the second check the founder is told and a teacher was invited. The refusal before the second check was not pressed this time; its Go test covers it.

### A19. After a password reset, sessions opened before it keep working

- Change: End every session of the person on reset
- Failing test first: Go: old refresh token 401 after reset
- Then repeat: AUTH07
- Result of the repeat: repeated: passed, 2026-12-31 (46cc17e3). Noah asked for a reset link and used it. His earlier session stopped at once: it could no longer read or renew. The old password and the used link were refused, and the new password worked.

### A22. The activity form falls back to an old form without saying why

- Change: Say what is missing and who sets it; keep one form
- Failing test first: jest and browser
- Then repeat: J02-form
- Result of the repeat: repeated: passed, 2026-12-31 (4c96f680). Tessa's "Write an Activity" opened the approved seven-part form with her S1, its one subject (Mathematics) and that subject's fourteen topics. The old form did not appear.

### A23. Setting work tells nobody

- Change: One notice per learner, once, for each; and a line on Home and Assignments
- Failing test first: Go: one notice per learner, none on a second publish
- Then repeat: J02-told, ACT-publish-told, J02b, SQD-told, SQ-role-told, FUP-open-told, AL04, COC-told, ARR-told
- Result of the repeat: repeated: passed, 2026-12-31 (9cabd520). Each told once, with a working link: an activity (three learners, two parents), a shared video with its date (four learners, three parents), a support squad, the Coordinator role (also shown on Members), an independent check on opening, a club place, its record and its patron, and an arranged subject. Assignments lists the activities, the project and the video with its date.

### A25. A parent cannot see set work or how to help

- Change: Draw it on the child's page
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: J02c, PAR-nowork
- Result of the repeat: repeated: passed, 2026-12-31 (c84f9cb3). Paula's Academics page shows "How you can help Liam this week" with three pieces of set work, what to ask Liam, the day and who set it, and never the teacher's note. The shared video and the assignment are in Upcoming Assignments and on her home. She had marked one as done and asked for help, and Tessa was told.

### A27. An assignment cannot be edited, withdrawn or returned, and a saved draft is lost

- Change: Add open, edit, publish, delete, withdraw and return with a note
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: AN-draft, AN-edit, J06a, MRK-draft
- Result of the repeat: repeated: passed, 2026-12-31 (cb4bdc0b). On this copy Tessa edited, withdrew and set again "Discount at the market", returned Liam's work with a note and no mark, and marked it when it came back; learners and parents were told each time. Every card on the final build has Edit and Withdraw.

### A28. Twelve topics and eight outcomes are all the assignment form shows

- Change: Show them all with a search
- Failing test first: jest with 14 topics
- Then repeat: ASN-topics, ASN-outcomes
- Result of the repeat: repeated: passed, 2026-12-31 (8d8bfd4b). All 14 topics of S1 Mathematics and all 10 outcomes of Fractions, Percentages and Decimals can be chosen.

### A29. A book or link attached to an assignment never reaches the learner, and a teacher cannot attach their own file

- Change: Send them; draw where the learner opens them; offer the teacher's library
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: AE01, ASN-attach-own
- Result of the repeat: repeated: passed, 2026-12-31 (cabff950). The form offers the teacher's own files and the library; Liam sees the book and the link set with his assignment and the book opens in the library.

### A36. The figures of a task are left out, so the task cannot be done

- Change: Draw them
- Failing test first: jest over every published activity
- Needs a picture approved by Edwin before the page changes
- Then repeat: ACT-facts, ACT-task
- Result of the repeat: repeated: passed, 2026-12-31 (8d8bfd4b). Sarah's activity shows what she is given, what to hand in, what she needs and every task before step 1.

### A37. A returned activity cannot be improved

- Change: Open the answer again with the teacher's note
- Failing test first: browser
- Then repeat: ACT-returned
- Result of the repeat: repeated: passed, 2026-12-31 (8d8bfd4b). Sarah handed in, Tessa returned it with a note, and Sarah's page led back to the work, said why, and took it again (second hand-in).

### A38. An activity can be published with no outcome, and assesses nothing

- Change: Refuse, saying which criterion has none
- Failing test first: Go
- Then repeat: ACT-nooutcome
- Result of the repeat: repeated: passed, 2026-12-31 (4c96f680). Publishing with no outcome, or with a marking part that names none, is refused with the reason; a draft is still kept.

### A41. Follow-up plans reach neither the parent, the calendar nor the learner's retention date

- Change: Send, show and open them on the day
- Failing test first: Go with a moved clock; browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: FUP-notices, FUP-retention, J08e
- Result of the repeat: repeated: passed, 2026-12-31 (244fd99f). Tessa's follow-up for Liam reached Liam and Liam's parent, with what to do at home, and Liam finished it. The second task on the day the skill is checked again, and the reminder when none is left, come days later, so only the server tests show them.

### A43. A squad session cannot be planned or answered by anyone on a page

- Change: Draw plan, move, close and answer
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: J07a, SQ11, SQD-session, SQD-start-written
- Result of the repeat: repeated: passed, 2026-12-31 (8560d544). Tessa planned a squad session on the page, moved it, and it opened at its time. Sarah answered in writing; the closing box named Sarah as answered and Liam and Stella as not yet; the summary reached all three. Real Teams calls wait for the Teams API.

### A46. An answer chosen while offline shows as saved and is lost

- Change: Keep it on the device, send it on return, and say so
- Failing test first: browser with the connection cut
- Needs a picture approved by Edwin before the page changes
- Then repeat: PP05
- Result of the repeat: repeated: passed, 2026-12-31 (8d8bfd4b). In a timed paper, an answer chosen offline says it is saved on the device, is sent when the connection returns, and is there after a reload.

### A48. A teacher cannot set a timed paper or mark written answers

- Change: Draw both
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PP08-screen, PP09
- Result of the repeat: repeated: passed, 2026-12-31 (dd0a02b1). Tessa set a Maple paper with an opening time and 45 minutes. Liam and Sarah sat it, Tessa marked the written answers, and the marks (19 and 5 out of 30) reached the learners and Sarah's parent.

### A49. A class cannot be scheduled for its learners, moved or cancelled from a page

- Change: Choose the class; add move and cancel
- Failing test first: Go and browser: learners see it and are told
- Needs a picture approved by Edwin before the page changes
- Then repeat: VID05, VID06, VID07
- Result of the repeat: repeated: passed, 2026-12-31 (5361cf2f). Tessa scheduled a class for Mathematics S1 on the calendar, moved it and cancelled it. The three learners and their parents were told each time, with the reason.

### A53. A course a teacher publishes cannot be opened by any learner

- Change: Draw the learner's course page and list it
- Failing test first: browser: teacher publishes, Maple approves, learner watches
- Needs a picture approved by Edwin before the page changes
- Then repeat: VID10
- Result of the repeat: repeated: passed, 2026-12-31 (b6a98b8f). Liam and Sarah found Tessa's course on Explore, opened its lesson and Sarah's course reached 100% by the teacher's rule. Playing it showed a new fault: on a computer the first press on any recorded lesson did not play it (see below); fixed and played again.

### A58. When the free month ends everything is locked, though the page promises otherwise

- Change: Keep open what the page promises, once the owner says what stays free
- Failing test first: jest and browser
- Then repeat: LIB08, ACC-paused-promise, ACC-free-allowance, ACC-link-lost
- Result of the repeat: repeated: passed, 2026-12-31. Stella and Noah, whose free month had ended, opened Library, Subjects, Progress, lessons and papers up to the monthly number, on every device together; the next one leads to Plans, and Continue goes on to the page asked for.

### A59. The Plans page says it was paid or asked for when nothing was sent

- Change: Use the working Billing payment; send the extension request
- Failing test first: browser with the sandbox
- Then repeat: ACC-plans-pay, ACC-extension
- Result of the repeat: repeated: passed, 2026-12-31 (0f98147d). The Plans page's button leads to Billing's payment box, and asking for more time reaches Maple's support team (EXT-14). No payment was made.

### A60. Billing says "No charge today" and charges, and Pro cannot be bought after the free month

- Change: Say the charge; allow any plan once it has ended
- Failing test first: browser and Go
- Then repeat: ACC-nocharge, ACC-pro-off, ACC-preview-words
- Result of the repeat: repeated: passed, 2026-12-31 (0f98147d). Stella, whose free month had ended, chose Pro on Billing, added a test number and reached Confirm Payment for the full UGX 90,000, with no "no charge today" and no "Design preview". The payment itself was not made.

### A63. "Someone made me feel unsafe" is filed as an ordinary ticket

- Change: Treat it as urgent, with four hours
- Failing test first: Go over every reason offered
- Then repeat: ADJ-unsafe
- Result of the repeat: repeated: passed, 2026-12-31 (46cc17e3). The report was filed Escalated, four hours, Safeguarding.

### A64. Nothing leads to the Report a concern form

- Change: Link it from Help and More, with approval
- Failing test first: navigation test
- Needs a picture approved by Edwin before the page changes
- Then repeat: ADJ-concern-nolink
- Result of the repeat: repeated: passed, 2026-12-31. Searching "concern" in Help as Liam gives an answer with an "Open it" button, which opens the form. A More menu item waits for Edwin's word.

### A65. Career Compass's Programs page crashes

- Change: One owner of the choice
- Failing test first: jest and browser
- Then repeat: ADJ03-crash
- Result of the repeat: repeated: passed, 2026-12-31 (46cc17e3). The Programs page opens and reopens with a program saved, and the program is in the Application Planner.

### A66. My Plan's Career Path and Save Plan do nothing for a real learner

- Change: Draw the saved career; save the plan
- Failing test first: browser: reload keeps them
- Needs a picture approved by Edwin before the page changes
- Then repeat: PLAN-career-blank, PR02
- Result of the repeat: repeated: passed, 2026-12-31 (0cf32586). Career Path is drawn for a real learner, and Save Plan keeps the length and the learning style after a reload.

### A67. A school is never shown an application, and the learner's notice leads nowhere

- Change: Link it, tell the school, fix the address
- Failing test first: browser both sides
- Needs a picture approved by Edwin before the page changes
- Then repeat: ADJ-app-unseen, ADJ-offer-link, ADJ-app-ref, ADJ-offer-status
- Result of the repeat: repeated: passed, 2026-12-31 (475963e4). Riverside's registrar was told of Noah's application, opened it from the notice and from the Applications tab, and offered a place; Noah's notice opens it, and the School Network and the form say a place is offered, under the same reference.

### A68. A teacher named as counsellor is locked out

- Change: Open it to named counsellors
- Failing test first: browser and Go
- Then repeat: PT-counsel-page
- Result of the repeat: repeated: passed, 2026-12-31 (d1a26196). The teacher named as counsellor opens Counselling and her own records.

### A69. The term-marks page cannot be reached or saved by the teacher

- Change: Link it; keep coursework and exam apart
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SR04
- Result of the repeat: repeated: passed, 2026-12-31 (e830f868). Tessa entered 17 of 20 and 63 of 80 for Joy on the marks page and saved. Marks on published cards are locked, and the page says so.

### A70. A term cannot be closed, and dates may overlap

- Change: Close and lock; refuse overlap
- Failing test first: Go
- Needs a picture approved by Edwin before the page changes
- Then repeat: SR08, SR-term-overlap
- Result of the repeat: repeated: passed, 2026-12-31 (41440eb3). A term that shares days with Term 2 is refused. Closing Term 1 early is refused, with the day it can be closed and what is unfinished. On the separate closing copy, a finished term was closed and its marks stayed locked.

### A71. Learners cannot be promoted, transferred or withdrawn from a page

- Change: Draw it
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SR09, WDR-screen
- Result of the repeat: repeated: passed, 2026-12-31 (3f4d1d8b). Hope moved a whole year up on the separate closing copy, and transferred a learner out from Rosters. The records, cards and letters stayed.

### A73. A parent's link cannot be ended, or made for a learner with no school

- Change: Draw both
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PAR-end-link, EX-guardian
- Result of the repeat: repeated: passed, 2026-12-31 (c6eb077b). Hope ended Ruth's link to Stella with a reason. Ruth was told, and at once saw no marks and no messages. Rosters says "None linked". The parent's claim code and a guardian's yes were acted out earlier the same day.

### A74. A parent's notification switches and permissions change nothing

- Change: Read them before each notice
- Failing test first: Go: a switched-off notice is not sent
- Then repeat: PT10
- Result of the repeat: repeated: passed, 2026-12-31 (5ab2e3f9). With Grades & Report Cards off, a mark and a changed mark told Liam and not his parent; switched on from the Settings page, the next change told his parent.

### A76. An independent learner's home needs a school to fill

- Change: Draw it from their own practice
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: IND-home, J10a, IND-streak
- Result of the repeat: repeated: passed, 2026-12-31 (514a01af). Ivy's home shows a practice average and her own subjects. After one exercise the streak went from 0 to 1 day.

### A77. A learner with a school and their own study cannot switch between them

- Change: Draw the switch
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: J10b
- Result of the repeat: repeated: passed, 2026-12-31 (ed1c21d5). Diana, back in the school, switched between "School work" (two subjects, eight resources) and "My own study" (twelve subjects, 67% practice average).

### A78. An existing learner cannot be invited to a school

- Change: Draw it
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: DUAL-invite
- Result of the repeat: repeated: passed, 2026-12-31 (821eb232). Hope invited Diana by email from Rosters. Diana accepted on School invitations and was in S1 and its two subject classes.

### A89. A published and signed report card changes when a patron writes a record later

- Change: Keep the words with the edition; a later record goes into a corrected edition
- Failing test first: Go: a record written after publishing is absent from edition 2
- Then repeat: RPT-late-record
- Result of the repeat: repeated: passed, 31 Dec 2026 (9c785602). RPT-late-record passed: a patron's record written after the card went out is not on it, and is on the corrected edition.

### A92. Papers a tutor sends are marked "Verified" before anyone opens them

- Change: Say "Not checked yet" until a reviewer opens and confirms each paper; refuse approval while the ID or certificate is unchecked
- Failing test first: jest and Go: a new application shows none verified, and approving with an unopened ID is refused
- Then repeat: TUT-verified-label
- Result of the repeat: repeated: passed, 2026-12-31 (46cc17e3). Two papers just sent read "Not checked yet", and approval is refused until each has been opened.

### A102. A parent's attached file is made up, and dropped without a word

- Change: Let the parent choose a file, store it privately, show it to both; refuse what cannot be kept
- Failing test first: Go and browser: the teacher opens the same file
- Then repeat: PT-attach-file
- Result of the repeat: repeated: passed, 2026-12-31 (af186111). The parent chose a PDF from the device, it went with the message, and the teacher opened the same file.

## P2

### A07. A learner is not told that their report card is published

- Change: Tell the learner too
- Failing test first: Go: notice to learner with no parent
- Then repeat: RPT-learner-told
- Result of the repeat: repeated: passed, 2027-01-01. Diana, whose card had been published, had the notice in her inbox with her average and position, and it opened the card.

### A08. The report card PDF has a line through its heading row and no QR code

- Change: Fix the row and draw the QR code
- Failing test first: Go: PDF has the QR image; picture compared by eye
- Then repeat: RPT-pdf
- Result of the repeat: repeated: passed, 2027-01-01. The PDF was downloaded again: its heading row is clean and its QR code, read by a scanner, leads to the public check of that card.

### A10. Topics and subjects nobody assessed read as 0%, "On track", "Developing" or "Needs attention"

- Change: Say "Not assessed yet" and leave them out of averages
- Failing test first: Go and Python: no evidence gives null, not 0
- Then repeat: PLAN-level, PLAN-zero, TCH-ontrack, TCH-zero, TCH-assessed
- Result of the repeat: repeated: passed, 2026-12-31. My Plan says "Not assessed yet" for a subject with no marked work, and the teacher's list no longer calls everyone on track.

### A14. The learner import hides what is wrong

- Change: Report every wrong field per row and refuse the row
- Failing test first: Go import table test
- Then repeat: J01e-invalid
- Result of the repeat: repeated: passed, 2027-01-01. A file with 31 February, a class the school has not got and a learner with no email was uploaded: each row says what is wrong, none is ready, and Import stays greyed.

### A18. People are signed in with an unconfirmed email unless a setting is turned on

- Change: Refuse to start in production without it
- Failing test first: Go configuration test
- Then repeat: AUTH01-gate
- Result of the repeat: repeated: passed, 2027-01-01. The server, started as production without the setting, refuses to start and says which setting it needs.

### A20. Signing in again loses the page the person was on, and gives no reason

- Change: Return to the page; say that the sign-in ran out
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: AUTH11, AUTH09
- Result of the repeat: repeated: passed, 2026-12-31. A signed-out visitor who opened a squad's members or an assignment's marking signed in and landed on it. When a sign-in ran out on the page, the sign-in card said so, named the page and went back to it. Signing out on purpose still starts at Home.

### A24. A teacher is not told that work, a proposal or a review decision is waiting

- Change: Send them and count all waiting work
- Failing test first: Go; browser: header count matches
- Then repeat: ACT-told, PJ-teacher-told, PUB05, PUB-told, VID-publish-told, PLN-told
- Result of the repeat: repeated: passed, 2026-12-31. The heading's five waiting is the sum of the Marking, Activities and Projects tabs.

### A26. A message from a teacher cannot be answered, and a parent cannot start one

- Change: Open a thread; list the child's teachers
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: MSG-family, PT03
- Result of the repeat: repeated: passed, 2026-12-31. The teacher's new message lists the learners' confirmed parents, the head and the deputy; Message the family opens a box to write in.

### A30. Options in the assignment form do nothing

- Change: Remove what nothing reads, with approval; never offer an AI-use guess
- Failing test first: jest
- Then repeat: ASN-dead-options
- Result of the repeat: repeated: passed, 2027-01-01 (ddef20c5). Edwin approved the drawing on 31 December. The form offers only what Maple does with the work: peer review, the originality check, the model answer and the time limit, which nothing read, are gone, and the late rule is stated. Seen on a laptop and a phone.

### A31. A learner's second attempt hides the first, and quick comments, strategies and expectations are never shown

- Change: Show each attempt and what was kept
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: J06b, MRK-quick, MRK-plan
- Result of the repeat: repeated: passed, 2027-01-01. Both attempts are listed for the learner and the teacher, each opens what was handed in, and a quick comment reached the learner. That the plan shows beside the work still rests on its test.

### A32. The same mark is worded two ways, by Kenyan bands, in a Ugandan school

- Change: One wording from the learner's curriculum
- Failing test first: Go and jest: 15/20 gives one word for both
- Then repeat: MRK-label
- Result of the repeat: repeated: passed, 2027-01-01. The same level is named in the same words to teacher and learner, from the school's own scale. Kenya's words still rest on their test.

### A33. A released mark can change with no reason

- Change: Ask for the reason and refuse without it
- Failing test first: Go 400 without a reason
- Needs a picture approved by Edwin before the page changes
- Then repeat: SM09
- Result of the repeat: repeated: passed, 2027-01-01. Changing 18 to 17 was refused without a reason; with one, the learner reads that the mark changed and why.

### A34. A late answer is not marked late

- Change: Show "Late" to both
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SM03
- Result of the repeat: repeated: passed, 2027-01-01. Late work says so to the learner and the teacher, and the form now states the late rule (A30). Seeing it again showed that closed work still invited the learner to hand in: fixed.

### A35. An older piece of work is scored on different criteria from others in its class

- Change: Read the assignment's rubric for everyone
- Failing test first: Go
- Then repeat: MRK-criteria
- Result of the repeat: repeated: passed, 2027-01-01. Two learners of a class are marked on the assignment's one set of criteria.

### A39. In examination conditions the page still shows prompts and strategies

- Change: Show none
- Failing test first: jest
- Then repeat: ACT-exam
- Result of the repeat: repeated: passed, 2027-01-01. In examination conditions Stella saw no strategies, prompts or suggestions, and the squad stayed shut until she handed in. The names of the boxes and the four Reflect questions stay; whether they should go too is Edwin's to say.

### A40. Handing in an activity or a paper happens on one press

- Change: Ask first, naming what is blank
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: ACT-submit, PP-submit-blank
- Result of the repeat: repeated: passed, 2026-12-31. An activity asked "Hand in How the trader works it out?", named the unanswered question and sent nothing until Hand it in was pressed. A paper with 14 blanks asked the same way.

### A42. A compulsory follow-up never opened is called completed

- Change: Complete each task by its own work
- Failing test first: Go
- Then repeat: FUP-done
- Result of the repeat: repeated: passed, 2026-12-31. The follow-up tab counts one of three complete, and the check that opens on 20 January is not counted.

### A44. Squad invitations, asking to join and leaving have no page

- Change: Draw them after the owner's answer on invitations
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SQ02, SQ03, SQ04, SQ05
- Result of the repeat: repeated: passed, 2026-12-31 (659d7368). Tessa invited Diana with a purpose and something to do instead. Diana said no, could still join until the last day, joined, and left again from Squad options. Asking to join is built since (659d7368): Sarah pressed Ask to join on Audit Fractions in Discover Squads, took it back, and asked again. Tessa was told, saw Sarah under Asking to join on the squad's Members tab, and added them. Sarah was told, and the squad opens.

### A45. A finished practice paper cannot be opened again, has no worked solutions, and gives the wrong size

- Change: Open the marked sitting; write the steps; count from the questions
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PP-reopen, PP-solution, PP-marks, PP04, PP-withdrawn
- Result of the repeat: repeated: passed, 2026-12-31. A finished paper reopened with its steps, its marks and See Answers.

### A47. Papers are labelled UNEB, and offered to the wrong year

- Change: Label as Maple practice; show the learner's level
- Failing test first: jest and Go
- Then repeat: PP-label, PLAN-uneb-words
- Result of the repeat: repeated: passed, 2026-12-31. The paper's board reads Maple. Four cards on Explore still named UNEB on Maple's own papers; they are renamed, and a database filled before keeps its rows under the new names.

### A50. The live class page says LIVE early and counts people who are not there

- Change: Read attendance
- Failing test first: jest
- Then repeat: VID-host
- Result of the repeat: repeated: passed, 2026-12-31. The host page shows the class as ended with the three learners who joined, as the register holds.

### A51. A video lesson forgets where it stopped, is not counted by the course, and says nothing when it cannot load

- Change: Start at the kept place; count watching; show an error
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: VID03, VID-course, VID-play, VID-broken
- Result of the repeat: repeated: passed, 2026-12-31. The large Play button played at once. Left at 1:54, the lesson reopened showing 1:55 and played from there, and the course counted the time.

### A52. A course has no Next or Previous, and Continue opens an empty course

- Change: Add them; open the last work
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: SUBJ04, AUTH10
- Result of the repeat: repeated: passed, 2026-12-31. Next and Previous follow the course's order, the last lesson says it is the last, and the course says its percent counts lesson time.

### A54. A course can go live blank, or change after approval, unchecked

- Change: Require title, subject and level; send changes back to review
- Failing test first: Go
- Then repeat: VID-publish-blank, VID-publish-after
- Result of the repeat: repeated: passed, 2027-01-01. A course with no title, curriculum or subject was refused with the reason. A change to an approved course left learners on the approved one while it was reviewed.

### A55. The library leaves out most items, and its links and counts are wrong

- Change: Rerun after the redesigned library (PR 66) merges
- Failing test first: browser
- Then repeat: LIB01, LIB02, LIB03, LIB04, LIB06, LIB-card-label, LIB-level, LIB-continue
- Result of the repeat: repeated: passed, 2027-01-01. The counts, Continue reading and the cards' names are right. One count was still wrong, a chosen subject counting a book that was not listed: fixed and seen right.

### A56. The reader's tools column covers its last buttons

- Change: Let the bar wrap
- Failing test first: browser at 1440 and 1024
- Then repeat: READ-toolbar
- Result of the repeat: repeated: passed, 2026-12-31. Full-width reading and Mark as Completed are both clear of the tools column.

### A57. A teacher's upload keeps no subject, level, versions or sharing, and removing it warns nobody

- Change: Draw them
- Failing test first: Go and browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PUB01, PUB02, PUB08, PUB-share-tab, PUB09
- Result of the repeat: repeated: passed, 2026-12-31 (d3f6ca6d). Tessa's upload took its subject and level from her class. The new version of a worksheet reached the learners who had work on it, and Sarah's parent. A repeated title became "Audit percentages worksheet (2)". Setting a subject and level by hand on the upload box waits for a drawing.

### A61. A payment, or a failed one, tells nobody

- Change: Send both
- Failing test first: Go
- Then repeat: ACC-pay-told
- Result of the repeat: repeated: passed, 2026-12-31. The learner and the linked parent were each told that the plan was paid.

### A62. The server does not hold back paid work

- Change: Check on the server too
- Failing test first: Go: 402 for papers, lessons and courses
- Then repeat: ACC-server
- Result of the repeat: repeated: passed, 2027-01-01. Stella, whose free month had ended, was refused a paper and a recorded lesson past the monthly number, and led to the plans.

### A72. After leaving, a learner's marked work and its feedback no longer open

- Change: Let past work open for the learner, their former teacher and the school
- Failing test first: Go
- Then repeat: WDR-history, SUBJ-key
- Result of the repeat: repeated: passed, 2026-12-31. The subject opens by its own address for a learner in a class and for one studying alone.

### A75. A signed-in parent is shown the public digest page

- Change: Show their digest
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: PT02
- Result of the repeat: repeated: passed, 2026-12-31. /digest opens the parent's own week, with six earlier weeks to choose.

### A79. "8,000" is refused as an answer

- Change: Accept separators
- Failing test first: jest and Go
- Then repeat: IND-comma
- Result of the repeat: repeated: passed, 2026-12-31. "8,000" was accepted and marked correct.

### A80. Notifications open the wrong page, and the school bell says 0

- Change: Link the record; one count
- Failing test first: Go and jest
- Then repeat: ADJ-bell-school, ADJ-notice-teacher, ADJ-notice-parent, CUR-task-link, SQD-notice-404
- Result of the repeat: repeated: passed, 2026-12-31. The head teacher's bell and the inbox both say four unread; the dashboard's bell had stayed at 0 until this repeat. The parent's and teacher's notices open what they name.

### A81. A learner's approved network post is not shown to them, and no one is told

- Change: Keep it; send the notices
- Failing test first: jest and Go
- Then repeat: ADJ-net-lost, ADJ-net-told
- Result of the repeat: repeated: passed, 2027-01-01. The approved post shows in the feed, its writer was told, and the person who reported one was thanked.

### A82. Explore's cards open general lists

- Change: Open the item
- Failing test first: jest
- Then repeat: ADJ01
- Result of the repeat: repeated: passed, 2026-12-31. A topic's card opens that subject for the learner's class.

### A83. A project can be changed after it is assessed

- Change: Lock, or ask for a reason
- Failing test first: Go
- Then repeat: PJ-after
- Result of the repeat: repeated: passed, 2026-12-31. An assessed project offers no Accept or Ask for changes.

### A84. Controls with no name for a screen reader

- Change: Name them
- Failing test first: axe
- Then repeat: A11Y-teachlib, SR-register-names, TUT-verify-controls, CUR-cell-names, ATT-names, A11Y-axe
- Result of the repeat: repeated: passed, 2027-01-01. Seen on 64 pages with a scanner, and heard on 26 pages with TalkBack, Android's own screen reader. With it alone a learner handed in an assignment and the teacher marked it. What it showed is corrected: see phones.md.

### A85. Layout breaks at some laptop and phone widths

- Change: Let them wrap
- Failing test first: browser at 1024 and 1440
- Then repeat: VIS-network-1024, IND-setup, SUBJ08, LAY-phone-cut, VIS-paper-title
- Result of the repeat: repeated: passed, 2026-12-31. 64 pages at 320, 390, 768, 1024 and 1440 wide: nothing cut off and no page wider than its screen.

### A87. A teacher can open another teacher's assignment in the same school

- Change: Require the class or leadership
- Failing test first: Go
- Then repeat: PERM-assignment-read
- Result of the repeat: repeated: passed, 2026-12-31. A teacher who doesn't teach the class is refused the assignment.

### A90. "Create Scheme of Work" and "Create Lesson Plan" open other pages

- Change: Open the forms they name
- Failing test first: browser
- Then repeat: PLN-shortcuts
- Result of the repeat: repeated: passed, 2026-12-31. The scheme box opens. With no scheme, Create Lesson Plan says a plan needs one and opens it.

### A91. Attendance can be saved for a meeting that has not happened

- Change: Refuse a future date
- Failing test first: Go
- Then repeat: COC-future
- Result of the repeat: repeated: passed, 2027-01-01. A register for a meeting still to come is refused, with words saying when to take it.

### A93. Maple's curriculum pages call things covered that are not

- Change: Say "No topics yet"; count an outcome as covered only when something teaches it, practises it and assesses it
- Failing test first: Go and jest: English S1 reads "No topics yet"; an outcome with one assessment item is not in the covered total
- Then repeat: CUR-no-topics-covered, CUR-covered-word
- Result of the repeat: repeated: passed, 2026-12-31. Coverage says "No topics recorded yet" for a syllabus Maple doesn't hold.

### A94. A library item approved for its class, topic and outcomes is still "not mapped, Unverified" in the curriculum review

- Change: Carry the approved placement and reviewer into the alignment record
- Failing test first: Go: approving a placed item leaves it mapped to the same outcomes
- Then repeat: CUR-two-records
- Result of the repeat: repeated: passed, 2027-01-01. An approved item counts as mapped, in Maple's alignment page.

### A95. The tutor application takes subject names Maple cannot match, and two of its messages are wrong

- Change: Offer the curriculum's subjects and map the older names; name the dialling code; close the boxes once approved
- Failing test first: Go and jest: a tutor who chose Core Mathematics is offered for Mathematics
- Then repeat: TUT-subject-names, TUT-phone-code, TUT-after-approval
- Result of the repeat: repeated: passed, 2027-01-01. An unknown subject is refused in words, the missing phone code is named, and once approved the boxes say so.

### A96. Book report, Video-based activity and Past-paper practice have no place to choose the book, the video or the paper

- Change: Add the source to the Details tab; refuse to publish without it
- Failing test first: Go and browser: a book report with no book is refused; with one, the learner opens it at its pages
- Needs a picture approved by Edwin before the page changes
- Then repeat: ACT-source-types
- Result of the repeat: repeated: passed, 2026-12-31 (bae9e741). Tessa set a book report and a video activity, choosing the book, pages and video. The form asks for the book, video or paper by the type chosen.

### A98. On the teacher's Attendance page nine side items and three tabs open nothing, and Play plays nothing

- Change: Open what each names from the class's records; say there is no recording yet
- Failing test first: jest and browser: each opens its own content
- Needs a picture approved by Edwin before the page changes
- Then repeat: ATT-nav, ATT-play
- Result of the repeat: repeated: passed, 2026-12-31. Each side item shows its own panel. A made-up recording was added by its link and appeared in the class.

### A99. A teacher cannot preview a course or a lesson

- Change: Let the course's own teacher read it in preview, marked as a preview
- Failing test first: Go and browser
- Then repeat: SUBJ-preview
- Result of the repeat: repeated: passed, 2026-12-31. Preview opens the teacher's course as a learner sees it.

### A100. Share does nothing in a browser that cannot share

- Change: Copy the link and say so; show the QR code where one is promised
- Failing test first: jest
- Needs a picture approved by Edwin before the page changes
- Then repeat: ADJ-share-silent
- Result of the repeat: repeated: passed, 2026-12-31. Share with QR gives a private link and a copy button.

### A101. A career community's live session cannot be registered for

- Change: Check it against the community's sessions; say Registered after it is saved
- Failing test first: Go and jest
- Then repeat: ADJ-community-register
- Result of the repeat: repeated: passed, 2026-12-31. The registration was kept and shown as Registered.

### A103. A parent with no child linked has no menu and no way to sign out

- Change: Draw it inside the parent's frame
- Failing test first: browser
- Then repeat: PT-no-child
- Result of the repeat: repeated: passed, 2026-12-31. A parent with no child sees "No child linked yet" and Link your child, and no sample child.

### A104. Printing claim cards again leaves the lost card working

- Change: End a child's unused codes when a card is printed again, and say so
- Failing test first: Go
- Then repeat: ENR-claim-reprint
- Result of the repeat: repeated: passed, 2027-01-01. After the cards were printed again each child had one live code, and the earlier ones had ended.

### A105. A sample live classroom with named people opens for anyone signed in

- Change: Retire the page and its operation, or serve it only to that class
- Failing test first: Go: a learner outside the class gets 404
- Then repeat: VID-sample-room
- Result of the repeat: repeated: passed, 2026-12-31. Both addresses say "This class isn't live" for a learner with a class and one without.

### A106. A parent's Academics page says no teacher has written, while Messages holds the teachers' messages

- Change: Read both
- Failing test first: Go: a teacher's message in either place shows in the card
- Then repeat: VIS-parent-notes
- Result of the repeat: repeated: passed, 2026-12-31. The teacher's message shows in the squad.

### A107. A teacher who opens the learner's live page gets a page outside the approved design

- Change: Draw the approved teacher page, or send a teacher to Classes; Edwin chooses
- Failing test first: browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: VIS-teach-live
- Result of the repeat: repeated: passed, 2026-12-31. The old address opens the teacher's classes.

### A108. Ways to sign in or link a child in the approved design are not on the real page

- Change: Connect the scanner first; the sign-in providers need accounts, so Edwin chooses which
- Failing test first: browser with a test camera picture
- Then repeat: VIS-claim-scan
- Result of the repeat: repeated: passed, 2026-12-31. The scan buttons are on the claim and badge pages. Reading a real card needs a real phone.

### A110. Registering for a career group session is refused while the page says Registered

- Change: Accept group sessions in the check, and change the page only on a yes
- Failing test first: Go, app
- Then repeat: CAR-group-register
- Result of the repeat: repeated: passed, 2026-12-31. The career event was added to the plan.

### A111. Adding a career event to My Plan is refused with a technical message

- Change: Give each step its own id, and say when it is there already
- Failing test first: Go, app
- Then repeat: CAR-event-plan
- Result of the repeat: repeated: passed, 2026-12-31. The refused step says what to do, in plain words.

### A112. Opening a class room that has no link does nothing

- Change: Show the server's words and where to add the link
- Failing test first: app
- Then repeat: LIVE-room-silent
- Result of the repeat: repeated: passed, 2027-01-01. A class with no room link says so and says where to add one.

### A113. Buttons are offered that the server always refuses

- Change: Hide or relabel them for that kind of record
- Failing test first: app
- Then repeat: TS-network-decide, STO-public-unpublished, SQD-written-start
- Result of the repeat: repeated: passed, 2027-01-01. Trust Hub offers no Warn or Escalate on a network post, and a planned chat session shows only Move and Cancel. A storefront not published yet still opened Page not found: fixed, and it now says it is not published.

### A115. The search box on every School Network page goes nowhere

- Change: Search posts, people and schools the person may see, or take the box out; Edwin chooses
- Failing test first: Go, browser
- Needs a picture approved by Edwin before the page changes
- Then repeat: NET-search
- Result of the repeat: repeated: passed, 2026-12-31. The search shows schools, teachers and posts in groups.

## P3

### A21. Sign-up shows one error at a time, away from its field

- Change: Show each error by its field and focus the first
- Failing test first: jest
- Then repeat: AUTH04
- Result of the repeat: repeated: passed, 2026-12-31. The adult and learner sign-up marks each empty field and moves to the first.

### A86. Small faults in subjects and answers

- Change: See cases
- Failing test first: jest
- Then repeat: SUBJ02, AE05, AE07, AE12, FB07, SR-cover, PLN-nonote, COC-patron-search, WORDS-misleading, NAV-unmatched
- Result of the repeat: repeated: passed, 2027-01-01. Seen: the Code tab, Page not found, the patron search, cover for a class, and the note a scheme needs. The six-page limit and the viva's pause were seen on the iPhone.

### A88. Buttons that open the list already on the screen do nothing

- Change: Open the full list
- Failing test first: browser
- Then repeat: LIVE-all-links, ADJ-same-list
- Result of the repeat: repeated: passed, 2026-12-31. Each See All and View All left on Live Classes changes the list.

### A97. The school's "Learner arrangements" row does not open the arrangements

- Change: Open the arrangements from the row
- Failing test first: browser
- Then repeat: ARR-row
- Result of the repeat: repeated: passed, 2026-12-31. The row opens Learner Arrangements.

### A109. A deployment not given the API's address when it runs shows a broken picture on the consent page

- Change: Fix the address into the build, or name the setting in the set-up steps
- Failing test first: build check
- Then repeat: SETUP-ssr-address
- Result of the repeat: repeated: passed, 2026-12-31. The consent page's pictures load from the address given when the server runs.

### A114. A button that can do nothing neither looks off nor says why

- Change: Turn it off, or say what is missing
- Failing test first: jest
- Then repeat: CTL-silent
- Result of the repeat: repeated: passed, 2027-01-01. The greyed buttons looked at say what is missing.
