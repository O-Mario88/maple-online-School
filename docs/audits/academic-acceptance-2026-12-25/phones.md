# The phone apps and a real screen reader

Kept apart from the web results, as the brief asks. Nothing here was inferred from a web page at phone width.

## iPhone

- **What ran:** the app itself, in Expo Go 58 on an iPhone 17 simulator, against the audit's own server and records, on 31 December 2026 and 1 January 2027. The simulator is Apple's iPhone software on a Mac; it is not a phone in the hand.
- **Not shown by this:** a built and signed app, a real camera (the simulator has none, so refusing it was seen and taking a photo was not; pages were chosen from Photos and Files instead), notices that arrive while the app is closed, a slow network, and a link that opens the app when it is closed.

| Who | What they did on the phone | Result |
| --- | --- | --- |
| Learner | signed in with a badge and a PIN; opened the assignments; added pages of work, and was refused a seventh; recorded an oral answer with a pause and played it back; handed in | PASS |
| Learner | sat a practice paper; did an activity of four steps; wrote in a squad's chat; read a library book and kept a note | PASS |
| Learner | on 1 January: handed in two milestones of a project; changed a learning plan; watched a lesson and left it in every way the phone has; heard an oral answer recorded in a browser, and handed it in | PASS |
| Teacher | marked the assignment and the activity handed in from that phone; made herself a squad's moderator and opened its chat; changed a learner's attendance with a reason | PASS |
| Parent | was told of both marks and read them; opened attendance, approvals, the report cards, the Skill Tree and the weekly summary; wrote to the teacher; told the school of an absence | PASS |
| Teacher | on 1 January: highlighted a line of an activity, marked it 15 of 20 with a level on each criterion and released it; changed a released mark from 16 to 18 | PASS: 7 out of 5 is refused, the work can't be sent until every mark and level is in, and a changed mark asks for a reason |
| Parent | on 1 January, minutes later: read both marks in the notices, the grades and the weekly summary; turned a notice off and on | PASS: the notice gives the new mark and the teacher's reason; the choice is in the database |
| Head teacher | opened the structure, rosters, attendance, lessons, library, report cards, growth and counselling; was refused a lesson that would collide, and added one that did not | PASS |
| Anyone | opens a learner's file inside Maple | PASS, built 1 January after Edwin approved the drawing. Teacher: a scan of five pages (made larger, page 2 of 5), a picture, a recording (played, and stopped when the file was changed) and a Word file, which Maple can't draw and offers to save. Learner: the recording of an earlier attempt, opened from inside its pop-up, with Back returning to the pop-up |

Each change was looked up in the database afterwards.

### Faults found on the iPhone

22 were found up to 31 December, and all are fixed: the last was the missing page for a learner's file, built on 1 January. Those found on 1 January are in the list further down. Almost none of them show in a browser at phone width.

| Fault | Now |
| --- | --- |
| Several pages stopped the app: the phone's own engine lacks newer list functions such as `toSorted` | 19 uses in 14 files changed, and a test keeps them out |
| After a mark, the page stayed where it was, on the next learner's mark boxes, so a mark could go to the wrong learner | the page goes up to the next learner's name |
| With the keyboard up, the first press on a button only closed the keyboard | one press is enough, on 76 scrolling areas |
| The box to write in a squad's chat was behind the keyboard | it stays above it |
| Typed letters were cut off in search boxes | 12 styles in 11 files |
| Words beside a button were squeezed into a thin column | 21 styles in 20 files, and 54 more pages with their tabs measured |
| The open tab of a row was off the edge of the screen | it is brought into view, in 17 rows |
| "Record viva", "Submit" and "Start" opened their part out of sight, and after handing in the receipt was out of sight | each is brought into view; the receipt was seen on a second hand-in, `MA-00018` |
| Files chosen together came back in a different order | they keep the order of their names |
| A book's words were hidden from a screen reader | they are read |
| A book's page was off centre; the writing page did not fill the screen; the teacher's calendar did not say which month | each put right |

## A real screen reader

Android's own screen reader, TalkBack 16, read Maple in Chrome on an Android 16 test phone (an emulator) on 1 January 2027. It was moved from item to item with its own keys, and what it said was written down.

It read 26 pages: 12 as a learner, 7 as a teacher, 3 as a parent and 4 as a head teacher. Every page starts with its name, is read in a sensible order, and names every button, tab and box that was reached. The list for each page is long, so each was heard from the top to between 20 and 50 items, not always to the last.

**Done with TalkBack's keys and a keyboard alone:**

| Who | What they did | What they heard at the end | In the database |
| --- | --- | --- | --- |
| Learner | found the answer box, wrote the solution and the final answer, pressed Submit, read the work back and said yes | "Saved just now", the question before it is sent, then "Submitted today at 04:15" | submission 687, handed in |
| Teacher | found that work, read it, gave each criterion its marks, wrote a comment and sent it | "Sent to Liam Okello (16/20)." | 16 out of 20, graded |

