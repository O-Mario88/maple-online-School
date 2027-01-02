# Moving learners to the next class

Edwin asked for class promotion on 1 January 2027, and approved the workflow, the drawings and a 60% average the same
day. These are Maple's own targets. No official Ugandan promotion rule was found, so no screen calls them one; a
Ministry circular would be added as a new version of the rules (`promotion_policies`), never over an old one.

## The rule

`api/internal/promotion/rule.go` reads a learner's year against the targets and **suggests**. It decides nothing for a
school's learner.

| What is read | Target |
| --- | --- |
| Year's average: the average of the terms', as the report cards give them | 60% |
| Each compulsory subject | 40% |
| Learning outcomes met, of those assessed | 70% |
| Projects assessed, and assessments handed in | 100% |

| What the year shows | Suggestion |
| --- | --- |
| A compulsory subject, or the whole year, has no mark | Waiting for marks. A missing mark is never a zero. |
| Average below 60% | Repeat recommended, with study in each subject that holds the average down |
| Work not handed in | Promoted on a condition |
| A compulsory subject below 40%, outcomes below 70%, or a critical skill still to show | Promoted with support |
| Average of 80% or more | Promoted with enrichment |
| Otherwise | Promoted |

A school sets its own targets and compulsory subjects for each class (Academic Structure, "Promotion rules"). Each
change is a new version, and a review keeps the version it was decided on.

## In a school

1. In the year's last term the **class teacher** opens the review on Students, chooses a recommendation for every
   learner, gives a reason where it differs from Maple's, and sends it.
2. The **Director of Studies**, or the deputy where there is none, agrees or sends it back with a note.
3. Once every term of the year is closed, the **Headteacher** (or deputy) decides each learner. Nobody takes two of the
   three steps for one class.
4. The learner moves, or stays, and the family is told. A parent has 14 days to ask for a review, which a leader answers.

Each step tells whoever takes the next, and the notice opens that step: `/admin/academics?check=classes`, `decide` or
`parents`. A family's notice opens its page at the decision (`?show=promotion`). Every step stays in `promotion_events`, which nothing changes or removes.

**Learners the Headteacher can't decide yet** (waiting for marks, a remedial assessment first, or an academic review)
stay in the list. A closed term takes no marks, with one exception: a mark nobody entered, for one of these learners
(`schoolterm.OpenFor`). A mark already there changes only as a correction, with a reason.

**Promoted on a condition.** The work the learner must finish was set in the class they have left. It stays theirs to
open and hand in for a year (`classes_to_finish` in migration 00463), still goes to the teacher who set it, and nothing
set to that class since reaches them. Work that no longer takes late hand-ins is left out of the condition offered.

**After moving up**, last class's subjects stay open to study for a year, so the gaps the decision named can be closed.

## Learning alone

A learner with no school is read from the work Maple marked. Each day after the curriculum's year ends
(`MoveIndependent`), one who meets the targets moves up, and one who doesn't stays "a little longer" with what to work
on, checked again daily until the next year begins. The last class before a national examination is left to that
examination. None of this is a school's promotion or a national certificate, and the pages say so.

## Where it shows

| Who | Page |
| --- | --- |
| Class teacher | `/teach/learners`: Promotion review |
| Director of Studies, deputy, Headteacher | `/admin/academics`, Academic Calendar card: Check class recommendations, Move learners up, Parents asking for a review, Promotion rules |
| Learner | `/learn/progress`: Promotion readiness, the last card |
| Parent | `/family/academics`: the child's promotion |

Study steps come from approved exercises, activities and lessons for the topic. No AI is used.
