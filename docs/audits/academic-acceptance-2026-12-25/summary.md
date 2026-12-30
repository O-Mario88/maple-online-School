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
| `npm run test:real` | still running when this was written: of 57 tests, 17 had passed, 4 had been skipped and none had failed. It ran on `af78be10`. The final count will be added here |
| `npm run test:nav` | not run yet. It follows the one above, because they share the browser |
| `npm run test:visual` | not run yet. 15 of its pictures for macOS were already known to be out of date |

These suites pass and the journey still fails. They test parts, and most faults lie between the parts.

## What was left out, and why

- Money, payroll, tax and accounting pages, except what a family or learner pays for learning.
- Signing out, deleting an account and ending every session, during the presses. They were tested on their own.
- The fourth and later rows of a list with the same button on every row: the first three and the last were pressed. Each one left out has its own row in controls.csv.
- Google Meet, Zoom and Teams addresses, which were never opened.

## Files

[coverage.csv](coverage.csv) every case · [written-cases.csv](written-cases.csv) the brief's checks and what met each · [handoffs.csv](handoffs.csv) the connected journey · [controls.csv](controls.csv) and [dead-links.csv](dead-links.csv) · [permissions.csv](permissions.csv) · [seed-coverage.csv](seed-coverage.csv) · [accessibility.csv](accessibility.csv) · [visual-parity.csv](visual-parity.csv) · [defects.md](defects.md) · [evidence-index.md](evidence-index.md) · [retest.md](retest.md) · [fixtures/README.md](fixtures/README.md) how to set it all up and run it again.

Pictures, raw answers and sign-ins stay outside version control, because they show people's names and records.
