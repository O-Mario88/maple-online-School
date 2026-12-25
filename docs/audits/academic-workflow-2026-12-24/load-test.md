# Load test (check X03), 25 December 2026

One school of 20 classes: 1,000 learners, 1,000 parents, 40 teachers, eight subjects. The API and PostgreSQL 16 ran on
one Mac with 8 processors, against a scratch database made for this. `api/cmd/load-check` makes the school, plays the
four busiest moments of a school's day, and refuses any database whose name has no "load" in it.

No response times have been agreed yet, so these are figures, not a pass or a fail against a budget. Nothing failed and
nothing was lost or counted twice in either run.

| Moment | Measure | Before the fixes | After |
|---|---|---:|---:|
| Every learner opens Maple within 30 seconds (16,050 requests) | a learner's whole home, middle | 617 ms | 102 ms |
| | 95 in 100 | 1,813 ms | 334 ms |
| | 99 in 100 | 2,001 ms | 512 ms |
| | slowest | 2,411 ms | 609 ms |
| | the slowest request behind it (the learner's subjects), 95 in 100 | 1,559 ms | 215 ms |
| | signing in, 99 in 100 | 126 ms | 99 ms |
| Every class hands in within 10 seconds (1,000 hand-ins, 100 sent twice) | hand in, 95 in 100 | 10 ms | 13 ms |
| | hand in, 99 in 100 | 31 ms | 52 ms |
| | slowest | 90 ms | 211 ms |
| | hand-ins kept | 1,000 | 1,000 |
| Every teacher marks at once (1,000 marks) | mark one learner's work, 99 in 100 | 15 ms | 21 ms |
| | the last mark reaches the Skill Tree after | 589 s | 23 s |
| | marks given up on | 0 | 0 |
| Report cards are made while parents open their pages (4,180 requests) | a parent's home and academics, 95 in 100 | 45 ms | 34 ms |
| | one report card's PDF, 99 in 100 | 29 ms | 31 ms |
| | a class's marks in one subject, 95 in 100 | 114 ms | 121 ms |
| Recovery | one learner's home alone, after each moment | 108 to 123 ms | 97 to 100 ms |

## What was slow, and the fix

- The learner's subjects asked the library three questions for each subject, about 24 in all. It asks one now
  (`CountLibrarySubjects`), under the same rules; `TestCountsAgreeWithTheListForEveryone` holds the two together.
- Marks were worked out 25 at a time with 15 seconds between, however many waited. The queue is now worked until it is
  empty (`OutboxDispatcher.Drain`).

## What this does not show

- One computer ran the test, the API and the database, so a real server over a real network will differ.
- Files: no photographs were uploaded under load.
- The small rises in the hand-in and marking figures are within what one run differs from the next by; each part ran once.

Run it again: `cd api && go run ./cmd/load-check -db postgres://localhost/<a load database> -api http://127.0.0.1:8188`,
with `JWT_SIGNING_KEY` set to the API's own.
