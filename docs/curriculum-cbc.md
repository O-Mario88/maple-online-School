# Uganda Lower Secondary CBC: the curriculum-driven programme

Status: started 2026-12-05. Edwin asked for Maple's Uganda Lower Secondary learning to follow the NCDC
competency-based curriculum end to end ("Comprehensive Academic Architecture, Content Alignment, Assessment and
End-to-End Implementation Specification", Dec 2026, with the framework PDF and ten reference images), integrated
into the existing workflows and designs. This note is the programme: what Maple has, what the sources establish,
what is built, and the order the rest is built in. It is a multi-phase programme; each phase lands as its own
change with tests, and nothing below is marked done until it runs on the real build.

## 1. Rules that hold for every phase

- **One curriculum, one catalogue.** The curriculum lives in the `curriculum_*` tables Maple already has (country
  → track → education level → class level → subjects offered → topics → competencies), extended in place. Every
  resource stays one `resources_contentitem`, mapped to the curriculum; nothing is copied per module.
- **Nothing official is invented.** Topics, learning outcomes, assessment weightings, exam formats and Activity of
  Integration or project rules come only from NCDC or UNEB documents Maple holds. Until a document is held, the
  data is marked *awaiting verification* and never shown as official. Maple-authored material is labelled as Maple's.
- **NCDC is the curriculum authority, UNEB the examination authority.** The learner-facing name is
  **Uganda Lower Secondary — Competency-Based Curriculum (CBC)**; UCE is the qualification. Existing ids, learner
  set-ups, resources and records keep working when names change.
- **Evidence, not activity.** Opening a book, watching a video, attending a live class or time spent never counts as
  a competency. Values are never scored. Group work never gives every member the same achievement automatically.
- **Students never use AI** (Maple's operational-AI rule, Dec 2026). AI may help teachers, counsellors and admins
  draft rubrics, activities and feedback, always reviewed before it is called approved.
- **Offline stays Premium-only**, seven-day licences renewed by hand (docs/offline-learning.md). Prices are unchanged.
- **Go owns the academic records and every write**; Python may only analyse. The backend validates every
  curriculum id and relation it is sent.
- **Non-destructive.** No curriculum or resource row is deleted to restructure; historical records keep the
  curriculum version they were made under.

## 2. What Maple has today (audit, 2026-12-05)

| Area | Today | Gap against the specification |
|---|---|---|
| Curriculum structure | Uganda/NCDC track with Nursery, Primary, Lower Secondary (S1–S4) and Advanced Secondary (migration 00004). Each class's offered subjects with a compulsory flag: S1–S2's 11 compulsory and S3–S4's 7 match the framework. | No record of which document established it, no version for Lower Secondary, no learner-facing CBC name. |
| Selection rules | JSON rules per track (`curriculum_subjectselectionrule`): approach, exams (UCE), General Science and Sign Language alternatives, S3–S4 at most two electives, A-Level groups. | No S1–S2 "one elective" rule, no S3–S4 minimum, no elective groups, no time allocations, no sources. |
| Learner subjects | `/get-started` saves a class and "subjects to focus on" (`account_setups`); the API only checks each subject is offered. | A learner can skip compulsory subjects, take any number of electives, or take General Science alongside the three sciences (CBC-02 to CBC-07). |
| Versions | `curriculum_curriculumversion` (label, active, release date) linked from competencies; only the design build's sample version exists. | No status, authority, effective date or source; no per-level version. |
| Topics and outcomes | `curriculum_topic` (class, subject, order) and `curriculum_topiccompetency` (text, code, version). The design database has 19 sample topics. | No subtopics, learning outcomes, source traceability or verification status. No NCDC syllabus has been imported. |
| Framework elements | None. | Key Learning Outcomes, generic skills, values and cross-cutting issues are absent. |
| Catalogue | `resources_contentitem` with class level, subject and one topic; publication and moderation status. | One topic only; no learning-outcome mapping, alignment status (aligned, partial, supplementary, legacy, unverified) or academic review. |
| Reader | `/learn/library/[id]`: continuous vertical scrolling, contents, search, highlights, notes, bookmarks, place kept across devices, Save Offline ([library-reader.md](library-reader.md)). | Already meets §20's reader list; the design build's sample books open in it too (§8). |
| Subject Library | `/learn/subjects` and `/learn/subjects/[key]` ([subject-library.md](subject-library.md)). | No topic workspace, no Activities of Integration or Project Work tabs, no outcome-based related resources. |
| Assessment | Assignments, quizzes, practice papers and past papers exist as separate features. | No rubrics, criteria, competency evidence, Activities of Integration or project workspace. |

## 3. Sources

### Held and used

| Document | Authority | Used for | Status |
|---|---|---|---|
| Lower Secondary Curriculum: Curriculum Framework (2019), ISBN 978-9970-00-130-9 | NCDC | Key Learning Outcomes (p. 6), values (p. 7), generic skills (p. 8), cross-cutting issues (p. 10), curriculum menu and subjects (pp. 11–12), time allocations (pp. 13–14), assessment principles (p. 20), graduate profile (p. 21) | Read against the PDF Edwin supplied, 2026-12-05 |

Page numbers are the framework's printed page numbers. The framework is NCDC copyright: Maple stores the
structure, short names and its own summaries with page references, not the document's text.

### Needed before the matching data can be marked official

| Document | Unlocks |
|---|---|
| NCDC subject syllabuses, S1–S4, every subject | Official topics, subtopics, competencies, learning outcomes, suggested activities and assessment per class (phases 2b–5) |
| NCDC Lower Secondary assessment framework | Formative and summative assessment rules, achievement descriptors, reporting |
| UNEB UCE assessment guidelines and specifications | Exam formats, continuous assessment weightings, controlled individual work in S3–S4 |
| Official sample examination papers | CBC paper structure and question design |
| Project work guidelines | Project requirements and assessment |
| Activities of Integration guidance | Where they are required, their structure and scoring |
| Curriculum amendments since 2019 | Any change to subject rules or time allocations before they are enforced for current cohorts |
| Licences for authorised learning materials | Which books and notes may be published as reviewed |

## 4. Source review register

Contradictions are recorded, not guessed away. Each needs academic approval or a newer official document before it
becomes a mandatory production rule.

| # | Where | The question | Maple's handling until resolved |
|---|---|---|---|
| R1 | p. 11 vs p. 21 | p. 11 says the menu has 20 subjects; the graduate profile lists 21 (General Science included as an alternative). | General Science is an alternative, not a menu subject. |
| R2 | p. 12 vs p. 13 | The S1–S2 elective list (p. 12) includes Agriculture, but p. 13 gives Agriculture 2 periods alongside the compulsory subjects. | Agriculture is an S1–S2 elective (p. 12's table). |
| R3 | p. 12 vs p. 11 | p. 12's heading says S3–S4 is "7 compulsory plus 2 electives"; p. 11 says a minimum of 8 and a maximum of 9 subjects. | One or two electives at S3–S4. |
| R4 | p. 13 | S3–S4 electives get "3 (4 if practical)" periods, and the S3–S4 column totals 40 only for some combinations. | Time allocations are shown as the framework's recommendation, not enforced. |
| R5 | p. 10 vs p. 17 | Six cross-cutting issues are described (p. 10) but the framework model mentions five (p. 17). | All six are recorded, each with its page. |
| R6 | pp. 11, 15 | General Science (for the three sciences) and Sign Language (for English) are for learners with special educational needs; the framework names no approving body. | A learner's own set-up cannot choose them; a school arranges them (phase 6). |
| R7 | p. 20 | UCE combines the final examination with controlled individual work in S3–S4, with no weighting given. | No UCE formula until UNEB guidance is held. |

## 5. Phases

Each phase maps to the specification's parts. A phase is done only when its tests pass on the real build.

| Phase | Specification | Scope | Status |
|---|---|---|---|
| 1. Audit and sources | §2–4, 63, 66, 82 | This note: audit, sources, review register | Done 2026-12-05 |
| 2a. Framework foundation | §3–8, 10, 14–18, 49, 69 | Lower Secondary as a versioned curriculum with its source; Key Learning Outcomes, generic skills, values (not assessed) and cross-cutting issues with pages; S1–S2 and S3–S4 elective rules and groups; time allocations; the learner's subjects checked by the server; the curriculum page and set-up showing them | Built 2026-12-05 (§6) |
| 2b. Syllabus import | §12–14, 83 | Subtopics, competencies and learning outcomes per class and subject, each with source, page, verification status, reviewer and date; an import a platform admin runs from a verified syllabus | Import built with Maple's Primary adaptation ([curriculum-primary.md](curriculum-primary.md)); twelve Lower Secondary syllabuses are now held and are imported as phase N3 of [curriculum-ncdc.md](curriculum-ncdc.md), Biology, Chemistry, Physics, General Science, History and Political Education, ICT, Nutrition and Food Technology, Technology and Design, Art and Design, Arabic, Physical Education and Agriculture built, all twelve, with the topics a school chooses held as groups of the school's choice (NR10) (§3) |
| 3. Resource mapping | §19–24, 64, 84 | Many-to-many resource ↔ topic/outcome mappings (chapters and questions too), alignment status, the classification of existing resources, legacy paper labels | Built 2026-12-05 (§7); learner-facing use in phase 4 |
| 4. Learning experience | §38–43, 85 | Topic workspace, subject tabs for Activities of Integration and Project Work, related resources by shared outcome, the design build's sample reader moved to the new reader | Built 2026-12-05 (§8): topic workspace, related resources, paper labels, the sample reader moved. The Activities of Integration and Project Work tabs wait for phase 5's records |
| 5. Competency-based activities | §25–30, 35–36, 86 | Exercises, the Activity of Integration workspace (the Dec 2026 "Solving Our School's Water Problem" design: scenario, task, generic skills, expected evidence, Save Draft, Start Activity), the Project Work workspace (milestones, evidence, journal, feedback), practical activities, a rubric engine, competency evidence | Built in parts (§9): 5a, Activities of Integration with the rubric engine and competency evidence, 5b, Project Work, 5c, practicals with teacher verification, and 5d, exercises. Official rules wait for §3's guidance |
| 6. Teacher and school workflows | §9, 44–48, 87 | Curriculum-first publishing, alignment review, school subject offerings, approved accommodations (General Science, Sign Language), schemes of work, lesson plans | Built in parts (§10): 6a, school subject offerings, 6b, approved accommodations, 6c, curriculum-first publishing and review, and 6d, schemes of work and lesson plans |
| 7. Analytics and portfolios | §50–58, 88 | Coverage matrix (resource types and outcomes per topic), content development queue, learner portfolio, competency progress kept apart from completion, parent and school reporting | In parts (§11): 7a, the coverage matrix and learning-outcome coverage, 7b, the content development queue, 7c, learner progress and portfolio, 7d, parent reporting and teacher recommendations, and 7e, school academic oversight, built |
| 8. Testing and migration | §63–65, 71–81, 89, 92 | Migration dry run with mapping tables and rollback, the CBC/RES/NAV test tables on desk, phone web and devices, the implementation report | Built in parts (§12): 8a, the migration dry run, 8b, the test register, 8c, the cross-platform runs, and 8d, the implementation report ([curriculum-cbc-report.md](curriculum-cbc-report.md)). Academic review and the live rollout stay with Edwin |

## 6. Phase 2a: what this change builds

1. **Migration 00051** (`api/db/migrations/00051_cbc_framework.sql`):
   - `curriculum_source_documents`: the documents curriculum data comes from (title, authority, year, ISBN, status).
   - `curriculum_curriculumversion` gains the education level it covers, a learner-facing name, the curriculum and
     examination authorities, the qualification, a status (draft, pending approval, approved, active, archived),
     its source and an effective date that stays empty until verified; its release date may be empty for the same
     reason. Lower Secondary gets its version: *Uganda Lower Secondary — Competency-Based Curriculum (CBC)*, NCDC,
     UNEB, UCE, framework of 2019, active.
   - `curriculum_framework_elements`: the four Key Learning Outcomes, five generic skills (with the framework's
     indicators), ten values (marked as not assessed) and six cross-cutting issues, each with its page.
   - Rules: S1–S2 take exactly one elective, S3–S4 one or two (R3); the elective groups (S1–S2 electives; at S3–S4
     practical and pre-vocational, languages and Religious Education); General Science and Sign Language need an
     approved accommodation (R6); time allocations per class band (R4). Every rule names its source and pages.
2. **The server checks a learner's subjects** when they save their set-up for a class with these rules: every
   compulsory subject, the right number of electives, and no alternative they have not been approved for. Teachers
   and parents still choose any offered subjects. Classes without the rules (primary, A-Level) are unchanged.
3. **`GET /api/v1/curriculum/programmes/{country}/`** carries each level's curriculum version and framework
   elements with their sources, so the apps read them from one place.
4. **The apps**: the curriculum page shows a level's CBC framework (name, authorities, Key Learning Outcomes,
   generic skills, values, cross-cutting issues, time allocations, source); set-up for a learner ticks and locks the
   compulsory subjects and allows only the class's number of electives.
   - `/curriculum` (`ProgrammeView.tsx`, `FrameworkView.tsx`): for Lower Secondary, each class's rules give their
     framework pages, a *Time allocation* card lists the recommended periods a week, and the level's framework follows:
     its name, *Curriculum: NCDC*, *Examinations: UNEB*, UCE, the source with its ISBN, then four cards (Key Learning
     Outcomes; generic skills with what to look for; values, marked never assessed; cross-cutting issues), each with
     its pages.
   - `/get-started` (`wizard.ts`, `useOnboarding.ts`): for a learner in S1–S4 the compulsory subjects are included
     and not shown as chips; a line says how many are included and how many electives to choose; the chips are the
     electives, one at S1–S2 (a second replaces the first) and at most two at S3–S4; General Science and Sign
     Language are not offered. Teachers and parents still choose any offered subject. The server's check stays the
     authority.

### Checks

- Go: `combination_test.go` (the learner rules), `setup_integration_test.go` (S1 and S3 combinations accepted and
  refused, teachers unchecked), `programme_integration_test.go` (the framework, its source and the rules' sources).
- Apps: `programme.test.ts` (elective wording, learner rules, time allocation, pages, framework sections) and
  `wizard.test.ts` (locked compulsory subjects, elective swapping and limits, the note, class changes, what is sent).

## 7. Phase 3: what this change builds

Reviewing where each catalogue resource and past paper fits the curriculum, without copying or rewriting any of
them. Only Maple's platform admins (role `admin`) review; everyone else gets 403. Go makes every change.

1. **Migration 00052** (`api/db/migrations/00052_resource_alignment.sql`):
   - `resource_alignments`: one review per library item or past paper, against the curriculum version of its level,
     with a status (aligned, partially aligned, supplementary, legacy, unverified, misclassified, archived), a note,
     the reviewer and the time. A resource without one is **unverified**: nothing is marked aligned, CBC or official
     on its own, and the existing catalogue is not rewritten.
   - `resource_curriculum_mappings`: many per resource. Each maps the whole resource, or a chapter, section or
     question of it (with its label, pages and, for a question, marks), to a class, subject and optionally a topic;
     `resource_mapping_competencies` and `resource_mapping_elements` add the topic's outcomes and the framework's
     generic skills, values, cross-cutting issues and Key Learning Outcomes it covers.
   - `resource_alignment_events`: every status change, mapping added and mapping removed, with who and when. It keeps
     the resource's id as text, with no foreign key, so the history outlives the resource.
   - `past_papers.paper_label` (§24): unclassified, CBC, legacy, topic practice, school, Maple practice or official
     UNEB. Every existing paper starts unclassified; official UNEB needs a note saying how it was authenticated.
   - `resource_alignment_scope`: the resources a level's review covers, by the resource's own class (a paper by its
     exam board's level, `education_level_exams`) and every level it is mapped to.
2. **The API** (`internal/curriculum/alignment.go`, `alignment_store.go`; OpenAPI *Alignment…* schemas):
   - `GET /api/v1/curriculum/alignment/levels/{level}/?status=&page=`: the level's curriculum, a count for every
     status and 50 resources a page.
   - `GET` and `PUT /api/v1/curriculum/alignment/{items|papers}/{id}/`: one review with its mappings and its last 50
     changes; setting the status, note and paper label. Aligned and partially aligned need a mapping; leaving the
     label out keeps it; archiving here never unpublishes the resource.
   - `POST …/mappings/` and `DELETE …/mappings/{mapping}/`: the class must be in the resource's level and offer the
     subject, the topic must be that class's and subject's, the outcomes that topic's and the elements the version's;
     an aligned resource keeps at least one mapping.
   - The programme's framework elements now carry their ids, so a mapping can name them.
3. **Maple Command › Curriculum review** (`/command/alignment`, `features/command/alignment/`): the level's
   curriculum, a tile per status on wide screens (the counts sit in the filter chips on phones), a status filter and
   the resources with their status badge, type, class, subject, paper label and mapping count. A resource opens in a
   sheet: status (with what each means), paper label for papers, note, its mappings with Remove, a form to add one
   (class, subject, topic or the whole subject, outcomes, part, label, pages, marks for questions, framework
   elements) and its history. It is in the Maple Command menu of every build.

### Checks

- Go: `alignment_integration_test.go` (admins only; every resource and paper starts unverified; a book and its
  chapter mapped then aligned, with the refusals; history newest first; paper labels, kept on a status change, and
  official UNEB only with a note; archiving keeps the resource published), `programme_integration_test.go` (element
  ids).
- Apps: `alignment.test.ts` (mapping wording, draft checks and the API input, status tones, one-line summaries, the
  history's wording, the levels that can be reviewed) and `navigation.test.ts` (the review is the one live Maple
  Command page in real builds).

### Left for later phases

- Learners do not see statuses, labels or mappings yet: related resources by shared outcome and paper labels on the
  Past Papers page are phase 4 (built, §8); the coverage matrix and content queue built from mappings are phase 7.
- Teachers proposing mappings for a reviewer, and school-level review, are phase 6.
- Topics and outcomes to map to come from the syllabuses (phase 2b); until then most mappings stop at the subject.

## 8. Phase 4: what this change builds

What the curriculum review decided, put in front of learners where they already study. Nothing is shown as aligned
unless a reviewer said so, misclassified and archived resources are never shown, and who may see a resource stays the
library's rule. No migration: it reads phase 3's tables.

1. **The topic workspace.** `GET /api/v1/learner/subjects/{key}/topics/{topic}/` (`internal/subjects/topic.go`,
   `db/queries/topic_workspace.sql`; OpenAPI `LearnerTopicPage`), for the learner's own subjects only:
   - the topic's outcomes in the active curriculum version, with `verified: false` until the outcomes come from a
     syllabus Maple holds (phase 2b records that per outcome);
   - the class's recorded lessons on the topic;
   - the catalogue items placed on it that the learner may see: those a reviewer mapped to it (with the chapter,
     section or question, its pages and the outcomes it covers), and those the catalogue files under it that no
     reviewer has mapped anywhere. A reviewer's mappings replace the catalogue's one topic. Each carries its review's
     status, unverified without one, and they come aligned first and legacy last;
   - the parts of published past papers mapped to it, newest paper first, with the paper's label.

   In the app the Topic Explorer tab opens a topic as this workspace (`TopicWorkspace.tsx`, `topic-workspace.ts`):
   the outcomes under *Awaiting verification* ("Maple has not yet checked these against the NCDC syllabus"), the
   lessons, the resources with a badge for what the reviewer decided (Matches the curriculum, Covers part of the
   topic, Extra practice, Older syllabus; none while unreviewed), their parts and coverage ("Covers 1 of 2
   outcomes"), and the past paper questions, each opening its paper's page with the paper's label beside it.
2. **Related resources by shared outcome.** `GET /api/v1/library/items/{id}/related/` (`internal/library/related.go`,
   `CurriculumRelatedItems`): up to 12 items the reader may see that share the most outcomes, then the most topics,
   with the item, by the same placements. The library's list gained an id filter so the ranking goes through its
   one visibility rule. The reader's Related Resources lists them first and falls back to the item's subject when
   the item sits nowhere.
3. **Paper labels for learners.** The practice papers list carries the label the review gave its sitting's past
   paper (same board, subject and year), and the Past Papers page, the Subject Library's Past Papers tab and the
   topic workspace show it once a reviewer has labelled it (*Official UNEB*, *CBC paper*, …); an unclassified paper
   shows nothing.
4. **The design build** answers the topic address with the sample's own lessons and books, unreviewed and with no
   outcomes or questions, and gives its practice papers no label.
5. **One reader.** The design build's sample books now open in the library reader every real book uses, so a related
   resource or a topic's book opens the same way in both builds; the older sample reader is gone
   (docs/library-reader.md, *Design builds*).

### Checks

- Go: `topic_integration_test.go` (outcomes, lessons, resources placed by mapping or by the catalogue's topic in
  order, misclassified and unseen ones left out, past paper questions without unpublished or archived papers; only
  the learner's own subject's topics), `library_related_integration_test.go` (shared outcomes before a shared topic;
  never misclassified, unseen or unrelated items; nothing for an item the reader may not see),
  `practice_integration_test.go` (a practice paper carries its sitting's label).
- Apps: `topic-workspace.test.ts` (badges, pages, parts, coverage, question lines, the paper's page),
  `alignment.test.ts` (`paperKind`), `past-papers.test.ts` (rows carry the kind), `live-book.test.ts` (curriculum
  related first, the subject as fallback).

### Left for later phases

- **Activities of Integration and Project Work tabs** stay hidden: Maple has no activity or project records to show
  until phase 5 builds them, and their rules wait for NCDC and UNEB guidance (§3).
- The Topic Explorer's list still counts each topic's lessons and catalogue items by the catalogue's topic; the
  workspace itself follows the review's mappings.
- Outcome-level progress for a learner (evidence, not activity) is phase 7.

## 9. Phase 5: competency-based activities

Each activity type keeps its own workflow, evidence and assessment (§25): an Activity of Integration is not a quiz
under another name. Everything goes into pages Maple already has; no page is added for any of the reference
designs. Phase 5 lands in parts, each its own change:

| Part | Scope | Where it lives | Status |
|---|---|---|---|
| 5a | The rubric engine, Activities of Integration (authoring, the learner's workspace, assessment against the rubric) and competency evidence | Learners: the subject page's *Activities of Integration* tab. Teachers: Create Assignment (a type) and Marking | Built |
| 5b | Project Work: proposal, approval, milestones, evidence, journal, feedback, groups with individual contributions | Learners: Projects (`/learn/projects`) and the subject page's *Project Work* tab. Teachers: Create Assignment and Marking | Built |
| 5c | Practical activities: objectives, materials, safety, procedure, observations, teacher verification | Learners: the subject page's *Practicals* tab. Teachers: Create Assignment and Marking's activities tab | Built |
| 5d | Exercises identified by topic, outcome, difficulty and question type, with feedback after the attempt | Learners: the subject page's *Exercises* tab and the topic workspace. Teachers: Create Assignment and Marking's activities tab | Built |

### 5a: what this change builds

1. **Migration 00053** (`api/db/migrations/00053_activities_of_integration.sql`):
   - `assessment_rubrics` and `assessment_rubric_criteria`: a rubric has an assessment objective and an origin:
     *Maple formative*, *school formative* or *official*. An official rubric must name the source document it comes
     from, and none can be made until NCDC or UNEB assessment guidance is held (§3); Maple and school rubrics say
     they are formative. A rubric also has a moderation status. Each criterion has its name, the outcome it assesses
     (optional), the evidence to look for, an observable descriptor for each of Maple's three formative levels and,
     where marks apply, its marks.
     The three levels are *Further practice recommended*, *Developing* and *Demonstrating competency*; *Not yet
     assessed* is the absence of an assessment. They are Maple's formative labels (§36), not an NCDC scale.
   - `learning_activities` (kind `integration`; 5b and 5c add theirs): title, a one-line framing, class, subject and
     the class level's curriculum version, the school's academic term, the situation, supporting information, the
     task's steps, the expected output, available materials, time, the expected evidence, teacher instructions
     (never sent to learners), the rubric, who wrote it (Maple or a school), status (draft, published, archived),
     whether learners may improve and resubmit, and an optional due date. A cover picture waits for uploads (§13).
     An archived activity stays readable to a learner who started it, and can't be changed. `learning_activity_topics`, `…_competencies` and `…_elements` record its topics, outcomes, generic skills
     and cross-cutting issues.
   - `activity_attempts`: one per learner and activity: their plan, response, evidence for each expected kind in
     their own words (photos wait for uploads, §13), their own view of each criterion, their reflection, status (in
     progress, submitted, returned for improvement, assessed), how many times they handed it in, and times.
   - `activity_assessments` and `activity_assessment_criteria`: every assessment a teacher makes, kept: the level,
     marks and comment for each criterion, the overall feedback, and whether the work was returned for improvement.
   - `competency_evidence`: a teacher's level for a criterion that assesses an outcome, recorded against the learner
     and the outcome with who verified it. A learner's own view never becomes evidence, nor does opening, starting
     or submitting an activity (§31, §36). Phase 7 reports it.
2. **Who does what.**
   - **Writing activities.** A school's teachers write activities for their school's learners. Maple's platform
     admins write Maple activities for every learner in the class.
   - **Publishing.** An activity can be published once it has a topic of its class and subject, the situation, at
     least one task step, at least one kind of evidence and a rubric with at least one criterion. Its outcomes must be
     those topics', and its skills and issues must be generic skills or cross-cutting issues of the class's version.
     Values are never assessed.
   - **Who sees it.** A learner sees published activities for a class and subject of theirs that are either Maple's
     or their own school's.
   - **Assessing.** A teacher or school leader may assess an attempt when the learner is active in their school. A
     school's activity is assessed only in that school. A learner with no school can submit, give their own view
     and reflect; nothing they do is counted as evidence.
   - **Labelling.** Until outcomes come from a syllabus Maple holds (phase 2b), a Maple activity is shown as an
     *Illustrative Maple activity* and its outcomes as awaiting verification (§28).
3. **The API** (`internal/activities/`; OpenAPI *Activity…* schemas):
   - **Learner** (routes under the Subject Library, for the learner's own subjects only):
     - The subject page lists its activities, with the learner's status for each.
     - `GET /api/v1/learner/subjects/{key}/activities/{id}/` gives the activity, its rubric and the learner's
       attempt.
     - `PUT …/attempt/` starts the attempt or saves a draft.
     - `POST …/attempt/submit/` submits the work.
     - `PUT …/attempt/reflection/` saves the learner's reflection.
   - **Staff** (under `/api/v1/activities/`):
     - Create, read, replace (only until a learner starts the activity), publish and archive an activity.
     - List the activities of their school.
     - List the attempts waiting to be assessed.
     - Read an attempt.
     - `POST …/attempts/{id}/assessment/` assesses an attempt.
4. **The apps.**
   - **Learner.** The subject page shows its *Activities of Integration* tab once the subject has one (as the
     Topic Explorer opens a topic, the tab opens an activity in place). The activity follows the Dec 2026 design:
     - its label, title and framing, the learning outcomes marked *Awaiting verification*;
     - *The situation*, *What to do* as numbered steps, *Skills and issues it builds*, then *What to hand in*;
     - *How your work is assessed*: the criteria and what each level looks like, with the line that these are
       Maple's formative levels and not a national grade;
     - *Start Activity*.
     Once started, it adds:
     - the learner's plan and response;
     - each kind of evidence, in their own words, with a prompt for each kind;
     - their own view of each criterion;
     - *Save Draft* and *Hand In*, which names any evidence still missing.
     After the teacher assesses it, it shows who assessed it and when, the overall feedback, each criterion's level,
     marks and comment beside the learner's own view, and the learner's reflection; work returned for improvement
     opens again for changes. The model answer is never shown, and nothing about it is AI-generated.
   - **Teachers** (real builds; design builds keep drawing the design pages there).
     - Create Assignment opens the *Activity of Integration* form at `/teach/assignments/new?type=integration`
       (`&activity=ID` edits one). It takes the school (only for a teacher at more than one), the level, class and
       subject from Maple's programme, the situation, steps, expected output, materials, time and evidence, whether
       learners may improve and resubmit, notes for teachers, the topics with their outcomes, the generic skills and
       cross-cutting issues, and the rubric's criteria. It names everything still missing before it saves.
       *Save Draft* keeps what is there; *Publish to Class* needs the whole brief; a published activity offers
       *Save Changes* (until a learner starts it) and *Archive*.
     - Marking has two tabs, *Assignments* and *Activities of Integration* (`?tab=activities`), each with its count.
       The activities tab shows handed-in work oldest first: the learner's plan, response, evidence and reflection
       beside the rubric, where the teacher picks each criterion's level from its descriptors (with the learner's own
       view shown), gives marks where it has them and a comment, writes feedback, then *Mark as Assessed* or *Return
       for Improvement* (only when resubmitting is allowed, and with feedback). Below it, *Your Activities of
       Integration* lists theirs with status and how many are waiting, and *Write an Activity* opens the form.
       The plain assignment form doesn't offer the type yet; that waits for its file to be free of other work.
   - **Design build.** The learner's Mathematics (P6 sample) has one illustrative Maple activity, "Sharing the
     borehole water fairly" on Fractions, answered from the app's own sample data. Its work is kept until reload,
     and the sample teacher, Ms. Sarah N., assesses it at once so the feedback can be seen.

### 5a: checks

- `internal/subjects/activities_integration_test.go`: a teacher writes, publishes and archives an activity against
  the curriculum (refusing an unoffered subject, another topic's outcome, a value, and publishing without evidence);
  a learner does it, is returned for improvement, reflects, resubmits and is assessed, which records exactly one
  piece of competency evidence; an independent learner sees Maple's activities only and is never assessed.
- `internal/activities/model_test.go` checks the input rules; the mobile helpers have tests beside them
  (`activity.test.ts`, `activity-form.test.ts`, `assessment.test.ts`).
- Checked in a browser on the design database: a teacher wrote, saved, published and moved an activity; a learner
  handed it in; the teacher returned it, the learner reflected and resubmitted, and the teacher assessed it; the
  learner saw the assessment.

### 5b: what this change builds

1. **Migration 00057** (`api/db/migrations/00057_project_work.sql`). A project is a `learning_activities` row of
   kind `project`: it keeps the activity's class, subject, curriculum mapping, rubric and status. The activity's
   situation is the project's problem statement, its supporting information the background, its expected output
   what the project delivers and its materials the resources learners may use. It adds:
   - `project_briefs`: the kind of project (research, community, scientific investigation, entrepreneurship,
     agricultural, technology and design, creative arts or environmental), individual or group with the largest group (2 to 8), up to eight
     objectives, the duration in weeks, safety notes, the teacher's reflection question, and whether a proposal is
     needed.
   - `project_milestones`: up to twelve, in order, each with a title, what to do, the kind of evidence (research
     notes, observation records, design description, data tables and calculations, progress report, presentation
     notes)
     and an optional due date. Photographs, sketches and video wait for uploads (§13), so a team describes them in
     words.
   - `project_teams` and `project_team_members`: a team is one learner, or a group a teacher forms. The proposal
     (title, aim, method, resources), the milestones' work, the journal and the final report are the team's. Each
     member keeps their own attempt (their view of each criterion, their reflection, their assessment), their
     responsibility and their own account of what they contributed. A team moves from planning, to proposal sent,
     to in progress, to final report handed in, to assessed.
   - `project_milestone_work`, `project_journal_entries` and `project_reviews`: the team's work on each milestone
     (saved, handed in, accepted, more needed) with who saved it last; the journal; and every teacher decision on a
     proposal, milestone or final report with its feedback, kept.
   - Competency evidence now also comes from projects (`source_kind` `project`).
2. **Who does what.**
   - **Writing projects.** As for Activities of Integration (5a). A project is published once it also has its kind,
     an objective, what it delivers, its duration and at least one milestone. A group project belongs to a school.
   - **Starting.** A learner starts an individual project themselves. A teacher forms the groups for a group project
     from the school's learners in the class, each in one group, with a responsibility each; a member leaves only
     before the group hands in work together.
   - **Reviewing.** A teacher at the team's school approves or returns the proposal (returning needs feedback),
     accepts a milestone or asks for more, and returns the final report or assesses each member. A team with no
     school member (an independent learner on a Maple project) is not reviewed: sending the proposal starts the
     work, and nothing they do becomes evidence.
   - **Assessing.** Each member is assessed on their own against the rubric, through 5a's assessment, beside their
     own contribution and view; the team is assessed once every member is. A group's success never gives every
     member the same achievement (§29).
3. **The API** (`internal/activities/project_*.go`; OpenAPI *Project…* schemas):
   - **Learner:** `GET /api/v1/learner/projects/` lists every project of the learner's subjects with their team's
     stage; the subject page lists its projects. Under `/api/v1/learner/subjects/{key}/projects/{id}/`: the project
     with the learner's team, attempt and their own id, `start/`, `proposal/` (save) and `proposal/submit/`,
     `milestones/{m}/` (save) and `…/submit/`, `journal/`, `contribution/` (with their view of each criterion),
     `final/` (save) and `final/submit/`, and `reflection/`.
   - **Staff:** `GET /api/v1/activities/projects/` lists the teams waiting for them, oldest first; under
     `…/projects/{team}/`: the team beside its project, `proposal/`, `milestones/{m}/` and `return/`. A member is
     assessed with `POST /api/v1/activities/attempts/{id}/assessment/`. `…/activities/{id}/groups/` lists, forms and
     changes a group project's groups.
4. **The apps** (real builds; design builds keep drawing the design pages).
   - **Learners.** The subject page shows a *Project Work* tab once the subject has a project, each row with its
     kind, weeks, milestones handed in and stage. A project opens in place (`?project=`):
     - the brief: its labels, framing, safety notes, learning outcomes awaiting verification, *The problem*,
       *Objectives*, *Skills and issues it builds*, *What the project delivers* and the *Milestones*, then the
       rubric;
     - what to do next, then *Start Project* (or, for a group project, that the teacher forms the groups);
     - the group and each member's responsibility; the proposal with *Save Draft* and *Send for Approval* (*Start
       the Work* when nobody reviews the team), and the teacher's word on it;
     - each milestone with the team's work, *Save* and *Hand In*, and the teacher's word on it;
     - the final report once every milestone is handed in; the project journal; the learner's own contribution and
       view of each criterion;
     - after assessment, the feedback and levels beside their own view, and their reflection on the teacher's
       question.
     Projects (`/learn/projects`) shows how many projects are to start, in progress, with the teacher and assessed,
     each opening in its subject's tab, above the School Network's posted projects.
   - **Teachers.** Create Assignment writes a project at `/teach/assignments/new?type=project` (`&activity=ID` edits
     one): *The problem*, *The project* (kind, objectives, what it delivers, weeks, resources, safety) and *How it
     runs* (individual or group, largest group, whether a proposal is needed, the milestones, the reflection
     question, notes for teachers), with 5a's curriculum and rubric cards. A published group project shows its
     *Groups* card. Marking gains a *Project Work* tab (`?tab=projects`, `&team=ID` opens one) with its count: teams
     waiting, oldest first, each with its members and contributions, proposal, milestones, journal and final report,
     and the decision wherever one waits; once the final report is in, *Assess each member* picks a member at a time,
     or *Return to the Team* before anyone is assessed. *Your Projects* lists theirs below.

### 5b: checks

- `internal/subjects/projects_integration_test.go`: a teacher writes a project against the curriculum; a learner
  carries one from proposal (returned, then approved) through milestones (sent back, then accepted), journal,
  contribution and a final report (returned, then handed in again) to assessment and reflection, with every review
  kept; a teacher forms groups, members share the team's work, nobody leaves after shared work, and each member is
  assessed on their own; an independent learner's proposal starts the work without review.
- `internal/activities/project_model_test.go` checks the input rules; the mobile helpers have tests beside them
  (`project.test.ts`, `project-form.test.ts`, `subject-library.test.ts`).
- Checked in a browser on a copy of the design database: a teacher's published project appeared on the learner's
  subject page and Projects; in the app the learner started it and sent a proposal, the teacher approved it, the
  learner handed in both milestones, kept the journal and gave their contribution and view, the teacher accepted the
  milestones, the learner handed in the final report, the teacher assessed them, and the learner read the levels
  and reflected on the teacher's question. The phone layout of the project was checked too.

### 5c: what this change builds

1. **Migration 00060** (`api/db/migrations/00060_practical_activities.sql`). A practical is a `learning_activities`
   row of kind `practical`: it keeps the activity's class, subject, curriculum mapping, rubric, status and attempts.
   Its steps are the procedure, its materials what learners need and its situation (optional) why it matters. It
   adds:
   - `practical_briefs`: up to eight learning objectives, the preparation, the safety precautions, whether a teacher
     must watch it done (*supervised*, the default) or learners may do it on their own, and another way to do it
     for a learner who cannot do it as written (§30's alternative for learners with special educational needs).
     Every learner sees the other way, and it names nobody.
   - `practical_verifications`: one per attempt, saying how a teacher saw the learner carry it out (in person or in
     a live lesson), whether the learner used the other way, a note the learner reads, who and when. A video is
     not a way: on its own it is never proof (§30).
   - Two more kinds of evidence, *analysis* and *conclusion*, beside observations and data and calculations; a
     practical records only those four, and an Activity of Integration keeps its own.
   - Competency evidence now also comes from practicals (`source_kind` `practical`).
2. **Who does what.**
   - **Writing practicals.** As for Activities of Integration (5a). A practical is published once it also has an
     objective, its materials, its safety precautions, a procedure step and what learners record. It has no
     recommended solution, and only a practical has a practical's brief.
   - **Doing it.** A learner starts it from their subject, records each kind of evidence, gives their own view of
     each criterion and hands it in, as for 5a.
   - **Verifying and assessing.** A teacher assesses a supervised practical only once they have recorded how they
     saw it done; they may return it for improvement without. Recording a verification on an independent practical
     is optional, and on any other kind of work it is refused. Only an assessed criterion that assesses an outcome
     becomes competency evidence.
3. **The API** (`internal/activities/practical_*.go`; OpenAPI *Practical…* schemas). The activity routes serve
   practicals too. `Activity.practical` carries the brief, the learner's subject page lists its practicals apart
   (`practicals`), a waiting attempt says its kind, an attempt carries its `verification`, and
   `POST /api/v1/activities/attempts/{id}/assessment/` takes one.
4. **The apps** (real builds; design builds keep drawing the design pages).
   - **Learners.** The subject page shows a *Practicals* tab once the subject has one. A practical opens in place
     (`?practical=`): its labels (and whether it is done with the teacher), *What you will find out*, the *Stay
     safe* warning, *Before you start* (what you need and the preparation), the numbered *Procedure*, *Another way
     to do it*, *What to record* and the rubric. Then *Start Practical* and *Your record*: a box for each kind of
     evidence and the learner's own view, *Save Draft* and *Hand In*. Once verified, the learner reads how and by
     whom, with the teacher's note, above their assessment.
   - **Teachers.** Create Assignment writes a practical at `/teach/assignments/new?type=practical`: *The practical*
     (title, objectives, why it matters, preparation), *Safety and supervision* (precautions, who watches, another
     way to do it) and *Procedure and record* (steps, what learners need, minutes, what they record), with 5a's
     curriculum and rubric cards. Marking's activities tab switches between *Activities of Integration* and
     *Practicals* (`&kind=practical`), each with how many wait. A practical's work shows its supervision, and
     *Verify the practical* asks how the teacher saw it done, whether the learner used the other way, and a note,
     before *Mark as Assessed*. *Your practicals* lists theirs below.
   - A criterion's name beside its level and marks, and a milestone's title beside its stage, now keep their width
     on a phone and let the badges wrap under them.

### 5c: checks

- `internal/subjects/practicals_integration_test.go`: publishing refuses a practical without its objectives, safety,
  procedure or materials, with a recommended solution, or with an unknown supervision; a practical is listed apart
  from activities and opens for the learner with its other way; a supervised practical is not assessed until a
  teacher records how they saw it, a video is refused, and once verified its assessment becomes competency
  evidence and both learner and teacher read the verification; a verification on other work is refused; an
  independent practical is assessed without one.
- `internal/activities/practical_model_test.go` checks the input rules; the mobile helpers have tests beside them
  (`practical-form.test.ts`, `activity.test.ts`, `subject-library.test.ts`).
- Checked in a browser on a copy of the design database: a teacher's published practical appeared under the
  learner's *Practicals* tab; the learner started it, recorded all four kinds of evidence and handed it in; in
  Marking the teacher was stopped from assessing before verifying, then verified it in person with the other way
  and a note and assessed it; the learner read the verification and levels on a phone. Create Assignment reopened
  the practical with its brief.

### 5d: what this change builds

Exercises are short practice on one learning outcome (§26). Maple marks what has one right answer as soon as the
learner checks their work; a written answer the learner compares with the teacher's model answer. Practice is never
competency evidence: only an assessed rubric criterion is (5a).

1. **Migration 00061** (`api/db/migrations/00061_exercises.sql`).
   - `exercises`: title, instructions, class, subject, curriculum version, one topic and (to publish) one of its
     learning outcomes, a difficulty (*foundation*, *standard* or *advanced*), who wrote it (a school, or Maple for a
     platform admin), and a status (draft, published or archived).
   - `exercise_questions`: up to 20 in order. Each has a type, the prompt, optional data or a passage it works from,
     marks (1 to 10) and an explanation, with its answer key: the right option of up to six (*multiple choice*), up
     to ten accepted answers (*short answer*), a number with an allowed difference and a unit (*calculation*), up
     to eight pairs (*matching*), or a model answer (*structured*, *written explanation*, *problem solving*, *data
     interpretation*, *practical observation*).
   - `exercise_attempts`: every try a learner makes, with their answers, how Maple marked each question, the
     learner's own check of each written answer, the score out of the exercise's marks and whether every written
     answer is checked.
2. **Who does what.**
   - **Writing exercises.** A teacher writes one for a class and subject they teach, at the school they choose when
     they teach at more than one; a platform admin writes Maple's own. It is published once it has an outcome and
     at least one question with its full answer key. Once a learner has tried it, it can no longer be rewritten,
     only archived.
   - **Practising.** A learner sees the published exercises of their class and subject (and archived ones they
     tried). The answer key, model answers and explanations stay hidden until their first try. They answer every
     question and check their work; Maple marks multiple choice, short answers (ignoring capital letters, extra
     spaces and a final full stop), calculations (within the allowed difference) and matching (every pair right).
     For each written answer they say *Got it* (the marks), *Partly* (half, rounded down) or *Not yet* (none).
   - **What a try says.** Until every written answer is checked a try asks the learner to check them; then 80% or
     more is *Secure*, 50% or more *Developing*, and below that a *Gap*. A learner's best counts checked tries only,
     so an unchecked written answer never reads as wrong. They may try again as often as they like.
3. **The API** (`internal/activities/exercise_*.go`; OpenAPI *Exercise…* schemas).
   - Staff: `GET`/`POST /api/v1/activities/exercises/`, `GET`/`PUT …/exercises/{id}/` and
     `POST …/exercises/{id}/archive/`. The list gives each exercise's tries, learners, the average of each learner's
     latest checked try, and how many learners' latest checked try shows a gap.
   - Learners: `GET /api/v1/learner/subjects/{key}/exercises/{id}/`, `POST …/attempts/` and
     `PUT …/attempts/latest/self-check/`. The subject page and the topic workspace carry `exercises`.
4. **The apps** (real builds; design builds keep drawing the design pages).
   - **Learners.** The subject page shows an *Exercises* tab once the subject has one, easiest first within each
     topic, each with the learner's best as a badge. A topic's workspace lists its exercises under its resources.
     An exercise opens in place (`?exercise=`, so *Back to the topic* or *All exercises* returns): what it
     practises, its difficulty and marks, then the questions and *Check my work*. The marked try shows the score
     and what it says, and for each question the learner's answer, whether it was right, what was expected and
     why; a written answer shows the model answer and *How close did you come?*. On *Developing* or a *Gap*,
     *Revisit the topic* lists up to three of the topic's resources that cover the outcome. *Try again* starts a
     fresh try, and *Back to my last try* returns to the marked one.
   - **Teachers.** Create Assignment writes an exercise at `/teach/assignments/new?type=exercise`: the class and
     subject, *The exercise* (title, instructions, difficulty), *Topic and outcome*, and *Questions*, a card per
     question whose answer key follows its type, with move up, move down and remove. Marking's activities tab gains
     an *Exercises* segment (`&kind=exercise`): nothing waits there, since exercises mark themselves, so it lists
     *Your exercises* with how learners are doing, those with a gap first under a banner.

### 5d: checks

- `internal/subjects/exercises_integration_test.go`: publishing refuses an exercise without an outcome of its topic,
  questions or a full answer key; a draft never reaches learners and a teacher at another school cannot open it;
  the exercise is listed on its own topic only; a learner reads no answers before trying, cannot check with
  questions unanswered, reads what was expected afterwards, checks a written answer, has no best until a try is
  checked, and tries again; a learner cannot self-check a question Maple marks; a tried exercise cannot be
  rewritten; a teacher sees tries, learners and gaps.
- `internal/activities/exercise_model_test.go` checks the input and marking rules; the mobile helpers have tests
  beside them (`exercise-form.test.ts`, `exercise.test.ts`, `subject-library.test.ts`).
- Checked in a browser on a copy of the design database, with the primary level given a curriculum version and
  one book placed on *Equivalent Fractions* there: the teacher's published exercise appeared in Marking's
  *Exercises* segment and reopened in Create Assignment; the learner found it under *Exercises* and in the topic
  workspace, answered all five types, was marked 4 of 9 with the matching wrong, said *Partly* for the written
  answer and moved to 5 of 9, *Developing*, with the placed book under *Revisit the topic* on a phone. *Try again*
  opened a fresh try, the teacher's row then read one learner, one try and an average of 56%, and Create
  Assignment refused to rewrite the tried exercise.

## 10. Phase 6: teacher and school workflows

Phase 6 puts the curriculum into the school's own work: what it teaches, the accommodations it arranges, what its
teachers publish and how they plan. It is built in parts, each its own change:

| Part | Specification | Scope | Status |
|---|---|---|---|
| 6a. School subject offerings | §9 | The electives a school teaches in each class; its learners choose among those | Built 2026-12-06 |
| 6b. Approved accommodations | §9, R6 | A school's authorised staff approve General Science or Sign Language for a learner, seen only by those who need to | Built 2026-12-06 |
| 6c. Curriculum-first publishing and review | §44–46 | Teachers place what they write on the curriculum before publishing; mappings they propose wait for a reviewer | Built 2026-12-06 |
| 6d. Schemes of work and lesson plans | §47–48 | A term's scheme of work by topic and week, and lessons planned against its outcomes | Built 2026-12-06 |

### 6a: what this change builds

The specification (§9) separates the subjects the country makes available, those a school offers and those a learner
takes. Until now Maple knew the first and the last; a school could not say it teaches French but not Chinese.

1. **Migration 00062** (`api/db/migrations/00062_school_subject_offerings.sql`): `school_offering_classes`, a class
   whose electives a school has chosen, with who chose them and when, and `school_subject_offerings`, the electives
   it offers there. A class the school has not set up offers every elective the curriculum lists, so nothing changes
   for a school until its leaders decide. Compulsory subjects are always offered, and an alternative such as General
   Science is arranged per learner (6b), so a school chooses only among a class's electives.
2. **The API** (`internal/curriculum/offerings.go`, `offerings_rules.go`; OpenAPI `SchoolOfferings`):
   - `GET /api/v1/curriculum/schools/{school}/offerings/`, for the school's active leaders only: every class with
     electives at the levels the school teaches (a primary school sees no secondary class), its compulsory subjects,
     how many electives its learners take, and each elective with its curriculum group and whether the school
     offers it.
   - `PUT …/offerings/{class}/` replaces a class's electives. Each must be one of its electives (never a compulsory
     subject or an alternative), and there must be at least as many as its learners must take.
   - **A learner at a school** chooses among the electives it offers: `GET /api/v1/curriculum/setup/` carries
     `school_offerings`, and saving refuses another ("Your school does not offer ICT in S1. Choose from the
     electives it offers."). A learner at no school, or in a class their school has not set up, is held to the
     curriculum alone. A set-up saved earlier is kept; the check applies when it is next saved.
3. **The apps.**
   - Since 23 Dec 2026 the school chooses on *Academic Structure › Subject Matrix* (`features/school/academics`,
     `PUT /api/v1/schools/{school}/academic-structure/subjects/{id}/`), which keeps these rules; the page and sheet
     described next are retired.
   - *Academics › Subjects & Matrix* (`LiveAcademics.tsx`, `academics-live.ts`): each subject reads *Offered* with
     the classes the school offers it in, or *Not offered*; General Science and Sign Language read *Alternative*,
     *By arrangement*. *Manage Matrix* opens the subject matrix (`OfferingsSheet.tsx`, `lib/school/offerings.ts`):
     a class, who set it and when (or that it offers every elective until the school chooses), its compulsory
     subjects, how many electives its learners take, then its electives in the curriculum's groups to tick, and
     *Save S1 Electives*. On a phone it opens from the Subjects section.
   - `/get-started` (`wizard.ts`): a learner's elective chips are those their school offers in the class.

### 6a: checks

- Go: `offerings_integration_test.go` (leaders only; a secondary school sees no primary class; the class's
  compulsory subjects, range and groups; every elective until set; refusals for no elective, a compulsory subject,
  an alternative and a subject the class lacks; who set it; a learner held to the school's electives, a class not
  set up and a learner at no school not).
- Apps: `offerings.test.ts` (offered ids, groups, ticking without changing the list, the elective rule, the
  minimum, who set it, where a subject is offered), `academics-live.test.ts` (offered, not offered, alternatives),
  `academicsShape.test.ts` (*Manage Matrix* opens the matrix), `wizard.test.ts` (a learner's chips follow the
  school; a teacher's do not).
- Checked in a browser on a copy of the design database: the headteacher of Kampala Hill School set S1 to offer
  Agriculture and French, the sheet then read who set it, the table showed Arabic from S2 and the two alternatives
  *By arrangement*, and the school's learner, moving to S1 on `/get-started`, was offered exactly those two
  electives; the sheet fits a phone with S3's three groups.

### 6b: what this change builds

The framework lets a learner with special educational needs take General Science in place of Biology, Chemistry
and Physics, or Sign Language in place of English (pp. 11, 15; R6), but names no approving body. Until now no
learner could take either. Who a school arranges them for is sensitive, so it is kept to the few who decide.

1. **Migration 00064** (`api/db/migrations/00064_school_accommodations.sql`): `school_accommodations`, one
   arrangement of an alternative for a learner at a school: who arranged it and when, an optional note of what the
   school agreed (at most 500 characters, never a diagnosis), and who withdrew it and when. A withdrawn arrangement
   is kept, so the school can see what was decided; a learner has at most one current arrangement of a subject at
   a school.
2. **Who sees it.** Only the school's active headteacher, deputy and director of studies (`roles.Accommodations`)
   read or change a school's arrangements. Other leaders (the examinations officer and the ICT administrator),
   teachers, the registrar, parents and other learners do not, and the API answers them 403. A learner sees only
   which alternatives are arranged for them, never the note or who arranged it.
3. **The API** (`internal/curriculum/accommodations.go`; OpenAPI `SchoolAccommodations`):
   - `GET /api/v1/curriculum/schools/{school}/accommodations/`: the alternatives the school's curriculum allows
     (each with what it replaces and in which classes), the school's active learners to choose from, and its
     arrangements, current first, then those withdrawn.
   - `POST …/accommodations/` arranges an alternative for one of the school's active learners; `POST
     …/accommodations/{id}/withdraw/` withdraws it. Refused: a learner not at the school, a subject that is not an
     alternative needing arrangement, one already arranged for the learner, or a note over 500 characters.
   - **The learner's set-up**: `GET /api/v1/curriculum/setup/` carries `arranged_alternatives`, the codes arranged
     for the learner at the schools where they are an active learner, and saving accepts an arranged alternative in
     place of what it replaces. Without an arrangement it is refused as before. When an arrangement is withdrawn the
     learner's saved subjects stay until they next save them.
4. **The apps.**
   - Since 23 Dec 2026 *Learner Arrangements* opens from a General Science or Sign Language row's form on *Academic
     Structure › Subject Matrix* (*Arrange for a Learner*, `LiveLeadership.tsx`), for the same three roles; the
     sheet itself is unchanged and the older page named next is retired.
   - *Academics › Subjects & Matrix* (`LiveAcademics.tsx`, `ArrangementsSheet.tsx`, `lib/school/accommodations.ts`):
     for the headteacher, deputy and director of studies only (the app asks for nothing otherwise), a General
     Science or Sign Language row's options on a desk, and *Learner Arrangements* at the foot of the subject matrix
     on any screen, open *Learner Arrangements*: who may see the list, the alternatives with how many each is
     arranged for, what the chosen one replaces and in which classes, the learners it is arranged for with who
     arranged it, when and the note, *Withdraw* (confirmed in place, saying the learner's saved subjects stay until
     they next save them), then a search of the school's learners, the note (with a reminder not to record a
     diagnosis) and *Arrange General Science*. Withdrawn arrangements follow, with who withdrew them and when.
   - `/get-started` (`wizard.ts`): for a learner with an arrangement, the alternative is included in place of what it
     replaces, and the note says so ("… with General Science in place of Biology, Chemistry and Physics, as your
     school arranged").

### 6b: checks

- Go: `accommodations_integration_test.go` (only the headteacher, deputy and director of studies read, arrange
  and withdraw, never the examinations officer, a teacher, the counsellor, the registrar, a learner or another
  school; the alternatives, what they replace and the school's own learners; refusals for a learner not at the
  school, a member of staff, a subject that is not an alternative, one already arranged and a long note; who
  arranged and withdrew it; the learner's set-up carries only the codes, never the note; General Science refused
  before it is arranged, accepted after in place of the three sciences, never alongside them, and refused again
  once withdrawn).
- Apps: `accommodations.test.ts` (what an alternative stands in for, current and withdrawn, the learner search,
  who arranged and withdrew it, the note's length, a Subjects row's alternative), `roles.test.ts` (who may see
  arrangements), `wizard.test.ts` (an arranged alternative included in place of what it replaces, with the note;
  a class without it and a teacher unchanged), `programme.test.ts` (what each alternative replaces).
- Checked in a browser on a copy of the design database: the headteacher of Kampala Hill School opened General
  Science from its row's options, arranged it for Daniel Okello with a note, and on a phone opened it from the
  subject matrix, arranged it for Grace Akol and began withdrawing Daniel's, which asked first. Daniel, moving to
  S1 on `/get-started`, read "9 compulsory subjects are included, with General Science in place of Biology,
  Chemistry and Physics, as your school arranged", chose French and saved.

### 6c: what this change builds

The specification asks that nothing reaches a school's or Maple's library without its place on the curriculum
(§44), and that what teachers write is reviewed against a checklist before it is labelled approved (§46).
Activities, projects, practicals and exercises (5a–5d) are already written topic and outcome first; this part does
the same for the library, where teachers add notes, videos, past papers, textbooks and worksheets.

1. **Migration 00067** (`api/db/migrations/00067_library_curriculum_review.sql`):
   - `library_item_placements`: an item's place beyond its class, subject and topic (which the library already
     keeps): the curriculum version of the class's level at the time, a *supplementary topic* the teacher names when
     no official topic fits (kept apart from official topics, at most 120 characters), and the review that approved
     it, if any.
   - `library_item_outcomes`: the topic's learning outcomes the item covers.
   - `library_item_reviews`: every review decision, kept: the item, the reviewer, whether they reviewed for the
     school or for Maple, *approved* or *changes requested*, the checks they confirmed and their note (at most 2,000
     characters).
   - `school_library_review`: whether a school reviews its library before learners see it, with who decided and
     when. A school that has not decided publishes as before, so nothing changes until its leaders choose (§46
     lets school-private materials use the school's own approval).
2. **Placing an item (§44).** An item for a school's library or for all of Maple needs a class, a subject the class
   takes, and either one of that class's official topics in the subject or a supplementary topic; with an official
   topic that has learning outcomes, at least one of them. Outcomes must be the topic's. The curriculum version is
   the one the class's level is reviewed against (phase 3). An item kept to its author (*Only me*) is a draft and
   need not be placed yet; whatever it does carry must still fit together.
3. **Review (§46).** Each item has a review status:
   - *Draft*: only its author sees it.
   - *Submitted for review*: waiting for a reviewer. A Maple-wide item from anyone but a Maple administrator waits
     for Maple's administrators, as before. A school item from a teacher waits for the school's headteacher, deputy
     or director of studies when the school reviews its library; their own items publish without a review.
   - *Changes requested*: the reviewer's note says what to change; the author revises it, and it is submitted again.
   - *Academically approved*: approved by an authorised reviewer who confirmed every check: curriculum
     classification, class and subject, topic and outcomes, correctness, competency-based approach, assessment
     method, copyright, accessibility and age appropriateness. An approval records which reviewer, for whom and
     when; editing the item afterwards takes the label away and submits it again where review applies, and
     replacing its file takes the label away.
   - *Published*: published without a review (a leader's own item, an administrator's, or a school that does not
     review its library). It never reads approved.
   Maple's one review covers both the mapping and the content, so §46's separate *curriculum mapping under review*
   is part of *Submitted for review*. Nobody reviews their own item.
4. **The API** (`internal/library`; OpenAPI *LibraryReview…* schemas):
   - Items carry `supplementary_topic`, `curriculum_version`, `outcomes`, `review_status`, `approved` and, for their
     author, the school's leaders and administrators only, the latest `review` (its decision, reviewer, checks and
     note). Learners never see a reviewer's note.
   - `GET /api/v1/library/reviews/`: the items waiting for the viewer's decision, oldest first, the schools whose
     library they review with whether review is on, and `reviewed_libraries`: the viewer's schools that will hold
     what they add for review (never a school they review for, whose own items publish straight away).
   - `PUT /api/v1/library/schools/{school}/review/` turns a school's review on or off (headteacher, deputy and
     director of studies only). Turning it off leaves waiting items for a decision.
   - `POST /api/v1/library/items/{id}/moderate/` now takes `approve` with every check, or `request_changes` with a
     note and the checks that passed, and only for an item waiting for that reviewer.
5. **The apps** (*Library*, `LibraryStaff.tsx`, `PlacementFields.tsx`, `LibraryReview.tsx`, `lib/library/review.ts`):
   - *Add to the Library* asks where the item fits once it goes beyond *Only me*: level, class, subject, then the
     class's topics or *Supplementary topic* with its name, and the topic's outcomes. A school library that reviews
     the author's items reads *(after review)*, as *All Maple learners* does, and the button reads *Submit for
     Review* when the item will wait for one.
   - *Your Submissions*: the author's items waiting, returned or approved, with the reviewer's note and *Revise*,
     which reopens the form on the item. Once resubmitted, the old request for changes is no longer shown.
   - *Academic Review*, for reviewers: each school they review for with *Review before learners see it* on or off,
     then the items waiting. An item opens in a sheet: what it is and where it fits, a link to open it, the checklist,
     a note, *Approve and Publish* (once every check is confirmed) and *Request Changes* (with a note).
   - An approved item reads *Academically approved* in the library: on staff's cards and on the learner's shelf
     cards.

### 6c: checks

- Go: `library_review_integration_test.go` (an item for a school or all of Maple refused without its class, subject
  and topic, with a subject the class does not take, a topic of another subject, outcomes of another topic or none
  from a topic that has them, both a topic and a supplementary topic, or a long one; the curriculum version set from
  the class's level; a school's review off until its leaders choose, and only they turn it on; a teacher told before
  adding that their school reviews it, a leader not; a teacher's item waiting, unseen by learners, in the leaders'
  queue only; approval needs every check and changes a note; the author reads who asked for what; a revision submitted
  again; approval publishes and labels it, a learner never reads the note, and a later change takes the label away; a
  reviewer's own item publishes without one; turning review off leaves waiting items waiting; Maple's administrators,
  not a school, review Maple-wide items the same way), `library_integration_test.go` and `offline_integration_test.go`
  (their items placed). `activities_integration_test.go` now removes everything on its test curriculum version by the
  version and fails if the version would outlive the test (one left behind was read as the level's curriculum by other
  packages' tests), and the version a class is reviewed against prefers the one flagged active.
- Apps: `review.test.ts` (the badge, the placement line and its problems, what the form sends, a decision's
  problems, who reviewed for whom and when, the review that decides the item's state, whether an item waits and
  the button's label, the saved message, the author's submissions), `roles.test.ts` (who reviews a school's
  library), `hub-from-api.test.ts` and `library-screen.render.test.tsx` (the learner's shelf marks an approved
  item and only that one).
- Checked in a browser on a copy of the design database: the headteacher of Kampala Hill School set its library to
  *Review before learners see it*. Sarah N. placed "Number bases worked examples" on S1 Mathematics › Number Bases
  with its outcome and submitted it; the headteacher's *Request Changes* without a note was refused, then sent with
  one. Sarah read the note, revised the title and resubmitted; the headteacher's *Approve and Publish* was refused
  until all nine checks were ticked, then published it. The headteacher's and Sarah's cards and Daniel Okello's
  shelf read *Academically Approved*. On a phone, Sarah's form read *Kampala Hill School library (after review)*
  and *Submit for Review*, the long outcome wrapped inside the form, and the review sheet fitted the screen.

### 6d: what this change builds

The specification asks that schools and teachers prepare schemes of work from the verified curriculum (§47) and plan
lessons from the approved scheme, attaching Maple's resources (§48). Teachers already reach this from Class Spaces,
whose *Scheme of Work* links open the Curriculum page, so schemes and lesson plans live there for staff; no new page.

1. **Migration 00069** (`api/db/migrations/00069_schemes_of_work.sql`):
   - `schemes_of_work`: a school's scheme for one term (the school's own `scheduling_academicterm`), class and
     subject, by one author, with the curriculum version of the class's level, its status and the last review
     (who, when and the note). One per author, term, class and subject.
   - `scheme_entries`: its weeks: the week (1–20), an official topic of the class and subject or a supplementary
     topic the teacher names, a subtopic, the competency, the learning activities, teaching resources, assessment
     methods, the recommended time in 40-minute periods (§49) and the teacher's reflection.
   - `scheme_entry_outcomes` and `scheme_entry_elements`: the topic's learning outcomes, and the version's generic
     skills and cross-cutting issues, a week covers.
   - `lesson_plans`: a lesson planned from a week of an approved scheme: its title, the teaching strategies used
     (any of several, none compulsory), length, prior learning, introduction, learner-centred activities, teacher
     facilitation, practical application, assessment, reflection and follow-up learning, each optional.
   - `lesson_plan_outcomes` (a subset of the week's) and `lesson_plan_resources`: library items (books, videos,
     notes, past papers), Activities of Integration, projects, practicals and exercises attached to it.
2. **Who.** A school's class teachers, subject teachers, headteacher, deputy and director of studies write schemes
   for its classes (`roles.SchemeWriters`); its headteacher, deputy and director of studies approve them
   (`roles.SchemeApprovers`), and see every scheme of the school. Learners, parents and other staff do not.
3. **A scheme's life.** *Draft* until its author submits it; then *Submitted* until an approver approves it or asks
   for changes with a note (*Changes requested*). An approver's own scheme is approved when submitted, and nobody
   approves their own. Changing an approved or submitted scheme returns it to *Draft*; writing a week's reflection
   after teaching it does not. A scheme without lesson plans may be deleted.
4. **From the curriculum (§47).** A new scheme may start from the curriculum: one week per official topic of the class
   and subject in the curriculum's order, with the topic's outcomes. Maple holds no official timings, so the weeks
   are the school's plan, and the scheme says so: it is never presented as an official national scheme of work.
5. **Lesson plans (§48).** *Plan a Lesson* on a week of an approved scheme writes a plan from it: its topic and
   subtopic as the title, its outcomes, learning activities and assessment methods. The author then edits it and
   attaches what learners will use. Only resources of the class and subject that the author's school may use can
   be attached.
6. **The API** (`internal/curriculum/schemes*.go`, mounted with the other curriculum routes):
   `GET/POST /api/v1/curriculum/schemes/`, `GET/PUT/DELETE /api/v1/curriculum/schemes/{id}/`,
   `POST …/schemes/{id}/submit/`, `POST …/schemes/{id}/review/`, `POST …/schemes/{id}/entries/{entry}/lessons/`
   and `GET/PUT/DELETE /api/v1/curriculum/lesson-plans/{id}/`.
7. **The apps** (*Curriculum* page, `SchemesOfWork.tsx`, `SchemeEditor.tsx`, `SchemeWeek.tsx`, `LessonPlanSheet.tsx`,
   `lib/curriculum/schemes.ts`; the app asks only a school's scheme writers):
   - *Schemes of Work* above the national programme: what the scheme is (the school's plan, not an official national
     scheme), *Waiting for your approval* for approvers, *Your schemes*, *Your school's schemes*, each with its
     status, term, weeks, lesson plans and author, and *New Scheme of Work*: the school, one of its terms, a class it
     teaches, a subject it teaches there, and a week for each curriculum topic or none.
   - A scheme opens in place (`?scheme=`): its class, subject, term and dates, school, author, status and the last
     review, then each week: its topic (or supplementary topic), subtopic, periods, outcomes, competency, activities,
     resources, assessment, generic skills, cross-cutting issues and reflection. Its author edits a week in place
     (choosing an official topic ticks all its outcomes to narrow down), adds and removes weeks (not one with lesson
     plans), *Save Weeks*, *Submit for Approval* and *Delete Scheme* (confirmed in place, only without lesson plans);
     an approver reads it and has *Your Review* with a note, *Approve* and *Request Changes* (which needs the note).
   - On an approved scheme each week lists its lesson plans and *Plan a Lesson*, which opens the new plan in a sheet:
     title, minutes, strategies, the week's outcomes it covers, the eight parts and the resources it may attach, then
     *Save Lesson Plan* and *Delete Lesson Plan*. An approver reads the plan without editing it.

### 6d: checks

- Go: `schemes_integration_test.go` (only a school's class and subject teachers and leaders write schemes, only for
  its own terms, classes it teaches and subjects it teaches there; one per author, term, class and subject; a scheme
  from the curriculum has a week per topic with its outcomes; refusals for a week numbered outside 1–20, over 40
  periods, both or neither of a topic and a supplementary topic, a supplementary topic with outcomes, a topic of
  another subject, another topic's outcomes and a value named as a generic skill; only the author edits,
  submits and deletes, and a removed week with lesson plans is refused; a submitted or approved scheme changed goes
  back to draft and one with only a reflection changed does not; a colleague never reads it, an approver does;
  nobody approves their own, an approver's own is approved when submitted, changes need a note; lessons only from an
  approved scheme, starting from the week; a plan's outcomes only the week's, its strategies only the list, its
  resources only the school's or Maple's published ones of the class and subject, its length 1–240 minutes and a
  title; deleting a plan, then the scheme).
  `library_review_integration_test.go` now reports a failed clean-up and removes the items' audit log first: a silent
  failure there had left test topics behind.
- Apps: `schemes.test.ts` (statuses, grouping, a scheme's line, a week's topic, weeks back to what the server saves,
  a new week, choosing a topic, a week's problems, a review's note, a plan back to what the server saves and its
  problems, resource labels), `roles.test.ts` (who writes and who approves schemes).
- Checked in a browser on a copy of the design database (with outcomes added to S1 Mathematics for the check): Sarah
  N. started S1 Mathematics for Term 3 2026 from the curriculum (four weeks with their outcomes), deleted it, started
  it again, wrote week 1's subtopic, competency, activities and periods, narrowed its outcomes, ticked Communication
  and Life skills, saved and submitted it. The headteacher of Kampala Hill School found it waiting for approval and
  approved it; Sarah planned a lesson from week 1, gave it 80 minutes, Group Work and Demonstration and an
  introduction, and saved it, with the school's two Number Bases library items offered to attach. The headteacher read
  the plan without editing it. On a phone the week's form and the lesson plan sheet fit the screen.

## 11. Phase 7: analytics and portfolios

Phase 7 reports on what the earlier phases record: what Maple offers for each topic and outcome, what is missing and
who fills it, what each learner has done and shown, and what parents and schools are told. Nothing here is counted
from how many resources there are or how long someone spent; every figure rests on reviewed mappings and recorded
evidence. It is built in parts, each its own change, on the pages that already hold the work:

| Part | Specification | Scope | Status |
|---|---|---|---|
| 7a. Coverage matrix and outcome coverage | §56–57, 78 | For each class, subject and topic, which kinds of resource Maple offers (Available, Partially covered, Missing, Draft, Under review, Requires update, Not applicable) and, for each learning outcome, its resources, practice, assessment and what needs review; on Maple Command › Curriculum review | Built 2026-12-06 |
| 7b. Content development queue | §58 | A verified gap becomes a task for a teacher, tracked to approval and publication; nothing generated is published to fill a gap | Built 2026-12-06 |
| 7c. Learner progress and portfolio | §50–52 | The learner's Progress page by subject, topic and outcome, with curriculum coverage kept apart from competency achievement, and one portfolio of their work and verified evidence | Built 2026-12-06 |
| 7d. Parent reporting and teacher recommendations | §32, 53, 88 | Progress in plain language for a learner's parents, without rankings; suggested next steps for a teacher from a learner's gaps | Built 2026-12-08 |
| 7e. School academic oversight | §54 | The coverage matrix and competency progress for a school's own classes, subjects and teachers | Built 2026-12-08 |

### 7a: what this change builds

Maple's platform admins need to see, for every verified topic, which kinds of resource exist and which outcomes they
actually cover (§56–57). The figures are computed when asked, from the reviews phases 3 and 6c already keep, so a
review, a publication or an archive shows at once and nothing is stored twice.

1. **Kinds of resource (§56):** books and chapters (textbooks, PDFs, documents), notes (notes, revision, slides),
   recorded lessons (videos), exercises, assignments (assignments, worksheets), past-paper questions, Activities of
   Integration, project work, practicals and assessment resources (mock examinations).
2. **What counts.** Only what Maple offers every learner: a Maple-wide library item or a past paper that is published
   and not archived and either reviewed in *Curriculum review* as aligned or partially aligned with a mapping to the
   topic, or placed on the topic and approved in its academic review (6c); a published Maple exercise, Activity of
   Integration, project or practical on the topic. A resource counts once for a topic however many of its chapters
   are mapped there. Its outcomes are the ones the review or the activity names; a mapping without outcomes covers
   none.
3. **A cell's status.** *Not applicable* when an admin has said so for the topic or for the class's subject, with a
   reason. Otherwise *Available* when what counts covers every outcome of the topic (a topic without outcomes yet
   needs only one fully aligned resource), *Partially covered* when something counts but not that; else *Under
   review* (published but not yet reviewed, or waiting in academic review), *Requires update* (reviewed as legacy),
   *Draft*, or *Missing*. A topic reads how many of its applicable kinds are available; a kind that does not apply is
   never reported missing.
4. **Outcome coverage (§57).** For each outcome: the resources that teach it, the exercises and paper questions that
   practise it, the activities that assess it and how many learners have evidence on it, whether something mapped
   to it waits for review, and whether nothing covers it. Outcomes are counted, never resources.
5. **Migration 00070** (`coverage_exemptions`): a kind marked not applicable for a class's subject or one topic,
   with the reason, who and when.
6. **The API** (`internal/curriculum/coverage*.go`, platform admins only, like *Curriculum review*):
   `GET /api/v1/curriculum/coverage/classes/{class}/` (each subject's topics, outcomes and cells by status),
   `GET …/coverage/classes/{class}/subjects/{subject}/` (the matrix and the outcomes),
   `POST /api/v1/curriculum/coverage/exemptions/` and `DELETE …/coverage/exemptions/{id}/`.
7. **The app** (*Maple Command › Curriculum review*, no new page): *Resources* and *Coverage* views. Coverage picks a
   class of the level, lists its subjects with their outcome coverage, and opens a subject's matrix of topics by
   kind, each topic's outcomes, and *Not applicable* with a reason for a kind, which can be undone.

### 7a: checks

- Go: `coverage_integration_test.go` (only Maple's platform admins read coverage or mark a kind not applicable;
  every topic of the class and subject is listed and nothing counts before it is reviewed; a draft, an item waiting
  in academic review and a legacy review read Draft, Under review and Requires update; a resource mapped to one
  outcome of two leaves the topic Partially covered and the other outcome Missing, and counts once however many of its
  chapters are mapped; publishing an exercise or an activity shows at once; a kind marked not applicable for a topic
  or for every topic of the subject is never missing, the same kind twice is refused, a reason is required and
  undoing it brings the kind back; an unknown kind, a topic of another subject and a subject the class does not take
  are refused), `coverage_matrix_test.go` (the kinds follow §56, a cell counts each resource once and judges it by
  its outcomes, and a topic without outcomes needs one fully aligned resource).
- Apps: `coverage.test.ts` (a subject's line and badge, a cell's detail, a topic's line, an outcome's line and badge,
  an exemption's reason, a level's classes).
- Checked in a browser on a copy of the design database, with a Maple-wide textbook, video and notes reviewed or
  placed on S1 Mathematics and a published Maple exercise: as Amina Kato, *Coverage* listed S1's subjects; Mathematics
  showed 3 of 8 outcomes taught, 1 of 8 practised and 0 assessed, Number Bases with books Available, recorded lessons
  and exercises Partially covered, Working with Integers with books Partially covered and notes Requiring update and
  its second outcome Missing, and the other topics Missing. Practicals were marked not applicable for Number Bases
  with a reason (Kinds missing went from 35 to 34), project work for every topic of Mathematics, and practicals made
  to apply again. On a phone the subjects, the matrix and both sheets fit the screen.

### 7b: what this change builds

The coverage matrix (7a) already says where Maple falls short; §58 asks for those gaps to become work for qualified
teachers, tracked until what they write is approved and published, without anything generated filling a gap.

1. **Gaps, found automatically.** A gap is a kind of resource on a topic of the verified curriculum (the class's
   active, else newest approved, version) that reads *Missing*, *Partially covered* or *Requires update*, with the
   topic's outcomes that no fully aligned resource of the kind covers yet. A kind marked not applicable is never a
   gap; one under review or in draft is already being worked on. Gaps are worked out when asked, from 7a's matrix, so
   a review, a publication or an archive changes the queue at once.
2. **What a teacher can be asked for.** What a teacher adds to Maple's library: books and chapters, notes, recorded
   lessons, assignments and assessment resources. Exercises, Activities of Integration, project work and practicals
   are written by Maple's platform admins (5a–5d) and past-paper questions come from UNEB papers, so those gaps are
   listed but not assigned.
3. **Qualified teachers.** A teacher whose application to teach Maple approved lists the subject (Dec 2026
   application form); their levels and how many open tasks they have are shown to whoever assigns.
4. **A task** names the class, subject, topic and kind, the outcomes it must cover (the gap's, or fewer), a brief and
   an optional due date, the teacher and who assigned it. Only one open task waits on a topic's kind at a time. The
   teacher is told in their notifications.
5. **Approval and publication tracking.** The teacher answers a task with a Maple-wide library item placed on the
   topic and its outcomes. Such an item always waits for Maple's academic review (6c), so the task follows it:
   *Assigned*, *In review*, *Changes requested* (with the reviewer's note), *Published*. The teacher may decline a
   task with a reason, and an admin may cancel one that is not yet published; both are kept. Nothing is published by
   the queue itself, and nothing generated is published to fill a gap (§58).
6. **Migration 00071** (`content_tasks`, `content_task_outcomes`).
7. **The API** (`internal/curriculum/content_*.go`): `GET /api/v1/curriculum/content-queue/classes/{class}/` (a
   class's gaps by subject and topic, each with its open task; platform admins),
   `GET /api/v1/curriculum/content-tasks/` (every task for platform admins, a class's with `?class_level_id=`; a
   teacher's own otherwise), `GET …/content-tasks/teachers/` (the qualified teachers for a class's subject),
   `POST …/content-tasks/` (assign), `POST …/content-tasks/{id}/cancel/`, `…/decline/` and `…/submit/` (the
   teacher's item).
8. **The app, on the pages that already hold the work.** *Maple Command › Curriculum review* gains a *Development*
   view beside *Resources* and *Coverage*: a class's gaps by subject and topic with *Assign*, and its tasks by stage.
   A kind's sheet in *Coverage* shows its open task wherever it stands, or for a gap *Assign to a Teacher*, or who
   fills a kind no teacher is asked for. Once the teacher's item waits in review the kind reads *Under review* and
   leaves the gaps, while its task stays in the view's *Tasks*. On the *Library* page, a teacher's *Content Requests*
   lists their tasks; *Start* opens *Add to the Library* placed on the task's topic and outcomes for every Maple
   learner (the audience is not offered), and saving answers the task. An item of theirs that already fits can be
   sent instead, and a task can be declined with a reason.

### 7b: checks

- Go: `content_tasks_integration_test.go` (only Maple's platform admins read the queue, list the qualified teachers,
  assign or cancel; the queue's gaps come from the coverage matrix with the outcomes they leave, a kind marked not
  applicable is no gap and exercises, activities, practicals and past-paper questions are listed but not assignable;
  only a verified teacher approved for the subject is assigned, a teacher waiting on their application or approved
  for another subject is refused, the outcomes must be among the gap's, a second open task on the same kind is
  refused, and the teacher is told; the task follows its item from *Assigned* to *In review*, *Changes requested*
  with the reviewer's note, and *Published*, and an item of another topic, kind or author, or one not Maple-wide, is
  refused; a declined or cancelled task keeps its reason, frees the gap and tells the other side),
  `content_queue_test.go` (a task's stage follows its item; only missing, partially covered and outdated cells are
  gaps).
- Apps: `content.test.ts` (a subject's gap line, a gap's detail and who fills a kind no teacher is asked for, a
  task's checks, its library type and placement, its order and dates in words).
- Checked in a browser on a copy of the design database, with Sarah N.'s application approved for Mathematics: as
  Amina Kato, *Development* listed S1's subjects with their gaps; Mathematics showed 35 gaps, of which Maple's
  admins fill 16; Notes on Number Bases was assigned to Sarah N. with both outcomes and a brief and read *Assigned*,
  and Assignments on Number Bases was assigned from its *Coverage* sheet with a due date. As Sarah N., the *Library*
  page showed *Content Requests*; *Start* opened *Add for "Notes · Number Bases"* placed on S1 Mathematics, Number
  Bases and both outcomes, and *Submit for Review* saved a Maple-wide item that answered the task, which then read
  *In review*, as did the Notes sheet in *Coverage*. At phone width Sarah N. declined the assignments with a reason;
  Amina Kato was told, the task read *Declined* and the gap could be assigned again.

### 7c: what this change builds

A learner's Progress page today shows their term average, subject marks and report cards. §50–52 ask for progress
against the curriculum, kept apart from competency, how their generic skills are developing, and one portfolio of
their work. Everything is worked out when asked from what earlier phases record; nothing new is stored.

1. **Four measures, never merged (§36, §50).** For each of the learner's subjects and each topic:
   - *Curriculum coverage*: the topic's resources they have opened (the items the topic workspace shows them, and
     the class's recorded lessons on it that they attended), out of those available.
   - *Learning activities*: the Activities of Integration, projects and practicals on the topic they have handed in,
     out of those they may do.
   - *Practice*: the exercises on the topic they have tried, and their best checked try's reading (*Secure*,
     *Developing*, *Gap*, 5d).
   - *Competency achievement*: the topic's learning outcomes by the latest teacher-assessed level (5a's
     `competency_evidence`): *Demonstrating competency*, *Developing*, *Further practice recommended*, or *Not yet
     assessed*. Opening, watching, attending, starting or practising never moves this measure.
   They are shown side by side with what each means, never added up or turned into one score; the levels are
   Maple's formative labels, not an NCDC scale.
2. **What the page adds (§50).** Under the existing marks and report cards: what is still to do (assignments,
   activities in progress or returned for improvement), the latest teacher feedback on activities, projects and
   practicals, and recommendations: an outcome assessed below *Demonstrating competency* or a practice *Gap* points
   to an exercise or activity on it, or to the topic. A subject opens as its topics with the four measures, and a
   topic as its outcomes, each with its evidence (the work, the level, who assessed it and when) and its practice.
3. **Generic skills (§51).** A generic skill appears only once a teacher has assessed an activity that builds it.
   It reads as that evidence: the activity, the levels its criteria were assessed at and the teacher's feedback,
   never a score and never from time spent, with the activities the learner has not yet done that build it.
4. **The portfolio (§52).** One list of the learner's work: Activities of Integration, projects (proposal, milestones
   accepted, final report), practicals (with how a teacher verified them), each exercise's best checked try, and
   graded assignments, each with its outcomes and levels, the teacher's feedback, the learner's reflection and
   when it was handed in and assessed. An entry opens the work where it lives (the subject page's activity,
   project, practical or exercise, or the assignment's feedback). Only the learner reads their portfolio; parents
   (7d) and schools (7e) come later, by their own rules.
5. **The API** (`internal/subjects/progress*.go`, `db/queries/progress.sql`; learners only, each their own):
   `GET /api/v1/learner/progress/` (every subject's measures, what is to do, feedback, recommendations and
   skills), `GET /api/v1/learner/progress/subjects/{key}/` (a subject's topics and outcomes) and
   `GET /api/v1/learner/portfolio/`. A topic's own measures and its list of outcomes are separate fields
   (`outcomes` is the competency measure, `learning_outcomes` the list), since Go's JSON encoding silently drops an
   embedded field that a shallower one shares a name with. A class's curriculum is the version its activities read
   (an *active* version first, then the newest), so a learner's outcomes and the activities on them always match.
6. **The app.** The Progress page (`/learn/progress`) in real builds gains *Overview*, *Subjects*, *Skills* and
   *Portfolio* views in the app's kit. The design build's gamified progress page (mastery percentages, a skill tree,
   points) stays a design sample: its figures cannot be drawn from evidence without breaking §36.

### 7c: checks

- Go: `progress_integration_test.go` (only the learner reads their progress and portfolio: a teacher and another
  learner are refused, as is a subject that isn't theirs; opening a book and attending a lesson move coverage and
  nothing else; handing in an Activity of Integration moves activities, and only the teacher's assessment moves a
  topic's outcomes, read at the latest assessed level; practising moves practice but never the assessed level; the
  developing outcome is recommended with an exercise on it; a generic skill appears only with assessed work, with
  its levels and feedback and no score; the portfolio holds the activity with its feedback, reflection, outcomes
  and levels, and the exercise's best try), `progress_test.go` (an untried exercise reads apart from an unchecked
  one, each measure counts only what it names, recommendations put further practice first and point at what helps,
  returned work comes first in what is to do and then the earliest due, skills only from assessed work).
- Apps: `progress.test.ts` (the four measures apart, each saying what it counts; *None yet* without a bar when
  there is nothing to count; each measure summed only with itself across subjects; an outcome's level in Maple's
  words; where work opens in the subject; a portfolio entry's badge; a skill by its levels, never a score; what is
  still to do and by when).
- Checked in a browser on a copy of the design database at desktop and phone widths, with Daniel Okello enrolled in
  S1 Mathematics: Sarah N. set *Sharing water fairly* on Fractions, Decimals and Percentages and an exercise on its
  first outcome; Daniel handed in the activity, Sarah N. assessed it (the outcome's criterion *Developing*, the
  other *Demonstrating competency*) and Daniel wrote a reflection and tried the exercise. *Overview* showed the four
  measures apart (coverage 6 of 44, activities 1 of 1, practice 1 of 2 tried, competency 1 of 8 assessed), the
  assignments still to do and *What To Work On Next* pointing at the exercise; *Subjects* showed S1 Mathematics and
  its topics, with outcome *a* reading *Developing* in *Sharing water fairly* and its practice *Developing (best
  75%)*; *Skills* showed only Critical thinking and problem-solving, from the assessed activity, while Creativity
  and innovation, with no assessed work, did not appear; *Portfolio* listed the activity with the teacher's
  feedback and Daniel's reflection, and the exercise with its best try. At phone width a subject's and a topic's
  measures sit two to a row.

### 7d: what this change builds

Parents see homework, released marks and report cards on their Academics page, and a class teacher sees each
learner's attendance and work on the Learners page. §53 asks that parents also read their child's progress against
the curriculum in plain language, and §32 and §88 that a teacher be told who needs support on what and what can help.
Both are worked out when asked from what 7c reads; nothing new is stored, and nobody is ranked or compared.

1. **A child's progress for their parents (§53).** On *Academics*, each approved child gains a *learning progress*
   card under the linked children: what it means, said once, and then each subject on one line with the four 7c
   measures kept apart (*Curriculum Coverage: 2 of 13, opened or attended · Practice: 1 of 2 tried, 1 gap · …*);
   *Where support will help* (an outcome a teacher assessed below *Demonstrating competency*, or a practice gap,
   in words that never blame the child); *Still to hand in* (assignments and activities not yet handed in or returned
   to improve, by due date); the Activities of Integration, projects and practicals they handed in, waiting for the
   teacher or assessed with the levels their criteria reached; and the teachers' latest feedback. Where a child is in
   more than one level, each subject names its level. A parent never reads the child's reflections, answers,
   portfolio or generic skills, and a pending link shows nothing.
2. **A class's next steps for its teacher (§32, §88).** On *Learners & Insights*, under the class's learners, *Next
   steps for this class* lists each learning outcome any learner needs support on, with how many were assessed. An
   outcome opens to its learners grouped by need (*Further practice recommended*, *Developing*, *Practice shows a
   gap*; each learner is in one group, and the groups with *demonstrating* and *not yet assessed* add up to the
   class), what can help (the outcome's exercise, else writing one, and an activity on its topic) with buttons to
   open them, and *Record follow-up*, which logs remedial work for that learner in their intervention history with
   the outcome and the first next step. Below come the learners to support, those with the most to catch up on
   first (counts, never a score), and the activities not every learner has handed in, with who has not and whose
   work was returned.
3. **The API** (`internal/subjects/parent_report.go`, `class_support.go`, `db/queries/progress_reports.sql`):
   `GET /api/v1/parent/progress/` for a signed-in parent, each approved child's report built as the child's own
   overview is (7c), and `GET /api/v1/teacher/classes/{id}/support/` for the class's teacher or its school's
   leaders, by the same rule as the class insights (`insights.ManagedClass`); anyone else is told the class isn't
   theirs. A class without a subject reads every subject on its level.

### 7d: checks

- Go: `reports_integration_test.go` (an approved parent reads their child's outcome needing further practice, their
  assessed work with its levels, the feedback and the support item, and no skills or reflection; a pending parent
  sees no child; the learner and a teacher are refused; the class teacher reads who is developing on an outcome,
  its exercise and the learners to support, the headteacher may read it, and an outsider, the learner and a subject
  teacher who does not teach the class are refused), `reports_test.go` (a child's work is what reached a teacher,
  waiting first; a class's outcome groups its learners by need and the groups add up to the class; learners to
  support come most in need first; an activity lists who has not handed it in and is left out once everyone has).
- Apps: `reports.test.ts` (the four measures said of the child and never as a score; a subject on one line, its
  measures apart, an unchecked try waiting for the child's own check; where work stands; why an outcome needs
  support without blaming the child; an outcome's groups and next steps; a learner's counts; the follow-up note).
- Checked in a browser on a copy of the design database at desktop and phone widths, with S3 Mathematics given two
  Quadratics outcomes, an assessed Activity of Integration (Q1 *Developing* for Daniel Okello), an exercise on each
  outcome (Daniel's try at the second reading a gap) and a second activity not handed in. As the parent, Daniel's
  card listed his subjects one line each with their level, both outcomes under *Where support will help*, the
  activity still to hand in and the one handed in. As Sarah N., *Learners & Insights* for Mathematics showed
  *Assessed on 1 of 2 learning outcomes*, Q1 with Daniel *Developing* and Q2 with a practice gap; *Record follow-up*
  saved remedial work naming Q1 and the exercise, and *Open the exercise* opened it in the exercise form placed on
  S3 Mathematics. At phone width each outcome's badge sits under its text.

### 7e: what this change builds

A school's headteacher, deputy, director of studies, examinations officer and ICT administrator run its academic
set-up on *Admin › Academics*. §54 asks that they also see how the curriculum is being delivered, class by class
and subject by subject, from the school's own records. It is worked out when asked from what 6d, 7c and 7d already
read; nothing new is stored, no figure is a mark, and no teacher or learner is ranked.

1. **What is counted, for a class and each of its subjects (§54).** *Topics taught*: a lesson on the topic has
   been held, or a week planned on it in the term's scheme of work has been reflected on. *Resourced*: topics with
   a published resource the class can open (the topic workspace's rule: Maple's, the school's own or shared with
   the class; never a teacher's guide or an item found misclassified), and how many are the school's own. The
   lessons held. *Scheme*: whether the term's scheme of work for the class's subject is approved (one expected for
   each class and subject; the active term, else the latest) and how many of its weeks were reflected on.
   *Outcomes*: the learning outcomes a teacher has assessed any learner on. *Assessed*: how much of the continuous
   assessment is done, each learner on each outcome. *Handed in*, by Activities of Integration, projects and
   practicals: each learner's hand-ins, returned work not counted until handed in again. *Outstanding*: activities
   not every learner has handed in. *To support*: the learners 7d lists for the class, each once. Of Maple's
   activity library only the activities someone in the class has started count, so a class never owes the whole
   library; the school's own always count. A class with no one subject is read for each subject its level teaches
   and its row adds them up.
2. **On *Academics*.** A *Curriculum Delivery* part joins the summary strip (its count is the school's classes) and
   a *Delivery* tab holds two tables: *Curriculum Delivery by Class* (the class teacher, then the counts above) and
   *Curriculum Delivery by Subject* (how many classes take it, the counts added up, each kind of hand-in apart).
   *Overview* shows the subject table. A class row's menu, or a class card on a phone, opens the class: what each
   figure means, said once; each measure spelt out; each subject when the class has no one subject; each topic,
   taught or not, with its lessons held, scheme weeks, resources and outcomes assessed; and the next steps its
   teacher reads (7d): the outcomes to support with the learners in each group, the learners to support and the
   activities not everyone has handed in. Leaders read; the class teacher records the follow-ups. Subject rows open
   nothing, so a subject named like a class never opens the class.
3. **The page holds more parts.** With the co-curricular programme, counselling and delivery, a leader's tab row
   and summary strip no longer fit the design's width, so each scrolls sideways in its card instead of pushing the
   page or squeezing its labels.
4. **The API** (`internal/subjects/school_delivery.go`, `db/queries/school_delivery.sql`):
   `GET /api/v1/curriculum/schools/{school}/delivery/` and `.../delivery/classes/{class}/`, for the school's active
   leaders only (`roles.Leaders`, as the school's subject offerings check them): anyone else is refused, a school
   that does not exist is not found, and a class is read only through its own school. Each class is read as its
   next steps are (7d), with its topics, lessons, resources and schemes of work.

### 7e: checks

- Go: `school_delivery_test.go` (a class reads its topics taught, resourced, lessons, scheme, outcomes, assessment,
  hand-ins and learners to support; a topic is taught by a held lesson or a reflected scheme week; a scheme not yet
  approved counts its weeks but not its approval; a class with no subject is read subject by subject and counts a
  learner to support once; a subject adds up its classes, in name order; Maple's activities no one in the class
  started are not owed), `delivery_integration_test.go` (the headteacher reads the class taught, assessed and handed
  in and the subject's row, and the class's topics and next steps; the class teacher, a subject teacher, the learner
  and another school's headteacher are refused; another school's leader cannot read the class through their own
  school).
- Apps: `delivery.test.ts` (counts read as done of the whole and as a share, a dash where there is nothing to count;
  a class's scheme approved or not, a subject's counted; each table's row; each measure spelt out; a topic taught or
  not), `academicsShape.test.ts` (the two tables belong to the delivery part, have no buttons and a column for each
  cell; a subject row opens nothing).
- Checked in a browser on a copy of the design database as the design school's headteacher, at desktop and phone
  widths, with S3 Mathematics given the 7d records (two Quadratics outcomes, two activities of the school's own, one
  assessed for Daniel Okello). Kampala Hill School's twenty classes and eighteen subjects were listed; *Mathematics*
  read 4 of 4 topics taught with 12 lessons held, 1 of 2 outcomes and 50% assessed, 1 of 2 hand-ins, 1 outstanding
  and 1 to support, and opened to its topics, Q1 with Daniel *Developing*, Q2 with his practice gap and *The
  football pitch path* not handed in. The design database files no resource under a topic, so every class read
  none. At phone width the class cards open the same sheet and the subject cards open nothing.

## 12. Phase 8: testing and migration

Each phase above shipped with its own tests. Phase 8 proves the whole: that the CBC migrations can be applied to
the records Maple already holds without losing or changing any of them, and rolled back; that every test the
specification lists has been run, on every platform it names, with what happened written down; and a report
that says honestly what is built, what is verified and what is not. Nothing here changes how Maple works for
learners, teachers or schools. It is built in parts, each its own change:

| Part | Specification | Scope | Status |
|---|---|---|---|
| 8a. Migration dry run | §63–65, 80, 89 | A command run on a restored copy of the database, never the live one: it records every record §65 keeps (learners, schools, subject registrations, teachers, content, reading places, bookmarks, notes, assignments, exam attempts, assessments, progress, subscriptions, teacher pay) by id, applies the build's migrations, checks each record is still there and unchanged where it must be, counts the resources by §64 status and lists the ambiguous ones, rolls back to where it started and checks again, and writes the report §65 asks for | Built 2026-12-08 |
| 8b. Test register | §71–79 | Every CBC, RES and NAV test and each check in §75–79 with the automated test that proves it, new tests where none does, and its result; a test not run is never marked passed | Built 2026-12-08 |
| 8c. Cross-platform runs | §81 | The critical journeys on desktop web, phone web, tablet width, the iOS simulator and an Android emulator, each recorded per platform with evidence; physical iPhone and Android stay Blocked until run on devices | Built 2026-12-08 |
| 8d. Implementation report | §89, 92 | The report §92 asks for, from the dry run's counts, the register and the runs: sources, versions, rules, counts of topics, outcomes and resources by status, changes made, results, measurements, screenshots, limits and the questions still open, with the rollout and rollback steps. Academic review and production approval stay with Edwin | Built 2026-12-08: [curriculum-cbc-report.md](curriculum-cbc-report.md) |

### 8a: what this change builds

§65 asks that no live database is migrated before a dry run on a copy, with the records it must keep inventoried
by their original ids, the results reviewed, integrity checked and a way back prepared. 8a gives Maple that dry
run as a command; it changes nothing a learner, teacher or school sees.

1. **`go run ./cmd/migration-dryrun`** (`api/cmd/migration-dryrun`, `api/internal/dryrun`). It runs only on a
   database whose name ends in `_dryrun`, a backup restored for the purpose, and refuses any other. It:
   - records every row of the tables that hold what §65 keeps, by its primary key and a hash of its columns, in the
     copy's own `maple_dryrun` schema: accounts, schools and memberships, subject registrations and enrolments, books
     and other content, past and practice papers, recordings, reading places and engagement, bookmarks, highlights
     and notes, assignments and submissions, exam and practice attempts, assessment records (competency evidence,
     activity assessments, grade records, report cards), learning progress, subscriptions and payments, and teacher
     pay. A table the database does not have is reported as absent, one the migrations make as new;
   - applies the build's migrations and checks every recorded row is still there, by key. A column a migration
     adds is not a change; a recorded column that changed is listed for review, a lost row or column fails the run;
   - counts the resources each level's review covers in §64's seven categories, in the specification's words
     (phase 3's statuses; a resource never reviewed is unverified), the past papers still unlabelled, and lists
     the ambiguous ones: marked incorrectly classified, placed under more than one level, or marked aligned with no
     mapping;
   - rolls the copy back to where it started and checks every recorded row is again exactly as it was;
   - writes the report (`-out`), with the migrations applied and how long each way took, and the steps for a live
     migration, and exits 1 on any failure. `-keep` leaves the copy migrated; `-start N` first takes a copy that
     already has the migrations (a staging database) back to version N, so each is proved forward and back.
2. **`postgres.MigrateTo`, `RollbackTo` and `MigrationVersion`** share `Migrate`'s lock and set-up, so a dry run
   and the API never migrate the same database at once.
3. **What the first runs found.** On an empty database every migration after 00049 to the newest undoes cleanly
   back to it. On a copy of the design database, the eighteen migrations from 00073 applied in 147 ms and rolled
   back in 92 ms, and all 1,207 recorded rows of the kept tables came back unchanged; its six resources are all
   unverified, its six past papers unlabelled, and none is ambiguous. Rolling the same copy back past 00072 is
   refused, by 00072 itself, because Maple's Primary adaptation topics and outcomes are imported there: a rollback
   never throws imported curriculum away. So the way back for a live database is the backup taken before
   migrating, as the report's last section says, never undoing migrations on live data.

### 8a: checks

- Go: `dryrun_integration_test.go` (a copy at 00049, the last migration before the programme's in every build,
  holding a learner, their class, a book and a bookmark keeps every one of them through the CBC migrations and back,
  the book is the one unverified resource, and the copy stands at 00049 again; a migration that deletes a bookmark
  and renames a learner is caught, names the lost row and fails the run; a database not named as a copy is refused;
  a copy already up to date is taken back to 00049 first), `report_test.go` (the report's pass and fail wording,
  each kind of table, §64's categories in the specification's words, a title's bar kept from breaking its row, a
  copy with nothing to apply), `postgres_test.go` (a database migrates to a version, up to date and back, and a
  table made after the version is gone).
- Run on a copy of the design database restored from a dump (`maple_8a_dryrun`, dropped afterwards), as above.

### 8b: what this change builds

§71–79 list the tests Maple's CBC work must pass. 8b writes each one down with the automated test that proves it,
and runs them. It changes nothing a learner, teacher or school sees.

1. **[curriculum-cbc-tests.md](curriculum-cbc-tests.md), the test register.** It has a row for each of the
   following:
   - every CBC, RES and NAV test in §72–74;
   - each check in §75–79;
   - each §80 migration check, proved by 8a.

   Each row gives what is expected, the tests that prove it and where they run (API or app). It also gives the
   status, in the specification's four words, and any defect with its corrective action.
2. **Four tests for gaps no test covered:**
   - Senior 2 and Senior 4 follow their own subject rules (CBC-03, CBC-05).
   - A new curriculum version leaves the records made under the old one as they were (CBC-09).
   - Handing the same activity work in twice makes one record (§75).
   - Signing out, or the API ending a session, leaves nothing of the last learner in the app for the next one
     (NAV-15).
3. **What the run found.** The whole Go suite and the whole app suite pass on a clean copy of the tree.
   - Of the 41 tests in §72–74, 40 pass. NAV-12, returning from a resource to its subject or topic, is Not Run:
     it is a journey through screens, so 8c runs it.
   - Of the 54 checks in §75–79, 47 pass.
   - One fails: *Evidence uploads work* (§76). A project's evidence is written text, and photos wait for upload
     signing (§13).
   - Six offline checks are Blocked. They need the phone app's protected reader, player and sync, and those wait
     for the development builds and the video decision in [offline-learning.md](offline-learning.md).
   - All 12 checks in §80 pass on 8a's dry run.

### 8b: checks

- Go: `setup_integration_test.go` TestSeniorTwoAndSeniorFourFollowTheirClassRules.
  - Senior 2 takes 11 compulsory subjects and one elective. None, two, or a missing compulsory subject is refused.
  - Senior 4 takes 7 compulsory subjects and one or two electives. None or three is refused.
- Go: `version_history_integration_test.go` TestANewCurriculumVersionKeepsTheRecordsMadeUnderTheOldOne.
  - A newer version becomes the level's and the old one is archived.
  - The learner's competency evidence, with its version, is unchanged, and so are the activity's version and the
    assessed portfolio entry.
- Go: `activities_integration_test.go`. A second hand-in is refused and the learner has one attempt.
- App: `auth-context.render.test.tsx`. After signing out, or after the API ends the session, the query cache holds
  nothing.
- The whole run, with each suite's totals, is in the register's *Results*.

### 8c: what this change builds

§81 asks for a learner's critical journeys on every platform Maple runs on, and says a native feature does not
pass because it works in a desktop browser. 8c runs them and records each platform apart, in the register's new
section *§81 Cross-platform runs*. It changes nothing a learner, teacher or school sees.

1. **`mobile/e2e/real/cbc-journeys.spec.ts`**, a real-build test that runs at desktop width (1440), tablet width
   (820, touch) and phone width (390).
   - The design learner goes from the Subjects menu to the Subject Library and a subject. They open a recorded
     lesson and go back to the same tab (NAV-12), then an exercise, an Activity of Integration and a project.
     Then they open their assignments, past papers, library and progress, and are refused a teacher's page.
   - Every page is checked for a crash, an error, text that should not show and sideways scrolling, and is
     scanned with axe-core.
   - The API refuses the learner another class's subject, and refuses them writing an exercise.
   - The one exercise the journey needs is written by the design teacher and deleted afterwards.
2. **The same journey on the iOS simulator and an Android emulator**, in Expo Go, with a screenshot of each step.
   iOS also signed out. Physical devices stay Blocked until they and the development builds exist.
3. **What the runs found.**
   - Of 85 checks by platform, 58 pass, 3 fail, 10 are Blocked and 14 were not run.
   - Navigation, subjects, resources, exercises, assignments, Activities of Integration, projects, progress,
     layout and authorization pass everywhere. NAV-12 passes everywhere.
   - Accessibility fails at all three web widths. axe finds critical problems on desktop (one node on every page,
     eleven in the Library) and serious ones, mostly colour contrast and names that do not match their labels.
     Gate G13 keeps them from growing; the register lists them by page.
   - Video playback is Blocked: a lesson opens its recording in the browser, and Maple has no player of its own
     until the video decision. Secure offline is Blocked, as in §79.
   - Not run:
     - attempting a past paper through the screens;
     - the reader with a book Maple holds at tablet width or in the native apps;
     - a screen reader on the native apps;
     - NAV-15 on any platform but iOS.
   - A learner who names a school when writing an exercise is refused with 400 rather than 403. No exercise is
     made.

### 8c: checks

- Real build: `cbc-journeys.spec.ts` passed at the three widths, `reader.spec.ts` and `subject-library.spec.ts`
  passed. All three ran against the committed API on a scratch copy of the design database, dropped afterwards.
- iOS simulator (iPhone 18 Pro, iOS 27.0) and Android emulator (Android 16), each step read from its screenshot.
  The register gives the result for each.

### 8d: what this change builds

§92 asks for a report at the end. [curriculum-cbc-report.md](curriculum-cbc-report.md) is that report. It
changes nothing a learner, teacher or school sees.

1. **Against §91.** It says where Maple stands on each of §91's 28 requirements. The programme is not complete
   in §91's sense: there has been no academic review, the accessibility checks fail, some runs were not made, and
   no live backup has been dry-run.
2. **What is held.**
   - The sources, the one Lower Secondary version and the verified subject rules.
   - 12 syllabuses imported over S1–S4, with 464 topics and 1,888 learning outcomes, each verified against its
     source and none yet reviewed.
   - The resources by status: the design database's 6 are unverified, and the live catalogue is counted by the
     live dry run.
3. **What changed.** The gaps, the database changes (29 migrations), the API, the frontend, teacher workflows,
   assessment, Activities of Integration, Project Work and coverage, each pointing to its phase above.
4. **Results.** The migration and test results from 8a–8c, the security results and what was not run, and new
   performance measurements of the main CBC routes.
5. **What is left.** Screenshots, limitations, the open curriculum questions (R1–R7, NR1–NR18), and the steps
   for a live deployment and its rollback.

### 8d: checks

- The topic and outcome counts were taken from the syllabus files in `api/internal/curriculum/syllabus/data`
  (464 topics and 1,888 outcomes in Lower Secondary, the same count both ways).
- The migration list is the committed files from 00051, and each has a down migration.
- The timings were made on the committed API over a scratch copy of the design database, dropped afterwards.

## 13. Held, and why

- Project evidence uploads (§76) fail in the register until upload signing is built (photos, below). Six offline
  checks (§79) and §81's video playback and secure offline are Blocked until the development builds and the video
  decision.
- §81's accessibility on the web, which failed in 8c, is fixed: each axe finding on the learner pages was fixed
  by rule (the register lists them), and gate G13's limits were lowered to the new app-wide counts. The pages
  outside the learner journey were fixed next, so every served page now passes axe and G13's limits are 0. No
  screen reader has been run on the native apps.
- Not run in 8c: attempting a past paper through the screens, the reader with a book Maple holds at tablet width
  and in the native apps, a screen reader on the native apps, and the physical iPhone and Android.
- The dry run has been run on the design database, not on a backup of the live one: that needs the backup, an
  isolated database to restore it to and Edwin's deployment approval (§65), and its report goes into 8d.
- Curriculum delivery by teacher is by class teacher: a class records one teacher, so a subject teacher's own row
  waits for a record of who teaches which subject in which class (§54 *teacher curriculum delivery*).
- The class's next steps a teacher reads (7d) list Maple's library activities on the level that no learner has
  started, as not handed in; 7e counts only those someone started, and the teacher's list could follow the same
  rule.
- A school's delivery reads each class in turn; a school with a few hundred classes may want it read in one pass.
- The desktop frame lays out the design's width and scales it to the window, so in a narrower window a click on a
  tab at the right edge can scroll the frame sideways; this belongs to the shell, not to one page.

- A subject teacher who assesses a class's work but is not its class teacher does not see *Next steps for this
  class*: who reads a class is the class insights' rule (the class teacher and the school's leaders), and widening
  it to every teacher of a subject waits for a record of who teaches which subject in which class; the school's
  leaders read every class in 7e.
- A parent's view leaves out the child's portfolio, reflections and generic skills: §52 keeps the portfolio to the
  learner, and what a parent may read of it waits for a decision with schools.
- A class with no subject set reads the next steps of every subject on its level, so a form class's teacher sees
  them all; a school that sets each class's subject sees only that subject's.

- A teacher's or school's view of a learner's portfolio, and moderating its evidence: §52 keeps a portfolio from
  unrelated learners and institutions, so who else reads it and how waits for a decision with schools (7e reads
  counts, never a learner's portfolio); a
  learner's parents read progress in plain language in 7d.
- An exercise counts in practice and the portfolio by its best checked try; a try a teacher picks out as the one
  that counts waits for teachers to review exercise tries.
- A learner's curriculum is the version their class's activities read (an *active* version first); the coverage
  matrix (7a) picks a version marked current first. They agree while each class has one approved version; if a
  newer version is approved beside an active one, the two need one rule.

- Asking a teacher for exercises, Activities of Integration, project work or practicals: these are written by Maple's
  platform admins in the apps' own forms (5a–5d), which do not yet let a teacher write for Maple; the queue lists
  those gaps but does not assign them.
- Matching a teacher's levels to the class: the application records levels in words (for example lower secondary),
  not classes, so whoever assigns reads the levels shown beside each teacher.
- Telling a teacher of a task other than in their notifications (by email or SMS): it waits for the decision on
  which messages Maple sends outside the app.

- Official topics and learning outcomes: no NCDC syllabus is held yet (§3).
- UCE weightings, Activity of Integration frequency and project rules: no UNEB or NCDC assessment guidance is held.
- Telling a learner's parents when an alternative is arranged or withdrawn, and the examinations officer seeing who
  takes General Science for UCE registration: both wait for a decision on who else needs to know (6b keeps it to
  the headteacher, deputy and director of studies).
- Photos as activity evidence and an activity's cover picture: they need the API's upload signing, which is being
  changed by other work; until then evidence is the learner's own words.
- A due date on an Activity of Integration or project: the API keeps one, but the form has no date picker yet; a
  milestone's date is typed as YYYY-MM-DD.
- Photographs, sketches and video as project evidence: they wait for upload signing, like an activity's photos;
  until then a team describes them in words.
- A practical's demonstration video and photographs of the learner's set-up: the video needs a picker for the
  library's videos, and photographs wait for upload signing; a verification never rests on a video alone.
- Marking's tab is still called *Activities of Integration* though it also holds practicals and exercises: the tab
  bar belongs to the teacher pages' redesign in progress, which should name it for all three.
- Diagram interpretation questions and pictures in an exercise: they wait for upload signing; until then a question
  gives its data in words or a table typed as text.
- An item a teacher shares straight with a class (the teacher pages' Library, being redesigned in other work) is
  not yet asked for its place on the curriculum; that form should ask for it as *Add to the Library* now does.
- Copying an approved Maple-wide placement into *Curriculum review*'s mappings: the coverage matrix (7a) reads both
  as they are, so nothing needs copying for coverage; a reviewer wanting one record still maps the item by hand.
- Curriculum coverage percentages: the coverage matrix (7a) counts outcomes and resources from real reviews and
  shows no percentage; the reference's percentages are illustrative and are not shown. A school's own coverage is
  counted in 7e as topics taught and resourced for each class, with the school's own items apart.
- Recorded lessons in the coverage matrix are Maple-wide videos; a class's live lessons count in 7e as lessons held
  on a topic, and their recordings are not counted apart.
- Official timings for a scheme's weeks and §49's time allocations: no NCDC guidance on weeks or periods per topic
  is held, so weeks and periods are the school's own plan, and a scheme says it is not an official national scheme.
- Schemes for teachers who teach on Maple without a school: a scheme belongs to a school's term, and Maple keeps no
  terms for independent teachers yet.
- Colleagues reading each other's schemes (a department sharing one): for now only the author and the school's
  headteacher, deputy and director of studies read a scheme, until schools say who else should.
- Linking a lesson plan to a scheduled lesson on the timetable: the teacher pages, where lessons are scheduled, are
  being redesigned in other work, which should offer a week's plans when a lesson is set.
