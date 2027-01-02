# Academic workflow acceptance audit: verdict

**NO-GO.** Maple's academic work cannot be accepted yet. Three faults disclose or change records or stop the server (P0), 46 block learning or give a wrong result (P1), and the connected journey from sign-up to the corrected report card cannot be finished through Maple's own pages. Nothing was deployed. No product code was changed while the results below were taken. Three faults were then fixed before this verdict, at Edwin's word: see "Fixed before the verdict".

| | |
| --- | --- |
| Audited | commit `af78be10`, database migrations up to 424 |
| When | 25 and 30 December 2026, Africa/Kampala |
| Where | a throwaway database on one Mac, a release-style web build with no sample-data flags, the real Go server and Python analytics, sandbox payments, captured email and SMS |
| Tools | Go 1.27.3, PostgreSQL 16.15, Node 26.10, Python 3.15.1, Expo SDK 58, React Native 0.88.1, Chrome 159 |
| Network | the web build spoke only to the audit's own server (`localhost:8171`, or a copy for the presses); every outside address was blocked |
| People | 17 signed-in people, each in their own browser session, in a new school, a seeded second school, and no school |

## 1. What works

- **Learning.** A learner opens a set book, bookmarks a page and goes on with it on a phone. Exercises and timed mocks mark themselves right, against answers worked out before the test. Independent practice never counts as proof of a skill.
- **Handing in.** An assignment written offline is kept and handed in once, even when pressed twice. The first answer is never changed afterwards.
- **Marking.** Marks, drafts, returns and a follow-up check work once each. A learner never sees another learner's mark, a draft mark or a marking guide.
- **Report cards.** Two people must approve. A published card opens for the right parent, downloads and is confirmed genuine. A correction makes a new edition with a reason, though only through the server.
- **Group work and live classes.** Group projects, squad chat, votes in a live class and attendance from joining work.
- **Staff work.** Schemes of work, lesson plans, co-curricular records, arrangements for a learner, and Maple's curriculum review work from start to finish.
- **Privacy between schools and families.** 625 operations were tried as 17 people. Nobody outside a school or family reached another's records. A withdrawn learner and a parent whose link ended lost access at once, on old links and offline too.
- **The code's own tests** pass: see "Automatic suites" below.

## Fixed before the verdict

Edwin asked for these three on 30 December, before the audit was finished. The failing results stay in every table here as the baseline. [early-fixes.md](early-fixes.md) has the rule he gave, the test that failed first and what was run again.

| Fault | Now | Still open |
| --- | --- | --- |
| A01, the server stops when a class saves together | a save reads on the connection it already holds. The same cause was found in five more places, such as saving a class register, and fixed there. A check of the source keeps it so | nothing |
| A02, project work | only the teacher who created a project opens, changes or accepts work on it | other activities, and who marks work on Maple's own projects, which no teacher created |
| A03, report card remarks | a teacher comments only on learners they supported in the subject; the class teacher's remark is theirs or a leader's; a published card can't be changed | every member of staff can still read a card, and A05, the page that corrects one |

## After the verdict: what was fixed and tried again

The verdict above and every figure below are the baseline of 25 and 30 December, and stay as they were. On 30 December Edwin approved the 23 missing things as drawn and asked for all 46 P1 faults to be fixed. By 31 December:

- **All 23 are built, and all 3 P0 and 46 P1 faults are fixed**, each with a test that failed first.
- **Their cases were tried again** on a copy of the audit's own records, by the same people, on the corrected build. [retest.md](retest.md) says what happened for each. All 52 pass. The last, asking to join a Study Squad (A44), was drawn, approved and built on 31 December.
- **The book checks were run** (7 that had not been). Two failed and are fixed: a note changed on two devices was overwritten unseen, and the page colour was lost on a reload. Two need the phone app and offline learning, which is switched off, and stay not run.
- **Who may do what was tried again** as the same 17 people on the corrected build: 663 operations, 38 of them new, and 53 writes with a proper body. Nobody read or changed a learner's work, mark, card or message who was not meant to. A teacher can still read the title and instructions of a colleague's published assignment at the same school, with no learner's work in it. Two things are stricter, as asked: a head teacher and a deputy no longer open a project another teacher created, and no colleague opens an activity of learners they do not teach. As before, an operation with no record to act on shows nothing either way.
- **Trying the cases again found more faults**, which no check in this audit had caught:

