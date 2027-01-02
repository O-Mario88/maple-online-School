# Continuous assessment and recommendations: what Maple has, and what is missing

Edwin's brief of 1 January 2027 asks for one loop: assessment, evidence, analysis, recommendation, study, reassessment,
measured improvement, retention, updated plan. Section 17 asks for this audit before anything is built. It was made by
reading the code and counting records in two local databases on 1 and 2 January 2027. Nothing was changed.

Status: **the rules were approved by Edwin on 2 January 2027 and sections 4 to 6 are built.** Sections 1 to 3 describe Maple
as it was before that. Section 8 is how the brief's 19 tests went.

## 1. The loop today

| Step | State | Where |
| --- | --- | --- |
| Assessment to evidence | Works | Marking an assignment or activity writes `competency_evidence_work` in the same transaction; a corrected mark supersedes the old reading and keeps it |
| Evidence to analysis | Works for each learner | Go snapshot (`mastery/snapshot.go`) to Python and back, through an outbox with retries. Engagement is kept apart and never counts as mastery |
| Analysis to recommendation | Works for each learner | One list of next steps (`subjects.NextSteps`), ranked by Python within the learner's study time. Strong learners get harder work |
| Recommendation to study | Works when a teacher sets it | `study_recommendations`: one learner, several, a squad or a class |
| Study to reassessment | Works when a teacher set it | Closed only by fresh marked work on the same outcome, never by opening or finishing the resource |
| Improvement | In part | Before and after levels are kept for each learner; nothing sums them up |
| Retention | In part | After passing: 7 days, then 21. Only for study a teacher set. The days are fixed in the code |
| Updated plan | Works | My Plan reads the same list |

## 2. What is missing

1. **Questions.** Nothing shows how a class did on each question. The marks exist: `exercise_attempts.results`,
   `paper_answer_marks`, and `rubric_scores` for each rubric line. They are never added up by question.
2. **A check on the question itself.** Nothing asks whether a question most learners missed was unclear or wrongly keyed.
3. **Each assessment's analysis.** No highest, lowest, average, learners to support, learners to stretch, or outcomes to
   reteach.
4. **Which resources help.** Use is recorded (`resources_contentengagement`, `lesson_watch_progress`,
   `library_page_reads`) and so is improvement, but never side by side.
5. **Retention for everyone.** Independent learners, and gaps Maple found itself, get no later check.
6. **Links to outcomes.** This limits everything above:

   | In the seeded test database | Total | Names its outcome or topic |
   | --- | --- | --- |
   | Exercises | 72 | 4 |
   | Exercise questions (on the question itself) | 354 | 0 |
   | Past paper questions (topic) | 44 | 20 |
   | Assignment rubric lines | 6 | 4 |
   | Library items | 74 | 0 |

   An exercise always has a topic, so analysis by topic works now. Analysis by outcome needs the links to be added and
   checked by a person. They must never be guessed.
7. **A parent's actions.** Setting a day, saying it was tried, asking for another format and asking for help exist.
   Saying "I have seen this" and seeing the improvement afterwards do not.
8. **Practice can't close a study.** Exercise results never enter `competency_evidence_work`, so a learner who recovers
   through practice alone still waits for a teacher's mark. This may be right, and is a rule to confirm.

## 3. Readings that disagree

The same learner can be "at risk" on one page and fine on another:

| Page or service | Needs support | Strong |
| --- | --- | --- |
| Class alerts (`insights/risk.go`) | below 40% high, below 55% medium | none |
| Students heatmap (`teacherlearners/heatmap.go`) | average below 64%, or a topic below 55% | 80% |
| The heatmap's colours and legend (`learners-data.ts`) | 55 to 69% needs support, below 55% at risk | 70% on track, 85% mastered |
| Support case and weekly report (`mastery/intelligence.go`) | below 50% | 75% |
| Practice (`studyrecs/exercise.go`) | below 50% | 80% |
| Study after a paper (`library/study_next.go`), school's reports | below 50% | none |
| Python mastery bands | 30, 50, 70 | 70% |
| Class promotion (approved 1 January) | average below 60%, a subject below 40% | 80% |

