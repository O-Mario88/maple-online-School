# Continuous assessment and recommendations: what Maple has, and what is missing

Edwin's brief of 1 January 2027 asks for one loop: assessment, evidence, analysis, recommendation, study, reassessment,
measured improvement, retention, updated plan. Section 17 asks for this audit before anything is built. It was made by
reading the code and counting records in two local databases on 1 and 2 January 2027. Nothing was changed.

Status: **audit done; the rules and drawings below wait for Edwin's approval. Nothing here is built.**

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

## 5. Where the thirteen teacher views would live

No menu item is needed. The brief's views fit in the existing Students page, grouped so a teacher is not met by thirteen
tabs:

| Tab on Students | Views from the brief |
| --- | --- |
| Overview (today's page) | Overview, Classes, Learners |
| Assessments | Subjects, Assessments, Questions |
| Outcomes | Learning Outcomes, Competencies, Learning Gaps |
| Support | Recommendations, Interventions, Retention |
| What helps | Resource Effectiveness |

Overview keeps today's page and its four inner tabs (Mastery Heatmap, Competency Analysis, Interventions, Parent
Updates). Two things in it change: its colour legend takes the bands in section 4, and its Interventions list reads the
same records as Support.

A tab row is a visible change, so it is drawn first.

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
7. Linking exercises and library items to outcomes, with a person confirming each.
8. The brief's 19 acceptance tests, on the web, iPhone and Android.

## 7. Not checked

Whether report card marks should count as evidence of a topic: today they stay in the report card and promotion, since
they name no topic. How many live classes, lessons and library items have a check after them that could count as evidence.