| Found on 31 December | Now |
| --- | --- |
| Where a stream's subjects have classes of their own, a report card carried one subject, and approving it locked the learner's other marks for the term | the stream's card gathers every subject, and the approvals happen in the stream (`6f9eb72e`) |
| A learner counted as not having handed in work that was not due yet, was due before they joined, or was set for another class: on the teacher's pages and in the school's at-risk list | only work due, set for a class they are in, since they joined |
| On a computer the first press on a recorded lesson did not play it | it plays, from where the learner stopped |
| A lesson could be emptied by a save that left its contents out | refused; an empty list still clears it |
| A parent read "wrote to you" about a message written to their child | the notice names who wrote and in whose messages |
| Six notices opened "Page not found", among them the one that tells a teacher of a problem reported in a squad | each opens the page it is about, and a test reads every such link |

- **All 63 remaining P2 and P3 faults are fixed.** Edwin asked for them on 31 December and approved the pages that change, the last of them A30, the options in the assignment form that did nothing. Every one of the 63 has now been looked at again in the browser; [retest.md](retest.md) says what was seen. Doing that showed 7 more small faults, all fixed.
- **Trying them again found two more:** the head teacher's dashboard bell stayed at 0 (part of A80), and Explore still named UNEB on four of Maple's own papers (part of A47). Both are fixed.
- **The iPhone app and a screen reader have been tried**, on a simulator and a test phone on a Mac: see [phones.md](phones.md). A learner, a teacher, a parent and a head teacher each did their academic work in the iPhone app. TalkBack read 26 pages, and with it alone a learner handed in an assignment and the teacher marked it. 22 faults of the iPhone app were found and 21 are fixed. The last is missing: a page inside Maple to open a file a learner handed in, which needs a drawing and Edwin's approval.
- **The Android app was tried on 1 January 2027**, on a test phone on a Mac, and the iPhone app again. Learner, teacher, parent and head teacher did their academic work in both, and work went from one phone to the other and back with its mark. What was found is in [phones.md](phones.md). Every video and sound in Maple is listed in [the media record](../learner-media-2027-01-01/record.md).
- **New Year's Eve showed a fault in the server's clock.** Times and days in 14 places followed the server's own clock, three hours behind Uganda: a parent's message could show the wrong hour, and a teacher's tax statement refused the new year until 3 in the morning. All follow Uganda's clock now, and a test keeps it so.

**The verdict stays NO-GO until** real Teams calls have been dealt with or accepted by Edwin. The page for a learner's file was built on 1 January. Still unproven: a built app on a real phone with a camera, VoiceOver, notices while the app is closed, and real payment and message providers.

## 2. What fails, and where the handoff breaks

**The most serious (P0)**

1. **A01.** When about ten learners save an activity answer at the same moment, the whole server stops for 30 seconds for everyone, and the answers are not saved.
2. **A02.** Any teacher in a school can read, change and accept the activity and project work of learners they do not teach.
3. **A03.** Any member of staff can change the comment on a published, signed report card. No reason or history is kept.

**Where the journey breaks, in order**