Interventions are also kept in four places that don't know of each other: `insight_interventions`,
`teacher_learner_interventions`, `learning_interventions` and `study_recommendations`. Only the last is followed up by
marked work. Four more tables are unused: `learner_recommendations`, `mastery_evidence_plans`,
`interventions_interventionplan`, `interventions_studentriskalert`.

## 4. Rules proposed

All are Maple's own. None is an NCDC, UNEB or Ministry rule, and no page may call it one. Each is stored as a version, so
an old result keeps the rule it was read by.

1. **One set of bands for a topic, outcome, question or assessment**, taken from the examples in the brief:

   | Result | What Maple suggests |
   | --- | --- |
   | 80% and above | Ready for harder work |
   | 70 to 79% | Carry on |
   | 50 to 69% | More practice |
   | Below 50% | Teach it again |
   | Fewer than two marked pieces for a learner | Not enough evidence yet. Never shown as zero or as weak |

   Promotion keeps its own approved targets, since it judges a year and not a topic.
2. **A class suggestion needs at least five learners who tried it, and half of them below 50%.** This is the rule
   `studyrecs` already uses. Fewer than five shows the results with no suggestion.
3. **Look at the question first.** When learners who did well overall miss a question about as often as those who did
   poorly, or fewer than 30% got it right, the page says "Check this question first" before "Teach it again".
4. **Later checks at 2, 7, 21 and 45 days and the end of term**, after a learner shows an outcome. A school can change
   the days. At most one later check a day reaches a learner, and a slip puts the outcome back in their plan.
5. **Which resources help is for teachers only, and careful.** Before and after come from marked work on the same
   outcome. It is shown from five learners up, always as "after using", never "because of". It never labels a learner a
   "visual" or "reading" learner.
6. **Two rounds without improvement go to the teacher**, as now.
7. **`study_recommendations` is the one record of an intervention.** The other three stay readable and take no new
   entries once their buttons write here.
8. **Nothing here changes an official mark**, and nothing promotes or holds back a school's learner.

One line of the brief meets an earlier answer of Edwin's. Section 14 says a learner is never promoted or retained solely
by an algorithm; on the same day he approved that a learner studying alone moves up automatically. The code follows his
direct answer: schools decide by people, and an independent learner's move is Maple's own record, not a certificate.

## 5. Where the teacher's views live

**Changed by Edwin on 2 January 2027:** "Continuous assessment should not have a separate screen. It is part of the daily
assessments (assignments, projects, exercises, past papers...)". The five tabs first built on Students are gone, and that
page is as it was. What they held sits where a teacher already marks:

| What the brief asks for | Where it is |
| --- | --- |
| Assessments, questions, outcomes, learners needing support or more | **Class Results** on each assignment, past paper, activity, practical, project and exercise, in Assignments |
| Recommendations | Set support and Set a challenge, on those results |
| Interventions, retention | "What you set since" under the results, and "Set from their work" in the Interventions list Students already had |
| Learning outcomes, competencies and gaps across all work | Students' heatmap and competency analysis, and a learner's own progress page |
| Resource effectiveness | The suggestions in Set support use it. Whether its own figures should show anywhere is Edwin's to say |

## 6. Order of building, once approved

1. The bands and the other rules, stored as a version, and the pages that disagree moved onto them.
2. Results by question and by assessment, with "Check this question first".
3. Support in one place, for one learner up to several classes.
4. Later checks for everyone, with each school's own days.
   Built 2 January (`internal/laterchecks`, migration 00470). Nothing is stored for a learner: what is due is read from
   their marked work each time, so a corrected mark corrects it too. Good work is an outcome shown alone, or an exercise
   Maple marked at 80% or more; a later try can't be what first showed it. Work before a check's day says nothing.
   A topic with no exercise is left to its teacher. Learners with no school always follow Maple's days.
5. Which resources help.
   Built 2 January (`internal/classresults/helps.go`, GET teacher/what-helps/). A learner counts once for each kind of
   study, only where they finished it before the later work and both pieces carry marks on the outcome. Work judged by a
   level alone has no percentage and is left out. Fewer than five learners show no marks. The kinds marks rose after are
   offered first when support is set; the rest stay on the list.
