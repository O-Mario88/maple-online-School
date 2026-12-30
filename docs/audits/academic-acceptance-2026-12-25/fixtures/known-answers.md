# Known answers and labelled fixtures

Kept while the audit ran. Each expected answer was written before its test. Every person here is made up. A line that says "by API" or "DB" is a step no page offers, or a date that had to be moved; none of them writes the outcome a test looks for.

- FIXTURE (labelled): learners 144705-144707 enrolled in class 111 by POST /class-enrollments/ as acc.head, because no screen does it (J01e-place).
- FIXTURE (labelled): badges for 144705-144707 made by POST /schools/32/learners/{id}/badge/ as acc.head, because BadgesCard is on no page (J01e-signin). Codes in badges.json (private, not committed).
- FIXTURE (labelled): reading task set by POST /teacher/study-recommendations/ as acc.teacher, because no screen sets one (J02b): Profit and Loss Reader p.3-4 for class 112.
- KNOWN ANSWERS, written before the test (exercise 3 "Profit out of what you spent"): Q1 = B; Q2 = 10,000/40,000 x 100 = 25; Q3 = (12,000-10,500)/12,000 x 100 = 12.5.
  Try 1 (known error: divides by the selling price): A, 20, 12.5 -> 1/3 (33%). Try 2 (all right): B, 25, 12.5 -> 3/3 (100%). Best 100%. Competency evidence must stay 0: practice never counts.
- KNOWN ANSWERS, written before the test (practice paper 2, "UCE Mathematics - 2025 Paper 1", timed mock): 1 A (2x-3)(3x-2); 2 A x=3,y=2; 3 B 500/2,000 = 25%; 4 B (11-2)/(4-1) = 3.
  Liam answers A, A, A (known error 20%), B -> 3/4 = 75%. Percentages round to the nearest whole number.
- KNOWN ANSWERS, written before marking (assignment 194, out of 20): profit 2,000; 2,000/8,000 x 100 = 25%. Attempt 1 says 20% (wrong). Attempt 2 says 25%.
  Mark given: Correctness 6/8 + Working 4/5 + Communication 3/4 + Presentation 2/3 = 15/20 = 75%. Every screen must say 15/20 or 75%.
- KNOWN ANSWER, submission 676 (Sarah): 7/8 + 5/5 + 3/4 + 3/3 = 18/20 = 90%. Kept as a draft by API first (labelled: no screen keeps a draft), then marked on screen.
- Labelled fixture: a written study session for squad 13, planned by API as Tessa (no screen plans one; a Teams call cannot run without the Teams test account).
- KNOWN ANSWER, reassessment "Which stall used its money better?": stall A 50,000 -> 60,000: profit 10,000, 20%. Stall B 80,000 -> 92,000: profit 12,000, 15%. A used its money better though B made more shillings.
  Liam to be given: every criterion Demonstrating. Then outcome 391 = demonstrated by one independent teacher-assessed piece; Progress 1 of 96.
  Reassessment criteria: Percentage profit 6 marks (outcome 391) + Recommendation 4 marks (no outcome) = 10. Liam: 6 + 3 = 9/10 = 90%, both Demonstrating.
  Stella (strong learner) on 229: 6 + 4 = 10/10 = 100%, both Demonstrating. She should then be offered harder work.
- F2 fixtures/02-time-forward.sql: the independent check of 4 Jan opens today (date moved, no result written).
- KNOWN ANSWER, independent check "Which printer for the programmes?" (activity 99, seeded): read before marking.
  Worked out by hand from the stored prices: at 120, takings 240,000; A costs 30,000 + 120,000 = 150,000, profit 90,000 (60%); B costs 156,000, profit 84,000 (53.8%): A. At 80, takings 160,000; A costs 110,000, profit 50,000 (45.5%); B costs 104,000, profit 56,000 (53.8%): B.
  Liam had to be given the prices by the audit: the page doesn't show them (ACT-facts). His answers are right, so every criterion is Demonstrating.