| Fault heard | Now |
| --- | --- |
| A progress bar was announced with no figure | it says its figure, such as "50 percent of submissions marked". Heard again |
| A group named as one thing, such as "3 members", was read in pieces or had its name ignored. React Native's web layer drops the name of a group with no role | about 110 such groups now say their name once. Heard again, a squad's streak days and leaderboard among them |
| Marks between words were read out: "Slash", "bullet", and a person's initials before their name | silent, and a test keeps them so. A dot inside a sentence is still read on some lines |
| A book's cover in the Library was read as a second button for the same book | silent. Heard again |
| A figure on a card, and a report card's step, were read twice or as a button that does nothing | each is read once, a step with "done", "now" or "to come". Heard again |
| The + and − beside a criterion changed the mark and said nothing | the new mark is said, and the same for a rubric's weights and a class's size. Heard again: "10/12", then "8/12" |
| The title of Create Assignment was not a heading | it is |
| A short video's card hid its own buttons | the card no longer covers them. Not heard again |

**Left as they are, none of them stopping anyone:** the attendance register has one silent stop before each learner; the writing tools' names are said twice; "En dash" is said where a score is not there yet; the timetable's filters say their choice and not what they filter.

Not tried: VoiceOver on an iPhone or a Mac, and TalkBack in the Android app.

## Android

- **What ran:** the app itself, in Expo Go 58 on an Android 16 test phone (an emulator) on 1 January 2027, against the audit's own server and records. Edwin agreed to the download of Expo Go that morning.
- **Not shown by this:** a built and signed app, a phone in the hand, a real camera or microphone (the emulator ran without sound), notices that arrive while the app is closed, and a link that opens the app when it is closed.

| Who | What they did on the phone | Result |
| --- | --- | --- |
| Learner | signed in with a badge and a PIN; wrote and handed in an assignment; handed in a project's first milestone; wrote in a squad's chat and said they would come to its session | PASS |
| Learner | sat a timed past paper: was warned of the question left blank, handed in, had 3 of 4 marked and was offered the worked solution | PASS |
| Learner | watched a recorded lesson and left it in every way the phone has; came back to the same place, paused | PASS |
| Learner whose free month is over | opened the paid pages | PASS: each shows the plans |
| Teacher | set an assignment; marked work handed in from the iPhone; changed a learner's attendance with a reason; marked an activity; made a Study Squad | PASS |
| Parent | read the day's marks; saved a time to help; wrote to the teacher | PASS |
| Head teacher | added a lesson to the timetable; opened report cards, the structure, rosters, growth, the library, lessons and attendance | PASS |
| Anyone | opened the app, and a page, while Maple could not be reached | PASS: it says so, and the page opens by itself when the connection is back |
| Anyone | opens a learner's file inside Maple | PASS for the learner: a scan of six photos (4.3 MB) in about 3 seconds on the test build, made larger and turned to page 2; the recording with the day and time it was made; the phone's Back stops it and closes the page. PASS for the teacher: a Word file, which Maple can't draw, says so and offers Save |
| Learner | did an exercise with one wrong answer; searched the library and the past papers and saved one of each; opened a subject that isn't theirs | PASS: 2 of 3, as worked out by hand, with the right answer explained; both saves are in the database; the subject is refused with a way back |
| Teacher | kept a mark as a draft, then sent it; opened another teacher's assignment; read the class heatmap | PASS: no grade was released by the draft; the other teacher's work is refused. The heatmap had two faults, below |
| Parent | read eight pages; downloaded a report card; opened the privacy switches | PASS: the marks and the Skill Tree agree with the teacher's; the card is a PDF Android offers to save, print or share |
| Head teacher | read eight pages; opened a class's marks, the learner menu and counselling | PASS: counselling shows no session to a head teacher who isn't a counsellor |
| A visitor | checked three report card numbers | PASS: one genuine, one replaced (with the day its correction was published), one unknown |

Each change was looked up in the database afterwards.

**Between the phones:** work set on one phone was handed in on the other, marked, and the mark read on the first, both ways round. A page left open went from "Submitted" to "Marked" by itself when its reader came back to the app, on both phones.

### Faults found on the phones on 1 January 2027