6. The parent's "I have seen this" and the improvement afterwards. Built. A parent answers once for everything set together. Neither
   "seen" nor "we did this" changes the learner's work, and the teacher's Support list shows which was said. An improvement
   stays 28 days, and its two percentages show only when the later one is higher.
   My Plan also names up to three topics a class was taught that no work has been set on, as "Not assessed yet. That is not
   a low mark" (`internal/studyrecs/unassessed.go`). A topic counts as taught once a lesson on it was held or its teacher
   reflected on a week of their scheme of work on it. Lessons planned in the app carry no topic, so today the scheme is
   what says it.
7. Linking exercises and library items to outcomes, with a person confirming each. **Built.**
8. The brief's 19 acceptance tests, on the web, iPhone and Android.

## 7. Not checked

Whether report card marks should count as evidence of a topic: today they stay in the report card and promotion, since
they name no topic. How many live classes, lessons and library items have a check after them that could count as evidence.

## 8. The brief's 19 tests (section 16)

Run on 2 January 2027 with real requests to a real server, on a throwaway copy of the seeded school. Each person signed in
as themselves; no answer was stood in for. New work was made for it: three exercises and three assignments on a topic no
one had touched. The table is the web and the server. The iPhone and Android apps' own runs follow it.

| # | Test | Result | What was seen |
| --- | --- | --- | --- |
| 1 | First assessment gives first recommendations | PASS | No steps and "Not assessed yet" before; one step on the outcome missed after the first try |
| 2 | Marking updates the right outcomes | PASS | The six levels given appear on that outcome and on no other |
| 3 | 15 of 20 is 75% everywhere | PASS | Learner's feedback, parent's grades, teacher's results and the outcome behind them |
| 4 | A whole class struggles with a question | PASS | Question 2, 17%: Maple first asks the teacher to check the question, then suggests teaching it again |
| 5 | One learner struggles | PASS | A step of their own on the outcome, with its reason |
| 6 | A teacher sets a video | PASS | In the chosen learner's plan, in nobody else's |
| 7 | The parent is told | PASS | One notice, to that learner's parent only |
| 8 | Watching a video | PASS | The study reads finished; the outcome's level and marks do not move |
| 9 | Improvement after reassessment | PASS | 75 to 90, to the teacher and the parent |
| 10 | Repeated struggle | PASS | After two rounds the teacher is asked to talk it through; the line reads "Needs you" |
| 11 | A strong learner | PASS | Harder work on the topic shown well, offered to the learner and to the teacher |
| 12 | A later check falls due | PASS | The learner's work was made three days older in the copy, then "Show it again" appeared, and left once passed |
| 13 | A mark is corrected | PASS | 15 to 12: refused without a reason; then 60% in every view, averages and the earlier improvement worked out again, the old reading kept |
| 14 | A learner changes class | PASS | Evidence, tries, marks and study kept; the new teacher reads them and the old one no longer does |
| 15 | Another device | PASS | The same plan and progress on both, and one opened on the first reads opened on the second |
| 16 | The same event twice | PASS | The same key gives the same answer, the same mark changes nothing, the same study is refused |
| 17 | No evidence | PASS | "Not assessed yet", with no percentage |
| 18 | A class that isn't theirs | PASS | Another teacher, a teacher with no class, a tutor, a learner and a parent are all refused |
| 19 | A resource goes away | PASS | The learner reads what to do instead and has another exercise first; the teacher is told once |

**A learner studying alone**, apart from any school: a poor try gives a step on that outcome and a good one closes the
gap; where the poor try was a later check, Maple asks to look at the topic again. Later checks follow Maple's own days, no teacher can read them, a school's exercise does not open for them, and only their own
parent sees their plan.

### Faults the run found, all fixed with a test

1. The plan offered the exercise just tried while another on the same outcome had never been met.
2. The plan could offer an exercise that had been taken away.
3. A teacher was offered questions most of the class had already met before ones it had not.
4. Notices had a full stop in the middle of their sentence.
5. Study set the same day a round was checked stood under the old round's result.
6. Set study that no longer opens left the learner with nothing to do, and stood first in their plan.
7. A learner studying alone had an empty Skill Tree, and so did their parent, however much they practised.

### In the iPhone app

Run on the iPhone simulator against the same server and copy, each person signed in as themselves. Seen on the screen and
then read back from the server:

| Tests | Who | What was seen |
| --- | --- | --- |
| 1, 11, 12, 17 | A learner studying alone | Their plan, Skill Tree and a whole exercise, 3 of 3, kept and counted; the missed later check mended by it; the next topic offered when nothing else was left |
| 3, 4, 5, 10, 13 | The teacher | All five Students tabs, an assignment's results question by question, who needs support and who is ready for more |
| 6, 7, 16 | The teacher | Practice set for three learners from the results: one line in each plan and one notice to the one linked parent |
| 7, 9 | The parent | The notice opens that child; "I have seen this" and a reminder kept; the assignment's mark and the Skill Tree |
| 2, 5, 15, 19 | The school's learner | Feedback, plan and Skill Tree; the set exercise done, after which it left their plan, and the teacher and the parent both read it as done |

Tests 8, 14 and 18 were not repeated by hand on the phone: watching a set video to its end, changing a learner's class and
refusing another class are decided by the server, whose answers are in the table above.

### In the Android app

Run on an Android phone emulator against the same server and copy, each person signed in as themselves:

| Tests | Who | What was seen |
| --- | --- | --- |
| 1, 11, 17 | A learner studying alone | The plan offers the next topic and opens it; Progress gives the same step; the Skill Tree |
| 3, 4, 5, 9, 10, 13 | The teacher | All five Students tabs, the assignment's results, and Support after the learner finished |
| 11, 16 | The teacher | "Set a challenge" from the results for the one learner ready for it: one line in the plan, one notice |
| 2, 11, 15 | A strong learner | The challenge done, 2 of 2; it left the plan at once and the next harder work took its place |
| 7, 9 | The parent | What was done on the iPhone reads as done here; "We did this" kept, and the teacher told once |

Tests 8, 12, 14, 18 and 19 were not repeated by hand on Android, for the reason given above.

### At tablet width

The five Students tabs, My Plan's Recommendations, Progress and the parent's Academics were drawn at 820 points wide with
the sample figures. Nothing is cut off or overlaps. This is a browser at that width, not an iPad or an Android tablet.

### After the tabs came off

The rows above that name the five Students tabs are kept as they were run. On 2 January the results were tried again in the
web app from their new places, as the teacher of a class of eight: an assignment, an exercise, an activity, a practical
judged by level alone and a project, at laptop and phone size. Their places in the iPhone and Android apps are not yet run.

### Faults the iPhone and Android runs found, all fixed

1. A missed later check could not be mended the same day, even by questions never met before.
2. A learner studying alone was told their teacher sees their first try.
3. Every on/off switch sat above the words beside it (iPhone only).
4. A parent's notice of set study did not open on the child it was about.
5. Study the family had already helped with stood before study that still needed them.
6. A low mark was drawn in green with a tick.
7. Work marked on one criterion named it as both the best and the one with most to gain.
8. A subject's fourth figure dropped to a line of its own.
9. The plan went on asking for a video or book the learner had finished.
10. The plan showed what it had read before, so an exercise just done was still in it.
11. A learner with everything shown well, or with practice part of the way there, had nothing to do next. The brief says no
    learner should stop receiving recommendations because they are performing well.
12. The button that opens a topic said "Get Practice".
13. A learner's notice of set study opened My Plan at its first tab, and not at the study.
14. "The 1 who are ready" where one learner was meant.

### Found after results moved into the daily work, fixed

15. A teacher who teaches one class Mathematics and another only English read totals for a Mathematics exercise, or an
    assignment set for several classes, that counted the learners they teach only English. No name showed, but an average
    and a count did. Marks are now read only for the learners whose subject the teacher teaches. Set support counted
    "already set for" and "already met" the same way, and is mended too. Found on the test school as its English teacher;
    it was never in a version anybody uses.

### Worth knowing

- A work's results list the learners in the class today. One who has left keeps their mark, but no longer counts in that
  work's class average.
- A learner whose free month has ended and who has no plan cannot do an exercise their teacher set, nor open the plan
  it is in. Whether set work should stay open to them is the owner's to decide.
- My Plan is part of Premium, so a learner without it is told of study a teacher set but cannot open the plan it is in.