| Step | What stops it | Fault |
| --- | --- | --- |
| School signs up, parent claims a child | the steps contradict each other | A17 |
| Learners imported | they are put in no class and are given no way to sign in | A13 |
| Class gets its subject and teacher | no page does it | A15 |
| Timetable | compulsory subjects are not offered, a class can be booked twice, and nobody else sees it | A16 |
| Teacher sets work | nobody is told, and a book or link attached to it does not arrive | A23, A29 |
| Learner does it | the figures of a task are left out, and an answer chosen offline is lost | A36, A46 |
| Parent helps | the set work is not shown | A25 |
| Teacher marks it | an assignment's mark never reaches the skill it was about, so the plan and next steps ignore it | A09 |
| Follow-up | it reaches neither the parent nor the calendar | A41 |
| Term marks | the teacher has no way to the page | A69 |
| Report card | some figures are wrong, approved marks can still change, and a patron's later record changes a signed card | A06, A04, A89 |
| Correction | no page does it, and the old card is still called genuine | A05 |
| Term ends, learner moves up or leaves | no page does it | A70, A71 |

Each broken step was then given by hand, labelled as such, so that the steps after it could be tested. No step given by hand counts as a pass.

**Other blocked learning** includes: a published course no learner can open (A53), a parent's attached file that is made up and dropped (A102), papers of a tutor marked "Verified" before anyone looks (A92), a safety report filed as an ordinary ticket (A63), and paid plans that say "No charge today" and charge (A60). All 115 are in [defects.md](defects.md).

## 3. What is missing or not proven

This is how it stood at the verdict. **On 1 January 2027, on the web:** 221 of the 226 checks pass and 5 are blocked, each with its own result for the web, the iPhone app and the Android app in [platforms.csv](platforms.csv).

- **Still blocked:** joining a real Teams call (VID11); a book saved for offline use, and a download cut short (READ08, READ09), because offline learning is switched off; captions on a real recording (VID02), because Maple stores none; the date a late mark counts from (PR07), because no learner in the audit has enough marked work in one topic for it to get a score.
- **No longer missing:** the 15 pages are built, the book checks and the Library's were run again, TalkBack and both phone apps were tried.
- **Still true:** the unproven operations, no separate reviewer, no stated time limits, VoiceOver, and a built app on a phone in the hand. Most of the checks were not done inside the phone apps: 31 pass on the iPhone and 80 on Android, and the rest say NOT RUN there.

- **No page exists** for 15 of the 226 checks written from the brief, though the server can often already do it. They need a picture and approval before they are built; each is marked "Draw first" in defects.md.
- **Blocked:** a real Microsoft Teams call, its recording and its attendance, because there is no test account.
- **Not run:** notes in a book, what the reader says when a book is finished too early, and a protected book's offline copy (7 checks). VoiceOver and TalkBack. A real iPhone or Android phone: phone results here are from a phone-sized browser and prove nothing about the phone apps.
- **Unproven permissions:** 214 of the 625 operations had no record to act on, so they show nothing either way.
- **No separate reviewer.** The brief names a content reviewer. Maple has no such role: any Maple administrator reviews content.
- **No stated time limits** for how soon a mark should reach a learner's progress. Each was waited for with a limit set by the test.
- The Digital Library page was tested as it was at `af78be10`. It has since been replaced (PR 66), so its cases must be run again.

## 4. What to fix first, and how each fix is proved

1. **The rest of A02 and A03**, then **A04** and **A89**, which also let a published card change. Each has a server test that fails today: a teacher outside the class refused everywhere, and a published card that nothing changes.
2. **Wrong or lost work:** A06, A36, A37, A38, A46, A102, A09, A22, A28, A29, A23.
3. **Trust and money:** A19, A59, A60, A58, A63, A92, A74, A68.
4. **Pages that exist and fail:** A53, A65, A66, A67, A16.
5. **Pages to draw and approve:** the rest of the journey table, then the P2 and P3 faults.

A fix is done when its failing test passes, its cases pass again through the page with the same people and records, and nothing in the connected journey or the permission table gets worse. See [retest.md](retest.md).

## The figures

"Run" is passed and failed over all that apply. "Proven" is passed over all that apply, with missing, blocked and untested checks counted against it.

| | Pass | Fail | Missing | Blocked | Not run | Run | Proven |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Checks written from the brief (226) | 144 | 57 | 15 | 3 | 7 | 89% | 64% |
| All recorded cases, with those found on the way (430) | 169 | 226 | 24 | 3 | 8 | 92% | 39% |