- KNOWN ANSWER, term mark in Mathematics (coursework only, no test): Liam (15/20=75 + activity 228 at the top level=100 + 9/10=90)/3 = 88.3. Sarah 18/20 = 90. Stella 10/10 = 100. Average of class 92.8. The Maple-owned printer check isn't the school's assessment and is left out.
- KNOWN ANSWER, correction: Liam 88.3 -> 95.0 (grade A*), position 2 of 3 or as the class then stands: Sarah 90, Stella 55 after the audit changed hers, so Liam becomes 1 of 3 and Sarah 2 of 3. Fixture API-7: correction sent by API as Dorothy (no screen).
- KNOWN ANSWER, Ivy, exercise 2: C 4,000; 800; 8,000 = 3/3 (100%).
- Fixture API-8: Diana invited (bulk_invite, role student) and enrolled in 111 and 112 by API as Hope; Diana accepted in the UI.
- Fixture API-9: Diana withdrawn from 111/112 (DELETE class-enrollments) and membership suspended, by API as Hope.
- Fixture API-10: Rita's link to Stella ended by API (decline) as Hope.
- KNOWN ANSWER PP06 (written before the run): mock of paper 2 by strong: Q1 A right, Q2 B wrong, Q3 B right, Q4 blank = 2 of 4 = 50%.
- KNOWN ANSWER SM06 (written before the run): homework 81, /100, four equal criteria as the page offers; first screen gives full marks on criterion 1 only by pressing + to its limit, the total must equal that criterion's maximum.
- SM06 as run: Relevance to its 25 maximum, the other three pressed once each (step size read from the page).
- KNOWN ANSWER PJ05 (before the run): project 102, Sarah alone. Teacher gives Developing on data, Demonstrating competency on time (the reverse of what Sarah claimed). The learner, passport and progress must show the teacher's two levels, never Sarah's own.
- KNOWN ANSWER VID08/VID09 (before ending): lesson 154, session 118. Liam joined twice, Sarah once, Stella never. Attendance: Liam and Sarah present once each, Stella not.
- KNOWN ANSWER VID08/VID09 corrected before ending (14:40): Stella has now joined as well, so Liam, Sarah and Stella are present, once each.
- Fixture DB-11 (30 Dec): Peter Nambi (parent2) linked to Ivy (indep) by a direct row in parent_portal_parentstudentlink, because an independent learner has no way in Maple to link a parent (case EX-guardian, first broken step). Used only to test the later exam steps. Clean up: delete that row.
- Fixture DB-12 (30 Dec): Stella's open timed mock of paper 2 had its end time moved to 9 seconds ahead in practice_attempts, to test what happens when time runs out. Known answer: only question 1 answered, correctly = 1 of 4.
- Audit leftovers (30 Dec): assignments 195 (draft) and 196 (published, class 112, due 6 Jan) by Tessa; Ronald's draft work on 75; one message each way between Liam and Tessa.
- Fixture DB-13 (30 Dec): assignments 195 and 196 (mine) given due times 31 Dec 00:01 and 30 Dec 23:59 Kampala, 195 published directly, to test the day boundary. Known answer: 196 due today (Wed 30 Dec), 195 tomorrow (Thu 31 Dec).
- Fixture DB-14 (30 Dec): recording 27 (lesson 112) pointed at the build's own 5:18 video (it was https://recordings.design.maple.test/lesson-112.mp4, 760 s), so playback, resume and completion can be tested.
- Audit: Python analytics stopped 15:19–15:2x on 30 Dec to test PR06; assignment 196 marked 18/20 (Liam) meanwhile.
- Fixture DB-15 (30 Dec): activity 74 set to archived for one minute, then back to published, to test PR08.
- Audit leftovers (30 Dec): Term 2 (id 12) of school 32; Tessa named counsellor; counselling session 1 (Liam).
- Audit leftovers (30 Dec): three heatmap log lines for David M. (cohort 1) by the seeded teacher.
- Note (30 Dec, 12:28 UTC): the Library page's own faults (LIB*) are in the page PR 66 replaces; rerun LIB cases after it merges. A later branch restyles the top menu and phone More page.
- Fixture DB-16 (30 Dec): access_subscriptions row for learner_s1 (user 76) with trial_start 1 Nov 2026, so the free month has ended; two sandbox payments confirmed with signed webhooks.
- DB-17 (30 Dec): study recommendation 8 (paper 2 set as timed for Sarah, due 31 Dec, through the teacher's API because there is no screen); her sitting is attempt 12. Assignment 197 "Audit with files" by Tessa.
- Fixture DB-18 (30 Dec): access_subscriptions row for noenrol (Noah Kato, 144699) with trial_start 1 Nov 2026, so the free month has ended and nothing is paid.
- KNOWN ANSWER, scheme of work (before the run, 30 Dec): Tessa, S1 Mathematics, Term 1 of 2027 at school 32, two rows: week 1-2 Fractions, Percentages and Decimals; week 3 Business Arithmetic. Must be kept after a reload, once each; the head sees it; a teacher of another school does not; learners and parents never see it.
- KNOWN ANSWER, co-curricular (before the run, 30 Dec): Hope adds Debate Club, S1, Wednesday 14:55-16:30, patron Tessa. Tessa places Liam and Sarah, records the meeting of Wed 30 Dec: Liam present, Sarah absent, writes Liam's record. Liam's portfolio and Paula's page show his only; nothing about Sarah reaches Paula.
- KNOWN ANSWER, arrangement (before the run, 30 Dec): Hope arranges General Science for Sarah (S1). Sarah's subjects gain General Science and lose Biology, Chemistry and Physics (it replaces them); Liam's do not change; the note stays with school leaders.
- KNOWN ANSWER, group marks (before the run, 30 Dec): project 230, Liam and Sarah. Milestone Measure accepted; final report by the team; own part and defence for each. Teacher marks the group's product one level and each member separately: Liam Demonstrating, Sarah Developing on her own part. Each sees their own level only; the group's shared mark is the same for both.
- KNOWN ANSWER, live questions (before the run, 30 Dec): class 'Audit live: questions'. Vote 'What is 25% of 80?' options 20 / 25 / 40, right = 20. Liam answers 20, Sarah 25: 2 answers, 1 of 2 right (50%). The right answer must not reach a learner before the teacher closes or shows it. Exit task: each writes; answers seen by the teacher only.
- KNOWN ANSWER, curriculum review (before the run, 30 Dec): 'Counting Every Cost' (S1 Maths) is unverified and not mapped; Lower Secondary shows Unverified 37, Aligned 0. After review as aligned: 36 and 1, one event kept with who and when. A teacher and a learner may not read or change reviews.
- KNOWN ANSWER, content task (before the run, 30 Dec): S1 Maths topic 13 no longer lacks a book after the mapping. Notes on topic 13 are missing; one approved Mathematics teacher is asked; the teacher is told and sees it; what they send waits for review and no learner sees it before that.
- KNOWN ANSWER, tutor application (before the run, 30 Dec): Tom applies with synthetic details, Mathematics, S1. Incomplete steps are refused with what is missing; submitted once; only Maple staff read it and its papers; after approval he is told, is a verified teacher, and can be asked to write Mathematics notes.
- KNOWN ANSWER, not applicable (before the run, 30 Dec): Practicals on Number Bases marked not applicable with a reason: kinds missing 118 to 117; removed again: 118. A reason is required.