| Fault | Where | Now |
| --- | --- | --- |
| A learner's typed answer of more than one line was blank to the teacher | iPhone | it is read whole |
| What was being typed was behind the keyboard, and the page would not scroll past the writing box to Submit | Android | it stays above, and the page scrolls |
| The Create Assignment form was empty | Android | it shows every field |
| An oral assignment asked for typed work as well, and a recording that could not be sent was lost | both | the recording is enough; one not sent is kept and can be sent again |
| A page that had been open did not read new marks | both | it reads again when someone comes back |
| A lesson went on playing behind the next page | both, and the web | it stops at once and keeps the place |
| Maple opened on Sign in when it could not be reached, and a restart of the server ended the saved sign-in | all three | the person stays signed in |
| An oral answer recorded in a browser was silent | iPhone | a browser now records the sound the phones do; one that cannot be played says so |
| A learning plan made last year refused every change from 1 January, because its target date was no longer offered | all three | what a learner chose stays theirs |
| The head teacher's timetable opened on Monday, whatever the day | both | it opens on today |
| On Projects, pressing a summary card filtered a list that was out of sight, and a project opened part-way down its page | iPhone; the same page serves both | the list, or the project's top, is brought into view |
| Subjects counted only live attendance, so a learner who had watched two recorded lessons to the end read 0 of 3 | Android; the same on all three | it counts a lesson as the subject's own page does: 2 of 3 |
| Past Papers offered "paper 1" and "Paper 1" as two choices, and each hid the other's papers | Android; the same on all three | one name |
| The class heatmap's scores started past the edge of the screen when a subject had its real number of topics, and a laptop showed four of fourteen | Android, and the web | every column is as wide as it needs |
| Pressing a learner in the heatmap opened their panel out of sight, below | Android; the same page serves the iPhone | the panel comes into view |
| The last words of some longer text were cut off: "…insurance and discoun" | iPhone wider than 390 points | the lines are a whole number of points high, and every word shows |
| An exercise said practice never counts, while a learner's first try does count in the Skill Tree and their teacher sees it | all three | the page says what a try counts for |
| After Check my work the score was above, out of sight, and Try again started half-way down the questions | iPhone; the same page serves all three | the score comes first, and a new try starts at question 1 |
| A new try at an exercise opened with the last try's answers still in it | iPhone; the same page serves all three | it opens empty |
| Someone signed out who opened a link to a page, with Maple already open, landed on their home after signing in | Android; the same in the iPhone app | signing in opens the page, with Maple open or closed |
| My Progress said 0 videos, 0 books and 0 active days to every learner, whatever they had studied | Android; the server's, so the same on all three | it counts recorded lessons finished, books opened and days studied |
| The Notifications page told learners and teachers it was about "Invoices, payments and what your school has confirmed" | Android; the same on all three | it speaks of learning, classes, school and payments |
| A scheme of work handed in at 01:28 on 1 January said "Submitted on Dec 31, 2026". Days were cut in UTC there, in library reviews, a learner's learning support, career requests, recorded lessons and the Skill Tree's month | Android; the same on all three | every such day is the school's day, and a test stops it coming back |
| Closing the app, or a browser's tab, in the middle of a practice paper brought the learner back to an earlier question, though the page says they return to where they stopped. Answers and time were kept | Android; the same on all three | the question they moved to is kept within a second; seen after closing the app outright |
| A squad's Members card, as its teacher sees it, lost its heading and left a tall empty gap: its two buttons took the whole row | Android; the same at any phone width | a card's heading keeps its room and wide buttons go to the next line |
| Planning a squad's session showed two empty circles in place of "In the squad's chat" and "A video call" | Android; the same engine lays out the iPhone app | a choice is as wide as its words; the shared choice is fixed for every form that uses it |
| A teacher's small "⋮" menu always opened downwards, so low on a page its last choices could fall off the screen | all three, from the code; not seen on a phone | it opens upwards there |
| A line the teacher had highlighted or ticked said nothing of it to a screen reader, and still offered to highlight it | all three | the line says what is on it |
| A pop-up left open stayed on top of whatever page a link or a notice opened next. With Create Assignment open, seven pages were hidden behind it | iPhone; the same pop-ups serve both phones and the web | a pop-up goes with its page, and is back when the page is |

**What is still so:** a recording made in a browser that can only record WebM (Firefox) is silent on an iPhone, which now says it could not be played. The saved sign-in is renewed with a key that works once: if the answer is lost on the way back, the person signs in again.

### Faults found on the phones on 2 January 2027

| What was wrong | Where | Now |
| --- | --- | --- |
| On the teacher's Students page the search box took the tabs' row: Competency Analysis, Interventions and Parent Updates were out of sight with nothing to show they were there | Android; a browser wraps the row, so it was hidden only in the apps | the tabs have a row of their own, and the figures' labels are whole |
| Starting a support group its learners were already in said "Added" and kept a second record of each | Android; the server's, so the same on all three | it says they are already in it and writes nothing down |
| In a live class the phone's clock and battery were dark on the navy bar | Android; the same code serves the iPhone app | they are white there, and dark again on the next page |
| A learner without a photo had dark corners round their tile in a live class | Android | the picture fills the tile |
| The teacher's calendar opened with today cut off at the edge of its row of days | Android | the chosen day is brought into view |
| When two learners changed the same project step at once, the message stood under another step and stayed after the work was handed in | Android; the same on all three | it stands in that step, and goes once the step is handed in |
| A screen reader read a file name, "SolutionDom.tsx", for a learner's typed work | Android; the same part serves the iPhone app | it says "Typed work", and "Pages" for a book |
| Every file in the teacher's library wore a "W", for Word, in its details | all three | the badge is the file's own kind |
| In a parent's week a mark broke over two lines: "19/3", "0" | iPhone | a mark stays on one line |