The second row is lower because a new case was mostly written down when something was wrong. Totals for each role, module, workflow and device are in [totals.md](totals.md).

- **Links and buttons:** about 21,800 on 158 pages, at laptop and phone width, one row each in [controls.csv](controls.csv). 208 do nothing or lead somewhere wrong ([dead-links.csv](dead-links.csv)). A press that answers is not counted as the right result; that is kept apart from the cases above.
- **Accessibility:** 158 pages at nine widths, 1,758 checks, 159 failed. No page scrolls sideways and none crashed.
- **Beside the approved designs:** 402 pictures: 369 match, 21 do not, 3 blocked by Teams, 9 not applicable. A page may differ by 2.5%; every page over that was opened beside its design and judged by eye.

## Automatic suites

| Command | Result |
| --- | --- |
| `gofmt -l .` | no files |
| `go vet ./...` | passes |
| `go test -count=1 ./...`, on four fresh databases | 122 packages pass, none fail |
| `python3 -m unittest discover -s tests -v` | 116 pass |
| `npx tsc --noEmit` | passes |
| `npx expo lint` | passes |
| `npm test -- --runInBand` | 4,390 pass |
| `npm run check:no-mock` | passes |
| `npm run test:real` | 53 pass, 4 skipped, none fail, in 3 hours 36 minutes on `af78be10`. The four skipped are the keyboard check and three widths, which run only with `AUDIT_EXTRA=1`. Run on 31 December on the corrected build, all four pass: nothing scrolls sideways or collapses at 320, 360 or 1024 sideways, and on 87 pages the keyboard is never trapped and every stop shows its ring |
| `npm run test:nav` | on `52c53236`: 61 pass, 418 skipped, 16 fail. All 16 are the pictures below |
| `npm run test:visual` | on `52c53236`: 8 pass, 16 fail. Each was looked at: 15 are changes Edwin approved since the picture was taken, and one was a real fault, the four tiles of the teacher's phone home in one long column. It is fixed (`3cd17958`). On 31 December the 16 pictures were taken again and looked at, and all 24 pass |

These suites pass and the journey still fails. They test parts, and most faults lie between the parts.

## Found after the retest

On 31 December, `POST /api/v1/learner/billing/payments/`, which no page uses, gave a learner any paid plan or tutoring credits and recorded the money as received, though no provider had been asked, even with test payments off. The shared checkout likewise recorded an order as completed. This would be a P0. The first is removed (Billing pays through `/api/v1/access/pass/`, which waits for the provider's signed answer), the second now refuses unless test payments are on, and a test keeps every other package from recording a plan as paid. The audit missed it because it followed the pages and the described addresses: 19 addresses the server answered were missing from `openapi/maple.yaml`, seven of them these billing ones. The code of the other 12 was read on 31 December: ten check who is asking, one gives out only cover pictures, and one always answers that meeting links aren't set up.

## What was left out, and why

- Money, payroll, tax and accounting pages, except what a family or learner pays for learning.
- Signing out, deleting an account and ending every session, during the presses. They were tested on their own.
- The fourth and later rows of a list with the same button on every row: the first three and the last were pressed. Each one left out has its own row in controls.csv.
- Google Meet, Zoom and Teams addresses, which were never opened.

## Files

[coverage.csv](coverage.csv) every case · [written-cases.csv](written-cases.csv) the brief's checks and what met each · [handoffs.csv](handoffs.csv) the connected journey · [controls.csv](controls.csv) and [dead-links.csv](dead-links.csv) · [permissions.csv](permissions.csv) · [seed-coverage.csv](seed-coverage.csv) · [accessibility.csv](accessibility.csv) · [visual-parity.csv](visual-parity.csv) · [defects.md](defects.md) · [evidence-index.md](evidence-index.md) · [retest.md](retest.md) · [fixtures/README.md](fixtures/README.md) how to set it all up and run it again.

Pictures, raw answers and sign-ins stay outside version control, because they show people's names and records.
